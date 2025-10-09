from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware 
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Optional, List, Literal, Dict, Any, Tuple, Set
from sqlitedict import SqliteDict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from functools import lru_cache
import os, csv, json, math
from collections import defaultdict
from itertools import combinations

app = FastAPI(title="Hackathon API", version="0.1.0")


origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"], 
    allow_headers=["*"],
)

DATA_DIR = os.environ.get("DATA_DIR", "../../data")
DB_PATH = os.path.join(DATA_DIR, "demo.db")

# Simple persistent dicts
users = SqliteDict(DB_PATH, tablename="users", autocommit=True)
xp_events = SqliteDict(DB_PATH, tablename="xp_events", autocommit=True)
scores = SqliteDict(DB_PATH, tablename="scores", autocommit=True)

AUDIO_DIR = Path(DATA_DIR) / "tts_out" / "all"
if AUDIO_DIR.exists():
    app.mount("/assets/audio", StaticFiles(directory=str(AUDIO_DIR.resolve())), name="article-audio")


CONNECTION_COUNTRY_ALIASES = {
    "ABD": "ABD",
    "Amerika Birleşik Devletleri": "ABD",
    "Birleşik Devletler": "ABD",
    "USA": "ABD",
    "US": "ABD",
    "United States": "ABD",
    "Birleşik Krallık": "Birleşik Krallık",
    "İngiltere": "Birleşik Krallık",
    "United Kingdom": "Birleşik Krallık",
    "Great Britain": "Birleşik Krallık",
    "Güney Kıbrıs": "Güney Kıbrıs Rum Kesimi",
    "Güney Kıbrıs Rum Kesimi": "Güney Kıbrıs Rum Kesimi",
    "Italia": "İtalya",
    "Bulgari stan": "Bulgaristan",
    "Çekya": "Çek Cumhuriyeti",
    "Çek Cumhuriyeti": "Çek Cumhuriyeti",
    "İsviçre": "İsviçre",
    "Gazze Şeridi": "Filistin",
    "Kuzey Kıbrıs Türk Cumhuriyeti": None,
    "Kuzey Kıbrıs Türk Cumhuriyeti (KKTC)": None,
    "Avrupa": None,
    "Batı ülkeleri": None,
    "Birleşmiş Milletler Gıda ve Tarım Örgütü (FAO)": None,
    "Real Madrid": None,
    "Tüm dünya": None,
}


def _normalize_link_country(name: Optional[str]) -> Optional[str]:
    if not name:
        return None
    cleaned = str(name).strip()
    if not cleaned:
        return None
    alias = CONNECTION_COUNTRY_ALIASES.get(cleaned)
    if alias is None:
        # explicit skip
        if cleaned in CONNECTION_COUNTRY_ALIASES:
            return None
        return cleaned
    return alias

class Signup(BaseModel):
    user_id: str = Field(..., description="Client-generated or UUID")
    display_name: Optional[str] = None

class XpEvent(BaseModel):
    user_id: str
    verb: Literal["read","quiz_correct","share","streak","bonus","custom"]
    amount: int = Field(ge=1, le=1000)
    ref_id: Optional[str] = Field(None, description="Idempotency key, e.g., article:123:quiz")


class Article(BaseModel):
    guid: str
    title: str
    summary: Optional[str] = None
    category: Optional[str] = None
    url: Optional[str] = None
    city: Optional[str] = None
    country: Optional[str] = None
    published_at: Optional[str] = Field(None, description="ISO 8601 timestamp if available")
    image_url: Optional[str] = None
    audio_url: Optional[str] = None
    importance_score: Optional[float] = Field(None, ge=0, le=10, description="0-10 ölçeğinde haber önemi")


class ArticlesResponse(BaseModel):
    items: List[Article] = []


class CountryScore(BaseModel):
    normalized: float = Field(..., ge=0, le=1)
    score: float = Field(..., ge=0)
    article_count: int = Field(..., ge=0)
    avg_importance: Optional[float] = Field(None, ge=0, le=10)
    latest_importance: Optional[float] = Field(None, ge=0, le=10)
    latest_published_at: Optional[str] = None


