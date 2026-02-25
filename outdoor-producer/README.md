# outdoor-producer

**Language:** Python

Kafka producer that fetches and publishes outdoor activity recommendations (hiking, parks, events, weather-aware suggestions) to the `outdoor-events` topic.

## Responsibilities

- Poll weather / location APIs
- Serialize payloads and publish to Kafka topic `outdoor-events`
- Filter by weather suitability

## Getting Started

```bash
pip install -r requirements.txt
python main.py
```
