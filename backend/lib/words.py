"""Approved word bank + automatic random daily-word schedule.

- word_bank: approved candidate entries (answer + clue metadata), imported from the organiser's files.
- puzzles:   the drawn schedule, one document per (tournament_id, day, kind). Drawn once, with a
             CSPRNG, when the tournament starts. Unique indexes make concurrent draws impossible
             to diverge, and a restart can never change an already-selected word.
- selection_history: append-only log of every draw / emergency replacement.
"""

import re
import secrets
import uuid
from collections import Counter
from datetime import date, datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.tournament import TOTAL_DAYS, TOURNAMENT_ID

KINDS = ("main", "bonus")
SLOTS = [(d, k) for d in range(1, TOTAL_DAYS + 1) for k in KINDS]
REQUIRED = len(SLOTS)  # 90
MAX_USES_PER_WORD = 2  # organiser approved: a word may appear at most twice (each with its own clue)
META = ("category", "difficulty", "hint", "definition", "example", "fact")
_rng = secrets.SystemRandom()


def normalise_answer(raw: str) -> str:
    return (raw or "").strip().upper()


def mask_hint(hint: str, answer: str) -> str:
    """Blank out any word in the hint that contains the answer (e.g. 'verify' -> '______')."""
    if not hint or not answer:
        return hint
    pattern = re.compile(r"[A-Za-z]*" + re.escape(answer) + r"[A-Za-z]*", re.IGNORECASE)
    return pattern.sub(lambda m: "_" * len(m.group(0)), hint)


async def pool_report() -> dict:
    entries = await db.word_bank.find({}, {"_id": 0, "id": 1, "answer": 1}).to_list(None)
    counts = Counter(e["answer"] for e in entries)
    repeated = sorted(a for a, n in counts.items() if n > 1)
    over = sorted(a for a, n in counts.items() if n > MAX_USES_PER_WORD)
    usable = sum(min(n, MAX_USES_PER_WORD) for n in counts.values())
    issues = []
    if usable < REQUIRED:
        issues.append(f"Word bank has {usable} usable entries; {REQUIRED} are needed for {TOTAL_DAYS} days "
                      f"(shortage of {REQUIRED - usable}).")
    if over:
        issues.append(f"Words listed more than {MAX_USES_PER_WORD} times (extra copies ignored): {', '.join(over)}")
    lengths = Counter(len(e["answer"]) for e in entries)
    return {
        "ready": usable >= REQUIRED,
        "entries": len(entries),
        "usable_entries": usable,
        "unique_words": len(counts),
        "required": REQUIRED,
        "repeated_words": repeated,
        "length_breakdown": {str(k): v for k, v in sorted(lengths.items())},
        "issues": issues,
    }


def _plan(entries: list[dict], slots: list[tuple[int, str]], taken_by_day: dict[int, set[str]]) -> list[tuple]:
    """Random assignment of entries to slots so main and bonus differ on every day."""
    for _ in range(500):
        pool = entries[:]
        _rng.shuffle(pool)
        plan, ok = [], True
        day_words = {d: set(w) for d, w in taken_by_day.items()}
        for slot in slots:
            day = slot[0]
            idx = next((i for i, e in enumerate(pool) if e["answer"] not in day_words.get(day, set())), None)
            if idx is None:
                ok = False
                break
            e = pool.pop(idx)
            day_words.setdefault(day, set()).add(e["answer"])
            plan.append((slot, e))
        if ok:
            return plan
    raise RuntimeError("Could not find a valid random schedule (main and bonus must differ each day).")


async def _usable_entries(exclude_entry_ids: set[str], answer_uses: Counter) -> list[dict]:
    entries = await db.word_bank.find({}, {"_id": 0}).sort("created_at", 1).to_list(None)
    out = []
    for e in entries:
        if e["id"] in exclude_entry_ids:
            continue
        if answer_uses[e["answer"]] >= MAX_USES_PER_WORD:
            continue
        answer_uses[e["answer"]] += 1  # reserve so a 3rd copy is never usable
        out.append(e)
    return out


async def draw_schedule(start: date, only_missing: bool = False) -> dict:
    """Draw random words for every empty slot. Never touches a slot that already has a word."""
    existing = await db.puzzles.find({"tournament_id": TOURNAMENT_ID}, {"_id": 0}).to_list(None)
    filled = {(p["day"], p["kind"]) for p in existing}
    used_ids = {p["entry_id"] for p in existing}
    uses = Counter(p["answer"] for p in existing)
    taken_by_day: dict[int, set[str]] = {}
    for p in existing:
        taken_by_day.setdefault(p["day"], set()).add(p["answer"])
    empty = [s for s in SLOTS if s not in filled]
    candidates = await _usable_entries(used_ids, uses)
    fillable = empty[: len(candidates)]
    plan = _plan(candidates, fillable, taken_by_day) if fillable else []
    now = datetime.now(timezone.utc)
    docs = []
    for (day, kind), e in plan:
        docs.append({
            "id": str(uuid.uuid4()),
            "tournament_id": TOURNAMENT_ID,
            "day": day,
            "kind": kind,
            "answer": e["answer"],
            "entry_id": e["id"],
            **{k: e[k] for k in META},
            "published": True,
            "selection_date": (start + timedelta(days=day - 1)).isoformat(),
            "selected_at": now,
            "revision": 1,
            "created_at": now,
            "updated_at": now,
        })
    inserted = 0
    for d in docs:  # unique (tournament_id, day, kind) + (tournament_id, entry_id) guard concurrency
        try:
            await db.puzzles.insert_one(d)
            inserted += 1
            await db.selection_history.insert_one({
                "id": str(uuid.uuid4()), "tournament_id": TOURNAMENT_ID, "day": d["day"], "kind": d["kind"],
                "answer": d["answer"], "entry_id": d["entry_id"], "event": "fill" if only_missing else "draw",
                "previous_answer": None, "reason": None, "admin_email": None, "created_at": now,
            })
        except DuplicateKeyError:
            continue  # slot/entry taken by a concurrent draw; counted as not inserted
    return {"drawn": inserted, "empty_remaining": len(empty) - inserted}


async def replacement_entry(day: int, current_answer: str, current_entry_id: str) -> dict | None:
    existing = await db.puzzles.find({"tournament_id": TOURNAMENT_ID}, {"_id": 0}).to_list(None)
    used_ids = {p["entry_id"] for p in existing}
    uses = Counter(p["answer"] for p in existing)
    same_day = {p["answer"] for p in existing if p["day"] == day}
    candidates = [e for e in await _usable_entries(used_ids, uses) if e["answer"] not in same_day and e["answer"] != current_answer]
    return _rng.choice(candidates) if candidates else None
