from fastapi import FastAPI, HTTPException, Query, Depends, status
from fastapi.middleware.cors import CORSMiddleware 
from fastapi.staticfiles import StaticFiles
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel, Field, EmailStr
from typing import Optional, List, Literal, Dict, Any, Tuple, Set
from sqlitedict import SqliteDict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from functools import lru_cache
from uuid import uuid4
import os, csv, json, math
from collections import defaultdict
from itertools import combinations
from jose import JWTError, jwt
from passlib.context import CryptContext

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
user_email_index = SqliteDict(DB_PATH, tablename="user_email_index", autocommit=True)
xp_events = SqliteDict(DB_PATH, tablename="xp_events", autocommit=True)
scores = SqliteDict(DB_PATH, tablename="scores", autocommit=True)
achievements = SqliteDict(DB_PATH, tablename="achievements", autocommit=True)

SECRET_KEY = os.environ.get("API_SECRET_KEY", "change-me-dev-secret")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

# PBKDF2 (SHA256) hem uzun parolaları destekler hem de harici `bcrypt` modülüne
# bağımlı olmadığından Windows ortamlarında daha az sorun yaşatır.
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: Optional[str]) -> bool:
    if not hashed_password:
        return False
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def normalise_email(value: str) -> str:
    return value.strip().lower()


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    record = users.get(user_id)
    if record:
        # ensure legacy records have user_id field
        record.setdefault("user_id", user_id)
    return record


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    user_id = user_email_index.get(normalise_email(email))
    if not user_id:
        return None
    return get_user_by_id(user_id)


def serialise_user(user: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "user_id": user.get("user_id"),
        "email": user.get("email"),
        "display_name": user.get("display_name"),
        "created_at": user.get("created_at"),
    }


def ensure_score_record(user_id: str) -> None:
    if user_id not in scores:
        scores[user_id] = 0


def get_credentials_exception() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Kimlik doğrulaması başarısız oldu.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(token: str = Depends(oauth2_scheme)) -> Dict[str, Any]:
    credentials_exception = get_credentials_exception()
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: Optional[str] = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = get_user_by_id(user_id)
    if user is None:
        raise credentials_exception
    return user


