"""
vibe-tracker
============
Listens to BOTH:
  • raw-events-entertainment
  • raw-events-outdoors

For every event received, randomly assigns a "busyness" score (0-100),
enriches the event payload, and publishes it to `enriched-events`.

Console output: "Enriched Event <name> with Busyness <score>"
"""

import json
import logging
import os
import random
import signal
import sys
from datetime import datetime

from confluent_kafka import Consumer, KafkaError, Producer
from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [vibe-tracker] %(levelname)s — %(message)s",
)
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:29092")

CONSUME_TOPICS = [
    "raw-events-entertainment",
    "raw-events-outdoors",
]
PRODUCE_TOPIC = "enriched-events"

# ── Busyness labels ───────────────────────────────────────────────────────────
def busyness_label(score: int) -> str:
    if score < 20:  return "Dead Quiet"
    if score < 40:  return "Calm"
    if score < 60:  return "Moderate"
    if score < 80:  return "Busy"
    return "Packed"


# ── Kafka callbacks ───────────────────────────────────────────────────────────
def delivery_report(err, msg):
    if err:
        log.error("Delivery failed — %s", err)
    else:
        log.debug(
            "✓ enriched-events → partition=%d offset=%d key=%s",
            msg.partition(), msg.offset(), msg.key().decode(),
        )


# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    consumer = Consumer(
        {
            "bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS,
            "group.id": "vibe-tracker-group",
            "auto.offset.reset": "earliest",
            "enable.auto.commit": True,
        }
    )
    producer = Producer({"bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS})

    consumer.subscribe(CONSUME_TOPICS)
    log.info("vibe-tracker subscribed to %s", CONSUME_TOPICS)
    log.info("Publishing enriched events → '%s'", PRODUCE_TOPIC)

    # ── Graceful shutdown ──────────────────────────────────────────────────
    running = True

    def _stop(sig, frame):
        nonlocal running
        log.info("Shutdown signal received — draining and closing.")
        running = False

    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)

    enriched_count = 0

    try:
        while running:
            msg = consumer.poll(timeout=1.0)

            if msg is None:
                continue

            if msg.error():
                if msg.error().code() != KafkaError._PARTITION_EOF:
                    log.error("Kafka consumer error: %s", msg.error())
                continue

            # ── Deserialise ────────────────────────────────────────────────
            try:
                event = json.loads(msg.value().decode("utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError) as exc:
                log.warning("Skipping malformed message: %s", exc)
                continue

            # ── Enrich ────────────────────────────────────────────────────
            busyness = random.randint(0, 100)
            label = busyness_label(busyness)

            enriched = {
                **event,
                "busyness_score": busyness,
                "busyness_label": label,
                "source_topic": msg.topic(),
                "enriched_at": datetime.utcnow().isoformat() + "Z",
            }

            # ── Publish ────────────────────────────────────────────────────
            producer.produce(
                PRODUCE_TOPIC,
                key=event.get("id", "unknown"),
                value=json.dumps(enriched),
                callback=delivery_report,
            )
            producer.poll(0)

            enriched_count += 1

            # Required console output
            print(
                f"Enriched Event '{event.get('name', 'Unknown')}' "
                f"with Busyness {busyness} ({label})",
                flush=True,
            )
            log.info(
                "[#%04d] %-28s | %-12s | busyness=%3d (%s) | topic=%s",
                enriched_count,
                event.get("name", "?")[:28],
                event.get("category", "?"),
                busyness,
                label,
                msg.topic(),
            )

    finally:
        producer.flush()
        consumer.close()
        log.info("vibe-tracker shut down cleanly. Total enriched: %d", enriched_count)


if __name__ == "__main__":
    main()
