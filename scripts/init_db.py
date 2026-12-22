"""Initialise a (new) MongoDB for FINDLE: create indexes, the tournament document and the first admin.

Usage (from the project root):  cd backend && python ../scripts/init_db.py
Reads backend/.env (MONGO_URL, DB_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME). Safe to run repeatedly.
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from lib.db import ensure_indexes  # noqa: E402
from server import bootstrap  # noqa: E402


async def main() -> None:
    await ensure_indexes()
    await bootstrap()
    print("Indexes ensured, tournament document present, administrator bootstrapped (if configured).")


asyncio.run(main())
