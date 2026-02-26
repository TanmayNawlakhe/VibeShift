"""
recommendation-engine  (Service 5 — FastAPI + Kafka Consumer)
==============================================================
Core logic of VibeShift.

Architecture
------------
Two things run concurrently in this service:

1. Kafka consumer thread  — listens to `enriched-events`, upserts every event
   into the Postgres `events` table with a 60-day TTL (expires_at).
   No user_id involved. Events are pure venue/activity data.

2. FastAPI HTTP server    — exposes GET /recommend?user_id=X
   When called, it:
     a. Fetches the user's current state (moods, lat/lon, free gaps) from
        user-context.
     b. Loads all non-expired events from Postgres.
     c. Scores every event against that specific user's state using the full
        scoring pipeline (Two-Tower NN mood affinity + proximity + schedule filter).
     d. Returns the top-N ranked results.

This is the correct design: producers are user-agnostic, the engine is
triggered on-demand per user, and user-context is the single source of truth
for user state.

Mood scoring is powered by a Two-Tower Neural Network:
  - User Tower:  multi-hot moods (9,) + time-of-day (1,) + day-of-week (7,)  → 32-d embedding
  - Event Tower: one-hot vibe (12,) + one-hot category (6,)                  → 32-d embedding
  - Score: cosine similarity, normalized to [0, 1]
  - Trained on 50k synthetic pairs generated from MOOD_VIBE_MAP as ground truth.
  - Weights saved/loaded from model/two_tower.weights.pt
"""

import json
import logging
import math
import os
import random
import threading
import time
from datetime import datetime
from pathlib import Path

import httpx
import numpy as np
import psycopg2
import psycopg2.extras
import torch
import torch.nn as nn
import torch.nn.functional as F
import uvicorn
from confluent_kafka import Consumer, KafkaError
from dotenv import load_dotenv
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

logging.basicConfig(
    level=logging.DEBUG,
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

# ── Postgres (event store) ────────────────────────────────────────────────────
DB_HOST     = os.getenv("DB_HOST",     "postgres")
DB_PORT     = int(os.getenv("DB_PORT", "5432"))
DB_NAME     = os.getenv("DB_NAME",     "vibeshift")
DB_USER     = os.getenv("DB_USER",     "vibeshift")
DB_PASSWORD = os.getenv("DB_PASSWORD", "vibeshift")
EVENT_TTL_DAYS = int(os.getenv("EVENT_TTL_DAYS", "60"))   # events expire after 60 days

# Redis is still used for user-state caching (not events)
REDIS_HOST = os.getenv("REDIS_HOST", "redis")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))

TOP_N = 10  # top recommendations to return per request

MODEL_DIR    = Path(__file__).parent / "model"
WEIGHTS_PATH = MODEL_DIR / "two_tower.weights.pt"


# ── Postgres helpers ──────────────────────────────────────────────────────────
def get_db():
    return psycopg2.connect(
        host=DB_HOST, port=DB_PORT, dbname=DB_NAME,
        user=DB_USER, password=DB_PASSWORD,
        connect_timeout=5,
    )