def get_current_active_user(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return current_user

AUDIO_DIR = Path(DATA_DIR) / "tts_out" / "all"
if AUDIO_DIR.exists():
    app.mount("/assets/audio", StaticFiles(directory=str(AUDIO_DIR.resolve())), name="article-audio")


CONNECTION_COUNTRY_ALIASES = {
    # ABD aliases
    "ABD": "ABD",
    "Amerika Birleşik Devletleri": "ABD",
    "Birleşik Devletler": "ABD",
    "USA": "ABD",
    "US": "ABD",
    "United States": "ABD",
    "United States of America": "ABD",
    
    # UK aliases  
    "Birleşik Krallık": "İngiltere",
    "İngiltere": "İngiltere",
    "United Kingdom": "İngiltere",
    "Great Britain": "İngiltere",
    "United Kingdom of Great Britain and Northern Ireland": "İngiltere",
    
    # Kıbrıs aliases
    "Güney Kıbrıs": "Kıbrıs",
    "Güney Kıbrıs Rum Kesimi": "Kıbrıs",
    
    # Diğer aliases
    "Italia": "İtalya",
    "Bulgari stan": "Bulgaristan",
    "Çekya": "Çek Cumhuriyeti",
    "İsviçre": "İsviçre",
    "Gazze Şeridi": "Filistin",
    "State of Palestine": "Filistin",
    "Palestinian Territories": "Filistin",
    
    # Gölge ülkeler/bölgeler - bunları yok say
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

class XpEvent(BaseModel):
    user_id: Optional[str] = Field(
        None,
        description="İstemciden gelen kullanıcı kimliği yok sayılır; sunucu jetondan elde eder."
    )
    verb: Literal["read", "quiz_correct", "share", "streak", "bonus", "custom"]
    amount: int = Field(ge=1, le=1000)
    ref_id: Optional[str] = Field(None, description="Idempotency key, e.g., article:123:quiz")


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    display_name: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)


class TokenData(BaseModel):
    sub: Optional[str] = None


class UserProfile(BaseModel):
    user_id: str
    email: EmailStr
    display_name: Optional[str] = None
    created_at: Optional[str] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile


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


class AchievementPost(BaseModel):
    achievement_id: str
    metadata: Optional[Dict[str, Any]] = None

@app.post("/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest):
    # Gelen şifrenin uzunluğunu kontrol et ve gerekirse kes
    password = payload.password
    if len(password) > 72:
        password = password[:72]
    
    email = normalise_email(payload.email)
    if user_email_index.get(email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bu e-posta ile oluşturulmuş bir hesap zaten var.")

    user_id = str(uuid4())
    display_name = (payload.display_name or email.split("@")[0]).strip() or "Yeni Kullanıcı"
    password_hash = get_password_hash(password)

    user_record = {
        "user_id": user_id,
        "email": email,
        "display_name": display_name,
        "password_hash": password_hash,
        "created_at": datetime.utcnow().isoformat(),
    }

    users[user_id] = user_record
    user_email_index[email] = user_id
    ensure_score_record(user_id)

    # Debug: show that a new user was created (do NOT log passwords)
    try:
        print(f"[auth.register] created user_id={user_id} email={email}")
    except Exception:
        pass

    token = create_access_token({"sub": user_id})
    profile = UserProfile(**serialise_user(user_record))
    return AuthResponse(access_token=token, user=profile)


@app.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest):
    # Gelen şifrenin uzunluğunu kontrol et ve gerekirse kes
    password = payload.password
    if len(password) > 72:
        password = password[:72]
    
    email = normalise_email(payload.email)
    user = get_user_by_email(email)
    # Debug: surface whether the user record and password hash exist (no plaintext)
    try:
        print(f"[auth.login] attempt email={email} user_found={bool(user)} has_hash={bool(user and user.get('password_hash'))}")
    except Exception:
        pass

    if not user or not verify_password(password, user.get("password_hash")):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "E-posta veya şifre hatalı.")

    ensure_score_record(user["user_id"])
    token = create_access_token({"sub": user["user_id"]})
    profile = UserProfile(**serialise_user(user))
    return AuthResponse(access_token=token, user=profile)


@app.get("/auth/me")
def auth_me(current_user: Dict[str, Any] = Depends(get_current_active_user)):
    ensure_score_record(current_user["user_id"])
    return me(current_user["user_id"])

@app.get("/me/{user_id}")
def me(user_id: str):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "User not found")

    # --- YENİ EKLENEN SEVİYE HESAPLAMA MANTIĞI ---
    score = scores.get(user_id, 0)
    xp_per_level = 100  # Her seviye için 100 XP

    level = (score // xp_per_level) + 1
    
    # Mevcut seviyedeki ilerlemeyi hesapla
    xp_for_current_level_start = (level - 1) * xp_per_level
    current_level_progress_xp = score - xp_for_current_level_start

    # Normalize achievements storage to objects with id and earned_at for compatibility
    raw_ach = achievements.get(user_id, []) or []
    normalized = []
    for item in raw_ach:
        if isinstance(item, str):
            normalized.append({"id": item, "earned_at": None})
        elif isinstance(item, dict):
            normalized.append({"id": item.get("id"), "earned_at": item.get("earned_at")})
        else:
            # unknown type, skip
            continue

    return {
        "user": serialise_user(user),
        "score": score,
        "level": level,
        "level_progress_xp": current_level_progress_xp, # Mevcut seviyedeki ilerleme
        "level_total_xp": xp_per_level,
        "achievements": normalized
    }


@app.post("/achievements", status_code=status.HTTP_201_CREATED)
def add_achievement(payload: AchievementPost, current_user: Dict[str, Any] = Depends(get_current_active_user)):
    user_id = current_user["user_id"]
    raw = achievements.get(user_id, []) or []
    # normalize raw entries to ids set for dedup check
    existing_ids = set()
    for it in raw:
        if isinstance(it, str):
            existing_ids.add(it)
        elif isinstance(it, dict):
            existing_ids.add(it.get("id"))

    if payload.achievement_id in existing_ids:
        return {"ok": True, "dedup": True}

    # append object with earned_at timestamp
    item = {"id": payload.achievement_id, "earned_at": datetime.utcnow().isoformat()}
    raw.append(item)
    achievements[user_id] = raw

    # optional event log
    try:
        xp_events[f"ach:{user_id}:{payload.achievement_id}"] = {"ts": datetime.utcnow().isoformat(), "user_id": user_id, "achievement": payload.achievement_id}
    except Exception:
        pass

    return {"ok": True, "achievement": item}

@app.post("/xp")
def add_xp(evt: XpEvent, current_user: Dict[str, Any] = Depends(get_current_active_user)):
    user_id = current_user["user_id"]
    ensure_score_record(user_id)

    event_payload = {
        "ts": datetime.utcnow().isoformat(),
        "user_id": user_id,
        "verb": evt.verb,
        "amount": evt.amount,
        "ref_id": evt.ref_id,
    }

    if evt.ref_id:
        key = f"{user_id}:{evt.ref_id}"
        if key in xp_events:
            return {"ok": True, "dedup": True}
        xp_events[key] = event_payload
    else:
        xp_events[str(uuid4())] = event_payload

    scores[user_id] = scores.get(user_id, 0) + evt.amount
    return {"ok": True, "new_score": scores[user_id]}


@app.get("/leaderboard")
def leaderboard(limit: int = 20):
    # simple all-time
    items = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)[:limit]

    leaderboard_with_names = []
    for user_id, score in items:
        user_info = get_user_by_id(user_id) or {"display_name": "Bilinmeyen Kullanıcı"}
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

    # İYİLEŞTİRİLMİŞ NORMALİZASYON:
    # Az haberli ülkelerdeki önemli haberleri de görünür kılmak için
    # logaritmik ölçekleme ve haber yoğunluğu bazlı hesaplama
    
    scores = []
    for bucket in buckets.values():
        if bucket["score"] > 0:
            # Ortalama önem skorunu da hesaba kat
            avg_imp = bucket["raw_total"] / bucket["count"] if bucket["count"] else 0
            # Logaritmik ölçekleme: az haberli ama yüksek önemli ülkeler de görünsün
            # count'a göre bonus: 1-5 haber için bonus ver
            count_weight = min(1.0, bucket["count"] / 10.0)  # 10 habere kadar artış
            # Skor = (decay'li skor) + (ortalama önem × sayı faktörü)
            adjusted_score = bucket["score"] + (avg_imp * (1 - count_weight) * 2)
            scores.append(adjusted_score)
            bucket["adjusted_score"] = adjusted_score

    if scores:
        # Logaritmik normalizasyon
        log_scores = [math.log1p(s) for s in scores]  # log1p = log(1+x), sıfır hatası önler
        min_log = min(log_scores)
        max_log = max(log_scores)
    else:
        min_log = 0.0
        max_log = 0.0
    
    range_log = max_log - min_log

    result: Dict[str, Dict[str, Optional[float]]] = {}

    for country, bucket in buckets.items():
        score = bucket["score"]
        adjusted_score = bucket.get("adjusted_score", score)
        
        if range_log <= 0:
            normalized = 1.0 if score > 0 else 0.0
        else:
            log_score = math.log1p(adjusted_score)
            normalized = (log_score - min_log) / range_log
        
        # Minimum görünürlük: Eğer önem skoru yüksekse, az haber bile olsa görünsün
        avg_imp = bucket["raw_total"] / bucket["count"] if bucket["count"] else 0
        if avg_imp >= 5.0 and normalized < 0.3:  # Çok önemli haberler için minimum görünürlük
            normalized = max(normalized, 0.3)
        elif avg_imp >= 3.0 and normalized < 0.15:  # Orta önemli haberler için minimum görünürlük
            normalized = max(normalized, 0.15)
        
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


