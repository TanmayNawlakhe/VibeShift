"""
recommendation-engine  (Service 5 — FastAPI + Kafka Consumer)
==============================================================
Core logic of VibeShift.

Architecture
------------
Two things run concurrently in this service:

1. Kafka consumer thread  — listens to `enriched-events`, keeps a rolling
   pool of the latest MAX_POOL_SIZE events in Redis under `event_pool`.
   No user_id involved. Events are pure venue/activity data.

2. FastAPI HTTP server    — exposes GET /recommend?user_id=X
   When called, it:
     a. Fetches the user's current state (moods, lat/lon, free gaps) from
        user-context.
     b. Loads the event pool from Redis.
     c. Scores every event against that specific user's state using the full
        scoring pipeline (mood affinity + proximity + schedule filter).
     d. Returns the top-N ranked results.

This is the correct design: producers are user-agnostic, the engine is
triggered on-demand per user, and user-context is the single source of truth
for user state.
"""

import json
import logging
import math
import os
import threading

import httpx
import redis as redis_lib
import uvicorn
from confluent_kafka import Consumer, KafkaError
from dotenv import load_dotenv
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [recommendation-engine] %(levelname)s — %(message)s",
)
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:29092")
CONSUME_TOPIC           = "enriched-events"

REDIS_HOST = os.getenv("REDIS_HOST", "redis")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))

USER_CONTEXT_URL = os.getenv("USER_CONTEXT_URL", "http://user-context:8001")
PORT             = int(os.getenv("PORT", "8002"))

# Rolling event pool — keeps the latest N enriched events from Kafka
EVENT_POOL_KEY  = "event_pool"
MAX_POOL_SIZE   = int(os.getenv("MAX_POOL_SIZE", "200"))  # keep last 200 events

TOP_N = 10  # top recommendations to return per request

# ── Mood → Vibe affinity ──────────────────────────────────────────────────────
# Maps a user's mood to a ranked list of matching vibes.
# First item = best match (score 1.0), last = weakest match.
MOOD_VIBE_MAP: dict[str, list[str]] = {
    "Stressed":   ["Relaxing", "Peaceful", "Serene", "Chill"],
    "Energetic":  ["High Energy", "Exhilarating", "Adventurous", "Euphoric", "Intense"],
    "Calm":       ["Relaxing", "Serene", "Chill", "Peaceful", "Nostalgic"],
    "Sad":        ["Relaxing", "Nostalgic", "Romantic", "Chill"],
    "Happy":      ["High Energy", "Euphoric", "Social", "Romantic", "Adventurous"],
    "Bored":      ["Adventurous", "Exhilarating", "High Energy", "Intense", "Social"],
    "Romantic":   ["Romantic", "Relaxing", "Nostalgic", "Serene"],
    "Tired":      ["Relaxing", "Peaceful", "Chill", "Serene"],
    "Anxious":    ["Peaceful", "Serene", "Relaxing", "Chill"],
}
DEFAULT_VIBES = ["Relaxing", "Chill", "Peaceful"]


def mood_match_score(user_moods: list[str], event_vibe: str) -> float:
    """
    For each selected mood, compute the vibe affinity score.
    Return the BEST (highest) score across all moods.
    Weights by rank position: 1.0, 0.85, 0.7, 0.55, 0.4
    Non-matching vibe → 0.0
    """
    weights = [1.0, 0.85, 0.70, 0.55, 0.40]
    best = 0.0
    for mood in user_moods:
        preferred = MOOD_VIBE_MAP.get(mood, DEFAULT_VIBES)
        try:
            idx = preferred.index(event_vibe)
            score = weights[idx] if idx < len(weights) else 0.25
            best = max(best, score)
        except ValueError:
            pass  # this mood has no affinity for this vibe
    return best


# ── Proximity scoring ─────────────────────────────────────────────────────────
def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi  = math.radians(lat2 - lat1)
    dlam  = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def proximity_score(user_lat, user_lon, event_lat, event_lon) -> float:
    if any(v is None for v in (user_lat, user_lon, event_lat, event_lon)):
        return 0.5   # neutral — no location data
    dist = haversine_km(user_lat, user_lon, event_lat, event_lon)
    if dist <= 10:   return 1.00
    if dist <= 50:   return 0.80
    if dist <= 200:  return 0.60
    if dist <= 500:  return 0.35
    return 0.15