def init_db(retries: int = 10, delay: float = 3.0):
    """Create the events table if it doesn't exist and add indexes.
    Retries with backoff so the service survives Postgres being slow to start.
    Called at MODULE LEVEL before anything else so the table always exists
    before the Kafka consumer thread begins inserting.
    """
    for attempt in range(1, retries + 1):
        try:
            conn = get_db()
            break
        except Exception as exc:
            if attempt == retries:
                log.error("Postgres unavailable after %d attempts — giving up: %s", retries, exc)
                raise
            log.warning("Postgres not ready (attempt %d/%d): %s — retrying in %.0fs …", attempt, retries, exc, delay)
            time.sleep(delay)
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS events (
                    event_id    TEXT        PRIMARY KEY,
                    name        TEXT        NOT NULL,
                    category    TEXT,
                    vibe        TEXT,
                    payload     JSONB       NOT NULL,
                    source      TEXT,
                    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    expires_at  TIMESTAMPTZ NOT NULL
                                    DEFAULT NOW() + INTERVAL '60 days'
                );
                CREATE INDEX IF NOT EXISTS idx_events_expires
                    ON events (expires_at);
                CREATE INDEX IF NOT EXISTS idx_events_vibe
                    ON events (vibe);
                CREATE INDEX IF NOT EXISTS idx_events_category
                    ON events (category);
                """
            )
        conn.commit()
    finally:
        conn.close()
    log.info("events table ready (Postgres).")

# ═══════════════════════════════════════════════════════════════════════════════
#  Two-Tower Neural Network
# ═══════════════════════════════════════════════════════════════════════════════

# ── Vocabulary ─────────────────────────────────────────────────────────────────
ALL_MOODS = ["Stressed", "Energetic", "Calm", "Sad", "Happy", "Bored", "Romantic", "Tired", "Anxious"]
ALL_VIBES = ["Relaxing", "High Energy", "Romantic", "Chill", "Euphoric", "Nostalgic",
             "Intense", "Peaceful", "Adventurous", "Serene", "Exhilarating", "Social"]
ALL_CATEGORIES = ["Movie", "Comedy", "Concert", "Hiking", "Park", "Drive"]

# Feature dimensions
DIM_MOOD     = len(ALL_MOODS)       # 9  — multi-hot
DIM_TOD      = 1                    # time-of-day [0,1]
DIM_DOW      = 7                    # one-hot day-of-week
DIM_VIBE     = len(ALL_VIBES)       # 12 — one-hot
DIM_CATEGORY = len(ALL_CATEGORIES)  # 6  — one-hot

USER_INPUT_DIM  = DIM_MOOD + DIM_TOD + DIM_DOW  # 17
EVENT_INPUT_DIM = DIM_VIBE + DIM_CATEGORY        # 18
EMBED_DIM       = 32

# Ground-truth affinity used for synthetic training data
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


class UserTower(nn.Module):
    def __init__(self, input_dim: int, embed_dim: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 64),
            nn.LayerNorm(64),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(64, embed_dim),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return F.normalize(self.net(x), dim=-1)


class EventTower(nn.Module):
    def __init__(self, input_dim: int, embed_dim: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 64),
            nn.LayerNorm(64),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(64, embed_dim),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return F.normalize(self.net(x), dim=-1)


class TwoTowerModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.user_tower  = UserTower(USER_INPUT_DIM, EMBED_DIM)
        self.event_tower = EventTower(EVENT_INPUT_DIM, EMBED_DIM)

    def forward(self, user_feat: torch.Tensor, event_feat: torch.Tensor) -> torch.Tensor:
        u_emb = self.user_tower(user_feat)
        e_emb = self.event_tower(event_feat)
        # cosine sim is already [-1,1] since embeddings are L2-normalised;
        # shift to [0,1] for use as a score
        return (torch.sum(u_emb * e_emb, dim=-1) + 1.0) / 2.0


# ── Feature encoding helpers ──────────────────────────────────────────────────

def encode_user(moods: list[str], hour: float | None = None, weekday: int | None = None) -> np.ndarray:
    """
    Returns a float32 vector of shape (USER_INPUT_DIM,).
    hour    — 0..23 (uses current time if None)
    weekday — 0=Monday..6=Sunday (uses current day if None)
    """
    now = datetime.now()
    if hour is None:
        hour = now.hour
    if weekday is None:
        weekday = now.weekday()

    mood_vec = np.zeros(DIM_MOOD, dtype=np.float32)
    for m in moods:
        if m in ALL_MOODS:
            mood_vec[ALL_MOODS.index(m)] = 1.0

    tod_vec = np.array([hour / 23.0], dtype=np.float32)

    dow_vec = np.zeros(DIM_DOW, dtype=np.float32)
    dow_vec[weekday % 7] = 1.0

    return np.concatenate([mood_vec, tod_vec, dow_vec])


def encode_event(vibe: str, category: str) -> np.ndarray:
    """Returns a float32 vector of shape (EVENT_INPUT_DIM,)."""
    vibe_vec = np.zeros(DIM_VIBE, dtype=np.float32)
    if vibe in ALL_VIBES:
        vibe_vec[ALL_VIBES.index(vibe)] = 1.0

    cat_vec = np.zeros(DIM_CATEGORY, dtype=np.float32)
    if category in ALL_CATEGORIES:
        cat_vec[ALL_CATEGORIES.index(category)] = 1.0

    return np.concatenate([vibe_vec, cat_vec])


# ── Synthetic data generation ─────────────────────────────────────────────────

def _sample_realistic_hour() -> int:
    """
    Sample an hour of day with a realistic leisure activity distribution.
    Dead hours (0–6) are rare; twin peaks at lunch (12–14) and evening (18–21).

    Approximate weights per hour (0–23):
      0–5   : very low   (night / sleeping)
      6–9   : low-medium (morning commute / early risers)
      10–11 : medium     (late morning)
      12–14 : high       (lunch peak)
      15–17 : medium     (afternoon)
      18–21 : highest    (prime leisure / evening out)
      22–23 : low        (winding down)
    """
    HOUR_WEIGHTS = [
        0.5, 0.3, 0.2, 0.2, 0.2, 0.3,   # 0–5   night
        1.0, 1.5, 1.5, 1.5, 2.0, 2.5,   # 6–11  morning ramp-up
        3.5, 3.5, 3.0, 2.5, 2.5, 2.5,   # 12–17 lunch + afternoon
        4.0, 4.5, 4.5, 4.0, 2.0, 1.0,   # 18–23 prime evening + late
    ]
    return random.choices(range(24), weights=HOUR_WEIGHTS, k=1)[0]


def _sample_realistic_weekday() -> int:
    """
    Sample a day of week weighted toward weekends and Friday.
    0=Monday … 6=Sunday
    """
    DAY_WEIGHTS = [
        1.0,   # Monday    — low leisure
        1.0,   # Tuesday
        1.2,   # Wednesday — mid-week slight uptick
        1.5,   # Thursday
        2.5,   # Friday    — strong evening activity
        4.0,   # Saturday  — peak
        3.5,   # Sunday    — high but slightly lower than Sat
    ]
    return random.choices(range(7), weights=DAY_WEIGHTS, k=1)[0]


def _generate_synthetic_data(n: int = 50_000) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Generates synthetic (user_feat, event_feat, label) triples.
    label = 1.0 if the vibe is in the top-3 preferred vibes for ANY selected mood.

    Hour and weekday are sampled from realistic leisure distributions
    (evening/weekend heavy) rather than uniformly, so the model learns
    time-context that mirrors when people actually go out.
    """
    user_feats  = []
    event_feats = []
    labels      = []

    for _ in range(n):
        # Random 1-3 moods
        k = random.randint(1, 3)
        moods = random.sample(ALL_MOODS, k)

        # Collect top-3 vibes for each selected mood as positives
        positive_vibes: set[str] = set()
        for mood in moods:
            positive_vibes.update((MOOD_VIBE_MAP.get(mood) or [])[:3])

        vibe     = random.choice(ALL_VIBES)
        category = random.choice(ALL_CATEGORIES)
        label    = 1.0 if vibe in positive_vibes else 0.0

        # Realistic time-of-day and day-of-week distributions
        hour    = _sample_realistic_hour()
        weekday = _sample_realistic_weekday()

        user_feats.append(encode_user(moods, hour=hour, weekday=weekday))
        event_feats.append(encode_event(vibe, category))
        labels.append(label)

    return (
        np.array(user_feats,  dtype=np.float32),
        np.array(event_feats, dtype=np.float32),
        np.array(labels,      dtype=np.float32),
    )


