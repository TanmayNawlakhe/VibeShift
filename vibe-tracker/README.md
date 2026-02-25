# vibe-tracker

**Language:** Python

Tracks and persists the user's current mood/vibe. Publishes mood-change events to Kafka and stores historical mood data in PostgreSQL via Redis cache.

## Responsibilities

- Expose lightweight API to receive mood updates
- Write current mood to Redis (fast look-up)
- Persist mood history to PostgreSQL
- Publish `mood-updated` events to Kafka

## Getting Started

```bash
pip install -r requirements.txt
python main.py
```
