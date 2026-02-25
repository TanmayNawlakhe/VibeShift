# recommendation-engine

**Language:** Python

The core AI service. Consumes events from Kafka (`entertainment-events`, `outdoor-events`), fetches user context, ranks and filters recommendations, and persists results to PostgreSQL.

## Responsibilities

- Consume Kafka topics: `entertainment-events`, `outdoor-events`
- Call `user-context` service for live context
- Run ML/AI ranking model
- Write ranked recommendations to PostgreSQL
- Publish `recommendations-ready` events to Kafka

## Getting Started

```bash
pip install -r requirements.txt
python main.py
```
