import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, BookOpen, Lightbulb, Lock, Loader2, PartyPopper, Sparkles, Trophy, XCircle } from "lucide-react";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { errorMessage, qk } from "@/lib/app";
import type { GameState } from "@/lib/types";
import { WordleGrid, VirtualKeyboard, keyboardStates } from "@/components/game/Wordle";
import { EmptyState } from "@/components/Widgets";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const MAIN_POINTS = [100, 80, 65, 50, 35, 25];
const BONUS_POINTS = [30, 25, 20, 15, 10, 5];

function RevealPanel({ game }: { game: GameState }) {
  const r = game.reveal!;
  const solved = game.status === "solved";
  return (
    <div data-testid="reveal-panel" className="animate-rise rounded-2xl border border-line bg-white p-5 shadow-[0_8px_24px_rgba(18,59,99,0.08)] md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={cn("flex h-11 w-11 items-center justify-center rounded-full", solved ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>
            {solved ? <PartyPopper className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
          </span>
          <div>
            <p data-testid="result-headline" className="font-heading text-lg font-bold text-ink">
              {solved ? `Solved in ${game.guesses.length} ${game.guesses.length === 1 ? "guess" : "guesses"}!` : "Out of attempts"}
            </p>
            <p className="text-sm text-slate-ink">The answer was <span data-testid="reveal-answer" className="font-mono font-bold tracking-widest text-brand">{r.answer}</span></p>
          </div>
        </div>
        <div className="rounded-xl bg-accent px-4 py-2 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A4D06]">Points earned</p>
          <p data-testid="result-score" className="font-heading text-2xl font-extrabold text-orange">{game.score ?? 0}</p>
        </div>
      </div>
      <dl className="mt-5 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl bg-page p-4">
          <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand"><BookOpen className="h-3.5 w-3.5" /> Definition</dt>
          <dd data-testid="reveal-definition" className="mt-1.5 whitespace-pre-line text-sm text-ink">{r.definition}</dd>
        </div>
        <div className="rounded-xl bg-page p-4">
          <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand"><Sparkles className="h-3.5 w-3.5" /> Example</dt>
          <dd data-testid="reveal-example" className="mt-1.5 whitespace-pre-line text-sm text-ink">{r.example}</dd>
        </div>
        <div className="rounded-xl border border-orange/30 bg-accent p-4">
          <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9A4D06]"><Lightbulb className="h-3.5 w-3.5" /> Did you know?</dt>
          <dd data-testid="reveal-fact" className="mt-1.5 whitespace-pre-line text-sm text-ink">{r.fact}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function GameBoard({ kind }: { kind: "main" | "bonus" }) {
  const qc = useQueryClient();
  const { data: game, isLoading, isError } = useQuery({
    queryKey: qk.game(kind),
    queryFn: () => apiGet<GameState>(`/v1/game/${kind}`),
  });
  const [current, setCurrent] = useState("");
  const [shake, setShake] = useState(false);
  const [revealRow, setRevealRow] = useState<number | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const shakeTimer = useRef<number | undefined>(undefined);

  const playable = !!game && game.available && !game.locked && (game.status === "not_started" || game.status === "in_progress");

  const onFail = useCallback(
    (e: unknown) => {
      toast.error(errorMessage(e));
      setShake(true);
      window.clearTimeout(shakeTimer.current);
      shakeTimer.current = window.setTimeout(() => setShake(false), 400);
      if (e instanceof ApiError && (e.status === 409 || e.status === 403)) qc.invalidateQueries({ queryKey: qk.game(kind) });
    },
    [qc, kind],
  );

  const guessMut = useMutation({
    mutationFn: (word: string) => apiPost<GameState>(`/v1/game/${kind}/guess`, { word }),
    onSuccess: (data) => {
      qc.setQueryData(qk.game(kind), data);
      setRevealRow(data.guesses.length - 1);
      setCurrent("");
      qc.invalidateQueries({ queryKey: qk.dashboard });
      qc.invalidateQueries({ queryKey: qk.profile });
      qc.invalidateQueries({ queryKey: qk.leaderboard });
      if (kind === "main") qc.invalidateQueries({ queryKey: qk.game("bonus") });
      if (data.status === "solved") toast.success(`Solved! +${data.score ?? 0} points`);
      else if (data.status === "failed") toast("Out of attempts — see the answer below.");
    },
    onError: onFail,
  });

  const hintMut = useMutation({
    mutationFn: () => apiPost<GameState>(`/v1/game/${kind}/hint`),
    onSuccess: (data) => {
      qc.setQueryData(qk.game(kind), data);
      setHintOpen(false);
    },
    onError: (e) => {
      setHintOpen(false);
      onFail(e);
    },
  });

  const handleKey = useCallback(
    (key: string) => {
      if (!game || !playable || guessMut.isPending) return;
      if (key === "ENTER") {
        if (current.length !== game.length) {
          onFail(new ApiError(400, { detail: `Guess must be exactly ${game.length} letters.` }));
          return;
        }
        guessMut.mutate(current);
      } else if (key === "BACKSPACE") {
        setCurrent((c) => c.slice(0, -1));
      } else if (/^[A-Z]$/.test(key)) {
        setCurrent((c) => (c.length < game.length ? c + key : c));
      }
    },
    [game, playable, current, guessMut, onFail],
  );

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || hintOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "Enter") { e.preventDefault(); handleKey("ENTER"); }
      else if (e.key === "Backspace") handleKey("BACKSPACE");
      else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toUpperCase());
    };
    window.addEventListener("keydown", onDown);
    return () => window.removeEventListener("keydown", onDown);
  }, [handleKey, hintOpen]);

  const title = kind === "main" ? "Daily Puzzle" : "Bonus Puzzle";
  const points = kind === "main" ? MAIN_POINTS : BONUS_POINTS;

  if (isLoading)
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 data-testid="game-loading" className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  if (isError || !game)
    return <EmptyState testId="game-error" title="Puzzle unavailable" body="We couldn't load the puzzle right now. Please refresh in a moment." />;
  if (!game.available)
    return (
      <EmptyState testId="game-unavailable" title={`${title} not available`} body={game.reason ?? ""}>
        <Link to="/dashboard" className={buttonVariants({ variant: "outline" })}>Back to dashboard</Link>
      </EmptyState>
    );
  if (game.locked)
    return (
      <div data-testid="bonus-locked" className="mx-auto max-w-lg rounded-2xl border border-line bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-brand"><Lock className="h-6 w-6" /></span>
        <h2 className="mt-4 text-xl font-bold text-ink">Bonus puzzle locked</h2>
        <p className="mt-2 text-sm text-slate-ink">Finish today's main puzzle — solve it or use all six attempts — to unlock Day {game.day}'s bonus round.</p>
        <Link to="/play" data-testid="go-to-main-button" className={cn(buttonVariants(), "mt-6 bg-orange text-white hover:bg-orange/90")}>
          Play the main puzzle <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );

  const done = game.status === "solved" || game.status === "failed";
  const nextPoints = points[Math.min(game.guesses.length, 5)];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange">Day {game.day} · {kind === "main" ? "Main round" : "Bonus round"}</p>
            <h1 className="mt-1 text-2xl font-extrabold text-ink md:text-3xl" data-testid="game-title">{title}</h1>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span data-testid="game-length" className="rounded-full bg-brand px-3 py-1 font-semibold text-white">{game.length} letters</span>
            {game.category && <span data-testid="game-category" className="rounded-full border border-line bg-white px-3 py-1 font-medium text-ink">{game.category}</span>}
            {game.difficulty && <span data-testid="game-difficulty" className="rounded-full border border-line bg-white px-3 py-1 font-medium text-slate-ink">{game.difficulty}</span>}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-white p-3 shadow-[0_1px_3px_rgba(18,59,99,0.06)] sm:p-6">
          <WordleGrid length={game.length} guesses={game.guesses} current={current} maxRows={game.max_attempts}
            active={playable} shake={shake} revealRow={revealRow} />
          <p aria-live="polite" data-testid="attempts-left" className="mt-4 text-center text-sm text-slate-ink">
            {done ? "Puzzle complete" : `${game.attempts_left} of ${game.max_attempts} attempts left · next correct guess earns up to ${Math.max(0, nextPoints - (game.hint_used ? 5 : 0))} pts`}
          </p>
        </div>

        {!done && (
          <VirtualKeyboard onKey={handleKey} states={keyboardStates(game.guesses)} disabled={guessMut.isPending} />
        )}
        {done && <RevealPanel game={game} />}
        {done && kind === "main" && (
          <Link to="/bonus" data-testid="go-to-bonus-button" className={cn(buttonVariants({ size: "lg" }), "w-full bg-orange text-white hover:bg-orange/90 sm:w-auto")}>
            Bonus puzzle unlocked — play now <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        {done && kind === "bonus" && (
          <Link to="/leaderboard" data-testid="go-to-leaderboard-button" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
            <Trophy className="h-4 w-4" /> See where you rank
          </Link>
        )}
      </section>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Lightbulb className="h-4 w-4 text-orange" /> Hint</h3>
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-[#9A4D06]">−5 pts</span>
          </div>
          {game.hint ? (
            <p data-testid="hint-text" className="mt-3 rounded-lg bg-accent p-3 text-sm text-ink">{game.hint}</p>
          ) : (
            <>
              <p className="mt-2 text-xs text-slate-ink">One hint per puzzle. Using it deducts 5 points from this puzzle's score.</p>
              <Button data-testid="hint-button" variant="outline" className="mt-3 w-full border-orange/50 text-[#9A4D06] hover:bg-accent"
                disabled={!playable || hintMut.isPending} onClick={() => setHintOpen(true)}>
                Reveal hint
              </Button>
            </>
          )}
          {game.hint_used && <p data-testid="hint-used-note" className="mt-2 text-xs text-slate-ink">Hint used · 5-point deduction applies.</p>}
        </div>
        <div className="rounded-2xl border border-line bg-white p-5">
          <h3 className="text-sm font-bold text-ink">Scoring</h3>
          <ul className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            {points.map((p, i) => (
              <li key={i} className={cn("rounded-lg border px-2 py-1.5", i === game.guesses.length && !done ? "border-orange bg-accent" : "border-line")}>
                <span className="block text-slate-ink">Guess {i + 1}</span>
                <span className="font-heading font-bold text-brand">{p}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-slate-ink">
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-tile-correct" /> Right spot</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-tile-present" /> Wrong spot</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-tile-absent" /> Not in word</span>
          </div>
        </div>
      </aside>

      <Dialog open={hintOpen} onOpenChange={setHintOpen}>
        <DialogContent data-testid="hint-dialog">
          <DialogHeader>
            <DialogTitle>Use your hint?</DialogTitle>
            <DialogDescription>Revealing the hint deducts 5 points from this puzzle's score. You only get one hint per puzzle.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" data-testid="hint-cancel-button" />}>Cancel</DialogClose>
            <Button data-testid="hint-confirm-button" className="bg-orange text-white hover:bg-orange/90" disabled={hintMut.isPending} onClick={() => hintMut.mutate()}>
              Reveal hint (−5)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
