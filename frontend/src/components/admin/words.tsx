import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Database, Download, FileArchive, FileUp, History, Plus, RefreshCw, ShieldAlert, Trash2, Upload } from "lucide-react";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDate, formatDateTime, qk } from "@/lib/app";
import type { DailyWordOut, DrawOut, ImportOut, OkOut, PoolReport, ScheduleOut, SelectionEventOut, WordEntryIn, WordEntryOut } from "@/lib/types";
import { Card, ReadinessBox } from "@/components/admin/Panels";
import { EmptyState } from "@/components/Widgets";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const EMPTY: WordEntryIn = { answer: "", category: "", difficulty: "", hint: "", definition: "", example: "", fact: "" };
const FIELDS: { k: keyof WordEntryIn; label: string; long?: boolean }[] = [
  { k: "answer", label: "Answer (4–7 letters)" },
  { k: "category", label: "Category" },
  { k: "difficulty", label: "Difficulty" },
  { k: "hint", label: "Hint", long: true },
  { k: "definition", label: "Definition", long: true },
  { k: "example", label: "Example", long: true },
  { k: "fact", label: "Interesting financial fact", long: true },
];

function ImportCard() {
  const qc = useQueryClient();
  const [format, setFormat] = useState<"json" | "csv">("csv");
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ImportOut | null>(null);
  const m = useMutation({
    mutationFn: (dry: boolean) => apiPost<ImportOut>("/v1/admin/word-bank/import", { format, content, dry_run: dry }),
    onSuccess: (r) => {
      setResult(r);
      if (r.ok && !r.dry_run) { toast.success(`Imported ${r.imported} words${r.skipped ? ` (${r.skipped} exact duplicates skipped)` : ""}`); qc.invalidateQueries({ queryKey: qk.admin }); }
      else if (r.ok) toast.success(`Validation passed: ${r.total_rows - r.skipped} rows ready`);
      else toast.error(`${r.errors.length} row(s) have errors. Nothing was imported`);
    },
    onError: (e) => { setResult(null); toast.error(errorMessage(e)); },
  });
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setFormat(file.name.toLowerCase().endsWith(".json") ? "json" : "csv");
    setContent(await file.text());
    setResult(null);
  };
  return (
    <Card>
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink"><FileUp className="h-5 w-5 text-orange" /> Import approved words</h3>
      <p className="mt-1 text-sm text-slate-ink">
        CSV or JSON with <code className="rounded bg-muted px-1 text-xs">answer, category, difficulty, hint, definition, example, fact</code>. Any
        <code className="mx-1 rounded bg-muted px-1 text-xs">day</code>/<code className="mx-1 rounded bg-muted px-1 text-xs">type</code> columns are ignored: daily words are drawn at random when the tournament starts.
        Text is stored exactly as supplied. A word may appear at most twice (each with its own clue); exact duplicate rows are skipped.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-brand/40 bg-page px-4 py-2.5 text-sm font-medium text-brand hover:bg-secondary">
          <Upload className="h-4 w-4" /> {fileName || "Choose .csv or .json file"}
          <input type="file" accept=".csv,.json,application/json,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} data-testid="import-file-input" />
        </label>
        <Select value={format} onValueChange={(v) => setFormat(v as "json" | "csv")}>
          <SelectTrigger className="sm:w-32" data-testid="import-format-select"><SelectValue>{(v) => String(v).toUpperCase()}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="csv">CSV</SelectItem><SelectItem value="json">JSON</SelectItem></SelectContent>
        </Select>
      </div>
      <Textarea className="mt-3 min-h-32 font-mono text-xs" placeholder="…or paste CSV / JSON content here" value={content}
        onChange={(e) => { setContent(e.target.value); setResult(null); }} data-testid="import-content-textarea" />
      <div className="mt-3 flex gap-2">
        <Button variant="outline" disabled={!content.trim() || m.isPending} onClick={() => m.mutate(true)} data-testid="import-validate-button">Validate only</Button>
        <Button className="bg-orange text-white hover:bg-orange/90" disabled={!content.trim() || m.isPending} onClick={() => m.mutate(false)} data-testid="import-submit-button">Import words</Button>
      </div>
      {result && (
        <div className={cn("mt-4 rounded-xl border p-3", result.ok ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50")}>
          <p data-testid="import-result" className="text-sm font-semibold text-ink">
            {result.ok ? (result.dry_run ? `Valid: ${result.total_rows - result.skipped} rows ready.` : `Imported ${result.imported} of ${result.total_rows} rows.`) : `${result.errors.length} of ${result.total_rows} rows have errors. Nothing was imported.`}
            {result.skipped > 0 && ` ${result.skipped} exact duplicate row(s) skipped.`}
          </p>
          {result.errors.length > 0 && (
            <ul className="mt-2 max-h-60 space-y-1 overflow-auto text-xs" data-testid="import-errors">
              {result.errors.map((e) => <li key={e.row} className="rounded bg-white px-2 py-1 text-red-800"><b>Row {e.row}:</b> {e.errors.join("; ")}</li>)}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

export function WordBankPanel() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<WordEntryIn>(EMPTY);
  const { data: report } = useQuery({ queryKey: [...qk.admin, "pool"], queryFn: () => apiGet<PoolReport>("/v1/admin/word-bank/validate") });
  const { data: words, isLoading } = useQuery({
    queryKey: [...qk.admin, "words", q],
    queryFn: () => apiGet<WordEntryOut[]>(`/v1/admin/word-bank${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: qk.admin });
  const add = useMutation({
    mutationFn: () => apiPost<WordEntryOut>("/v1/admin/word-bank", form),
    onSuccess: () => { toast.success("Word added"); setAddOpen(false); setForm(EMPTY); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkOut>(`/v1/admin/word-bank/${id}`),
    onSuccess: () => { toast.success("Word removed"); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-4">
      {report && <ReadinessBox r={report} />}
      <ImportCard />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Input placeholder="Search words" value={q} onChange={(e) => setQ(e.target.value)} className="bg-white sm:w-56" data-testid="word-search-input" />
        <Button className="bg-orange text-white hover:bg-orange/90" onClick={() => setAddOpen(true)} data-testid="add-word-button"><Plus className="h-4 w-4" /> Add word</Button>
      </div>
      {isLoading ? <p className="text-sm text-slate-ink">Loading word bank…</p> : !words || words.length === 0 ? (
        <EmptyState testId="words-empty" title="Word bank is empty" body="Import the approved CSV or JSON file above." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[760px] text-sm" data-testid="words-table">
            <thead className="bg-page text-left text-xs uppercase tracking-wider text-slate-ink">
              <tr><th className="px-4 py-2.5">Answer</th><th>Category</th><th>Difficulty</th><th>Hint shown to players</th><th>Assigned</th><th className="pr-4 text-right">Remove</th></tr>
            </thead>
            <tbody>
              {words.map((w) => (
                <tr key={w.id} className="border-t border-line align-top" data-testid={`word-row-${w.answer}`}>
                  <td className="px-4 py-2.5 font-mono font-bold tracking-wider text-brand">{w.answer}</td>
                  <td className="py-2.5">{w.category}</td>
                  <td className="py-2.5">{w.difficulty}</td>
                  <td className="max-w-[320px] py-2.5 text-xs text-slate-ink">{w.masked_hint}{w.masked_hint !== w.hint && <span className="ml-1 rounded bg-accent px-1 text-[10px] font-semibold text-[#9A4D06]">masked</span>}</td>
                  <td className="py-2.5 text-xs">{w.assigned_day ? `Day ${w.assigned_day} ${w.assigned_kind}` : "—"}</td>
                  <td className="pr-4 text-right">
                    <Button size="icon-sm" variant="ghost" aria-label="Remove word" disabled={!!w.assigned_day || del.isPending} onClick={() => del.mutate(w.id)} data-testid={`delete-word-${w.id}`}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="add-word-dialog">
          <DialogHeader><DialogTitle>Add a word to the bank</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            {FIELDS.map(({ k, label, long }) => (
              <div key={k} className="space-y-1.5">
                <Label htmlFor={`w-${k}`}>{label}</Label>
                {long
                  ? <Textarea id={`w-${k}`} required rows={2} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`word-${k}-input`} />
                  : <Input id={`w-${k}`} required value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`word-${k}-input`} />}
              </div>
            ))}
            <DialogFooter>
              <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
              <Button type="submit" disabled={add.isPending} className="bg-orange text-white hover:bg-orange/90" data-testid="word-save-button">Add word</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const PHASE_STYLE: Record<string, string> = { past: "bg-muted text-slate-ink", today: "bg-orange text-white", upcoming: "bg-secondary text-brand" };
const EVENT_LABEL: Record<string, string> = { draw: "Drawn at start", fill: "Drawn (fill)", replace: "Replaced", emergency_replace: "Emergency replacement" };

export function DailyWordsPanel() {
  const qc = useQueryClient();
  const [target, setTarget] = useState<DailyWordOut | null>(null);
  const [reason, setReason] = useState("");
  const [emergency, setEmergency] = useState(false);
  const { data } = useQuery({ queryKey: [...qk.admin, "daily"], queryFn: () => apiGet<ScheduleOut>("/v1/admin/daily-words") });
  const { data: history } = useQuery({ queryKey: [...qk.admin, "history"], queryFn: () => apiGet<SelectionEventOut[]>("/v1/admin/daily-words/history") });
  const refresh = () => qc.invalidateQueries({ queryKey: qk.admin });
  const fill = useMutation({
    mutationFn: () => apiPost<DrawOut>("/v1/admin/daily-words/fill"),
    onSuccess: (r) => { toast.success(`Drew ${r.drawn} word(s); ${r.empty_remaining} slot(s) still empty`); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const replace = useMutation({
    mutationFn: (w: DailyWordOut) => apiPost<DailyWordOut>(`/v1/admin/daily-words/${w.day}/${w.kind}/replace`, { reason, emergency }),
    onSuccess: (w) => { toast.success(`Day ${w.day} ${w.kind} is now ${w.answer}`); setTarget(null); setReason(""); setEmergency(false); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const running = data && (data.tournament_status === "ACTIVE" || data.tournament_status === "SCHEDULED");
  const today = data?.items.filter((i) => i.phase === "today") ?? [];
  return (
    <div className="space-y-5">
      {data && data.items.length === 0 ? (
        <EmptyState testId="daily-empty" title="No words drawn yet" body="When you start the tournament, a main and a bonus word are drawn at random for every one of the 45 days. Answers are visible only here, to admins." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><p className="text-xs uppercase tracking-wider text-slate-ink">Slots drawn</p><p data-testid="daily-scheduled" className="font-heading text-2xl font-extrabold text-brand">{data?.scheduled ?? "—"} / {data?.required ?? 90}</p></Card>
            {today.map((t) => (
              <Card key={t.kind} className="border-orange/40">
                <p className="text-xs uppercase tracking-wider text-slate-ink">Today · {t.kind}</p>
                <p data-testid={`today-${t.kind}`} className="font-mono text-2xl font-extrabold tracking-widest text-orange">{t.answer}</p>
              </Card>
            ))}
          </div>
          {running && data && data.scheduled < data.required && (
            <Button variant="outline" onClick={() => fill.mutate()} disabled={fill.isPending} data-testid="fill-missing-button"><RefreshCw className="h-4 w-4" /> Draw missing days</Button>
          )}
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[760px] text-sm" data-testid="schedule-table">
              <thead className="bg-page text-left text-xs uppercase tracking-wider text-slate-ink">
                <tr><th className="px-4 py-2.5">Day</th><th>Date (IST)</th><th>Type</th><th>Answer</th><th>Category</th><th>Plays</th><th>Status</th><th className="pr-4 text-right">Action</th></tr>
              </thead>
              <tbody>
                {data?.items.map((w) => (
                  <tr key={`${w.day}-${w.kind}`} className={cn("border-t border-line", w.phase === "today" && "bg-accent/60")} data-testid={`schedule-row-${w.day}-${w.kind}`}>
                    <td className="px-4 py-2 font-semibold">{w.day}</td>
                    <td className="text-slate-ink">{formatDate(w.selection_date)}</td>
                    <td className="capitalize">{w.kind}</td>
                    <td className="font-mono font-bold tracking-wider text-brand">{w.answer}{w.revision > 1 && <span className="ml-1 text-[10px] text-orange">rev {w.revision}</span>}</td>
                    <td className="max-w-[140px] truncate">{w.category}</td>
                    <td>{w.plays_count}</td>
                    <td><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", PHASE_STYLE[w.phase])}>{w.phase}</span></td>
                    <td className="pr-4 text-right">
                      {running && w.phase !== "past" && (
                        <Button size="sm" variant="ghost" onClick={() => { setTarget(w); setEmergency(false); setReason(""); }} data-testid={`replace-${w.day}-${w.kind}`}>Replace</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink"><History className="h-4 w-4 text-orange" /> Selection history</h3>
        {history && history.length > 0 ? (
          <ul className="mt-3 max-h-80 divide-y divide-line overflow-auto text-sm" data-testid="selection-history">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>Day {h.day} {h.kind}</b> · {EVENT_LABEL[h.event] ?? h.event}: <span className="font-mono font-bold text-brand">{h.answer}</span>{h.previous_answer && <span className="text-slate-ink"> (was {h.previous_answer})</span>}{h.reason && <span className="text-slate-ink"> · “{h.reason}”</span>}</span>
                <span className="text-xs text-slate-ink">{formatDateTime(h.created_at)}{h.admin_email ? ` · ${h.admin_email}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-slate-ink" data-testid="history-empty">No selections yet.</p>}
      </Card>
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent data-testid="replace-dialog">
          <DialogHeader>
            <DialogTitle>Replace Day {target?.day} {target?.kind} ({target?.answer})?</DialogTitle>
            <DialogDescription>A different unused word is drawn at random from the bank. The change is audit-logged.</DialogDescription>
          </DialogHeader>
          {target && target.plays_count > 0 && (
            <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              <Checkbox checked={emergency} onCheckedChange={(v) => setEmergency(Boolean(v))} data-testid="emergency-checkbox" />
              <span><ShieldAlert className="mr-1 inline h-4 w-4" /> Emergency replacement: {target.plays_count} player(s) already started. In-progress attempts are reset; completed scores are kept.</span>
            </label>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="replace-reason">Reason (required, min. 10 characters)</Label>
            <Textarea id="replace-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="replace-reason-input" />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button variant="destructive" disabled={reason.trim().length < 10 || replace.isPending || (!!target && target.plays_count > 0 && !emergency)}
              onClick={() => target && replace.mutate(target)} data-testid="confirm-replace-button">Replace word</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ExportsPanel() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink"><FileArchive className="h-5 w-5 text-orange" /> Complete source code</h3>
        <p className="mt-1 text-sm text-slate-ink">ZIP with frontend, backend, tests, scripts, docs, README and <code className="rounded bg-muted px-1 text-xs">.env.example</code>. Real <code className="rounded bg-muted px-1 text-xs">.env</code> files, passwords and secrets are excluded.</p>
        <a href="/api/v1/admin/export/source" download className={cn(buttonVariants(), "mt-4 bg-orange text-white hover:bg-orange/90")} data-testid="download-source-button">
          <Download className="h-4 w-4" /> Download findle-source.zip
        </a>
        <p className="mt-3 text-xs text-slate-ink" data-testid="source-guide-note">To set FINDLE up on a new host, open <code className="rounded bg-muted px-1">DEPLOY.md</code> inside the ZIP (also in your private GitHub repository <code className="rounded bg-muted px-1">findle</code>).</p>
      </Card>
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink"><Database className="h-5 w-5 text-brand" /> Tournament & daily words</h3>
        <p className="mt-1 text-sm text-slate-ink">JSON export of tournament settings, all drawn daily words, selection history and the word bank. Full database backups (players, scores) use <code className="rounded bg-muted px-1 text-xs">scripts/backup_db.sh</code>.</p>
        <a href="/api/v1/admin/export/data" download className={cn(buttonVariants({ variant: "outline" }), "mt-4")} data-testid="download-data-button">
          <Download className="h-4 w-4" /> Download tournament export
        </a>
      </Card>
    </div>
  );
}