# ============ Quiz Endpoints ============

class QuizQuestion(BaseModel):
    question_id: str
    question_text: str
    options: List[Dict[str, Any]]
    difficulty: str
    source_url: Optional[str] = None
    original_news_url: Optional[str] = None
    baslik: Optional[str] = None  # Haber başlığı
    metin: Optional[str] = None   # Haber metni


class QuizStatusResponse(BaseModel):
    available_difficulties: List[str]
    total_questions: int
    user_progress: Optional[Dict[str, Any]] = None


class QuizAnswerRequest(BaseModel):
    question_id: str
    selected_option: str


class QuizAnswerResponse(BaseModel):
    correct: bool
    correct_answer: Optional[str] = None
    xp_earned: int = 0


@lru_cache(maxsize=10)
def _load_quiz_questions(difficulty: str) -> List[Dict[str, Any]]:
    """Güncel quiz sorularını yükle (JavaScript dosyasından)"""
    quiz_file = Path(DATA_DIR) / "guncel_quiz" / "quiz_sorulari (1) (1).js"
    
    if not quiz_file.exists():
        return []
    
    try:
        # JavaScript dosyasını oku
        content = quiz_file.read_text(encoding="utf-8")
        
        # "const sorular = " kısmını kaldır ve JSON parse et
        # Dosya formatı: const sorular = [{...}]; export default sorular;
        import re
        # JSON array kısmını çıkar
        match = re.search(r'const sorular = (\[.*?\]);', content, re.DOTALL)
        if not match:
            return []
        
        json_str = match.group(1)
        all_questions = json.loads(json_str)
        
        if not isinstance(all_questions, list):
            return []
        
        # Kategori filtresi uygula (difficulty yerine kategori kullan)
        if difficulty and difficulty != "all":
            filtered = [q for q in all_questions if q.get("kategori") == difficulty]
            return filtered
        
        return all_questions
        
    except Exception as e:
        print(f"Quiz yükleme hatası: {e}")
        return []


