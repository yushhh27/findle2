import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Crown, Search } from "lucide-react";
import { apiGet } from "@/lib/api";
import { LOGO_ICON, qk, useMe, useTournament } from "@/lib/app";
import type { LeaderboardEntry, LeaderboardOut } from "@/lib/types";
import { AppShell, PageHeader } from "@/components/Layout";
import { EmptyState } from "@/components/Widgets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Scope = "overall" | "daily" | "weekly";

const PODIUM_STYLE = [
  { ring: "border-orange shadow-[0_10px_30px_rgba(242,140,40,0.25)]", badge: "bg-orange", h: "md:pt-10" },
  { ring: "border-[#94A3B8]", badge: "bg-[#94A3B8]", h: "md:pt-16" },
  { ring: "border-[#B45309]", badge: "bg-[#B45309]", h: "md:pt-20" },
];

function PodiumCard({ e, place, mine }: { e: LeaderboardEntry; place: number; mine: boolean }) {
  const s = PODIUM_STYLE[place];
  return (
    <div className={cn("flex flex-col", s.h)}>
      <div data-testid={`podium-${place + 1}`} className={cn("rounded-2xl border-2 bg-white p-4 text-center", s.ring, mine && "ring-2 ring-brand/30")}>
        <span className={cn("mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white", s.badge)}>
          {place === 0 ? <Crown className="h-4 w-4" /> : e.rank}
        </span>
        <p className="mt-2 truncate font-heading font-bold text-ink">{e.name}</p>
        <p className="truncate text-xs text-slate-ink">{e.college}</p>
        <p className="mt-2 font-heading text-2xl font-extrabold text-brand">{e.points}</p>
        <p className="text-[11px] text-slate-ink">{e.main_solved} main · {e.bonus_solved} bonus</p>
      </div>
    </div>
  );
}

