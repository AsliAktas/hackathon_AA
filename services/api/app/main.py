from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware 
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Optional, List, Literal
from sqlitedict import SqliteDict
from datetime import datetime
from pathlib import Path
import os, csv, json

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


class ArticlesResponse(BaseModel):
    items: List[Article] = []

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

    root = Path(DATA_DIR) / "processed" / "articles"
    if not root.exists() or not root.is_dir():
        return {"items": []}

    articles: List[Article] = []
    for path in sorted(root.glob("*.json")):
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue

        article = _normalise_article(raw, fallback_guid=path.stem)
        if not article:
            continue
        articles.append(article)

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


def _coerce_str(value) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        value = str(value)
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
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
    )


@app.get("/health")
def health():
    return {"status": "ok"}
