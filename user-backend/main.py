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
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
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

            CREATE TABLE IF NOT EXISTS event_reviews (
                id          SERIAL      PRIMARY KEY,
                event_id    TEXT        NOT NULL,
                user_id     TEXT        NOT NULL,
                display_name TEXT,
                rating      SMALLINT    NOT NULL CHECK (rating BETWEEN 1 AND 5),
                body        TEXT        NOT NULL,
                created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (event_id, user_id)
            );
            CREATE INDEX IF NOT EXISTS idx_reviews_event ON event_reviews (event_id);

            CREATE TABLE IF NOT EXISTS trips (
                id              SERIAL PRIMARY KEY,
                trip_id         TEXT NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
                owner_id        TEXT NOT NULL,
                event_id        TEXT NOT NULL,
                event_name      TEXT,
                event_payload   JSONB NOT NULL DEFAULT '{}',
                title           TEXT NOT NULL,
                description     TEXT,
                trip_date       DATE,
                status          TEXT NOT NULL DEFAULT 'planning',
                created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS trip_members (
                id           SERIAL PRIMARY KEY,
                trip_id      TEXT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
                user_id      TEXT NOT NULL,
                display_name TEXT,
                role         TEXT NOT NULL DEFAULT 'member',
                joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE(trip_id, user_id)
            );
            CREATE TABLE IF NOT EXISTS trip_notes (
                id          SERIAL PRIMARY KEY,
                trip_id     TEXT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
                author_id   TEXT NOT NULL,
                author_name TEXT,
                content     TEXT NOT NULL,
                created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS trip_expenses (
                id           SERIAL PRIMARY KEY,
                trip_id      TEXT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
                paid_by      TEXT NOT NULL,
                paid_by_name TEXT,
                description  TEXT NOT NULL,
                amount       NUMERIC(10,2) NOT NULL,
                split_among  TEXT[] NOT NULL DEFAULT '{}',
                created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS trip_photos (
                id            SERIAL PRIMARY KEY,
                trip_id       TEXT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
                uploaded_by   TEXT NOT NULL,
                uploader_name TEXT,
                caption       TEXT,
                url           TEXT NOT NULL,
                uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS trip_board_items (
                id            SERIAL PRIMARY KEY,
                trip_id       TEXT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
                item_id       TEXT NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
                title         TEXT NOT NULL,
                description   TEXT,
                status        TEXT NOT NULL DEFAULT 'to_plan',
                priority      TEXT NOT NULL DEFAULT 'medium',
                assigned_to   TEXT,
                assigned_name TEXT,
                due_date      DATE,
                position      INTEGER NOT NULL DEFAULT 0,
                created_by    TEXT NOT NULL,
                created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
    conn.commit()
    conn.close()
    log.info("DB tables ready (pinned_events, event_reviews, trips + sub-tables).")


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


@app.get("/api/users/exists")
def user_exists(user_id: str = Query(...)):
    """Check if a user_id exists in user_profiles. Used when adding trip members."""
    try:
        resp = httpx.get(f"{USER_CONTEXT_URL}/user/profile/{user_id}", timeout=5)
        if resp.status_code == 200:
            data = resp.json()
            # user-context returns a profile even for unknown users (with defaults)
            # so also verify against DB directly
            conn = get_db()
            try:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT user_id, display_name FROM user_profiles WHERE user_id = %s",
                        (user_id,),
                    )
                    row = cur.fetchone()
            finally:
                conn.close()
            if row:
                return {"exists": True, "user_id": row[0], "display_name": row[1] or row[0]}
    except Exception as exc:
        log.error("user_exists check failed: %s", exc)
    return {"exists": False}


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
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{USER_CONTEXT_URL}/user/calendar/import",
                params={"user_id": user_id, "days": days},
                files={"file": (file.filename, content, file.content_type or "text/calendar")},
            )
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:
        log.error("Calendar import failed: %s", exc)
        raise HTTPException(status_code=502, detail=str(exc))


# ── Reviews ───────────────────────────────────────────────────────────────────
class ReviewRequest(BaseModel):
    event_id: str
    user_id: str = "demo-user"
    display_name: str | None = None
    rating: int        # 1–5
    body: str


@app.get("/api/reviews")
def get_reviews(event_id: str = Query(...)):
    """Fetch all reviews for a given event, newest first."""
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, user_id, display_name, rating, body, created_at
                FROM event_reviews
                WHERE event_id = %s
                ORDER BY created_at DESC
                """,
                (event_id,),
            )
            rows = cur.fetchall()
    finally:
        conn.close()
    return {
        "event_id": event_id,
        "reviews": [
            {
                "id":           r[0],
                "user_id":      r[1],
                "display_name": r[2] or r[1],
                "rating":       r[3],
                "body":         r[4],
                "created_at":   r[5].isoformat(),
            }
            for r in rows
        ],
        "avg_rating": round(sum(r[3] for r in rows) / len(rows), 1) if rows else None,
    }


@app.post("/api/reviews", status_code=201)
def post_review(req: ReviewRequest):
    """Submit or update a review for an event."""
    if not 1 <= req.rating <= 5:
        raise HTTPException(status_code=400, detail="Rating must be 1–5.")
    if not req.body.strip():
        raise HTTPException(status_code=400, detail="Review body cannot be empty.")
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO event_reviews (event_id, user_id, display_name, rating, body)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (event_id, user_id) DO UPDATE
                    SET rating = EXCLUDED.rating,
                        body   = EXCLUDED.body,
                        display_name = EXCLUDED.display_name,
                        created_at = NOW()
                """,
                (req.event_id, req.user_id, req.display_name, req.rating, req.body.strip()),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    log.info("Review by '%s' for event '%s' saved (rating=%d).", req.user_id, req.event_id, req.rating)
    return {"message": "Review saved.", "event_id": req.event_id}


@app.delete("/api/reviews")
def delete_review(event_id: str = Query(...), user_id: str = Query(...)):
    """Delete the current user's review for an event."""
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM event_reviews WHERE event_id = %s AND user_id = %s",
                (event_id, user_id),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Review deleted.", "event_id": event_id}


# ═══════════════════════════════════════════════════════════════════════════════
# ── TRIPS  ────────────────────────────────────────────────────────────────────
# ═══════════════════════════════════════════════════════════════════════════════

import json as _json
from typing import Optional, List

class TripCreate(BaseModel):
    owner_id: str
    event_id: str
    event_name: str | None = None
    event_payload: dict = {}
    title: str
    description: str | None = None
    trip_date: str | None = None

class TripMemberAdd(BaseModel):
    user_id: str
    display_name: str | None = None

class TripNoteCreate(BaseModel):
    author_id: str
    author_name: str | None = None
    content: str

class TripNoteUpdate(BaseModel):
    content: str

class TripExpenseCreate(BaseModel):
    paid_by: str
    paid_by_name: str | None = None
    description: str
    amount: float
    split_among: list[str]

class TripPhotoCreate(BaseModel):
    uploaded_by: str
    uploader_name: str | None = None
    caption: str | None = None
    url: str

class TripStatusUpdate(BaseModel):
    status: str

class BoardItemCreate(BaseModel):
    title: str
    description: str | None = None
    status: str = "to_plan"
    priority: str = "medium"
    assigned_to: str | None = None
    assigned_name: str | None = None
    due_date: str | None = None
    created_by: str

class BoardItemUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    status: str | None = None
    priority: str | None = None
    assigned_to: str | None = None
    assigned_name: str | None = None
    due_date: str | None = None
    position: int | None = None

class BoardReorderItem(BaseModel):
    item_id: str
    status: str
    position: int

class BoardReorder(BaseModel):
    updates: list[BoardReorderItem]


def _trip_row(r):
    return {
        "trip_id":       r[0],
        "owner_id":      r[1],
        "event_id":      r[2],
        "event_name":    r[3],
        "event_payload": r[4] if isinstance(r[4], dict) else (_json.loads(r[4]) if r[4] else {}),
        "title":         r[5],
        "description":   r[6],
        "trip_date":     r[7].isoformat() if r[7] else None,
        "status":        r[8],
        "created_at":    r[9].isoformat(),
        "updated_at":    r[10].isoformat(),
    }

def _member_row(r):
    return {"user_id": r[0], "display_name": r[1] or r[0], "role": r[2], "joined_at": r[3].isoformat()}

def _note_row(r):
    return {"id": r[0], "author_id": r[1], "author_name": r[2] or r[1], "content": r[3],
            "created_at": r[4].isoformat(), "updated_at": r[5].isoformat()}

def _expense_row(r):
    return {"id": r[0], "paid_by": r[1], "paid_by_name": r[2] or r[1], "description": r[3],
            "amount": float(r[4]), "split_among": list(r[5]), "created_at": r[6].isoformat()}

def _photo_row(r):
    return {"id": r[0], "uploaded_by": r[1], "uploader_name": r[2] or r[1],
            "caption": r[3], "url": r[4], "uploaded_at": r[5].isoformat()}

def _board_row(r):
    return {"id": r[0], "item_id": r[1], "title": r[2], "description": r[3], "status": r[4],
            "priority": r[5], "assigned_to": r[6], "assigned_name": r[7] or r[6],
            "due_date": r[8].isoformat() if r[8] else None, "position": r[9],
            "created_by": r[10], "created_at": r[11].isoformat()}


# ── POST /api/trips ────────────────────────────────────────────────────────────
@app.post("/api/trips", status_code=201)
def create_trip(req: TripCreate):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO trips (owner_id, event_id, event_name, event_payload, title, description, trip_date)
                VALUES (%s, %s, %s, %s::jsonb, %s, %s, %s)
                RETURNING trip_id
                """,
                (req.owner_id, req.event_id, req.event_name,
                 _json.dumps(req.event_payload), req.title, req.description,
                 req.trip_date),
            )
            trip_id = cur.fetchone()[0]
            cur.execute(
                "INSERT INTO trip_members (trip_id, user_id, display_name, role) VALUES (%s, %s, %s, 'owner')",
                (trip_id, req.owner_id, req.owner_id),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"trip_id": trip_id, "message": "Trip created."}


# ── GET /api/trips?user_id= ────────────────────────────────────────────────────
@app.get("/api/trips")
def list_trips(user_id: str = Query(...)):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.trip_id, t.owner_id, t.event_id, t.event_name, t.event_payload,
                       t.title, t.description, t.trip_date, t.status, t.created_at, t.updated_at,
                       (SELECT COUNT(*) FROM trip_members mc WHERE mc.trip_id = t.trip_id) AS member_count,
                       COALESCE((SELECT SUM(amount) FROM trip_expenses ec WHERE ec.trip_id = t.trip_id), 0) AS total_expense
                FROM trips t
                WHERE EXISTS (
                    SELECT 1 FROM trip_members m
                    WHERE m.trip_id = t.trip_id AND m.user_id = %s
                )
                ORDER BY t.created_at DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    finally:
        conn.close()
    result = []
    for r in rows:
        trip = _trip_row(r[:11])
        trip["member_count"]   = r[11]
        trip["total_expense"]  = float(r[12])
        result.append(trip)
    return {"trips": result}


# ── GET /api/trips/{trip_id} ───────────────────────────────────────────────────
@app.get("/api/trips/{trip_id}")
def get_trip(trip_id: str):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT trip_id,owner_id,event_id,event_name,event_payload,title,description,trip_date,status,created_at,updated_at FROM trips WHERE trip_id=%s",
                (trip_id,),
            )
            t = cur.fetchone()
            if not t: raise HTTPException(status_code=404, detail="Trip not found")
            trip = _trip_row(t)

            cur.execute("SELECT user_id,display_name,role,joined_at FROM trip_members WHERE trip_id=%s ORDER BY joined_at", (trip_id,))
            trip["members"] = [_member_row(r) for r in cur.fetchall()]

            cur.execute("SELECT id,author_id,author_name,content,created_at,updated_at FROM trip_notes WHERE trip_id=%s ORDER BY created_at DESC", (trip_id,))
            trip["notes"] = [_note_row(r) for r in cur.fetchall()]

            cur.execute("SELECT id,paid_by,paid_by_name,description,amount,split_among,created_at FROM trip_expenses WHERE trip_id=%s ORDER BY created_at DESC", (trip_id,))
            trip["expenses"] = [_expense_row(r) for r in cur.fetchall()]

            cur.execute("SELECT id,uploaded_by,uploader_name,caption,url,uploaded_at FROM trip_photos WHERE trip_id=%s ORDER BY uploaded_at DESC", (trip_id,))
            trip["photos"] = [_photo_row(r) for r in cur.fetchall()]
    finally:
        conn.close()
    return trip


# ── DELETE /api/trips/{trip_id} ───────────────────────────────────────────────
@app.delete("/api/trips/{trip_id}")
def delete_trip(trip_id: str, user_id: str = Query(...)):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT owner_id FROM trips WHERE trip_id=%s", (trip_id,))
            row = cur.fetchone()
            if not row: raise HTTPException(status_code=404, detail="Trip not found")
            if row[0] != user_id: raise HTTPException(status_code=403, detail="Only the owner can delete a trip")
            cur.execute("DELETE FROM trips WHERE trip_id=%s", (trip_id,))
        conn.commit()
    except HTTPException: raise
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Trip deleted."}


# ── PATCH /api/trips/{trip_id}/status ─────────────────────────────────────────
@app.patch("/api/trips/{trip_id}/status")
def update_trip_status(trip_id: str, req: TripStatusUpdate):
    valid = {"planning", "confirmed", "completed", "cancelled"}
    if req.status not in valid:
        raise HTTPException(status_code=400, detail=f"status must be one of {valid}")
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("UPDATE trips SET status=%s, updated_at=NOW() WHERE trip_id=%s RETURNING trip_id", (req.status, trip_id))
            if not cur.fetchone(): raise HTTPException(status_code=404, detail="Trip not found")
        conn.commit()
    except HTTPException: raise
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Status updated.", "status": req.status}


# ── POST /api/trips/{trip_id}/members ─────────────────────────────────────────
@app.post("/api/trips/{trip_id}/members", status_code=201)
def add_member(trip_id: str, req: TripMemberAdd):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO trip_members (trip_id, user_id, display_name) VALUES (%s,%s,%s) ON CONFLICT (trip_id,user_id) DO NOTHING",
                (trip_id, req.user_id, req.display_name or req.user_id),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Member added."}


# ── DELETE /api/trips/{trip_id}/members/{uid} ─────────────────────────────────
@app.delete("/api/trips/{trip_id}/members/{uid}")
def remove_member(trip_id: str, uid: str, requester_id: str = Query(...)):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT owner_id FROM trips WHERE trip_id=%s", (trip_id,))
            row = cur.fetchone()
            if not row: raise HTTPException(status_code=404, detail="Trip not found")
            if row[0] != requester_id: raise HTTPException(status_code=403, detail="Only owner can remove members")
            cur.execute("DELETE FROM trip_members WHERE trip_id=%s AND user_id=%s AND role != 'owner'", (trip_id, uid))
        conn.commit()
    except HTTPException: raise
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Member removed."}


# ── POST /api/trips/{trip_id}/notes ───────────────────────────────────────────
@app.post("/api/trips/{trip_id}/notes", status_code=201)
def add_note(trip_id: str, req: TripNoteCreate):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO trip_notes (trip_id, author_id, author_name, content) VALUES (%s,%s,%s,%s) RETURNING id",
                (trip_id, req.author_id, req.author_name or req.author_id, req.content),
            )
            note_id = cur.fetchone()[0]
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Note added.", "id": note_id}


# ── PUT /api/trips/{trip_id}/notes/{note_id} ──────────────────────────────────
@app.put("/api/trips/{trip_id}/notes/{note_id}")
def update_note(trip_id: str, note_id: int, req: TripNoteUpdate, user_id: str = Query(...)):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT author_id FROM trip_notes WHERE id=%s AND trip_id=%s", (note_id, trip_id))
            row = cur.fetchone()
            if not row: raise HTTPException(status_code=404, detail="Note not found")
            if row[0] != user_id: raise HTTPException(status_code=403, detail="Not your note")
            cur.execute("UPDATE trip_notes SET content=%s, updated_at=NOW() WHERE id=%s", (req.content, note_id))
        conn.commit()
    except HTTPException: raise
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Note updated."}


# ── DELETE /api/trips/{trip_id}/notes/{note_id} ───────────────────────────────
@app.delete("/api/trips/{trip_id}/notes/{note_id}")
def delete_note(trip_id: str, note_id: int, user_id: str = Query(...)):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT author_id FROM trip_notes WHERE id=%s AND trip_id=%s", (note_id, trip_id))
            row = cur.fetchone()
            if not row: raise HTTPException(status_code=404, detail="Note not found")
            if row[0] != user_id: raise HTTPException(status_code=403, detail="Not your note")
            cur.execute("DELETE FROM trip_notes WHERE id=%s", (note_id,))
        conn.commit()
    except HTTPException: raise
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Note deleted."}


# ── POST /api/trips/{trip_id}/expenses ────────────────────────────────────────
@app.post("/api/trips/{trip_id}/expenses", status_code=201)
def add_expense(trip_id: str, req: TripExpenseCreate):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO trip_expenses (trip_id,paid_by,paid_by_name,description,amount,split_among) VALUES (%s,%s,%s,%s,%s,%s) RETURNING id",
                (trip_id, req.paid_by, req.paid_by_name or req.paid_by, req.description, req.amount, req.split_among),
            )
            exp_id = cur.fetchone()[0]
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Expense added.", "id": exp_id}


# ── DELETE /api/trips/{trip_id}/expenses/{expense_id} ─────────────────────────
@app.delete("/api/trips/{trip_id}/expenses/{expense_id}")
def delete_expense(trip_id: str, expense_id: int):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM trip_expenses WHERE id=%s AND trip_id=%s", (expense_id, trip_id))
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Expense deleted."}


# ── GET /api/trips/{trip_id}/expenses/summary ─────────────────────────────────
@app.get("/api/trips/{trip_id}/expenses/summary")
def expense_summary(trip_id: str):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT user_id, display_name FROM trip_members WHERE trip_id=%s", (trip_id,))
            members = {r[0]: (r[1] or r[0]) for r in cur.fetchall()}
            cur.execute("SELECT paid_by, paid_by_name, amount, split_among FROM trip_expenses WHERE trip_id=%s", (trip_id,))
            expenses = cur.fetchall()
    finally:
        conn.close()

    net = {uid: 0.0 for uid in members}
    for paid_by, paid_by_name, amount, split_among in expenses:
        amount = float(amount)
        split = [s for s in split_among if s in net]
        if not split: continue
        share = amount / len(split)
        if paid_by in net: net[paid_by] += amount
        for uid in split: net[uid] -= share
        if paid_by in net: net[paid_by] += 0  # already added above

    # Greedy settlement algorithm
    creditors = sorted([(uid, v) for uid, v in net.items() if v > 0.001], key=lambda x: -x[1])
    debtors   = sorted([(uid, -v) for uid, v in net.items() if v < -0.001], key=lambda x: -x[1])
    settlements = []
    ci, di = 0, 0
    while ci < len(creditors) and di < len(debtors):
        cuid, camt = creditors[ci]
        duid, damt = debtors[di]
        settle = min(camt, damt)
        settlements.append({
            "from": duid, "from_name": members.get(duid, duid),
            "to": cuid, "to_name": members.get(cuid, cuid),
            "amount": round(settle, 2),
        })
        creditors[ci] = (cuid, camt - settle)
        debtors[di]   = (duid, damt - settle)
        if creditors[ci][1] < 0.001: ci += 1
        if debtors[di][1]   < 0.001: di += 1

    return {"settlements": settlements}


# ── POST /api/trips/{trip_id}/photos ──────────────────────────────────────────
@app.post("/api/trips/{trip_id}/photos", status_code=201)
def add_photo(trip_id: str, req: TripPhotoCreate):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO trip_photos (trip_id,uploaded_by,uploader_name,caption,url) VALUES (%s,%s,%s,%s,%s) RETURNING id",
                (trip_id, req.uploaded_by, req.uploader_name or req.uploaded_by, req.caption, req.url),
            )
            photo_id = cur.fetchone()[0]
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Photo added.", "id": photo_id}


# ── DELETE /api/trips/{trip_id}/photos/{photo_id} ─────────────────────────────
@app.delete("/api/trips/{trip_id}/photos/{photo_id}")
def delete_photo(trip_id: str, photo_id: int, user_id: str = Query(...)):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT uploaded_by FROM trip_photos WHERE id=%s AND trip_id=%s", (photo_id, trip_id))
            row = cur.fetchone()
            if not row: raise HTTPException(status_code=404, detail="Photo not found")
            if row[0] != user_id: raise HTTPException(status_code=403, detail="Not your photo")
            cur.execute("DELETE FROM trip_photos WHERE id=%s", (photo_id,))
        conn.commit()
    except HTTPException: raise
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Photo deleted."}


# ── GET /api/trips/{trip_id}/board ────────────────────────────────────────────
@app.get("/api/trips/{trip_id}/board")
def get_board(trip_id: str):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id,item_id,title,description,status,priority,assigned_to,assigned_name,due_date,position,created_by,created_at FROM trip_board_items WHERE trip_id=%s ORDER BY position ASC",
                (trip_id,),
            )
            items = [_board_row(r) for r in cur.fetchall()]
    finally:
        conn.close()
    board = {"to_plan": [], "confirmed": [], "in_progress": [], "done": []}
    for item in items:
        col = item["status"]
        if col in board: board[col].append(item)
    return board


# ── POST /api/trips/{trip_id}/board ───────────────────────────────────────────
@app.post("/api/trips/{trip_id}/board", status_code=201)
def add_board_item(trip_id: str, req: BoardItemCreate):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT COALESCE(MAX(position),0)+1 FROM trip_board_items WHERE trip_id=%s AND status=%s", (trip_id, req.status))
            pos = cur.fetchone()[0]
            cur.execute(
                """INSERT INTO trip_board_items
                   (trip_id,title,description,status,priority,assigned_to,assigned_name,due_date,position,created_by)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING item_id""",
                (trip_id, req.title, req.description, req.status, req.priority,
                 req.assigned_to, req.assigned_name, req.due_date, pos, req.created_by),
            )
            item_id = cur.fetchone()[0]
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Board item created.", "item_id": item_id}


# ── PUT /api/trips/{trip_id}/board/{item_id} ──────────────────────────────────
@app.put("/api/trips/{trip_id}/board/{item_id}")
def update_board_item(trip_id: str, item_id: str, req: BoardItemUpdate):
    fields, vals = [], []
    for col, val in [("title", req.title), ("description", req.description), ("status", req.status),
                     ("priority", req.priority), ("assigned_to", req.assigned_to),
                     ("assigned_name", req.assigned_name), ("due_date", req.due_date), ("position", req.position)]:
        if val is not None:
            fields.append(f"{col}=%s")
            vals.append(val)
    if not fields:
        return {"message": "Nothing to update."}
    fields.append("updated_at=NOW()")
    vals += [item_id, trip_id]
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(f"UPDATE trip_board_items SET {', '.join(fields)} WHERE item_id=%s AND trip_id=%s", vals)
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Board item updated."}


# ── DELETE /api/trips/{trip_id}/board/{item_id} ───────────────────────────────
@app.delete("/api/trips/{trip_id}/board/{item_id}")
def delete_board_item(trip_id: str, item_id: str):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM trip_board_items WHERE item_id=%s AND trip_id=%s", (item_id, trip_id))
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Board item deleted."}


# ── PATCH /api/trips/{trip_id}/board/reorder ──────────────────────────────────
@app.patch("/api/trips/{trip_id}/board/reorder")
def reorder_board(trip_id: str, req: BoardReorder):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            for upd in req.updates:
                cur.execute(
                    "UPDATE trip_board_items SET status=%s, position=%s, updated_at=NOW() WHERE item_id=%s AND trip_id=%s",
                    (upd.status, upd.position, upd.item_id, trip_id),
                )
        conn.commit()
    except Exception as exc:
        conn.rollback(); raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
    return {"message": "Board reordered."}


# ── GET /api/users/search?q=&exclude_trip= ────────────────────────────────────
# Returns distinct user_ids from pinned_events that match the query string,
# excluding users already in the given trip (optional).
@app.get("/api/users/search")
def search_users(q: str = Query(default=""), exclude_trip: str = Query(default="")):
    if len(q) < 1:
        return {"users": []}
    conn = get_db()
    try:
        with conn.cursor() as cur:
            # Gather distinct user_ids from pinned_events + trip_members
            cur.execute(
                """
                SELECT DISTINCT user_id FROM (
                    SELECT user_id FROM pinned_events
                    UNION
                    SELECT user_id FROM trip_members
                ) all_users
                WHERE user_id ILIKE %s
                ORDER BY user_id
                LIMIT 10
                """,
                (f"%{q}%",),
            )
            users = [r[0] for r in cur.fetchall()]

            # Exclude members already in the trip
            if exclude_trip:
                cur.execute(
                    "SELECT user_id FROM trip_members WHERE trip_id = %s",
                    (exclude_trip,),
                )
                already_in = {r[0] for r in cur.fetchall()}
                users = [u for u in users if u not in already_in]
    finally:
        conn.close()
    return {"users": users}