# ── Training ──────────────────────────────────────────────────────────────────

def train_model(model: TwoTowerModel, epochs: int = 20, batch_size: int = 512) -> None:
    log.info("Two-Tower: generating 50,000 synthetic training pairs …")
    u_feat, e_feat, labels = _generate_synthetic_data(50_000)

    u_t = torch.from_numpy(u_feat)
    e_t = torch.from_numpy(e_feat)
    y_t = torch.from_numpy(labels)

    dataset = torch.utils.data.TensorDataset(u_t, e_t, y_t)
    loader  = torch.utils.data.DataLoader(dataset, batch_size=batch_size, shuffle=True)

    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn   = nn.BCELoss()

    model.train()
    log.info("Two-Tower: starting training — %d epochs, batch=%d …", epochs, batch_size)
    for epoch in range(1, epochs + 1):
        total_loss = 0.0
        for u_b, e_b, y_b in loader:
            optimizer.zero_grad()
            preds = model(u_b, e_b)
            loss  = loss_fn(preds, y_b)
            loss.backward()
            optimizer.step()
            total_loss += loss.item() * len(y_b)
        avg = total_loss / len(dataset)
        if epoch % 5 == 0 or epoch == 1:
            log.info("  epoch %2d/%d — loss=%.5f", epoch, epochs, avg)

    model.eval()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    torch.save(model.state_dict(), WEIGHTS_PATH)
    log.info("Two-Tower: weights saved → %s", WEIGHTS_PATH)


