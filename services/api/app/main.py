from fastapi import FastAPI, HTTPException, Query, Depends, status
from fastapi.middleware.cors import CORSMiddleware 
from fastapi.staticfiles import StaticFiles
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel, Field, EmailStr
from typing import Optional, List, Literal, Dict, Any, Tuple, Set
from sqlitedict import SqliteDict
from datetime import datetime, timezone, timedelta, date
from pathlib import Path
from functools import lru_cache
from uuid import uuid4
import os, csv, json, math, random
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
quiz_completions = SqliteDict(DB_PATH, tablename="quiz_completions", autocommit=True)

SECRET_KEY = os.environ.get("API_SECRET_KEY", "change-me-dev-secret")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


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

# Quiz Models
class QuizOption(BaseModel):
    text: str
    is_correct: Optional[bool] = None  # Client'a gönderilirken None olacak

class QuizQuestion(BaseModel):
    question_id: str
    question_text: str
    options: List[QuizOption]
    difficulty: str
    source_url: Optional[str] = None

class DailyQuizResponse(BaseModel):
    date: str
    questions: List[QuizQuestion]
    completed: bool = False
    user_score: Optional[int] = None

class QuizAnswer(BaseModel):
    question_id: str
    selected_option_index: int

class QuizCheckAnswerRequest(BaseModel):
    question_id: str
    selected_option_index: int
    date: str

class QuizCheckAnswerResponse(BaseModel):
    is_correct: bool
    correct_option_index: int
    explanation: Optional[str] = None

class QuizSubmitRequest(BaseModel):
    date: str
    answers: List[QuizAnswer]

class QuizSubmitResponse(BaseModel):
    correct_count: int
    total_questions: int
    xp_earned: int
    new_total_xp: int
    results: List[Dict[str, Any]]

@app.post("/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest):
    email = normalise_email(payload.email)
    if user_email_index.get(email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bu e-posta ile oluşturulmuş bir hesap zaten var.")

    user_id = str(uuid4())
    display_name = (payload.display_name or email.split("@")[0]).strip() or "Yeni Kullanıcı"
    password_hash = get_password_hash(payload.password)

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

    token = create_access_token({"sub": user_id})
    profile = UserProfile(**serialise_user(user_record))
    return AuthResponse(access_token=token, user=profile)


@app.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest):
    email = normalise_email(payload.email)
    user = get_user_by_email(email)
    if not user or not verify_password(payload.password, user.get("password_hash")):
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

    return {
        "user": serialise_user(user),
        "score": score,
        "level": level,
        "level_progress_xp": current_level_progress_xp, # Mevcut seviyedeki ilerleme
        "level_total_xp": xp_per_level,
    }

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

@app.delete("/admin/delete-user-by-email/{email}")
def delete_user_by_email(email: str):
    """
    Email ile kullanıcıyı ve tüm ilişkili verilerini siler (admin endpoint).
    Quiz completion'ları, XP events, scores, ve user kaydı silinir.
    NOT: Güvenlik için production'da authentication eklenmelidir!
    """
    normalized_email = normalise_email(email)
    
    # Email'den user_id bul
    user_id = user_email_index.get(normalized_email)
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Email '{email}' ile kayıtlı kullanıcı bulunamadı"
        )
    
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kullanıcı kaydı bulunamadı"
        )
    
    deleted_items = {
        "user_id": user_id,
        "email": email,
        "display_name": user.get("display_name"),
        "user": False,
        "email_index": False,
        "score": False,
        "xp_events": 0,
        "quiz_completions": 0
    }
    
    # 1. User kaydını sil
    if user_id in users:
        del users[user_id]
        deleted_items["user"] = True
    
    # 2. Email index'i sil
    if normalized_email in user_email_index:
        del user_email_index[normalized_email]
        deleted_items["email_index"] = True
    
    # 3. Score'u sil
    if user_id in scores:
        del scores[user_id]
        deleted_items["score"] = True
    
    # 4. XP events'leri sil
    xp_keys_to_delete = [key for key in xp_events.keys() if key.startswith(f"{user_id}:")]
    for key in xp_keys_to_delete:
        del xp_events[key]
        deleted_items["xp_events"] += 1
    
    # 5. Quiz completions'ları sil
    quiz_keys_to_delete = [key for key in quiz_completions.keys() if key.startswith(f"{user_id}:")]
    for key in quiz_keys_to_delete:
        del quiz_completions[key]
        deleted_items["quiz_completions"] += 1
    
    return {
        "message": f"✅ Kullanıcı '{deleted_items['display_name']}' ve tüm verileri başarıyla silindi",
        "deleted": deleted_items
    }

