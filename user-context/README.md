# user-context

**Language:** Python / FastAPI

Aggregates user context: calendar gaps, location, preferences, and current mood. Acts as the central context provider for the recommendation engine.

## Responsibilities

- Parse calendar data to find free time slots
- Expose `/context/{user_id}` endpoint
- Cache aggregated context in Redis (TTL-based)
- Subscribe to `mood-updated` events from Kafka

## Getting Started

```bash
pip install -r requirements.txt
uvicorn main:app --reload --port 8001
```
