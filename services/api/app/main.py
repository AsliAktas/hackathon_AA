from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware 
from pydantic import BaseModel, Field
from typing import Optional, List, Literal
from sqlitedict import SqliteDict
from datetime import datetime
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

class Signup(BaseModel):
    user_id: str = Field(..., description="Client-generated or UUID")
    display_name: Optional[str] = None

class XpEvent(BaseModel):
    user_id: str
    verb: Literal["read","quiz_correct","share","streak","bonus","custom"]
    amount: int = Field(ge=1, le=1000)
    ref_id: Optional[str] = Field(None, description="Idempotency key, e.g., article:123:quiz")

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

@app.get("/articles")
def articles(city: Optional[str] = None, country: Optional[str] = None, limit: int = 20):
    # Demo: load from processed/articles/*.json if exists; otherwise return empty
    out = []
    root = os.path.join(DATA_DIR, "processed", "articles")
    if os.path.isdir(root):
        for name in os.listdir(root):
            if not name.endswith(".json"):
                continue
            try:
                with open(os.path.join(root, name), "r", encoding="utf-8") as f:
                    obj = json.load(f)
                # naive filter by presence of substrings in title or text
                if city and city.lower() not in json.dumps(obj, ensure_ascii=False).lower():
                    continue
                if country and country.lower() not in json.dumps(obj, ensure_ascii=False).lower():
                    continue
                out.append(obj)
                if len(out) >= limit:
                    break
            except Exception:
                continue
    return {"items": out}

@app.get("/health")
def health():
    return {"status": "ok"}
