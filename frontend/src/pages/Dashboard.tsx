import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Award, CalendarDays, Flame, Lock, Megaphone, Star, Trophy } from "lucide-react";
import { apiGet } from "@/lib/api";
import { STATUS_LABEL, formatDate, formatDateTime, qk, useTournament } from "@/lib/app";
import type { DashboardOut } from "@/lib/types";
import { AppShell, PageHeader } from "@/components/Layout";
import { AchievementBadge, EmptyState, PlayStatusPill, StatCard } from "@/components/Widgets";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function Dashboard() {
  const { data: d, isError } = useQuery({ queryKey: qk.dashboard, queryFn: () => apiGet<DashboardOut>("/v1/me/dashboard") });
  const { data: tFallback } = useTournament();
  const t = d?.tournament ?? tFallback;
  const live = t?.status === "ACTIVE";
  const progress = t && live ? Math.round((t.current_day / t.total_days) * 100) : t?.status === "COMPLETED" ? 100 : 0;
  const mainDone = d && (d.today.main_status === "solved" || d.today.main_status === "failed");
  const bonusDone = d && (d.today.bonus_status === "solved" || d.today.bonus_status === "failed");

  return (
    <AppShell>
      <PageHeader eyebrow={t?.name ?? "FINDLE Daily Challenge"} title={d ? `Hello, ${d.user.name.split(" ")[0]}` : "Your dashboard"} />

      <section className="rounded-2xl border border-line bg-white p-5 md:p-6" data-testid="tournament-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand text-white"><CalendarDays className="h-5 w-5" /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-ink">Tournament day</p>
              <p data-testid="dashboard-current-day" className="font-heading text-2xl font-extrabold text-brand">
                {live ? `Day ${t!.current_day} of ${t!.total_days}` : t ? STATUS_LABEL[t.status] : "—"}
              </p>
            </div>
          </div>
          <div className="text-sm text-slate-ink">
            {t?.status === "SCHEDULED" && <>Starts {formatDate(t.start_date)} at 00:00 IST</>}
            {t?.status === "NOT_STARTED" && <>The organisers haven't started the tournament yet.</>}
            {live && <>Next puzzle unlocks {formatDateTime(t!.next_puzzle_at)} IST</>}
            {t?.status === "COMPLETED" && <>The tournament has concluded. Final standings are on the leaderboard.</>}
          </div>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted" aria-label="Tournament progress">
          <div className="h-full rounded-full bg-orange transition-[width] duration-500" style={{ width: `${progress}%` }} />
        </div>
      </section>

      {isError && <p className="mt-4 text-sm text-slate-ink" data-testid="dashboard-error">Couldn't load your stats right now.</p>}

      <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard testId="stat-total-points" label="Total points" value={d?.total_points ?? "—"} icon={<Star className="h-4 w-4" />} accent
          sub={d ? `${d.today.points_today} earned today` : undefined} />
        <StatCard testId="stat-rank" label="Overall rank" value={d?.rank ? `#${d.rank}` : "—"} icon={<Trophy className="h-4 w-4" />}
          sub={d ? `of ${d.total_players} players` : undefined} />
        <StatCard testId="stat-streak" label="Current streak" value={d ? `${d.current_streak}d` : "—"} icon={<Flame className="h-4 w-4" />}
          sub={d ? `Best: ${d.best_streak} days` : undefined} />
        <StatCard testId="stat-today-points" label="Today's points" value={d?.today.points_today ?? "—"} icon={<Award className="h-4 w-4" />} />
      </section>

      <section className="mt-5 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-ink">Today's puzzles</h2>
          {!live ? (
            <EmptyState testId="no-puzzles-today" title="No puzzle to play right now" body="Puzzles appear here once the tournament is live. Each one unlocks at midnight IST." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-line bg-white p-5" data-testid="main-puzzle-card">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-ink">Main puzzle</p>
                  <PlayStatusPill status={d?.today.main_status ?? "not_started"} testId="main-status" />
                </div>
                <p className="mt-2 text-xs text-slate-ink">Up to 100 points · six attempts</p>
                {d?.today.main_score != null && <p data-testid="main-score" className="mt-3 font-heading text-2xl font-extrabold text-orange">+{d.today.main_score}</p>}
                <Link to="/play" data-testid="play-main-button" className={cn(buttonVariants(), "mt-4 w-full", !mainDone && "bg-orange text-white hover:bg-orange/90")}>
                  {mainDone ? "View result" : d?.today.main_status === "in_progress" ? "Continue" : "Play now"} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="rounded-2xl border border-line bg-white p-5" data-testid="bonus-puzzle-card">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-ink">Bonus puzzle</p>
                  <PlayStatusPill status={d?.today.bonus_locked ? "locked" : d?.today.bonus_status ?? "not_started"} testId="bonus-status" />
                </div>
                <p className="mt-2 text-xs text-slate-ink">Up to 30 points · unlocks after the main puzzle</p>
                {d?.today.bonus_score != null && <p data-testid="bonus-score" className="mt-3 font-heading text-2xl font-extrabold text-orange">+{d.today.bonus_score}</p>}
                {d?.today.bonus_locked ? (
                  <span className={cn(buttonVariants({ variant: "outline" }), "mt-4 w-full cursor-not-allowed opacity-60")} data-testid="bonus-locked-button">
                    <Lock className="h-4 w-4" /> Locked
                  </span>
                ) : (
                  <Link to="/bonus" data-testid="play-bonus-button" className={cn(buttonVariants(), "mt-4 w-full", !bonusDone && "bg-orange text-white hover:bg-orange/90")}>
                    {bonusDone ? "View result" : "Play bonus"} <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Recent achievements</h2>
              <Link to="/profile" className="text-sm font-semibold text-brand hover:underline" data-testid="view-all-achievements-link">View all</Link>
            </div>
            {d && d.recent_achievements.length > 0 ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="recent-achievements">
                {d.recent_achievements.map((a) => <AchievementBadge key={a.id} a={a} compact />)}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-ink" data-testid="no-achievements">Solve your first puzzle to start earning badges.</p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5" data-testid="announcements-card">
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Megaphone className="h-4 w-4 text-orange" /> Announcements</h2>
          {d && d.announcements.length > 0 ? (
            <ul className="mt-3 divide-y divide-line">
              {d.announcements.map((a) => (
                <li key={a.id} className="py-3" data-testid={`announcement-${a.id}`}>
                  <p className="text-sm font-semibold text-ink">{a.title}</p>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-slate-ink">{a.body}</p>
                  <p className="mt-1 text-[11px] text-slate-ink">{formatDateTime(a.created_at)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-ink">No announcements yet.</p>
          )}
        </div>
      </section>
    </AppShell>
  );
}