# ── Time-gap filter ─────────────────────────────────────────────────────────
from datetime import datetime

def fits_in_gaps(event_time_str: str, gaps: list[dict]) -> bool:
    """
    Returns True if the event's start time falls within ANY free-time gap.
    If gaps is empty, or time cannot be parsed → pass-through (True).
    This keeps the system flowing with mock producer data; replace gaps with
    real calendar data later.
    """
    if not gaps or not event_time_str:
        return True
    try:
        event_dt = datetime.fromisoformat(event_time_str.replace("Z", "+00:00"))
        for gap in gaps:
            gap_start = datetime.fromisoformat(gap["start"])
            gap_end   = datetime.fromisoformat(gap["end"])
            if gap_start.tzinfo is None and event_dt.tzinfo is not None:
                gap_start = gap_start.replace(tzinfo=event_dt.tzinfo)
                gap_end   = gap_end.replace(tzinfo=event_dt.tzinfo)
            if gap_start <= event_dt <= gap_end:
                return True
        return False
    except Exception:
        return True   # parse failure → don't discard


# ── Redis helpers ─────────────────────────────────────────────────────────────
def get_redis() -> redis_lib.Redis:
    return redis_lib.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


# ── User context helpers ──────────────────────────────────────────────────────
def fetch_user_state(user_id: str) -> dict:
    try:
        r = httpx.get(f"{USER_CONTEXT_URL}/user/state/{user_id}", timeout=3)
        if r.status_code == 200:
            return r.json()
    except Exception as exc:
        log.warning("Could not fetch user state for '%s': %s", user_id, exc)
    return {"user_id": user_id, "moods": ["Calm"], "lat": None, "lon": None}


def fetch_free_gaps(user_id: str) -> list[dict]:
    try:
        r = httpx.get(f"{USER_CONTEXT_URL}/user/webcal", params={"user_id": user_id}, timeout=3)
        if r.status_code == 200:
            return r.json().get("free_gaps", [])
    except Exception as exc:
        log.warning("Could not fetch gaps for '%s': %s", user_id, exc)
    return []


# ── Redis output ──────────────────────────────────────────────────────────────
def save_recommendations(r: redis_lib.Redis, user_id: str, recs: list[dict]):
    key = f"recommendations:{user_id}"
    r.set(key, json.dumps(recs), ex=3600)
    log.info("Saved %d recommendations to Redis '%s'", len(recs), key)


# ── Scoring pipeline ──────────────────────────────────────────────────────────
LOCAL_ONLY_LIMIT = 50.0   # km — hard reject used ONLY in local_only mode

def score_event(
    event: dict,
    user_state: dict,
    gaps: list[dict],
    local_only: bool = False,
) -> float | None:
    """
    Returns composite score or None if the event is filtered out.

    Hard rejects (always):
      1. Mood filter   — event vibe must match at least one selected mood
      2. Time filter   — event time must fall inside a free-time gap

    Proximity behaviour:
      - Default mode  : proximity is a SOFT score (0.15–1.0). Events far away
                        still appear but rank lower than nearby ones. This
                        ensures the feed is never empty just because producers
                        happen to generate events in other cities.
      - local_only=True: hard reject any event > LOCAL_ONLY_LIMIT km away.
                         Used when the user explicitly enables the Local Only toggle.
    """
    # 1. Mood filter
    raw_moods = user_state.get("moods") or user_state.get("mood")
    if isinstance(raw_moods, str):
        user_moods = [raw_moods]
    elif isinstance(raw_moods, list) and raw_moods:
        user_moods = raw_moods
    else:
        user_moods = ["Calm"]

    m_score = mood_match_score(user_moods, event.get("vibe", ""))
    if m_score == 0.0:
        return None

    # 2. Time filter
    if not fits_in_gaps(event.get("time"), gaps):
        return None

    # 3. Proximity
    loc = event.get("location", {})
    ev_lat, ev_lon = loc.get("lat"), loc.get("lon")
    u_lat, u_lon = user_state.get("lat"), user_state.get("lon")

    if local_only and u_lat is not None and u_lon is not None:
        if ev_lat is not None and ev_lon is not None:
            if haversine_km(u_lat, u_lon, ev_lat, ev_lon) > LOCAL_ONLY_LIMIT:
                return None  # Hard reject — user wants local events only

    p_score = proximity_score(u_lat, u_lon, ev_lat, ev_lon)

    return round((m_score * 0.6) + (p_score * 0.4), 4)


