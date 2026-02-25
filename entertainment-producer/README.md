# entertainment-producer

**Language:** Python

Kafka producer that fetches and publishes entertainment-related activity recommendations (movies, music, games, etc.) to the `entertainment-events` topic.

## Responsibilities
- Poll entertainment data sources / APIs
- Serialize payloads and publish to Kafka topic `entertainment-events`
- Handle retries and dead-letter logic

## Getting Started
```bash
pip install -r requirements.txt
python main.py
```
