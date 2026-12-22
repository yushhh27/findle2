import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Download, Trash2 } from "lucide-react";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDate, formatDateTime, qk } from "@/lib/app";
import type { AnnouncementOut, AuditPage, OkOut, ParticipantOut, ParticipantsPage } from "@/lib/types";
import { Card } from "@/components/admin/Panels";
import { EmptyState } from "@/components/Widgets";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

function Pager({ page, pages, onPage, testId }: { page: number; pages: number; onPage: (p: number) => void; testId: string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between" data-testid={testId}>
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" /> Prev</Button>
      <span className="text-sm text-slate-ink">Page {page} of {pages}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next <ChevronRight className="h-4 w-4" /></Button>
    </div>
  );
}

const STATUS_FILTER: Record<string, string> = { all: "All statuses", active: "Active", suspended: "Suspended" };

export function ParticipantsPanel() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<ParticipantOut | null>(null);
  const params = new URLSearchParams({ page: String(page) });
  if (q.trim()) params.set("q", q.trim());
  if (status !== "all") params.set("status", status);
  const { data } = useQuery({
    queryKey: [...qk.admin, "participants", params.toString()],
    queryFn: () => apiGet<ParticipantsPage>(`/v1/admin/participants?${params}`),
    placeholderData: keepPreviousData,
  });
  const m = useMutation({
    mutationFn: (p: ParticipantOut) => apiPost<OkOut>(`/v1/admin/participants/${p.id}/${p.status === "active" ? "suspend" : "reactivate"}`),
    onSuccess: (r) => { toast.success(r.message); setTarget(null); qc.invalidateQueries({ queryKey: qk.admin }); qc.invalidateQueries({ queryKey: qk.leaderboard }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input placeholder="Search name, email or college" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="bg-white sm:w-72" data-testid="participant-search-input" />
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="bg-white sm:w-40" data-testid="participant-status-filter"><SelectValue>{(v) => STATUS_FILTER[v as string]}</SelectValue></SelectTrigger>
            <SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="suspended">Suspended</SelectItem></SelectContent>
          </Select>
        </div>
        <a href="/api/v1/admin/participants/export" download className={buttonVariants({ variant: "outline" })} data-testid="export-participants-button">
          <Download className="h-4 w-4" /> Export CSV
        </a>
      </div>
      {data && data.items.length === 0 ? (
        <EmptyState testId="participants-empty" title="No participants found" body={q ? "Try a different search." : "Players appear here after they register."} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[720px] text-sm" data-testid="participants-table">
            <thead className="bg-page text-left text-xs uppercase tracking-wider text-slate-ink">
              <tr><th className="px-4 py-2.5">Name</th><th>Email</th><th>College</th><th>Joined</th><th>Points</th><th>Status</th><th className="pr-4 text-right">Action</th></tr>
            </thead>
            <tbody>
              {data?.items.map((p) => (
                <tr key={p.id} className="border-t border-line" data-testid={`participant-row-${p.id}`}>
                  <td className="px-4 py-2.5 font-semibold text-ink">{p.name}</td>
                  <td className="text-slate-ink">{p.email}</td>
                  <td className="max-w-[160px] truncate">{p.college}</td>
                  <td>{formatDate(p.created_at)}</td>
                  <td className="font-semibold text-brand">{p.points}</td>
                  <td><span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", p.status === "active" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>{p.status}</span></td>
                  <td className="pr-4 text-right">
                    <Button size="sm" variant={p.status === "active" ? "destructive" : "outline"} onClick={() => setTarget(p)} data-testid={`toggle-status-${p.id}`}>
                      {p.status === "active" ? "Suspend" : "Reactivate"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} testId="participants-pagination" />}
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent data-testid="participant-status-dialog">
          <DialogHeader>
            <DialogTitle>{target?.status === "active" ? "Suspend" : "Reactivate"} {target?.name}?</DialogTitle>
            <DialogDescription>
              {target?.status === "active" ? "Suspended players cannot sign in or play, and are hidden from leaderboards." : "The player regains full access and reappears on leaderboards."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button variant={target?.status === "active" ? "destructive" : "default"} disabled={m.isPending} onClick={() => target && m.mutate(target)} data-testid="confirm-status-button">Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AnnouncementsPanel() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const { data } = useQuery({ queryKey: [...qk.admin, "announcements"], queryFn: () => apiGet<AnnouncementOut[]>("/v1/announcements") });
  const refresh = () => { qc.invalidateQueries({ queryKey: qk.admin }); qc.invalidateQueries({ queryKey: qk.dashboard }); };
  const create = useMutation({
    mutationFn: () => apiPost<AnnouncementOut>("/v1/admin/announcements", { title, body }),
    onSuccess: () => { toast.success("Announcement published"); setTitle(""); setBody(""); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkOut>(`/v1/admin/announcements/${id}`),
    onSuccess: () => { toast.success("Announcement deleted"); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Card>
        <h3 className="text-lg font-bold text-ink">New announcement</h3>
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="a-title">Title</Label><Input id="a-title" required minLength={2} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="announcement-title-input" /></div>
          <div className="space-y-1.5"><Label htmlFor="a-body">Message</Label><Textarea id="a-body" required minLength={2} rows={4} value={body} onChange={(e) => setBody(e.target.value)} data-testid="announcement-body-input" /></div>
          <Button type="submit" disabled={create.isPending} className="bg-orange text-white hover:bg-orange/90" data-testid="announcement-submit-button">Publish</Button>
        </form>
      </Card>
      <Card>
        <h3 className="text-lg font-bold text-ink">Published</h3>
        {data && data.length > 0 ? (
          <ul className="mt-3 divide-y divide-line" data-testid="announcements-list">
            {data.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-semibold text-ink">{a.title}</p><p className="whitespace-pre-line text-sm text-slate-ink">{a.body}</p><p className="mt-1 text-[11px] text-slate-ink">{formatDateTime(a.created_at)}</p></div>
                <Button size="icon-sm" variant="ghost" aria-label="Delete announcement" onClick={() => del.mutate(a.id)} data-testid={`delete-announcement-${a.id}`}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-ink" data-testid="announcements-empty">No announcements yet.</p>}
      </Card>
    </div>
  );
}

export function AuditPanel() {
  const [page, setPage] = useState(1);
  const { data } = useQuery({
    queryKey: [...qk.admin, "audit", page],
    queryFn: () => apiGet<AuditPage>(`/v1/admin/audit-logs?page=${page}`),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-4">
      {data && data.items.length === 0 ? (
        <EmptyState testId="audit-empty" title="No admin actions yet" body="Every administrative action is recorded here." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[640px] text-sm" data-testid="audit-table">
            <thead className="bg-page text-left text-xs uppercase tracking-wider text-slate-ink">
              <tr><th className="px-4 py-2.5">When (IST)</th><th>Admin</th><th>Action</th><th>Details</th></tr>
            </thead>
            <tbody>
              {data?.items.map((l) => (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-ink">{formatDateTime(l.created_at)}</td>
                  <td>{l.admin_email}</td>
                  <td><code className="rounded bg-secondary px-1.5 py-0.5 text-xs text-brand">{l.action}</code></td>
                  <td className="max-w-[320px] break-words py-2.5 text-xs text-slate-ink">{Object.keys(l.details).length ? JSON.stringify(l.details) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} testId="audit-pagination" />}
    </div>
  );
}