export default function Leaderboard() {
  const { data: me } = useMe();
  const { data: t } = useTournament();
  const [scope, setScope] = useState<Scope>("overall");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [day, setDay] = useState<string>("");
  const [week, setWeek] = useState<string>("");

  const params = new URLSearchParams({ scope, page: String(page) });
  if (q.trim()) params.set("q", q.trim());
  if (scope === "daily" && day) params.set("day", day);
  if (scope === "weekly" && week) params.set("week", week);

  const { data, isLoading, isError } = useQuery({
    queryKey: [...qk.leaderboard, params.toString()],
    queryFn: () => apiGet<LeaderboardOut>(`/v1/leaderboard?${params}`),
    placeholderData: keepPreviousData,
  });

  const refDay = t?.status === "ACTIVE" ? t.current_day : t?.status === "COMPLETED" ? t.ended_on_day ?? t.total_days : 0;
  const dayOptions = Array.from({ length: refDay }, (_, i) => String(i + 1));
  const weekOptions = Array.from({ length: Math.ceil(refDay / 7) }, (_, i) => String(i + 1));
  const podiumOrder = data ? [data.podium[1], data.podium[0], data.podium[2]] : [];

  return (
    <AppShell>
      <PageHeader eyebrow="FINXplore presents FINDLE" title="Leaderboard">
        <img src={LOGO_ICON} alt="" className="hidden h-12 w-12 object-contain md:block" />
      </PageHeader>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs value={scope} onValueChange={(v) => { setScope(v as Scope); setPage(1); }}>
          <TabsList data-testid="leaderboard-scope-tabs">
            <TabsTrigger value="overall" data-testid="scope-overall">Overall</TabsTrigger>
            <TabsTrigger value="daily" data-testid="scope-daily">Daily</TabsTrigger>
            <TabsTrigger value="weekly" data-testid="scope-weekly">Weekly</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-col gap-2 sm:flex-row">
          {scope === "daily" && dayOptions.length > 0 && (
            <Select value={day || String(data?.day ?? refDay)} onValueChange={(v) => { setDay(v); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-36 bg-white" data-testid="day-select"><SelectValue>{(v) => `Day ${v}`}</SelectValue></SelectTrigger>
              <SelectContent>{dayOptions.map((d) => <SelectItem key={d} value={d}>Day {d}</SelectItem>)}</SelectContent>
            </Select>
          )}
          {scope === "weekly" && weekOptions.length > 0 && (
            <Select value={week || String(data?.week ?? 1)} onValueChange={(v) => { setWeek(v); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-36 bg-white" data-testid="week-select"><SelectValue>{(v) => `Week ${v}`}</SelectValue></SelectTrigger>
              <SelectContent>{weekOptions.map((w) => <SelectItem key={w} value={w}>Week {w}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-ink" />
            <Input data-testid="leaderboard-search-input" placeholder="Search participants" className="bg-white pl-9 sm:w-64"
              value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </div>
        </div>
      </div>

      {data && data.podium.length > 0 && !q && (
        <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="podium">
          {podiumOrder.map((e, i) => {
            if (!e) return <div key={i} className="hidden sm:block" />;
            const place = i === 1 ? 0 : i === 0 ? 1 : 2;
            return (
              <div key={e.user_id} className={cn(place === 0 ? "order-first sm:order-none" : "")}>
                <PodiumCard e={e} place={place} mine={e.user_id === me?.id} />
              </div>
            );
          })}
        </section>
      )}

      {data?.me && (
        <div data-testid="my-position" className="mt-5 flex items-center justify-between rounded-xl border border-orange/50 bg-accent px-4 py-3 text-sm">
          <span className="font-semibold text-ink">Your position</span>
          <span className="text-ink"><b className="text-orange">#{data.me.rank}</b> · {data.me.points} pts</span>
        </div>
      )}

      <section className="mt-4 overflow-hidden rounded-2xl border border-line bg-white">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-ink">Loading standings…</p>
        ) : isError ? (
          <p className="p-6 text-sm text-slate-ink" data-testid="leaderboard-error">Standings are unavailable right now.</p>
        ) : !data || data.entries.length === 0 ? (
          <div className="p-4"><EmptyState testId="leaderboard-empty" title="No standings yet" body={q ? "No participants match your search." : "Rankings appear once players complete puzzles."} /></div>
        ) : (
          <>
            <div className="hidden grid-cols-[64px_1fr_90px_90px_90px] gap-2 border-b border-line bg-page px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-ink md:grid">
              <span>Rank</span><span>Participant</span><span className="text-right">Main</span><span className="text-right">Bonus</span><span className="text-right">Points</span>
            </div>
            <ul data-testid="leaderboard-table">
              {data.entries.map((e) => {
                const mine = e.user_id === me?.id;
                return (
                  <li key={e.user_id} data-testid={`leaderboard-row-${e.rank}`} data-mine={mine}
                    className={cn("grid grid-cols-[48px_1fr_auto] items-center gap-2 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[64px_1fr_90px_90px_90px]",
                      mine && "border-l-4 border-l-orange bg-accent")}>
                    <span className={cn("font-heading text-lg font-extrabold", e.rank <= 3 ? "text-orange" : "text-brand")}>#{e.rank}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{e.name}{mine && <span className="ml-2 rounded bg-orange px-1.5 py-0.5 text-[10px] font-bold text-white">YOU</span>}</span>
                      <span className="block truncate text-xs text-slate-ink">{e.college}<span className="md:hidden"> · {e.main_solved}M / {e.bonus_solved}B</span></span>
                    </span>
                    <span className="hidden text-right text-sm text-ink md:block">{e.main_solved}</span>
                    <span className="hidden text-right text-sm text-ink md:block">{e.bonus_solved}</span>
                    <span className="text-right font-heading text-lg font-bold text-brand">{e.points}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {data && data.pages > 1 && (
        <div className="mt-4 flex items-center justify-between" data-testid="leaderboard-pagination">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)} data-testid="leaderboard-prev-page">
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="text-sm text-slate-ink" data-testid="leaderboard-page-indicator">Page {data.page} of {data.pages}</span>
          <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)} data-testid="leaderboard-next-page">
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-ink">
        Ties are broken by main puzzles solved, bonus puzzles solved, then fewest guesses on solved main and bonus puzzles.
      </p>
    </AppShell>
  );
}