# ── FastAPI app ───────────────────────────────────────────────────────────────
app = FastAPI(title="VibeShift — recommendation-engine", version="3.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "recommendation-engine"}


@app.get("/recommend")
def recommend(
    user_id: str    = Query(..., description="The logged-in user's ID"),
    limit: int      = Query(default=TOP_N, ge=1, le=50),
    local_only: bool = Query(default=False, description="If true, hard-reject events > 50 km away"),
):
    """
    On-demand recommendation endpoint.
    Called by user-backend when the dashboard requests suggestions.

    local_only=false (default): proximity influences score but never hard-rejects.
    local_only=true:            only returns events within 50 km.
    """
    user_state = fetch_user_state(user_id)
    gaps       = fetch_free_gaps(user_id)

    r = get_redis()
    raw_pool = r.lrange(EVENT_POOL_KEY, 0, -1)
    if not raw_pool:
        log.info("Event pool is empty — no events to score for '%s'", user_id)
        return {"user_id": user_id, "recommendations": [], "pool_size": 0, "local_only": local_only}

    scored = []
    for raw in raw_pool:
        try:
            event = json.loads(raw)
        except Exception:
            continue
        score = score_event(event, user_state, gaps, local_only=local_only)
        if score is not None:
            scored.append({**event, "recommendation_score": score})

    scored.sort(key=lambda x: x["recommendation_score"], reverse=True)
    top = scored[:limit]

    raw_moods = user_state.get("moods", ["?"])
    moods_str = ", ".join(raw_moods) if isinstance(raw_moods, list) else str(raw_moods)
    log.info(
        "Scored %d/%d events for user='%s' moods=[%s] local_only=%s → returning top %d",
        len(scored), len(raw_pool), user_id, moods_str, local_only, len(top),
    )

    return {
        "user_id": user_id,
        "recommendations": top,
        "pool_size": len(raw_pool),
        "scored": len(scored),
        "local_only": local_only,
    }


# ── Kafka consumer thread — fills the event pool ──────────────────────────────
def kafka_consumer_thread():
    """
    Runs in a background thread. Consumes enriched-events from Kafka and
    maintains a capped rolling pool in Redis (LIST, newest at head).
    No user_id. No scoring here — that happens on-demand in /recommend.
    """
    consumer = Consumer({
        "bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS,
        "group.id": "recommendation-engine-pool-v1",
        "auto.offset.reset": "latest",
        "enable.auto.commit": True,
    })
    r = get_redis()
    consumer.subscribe([CONSUME_TOPIC])
    log.info("Kafka consumer thread started — consuming '%s' into event pool.", CONSUME_TOPIC)

    count = 0
    try:
        while True:
            msg = consumer.poll(timeout=1.0)
            if msg is None:
                continue
            if msg.error():
                if msg.error().code() != KafkaError._PARTITION_EOF:
                    log.error("Kafka error: %s", msg.error())
                continue
            try:
                event = json.loads(msg.value().decode("utf-8"))
            except Exception as exc:
                log.warning("Skipping malformed message: %s", exc)
                continue

            # Push to head of list, trim to MAX_POOL_SIZE
            pipe = r.pipeline()
            pipe.lpush(EVENT_POOL_KEY, json.dumps(event))
            pipe.ltrim(EVENT_POOL_KEY, 0, MAX_POOL_SIZE - 1)
            pipe.execute()

            count += 1
            log.debug(
                "[pool #%04d] %-28s | %-12s | vibe=%-14s",
                count,
                (event.get("name") or "?")[:28],
                event.get("category", "?"),
                event.get("vibe", "?"),
            )
    finally:
        consumer.close()
        log.info("Kafka consumer thread stopped. Total pooled: %d", count)


# ── Entry point ───────────────────────────────────────────────────────────────
def main():
    # Start Kafka consumer in background thread
    t = threading.Thread(target=kafka_consumer_thread, daemon=True)
    t.start()
    log.info("recommendation-engine HTTP server starting on port %d", PORT)
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
