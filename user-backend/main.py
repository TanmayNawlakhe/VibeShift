"""
user-backend  (Service 6 — API Gateway FastAPI)
================================================
The single backend the Next.js frontend talks to.

Endpoints
---------
GET  /api/recommendations  – pull top-5 from Redis
POST /api/mood             – forward mood + location to user-context
POST /api/plan             – pin an event to the user's dashboard (Postgres)
GET  /api/plan             – fetch pinned events for the user
GET  /health
"""

import json
import logging
import os

import httpx
import psycopg2
import redis as redis_lib
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [user-backend] %(levelname)s — %(message)s",
)
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
REDIS_HOST       = os.getenv("REDIS_HOST", "redis")
REDIS_PORT       = int(os.getenv("REDIS_PORT", "6379"))
USER_CONTEXT_URL = os.getenv("USER_CONTEXT_URL", "http://user-context:8001")
RECO_ENGINE_URL  = os.getenv("RECO_ENGINE_URL", "http://recommendation-engine:8002")
FRONTEND_ORIGIN  = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")

DB_HOST = os.getenv("DB_HOST", "postgres")
DB_PORT = int(os.getenv("DB_PORT", "5432"))
DB_NAME = os.getenv("DB_NAME", "vibeshift")
DB_USER = os.getenv("DB_USER", "vibeshift")
DB_PASS = os.getenv("DB_PASS", "vibeshift")

# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(title="VibeShift — user-backend (API Gateway)", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN, "http://frontend:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-User-Id"],
)


# ── Helpers ───────────────────────────────────────────────────────────────────
def get_redis() -> redis_lib.Redis:
    return redis_lib.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


def get_db():
    return psycopg2.connect(
        host=DB_HOST, port=DB_PORT, dbname=DB_NAME,
        user=DB_USER, password=DB_PASS,
    )


def init_db():
    conn = get_db()
    with conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS pinned_events (
                id          SERIAL      PRIMARY KEY,
                user_id     TEXT        NOT NULL,
                event_id    TEXT        NOT NULL,
                category    TEXT,
                name        TEXT,
                vibe        TEXT,
                payload     JSONB       NOT NULL DEFAULT '{}',
                pinned_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (user_id, event_id)
            );
            ALTER TABLE pinned_events ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT TRUE;
            """
        )
    conn.commit()
    conn.close()
    log.info("pinned_events table ready.")


@app.on_event("startup")
def startup():
    init_db()


# ── Schemas ───────────────────────────────────────────────────────────────────
class MoodRequest(BaseModel):
    user_id: str = "demo-user"
    moods: list[str]             # e.g. ["Energetic", "Happy", "Bored"]
    lat: float | None = None
    lon: float | None = None
    city: str | None = None


class PlanRequest(BaseModel):
    user_id: str = "demo-user"
    event: dict                  # full enriched event payload


class ProfileRequest(BaseModel):
    user_id: str = "demo-user"
    display_name: str | None = None
    liked_moods: list[str] = []
    preferences: dict = {}
    phone: str | None = None
    city: str | None = None
    notifications_enabled: bool = True


# ── Routes ────────────────────────────────────────────────────────────────────
@app.get("/api/profile")
def get_profile(user_id: str = Query(default="demo-user")):
    """Proxy to user-context for full profile data."""
    try:
        resp = httpx.get(f"{USER_CONTEXT_URL}/user/profile/{user_id}", timeout=5)
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Could not fetch profile: %s", exc)
        return {"user_id": user_id, "liked_moods": [], "preferences": {}, "phone": "", "city": "Planet Earth", "notifications_enabled": True}


@app.post("/api/profile")
def update_profile(req: ProfileRequest):
    """Proxy to user-context to save profile data."""
    try:
        resp = httpx.post(f"{USER_CONTEXT_URL}/user/profile", json=req.dict(), timeout=5)
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Could not save profile: %s", exc)
        raise HTTPException(status_code=502, detail="Context service unreachable")


@app.get("/api/lookup")
def lookup_user(display_name: str = Query(..., description="Display name to look up")):
    """Look up an existing user by display name (case-insensitive). Returns {found, user_id, display_name}."""
    try:
        resp = httpx.get(
            f"{USER_CONTEXT_URL}/user/lookup",
            params={"display_name": display_name},
            timeout=5,
        )
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Lookup failed for '%s': %s", display_name, exc)
        return {"found": False}


@app.get("/health")
def health():
    return {"status": "ok", "service": "user-backend"}


@app.get("/api/recommendations")
def get_recommendations(
    user_id: str    = Query(default="demo-user", description="User ID"),
    limit: int      = Query(default=10, ge=1, le=50),
    local_only: bool = Query(default=False, description="Only show events within 50 km"),
):
    """
    Proxy to recommendation-engine's on-demand /recommend endpoint.
    The engine fetches this user's state from user-context, scores the
    live event pool, and returns personalised top-N results.
    """
    try:
        resp = httpx.get(
            f"{RECO_ENGINE_URL}/recommend",
            params={"user_id": user_id, "limit": limit, "local_only": str(local_only).lower()},
            timeout=10,
        )
        resp.raise_for_status()
        data = resp.json()
        log.info(
            "Served %d recommendations for user '%s' (pool=%s, scored=%s, local_only=%s).",
            len(data.get("recommendations", [])),
            user_id,
            data.get("pool_size", "?"),
            data.get("scored", "?"),
            local_only,
        )
        return {"user_id": user_id, "recommendations": data.get("recommendations", []), "source": "engine", "local_only": local_only}
    except Exception as exc:
        log.error("recommendation-engine unreachable: %s", exc)
        return {"user_id": user_id, "recommendations": [], "source": "engine_unavailable"}


@app.post("/api/mood")
def update_mood(req: MoodRequest):
    """
    Forward mood update to user-context service.
    user-context will persist to Postgres + Redis and publish to Kafka.
    """
    try:
        resp = httpx.post(
            f"{USER_CONTEXT_URL}/user/state",
            json={
                "user_id": req.user_id,
                "moods":   req.moods,
                "lat":     req.lat,
                "lon":     req.lon,
                "city":    req.city,
            },
            timeout=5,
        )
        resp.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=exc.response.status_code, detail=str(exc))
    except Exception as exc:
        log.error("user-context unreachable: %s", exc)
        raise HTTPException(status_code=503, detail="Mood service temporarily unavailable.")

    log.info("Moods %s forwarded for user '%s'.", req.moods, req.user_id)
    return {"message": f"Moods set to {req.moods}.", "user_id": req.user_id}


@app.get("/api/state")
def get_user_state(user_id: str = Query(default="demo-user")):
    """Fetch current user state (moods, loc) from user-context."""
    try:
        url = f"{USER_CONTEXT_URL}/user/state/{user_id}"
        log.info("Fetching state from: %s", url)
        resp = httpx.get(url, timeout=5)
        resp.raise_for_status()
        data = resp.json()
        log.info("Received state for %s: %s", user_id, data)
        return data
    except Exception as exc:
        log.error("Could not fetch state for %s: %s", user_id, exc)
        # Default fallback so frontend doesn't crash
        return {"user_id": user_id, "moods": ["Calm"], "lat": None, "lon": None}


@app.post("/api/plan", status_code=201)
def pin_event(req: PlanRequest):
    """Save a pinned/bookmarked event to PostgreSQL."""
    event  = req.event
    ev_id  = event.get("id", "unknown")
    name   = event.get("name", "")
    cat    = event.get("category", "")
    vibe   = event.get("vibe", "")

    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO pinned_events (user_id, event_id, category, name, vibe, payload, is_pinned)
                VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                ON CONFLICT (user_id, event_id) DO UPDATE
                    SET is_pinned = TRUE, pinned_at = NOW(), payload = EXCLUDED.payload
                """,
                (req.user_id, ev_id, cat, name, vibe, json.dumps(event)),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()

    log.info("Event '%s' pinned for user '%s'.", name, req.user_id)
    return {"message": "Event pinned to your dashboard.", "event_id": ev_id}