def get_optional_current_user(token: Optional[str] = Depends(oauth2_scheme_optional)) -> Optional[Dict[str, Any]]:
    """Token varsa kullanıcıyı döndür, yoksa None"""
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: Optional[str] = payload.get("sub")
        if user_id is None:
            return None
        return get_user_by_id(user_id)
    except JWTError:
        return None


@app.get("/quiz/status", response_model=QuizStatusResponse)
def quiz_status(current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user)):
    """Quiz durumunu ve kullanıcı ilerlemesini döndür"""
    quiz_file = Path(DATA_DIR) / "guncel_quiz" / "quiz_sorulari (1) (1).js"
    
    if not quiz_file.exists():
        raise HTTPException(404, "Quiz soruları bulunamadı")
    
    # Tüm soruları yükle ve kategorileri tespit et
    all_questions = _load_quiz_questions("all")
    
    # Kategorileri topla
    difficulties = set()
    for q in all_questions:
        kategori = q.get("kategori")
        if kategori:
            difficulties.add(kategori)
    
    total_questions = len(all_questions)
    
    user_progress = None
    if current_user:
        user_id = current_user["user_id"]
        # Kullanıcının quiz ilerlemesini hesapla
        answered_questions = set()
        correct_answers = 0
        
        for event_key, event_data in xp_events.items():
            if not isinstance(event_data, dict):
                continue
            if event_data.get("user_id") == user_id and event_data.get("verb") == "quiz_correct":
                ref_id = event_data.get("ref_id", "")
                if ref_id.startswith("quiz:"):
                    question_id = ref_id.split(":", 1)[1] if ":" in ref_id else ""
                    if question_id:
                        answered_questions.add(question_id)
                        correct_answers += 1
        
        user_progress = {
            "answered_count": len(answered_questions),
            "correct_count": correct_answers,
        }
    
    return {
        "available_difficulties": sorted(list(difficulties)),
        "total_questions": total_questions,
        "user_progress": user_progress,
    }


