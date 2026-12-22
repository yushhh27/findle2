"""Issue a private download link for exports/findle-source.zip (run scripts/export_source.py first).

Usage:  cd backend && python ../scripts/create_download_link.py https://your-findle-site [DAYS=7]
Prints the full link once. Only a hash of the token is stored, so a lost link cannot be recovered: issue a new one.
"""
import asyncio
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from lib.db import db  # noqa: E402
from lib.export import hash_token  # noqa: E402


async def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    base = sys.argv[1].rstrip("/")
    days = int(sys.argv[2]) if len(sys.argv) > 2 else 7
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=days)
    await db.download_links.create_index("token_hash", unique=True)
    await db.download_links.insert_one({"token_hash": hash_token(token), "created_at": now, "expires_at": expires, "downloads": 0})
    print(f"{base}/api/v1/download/{token}")
    print(f"Expires: {expires:%d %b %Y %H:%M} UTC")


asyncio.run(main())
