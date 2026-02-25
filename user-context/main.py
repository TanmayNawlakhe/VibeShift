"""
user-context  (FastAPI — Service 4)
=====================================
Manages user profiles and real-time state.

Endpoints
---------
POST /user/profile            – save liked moods & preferences to PostgreSQL
POST /user/state              – update current moods + location
POST /user/gaps               – save user-defined free-time gaps (replaces mock)
POST /user/calendar/import    – parse uploaded .ics file → return free gaps
GET  /user/webcal             – return real gaps (Redis) or mock fallback
GET  /user/state/{user_id}    – read current state (used by recommendation-engine)
GET  /user/profile/{user_id}  – read full profile
GET  /health                  – liveness probe
"""

import json
import logging
import os
from datetime import datetime, date, timedelta, timezone
from typing import Optional, List
from zoneinfo import ZoneInfo

import psycopg2
import redis as redis_lib
from confluent_kafka import Producer
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, field_validator
from icalendar import Calendar

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [user-context] %(levelname)s — %(message)s",
)
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:29092")
USER_STATE_TOPIC = "user-state-updates"

DB_HOST = os.getenv("DB_HOST", "postgres")
DB_PORT = int(os.getenv("DB_PORT", "5432"))
DB_NAME = os.getenv("DB_NAME", "vibeshift")
DB_USER = os.getenv("DB_USER", "vibeshift")
DB_PASS = os.getenv("DB_PASS", "vibeshift")

REDIS_HOST = os.getenv("REDIS_HOST", "redis")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))

GAPS_TTL = 7 * 24 * 3600   # 7-day TTL for user-saved gaps
STATE_TTL = 3600            # 1-hour TTL for current state