class CountryScoresResponse(BaseModel):
    countries: Dict[str, CountryScore]
    generated_at: str
    decay_days: int


class CountryLinkArticle(BaseModel):
    guid: str
    title: Optional[str] = None
    url: Optional[str] = None
    published_at: Optional[str] = None


class CountryLink(BaseModel):
    source: str
    target: str
    weight: int = Field(ge=1)
    articles: List[CountryLinkArticle] = []


class CountryLinksResponse(BaseModel):
    generated_at: str
    links: List[CountryLink]

@app.post("/auth/signup")
def signup(payload: Signup):
    if payload.user_id in users:
        return {"ok": True, "user": users[payload.user_id]}
    users[payload.user_id] = {"user_id": payload.user_id, "display_name": payload.display_name, "created_at": datetime.utcnow().isoformat()}
    scores[payload.user_id] = 0
    return {"ok": True, "user": users[payload.user_id]}

@app.get("/me/{user_id}")
def me(user_id: str):
    if user_id not in users:
        raise HTTPException(404, "User not found")

    # --- YENİ EKLENEN SEVİYE HESAPLAMA MANTIĞI ---
    score = scores.get(user_id, 0)
    xp_per_level = 100  # Her seviye için 100 XP

    level = (score // xp_per_level) + 1
    
    # Mevcut seviyedeki ilerlemeyi hesapla
    xp_for_current_level_start = (level - 1) * xp_per_level
    current_level_progress_xp = score - xp_for_current_level_start

    return {
        "user": users[user_id],
        "score": score,
        "level": level,
        "level_progress_xp": current_level_progress_xp, # Mevcut seviyedeki ilerleme
        "level_total_xp": xp_per_level,
    }

@app.post("/xp")
def add_xp(evt: XpEvent):
    # idempotency via ref_id
    if evt.ref_id:
        key = f"{evt.user_id}:{evt.ref_id}"
        if key in xp_events:
            return {"ok": True, "dedup": True}
        xp_events[key] = {"ts": datetime.utcnow().isoformat(), **evt.dict()}
    # update leaderboard score
    scores[evt.user_id] = scores.get(evt.user_id, 0) + evt.amount
    return {"ok": True, "new_score": scores[evt.user_id]}


@app.get("/leaderboard")
def leaderboard(limit: int = 20):
    # simple all-time
    items = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)[:limit]

    leaderboard_with_names = []
    for user_id, score in items:
        user_info = users.get(user_id, {"display_name": "Bilinmeyen Kullanıcı"})
        leaderboard_with_names.append({
            "user_id": user_id,
            "display_name": user_info.get("display_name"),
            "score": score
        })

    return {"items": leaderboard_with_names}

@app.get("/articles", response_model=ArticlesResponse)
def articles(
    city: Optional[str] = None,
    country: Optional[str] = None,
    category: Optional[str] = None,
    q: Optional[str] = Query(default=None, description="Free text search in title or summary"),
    limit: int = Query(default=20, ge=1, le=200, description="Maximum number of articles to return")
):
    """
    Serve structured article metadata that powers the globe interface.

    Data source: JSON documents under ``data/processed/articles``. Each document may have
    slightly different field naming, so we normalise into the ``Article`` schema before
    filtering. Missing or malformed files are skipped silently (with room for later logging).
    """

    articles = _load_articles_from_disk(DATA_DIR)
    if not articles:
        return {"items": []}

    def matches_filters(article: Article) -> bool:
        if city and (not article.city or city.lower() not in article.city.lower()):
            return False
        if country and (not article.country or country.lower() not in article.country.lower()):
            return False
        if category and (not article.category or category.lower() not in article.category.lower()):
            return False
        if q:
            blob = " ".join(filter(None, [article.title, article.summary or "", article.city or "", article.country or ""]))
            if q.lower() not in blob.lower():
                return False
        return True

    filtered = [a for a in articles if matches_filters(a)]
    filtered.sort(key=lambda item: item.published_at or "", reverse=True)
    return {"items": filtered[:limit]}


