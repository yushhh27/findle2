import { NavLink, Navigate, useParams } from "react-router-dom";
import { BarChart3, BookOpen, CalendarCog, ClipboardList, Download, LayoutDashboard, LogOut, Megaphone, Puzzle, Trophy, Users } from "lucide-react";
import { LOGO_ICON, useMe } from "@/lib/app";
import { endSession } from "@/lib/session";
import { AnalyticsPanel, OverviewPanel, TournamentPanel } from "@/components/admin/Panels";
import { DailyWordsPanel, ExportsPanel, WordBankPanel } from "@/components/admin/Words";
import { AnnouncementsPanel, AuditPanel, ParticipantsPanel } from "@/components/admin/People";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, el: OverviewPanel },
  { id: "analytics", label: "Analytics", icon: BarChart3, el: AnalyticsPanel },
  { id: "tournament", label: "Tournament", icon: CalendarCog, el: TournamentPanel },
  { id: "daily", label: "Daily Words", icon: Puzzle, el: DailyWordsPanel },
  { id: "words", label: "Word Bank", icon: BookOpen, el: WordBankPanel },
  { id: "participants", label: "Participants", icon: Users, el: ParticipantsPanel },
  { id: "announcements", label: "Announcements", icon: Megaphone, el: AnnouncementsPanel },
  { id: "audit", label: "Audit Logs", icon: ClipboardList, el: AuditPanel },
  { id: "exports", label: "Downloads", icon: Download, el: ExportsPanel },
];

export default function Admin() {
  const { section = "overview" } = useParams();
  const { data: me } = useMe();
  const current = SECTIONS.find((s) => s.id === section);
  if (!current) return <Navigate to="/admin" replace />;
  const Panel = current.el;
  return (
    <div className="min-h-screen bg-page lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="bg-brand-deep text-white lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        <div className="flex items-center gap-2.5 px-5 py-4">
          <img src={LOGO_ICON} alt="FINXplore logo" className="h-9 w-9 rounded-md bg-white object-contain" />
          <div className="leading-tight">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">FINXplore presents FINDLE</p>
            <p className="font-heading font-bold">Admin Console</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible" data-testid="admin-nav">
          {SECTIONS.map((s) => (
            <NavLink key={s.id} to={s.id === "overview" ? "/admin" : `/admin/${s.id}`} end data-testid={`admin-nav-${s.id}`}
              className={({ isActive }) => cn("flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200",
                isActive || (s.id === "overview" && section === "overview") ? "bg-brand text-white shadow-[inset_3px_0_0_#F28C28]" : "text-[#CBD5E1] hover:bg-white/5 hover:text-white")}>
              <s.icon className="h-4 w-4" /> {s.label}
            </NavLink>
          ))}
          <NavLink to="/leaderboard" data-testid="admin-nav-leaderboard" className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[#CBD5E1] hover:bg-white/5 hover:text-white">
            <Trophy className="h-4 w-4" /> Leaderboard
          </NavLink>
        </nav>
        <div className="hidden border-t border-white/10 px-5 py-4 lg:block">
          <p className="truncate text-xs text-[#94A3B8]" data-testid="admin-email">{me?.email}</p>
          <button onClick={() => endSession("/")} data-testid="admin-logout-button" className="mt-2 flex items-center gap-2 text-sm font-medium text-white hover:text-orange">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange">Administration</p>
            <h1 className="mt-1 text-2xl font-extrabold text-ink md:text-3xl" data-testid="admin-section-title">{current.label}</h1>
          </div>
          <button onClick={() => endSession("/")} data-testid="admin-mobile-logout-button" className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-ink lg:hidden">
            Sign out
          </button>
        </div>
        <Panel />
      </main>
    </div>
  );
}