# ── Scorer (singleton) ────────────────────────────────────────────────────────

class TwoTowerScorer:
    """
    Wraps the trained TwoTowerModel for inference.
    Instantiated once at module load; thread-safe for read-only inference.
    """

    def __init__(self):
        self._model = TwoTowerModel()
        if WEIGHTS_PATH.exists():
            log.info("Two-Tower: loading weights from %s", WEIGHTS_PATH)
            self._model.load_state_dict(
                torch.load(WEIGHTS_PATH, map_location="cpu", weights_only=True)
            )
            self._model.eval()
            log.info("Two-Tower: model ready (loaded from disk)")
        else:
            log.info("Two-Tower: no saved weights found — training from scratch …")
            train_model(self._model)
            log.info("Two-Tower: model ready (freshly trained)")

    @torch.no_grad()
    def score(self, user_moods: list[str], event: dict) -> float:
        """
        Returns a float in [0, 1] representing mood-vibe affinity.
        Mirrors the old mood_match_score() signature.
        """
        t0 = time.perf_counter()
        u_feat = encode_user(user_moods)
        e_feat = encode_event(
            event.get("vibe", ""),
            event.get("category", ""),
        )
        u_t = torch.from_numpy(u_feat).unsqueeze(0)   # (1, USER_INPUT_DIM)
        e_t = torch.from_numpy(e_feat).unsqueeze(0)   # (1, EVENT_INPUT_DIM)
        sim = self._model(u_t, e_t).item()            # scalar in [0,1]
        elapsed_us = (time.perf_counter() - t0) * 1_000_000
        log.debug(
            "  NN score | moods=%-30s vibe=%-14s cat=%-10s → %.4f  (%.1f µs)",
            str(user_moods), event.get('vibe', '?'), event.get('category', '?'),
            sim, elapsed_us,
        )
        return round(sim, 4)


# Singleton — created once on import; trains/loads weights automatically
two_tower_scorer = TwoTowerScorer()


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

    # Two-Tower NN mood-vibe affinity score
    m_score = two_tower_scorer.score(user_moods, event)
    # Hard reject only if score is very low (below 0.2 threshold after NN scoring)
    if m_score < 0.2:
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

    # Weighted sum: 0.5 mood (NN) + 0.3 proximity + 0.2 schedule (pass-through → 1.0)
    s_score = 1.0  # schedule bonus — event already passed fits_in_gaps
    return round((m_score * 0.5) + (p_score * 0.3) + (s_score * 0.2), 4)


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


