"""Leaderboards, streaks and achievements — all derived from the plays collection."""

from lib.db import db
from lib.tournament import TOTAL_DAYS

ACHIEVEMENTS = [
    {"id": "first_solve", "title": "First Solve", "description": "Solve your first FINDLE puzzle.", "icon": "sparkles"},
    {"id": "perfect_solve", "title": "Perfect Solve", "description": "Solve a puzzle on the first guess without a hint.", "icon": "target"},
    {"id": "streak_7", "title": "7-Day Streak", "description": "Solve the main puzzle 7 days in a row.", "icon": "flame"},
    {"id": "streak_14", "title": "14-Day Streak", "description": "Solve the main puzzle 14 days in a row.", "icon": "flame"},
    {"id": "streak_21", "title": "21-Day Streak", "description": "Solve the main puzzle 21 days in a row.", "icon": "flame"},
    {"id": "perfect_week", "title": "Perfect Week", "description": "Solve every main and bonus puzzle in a tournament week.", "icon": "calendar-check"},
    {"id": "bonus_hunter", "title": "Bonus Hunter", "description": "Solve 10 bonus puzzles.", "icon": "gem"},
    {"id": "champion", "title": "Champion", "description": "Finish the tournament ranked #1 overall.", "icon": "trophy"},
]

DONE = ["solved", "failed"]


async def leaderboard_rows(day_from: int | None = None, day_to: int | None = None, include_idle: bool = False) -> list[dict]:
    match: dict = {"status": {"$in": DONE}}
    if day_from is not None:
        match["day"] = {"$gte": day_from, "$lte": day_to}

    def solved_cond(kind: str, then):
        return {"$cond": [{"$and": [{"$eq": ["$kind", kind]}, {"$eq": ["$status", "solved"]}]}, then, 0]}

    pipeline = [
        {"$match": match},
        {
            "$group": {
                "_id": "$user_id",
                "points": {"$sum": "$score"},
                "main_solved": {"$sum": solved_cond("main", 1)},
                "bonus_solved": {"$sum": solved_cond("bonus", 1)},
                "main_guesses": {"$sum": solved_cond("main", "$guess_count")},
                "bonus_guesses": {"$sum": solved_cond("bonus", "$guess_count")},
                "played": {"$sum": 1},
            }
        },
    ]
    agg = {r["_id"]: r for r in await db.plays.aggregate(pipeline).to_list(None)}
    users = await db.users.find(
        {"role": "player", "status": "active"}, {"_id": 0, "id": 1, "name": 1, "college": 1}
    ).to_list(None)
    rows = []
    for u in users:
        a = agg.get(u["id"])
        if not a and not include_idle:
            continue
        a = a or {}
        rows.append(
            {
                "user_id": u["id"],
                "name": u["name"],
                "college": u.get("college", ""),
                "points": a.get("points", 0),
                "main_solved": a.get("main_solved", 0),
                "bonus_solved": a.get("bonus_solved", 0),
                "main_guesses": a.get("main_guesses", 0),
                "bonus_guesses": a.get("bonus_guesses", 0),
            }
        )

    def key(r):
        return (-r["points"], -r["main_solved"], -r["bonus_solved"], r["main_guesses"], r["bonus_guesses"])

    rows.sort(key=lambda r: (key(r), r["name"].lower()))
    prev, rank = None, 0
    for i, r in enumerate(rows):
        if key(r) != prev:
            rank = i + 1
            prev = key(r)
        r["rank"] = rank
    return rows


def reference_day(state: dict) -> int:
    if state["status"] == "ACTIVE":
        return state["current_day"]
    if state["status"] == "COMPLETED":
        return state.get("ended_on_day") or TOTAL_DAYS
    return 0


def streaks(plays: list[dict], ref_day: int) -> tuple[int, int]:
    solved_days = {p["day"] for p in plays if p["kind"] == "main" and p["status"] == "solved"}
    best = run = 0
    for d in range(1, TOTAL_DAYS + 1):
        run = run + 1 if d in solved_days else 0
        best = max(best, run)
    current = 0
    d = ref_day if ref_day in solved_days else ref_day - 1  # today still open → not yet missed
    while d >= 1 and d in solved_days:
        current += 1
        d -= 1
    return current, best


def achievements(plays: list[dict], is_champion: bool, final_day: int) -> list[dict]:
    done = sorted([p for p in plays if p["status"] in DONE], key=lambda p: (p["day"], p["kind"] != "main"))
    unlocked: dict[str, int] = {}
    bonus_count = 0
    for p in done:
        if p["status"] != "solved":
            continue
        unlocked.setdefault("first_solve", p["day"])
        if p["guess_count"] == 1 and not p.get("hint_used"):
            unlocked.setdefault("perfect_solve", p["day"])
        if p["kind"] == "bonus":
            bonus_count += 1
            if bonus_count == 10:
                unlocked.setdefault("bonus_hunter", p["day"])
    solved_main = {p["day"] for p in done if p["kind"] == "main" and p["status"] == "solved"}
    solved_bonus = {p["day"] for p in done if p["kind"] == "bonus" and p["status"] == "solved"}
    run = 0
    for d in range(1, TOTAL_DAYS + 1):
        run = run + 1 if d in solved_main else 0
        for n in (7, 14, 21):
            if run == n:
                unlocked.setdefault(f"streak_{n}", d)
    for w in range(TOTAL_DAYS // 7):
        days = range(w * 7 + 1, w * 7 + 8)
        if all(d in solved_main and d in solved_bonus for d in days):
            unlocked.setdefault("perfect_week", w * 7 + 7)
    if is_champion:
        unlocked["champion"] = final_day
    return [
        {**a, "unlocked": a["id"] in unlocked, "unlocked_day": unlocked.get(a["id"])}
        for a in ACHIEVEMENTS
    ]