@app.get("/country-scores", response_model=CountryScoresResponse)
def country_scores(decay_days: int = Query(default=7, ge=1, le=30)):
    articles = _load_articles_from_disk(DATA_DIR)
    now = datetime.now(timezone.utc)
    scores = _aggregate_country_scores(articles, now=now, decay_days=decay_days)
    return {
        "countries": scores,
        "generated_at": now.isoformat(),
        "decay_days": decay_days,
    }


@app.get("/country-links", response_model=CountryLinksResponse)
def country_links(limit: int = Query(default=200, ge=1, le=500)):
    edges = get_country_links(DATA_DIR)
    if not edges:
        return {
            "generated_at": datetime.utcnow().isoformat(),
            "links": [],
        }

    articles = _load_articles_from_disk(DATA_DIR)
    article_lookup = {article.guid: article for article in articles if article.guid}

    links: List[CountryLink] = []
    for entry in edges[:limit]:
        source = entry.get("source")
        target = entry.get("target")
        weight = int(entry.get("weight", 0))
        if not source or not target or weight <= 0:
            continue

        article_refs: List[CountryLinkArticle] = []
        for guid in entry.get("article_guids", [])[:5]:
            article = article_lookup.get(guid)
            if article:
                article_refs.append(
                    CountryLinkArticle(
                        guid=article.guid,
                        title=article.title,
                        url=article.url,
                        published_at=article.published_at,
                    )
                )
            elif guid:
                article_refs.append(CountryLinkArticle(guid=guid))

        links.append(
            CountryLink(
                source=source,
                target=target,
                weight=weight,
                articles=article_refs,
            )
        )

    return {
        "generated_at": datetime.utcnow().isoformat(),
        "links": links,
    }


def _coerce_str(value) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        value = str(value)
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    return None


def _coerce_float(value) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool):
        return float(value)
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        text = value.strip().replace(",", ".")
        if not text:
            return None
        try:
            return float(text)
        except ValueError:
            return None
    return None


def _normalise_article(raw: dict, fallback_guid: str) -> Optional[Article]:
    if not isinstance(raw, dict):
        return None

    guid = _coerce_str(raw.get("guid") or raw.get("id") or fallback_guid)
    title = _coerce_str(raw.get("title") or raw.get("headline") or raw.get("name"))
    if not guid or not title:
        return None

    summary = _coerce_str(
        raw.get("summary")
        or raw.get("description")
        or raw.get("excerpt")
        or raw.get("body")
        or raw.get("text")
    )

    category_value = raw.get("category")
    category = _coerce_str(category_value)
    if not category:
        categories = raw.get("categories")
        if isinstance(categories, list) and categories:
            category = _coerce_str(categories[0])

    location = raw.get("location")
    city = None
    country = None
    if isinstance(location, dict):
        city = _coerce_str(
            location.get("city")
            or location.get("name")
            or location.get("locality")
        )
        country = _coerce_str(
            location.get("country")
            or location.get("country_name")
            or location.get("region")
        )
    elif isinstance(location, str):
        country = _coerce_str(location)

    city = city or _coerce_str(raw.get("city"))
    country = country or _coerce_str(raw.get("country"))

    url = _coerce_str(raw.get("url") or raw.get("link"))
    published_at = _coerce_str(
        raw.get("published_at")
        or raw.get("publishedAt")
        or raw.get("publish_date")
        or raw.get("date")
    )
    image_url = _coerce_str(raw.get("image_url") or raw.get("image") or raw.get("cover_url"))
    audio_url = _coerce_str(raw.get("audio_url") or raw.get("audio") or raw.get("tts_url"))
    importance_score = _coerce_float(
        raw.get("importance_score")
        or raw.get("importanceScore")
        or raw.get("importance")
    )

    return Article(
        guid=guid,
        title=title,
        summary=summary,
        category=category,
        url=url,
        city=city,
        country=country,
        published_at=published_at,
        image_url=image_url,
        audio_url=audio_url,
        importance_score=importance_score,
    )


