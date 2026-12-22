import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CalendarDays, CheckCircle2, Flag, Play, Users, BookOpen, Activity, Megaphone } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { STATUS_LABEL, errorMessage, formatDate, qk } from "@/lib/app";
import type { AdminTournamentOut, AnalyticsOut, OverviewOut, PoolReport } from "@/lib/types";
import { StatCard, EmptyState } from "@/components/Widgets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("rounded-2xl border border-line bg-white p-5", className)}>{children}</div>
);

export function ReadinessBox({ r, scheduled }: { r: PoolReport; scheduled?: number }) {
  return (
    <div data-testid="readiness-box" className={cn("rounded-xl border p-4 text-sm", r.ready ? "border-green-200 bg-green-50" : "border-orange/40 bg-accent")}>
      <p className="flex items-center gap-2 font-semibold text-ink">
        {r.ready ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-orange" />}
        {r.ready
          ? `Word bank ready: ${r.usable_entries} usable entries (${r.unique_words} unique words) for ${r.required} daily slots.`
          : `Word bank incomplete: ${r.usable_entries} of ${r.required} entries needed.`}
      </p>
      {scheduled !== undefined && scheduled > 0 && <p className="mt-1 text-xs text-slate-ink" data-testid="readiness-scheduled">{scheduled} of {r.required} daily slots drawn.</p>}
      {r.repeated_words.length > 0 && <p className="mt-1 text-xs text-slate-ink">Appear twice (each with its own clue): {r.repeated_words.join(", ")}</p>}
      {r.issues.map((i) => <p key={i} className="mt-1 text-xs text-[#9A4D06]">{i}</p>)}
    </div>
  );
}

export function OverviewPanel() {
  const { data: o } = useQuery({ queryKey: [...qk.admin, "overview"], queryFn: () => apiGet<OverviewOut>("/v1/admin/overview") });
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard testId="overview-status" label="Tournament" value={o ? STATUS_LABEL[o.tournament.status] : "—"} icon={<CalendarDays className="h-4 w-4" />}
          sub={o?.tournament.status === "ACTIVE" ? `Day ${o.tournament.current_day} of ${o.tournament.total_days}` : o?.tournament.start_date ? `Start ${formatDate(o.tournament.start_date)}` : "No start date"} />
        <StatCard testId="overview-players" label="Players" value={o?.players_total ?? "—"} icon={<Users className="h-4 w-4" />}
          sub={o ? `${o.players_active} active · ${o.players_suspended} suspended` : undefined} />
        <StatCard testId="overview-puzzles" label="Word bank" value={o?.words_in_bank ?? "—"} icon={<BookOpen className="h-4 w-4" />} sub={o ? `${o.days_scheduled} of 90 daily slots drawn` : undefined} />
        <StatCard testId="overview-plays-today" label="Plays today" value={o?.plays_today ?? "—"} icon={<Activity className="h-4 w-4" />} accent
          sub={o ? `${o.solved_today} solved` : undefined} />
      </div>
      {o && <ReadinessBox r={o.readiness} scheduled={o.days_scheduled} />}
      <Card>
        <p className="flex items-center gap-2 text-sm text-slate-ink"><Megaphone className="h-4 w-4 text-orange" /> {o?.announcements ?? 0} announcement(s) published.</p>
      </Card>
    </div>
  );
}

