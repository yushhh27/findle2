"""Tournament singleton + IST day arithmetic. Every day number is computed here, server-side."""

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from lib.db import db

TZ_NAME = "Asia/Kolkata"
IST = ZoneInfo(TZ_NAME)
TOTAL_DAYS = 45
TOURNAMENT_ID = "main"
TOURNAMENT_NAME = "FINDLE Daily Challenge"


def today_ist(now: datetime | None = None) -> date:
    now = now or datetime.now(timezone.utc)
    return now.astimezone(IST).date()


def compute_day(start: date, today: date) -> int:
    """1-based tournament day; 0 before start; > TOTAL_DAYS after the end."""
    return (today - start).days + 1


def end_date_for(start: date) -> date:
    return start + timedelta(days=TOTAL_DAYS - 1)


def next_midnight_ist(now: datetime | None = None) -> datetime:
    now = (now or datetime.now(timezone.utc)).astimezone(IST)
    nxt = datetime.combine(now.date() + timedelta(days=1), datetime.min.time(), tzinfo=IST)
    return nxt.astimezone(timezone.utc)


async def get_raw() -> dict:
    doc = await db.tournament.find_one({"id": TOURNAMENT_ID}, {"_id": 0})
    if not doc:
        doc = {
            "id": TOURNAMENT_ID,
            "name": TOURNAMENT_NAME,
            "duration_days": TOTAL_DAYS,
            "timezone": TZ_NAME,
            "status": "NOT_STARTED",
            "start_date": None,
            "started_at": None,
            "ended_at": None,
            "ended_early": False,
            "ended_on_day": None,
        }
        await db.tournament.update_one({"id": TOURNAMENT_ID}, {"$setOnInsert": doc}, upsert=True)
        doc = await db.tournament.find_one({"id": TOURNAMENT_ID}, {"_id": 0})
    if doc.get("name") != TOURNAMENT_NAME:  # rebrand migration (legacy name)
        await db.tournament.update_one({"id": TOURNAMENT_ID}, {"$set": {"name": TOURNAMENT_NAME}})
        doc["name"] = TOURNAMENT_NAME
    return doc


async def get_state(now: datetime | None = None) -> dict:
    """Effective state. Stored statuses: NOT_STARTED | ACTIVE | COMPLETED.
    Effective adds SCHEDULED (started by admin, start date still in the future, IST)."""
    t = await get_raw()
    today = today_ist(now)
    status = t["status"]
    start = date.fromisoformat(t["start_date"]) if t.get("start_date") else None
    current_day = 0
    if status == "ACTIVE" and start:
        day = compute_day(start, today)
        if day > TOTAL_DAYS:
            await db.tournament.update_one(
                {"id": TOURNAMENT_ID, "status": "ACTIVE"},
                {"$set": {"status": "COMPLETED", "ended_at": datetime.now(timezone.utc), "ended_on_day": TOTAL_DAYS}},
            )
            t = await get_raw()
            status = "COMPLETED"
        elif day < 1:
            status = "SCHEDULED"
        else:
            current_day = day
    if status == "COMPLETED":
        current_day = 0
    return {
        "name": t["name"],
        "status": status,
        "start_date": t.get("start_date"),
        "end_date": end_date_for(start).isoformat() if start else None,
        "current_day": current_day,
        "total_days": TOTAL_DAYS,
        "timezone": TZ_NAME,
        "today": today.isoformat(),
        "ended_early": bool(t.get("ended_early")),
        "ended_on_day": t.get("ended_on_day"),
        "locked": status == "COMPLETED",
        "next_puzzle_at": next_midnight_ist(now).isoformat(),
    }