IMPORTANCE_SUBDIR = (
    "harita_eklentisi_verileri",
    "onem_skorlariyla_siniflandirilmis_haberler",
    "onem_derecelendirilmis_veriler",
)

MIN_DECAY_WEIGHT = 0.25

COUNTRY_LINK_SUBDIR = (
    "harita_eklentisi_verileri",
    "baglanti_cizgi_haberler",
    "baglanti_cizgi_veriler",
)


def _load_importance_index(base_dir: str) -> Dict[str, float]:
    index: Dict[str, float] = {}
    importance_dir = Path(base_dir).joinpath(*IMPORTANCE_SUBDIR)
    if not importance_dir.exists() or not importance_dir.is_dir():
        return index

    for path in sorted(importance_dir.glob("*.json")):
        try:
            entries = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue

        if not isinstance(entries, list):
            continue

        for entry in entries:
            if not isinstance(entry, dict):
                continue
            guid = _coerce_str(entry.get("guid"))
            if not guid:
                continue
            score = entry.get("onem_puani")
            if isinstance(score, (int, float)):
                score_value = float(score)
            else:
                try:
                    score_value = float(score)
                except (TypeError, ValueError):
                    continue
            previous = index.get(guid)
            if previous is None or score_value > previous:
                index[guid] = score_value

    return index


@lru_cache(maxsize=4)
def get_importance_index(base_dir: str) -> Dict[str, float]:
    return _load_importance_index(base_dir)


