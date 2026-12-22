import { Link, Navigate } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock, Gift, Lightbulb, Trophy } from "lucide-react";
import { LOGO_FULL, STATUS_LABEL, formatDate, useMe, useTournament } from "@/lib/app";
import { Navbar } from "@/components/Layout";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DEMO: { l: string; s: "correct" | "present" | "absent" }[] = [
  { l: "A", s: "correct" }, { l: "S", s: "absent" }, { l: "S", s: "present" }, { l: "E", s: "absent" }, { l: "T", s: "correct" },
];
const DEMO_CLS = { correct: "bg-tile-correct", present: "bg-tile-present", absent: "bg-tile-absent" };

export default function Landing() {
  const { data: me } = useMe();
  const { data: t } = useTournament();
  if (me) return <Navigate to={me.role === "admin" ? "/admin" : "/dashboard"} replace />;
  return (
    <div className="min-h-screen bg-page">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-14">
        <section className="grid items-center gap-8 lg:grid-cols-[1.15fr_1fr]">
          <div className="animate-rise">
            <img src={LOGO_FULL} alt="FINXPLORE 2027" data-testid="landing-logo"
              className="h-28 w-28 rounded-2xl border border-line bg-white object-contain shadow-sm md:h-36 md:w-36" />
            <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-orange">FINXplore presents</p>
            <h1 className="mt-2 font-heading text-5xl font-extrabold tracking-tight text-brand md:text-6xl">FINDLE</h1>
            <p className="mt-3 max-w-xl text-lg text-ink">
              The daily finance word challenge for India's sharpest college minds. One finance term a day, six guesses, and a bonus round for those who finish.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/register" data-testid="hero-register-button" className={cn(buttonVariants({ size: "lg" }), "bg-orange px-6 text-white hover:bg-orange/90")}>
                Join the competition <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/login" data-testid="hero-login-button" className={cn(buttonVariants({ size: "lg", variant: "outline" }), "px-6")}>
                I already have an account
              </Link>
            </div>
            <div data-testid="landing-tournament-status" className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-ink">
              <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-brand" /> {t?.total_days ?? 45}-day tournament</span>
              <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-brand" /> New puzzle at 00:00 IST</span>
              {t && (
                <span className="flex items-center gap-1.5">
                  <span className={cn("h-2 w-2 rounded-full", t.status === "ACTIVE" ? "bg-green-500" : "bg-orange")} />
                  {STATUS_LABEL[t.status]}
                  {t.status === "ACTIVE" && ` · Day ${t.current_day} of ${t.total_days}`}
                  {t.status === "SCHEDULED" && ` · starts ${formatDate(t.start_date)}`}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-line bg-white p-6 shadow-[0_12px_40px_rgba(18,59,99,0.08)] md:p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-ink">How a guess reads</p>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {DEMO.map((d, i) => (
                <div key={i} className={cn("flex aspect-square items-center justify-center rounded-lg font-mono text-2xl font-bold text-white animate-flip", DEMO_CLS[d.s])}
                  style={{ animationDelay: `${i * 120}ms` }}>{d.l}</div>
              ))}
            </div>
            <ul className="mt-5 space-y-2 text-sm text-ink">
              <li className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-tile-correct" /> Green — right letter, right spot</li>
              <li className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-tile-present" /> Orange — in the word, wrong spot</li>
              <li className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-tile-absent" /> Slate — not in the word</li>
            </ul>
            <div className="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-5 text-center">
              <div><p className="font-heading text-2xl font-extrabold text-brand">100</p><p className="text-xs text-slate-ink">pts for a 1st-guess solve</p></div>
              <div><p className="font-heading text-2xl font-extrabold text-orange">+30</p><p className="text-xs text-slate-ink">bonus round max</p></div>
              <div><p className="font-heading text-2xl font-extrabold text-brand">6</p><p className="text-xs text-slate-ink">attempts per puzzle</p></div>
            </div>
          </div>
        </section>

        <section className="mt-14 grid gap-4 md:grid-cols-3">
          {[
            { icon: CalendarDays, title: "One term a day", body: "A fresh finance word (4–7 letters) unlocks every midnight IST. Only today's puzzle counts." },
            { icon: Gift, title: "Bonus round", body: "Finish the main puzzle to unlock a bonus word worth up to 30 extra points." },
            { icon: Lightbulb, title: "Learn as you play", body: "Every answer reveals a definition, a real-world example and a financial fact." },
          ].map((f) => (
            <div key={f.title} className="rounded-2xl border border-line bg-white p-6">
              <f.icon className="h-6 w-6 text-orange" />
              <h3 className="mt-3 text-lg font-bold text-ink">{f.title}</h3>
              <p className="mt-1 text-sm text-slate-ink">{f.body}</p>
            </div>
          ))}
        </section>

        <section className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl bg-brand p-6 text-white md:flex-row md:items-center md:p-8">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold"><Trophy className="h-5 w-5 text-orange" /> Climb the intercollege leaderboard</h2>
            <p className="mt-1 text-sm text-[#CBD5E1]">Daily, weekly and overall rankings. Streaks and achievements reward consistency.</p>
          </div>
          <Link to="/register" data-testid="cta-register-button" className={cn(buttonVariants({ size: "lg" }), "bg-orange text-white hover:bg-orange/90")}>
            Register now
          </Link>
        </section>
        <footer className="mt-10 text-center text-xs text-slate-ink">FINXplore 2027 · FINXplore presents FINDLE</footer>
      </main>
    </div>
  );
}