export function AnalyticsPanel() {
  const { data: a } = useQuery({ queryKey: [...qk.admin, "analytics"], queryFn: () => apiGet<AnalyticsOut>("/v1/admin/analytics") });
  const dist = (a?.guess_distribution ?? []).map((n, i) => ({ guess: `${i + 1}`, players: n }));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard testId="analytics-total-plays" label="Completed plays" value={a?.total_plays ?? "—"} />
        <StatCard testId="analytics-solve-rate" label="Solve rate" value={a ? `${a.overall_solve_rate}%` : "—"} accent />
        <StatCard testId="analytics-registrations" label="Registrations" value={a ? a.registrations_by_date.reduce((s, r) => s + r.count, 0) : "—"} />
      </div>
      {a && a.days.length === 0 ? (
        <EmptyState testId="analytics-empty" title="No gameplay data yet" body="Charts populate once players complete puzzles." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="text-sm font-bold text-ink">Daily participation</h3>
            <div className="mt-3 h-64" data-testid="analytics-daily-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={a?.days ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="day" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="main_played" name="Main played" fill="#123B63" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="main_solved" name="Main solved" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="bonus_solved" name="Bonus solved" fill="#F28C28" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card>
            <h3 className="text-sm font-bold text-ink">Main puzzle guess distribution</h3>
            <div className="mt-3 h-64" data-testid="analytics-distribution-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dist}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="guess" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="players" name="Solves" fill="#F28C28" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="lg:col-span-2 overflow-x-auto">
            <h3 className="text-sm font-bold text-ink">Per-day breakdown</h3>
            <table className="mt-3 w-full min-w-[560px] text-sm" data-testid="analytics-table">
              <thead><tr className="text-left text-xs uppercase tracking-wider text-slate-ink">
                <th className="py-2">Day</th><th>Main played</th><th>Main solved</th><th>Bonus played</th><th>Bonus solved</th><th>Avg guesses</th><th>Hints</th>
              </tr></thead>
              <tbody>
                {a?.days.map((d) => (
                  <tr key={d.day} className="border-t border-line">
                    <td className="py-2 font-semibold">{d.day}</td><td>{d.main_played}</td><td>{d.main_solved}</td><td>{d.bonus_played}</td><td>{d.bonus_solved}</td><td>{d.avg_main_guesses}</td><td>{d.hints_used}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}

export function TournamentPanel() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: [...qk.admin, "tournament"], queryFn: () => apiGet<AdminTournamentOut>("/v1/admin/tournament") });
  const [date, setDate] = useState("");
  const [startOpen, setStartOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [force, setForce] = useState(false);
  const [confirm, setConfirm] = useState("");
  const done = (msg: string) => () => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: qk.admin });
    qc.invalidateQueries({ queryKey: qk.tournament });
  };
  const fail = (e: unknown) => toast.error(errorMessage(e));
  const setDateMut = useMutation({ mutationFn: () => apiPut("/v1/admin/tournament/start-date", { start_date: date }), onSuccess: done("Start date saved"), onError: fail });
  const startMut = useMutation({
    mutationFn: () => apiPost("/v1/admin/tournament/start", { force }),
    onSuccess: () => { setStartOpen(false); done("Tournament started")(); }, onError: fail,
  });
  const endMut = useMutation({
    mutationFn: () => apiPost("/v1/admin/tournament/end", { confirm }),
    onSuccess: () => { setEndOpen(false); setConfirm(""); done("Tournament ended")(); }, onError: fail,
  });
  const t = data?.tournament;
  const r = data?.readiness;
  const editable = t?.status === "NOT_STARTED";
  const rows: [string, string, string][] = t ? [
    ["Competition", t.name, "t-name"],
    ["Status", STATUS_LABEL[t.status] + (t.ended_early ? " (ended early)" : ""), "t-status"],
    ["Timezone", t.timezone, "t-timezone"],
    ["Duration", `${t.total_days} days`, "t-duration"],
    ["Start date", formatDate(t.start_date), "t-start"],
    ["Scheduled end", formatDate(t.end_date), "t-end"],
    ["Current day", t.status === "ACTIVE" ? `Day ${t.current_day}` : "—", "t-day"],
    ["Today (IST)", formatDate(t.today), "t-today"],
  ] : [];

  return (
    <div className="space-y-5">
      <Card>
        <h3 className="text-lg font-bold text-ink">Tournament details</h3>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map(([k, v, id]) => (
            <div key={k} className="rounded-xl bg-page p-3">
              <dt className="text-xs text-slate-ink">{k}</dt>
              <dd data-testid={id} className="font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        {t?.locked && <p data-testid="t-locked" className="mt-4 rounded-lg bg-muted px-3 py-2 text-sm text-slate-ink">The tournament is complete. Settings are locked and it cannot be restarted.</p>}
      </Card>

      {r && <ReadinessBox r={r} scheduled={data?.scheduled} />}

      {editable && (
        <Card>
          <h3 className="text-lg font-bold text-ink">Schedule & start</h3>
          <p className="mt-1 text-sm text-slate-ink">Day 1 begins at 00:00 IST on the start date. Starting is permanent; it cannot be restarted after completion.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="start-date">Start date (IST)</Label>
              <Input id="start-date" type="date" value={date || t?.start_date || ""} min={t?.today} onChange={(e) => setDate(e.target.value)} data-testid="start-date-input" className="sm:w-52" />
            </div>
            <Button variant="outline" disabled={!date || setDateMut.isPending} onClick={() => setDateMut.mutate()} data-testid="save-start-date-button">Save start date</Button>
            <Button className="bg-orange text-white hover:bg-orange/90" disabled={!t?.start_date} onClick={() => { setForce(false); setStartOpen(true); }} data-testid="start-tournament-button">
              <Play className="h-4 w-4" /> Start tournament
            </Button>
          </div>
        </Card>
      )}

      {(t?.status === "ACTIVE" || t?.status === "SCHEDULED") && (
        <Card className="border-red-200">
          <h3 className="text-lg font-bold text-ink">End tournament early</h3>
          <p className="mt-1 text-sm text-slate-ink">Ends the competition immediately. Final standings freeze and settings lock permanently.</p>
          <Button variant="destructive" className="mt-4" onClick={() => setEndOpen(true)} data-testid="end-tournament-button"><Flag className="h-4 w-4" /> End early</Button>
        </Card>
      )}

      <Dialog open={startOpen} onOpenChange={setStartOpen}>
        <DialogContent data-testid="start-dialog">
          <DialogHeader>
            <DialogTitle>Start the tournament?</DialogTitle>
            <DialogDescription>Day 1 will be {formatDate(t?.start_date)} (IST). Starting randomly draws the main and bonus word for all 45 days from the word bank. This cannot be undone.</DialogDescription>
          </DialogHeader>
          {r && !r.ready && (
            <label className="flex items-start gap-2 rounded-lg bg-accent p-3 text-sm text-ink">
              <Checkbox checked={force} onCheckedChange={(v) => setForce(Boolean(v))} data-testid="force-start-checkbox" />
              <span>Force start with only {r.usable_entries} of {r.required} words. Days without a word will show "not available" until you import more words and use "Draw missing days".</span>
            </label>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button className="bg-orange text-white hover:bg-orange/90" disabled={startMut.isPending || (!!r && !r.ready && !force)} onClick={() => startMut.mutate()} data-testid="confirm-start-button">
              Start now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent data-testid="end-dialog">
          <DialogHeader>
            <DialogTitle>End the tournament early?</DialogTitle>
            <DialogDescription>Type END to confirm. Gameplay stops immediately and the tournament cannot be restarted.</DialogDescription>
          </DialogHeader>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="END" data-testid="end-confirm-input" />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button variant="destructive" disabled={confirm !== "END" || endMut.isPending} onClick={() => endMut.mutate()} data-testid="confirm-end-button">End tournament</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
