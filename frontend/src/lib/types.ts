// Hand-written mirrors of backend/models/schemas.py — keep in sync with the Pydantic models.
export type Kind = "main" | "bonus";
export type PlayStatus = "not_started" | "in_progress" | "solved" | "failed";
export type TileState = "correct" | "present" | "absent";
export type TournamentStatus = "NOT_STARTED" | "SCHEDULED" | "ACTIVE" | "COMPLETED";

export interface UserOut {
  id: string;
  email: string;
  name: string;
  college: string;
  role: "player" | "admin";
  status: "active" | "suspended";
  created_at: string;
}

export interface SessionOut {
  user: UserOut | null;
}

export interface OkOut {
  ok: boolean;
  message: string;
}

export interface TournamentOut {
  name: string;
  status: TournamentStatus;
  start_date: string | null;
  end_date: string | null;
  current_day: number;
  total_days: number;
  timezone: string;
  today: string;
  ended_early: boolean;
  ended_on_day: number | null;
  locked: boolean;
  next_puzzle_at: string;
}

export interface PoolReport {
  ready: boolean;
  entries: number;
  usable_entries: number;
  unique_words: number;
  required: number;
  repeated_words: string[];
  length_breakdown: Record<string, number>;
  issues: string[];
}

export interface AdminTournamentOut {
  tournament: TournamentOut;
  readiness: PoolReport;
  scheduled: number;
}

export interface AnnouncementOut {
  id: string;
  title: string;
  body: string;
  created_at: string;
}

export interface WordEntryIn {
  answer: string;
  category: string;
  difficulty: string;
  hint: string;
  definition: string;
  example: string;
  fact: string;
}

export interface WordEntryOut extends WordEntryIn {
  id: string;
  masked_hint: string;
  source_row: number | null;
  assigned_day: number | null;
  assigned_kind: Kind | null;
  created_at: string;
}

export interface DailyWordOut {
  day: number;
  kind: Kind;
  answer: string;
  category: string;
  difficulty: string;
  hint: string;
  selection_date: string;
  selected_at: string;
  revision: number;
  plays_count: number;
  phase: "past" | "today" | "upcoming";
}

export interface ScheduleOut {
  tournament_status: string;
  current_day: number;
  scheduled: number;
  required: number;
  items: DailyWordOut[];
}

export interface SelectionEventOut {
  id: string;
  day: number;
  kind: Kind;
  answer: string;
  event: string;
  previous_answer: string | null;
  reason: string | null;
  admin_email: string | null;
  created_at: string;
}

export interface DrawOut {
  drawn: number;
  empty_remaining: number;
}

export interface ImportRowError {
  row: number;
  errors: string[];
}

export interface ImportOut {
  ok: boolean;
  total_rows: number;
  imported: number;
  skipped: number;
  dry_run: boolean;
  errors: ImportRowError[];
}

export interface GuessOut {
  word: string;
  feedback: TileState[];
}

export interface Reveal {
  answer: string;
  definition: string;
  example: string;
  fact: string;
}

export interface GameState {
  available: boolean;
  reason: string | null;
  kind: Kind;
  day: number;
  length: number;
  locked: boolean;
  category: string | null;
  difficulty: string | null;
  status: PlayStatus;
  guesses: GuessOut[];
  attempts_left: number;
  max_attempts: number;
  hint_used: boolean;
  hint: string | null;
  score: number | null;
  reveal: Reveal | null;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlocked_day: number | null;
}

export interface TodayProgress {
  main_status: PlayStatus;
  bonus_status: PlayStatus;
  bonus_locked: boolean;
  main_score: number | null;
  bonus_score: number | null;
  points_today: number;
}

export interface DashboardOut {
  user: UserOut;
  tournament: TournamentOut;
  today: TodayProgress;
  total_points: number;
  current_streak: number;
  best_streak: number;
  rank: number | null;
  total_players: number;
  recent_achievements: Achievement[];
  announcements: AnnouncementOut[];
}

export interface HistoryItem {
  day: number;
  kind: Kind;
  status: PlayStatus;
  guess_count: number;
  hint_used: boolean;
  score: number;
}

export interface ProfileStats {
  total_points: number;
  main_played: number;
  main_solved: number;
  bonus_played: number;
  bonus_solved: number;
  win_rate: number;
  avg_guesses: number;
  hints_used: number;
  guess_distribution: number[];
}

export interface ProfileOut {
  user: UserOut;
  stats: ProfileStats;
  current_streak: number;
  best_streak: number;
  rank: number | null;
  achievements: Achievement[];
  history: HistoryItem[];
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  name: string;
  college: string;
  points: number;
  main_solved: number;
  bonus_solved: number;
  main_guesses: number;
  bonus_guesses: number;
}

export interface LeaderboardOut {
  scope: "overall" | "daily" | "weekly";
  day: number | null;
  week: number | null;
  total: number;
  page: number;
  pages: number;
  podium: LeaderboardEntry[];
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface ParticipantOut {
  id: string;
  email: string;
  name: string;
  college: string;
  status: "active" | "suspended";
  created_at: string;
  points: number;
  main_solved: number;
  bonus_solved: number;
}

export interface ParticipantsPage {
  total: number;
  page: number;
  pages: number;
  items: ParticipantOut[];
}

export interface OverviewOut {
  tournament: TournamentOut;
  readiness: PoolReport;
  players_total: number;
  players_active: number;
  players_suspended: number;
  words_in_bank: number;
  days_scheduled: number;
  plays_today: number;
  solved_today: number;
  announcements: number;
}

export interface DayAnalytics {
  day: number;
  main_played: number;
  main_solved: number;
  bonus_played: number;
  bonus_solved: number;
  avg_main_guesses: number;
  hints_used: number;
}

export interface AnalyticsOut {
  days: DayAnalytics[];
  guess_distribution: number[];
  total_plays: number;
  overall_solve_rate: number;
  registrations_by_date: { date: string; count: number }[];
}

export interface AuditLogOut {
  id: string;
  admin_email: string;
  action: string;
  target: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AuditPage {
  total: number;
  page: number;
  pages: number;
  items: AuditLogOut[];
}
