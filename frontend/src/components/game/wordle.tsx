import { Delete } from "lucide-react";
import type { GuessOut, TileState } from "@/lib/types";
import { cn } from "@/lib/utils";

const TILE: Record<TileState, string> = {
  correct: "bg-tile-correct border-tile-correct text-white",
  present: "bg-tile-present border-tile-present text-white",
  absent: "bg-tile-absent border-tile-absent text-white",
};

interface GridProps {
  length: number;
  guesses: GuessOut[];
  current: string;
  maxRows: number;
  active: boolean;
  shake: boolean;
  revealRow: number | null;
}

export function WordleGrid({ length, guesses, current, maxRows, active, shake, revealRow }: GridProps) {
  const rows = Array.from({ length: maxRows }, (_, r) => r);
  return (
    <div
      role="grid"
      aria-label="Puzzle grid"
      data-testid="wordle-grid"
      className="mx-auto flex w-full flex-col gap-1.5 sm:gap-2"
      style={{ maxWidth: `${length * 64}px` }}
    >
      {rows.map((r) => {
        const g = guesses[r];
        const isCurrent = active && r === guesses.length;
        const letters = g ? g.word.split("") : isCurrent ? current.padEnd(length).split("") : Array(length).fill(" ");
        return (
          <div
            key={r}
            role="row"
            data-testid={`grid-row-${r}`}
            className={cn("grid gap-1.5 sm:gap-2", isCurrent && shake && "animate-shake")}
            style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
          >
            {letters.map((ch, c) => {
              const state = g?.feedback[c];
              const filled = ch.trim() !== "";
              return (
                <div
                  key={c}
                  role="gridcell"
                  data-testid={`tile-${r}-${c}`}
                  data-state={state ?? (filled ? "tbd" : "empty")}
                  className={cn(
                    "flex aspect-square items-center justify-center rounded-lg border-2 font-mono text-xl font-bold uppercase sm:text-2xl",
                    state ? TILE[state] : filled ? "border-brand/60 bg-white text-ink animate-pop" : "border-line bg-white text-ink",
                    state && revealRow === r && "animate-flip",
                  )}
                  style={state && revealRow === r ? { animationDelay: `${c * 100}ms` } : undefined}
                >
                  {ch.trim()}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const KEY_STATE: Record<TileState, string> = {
  correct: "bg-tile-correct text-white",
  present: "bg-tile-present text-white",
  absent: "bg-tile-absent text-white",
};

export function keyboardStates(guesses: GuessOut[]): Record<string, TileState> {
  const rank: Record<TileState, number> = { absent: 0, present: 1, correct: 2 };
  const out: Record<string, TileState> = {};
  for (const g of guesses) {
    g.word.split("").forEach((ch, i) => {
      const s = g.feedback[i];
      if (!out[ch] || rank[s] > rank[out[ch]]) out[ch] = s;
    });
  }
  return out;
}

export function VirtualKeyboard({
  onKey, states, disabled,
}: { onKey: (key: string) => void; states: Record<string, TileState>; disabled: boolean }) {
  const base =
    "flex h-12 sm:h-14 min-w-0 flex-1 items-center justify-center rounded-md text-sm font-semibold select-none transition-[background-color,transform] duration-150 active:scale-95 disabled:opacity-50";
  return (
    <div data-testid="virtual-keyboard" className="mx-auto w-full max-w-lg select-none space-y-1.5 rounded-xl border border-line bg-[#F1F5F9] p-1.5 sm:p-2">
      {ROWS.map((row, i) => (
        <div key={row} className="flex gap-1 sm:gap-1.5">
          {i === 1 && <div className="flex-[0.5]" />}
          {i === 2 && (
            <button type="button" data-testid="key-enter" disabled={disabled} onClick={() => onKey("ENTER")}
              className={cn(base, "flex-[1.6] bg-brand text-white text-xs hover:bg-brand/90")}>
              ENTER
            </button>
          )}
          {row.split("").map((ch) => (
            <button
              type="button"
              key={ch}
              data-testid={`key-${ch.toLowerCase()}`}
              disabled={disabled}
              onClick={() => onKey(ch)}
              className={cn(base, states[ch] ? KEY_STATE[states[ch]] : "bg-[#E2E8F0] text-ink hover:bg-[#d5dde8]")}
            >
              {ch}
            </button>
          ))}
          {i === 2 && (
            <button type="button" data-testid="key-backspace" aria-label="Backspace" disabled={disabled} onClick={() => onKey("BACKSPACE")}
              className={cn(base, "flex-[1.6] bg-[#E2E8F0] text-ink hover:bg-[#d5dde8]")}>
              <Delete className="h-5 w-5" />
            </button>
          )}
          {i === 1 && <div className="flex-[0.5]" />}
        </div>
      ))}
    </div>
  );
}
