import math

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.db import db
from lib.security import get_current_user, require_player
from lib.stats import achievements, leaderboard_rows, reference_day, streaks
from lib.tournament import TOTAL_DAYS, get_state
from models.schemas import (
    Achievement,
    AnnouncementOut,
    DashboardOut,
    HistoryItem,
    LeaderboardEntry,
    LeaderboardOut,
    ProfileOut,
    ProfileStats,
    TodayProgress,
    TournamentOut,
)
from routers.auth import to_user_out

router = APIRouter(tags=["player"])
PAGE_SIZE = 10


async def _player_summary(user: dict, state: dict):
    plays = await db.plays.find({"user_id": user["id"]}, {"_id": 0}).to_list(None)
    overall = await leaderboard_rows(include_idle=True)
    me = next((r for r in overall if r["user_id"] == user["id"]), None)
    ref = reference_day(state)
    current, best = streaks(plays, ref)
    is_champion = state["status"] == "COMPLETED" and bool(me) and me["rank"] == 1 and me["points"] > 0
    achs = achievements(plays, is_champion, ref)
    return plays, overall, me, current, best, achs


@router.get("/me/dashboard", response_model=DashboardOut)
async def dashboard(user: dict = Depends(require_player)):
    state = await get_state()
    plays, overall, me, current, best, achs = await _player_summary(user, state)
    day = state["current_day"]
    main = next((p for p in plays if p["day"] == day and p["kind"] == "main"), None) if day else None
    bonus = next((p for p in plays if p["day"] == day and p["kind"] == "bonus"), None) if day else None
    done = ("solved", "failed")

    def score(p):
        return p["score"] if p and p["status"] in done else None

    recent = sorted([a for a in achs if a["unlocked"]], key=lambda a: -(a["unlocked_day"] or 0))[:4]
    anns = await db.announcements.find({}, {"_id": 0}).sort("created_at", -1).to_list(3)
    return DashboardOut(
        user=to_user_out(user),
        tournament=TournamentOut(**state),
        today=TodayProgress(
            main_status=main["status"] if main else "not_started",
            bonus_status=bonus["status"] if bonus else "not_started",
            bonus_locked=not (main and main["status"] in done),
            main_score=score(main),
            bonus_score=score(bonus),
            points_today=(score(main) or 0) + (score(bonus) or 0),
        ),
        total_points=me["points"] if me else 0,
        current_streak=current,
        best_streak=best,
        rank=me["rank"] if me else None,
        total_players=len(overall),
        recent_achievements=[Achievement(**a) for a in recent],
        announcements=[AnnouncementOut(**a) for a in anns],
    )


@router.get("/me/profile", response_model=ProfileOut)
async def profile(user: dict = Depends(require_player)):
    state = await get_state()
    plays, _overall, me, current, best, achs = await _player_summary(user, state)
    done = [p for p in plays if p["status"] in ("solved", "failed")]
    mains = [p for p in done if p["kind"] == "main"]
    bonuses = [p for p in done if p["kind"] == "bonus"]
    solved = [p for p in done if p["status"] == "solved"]
    dist = [0] * 6
    for p in mains:
        if p["status"] == "solved":
            dist[p["guess_count"] - 1] += 1
    stats = ProfileStats(
        total_points=sum(p["score"] for p in done),
        main_played=len(mains),
        main_solved=sum(1 for p in mains if p["status"] == "solved"),
        bonus_played=len(bonuses),
        bonus_solved=sum(1 for p in bonuses if p["status"] == "solved"),
        win_rate=round(100 * len(solved) / len(done), 1) if done else 0.0,
        avg_guesses=round(sum(p["guess_count"] for p in solved) / len(solved), 2) if solved else 0.0,
        hints_used=sum(1 for p in plays if p.get("hint_used")),
        guess_distribution=dist,
    )
    history = [
        HistoryItem(day=p["day"], kind=p["kind"], status=p["status"], guess_count=p["guess_count"],
                    hint_used=bool(p.get("hint_used")), score=p["score"] if p["status"] in ("solved", "failed") else 0)
        for p in sorted(plays, key=lambda p: (-p["day"], p["kind"] != "main"))
    ]
    return ProfileOut(
        user=to_user_out(user),
        stats=stats,
        current_streak=current,
        best_streak=best,
        rank=me["rank"] if me else None,
        achievements=[Achievement(**a) for a in achs],
        history=history,
    )


@router.get("/leaderboard", response_model=LeaderboardOut)
async def leaderboard(
    scope: str = Query("overall", pattern="^(overall|daily|weekly)$"),
    day: int | None = Query(None, ge=1, le=TOTAL_DAYS),
    week: int | None = Query(None, ge=1, le=math.ceil(TOTAL_DAYS / 7)),
    q: str = Query("", max_length=60),
    page: int = Query(1, ge=1),
    user: dict = Depends(get_current_user),
):
    state = await get_state()
    ref = reference_day(state)
    sel_day = sel_week = None
    if scope == "overall":
        rows = await leaderboard_rows(include_idle=True)
    elif scope == "daily":
        sel_day = day or ref
        rows = await leaderboard_rows(sel_day, sel_day) if sel_day else []
    else:
        sel_week = week or (math.ceil(ref / 7) if ref else None)
        if sel_week:
            rows = await leaderboard_rows((sel_week - 1) * 7 + 1, min(sel_week * 7, TOTAL_DAYS))
        else:
            rows = []
    podium = [LeaderboardEntry(**r) for r in rows[:3]]
    me = next((LeaderboardEntry(**r) for r in rows if r["user_id"] == user["id"]), None)
    term = q.strip().lower()
    filtered = [r for r in rows if term in r["name"].lower()] if term else rows
    pages = max(1, math.ceil(len(filtered) / PAGE_SIZE))
    page = min(page, pages)
    chunk = filtered[(page - 1) * PAGE_SIZE: page * PAGE_SIZE]
    return LeaderboardOut(
        scope=scope, day=sel_day, week=sel_week, total=len(filtered), page=page, pages=pages,
        podium=podium, entries=[LeaderboardEntry(**r) for r in chunk], me=me,
    )