@app.get("/model/info")
def model_info():
    """Observability endpoint — describes the active scoring model."""
    return {
        "model": "two-tower-nn",
        "framework": "pytorch",
        "embedding_dim": EMBED_DIM,
        "user_input_dim": USER_INPUT_DIM,
        "event_input_dim": EVENT_INPUT_DIM,
        "trained_on": "synthetic",
        "synthetic_pairs": 50_000,
        "epochs": 20,
        "weights_path": str(WEIGHTS_PATH),
        "weights_exist": WEIGHTS_PATH.exists(),
        "moods": ALL_MOODS,
        "vibes": ALL_VIBES,
        "categories": ALL_CATEGORIES,
        "score_weights": {"mood_nn": 0.5, "proximity": 0.3, "schedule": 0.2},
    }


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
    t_req = time.perf_counter()
    user_state = fetch_user_state(user_id)
    gaps       = fetch_free_gaps(user_id)

    # Load all non-expired events from Postgres
    conn = get_db()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                "SELECT payload FROM events WHERE expires_at > NOW() ORDER BY received_at DESC"
            )
            rows = cur.fetchall()
    finally:
        conn.close()

    if not rows:
        log.info("Event store is empty — no events to score for '%s'", user_id)
        return {"user_id": user_id, "recommendations": [], "pool_size": 0, "local_only": local_only}

    raw_moods = user_state.get("moods", ["?"])
    moods_str = ", ".join(raw_moods) if isinstance(raw_moods, list) else str(raw_moods)
    log.info(
        "── /recommend user='%s' moods=[%s] pool=%d local_only=%s ──",
        user_id, moods_str, len(rows), local_only,
    )

    t_nn = time.perf_counter()
    scored = []
    for row in rows:
        try:
            event = row["payload"] if isinstance(row["payload"], dict) else json.loads(row["payload"])
        except Exception:
            continue
        score = score_event(event, user_state, gaps, local_only=local_only)
        if score is not None:
            scored.append({**event, "recommendation_score": score})
    nn_ms = (time.perf_counter() - t_nn) * 1000

    scored.sort(key=lambda x: x["recommendation_score"], reverse=True)
    top = scored[:limit]
    total_ms = (time.perf_counter() - t_req) * 1000

    log.info(
        "── result: %d/%d passed | NN scored %d events in %.1f ms (%.2f ms/event) | total %.1f ms",
        len(scored), len(rows), len(rows), nn_ms,
        nn_ms / max(len(rows), 1), total_ms,
    )
    log.info(
        "── top-%d scores: %s",
        len(top),
        [(e.get('name', '?')[:20], e['recommendation_score']) for e in top],
    )

    return {
        "user_id": user_id,
        "recommendations": top,
        "pool_size": len(rows),
        "scored": len(scored),
        "local_only": local_only,
        "timing_ms": {"nn_scoring": round(nn_ms, 2), "total": round(total_ms, 2)},
    }


# ── Kafka consumer thread — fills the event pool ──────────────────────────────
def kafka_consumer_thread():
    """
    Runs in a background thread. Consumes enriched-events from Kafka and
    upserts them into the Postgres `events` table with a 60-day TTL.
    No user_id. No scoring here — that happens on-demand in /recommend.
    """
    consumer = Consumer({
        "bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS,
        "group.id": "recommendation-engine-pool-v1",
        "auto.offset.reset": "latest",
        "enable.auto.commit": True,
    })
    consumer.subscribe([CONSUME_TOPIC])
    log.info("Kafka consumer thread started — consuming '%s' into Postgres events table.", CONSUME_TOPIC)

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

            event_id = event.get("id") or event.get("event_id")
            if not event_id:
                log.warning("Event missing id field — skipping: %s", str(event)[:80])
                continue

            # Upsert into Postgres — update payload + reset TTL if same event re-arrives
            try:
                conn = get_db()
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO events (event_id, name, category, vibe, payload, source, expires_at)
                        VALUES (%s, %s, %s, %s, %s, %s, NOW() + INTERVAL '%s days')
                        ON CONFLICT (event_id) DO UPDATE
                            SET payload     = EXCLUDED.payload,
                                received_at = NOW(),
                                expires_at  = NOW() + INTERVAL '%s days'
                        """,
                        (
                            event_id,
                            event.get("name", "Unknown"),
                            event.get("category", ""),
                            event.get("vibe", ""),
                            json.dumps(event),
                            event.get("source", "kafka"),
                            EVENT_TTL_DAYS,
                            EVENT_TTL_DAYS,
                        ),
                    )
                conn.commit()
                conn.close()
            except Exception as exc:
                log.error("Failed to upsert event '%s': %s", event_id, exc)
                continue

            count += 1
            log.debug(
                "[event #%04d] %-28s | %-12s | vibe=%-14s",
                count,
                (event.get("name") or "?")[:28],
                event.get("category", "?"),
                event.get("vibe", "?"),
            )
    finally:
        consumer.close()
        log.info("Kafka consumer thread stopped. Total stored: %d", count)


# ── Entry point ───────────────────────────────────────────────────────────────
def main():
    # Ensure DB schema exists BEFORE starting the Kafka consumer thread
    # so there's no window where the consumer tries to INSERT before CREATE TABLE
    init_db()

    # Start Kafka consumer in background thread
    t = threading.Thread(target=kafka_consumer_thread, daemon=True)
    t.start()
    log.info("recommendation-engine HTTP server starting on port %d", PORT)
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
