import { useQuery } from "@tanstack/react-query";
import { Flame, Lightbulb, Percent, Star, Target, Trophy } from "lucide-react";
import { apiGet } from "@/lib/api";
import { formatDate, qk } from "@/lib/app";
import type { ProfileOut } from "@/lib/types";
import { AppShell, PageHeader } from "@/components/Layout";
import { AchievementBadge, EmptyState, PlayStatusPill, StatCard } from "@/components/Widgets";

export default function Profile() {
  const { data: p, isError } = useQuery({ queryKey: qk.profile, queryFn: () => apiGet<ProfileOut>("/v1/me/profile") });
  const maxDist = p ? Math.max(1, ...p.stats.guess_distribution) : 1;
  return (
    <AppShell>
      <PageHeader eyebrow="Player profile" title={p?.user.name ?? "Your profile"}>
        {p && <p className="text-sm text-slate-ink" data-testid="profile-college">{p.user.college} · joined {formatDate(p.user.created_at)}</p>}
      </PageHeader>
      {isError && <p className="mb-4 text-sm text-slate-ink" data-testid="profile-error">Couldn't load your profile right now.</p>}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard testId="profile-points" label="Total points" value={p?.stats.total_points ?? "—"} icon={<Star className="h-4 w-4" />} accent />
        <StatCard testId="profile-rank" label="Overall rank" value={p?.rank ? `#${p.rank}` : "—"} icon={<Trophy className="h-4 w-4" />} />
        <StatCard testId="profile-streak" label="Current streak" value={p ? `${p.current_streak}d` : "—"} icon={<Flame className="h-4 w-4" />} sub={p ? `Best ${p.best_streak} days` : undefined} />
        <StatCard testId="profile-win-rate" label="Solve rate" value={p ? `${p.stats.win_rate}%` : "—"} icon={<Percent className="h-4 w-4" />} />
      </section>

      <section className="mt-5 grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div className="rounded-2xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold text-ink">Statistics</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {p && [
              ["Main solved", `${p.stats.main_solved} / ${p.stats.main_played}`, "stat-main-solved"],
              ["Bonus solved", `${p.stats.bonus_solved} / ${p.stats.bonus_played}`, "stat-bonus-solved"],
              ["Avg. guesses", String(p.stats.avg_guesses || "—"), "stat-avg-guesses"],
              ["Hints used", String(p.stats.hints_used), "stat-hints-used"],
            ].map(([k, v, id]) => (
              <div key={k} className="rounded-xl bg-page p-3">
                <dt className="text-xs text-slate-ink">{k}</dt>
                <dd data-testid={id} className="font-heading text-xl font-bold text-brand">{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-5 flex items-center gap-1.5 text-sm font-bold text-ink"><Target className="h-4 w-4 text-orange" /> Main puzzle guess distribution</h3>
          <div className="mt-3 space-y-1.5" data-testid="guess-distribution">
            {(p?.stats.guess_distribution ?? [0, 0, 0, 0, 0, 0]).map((n, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-3 text-slate-ink">{i + 1}</span>
                <div className="h-5 flex-1 rounded bg-muted">
                  {n > 0 && (
                    <div className="flex h-full items-center justify-end rounded bg-brand px-1.5 text-[11px] font-semibold text-white transition-[width] duration-500"
                      style={{ width: `${Math.max(8, (n / maxDist) * 100)}%` }}>{n}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold text-ink">Achievements</h2>
          <p className="text-xs text-slate-ink">{p ? `${p.achievements.filter((a) => a.unlocked).length} of ${p.achievements.length} unlocked` : ""}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="achievements-grid">
            {p?.achievements.map((a) => <AchievementBadge key={a.id} a={a} />)}
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-line bg-white p-5">
        <h2 className="text-lg font-bold text-ink">Puzzle history</h2>
        {p && p.history.length > 0 ? (
          <ul className="mt-3 divide-y divide-line" data-testid="history-list">
            {p.history.map((h) => (
              <li key={`${h.day}-${h.kind}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm" data-testid={`history-${h.day}-${h.kind}`}>
                <span className="font-semibold text-ink">Day {h.day} · {h.kind === "main" ? "Main" : "Bonus"}</span>
                <span className="flex items-center gap-3 text-slate-ink">
                  {h.hint_used && <Lightbulb className="h-3.5 w-3.5 text-orange" aria-label="Hint used" />}
                  <span>{h.guess_count} {h.guess_count === 1 ? "guess" : "guesses"}</span>
                  <PlayStatusPill status={h.status} />
                  <b className="w-12 text-right text-brand">{h.score} pts</b>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-3"><EmptyState testId="history-empty" title="No puzzles played yet" body="Your daily results will appear here." /></div>
        )}
      </section>
    </AppShell>
  );
}
