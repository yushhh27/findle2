"""Pydantic v2 request/response models. Each has a hand-written mirror in frontend/src/lib/types.ts."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

Kind = Literal["main", "bonus"]
PlayStatus = Literal["not_started", "in_progress", "solved", "failed"]


# ---------- auth ----------
class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")  # a supplied "role" is rejected outright
    name: str = Field(min_length=2, max_length=60)
    email: EmailStr
    college: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    # Plain string on purpose: a malformed email simply fails as "Invalid email or password".
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    id: str
    email: str
    name: str
    college: str = ""
    role: Literal["player", "admin"]
    status: Literal["active", "suspended"]
    created_at: datetime


class SessionOut(BaseModel):
    user: Optional[UserOut] = None


class OkOut(BaseModel):
    ok: bool = True
    message: str = ""


# ---------- tournament ----------
class TournamentOut(BaseModel):
    name: str
    status: Literal["NOT_STARTED", "SCHEDULED", "ACTIVE", "COMPLETED"]
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    current_day: int
    total_days: int
    timezone: str
    today: str
    ended_early: bool
    ended_on_day: Optional[int] = None
    locked: bool
    next_puzzle_at: str


class AdminTournamentOut(BaseModel):
    tournament: TournamentOut
    readiness: "PoolReport"
    scheduled: int


class StartDateIn(BaseModel):
    start_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class StartIn(BaseModel):
    force: bool = False


class EndIn(BaseModel):
    confirm: str


# ---------- announcements ----------
class AnnouncementIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=2, max_length=2000)


class AnnouncementOut(BaseModel):
    id: str
    title: str
    body: str
    created_at: datetime


# ---------- word bank & daily words ----------
class WordEntryIn(BaseModel):
    answer: str = Field(pattern=r"^\s*[A-Za-z]{4,7}\s*$")
    category: str = Field(min_length=1, max_length=80)
    difficulty: str = Field(min_length=1, max_length=40)
    hint: str = Field(min_length=1, max_length=500)
    definition: str = Field(min_length=1, max_length=2000)
    example: str = Field(min_length=1, max_length=2000)
    fact: str = Field(min_length=1, max_length=2000)


class WordEntryOut(BaseModel):
    id: str
    answer: str
    category: str
    difficulty: str
    hint: str
    masked_hint: str
    definition: str
    example: str
    fact: str
    source_row: Optional[int] = None
    assigned_day: Optional[int] = None
    assigned_kind: Optional[Kind] = None
    created_at: datetime


class PoolReport(BaseModel):
    ready: bool
    entries: int
    usable_entries: int
    unique_words: int
    required: int
    repeated_words: list[str]
    length_breakdown: dict[str, int]
    issues: list[str]


class DailyWordOut(BaseModel):
    day: int
    kind: Kind
    answer: str
    category: str
    difficulty: str
    hint: str
    selection_date: str
    selected_at: datetime
    revision: int
    plays_count: int
    phase: Literal["past", "today", "upcoming"]


class ScheduleOut(BaseModel):
    tournament_status: str
    current_day: int
    scheduled: int
    required: int
    items: list[DailyWordOut]


class SelectionEventOut(BaseModel):
    id: str
    day: int
    kind: Kind
    answer: str
    event: str
    previous_answer: Optional[str] = None
    reason: Optional[str] = None
    admin_email: Optional[str] = None
    created_at: datetime


class ReplaceIn(BaseModel):
    reason: str = Field(min_length=10, max_length=500)
    emergency: bool = False


class DrawOut(BaseModel):
    drawn: int
    empty_remaining: int


class ImportIn(BaseModel):
    format: Literal["json", "csv"]
    content: str = Field(min_length=1, max_length=2_000_000)
    dry_run: bool = False


class ImportError_(BaseModel):
    row: int
    errors: list[str]


class ImportOut(BaseModel):
    ok: bool
    total_rows: int
    imported: int
    skipped: int = 0
    dry_run: bool
    errors: list[ImportError_]


# ---------- gameplay ----------
class GuessIn(BaseModel):
    word: str = Field(min_length=1, max_length=20)


class GuessOut(BaseModel):
    word: str
    feedback: list[Literal["correct", "present", "absent"]]


class Reveal(BaseModel):
    answer: str
    definition: str
    example: str
    fact: str


class GameState(BaseModel):
    available: bool
    reason: Optional[str] = None
    kind: Kind
    day: int = 0
    length: int = 0
    locked: bool = False
    category: Optional[str] = None
    difficulty: Optional[str] = None
    status: PlayStatus = "not_started"
    guesses: list[GuessOut] = []
    attempts_left: int = 6
    max_attempts: int = 6
    hint_used: bool = False
    hint: Optional[str] = None
    score: Optional[int] = None
    reveal: Optional[Reveal] = None


# ---------- player ----------
class Achievement(BaseModel):
    id: str
    title: str
    description: str
    icon: str
    unlocked: bool
    unlocked_day: Optional[int] = None


class TodayProgress(BaseModel):
    main_status: PlayStatus
    bonus_status: PlayStatus
    bonus_locked: bool
    main_score: Optional[int] = None
    bonus_score: Optional[int] = None
    points_today: int


class DashboardOut(BaseModel):
    user: UserOut
    tournament: TournamentOut
    today: TodayProgress
    total_points: int
    current_streak: int
    best_streak: int
    rank: Optional[int] = None
    total_players: int
    recent_achievements: list[Achievement]
    announcements: list[AnnouncementOut]


class HistoryItem(BaseModel):
    day: int
    kind: Kind
    status: PlayStatus
    guess_count: int
    hint_used: bool
    score: int


class ProfileStats(BaseModel):
    total_points: int
    main_played: int
    main_solved: int
    bonus_played: int
    bonus_solved: int
    win_rate: float
    avg_guesses: float
    hints_used: int
    guess_distribution: list[int]


class ProfileOut(BaseModel):
    user: UserOut
    stats: ProfileStats
    current_streak: int
    best_streak: int
    rank: Optional[int] = None
    achievements: list[Achievement]
    history: list[HistoryItem]


# ---------- leaderboard ----------
class LeaderboardEntry(BaseModel):
    rank: int
    user_id: str
    name: str
    college: str
    points: int
    main_solved: int
    bonus_solved: int
    main_guesses: int
    bonus_guesses: int


class LeaderboardOut(BaseModel):
    scope: Literal["overall", "daily", "weekly"]
    day: Optional[int] = None
    week: Optional[int] = None
    total: int
    page: int
    pages: int
    podium: list[LeaderboardEntry]
    entries: list[LeaderboardEntry]
    me: Optional[LeaderboardEntry] = None


# ---------- admin ----------
class ParticipantOut(BaseModel):
    id: str
    email: str
    name: str
    college: str
    status: Literal["active", "suspended"]
    created_at: datetime
    points: int
    main_solved: int
    bonus_solved: int


class ParticipantsPage(BaseModel):
    total: int
    page: int
    pages: int
    items: list[ParticipantOut]


class OverviewOut(BaseModel):
    tournament: TournamentOut
    readiness: PoolReport
    players_total: int
    players_active: int
    players_suspended: int
    words_in_bank: int
    days_scheduled: int
    plays_today: int
    solved_today: int
    announcements: int


class DayAnalytics(BaseModel):
    day: int
    main_played: int
    main_solved: int
    bonus_played: int
    bonus_solved: int
    avg_main_guesses: float
    hints_used: int


class AnalyticsOut(BaseModel):
    days: list[DayAnalytics]
    guess_distribution: list[int]
    total_plays: int
    overall_solve_rate: float
    registrations_by_date: list[dict]


class AuditLogOut(BaseModel):
    id: str
    admin_email: str
    action: str
    target: Optional[str] = None
    details: dict
    created_at: datetime


class AuditPage(BaseModel):
    total: int
    page: int
    pages: int
    items: list[AuditLogOut]


AdminTournamentOut.model_rebuild()
