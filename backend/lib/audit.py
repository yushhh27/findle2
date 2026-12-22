import uuid
from datetime import datetime, timezone

from lib.db import db


async def audit(admin: dict, action: str, target: str | None = None, details: dict | None = None) -> None:
    await db.audit_logs.insert_one(
        {
            "id": str(uuid.uuid4()),
            "admin_id": admin["id"],
            "admin_email": admin["email"],
            "action": action,
            "target": target,
            "details": details or {},
            "created_at": datetime.now(timezone.utc),
        }
    )
