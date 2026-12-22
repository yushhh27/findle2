import { CalendarCheck, Flame, Gem, Lock, Sparkles, Target, Trophy, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Achievement } from "@/lib/types";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  target: Target,
  flame: Flame,
  "calendar-check": CalendarCheck,
  gem: Gem,
  trophy: Trophy,
};

export function AchievementBadge({ a, compact = false }: { a: Achievement; compact?: boolean }) {
  const Icon = a.unlocked ? ICONS[a.icon] ?? Sparkles : Lock;
  return (
    <div
      data-testid={`achievement-${a.id}`}
      data-unlocked={a.unlocked}
      className={cn(
        "flex items-start gap-3 rounded-xl border p-3 transition-colors duration-200",
        a.unlocked ? "border-orange/40 bg-accent" : "border-line bg-white opacity-70",
      )}
    >
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
          a.unlocked ? "bg-orange text-white shadow-[0_4px_12px_rgba(242,140,40,0.35)]" : "bg-muted text-slate-ink",
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{a.title}</p>
        {!compact && <p className="text-xs text-slate-ink">{a.description}</p>}
        {a.unlocked && a.unlocked_day ? (
          <p className="mt-0.5 text-[11px] font-medium text-[#9A4D06]">Unlocked on Day {a.unlocked_day}</p>
        ) : null}
      </div>
    </div>
  );
}

export function StatCard({
  label, value, icon, accent = false, testId, sub,
}: { label: string; value: ReactNode; icon?: ReactNode; accent?: boolean; testId: string; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-[0_1px_3px_rgba(18,59,99,0.06)] md:p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-ink">{label}</p>
        {icon && <span className={accent ? "text-orange" : "text-brand"}>{icon}</span>}
      </div>
      <p data-testid={testId} className={cn("mt-2 font-heading text-2xl font-extrabold md:text-3xl", accent ? "text-orange" : "text-brand")}>
        {value}
      </p>
      {sub && <div className="mt-1 text-xs text-slate-ink">{sub}</div>}
    </div>
  );
}

export function EmptyState({ title, body, testId, children }: { title: string; body?: string; testId: string; children?: ReactNode }) {
  return (
    <div data-testid={testId} className="rounded-2xl border border-dashed border-line bg-white p-8 text-center">
      <p className="font-heading text-lg font-bold text-ink">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-md text-sm text-slate-ink">{body}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  not_started: "bg-muted text-slate-ink",
  in_progress: "bg-blue-50 text-brand",
  solved: "bg-green-50 text-green-700",
  failed: "bg-red-50 text-red-700",
  locked: "bg-muted text-slate-ink",
};
const STATUS_TEXT: Record<string, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  solved: "Solved",
  failed: "Not solved",
  locked: "Locked",
};

export function PlayStatusPill({ status, testId }: { status: string; testId?: string }) {
  return (
    <span data-testid={testId} className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_STYLES[status])}>
      {STATUS_TEXT[status] ?? status}
    </span>
  );
}