@app.delete("/admin/delete-user")
def delete_user_and_data(current_user: Dict[str, Any] = Depends(get_current_active_user)):
    """
    Kullanıcıyı ve tüm ilişkili verilerini siler (self-deletion).
    Quiz completion'ları, XP events, scores, ve user kaydı silinir.
    """
    user_id = current_user["user_id"]
    email = current_user.get("email")
    
    deleted_items = {
        "user": False,
        "email_index": False,
        "score": False,
        "xp_events": 0,
        "quiz_completions": 0
    }
    
    # 1. User kaydını sil
    if user_id in users:
        del users[user_id]
        deleted_items["user"] = True
    
    # 2. Email index'i sil
    if email:
        normalized_email = normalise_email(email)
        if normalized_email in user_email_index:
            del user_email_index[normalized_email]
            deleted_items["email_index"] = True
    
    # 3. Score'u sil
    if user_id in scores:
        del scores[user_id]
        deleted_items["score"] = True
    
    # 4. XP events'leri sil
    xp_keys_to_delete = [key for key in xp_events.keys() if key.startswith(f"{user_id}:")]
    for key in xp_keys_to_delete:
        del xp_events[key]
        deleted_items["xp_events"] += 1
    
    # 5. Quiz completions'ları sil
    quiz_keys_to_delete = [key for key in quiz_completions.keys() if key.startswith(f"{user_id}:")]
    for key in quiz_keys_to_delete:
        del quiz_completions[key]
        deleted_items["quiz_completions"] += 1
    
    return {
        "message": "Kullanıcı ve tüm verileri başarıyla silindi",
        "deleted": deleted_items
    }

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


# ============================================================================
# QUIZ ENDPOINTS
# ============================================================================

QUIZ_DIR = Path(DATA_DIR) / "history_quiz_sorular"
DAILY_QUIZ_COUNT = 5  # Her gün 5 soru
XP_PER_CORRECT_ANSWER = 10  # Her doğru cevap 10 XP
XP_PERFECT_BONUS = 25  # Hepsini doğru yapana bonus

def load_all_quiz_questions() -> List[Dict[str, Any]]:
    """Load all quiz questions from JSON files with failsafe for empty/invalid files"""
    all_questions = []
    
    if not QUIZ_DIR.exists():
        print(f"UYARI: Quiz dizini bulunamadı: {QUIZ_DIR}")
        return all_questions
    
    json_files = list(QUIZ_DIR.glob("*.json"))
    if not json_files:
        print(f"UYARI: Quiz dizininde JSON dosyası bulunamadı: {QUIZ_DIR}")
        return all_questions
    
    for json_file in json_files:
        try:
            # Dosya boş mu kontrol et
            if json_file.stat().st_size == 0:
                print(f"UYARI: Boş dosya atlanıyor: {json_file.name}")
                continue
                
            with open(json_file, "r", encoding="utf-8") as f:
                content = f.read().strip()
                if not content:
                    print(f"UYARI: Boş içerik atlanıyor: {json_file.name}")
                    continue
                    
                questions = json.loads(content)
                
                # Liste mi kontrol et
                if not isinstance(questions, list):
                    print(f"UYARI: Geçersiz format (liste değil): {json_file.name}")
                    continue
                
                # Boş liste mi kontrol et
                if not questions:
                    print(f"UYARI: Boş liste atlanıyor: {json_file.name}")
                    continue
                
                # Her soruyu validate et
                valid_questions = []
                for q in questions:
                    if not isinstance(q, dict):
                        continue
                    if "question_id" not in q or "question_text" not in q or "options" not in q:
                        print(f"UYARI: Eksik alan içeren soru atlanıyor: {q.get('question_id', 'unknown')}")
                        continue
                    if not isinstance(q["options"], list) or len(q["options"]) < 2:
                        print(f"UYARI: Yetersiz seçenek içeren soru atlanıyor: {q.get('question_id', 'unknown')}")
                        continue
                    valid_questions.append(q)
                
                if valid_questions:
                    all_questions.extend(valid_questions)
                    print(f"✓ {len(valid_questions)} soru yüklendi: {json_file.name}")
                else:
                    print(f"UYARI: Hiç geçerli soru bulunamadı: {json_file.name}")
                    
        except json.JSONDecodeError as e:
            print(f"HATA: JSON parse hatası - {json_file.name}: {e}")
        except Exception as e:
            print(f"HATA: Dosya okuma hatası - {json_file.name}: {e}")
    
    print(f"TOPLAM: {len(all_questions)} quiz sorusu yüklendi")
    return all_questions


