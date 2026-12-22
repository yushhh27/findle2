"""Create a new administrator, or reset an existing admin's password.

Usage:  cd backend && python ../scripts/create_admin.py admin@example.com "Full Name"
The password is prompted for (never passed on the command line).
"""
import asyncio
import getpass
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from lib.db import db  # noqa: E402
from lib.security import hash_password  # noqa: E402


async def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("usage: create_admin.py EMAIL [NAME]")
    email = sys.argv[1].strip().lower()
    name = sys.argv[2] if len(sys.argv) > 2 else "Administrator"
    pw = getpass.getpass("New password (min 8 chars): ")
    if len(pw) < 8 or pw != getpass.getpass("Repeat password: "):
        sys.exit("Passwords must match and be at least 8 characters.")
    existing = await db.users.find_one({"email": email})
    if existing:
        await db.users.update_one({"email": email}, {"$set": {"role": "admin", "status": "active", "password_hash": hash_password(pw)}})
        print(f"Updated {email}: role=admin, password reset.")
    else:
        await db.users.insert_one({"id": str(uuid.uuid4()), "email": email, "name": name, "college": "", "password_hash": hash_password(pw),
                                   "role": "admin", "status": "active", "created_at": datetime.now(timezone.utc)})
        print(f"Created administrator {email}.")


asyncio.run(main())