# ── FastAPI app ───────────────────────────────────────────────────────────────
app = FastAPI(title="VibeShift — user-context", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Kafka producer (module-level singleton)
_kafka_producer: Optional[Producer] = None


def get_kafka_producer() -> Producer:
    global _kafka_producer
    if _kafka_producer is None:
        _kafka_producer = Producer({"bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS})
    return _kafka_producer


# ── DB helpers ────────────────────────────────────────────────────────────────
def get_db():
    return psycopg2.connect(
        host=DB_HOST, port=DB_PORT, dbname=DB_NAME, user=DB_USER, password=DB_PASS
    )


def init_db():
    conn = get_db()
    with conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS user_profiles (
                user_id      TEXT        PRIMARY KEY,
                display_name TEXT,
                liked_moods  TEXT[]      NOT NULL DEFAULT '{}',
                preferences  JSONB       NOT NULL DEFAULT '{}',
                phone        TEXT,
                city         TEXT,
                notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            -- Add display_name column if upgrading from older schema
            ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS display_name TEXT;
            -- Add city column if upgrading from older schema
            ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS city TEXT;

            CREATE TABLE IF NOT EXISTS user_states (
                id           SERIAL      PRIMARY KEY,
                user_id      TEXT        NOT NULL,
                mood         TEXT        NOT NULL,
                lat          FLOAT,
                lon          FLOAT,
                city         TEXT,
                recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
    conn.commit()
    conn.close()
    log.info("Database tables ready.")


@app.on_event("startup")
def startup():
    init_db()


# ── Redis helper ──────────────────────────────────────────────────────────────
def get_redis() -> redis_lib.Redis:
    return redis_lib.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


# ── Pydantic schemas ──────────────────────────────────────────────────────────
class ProfileRequest(BaseModel):
    user_id: str
    display_name: Optional[str] = None
    liked_moods: list[str] = []
    preferences: dict = {}
    phone: Optional[str] = None
    city: Optional[str] = None
    notifications_enabled: bool = True


class StateRequest(BaseModel):
    user_id: str
    moods: list[str]               # e.g. ["Energetic", "Happy", "Bored"]
    lat: Optional[float] = None
    lon: Optional[float] = None
    city: Optional[str] = None


class FreeGap(BaseModel):
    date: str           # ISO date "2026-02-24"
    start: str          # ISO datetime "2026-02-24T14:00"
    end: str            # ISO datetime "2026-02-24T16:00"
    label: Optional[str] = "Free"

    @field_validator("start", "end")
    @classmethod
    def must_be_iso(cls, v: str) -> str:
        try:
            datetime.fromisoformat(v)
        except ValueError:
            raise ValueError(f"Invalid ISO datetime: {v!r}")
        return v


class GapsRequest(BaseModel):
    user_id: str
    gaps: List[FreeGap]


# ── Mock calendar fallback ────────────────────────────────────────────────────
def mock_free_gaps() -> list[dict]:
    """Used ONLY when user has not saved real gaps yet."""
    today = date.today()
    gaps = []
    for offset in range(7):                       # next 7 days
        d = today + timedelta(days=offset)
        for start_h, end_h, label in [(10, 12, "Morning"), (14, 17, "Afternoon"), (19, 22, "Evening")]:
            gaps.append({
                "date":           d.isoformat(),
                "start":          (datetime.combine(d, datetime.min.time()) + timedelta(hours=start_h)).isoformat(),
                "end":            (datetime.combine(d, datetime.min.time()) + timedelta(hours=end_h)).isoformat(),
                "duration_hours": end_h - start_h,
                "label":          f"{label} window",
            })
    return gaps


def enrich_gap(g: dict) -> dict:
    """Add duration_hours to a gap dict if missing."""
    if "duration_hours" not in g:
        try:
            s = datetime.fromisoformat(g["start"])
            e = datetime.fromisoformat(g["end"])
            g["duration_hours"] = round((e - s).total_seconds() / 3600, 2)
        except Exception:
            g["duration_hours"] = 0.0
    return g


# ── ICS parser ────────────────────────────────────────────────────────────────
AVAILABLE_START = 8   # 8 AM
AVAILABLE_END   = 22  # 10 PM

def parse_ics_to_free_gaps(ics_bytes: bytes, days: int = 14) -> list[dict]:
    """
    Parse an .ics file and invert busy events to find free time slots.

    Steps:
    1. Collect all VEVENT busy blocks in the next `days` days
    2. For each day, subtract busy blocks from the available window (8 AM – 10 PM)
    3. Return free slots ≥ 30 minutes long
    """
    cal = Calendar.from_ical(ics_bytes)
    today = date.today()
    end_date = today + timedelta(days=days)
    tz = timezone.utc

    # Collect busy intervals per day
    busy_per_day: dict[date, list[tuple[datetime, datetime]]] = {}
    for component in cal.walk():
        if component.name != "VEVENT":
            continue
        dtstart = component.get("DTSTART")
        dtend   = component.get("DTEND")
        if not dtstart or not dtend:
            continue

        ev_start = dtstart.dt
        ev_end   = dtend.dt

        # Normalise to datetime (all-day events use date objects)
        if isinstance(ev_start, date) and not isinstance(ev_start, datetime):
            ev_start = datetime.combine(ev_start, datetime.min.time(), tzinfo=tz)
        if isinstance(ev_end, date) and not isinstance(ev_end, datetime):
            ev_end = datetime.combine(ev_end, datetime.min.time(), tzinfo=tz)

        # Make offset-aware
        if ev_start.tzinfo is None:
            ev_start = ev_start.replace(tzinfo=tz)
        if ev_end.tzinfo is None:
            ev_end = ev_end.replace(tzinfo=tz)

        ev_date = ev_start.date()
        if not (today <= ev_date < end_date):
            continue

        busy_per_day.setdefault(ev_date, []).append((ev_start, ev_end))

    free_gaps = []
    for offset in range(days):
        day = today + timedelta(days=offset)
        day_start = datetime.combine(day, datetime.min.time(), tzinfo=tz).replace(hour=AVAILABLE_START)
        day_end   = datetime.combine(day, datetime.min.time(), tzinfo=tz).replace(hour=AVAILABLE_END)

        busy = sorted(busy_per_day.get(day, []), key=lambda x: x[0])

        # Invert busy blocks within the available window
        cursor = day_start
        for b_start, b_end in busy:
            b_start = max(b_start, day_start)
            b_end   = min(b_end,   day_end)
            if b_start > cursor:
                duration = (b_start - cursor).total_seconds() / 3600
                if duration >= 0.5:   # skip gaps < 30 min
                    free_gaps.append({
                        "date":           day.isoformat(),
                        "start":          cursor.replace(tzinfo=None).isoformat(),
                        "end":            b_start.replace(tzinfo=None).isoformat(),
                        "duration_hours": round(duration, 2),
                        "label":          "Free",
                    })
            cursor = max(cursor, b_end)

        # Remaining time after last busy block
        if cursor < day_end:
            duration = (day_end - cursor).total_seconds() / 3600
            if duration >= 0.5:
                free_gaps.append({
                    "date":           day.isoformat(),
                    "start":          cursor.replace(tzinfo=None).isoformat(),
                    "end":            day_end.replace(tzinfo=None).isoformat(),
                    "duration_hours": round(duration, 2),
                    "label":          "Free",
                })

    return free_gaps


# ── Routes ────────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "service": "user-context"}


@app.post("/user/profile", status_code=201)
def save_profile(req: ProfileRequest):
    # Resolve display_name: explicit field takes priority, else pull from preferences dict
    display_name = req.display_name or req.preferences.get("display_name") or req.user_id
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO user_profiles (user_id, display_name, liked_moods, preferences, phone, city, notifications_enabled, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                ON CONFLICT (user_id) DO UPDATE
                    SET display_name = EXCLUDED.display_name,
                        liked_moods = EXCLUDED.liked_moods,
                        preferences = EXCLUDED.preferences,
                        phone       = EXCLUDED.phone,
                        city        = COALESCE(EXCLUDED.city, user_profiles.city),
                        notifications_enabled = EXCLUDED.notifications_enabled,
                        updated_at  = NOW()
                """,
                (req.user_id, display_name, req.liked_moods, json.dumps(req.preferences), req.phone, req.city, req.notifications_enabled),
            )
        conn.commit()
    finally:
        conn.close()
    log.info("Profile saved for user '%s' (display_name='%s')", req.user_id, display_name)
    return {"message": "Profile saved.", "user_id": req.user_id, "display_name": display_name}


@app.post("/user/state")
def update_state(req: StateRequest):
    # 1. Postgres
    conn = get_db()
    try:
        with conn.cursor() as cur:
            moods_str = ",".join(req.moods)
            cur.execute(
                "INSERT INTO user_states (user_id, mood, lat, lon, city) VALUES (%s, %s, %s, %s, %s)",
                (req.user_id, moods_str, req.lat, req.lon, req.city),
            )
        conn.commit()
    finally:
        conn.close()

    # 2. Redis
    r = get_redis()
    state_payload = {
        "user_id": req.user_id,
        "moods":   req.moods,
        "lat":     req.lat,
        "lon":     req.lon,
        "city":    req.city,
        "updated_at": datetime.utcnow().isoformat() + "Z",
    }
    r.set(f"state:{req.user_id}", json.dumps(state_payload), ex=STATE_TTL)

    # 3. Kafka
    producer = get_kafka_producer()
    producer.produce(USER_STATE_TOPIC, key=req.user_id, value=json.dumps(state_payload))
    producer.poll(0)

    log.info("State updated for user '%s' — moods=%s", req.user_id, req.moods)
    return {"message": "State updated.", "user_id": req.user_id, "moods": req.moods}


@app.post("/user/gaps")
def save_gaps(req: GapsRequest):
    """
    Save user-defined free-time gaps to Redis.
    Completely replaces any previously saved gaps for this user.
    """
    if not req.gaps:
        raise HTTPException(status_code=400, detail="gaps list cannot be empty.")

    # Validate start < end for every gap
    for g in req.gaps:
        s = datetime.fromisoformat(g.start)
        e = datetime.fromisoformat(g.end)
        if s >= e:
            raise HTTPException(status_code=400, detail=f"Gap start must be before end: {g.start} – {g.end}")

    gaps_payload = [enrich_gap(g.model_dump()) for g in req.gaps]
    r = get_redis()
    r.set(f"gaps:{req.user_id}", json.dumps(gaps_payload), ex=GAPS_TTL)

    log.info("Saved %d gaps for user '%s'", len(gaps_payload), req.user_id)
    return {
        "message":   f"Saved {len(gaps_payload)} free-time gaps.",
        "user_id":   req.user_id,
        "gap_count": len(gaps_payload),
        "expires_in": f"{GAPS_TTL // 3600}h",
    }


@app.delete("/user/gaps/{user_id}")
def clear_gaps(user_id: str):
    """Clear all saved gaps so the mock fallback takes over again."""
    r = get_redis()
    r.delete(f"gaps:{user_id}")
    return {"message": "Gaps cleared.", "user_id": user_id}


@app.post("/user/calendar/import")
async def import_calendar(
    file: UploadFile = File(...),
    user_id: str = Query(default="demo-user"),
    days: int = Query(default=14, ge=1, le=60),
):
    """
    Upload an .ics calendar file.
    Returns detected free gaps (does NOT auto-save — user confirms in UI).
    """
    if not file.filename.endswith(".ics"):
        raise HTTPException(status_code=400, detail="Only .ics files are supported.")

    ics_bytes = await file.read()
    if len(ics_bytes) > 5 * 1024 * 1024:   # 5 MB limit
        raise HTTPException(status_code=413, detail="File too large (max 5 MB).")

    try:
        free_gaps = parse_ics_to_free_gaps(ics_bytes, days=days)
    except Exception as exc:
        log.error("ICS parse error: %s", exc)
        raise HTTPException(status_code=422, detail=f"Could not parse calendar file: {exc}")

    log.info(
        "ICS import for user '%s': %d free gaps found over %d days.",
        user_id, len(free_gaps), days,
    )
    return {
        "user_id":   user_id,
        "days":      days,
        "gap_count": len(free_gaps),
        "free_gaps": free_gaps,
    }


@app.get("/user/webcal")
def get_webcal(user_id: str = "demo-user"):
    """
    Return free-time gaps for this user.
    Priority: Redis real gaps → mock fallback.
    """
    r = get_redis()
    raw = r.get(f"gaps:{user_id}")
    if raw:
        gaps = json.loads(raw)
        log.info("Webcal for '%s': %d real gaps from Redis.", user_id, len(gaps))
        return {
            "user_id":   user_id,
            "date":      date.today().isoformat(),
            "source":    "user-defined",
            "free_gaps": gaps,
        }

    # Fallback to mock
    gaps = mock_free_gaps()
    log.info("Webcal for '%s': %d mock gaps (no real gaps saved).", user_id, len(gaps))
    return {
        "user_id":   user_id,
        "date":      date.today().isoformat(),
        "source":    "mock-fallback",
        "free_gaps": gaps,
    }


@app.get("/user/state/{user_id}")
def get_state(user_id: str):
    r = get_redis()
    raw = r.get(f"state:{user_id}")
    if raw:
        return json.loads(raw)

    # Redis expired — rehydrate from Postgres user_profiles
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT liked_moods, city FROM user_profiles WHERE user_id = %s",
                (user_id,),
            )
            row = cur.fetchone()
    finally:
        conn.close()

    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="No active state found.")

    # Restore from profile — no lat/lon (user will re-grant location next visit)
    restored = {
        "user_id":    user_id,
        "moods":      row[0],   # liked_moods TEXT[]
        "lat":        None,
        "lon":        None,
        "city":       row[1],
        "updated_at": datetime.utcnow().isoformat() + "Z",
        "source":     "rehydrated",
    }
    r.set(f"state:{user_id}", json.dumps(restored), ex=STATE_TTL)
    log.info("Rehydrated Redis state for '%s' from Postgres (moods=%s)", user_id, row[0])
    return restored


@app.get("/user/profile/{user_id}")
def get_profile(user_id: str):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT user_id, display_name, liked_moods, preferences, phone, city, notifications_enabled FROM user_profiles WHERE user_id = %s",
                (user_id,),
            )
            row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return {"user_id": user_id, "display_name": user_id, "liked_moods": [], "preferences": {}, "phone": "", "city": None, "notifications_enabled": True}
    return {
        "user_id":              row[0],
        "display_name":         row[1] or row[0],
        "liked_moods":          row[2],
        "preferences":          row[3],
        "phone":                row[4],
        "city":                 row[5],
        "notifications_enabled": row[6],
    }


@app.get("/user/lookup")
def lookup_user(display_name: str = Query(..., description="Exact display name to look up")):
    """
    Look up a user by their display name.
    Used by the login page to detect returning users and restore their session.
    Returns {found: true, user_id, display_name} or {found: false}.
    """
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT user_id, display_name FROM user_profiles WHERE LOWER(display_name) = LOWER(%s) LIMIT 1",
                (display_name.strip(),),
            )
            row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return {"found": False}
    log.info("Lookup hit: display_name='%s' → user_id='%s'", display_name, row[0])
    return {"found": True, "user_id": row[0], "display_name": row[1]}
