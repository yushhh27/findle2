import { Link, NavLink } from "react-router-dom";
import { useState, type ReactNode } from "react";
import { LogOut, Menu, Shield, X } from "lucide-react";
import { LOGO_ICON, useMe } from "@/lib/app";
import { endSession } from "@/lib/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PLAYER_LINKS = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/play", label: "Daily Puzzle" },
  { to: "/bonus", label: "Bonus" },
  { to: "/leaderboard", label: "Leaderboard" },
  { to: "/profile", label: "Profile" },
];
const ADMIN_LINKS = [
  { to: "/admin", label: "Admin Console" },
  { to: "/leaderboard", label: "Leaderboard" },
];

export function BrandMark({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} data-testid="brand-home-link" className="flex items-center gap-2.5 shrink-0">
      <img src={LOGO_ICON} alt="FINXplore logo" className="h-10 w-10 object-contain rounded-md bg-white" />
      <span className="leading-tight">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-ink">FINXplore presents</span>
        <span className="block font-heading text-lg font-extrabold tracking-tight text-brand">FINDLE</span>
      </span>
    </Link>
  );
}

export function Navbar() {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const links = me ? (me.role === "admin" ? ADMIN_LINKS : PLAYER_LINKS) : [];
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cn(
      "rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200",
      isActive ? "bg-secondary text-brand" : "text-slate-ink hover:text-brand hover:bg-secondary/60",
    );
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 md:px-8">
        <BrandMark to={me ? (me.role === "admin" ? "/admin" : "/dashboard") : "/"} />
        {me ? (
          <>
            <nav className="hidden md:flex items-center gap-1" data-testid="main-nav">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} end className={linkCls} data-testid={`nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}>
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <div className="hidden md:flex items-center gap-3">
              {me.role === "admin" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-xs font-semibold text-white">
                  <Shield className="h-3 w-3" /> Admin
                </span>
              )}
              <span data-testid="nav-user-name" className="max-w-[140px] truncate text-sm font-medium text-ink">{me.name}</span>
              <Button data-testid="logout-button" variant="outline" size="sm" onClick={() => endSession("/")}>
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </div>
            <button
              data-testid="mobile-menu-toggle"
              className="md:hidden rounded-lg p-2 text-brand hover:bg-secondary"
              aria-label="Toggle menu"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <Link to="/login" data-testid="nav-login-link" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
            <Link
              to="/register"
              data-testid="nav-register-link"
              className={cn(buttonVariants({ size: "sm" }), "bg-orange text-white hover:bg-orange/90")}
            >
              Register
            </Link>
          </div>
        )}
      </div>
      {me && open && (
        <nav data-testid="mobile-nav" className="md:hidden border-t border-line bg-white px-4 py-3 space-y-1 animate-rise">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end className={linkCls + " block"} onClick={() => setOpen(false)}
              data-testid={`mobile-nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}>
              {l.label}
            </NavLink>
          ))}
          <button data-testid="mobile-logout-button" onClick={() => endSession("/")}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-destructive hover:bg-red-50">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </nav>
      )}
    </header>
  );
}

export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-page">
      <Navbar />
      <main className={cn("mx-auto px-4 py-6 md:px-8 md:py-10", wide ? "max-w-7xl" : "max-w-6xl")}>{children}</main>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange">{eyebrow}</p>}
        <h1 className="mt-1 text-2xl font-extrabold text-ink md:text-3xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}