@app.get("/quiz/questions", response_model=List[QuizQuestion])
def get_quiz_questions(
    difficulty: str = Query(default="guncel", description="guncel, ekonomi, spor, dunya"),
    limit: int = Query(default=10, ge=1, le=50),
):
    """Belirtilen kategoriden quiz soruları getir"""
    questions = _load_quiz_questions(difficulty)
    
    if not questions:
        raise HTTPException(404, f"{difficulty} kategorisinde soru bulunamadı")
    
    # Rastgele soru seçimi
    import random
    
    # Geçerli soruları filtrele (hata içermeyenler)
    valid_questions = []
    for q in questions:
        bosluk = q.get("bosluk_doldurma_4sik")
        if isinstance(bosluk, dict) and "hata" not in bosluk and "soru" in bosluk:
            valid_questions.append(q)
    
    if not valid_questions:
        raise HTTPException(404, f"{difficulty} kategorisinde geçerli soru bulunamadı")
    
    selected = random.sample(valid_questions, min(limit, len(valid_questions)))
    
    # Yeni formata dönüştür ve doğru cevabı gizle
    result = []
    for q in selected:
        bosluk = q.get("bosluk_doldurma_4sik", {})
        
        # Seçenekleri [{text: "..."}, {text: "..."}] formatına çevir
        secenekler = bosluk.get("secenekler", {})
        options = [
            {"text": secenekler.get("A", "")},
            {"text": secenekler.get("B", "")},
            {"text": secenekler.get("C", "")},
            {"text": secenekler.get("D", "")},
        ]
        
        result.append({
            "question_id": str(q.get("id")),
            "question_text": bosluk.get("soru", ""),
            "options": options,
            "difficulty": q.get("kategori", difficulty),
            "source_url": None,  # Yeni formatta URL yok
            "original_news_url": None,
            # Ek alanlar (frontend için)
            "baslik": q.get("baslik"),
            "metin": q.get("metin"),
        })
    
    return result


@app.post("/quiz/answer", response_model=QuizAnswerResponse)
def submit_quiz_answer(
    answer: QuizAnswerRequest,
    current_user: Dict[str, Any] = Depends(get_current_active_user),
):
    """Quiz cevabını kontrol et ve XP kazandır"""
    user_id = current_user["user_id"]
    
    # Soruyu bul
    question_found = None
    for kategori in ["guncel", "ekonomi", "spor", "dunya"]:
        questions = _load_quiz_questions(kategori)
        for q in questions:
            if str(q.get("id")) == answer.question_id:
                question_found = q
                break
        if question_found:
            break
    
    if not question_found:
        raise HTTPException(404, "Soru bulunamadı")
    
    # Doğru cevabı bul (yeni format)
    bosluk = question_found.get("bosluk_doldurma_4sik", {})
    dogru_harf = bosluk.get("dogru_cevap", "")
    secenekler = bosluk.get("secenekler", {})
    correct_option = secenekler.get(dogru_harf, "")
    
    is_correct = (answer.selected_option == correct_option)
    
    xp_earned = 0
    if is_correct:
        # XP kazandır (idempotency için ref_id kullan)
        ref_id = f"quiz:{answer.question_id}"
        
        # Daha önce cevaplandı mı kontrol et
        already_answered = False
        for event_key, event_data in xp_events.items():
            if not isinstance(event_data, dict):
                continue
            if event_data.get("user_id") == user_id and event_data.get("ref_id") == ref_id:
                already_answered = True
                break
        
        if not already_answered:
            # Kategoriye göre XP (tüm kategoriler eşit puan)
            kategori = question_found.get("kategori", "guncel")
            xp_map = {"guncel": 10, "ekonomi": 10, "spor": 10, "dunya": 10}
            xp_earned = xp_map.get(kategori, 10)
            
            # XP kaydet
            event_payload = {
                "ts": datetime.utcnow().isoformat(),
                "user_id": user_id,
                "verb": "quiz_correct",
                "amount": xp_earned,
                "ref_id": ref_id,
            }
            xp_events[f"{user_id}:{ref_id}"] = event_payload
            
            # Skoru güncelle
            ensure_score_record(user_id)
            scores[user_id] = scores.get(user_id, 0) + xp_earned
    
    return {
        "correct": is_correct,
        "correct_answer": correct_option if not is_correct else None,
        "xp_earned": xp_earned,
    }
