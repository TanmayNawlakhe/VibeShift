"""
outdoor-producer
================
Generates mock outdoor activity events every 10 seconds using Faker
and publishes them to the Kafka topic  `raw-events-outdoors`.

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
    format="%(asctime)s [outdoor-producer] %(levelname)s — %(message)s",
)
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:29092")
TOPIC = "raw-events-outdoors"
INTERVAL_SECONDS = int(os.getenv("OUTDOOR_PRODUCE_INTERVAL_SECONDS", "10"))

fake = Faker()

# ── Data palette ─────────────────────────────────────────────────────────────
CATEGORIES = ["Hiking", "Park", "Drive"]

CATEGORY_NAMES = {
    "Hiking": [
        "Sunset Ridge Trail", "Eagle Peak Loop", "Misty Falls Path",
        "Pine Crest Ascent", "River Gorge Trek", "Thunder Summit",
        "Wildflower Meadow Trail", "Granite Overlook", "Cedar Valley Hike",
        "Skyline Ridge Walk",
    ],
    "Park": [
        "Riverside Green Park", "Lakeside Botanical Garden", "Central Commons",
        "Heritage Oak Reserve", "Meadowbrook Recreation Area",
        "Starlight Picnic Grounds", "Cliffside Nature Park",
        "Peninsula Waterfront Park", "Blossom Hill Gardens", "Echo Lake Park",
    ],
    "Drive": [
        "Pacific Coastal Highway", "Blue Ridge Parkway Cruise",
        "Desert Canyon Loop", "Sunset Valley Drive", "Mountain Pass Scenic Route",
        "Lakefront Boulevard", "Redwood Forest Drive", "Vineyard Valley Row",
        "Cape Lookout Scenic Drive", "High Plains Horizon Run",
    ],
}

VIBES = ["Peaceful", "Adventurous", "Relaxing", "Serene", "Exhilarating", "Chill", "Social"]

DIFFICULTY = {
    "Hiking": ["Easy", "Moderate", "Hard", "Expert"],
    "Park":   ["All Ages", "Family-Friendly", "Pet-Friendly"],
    "Drive":  ["Easy", "Moderate", "Scenic"],
}

CITY_BOXES = [
    ("Colorado",   37.0, 41.0, -109.1, -102.0),
    ("California", 33.0, 42.0, -124.5, -114.1),
    ("Oregon",     42.0, 46.2, -124.6, -116.5),
    ("Montana",    44.4, 49.0, -116.0, -104.1),
    ("Bavaria",    47.3, 50.6,  10.2,   13.7),
    ("Himachal",   30.2, 33.0,  75.6,   79.0),
    ("Pune",       18.44, 18.62, 73.75,  73.95),
    ("Pune",       18.44, 18.62, 73.75,  73.95),
    ("Pune",       18.44, 18.62, 73.75,  73.95),
    ("Pune",       18.44, 18.62, 73.75,  73.95),
    ("Patagonia", -55.0,-40.0, -75.6,  -63.9),
    ("New Zealand",-46.0,-36.0, 166.0,  178.0),
]

WEATHER_OPTIONS = ["Sunny", "Partly Cloudy", "Overcast", "Light Wind", "Clear Skies", "Foggy Morning"]


def random_location() -> dict:
    region, lat_min, lat_max, lon_min, lon_max = random.choice(CITY_BOXES)
    return {
        "region": region,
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
        "difficulty": random.choice(DIFFICULTY[category]),
        "distance_km": round(random.uniform(1.0, 40.0), 1),
        "weather": random.choice(WEATHER_OPTIONS),
        "duration_hours": round(random.uniform(0.5, 8.0), 1),
        "producer": "outdoor-producer",
        "generated_at": datetime.utcnow().isoformat() + "Z",
    }


# ── Kafka ─────────────────────────────────────────────────────────────────────
def delivery_report(err, msg):
    if err:
        log.error("Delivery failed — topic=%s key=%s err=%s", msg.topic(), msg.key(), err)
    else:
        log.info(
            "✓ Published → topic=%-22s partition=%d offset=%d key=%s",
            msg.topic(), msg.partition(), msg.offset(), msg.key().decode(),
        )


def main():
    producer = Producer({"bootstrap.servers": KAFKA_BOOTSTRAP_SERVERS})
    log.info("outdoor-producer started. Publishing to '%s' every %ds.", TOPIC, INTERVAL_SECONDS)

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
            "[#%04d] %s — %s @ %s (%s, %s)",
            event_count, event["category"], event["name"],
            event["location"]["region"], event["weather"], event["vibe"],
        )
        time.sleep(INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