def get_daily_quiz_seed(target_date: date) -> int:
    """Generate a consistent seed for a given date"""
    return int(target_date.strftime("%Y%m%d"))


def select_daily_questions(target_date: date, count: int = DAILY_QUIZ_COUNT) -> List[Dict[str, Any]]:
    """Select consistent set of questions for a given date with failsafe"""
    all_questions = load_all_quiz_questions()
    
    if not all_questions:
        print(f"UYARI: Hiç quiz sorusu bulunamadı!")
        return []
    
    # Yeterli soru var mı kontrol et
    available_count = len(all_questions)
    if available_count < count:
        print(f"UYARI: İstenilen {count} soru yok, sadece {available_count} soru mevcut")
        count = available_count
    
    # Use date-based seed for consistent daily selection
    seed = get_daily_quiz_seed(target_date)
    rng = random.Random(seed)
    
    # Shuffle with consistent seed
    shuffled = all_questions.copy()
    rng.shuffle(shuffled)
    
    selected = shuffled[:count]
    print(f"✓ {len(selected)} soru seçildi (tarih: {target_date})")
    return selected


def remove_correct_answers(questions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Remove is_correct field from options for client response"""
    cleaned = []
    for q in questions:
        q_copy = q.copy()
        if "options" in q_copy:
            # is_correct alanını kaldır
            q_copy["options"] = [
                {k: v for k, v in opt.items() if k != "is_correct"}
                for opt in q_copy["options"]
            ]
        cleaned.append(q_copy)
    return cleaned


@app.get("/quiz/daily", response_model=DailyQuizResponse)
def get_daily_quiz(current_user: Dict[str, Any] = Depends(get_current_active_user)):
    """Get today's daily quiz questions"""
    user_id = current_user["user_id"]
    today = date.today()
    today_str = today.isoformat()
    
    # Check if user already completed today's quiz
    completion_key = f"{user_id}:{today_str}"
    completion_data = quiz_completions.get(completion_key)
    
    # Select today's questions
    questions = select_daily_questions(today, DAILY_QUIZ_COUNT)
    
    # Eğer hiç soru yoksa hata döndür
    if not questions:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Quiz soruları şu anda yüklenemiyor. Lütfen daha sonra tekrar deneyin."
        )
    
    if completion_data:
        # User already completed today's quiz
        return DailyQuizResponse(
            date=today_str,
            questions=remove_correct_answers(questions),
            completed=True,
            user_score=completion_data.get("correct_count", 0)
        )
    
    # Return questions without correct answers
    return DailyQuizResponse(
        date=today_str,
        questions=remove_correct_answers(questions),
        completed=False,
        user_score=None
    )


