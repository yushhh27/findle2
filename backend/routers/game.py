"""Gameplay. The server owns the answer, the feedback and the score; the client only renders."""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.game_logic import MAX_GUESSES, dictionary, evaluate, score_for
from lib.security import require_player
from lib.tournament import TOURNAMENT_ID, get_state
from lib.words import mask_hint
from models.schemas import GameState, GuessIn, GuessOut, Kind, Reveal

router = APIRouter(prefix="/game", tags=["game"])

DONE = ("solved", "failed")


async def _today_puzzle(kind: str) -> tuple[int, dict | None, str | None]:
    state = await get_state()
    status, day = state["status"], state["current_day"]
    if status == "NOT_STARTED":
        return 0, None, "The tournament has not started yet."
    if status == "SCHEDULED":
        return 0, None, f"The tournament begins on {state['start_date']} at 00:00 IST."
    if status == "COMPLETED":
        return 0, None, "The tournament has ended. Thanks for playing!"
    puzzle = await db.puzzles.find_one({"tournament_id": TOURNAMENT_ID, "day": day, "kind": kind}, {"_id": 0})
    if not puzzle:
        return day, None, f"No {kind} word is available for Day {day}."
    return day, puzzle, None


async def _bonus_locked(user_id: str, day: int) -> bool:
    main = await db.plays.find_one({"user_id": user_id, "day": day, "kind": "main"}, {"status": 1})
    return not (main and main["status"] in DONE)


def _build(kind: str, day: int, puzzle: dict, play: dict | None) -> GameState:
    play = play or {}
    puzzle = {**puzzle, **play.get("snapshot", {})}  # emergency-replaced word: show what this player actually played
    status = play.get("status", "not_started")
    guesses = [GuessOut(**g) for g in play.get("guesses", [])]
    done = status in DONE
    hint_used = bool(play.get("hint_used"))
    return GameState(
        available=True,
        kind=kind,
        day=day,
        length=len(puzzle["answer"]),
        category=puzzle["category"],
        difficulty=puzzle["difficulty"],
        status=status,
        guesses=guesses,
        attempts_left=MAX_GUESSES - len(guesses),
        hint_used=hint_used,
        hint=mask_hint(puzzle["hint"], puzzle["answer"]) if (hint_used or done) else None,
        score=play.get("score") if done else None,
        reveal=Reveal(
            answer=puzzle["answer"], definition=puzzle["definition"], example=puzzle["example"], fact=puzzle["fact"]
        )
        if done
        else None,
    )


async def _context(kind: str, user: dict) -> tuple[int, dict]:
    day, puzzle, reason = await _today_puzzle(kind)
    if not puzzle:
        raise HTTPException(status_code=409, detail=reason)
    if kind == "bonus" and await _bonus_locked(user["id"], day):
        raise HTTPException(status_code=403, detail="Complete today's main puzzle to unlock the bonus puzzle.")
    return day, puzzle


async def _ensure_play(user: dict, day: int, puzzle: dict) -> dict:
    key = {"user_id": user["id"], "puzzle_id": puzzle["id"]}
    now = datetime.now(timezone.utc)
    try:
        await db.plays.update_one(
            key,
            {
                "$setOnInsert": {
                    "id": str(uuid.uuid4()),
                    "day": day,
                    "kind": puzzle["kind"],
                    "guesses": [],
                    "guess_count": 0,
                    "hint_used": False,
                    "status": "in_progress",
                    "score": 0,
                    "created_at": now,
                    "updated_at": now,
                    "completed_at": None,
                }
            },
            upsert=True,
        )
    except DuplicateKeyError:
        pass  # a concurrent tab created it first
    return await db.plays.find_one(key, {"_id": 0})


@router.get("/{kind}", response_model=GameState)
async def get_game(kind: Kind, user: dict = Depends(require_player)):
    day, puzzle, reason = await _today_puzzle(kind)
    if not puzzle:
        return GameState(available=False, reason=reason, kind=kind, day=day)
    if kind == "bonus" and await _bonus_locked(user["id"], day):
        # No length, category or difficulty: bonus metadata stays hidden until unlocked
        return GameState(available=True, locked=True, kind=kind, day=day,
                         reason="Complete today's main puzzle to unlock the bonus puzzle.")
    play = await db.plays.find_one({"user_id": user["id"], "puzzle_id": puzzle["id"]}, {"_id": 0})
    return _build(kind, day, puzzle, play)


@router.post("/{kind}/guess", response_model=GameState)
async def guess(kind: Kind, body: GuessIn, user: dict = Depends(require_player)):
    day, puzzle = await _context(kind, user)
    answer = puzzle["answer"]
    word = body.word.strip().upper()
    if not word.isalpha() or not word.isascii():
        raise HTTPException(status_code=400, detail="Guesses may contain letters A-Z only.")
    if len(word) != len(answer):
        raise HTTPException(status_code=400, detail=f"Guess must be exactly {len(answer)} letters.")
    if word not in dictionary() and not await db.word_bank.find_one({"answer": word}, {"_id": 1}):
        raise HTTPException(status_code=400, detail="Not in word list.")

    play = await _ensure_play(user, day, puzzle)
    if play["status"] in DONE:
        raise HTTPException(status_code=409, detail="You have already completed this puzzle.")
    if any(g["word"] == word for g in play["guesses"]):
        raise HTTPException(status_code=400, detail="You already tried that word.")

    count = play["guess_count"] + 1
    solved = word == answer
    now = datetime.now(timezone.utc)
    sets: dict = {"guess_count": count, "updated_at": now}
    if solved or count >= MAX_GUESSES:
        sets.update(
            status="solved" if solved else "failed",
            score=score_for(kind, solved, count, play["hint_used"]),
            completed_at=now,
        )
    # Optimistic concurrency: only applies if nobody else changed the play since we read it.
    updated = await db.plays.find_one_and_update(
        {
            "id": play["id"],
            "status": "in_progress",
            "guess_count": play["guess_count"],
            "hint_used": play["hint_used"],
        },
        {"$push": {"guesses": {"word": word, "feedback": evaluate(word, answer)}}, "$set": sets},
        projection={"_id": 0},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=409, detail="This puzzle was updated in another tab. Please refresh.")
    return _build(kind, day, puzzle, updated)


@router.post("/{kind}/hint", response_model=GameState)
async def hint(kind: Kind, user: dict = Depends(require_player)):
    day, puzzle = await _context(kind, user)
    play = await _ensure_play(user, day, puzzle)
    updated = await db.plays.find_one_and_update(
        {"id": play["id"], "status": "in_progress", "hint_used": False},
        {"$set": {"hint_used": True, "hint_used_at": datetime.now(timezone.utc)}},
        projection={"_id": 0},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        current = await db.plays.find_one({"id": play["id"]}, {"_id": 0})
        if current["status"] in DONE:
            raise HTTPException(status_code=409, detail="This puzzle is already complete.")
        updated = current  # hint already used — idempotent, no second penalty
    return _build(kind, day, puzzle, updated)
