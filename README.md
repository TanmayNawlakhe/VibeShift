# VibeShift v2

> **AI-powered activity recommendation engine** — suggests entertainment and outdoor activities based on your current mood and calendar free slots.

---

## Architecture

```
frontend  (Next.js :3000)
    │
    ▼
user-backend  (FastAPI :8000)
    │              │
    │              ▼
    │        vibe-tracker  (Python)
    │              │
    ▼              ▼
recommendation-engine  (Python — Kafka consumer)
    │
    ├─ consumes: entertainment-events  ◄── entertainment-producer (Python)
    └─ consumes: outdoor-events        ◄── outdoor-producer       (Python)
                                                user-context (FastAPI :8001)
                                                    │
                                              Redis (mood cache)
                                              PostgreSQL (persistence)
```

## Services

| Service | Language | Port | Description |
|---------|----------|------|-------------|
| `frontend` | Next.js | 3000 | Web UI |
| `user-backend` | FastAPI | 8000 | REST API, auth, recommendations |
| `user-context` | FastAPI | 8001 | Aggregates mood + calendar context |
| `vibe-tracker` | Python | — | Mood persistence & Kafka events |
| `recommendation-engine` | Python | — | AI ranker (Kafka consumer) |
| `entertainment-producer` | Python | — | Kafka producer — entertainment data |
| `outdoor-producer` | Python | — | Kafka producer — outdoor data |

## Infrastructure (Docker)

| Service | Image | Port |
|---------|-------|------|
| Kafka | confluentinc/cp-kafka:latest | 9092 |
| Zookeeper | confluentinc/cp-zookeeper:latest | 2181 |
| PostgreSQL | postgres:15 | 5432 |
| Redis | redis:alpine | 6379 |

## Quick Start

```bash
# 1. Copy env template
cp .env.example .env

# 2. Start shared infrastructure
docker compose up -d zookeeper kafka postgres redis

# 3. Run individual services (development)
cd user-backend && uvicorn main:app --reload --port 8000
cd user-context && uvicorn main:app --reload --port 8001
cd recommendation-engine && python main.py
cd entertainment-producer && python main.py
cd outdoor-producer && python main.py
cd frontend && npm run dev
```

## Environment Variables

See [`.env.example`](.env.example) for all configurable values.
