"""One command to prepare a NEW FINDLE database: indexes, the tournament (Not started), and the 90-word bank.

Usage:  cd backend && python ../scripts/setup_tournament.py
Reads ../data/tournament_settings.json and the word bank it names. Safe to run again: the word bank is only
imported while it is empty, and the tournament is never started (an admin presses Start in the app).
"""
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts"))

from import_word_bank import import_file  # noqa: E402
from lib import game_logic, tournament  # noqa: E402
from lib.db import db, ensure_indexes  # noqa: E402
from lib.words import pool_report  # noqa: E402


def check_settings(s: dict) -> list[str]:
    expected = {
        "name": tournament.TOURNAMENT_NAME, "duration_days": tournament.TOTAL_DAYS, "timezone": tournament.TZ_NAME,
        "max_guesses": game_logic.MAX_GUESSES, "main_points": game_logic.MAIN_POINTS,
        "bonus_points": game_logic.BONUS_POINTS, "hint_penalty": game_logic.HINT_PENALTY,
    }
    return [f"{k}: settings file says {s.get(k)!r}, app uses {v!r}" for k, v in expected.items() if s.get(k) != v]


async def main() -> None:
    settings = json.loads((ROOT / "data" / "tournament_settings.json").read_text(encoding="utf-8"))
    problems = check_settings(settings)
    if problems:
        sys.exit("Settings do not match this version of the app:\n  " + "\n  ".join(problems))
    await ensure_indexes()
    t = await tournament.get_raw()
    print(f"Tournament: {t['name']} - {t['status']} ({t['duration_days']} days, {t['timezone']})")
    if await db.word_bank.count_documents({}) == 0:
        await import_file(ROOT / "data" / settings["word_bank_file"], dry=False)
    else:
        print(f"Word bank already has {await db.word_bank.count_documents({})} entries - not imported again.")
    r = await pool_report()
    print(f"Word bank ready: {r['ready']} ({r['usable_entries']} usable entries, {r['unique_words']} unique words, "
          f"{r['required']} needed). Next: create your admin, sign in, then press Start in Admin > Tournament.")


asyncio.run(main())