def _load_country_link_sources(base_dir: str) -> List[dict]:
    link_dir = Path(base_dir).joinpath(*COUNTRY_LINK_SUBDIR)
    if not link_dir.exists() or not link_dir.is_dir():
        return []

    entries: List[dict] = []
    for path in sorted(link_dir.glob("*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue

        if isinstance(payload, list):
            entries.extend(item for item in payload if isinstance(item, dict))
    return entries


def _load_country_links(base_dir: str) -> List[Dict[str, object]]:
    raw_entries = _load_country_link_sources(base_dir)
    if not raw_entries:
        return []

    edge_map: Dict[Tuple[str, str], Dict[str, object]] = {}

    for item in raw_entries:
        locations = item.get("yerler")
        if not isinstance(locations, list):
            continue

        countries: List[str] = []
        for loc in locations:
            if not isinstance(loc, dict):
                continue
            loc_type = loc.get("tip")
            country_name = None
            if loc_type == "Ulke":
                country_name = loc.get("ad") or loc.get("ulke")
            elif loc_type == "Sehir":
                country_name = loc.get("ulke")
            if not country_name:
                continue
            normalized = _normalize_link_country(country_name)
            if normalized:
                countries.append(normalized)

        unique_countries = list(dict.fromkeys(countries))
        if len(unique_countries) < 2:
            continue

        guid = _coerce_str(item.get("guid"))

        for src, dst in combinations(sorted(unique_countries), 2):
            key = (src, dst)
            bucket = edge_map.setdefault(
                key,
                {
                    "source": src,
                    "target": dst,
                    "weight": 0,
                    "article_guids": set(),
                },
            )
            bucket["weight"] = int(bucket.get("weight", 0)) + 1
            if guid:
                bucket.setdefault("article_guids", set()).add(guid)

    results: List[Dict[str, object]] = []
    for data in edge_map.values():
        weight = int(data.get("weight", 0))
        if weight <= 0:
            continue
        guids: Set[str] = data.get("article_guids") or set()
        results.append(
            {
                "source": data["source"],
                "target": data["target"],
                "weight": weight,
                "article_guids": sorted(guids),
            }
        )

    results.sort(key=lambda entry: entry["weight"], reverse=True)
    return results


@lru_cache(maxsize=2)
def get_country_links(base_dir: str) -> List[Dict[str, object]]:
    return _load_country_links(base_dir)


def _load_articles_from_disk(base_dir: str) -> List[Article]:
    root = Path(base_dir) / "processed" / "articles"
    if not root.exists() or not root.is_dir():
        return []

    articles: List[Article] = []
    importance_index = get_importance_index(base_dir)

    def append_article(raw_entry, fallback_guid: str):
        article = _normalise_article(raw_entry, fallback_guid=fallback_guid)
        if not article:
            return

        importance_value = importance_index.get(article.guid)
        if importance_value is not None:
            if article.importance_score is None or importance_value > article.importance_score:
                article.importance_score = importance_value

        articles.append(article)

    aggregated_file = root / "articles.json"
    if aggregated_file.exists():
        try:
            payload = json.loads(aggregated_file.read_text(encoding="utf-8"))
        except Exception:
            payload = []

        if isinstance(payload, dict):
            payload = payload.get("items")

        if isinstance(payload, list):
            for idx, raw in enumerate(payload):
                append_article(raw, fallback_guid=f"{aggregated_file.stem}_{idx}")

    for path in sorted(root.glob("*.json")):
        if path.name == "articles.json":
            continue

        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue

        append_article(raw, fallback_guid=path.stem)

    return articles


def _aggregate_country_scores(
    articles: List[Article],
    *,
    now: datetime,
    decay_days: int,
) -> Dict[str, Dict[str, Optional[float]]]:
    if not articles:
        return {}

    tau = max(decay_days, 1)
    tau_seconds = timedelta(days=tau).total_seconds()

    buckets = defaultdict(
        lambda: {
            "score": 0.0,
            "raw_total": 0.0,
            "count": 0,
            "latest_importance": None,
            "latest_published_at": None,
        }
    )

    for article in articles:
        country = article.country
        if not country:
            continue

        importance = article.importance_score or 0.0
        if importance <= 0:
            continue

        published_dt = _parse_datetime(article.published_at)
        if published_dt:
            published_dt = _ensure_timezone(published_dt, default_tz=timezone.utc)
            delta_seconds = max(0.0, (now - published_dt).total_seconds())
            if tau_seconds > 0:
                decay = math.exp(-delta_seconds / tau_seconds)
            else:
                decay = 1.0
        else:
            decay = MIN_DECAY_WEIGHT

        decay = max(MIN_DECAY_WEIGHT, min(1.0, decay))

        bucket = buckets[country]
        bucket["score"] += importance * decay
        bucket["raw_total"] += importance
        bucket["count"] += 1

        if published_dt:
            latest_dt = bucket["latest_published_at"]
            if latest_dt is None or published_dt > latest_dt:
                bucket["latest_published_at"] = published_dt
                bucket["latest_importance"] = importance

    if not buckets:
        return {}

    scores = [bucket["score"] for bucket in buckets.values() if bucket["score"] > 0]
    if scores:
        min_score = min(scores)
        max_score = max(scores)
    else:
        min_score = 0.0
        max_score = 0.0
    range_score = max_score - min_score

    result: Dict[str, Dict[str, Optional[float]]] = {}

    for country, bucket in buckets.items():
        score = bucket["score"]
        if range_score <= 0:
            normalized = 1.0 if score > 0 else 0.0
        else:
            normalized = (score - min_score) / range_score
        normalized = max(0.0, min(1.0, normalized))

        avg_importance = (
            bucket["raw_total"] / bucket["count"] if bucket["count"] else None
        )

        latest_dt = bucket["latest_published_at"]
        result[country] = {
            "normalized": normalized,
            "score": score,
            "article_count": bucket["count"],
            "avg_importance": avg_importance,
            "latest_importance": bucket.get("latest_importance"),
            "latest_published_at": latest_dt.isoformat() if latest_dt else None,
        }

    return result


def _parse_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None

    try:
        clean = value.strip()
    except AttributeError:
        return None

    if clean.endswith("Z"):
        clean = clean[:-1] + "+00:00"

    try:
        return datetime.fromisoformat(clean)
    except ValueError:
        return None


def _ensure_timezone(dt: datetime, *, default_tz: timezone) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=default_tz)
    return dt.astimezone(default_tz)


@app.get("/health")
def health():
    return {"status": "ok"}
