"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url, tz_aware=True)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email", unique=True),
        IndexModel([("role", ASCENDING), ("status", ASCENDING)], name="role_status"),
    ],
    "tournament": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    # Drawn daily schedule: exactly one main + one bonus per day per tournament; a bank entry is used once.
    "puzzles": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("tournament_id", ASCENDING), ("day", ASCENDING), ("kind", ASCENDING)], name="tournament_day_kind", unique=True),
        IndexModel([("tournament_id", ASCENDING), ("entry_id", ASCENDING)], name="tournament_entry", unique=True),
    ],
    "word_bank": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("answer", ASCENDING)], name="answer"),
    ],
    "selection_history": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("tournament_id", ASCENDING), ("created_at", DESCENDING)], name="tournament_created"),
    ],
    "app_config": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "plays": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("puzzle_id", ASCENDING)], name="user_puzzle", unique=True),
        IndexModel([("user_id", ASCENDING), ("day", ASCENDING), ("kind", ASCENDING)], name="user_day_kind"),
        IndexModel([("status", ASCENDING), ("day", ASCENDING)], name="status_day"),
        IndexModel([("puzzle_id", ASCENDING)], name="puzzle_id"),
    ],
    "announcements": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
    ],
    "audit_logs": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
    ],
}


LEGACY_INDEXES = {"puzzles": ["answer", "day_kind"]}  # from the manual-assignment version


async def ensure_indexes() -> None:
    for collection, names in LEGACY_INDEXES.items():
        existing = await db[collection].index_information()
        for name in names:
            if name in existing:
                await db[collection].drop_index(name)
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
