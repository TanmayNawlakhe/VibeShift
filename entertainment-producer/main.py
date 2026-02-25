"""
entertainment-producer
======================
Generates mock live-entertainment events every 5 seconds using Faker
and publishes them to the Kafka topic  `raw-events-entertainment`.

No API fallbacks — pure Faker for reliability.
"""

import json
import logging
import os
import random
import time
import uuid
from datetime import datetime, timedelta

from confluent_kafka import Producer
from dotenv import load_dotenv
from faker import Faker

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [entertainment-producer] %(levelname)s — %(message)s",
)
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:29092")
TOPIC = "raw-events-entertainment"
INTERVAL_SECONDS = int(os.getenv("PRODUCE_INTERVAL_SECONDS", "5"))

fake = Faker()

# ── Data palette ─────────────────────────────────────────────────────────────
CATEGORIES = ["Movie", "Comedy", "Concert"]

CATEGORY_NAMES = {
    "Movie": [
        "The Last Horizon", "Neon Requiem", "Echoes of Tomorrow",
        "Midnight Serenade", "Edge of the Known", "Celestial Drift",
        "The Quiet Storm", "Fractured Light", "Parallel Lives", "Lost Signal",
    ],
    "Comedy": [
        "Stand-Up Spectacular", "Open Mic Night", "Laugh Factory Live",
        "The Comedy Loft", "Jokes & Drinks", "Ha! Ha! Ha!", "Roast Battle",
        "Comedy Unplugged", "Late Night Laughs", "Punchline Paradise",
    ],
    "Concert": [
        "Summer Sound Fest", "The Underground Sessions", "Acoustic Sundown",
        "Neon Nights Live", "Beats & Bass", "The Grand Crescendo",
        "Indie Pulse Festival", "Jazz & Blues Evening", "EDM Dimension",
        "Roots & Rhythm",
    ],
}

VIBES = ["Relaxing", "High Energy", "Romantic", "Chill", "Euphoric", "Nostalgic", "Intense"]

# Rough city bounding boxes for realistic lat/lon
# Pune appears 4x to bias ~40% of generated events toward Pune
CITY_BOXES = [
    ("New York",      40.70, 40.83, -74.02, -73.92),
    ("Los Angeles",   33.90, 34.10, -118.50, -118.20),
    ("Chicago",       41.73, 41.98, -87.80, -87.55),
    ("Austin",        30.22, 30.37, -97.80, -97.65),
    ("Mumbai",        18.88, 19.27,  72.80,  73.05),
    ("Pune",          18.44, 18.62,  73.75,  73.95),
    ("Pune",          18.44, 18.62,  73.75,  73.95),
    ("Pune",          18.44, 18.62,  73.75,  73.95),
    ("Pune",          18.44, 18.62,  73.75,  73.95),
    ("London",        51.45, 51.55,  -0.25,   0.05),
    ("Berlin",        52.45, 52.58,  13.30,  13.50),
    ("Tokyo",         35.60, 35.78, 139.65, 139.85),
]


def random_location() -> dict:
    city, lat_min, lat_max, lon_min, lon_max = random.choice(CITY_BOXES)
    return {
        "city": city,
        "lat": round(random.uniform(lat_min, lat_max), 6),
        "lon": round(random.uniform(lon_min, lon_max), 6),
    }


def generate_event() -> dict:
    category = random.choice(CATEGORIES)
    name = random.choice(CATEGORY_NAMES[category])
    location = random_location()
    event_time = datetime.utcnow() + timedelta(hours=random.randint(0, 48))

    return {
        "id": str(uuid.uuid4()),
        "name": name,
        "category": category,
        "location": location,
        "time": event_time.isoformat() + "Z",
        "vibe": random.choice(VIBES),
        "price_usd": round(random.uniform(5.0, 250.0), 2),
        "capacity": random.randint(50, 5000),
        "producer": "entertainment-producer",
        "generated_at": datetime.utcnow().isoformat() + "Z",
    }


# ── Kafka ─────────────────────────────────────────────────────────────────────
def delivery_report(err, msg):
    if err:
        log.error("Delivery failed — topic=%s key=%s err=%s", msg.topic(), msg.key(), err)
    else:
        log.info(
            "✓ Published → topic=%-28s partition=%d offset=%d key=%s",
            msg.topic(), msg.partition(), msg.offset(), msg.key().decode(),
        )


def main():
    producer = Producer({"bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS})
    log.info("entertainment-producer started. Publishing to '%s' every %ds.", TOPIC, INTERVAL_SECONDS)

    event_count = 0
    while True:
        event = generate_event()
        producer.produce(
            TOPIC,
            key=event["id"],
            value=json.dumps(event),
            callback=delivery_report,
        )
        producer.poll(0)
        event_count += 1
        log.info(
            "[#%04d] %s — %s @ %s (%s)",
            event_count, event["category"], event["name"],
            event["location"]["city"], event["vibe"],
        )
        time.sleep(INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