@app.post("/quiz/submit", response_model=QuizSubmitResponse)
def submit_quiz(
    payload: QuizSubmitRequest,
    current_user: Dict[str, Any] = Depends(get_current_active_user)
):
    """Submit quiz answers and calculate score"""
    user_id = current_user["user_id"]
    quiz_date = payload.date
    
    # Check if already submitted today
    completion_key = f"{user_id}:{quiz_date}"
    if completion_key in quiz_completions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu günün quiz'ini zaten tamamladınız!"
        )
    
    # Load today's questions with correct answers
    try:
        target_date = date.fromisoformat(quiz_date)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz tarih formatı"
        )
    
    questions = select_daily_questions(target_date, DAILY_QUIZ_COUNT)
    
    # Create question lookup
    questions_map = {q["question_id"]: q for q in questions}
    
    # Grade answers
    results = []
    correct_count = 0
    
    for answer in payload.answers:
        question = questions_map.get(answer.question_id)
        if not question:
            continue
        
        options = question.get("options", [])
        if 0 <= answer.selected_option_index < len(options):
            is_correct = options[answer.selected_option_index].get("is_correct", False)
            if is_correct:
                correct_count += 1
            
            results.append({
                "question_id": answer.question_id,
                "selected_index": answer.selected_option_index,
                "is_correct": is_correct,
                "correct_index": next(
                    (i for i, opt in enumerate(options) if opt.get("is_correct")),
                    None
                )
            })
    
    # Calculate XP
    xp_earned = correct_count * XP_PER_CORRECT_ANSWER
    if correct_count == len(questions):
        xp_earned += XP_PERFECT_BONUS  # Perfect bonus!
    
    # Save completion
    quiz_completions[completion_key] = {
        "user_id": user_id,
        "date": quiz_date,
        "correct_count": correct_count,
        "total_questions": len(questions),
        "xp_earned": xp_earned,
        "completed_at": datetime.utcnow().isoformat()
    }
    
    # Add XP to user
    ensure_score_record(user_id)
    scores[user_id] = scores.get(user_id, 0) + xp_earned
    
    # Log XP event
    event_payload = {
        "ts": datetime.utcnow().isoformat(),
        "user_id": user_id,
        "verb": "daily_quiz_completed",
        "amount": xp_earned,
        "ref_id": f"quiz:{quiz_date}",
    }
    xp_events[f"{user_id}:quiz:{quiz_date}"] = event_payload
    
    return QuizSubmitResponse(
        correct_count=correct_count,
        total_questions=len(questions),
        xp_earned=xp_earned,
        new_total_xp=scores[user_id],
        results=results
    )


@app.post("/quiz/check-answer", response_model=QuizCheckAnswerResponse)
def check_quiz_answer(
    payload: QuizCheckAnswerRequest,
    current_user: Dict[str, Any] = Depends(get_current_active_user)
):
    """Check if a single answer is correct (for instant feedback)"""
    try:
        target_date = date.fromisoformat(payload.date)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz tarih formatı"
        )
    
    # Get today's questions with correct answers
    questions = select_daily_questions(target_date, DAILY_QUIZ_COUNT)
    questions_map = {q["question_id"]: q for q in questions}
    
    question = questions_map.get(payload.question_id)
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Soru bulunamadı"
        )
    
    options = question.get("options", [])
    if payload.selected_option_index < 0 or payload.selected_option_index >= len(options):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz seçenek indeksi"
        )
    
    # Check if correct
    is_correct = options[payload.selected_option_index].get("is_correct", False)
    
    # Find correct answer index
    correct_index = next(
        (i for i, opt in enumerate(options) if opt.get("is_correct")),
        0
    )
    
    return QuizCheckAnswerResponse(
        is_correct=is_correct,
        correct_option_index=correct_index
    )


@app.get("/quiz/status")
def get_quiz_status(current_user: Dict[str, Any] = Depends(get_current_active_user)):
    """Check if user has completed today's quiz"""
    user_id = current_user["user_id"]
    today_str = date.today().isoformat()
    completion_key = f"{user_id}:{today_str}"
    
    completion_data = quiz_completions.get(completion_key)
    
    if completion_data:
        return {
            "completed": True,
            "date": today_str,
            "score": completion_data.get("correct_count", 0),
            "total": completion_data.get("total_questions", DAILY_QUIZ_COUNT),
            "xp_earned": completion_data.get("xp_earned", 0)
        }
    
    return {
        "completed": False,
        "date": today_str
    }