@app.get("/api/plan")
def get_pinned(user_id: str = Query(default="demo-user")):
    """Fetch all pinned events for a user from PostgreSQL."""
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT event_id, category, name, vibe, payload, pinned_at, is_pinned
                FROM pinned_events
                WHERE user_id = %s AND is_pinned = TRUE
                ORDER BY pinned_at DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    finally:
        conn.close()

    return {
        "user_id": user_id,
        "pinned": [
            {
                "event_id":  r[0],
                "category":  r[1],
                "name":      r[2],
                "vibe":      r[3],
                "payload":   r[4],
                "pinned_at": r[5].isoformat(),
                "is_pinned": r[6] if len(r) > 6 else True,
            }
            for r in rows
        ],
    }


@app.delete("/api/plan")
def unpin_event(user_id: str = Query(...), event_id: str = Query(...)):
    """Remove a pinned event for a user (set is_pinned=false)."""
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE pinned_events SET is_pinned = FALSE WHERE user_id = %s AND event_id = %s",
                (user_id, event_id),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Event unpinned.", "event_id": event_id}


@app.get("/api/gaps")
def get_gaps(user_id: str = Query(default="demo-user")):
    """Proxy to user-context to fetch free-time gaps (real or mock)."""
    try:
        resp = httpx.get(f"{USER_CONTEXT_URL}/user/webcal", params={"user_id": user_id}, timeout=5)
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Could not fetch gaps for '%s': %s", user_id, exc)
        return {"user_id": user_id, "free_gaps": []}


@app.post("/api/gaps", status_code=201)
def save_gaps(body: dict):
    """Proxy to user-context to save user-defined free-time gaps."""
    try:
        resp = httpx.post(f"{USER_CONTEXT_URL}/user/gaps", json=body, timeout=5)
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Could not save gaps: %s", exc)
        raise HTTPException(status_code=502, detail="user-context unreachable")


@app.post("/api/calendar/import")
async def import_calendar(user_id: str = Query(...), days: int = Query(default=14), file: UploadFile = File(...)):
    """Proxy .ics file upload to user-context calendar parser."""
    try:
        content = await file.read()
        resp = httpx.post(
            f"{USER_CONTEXT_URL}/user/calendar/import",
            params={"user_id": user_id, "days": days},
            files={"file": (file.filename, content, file.content_type or "text/calendar")},
            timeout=10,
        )
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Calendar import failed: %s", exc)
        raise HTTPException(status_code=502, detail=str(exc))
