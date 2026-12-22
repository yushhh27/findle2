"""Administration. Every route depends on require_admin and every mutation is audit-logged."""

import csv
import io
import json
import math
import re
import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError

from lib.audit import audit
from lib.db import db
from lib.security import require_admin
from lib.tournament import TOTAL_DAYS, TOURNAMENT_ID, get_raw, get_state, today_ist
from lib.words import REQUIRED, draw_schedule, mask_hint, normalise_answer, pool_report, replacement_entry
from models.schemas import (
    DailyWordOut,
    DrawOut,
    PoolReport,
    ReplaceIn,
    ScheduleOut,
    SelectionEventOut,
    WordEntryIn,
    WordEntryOut,
    AdminTournamentOut,
    AnalyticsOut,
    AnnouncementIn,
    AnnouncementOut,
    AuditLogOut,
    AuditPage,
    DayAnalytics,
    EndIn,
    ImportError_,
    ImportIn,
    ImportOut,
    OkOut,
    OverviewOut,
    ParticipantOut,
    ParticipantsPage,
    StartDateIn,
    StartIn,
    TournamentOut,
)

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])
WORD_FIELDS = ["answer", "category", "difficulty", "hint", "definition", "example", "fact"]


# ---------------- helpers ----------------
async def readiness() -> PoolReport:
    return PoolReport(**await pool_report())


async def scheduled_count() -> int:
    return await db.puzzles.count_documents({"tournament_id": TOURNAMENT_ID})


async def user_totals() -> dict[str, dict]:
    pipeline = [
        {"$match": {"status": {"$in": ["solved", "failed"]}}},
        {"$group": {
            "_id": "$user_id",
            "points": {"$sum": "$score"},
            "main_solved": {"$sum": {"$cond": [{"$and": [{"$eq": ["$kind", "main"]}, {"$eq": ["$status", "solved"]}]}, 1, 0]}},
            "bonus_solved": {"$sum": {"$cond": [{"$and": [{"$eq": ["$kind", "bonus"]}, {"$eq": ["$status", "solved"]}]}, 1, 0]}},
        }},
    ]
    return {r["_id"]: r for r in await db.plays.aggregate(pipeline).to_list(None)}


async def plays_count(puzzle_id: str) -> int:
    return await db.plays.count_documents({"puzzle_id": puzzle_id})


# ---------------- overview & analytics ----------------
@router.get("/overview", response_model=OverviewOut)
async def overview():
    state = await get_state()
    day = state["current_day"]
    return OverviewOut(
        tournament=TournamentOut(**state),
        readiness=await readiness(),
        players_total=await db.users.count_documents({"role": "player"}),
        players_active=await db.users.count_documents({"role": "player", "status": "active"}),
        players_suspended=await db.users.count_documents({"role": "player", "status": "suspended"}),
        words_in_bank=await db.word_bank.count_documents({}),
        days_scheduled=await scheduled_count(),
        plays_today=await db.plays.count_documents({"day": day}) if day else 0,
        solved_today=await db.plays.count_documents({"day": day, "status": "solved"}) if day else 0,
        announcements=await db.announcements.count_documents({}),
    )


@router.get("/analytics", response_model=AnalyticsOut)
async def analytics():
    rows = await db.plays.aggregate([
        {"$match": {"status": {"$in": ["solved", "failed"]}}},
        {"$group": {
            "_id": {"day": "$day", "kind": "$kind"},
            "played": {"$sum": 1},
            "solved": {"$sum": {"$cond": [{"$eq": ["$status", "solved"]}, 1, 0]}},
            "solved_guesses": {"$sum": {"$cond": [{"$eq": ["$status", "solved"]}, "$guess_count", 0]}},
            "hints": {"$sum": {"$cond": ["$hint_used", 1, 0]}},
        }},
    ]).to_list(None)
    by_day: dict[int, dict] = {}
    for r in rows:
        d = by_day.setdefault(r["_id"]["day"], {"day": r["_id"]["day"], "main_played": 0, "main_solved": 0,
                                                 "bonus_played": 0, "bonus_solved": 0, "main_guesses": 0, "hints_used": 0})
        k = r["_id"]["kind"]
        d[f"{k}_played"] += r["played"]
        d[f"{k}_solved"] += r["solved"]
        d["hints_used"] += r["hints"]
        if k == "main":
            d["main_guesses"] += r["solved_guesses"]
    days = []
    for d in sorted(by_day.values(), key=lambda x: x["day"]):
        avg = round(d.pop("main_guesses") / d["main_solved"], 2) if d["main_solved"] else 0.0
        days.append(DayAnalytics(**d, avg_main_guesses=avg))
    dist_rows = await db.plays.aggregate([
        {"$match": {"status": "solved", "kind": "main"}},
        {"$group": {"_id": "$guess_count", "n": {"$sum": 1}}},
    ]).to_list(None)
    dist = [0] * 6
    for r in dist_rows:
        if 1 <= r["_id"] <= 6:
            dist[r["_id"] - 1] = r["n"]
    total = sum(r["played"] for r in rows)
    solved = sum(r["solved"] for r in rows)
    regs = await db.users.aggregate([
        {"$match": {"role": "player"}},
        {"$group": {"_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$created_at", "timezone": "Asia/Kolkata"}}, "count": {"$sum": 1}}},
        {"$sort": {"_id": 1}},
    ]).to_list(None)
    return AnalyticsOut(
        days=days, guess_distribution=dist, total_plays=total,
        overall_solve_rate=round(100 * solved / total, 1) if total else 0.0,
        registrations_by_date=[{"date": r["_id"], "count": r["count"]} for r in regs],
    )


# ---------------- tournament ----------------
@router.get("/tournament", response_model=AdminTournamentOut)
async def tournament():
    return AdminTournamentOut(tournament=TournamentOut(**await get_state()), readiness=await readiness(),
                              scheduled=await scheduled_count())


def _check_editable(raw: dict) -> None:
    if raw["status"] == "COMPLETED":
        raise HTTPException(status_code=400, detail="The tournament is completed; settings are locked.")
    if raw["status"] != "NOT_STARTED":
        raise HTTPException(status_code=400, detail="The tournament has already been started.")


@router.put("/tournament/start-date", response_model=AdminTournamentOut)
async def set_start_date(body: StartDateIn, admin: dict = Depends(require_admin)):
    raw = await get_raw()
    _check_editable(raw)
    try:
        start = date.fromisoformat(body.start_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date.")
    if start < today_ist():
        raise HTTPException(status_code=400, detail="Start date cannot be in the past (IST).")
    await db.tournament.update_one({"id": TOURNAMENT_ID, "status": "NOT_STARTED"}, {"$set": {"start_date": start.isoformat()}})
    await audit(admin, "tournament.set_start_date", TOURNAMENT_ID, {"from": raw.get("start_date"), "to": start.isoformat()})
    return await tournament()


@router.post("/tournament/start", response_model=AdminTournamentOut)
async def start_tournament(body: StartIn, admin: dict = Depends(require_admin)):
    raw = await get_raw()
    _check_editable(raw)
    if not raw.get("start_date"):
        raise HTTPException(status_code=400, detail="Set a start date before starting the tournament.")
    if date.fromisoformat(raw["start_date"]) < today_ist():
        raise HTTPException(status_code=400, detail="The start date has passed. Choose today or a future date.")
    ready = await readiness()
    if not ready.ready and not body.force:
        raise HTTPException(
            status_code=400,
            detail=f"Word bank incomplete: {ready.usable_entries} usable entries for {REQUIRED} daily slots. "
                   "Import more words, or force-start (empty days will show 'not available').",
        )
    if ready.usable_entries < 2:
        raise HTTPException(status_code=400, detail="Import the word bank before starting the tournament.")
    res = await db.tournament.update_one(
        {"id": TOURNAMENT_ID, "status": "NOT_STARTED"},
        {"$set": {"status": "ACTIVE", "started_at": datetime.now(timezone.utc), "forced_start": bool(body.force and not ready.ready)}},
    )
    if res.modified_count != 1:
        raise HTTPException(status_code=409, detail="The tournament was already started.")
    async def rollback() -> None:
        await db.puzzles.delete_many({"tournament_id": TOURNAMENT_ID})
        await db.selection_history.delete_many({"tournament_id": TOURNAMENT_ID})
        await db.tournament.update_one({"id": TOURNAMENT_ID, "status": "ACTIVE"}, {"$set": {"status": "NOT_STARTED", "started_at": None}})

    try:
        drawn = await draw_schedule(date.fromisoformat(raw["start_date"]))
    except Exception as exc:
        await rollback()
        raise HTTPException(status_code=500, detail=f"Could not draw the daily words; the tournament was not started: {exc}")
    expected_empty = max(0, REQUIRED - ready.usable_entries)
    if drawn["empty_remaining"] > expected_empty:
        await rollback()
        raise HTTPException(status_code=500, detail="Not every day received its words; the tournament was not started. Please try again.")
    await audit(admin, "tournament.start", TOURNAMENT_ID, {"start_date": raw["start_date"], "forced": body.force,
                                                           "words_drawn": drawn["drawn"], "empty_slots": drawn["empty_remaining"]})
    return await tournament()


@router.post("/tournament/end", response_model=AdminTournamentOut)
async def end_tournament(body: EndIn, admin: dict = Depends(require_admin)):
    if body.confirm != "END":
        raise HTTPException(status_code=400, detail='Type "END" to confirm ending the tournament.')
    state = await get_state()
    if state["status"] not in ("ACTIVE", "SCHEDULED"):
        raise HTTPException(status_code=400, detail="Only a started tournament can be ended.")
    res = await db.tournament.update_one(
        {"id": TOURNAMENT_ID, "status": "ACTIVE"},
        {"$set": {"status": "COMPLETED", "ended_at": datetime.now(timezone.utc), "ended_early": True,
                  "ended_on_day": state["current_day"]}},
    )
    if res.modified_count != 1:
        raise HTTPException(status_code=409, detail="The tournament has already ended.")
    await audit(admin, "tournament.end_early", TOURNAMENT_ID, {"day": state["current_day"]})
    return await tournament()


# ---------------- word bank ----------------
async def _assignments() -> dict[str, dict]:
    docs = await db.puzzles.find({"tournament_id": TOURNAMENT_ID}, {"_id": 0, "entry_id": 1, "day": 1, "kind": 1}).to_list(None)
    return {d["entry_id"]: d for d in docs}


def _word_out(e: dict, assigned: dict | None) -> WordEntryOut:
    return WordEntryOut(**{k: e.get(k) for k in ("id", "answer", "category", "difficulty", "hint", "definition", "example", "fact",
                                                 "source_row", "created_at")},
                        masked_hint=mask_hint(e["hint"], e["answer"]),
                        assigned_day=assigned["day"] if assigned else None,
                        assigned_kind=assigned["kind"] if assigned else None)


@router.get("/word-bank", response_model=list[WordEntryOut])
async def list_words(q: str = ""):
    filt = {"answer": {"$regex": re.escape(q.strip().upper())}} if q.strip() else {}
    docs = await db.word_bank.find(filt, {"_id": 0}).sort([("answer", 1), ("created_at", 1)]).to_list(None)
    assigned = await _assignments()
    return [_word_out(d, assigned.get(d["id"])) for d in docs]


@router.get("/word-bank/validate", response_model=PoolReport)
async def validate_pool():
    return await readiness()


def _parse_rows(body: ImportIn) -> list[dict]:
    if body.format == "json":
        try:
            parsed = json.loads(body.content)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail=f"Invalid JSON: {exc.msg} (line {exc.lineno})")
        if isinstance(parsed, dict):
            parsed = parsed.get("puzzles") or parsed.get("words")
        if not isinstance(parsed, list) or not all(isinstance(r, dict) for r in parsed):
            raise HTTPException(status_code=400, detail='JSON must be an array of word objects or {"words": [...]}.')
        return parsed
    reader = csv.DictReader(io.StringIO(body.content.lstrip("\ufeff")))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV has no header row.")
    return [{(k or "").strip().lower(): v for k, v in row.items()} for row in reader]


def _err_text(exc: ValidationError) -> list[str]:
    out = []
    for e in exc.errors():
        field = ".".join(str(x) for x in e["loc"]) or "row"
        msg = "must be 4-7 letters A-Z" if field == "answer" and e["type"] == "string_pattern_mismatch" else e["msg"]
        out.append(f"{field}: {msg}")
    return out


@router.post("/word-bank/import", response_model=ImportOut)
async def import_words(body: ImportIn, admin: dict = Depends(require_admin)):
    """Import approved words. day/type columns in the organiser's file are accepted and ignored:
    the daily schedule is drawn randomly. Text is stored exactly as supplied (answer upper-cased).
    Exact duplicate rows are skipped; a word may appear at most twice with different clues."""
    rows = _parse_rows(body)
    if not rows:
        raise HTTPException(status_code=400, detail="No rows found.")
    if len(rows) > 1000:
        raise HTTPException(status_code=400, detail="Import is limited to 1000 rows at a time.")
    existing = await db.word_bank.find({}, {"_id": 0, "answer": 1, "definition": 1}).to_list(None)
    seen = {(e["answer"], e["definition"].strip()) for e in existing}
    counts: dict[str, int] = {}
    for e in existing:
        counts[e["answer"]] = counts.get(e["answer"], 0) + 1
    errors: list[ImportError_] = []
    docs, skipped = [], 0
    now = datetime.now(timezone.utc)
    for i, raw in enumerate(rows, start=1):
        try:
            data = WordEntryIn(**{k: raw.get(k) for k in WORD_FIELDS if raw.get(k) is not None}).model_dump()
        except ValidationError as exc:
            errors.append(ImportError_(row=i, errors=_err_text(exc)))
            continue
        data["answer"] = normalise_answer(data["answer"])
        key = (data["answer"], data["definition"].strip())
        if key in seen:
            skipped += 1  # exact duplicate (same word + same definition)
            continue
        if counts.get(data["answer"], 0) >= 2:
            errors.append(ImportError_(row=i, errors=[f"{data['answer']} already appears twice in the word bank."]))
            continue
        seen.add(key)
        counts[data["answer"]] = counts.get(data["answer"], 0) + 1
        docs.append({"id": str(uuid.uuid4()), **data, "source_row": i, "created_at": now})
    if errors or body.dry_run:
        return ImportOut(ok=not errors, total_rows=len(rows), imported=0, skipped=skipped, dry_run=body.dry_run, errors=errors)
    if docs:
        await db.word_bank.insert_many(docs, ordered=True)
    await audit(admin, "wordbank.import", None, {"format": body.format, "rows": len(rows), "imported": len(docs), "skipped": skipped})
    return ImportOut(ok=True, total_rows=len(rows), imported=len(docs), skipped=skipped, dry_run=False, errors=[])


@router.post("/word-bank", response_model=WordEntryOut, status_code=201)
async def add_word(body: WordEntryIn, admin: dict = Depends(require_admin)):
    data = body.model_dump()
    data["answer"] = normalise_answer(data["answer"])
    if await db.word_bank.count_documents({"answer": data["answer"]}) >= 2:
        raise HTTPException(status_code=409, detail=f"{data['answer']} already appears twice in the word bank.")
    doc = {"id": str(uuid.uuid4()), **data, "source_row": None, "created_at": datetime.now(timezone.utc)}
    await db.word_bank.insert_one(doc)
    await audit(admin, "wordbank.add", doc["id"], {"answer": doc["answer"]})
    return _word_out(doc, None)


@router.delete("/word-bank/{wid}", response_model=OkOut)
async def delete_word(wid: str, admin: dict = Depends(require_admin)):
    doc = await db.word_bank.find_one({"id": wid}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Word not found.")
    if await db.puzzles.find_one({"entry_id": wid}):
        raise HTTPException(status_code=400, detail="This word is already assigned to a tournament day and cannot be removed.")
    await db.word_bank.delete_one({"id": wid})
    await audit(admin, "wordbank.delete", wid, {"answer": doc["answer"]})
    return OkOut(message="Word removed")


# ---------------- daily words (drawn schedule) ----------------
@router.get("/daily-words", response_model=ScheduleOut)
async def daily_words():
    state = await get_state()
    day = state["current_day"]
    docs = await db.puzzles.find({"tournament_id": TOURNAMENT_ID}, {"_id": 0}).sort([("day", 1), ("kind", -1)]).to_list(None)
    counts = {r["_id"]: r["n"] for r in await db.plays.aggregate([{"$group": {"_id": "$puzzle_id", "n": {"$sum": 1}}}]).to_list(None)}
    ref = day if day else (TOTAL_DAYS + 1 if state["status"] == "COMPLETED" else 0)
    items = [
        DailyWordOut(day=d["day"], kind=d["kind"], answer=d["answer"], category=d["category"], difficulty=d["difficulty"],
                     hint=mask_hint(d["hint"], d["answer"]), selection_date=d["selection_date"], selected_at=d["selected_at"],
                     revision=d.get("revision", 1), plays_count=counts.get(d["id"], 0),
                     phase="today" if d["day"] == ref else ("past" if d["day"] < ref else "upcoming"))
        for d in docs
    ]
    return ScheduleOut(tournament_status=state["status"], current_day=day, scheduled=len(items), required=REQUIRED, items=items)


@router.get("/daily-words/history", response_model=list[SelectionEventOut])
async def selection_history():
    docs = await db.selection_history.find({"tournament_id": TOURNAMENT_ID}, {"_id": 0}).sort([("created_at", -1), ("day", 1)]).to_list(500)
    return [SelectionEventOut(**d) for d in docs]


@router.post("/daily-words/fill", response_model=DrawOut)
async def fill_missing(admin: dict = Depends(require_admin)):
    state = await get_state()
    if state["status"] not in ("ACTIVE", "SCHEDULED"):
        raise HTTPException(status_code=400, detail="Missing days can only be filled while the tournament is running.")
    result = await draw_schedule(date.fromisoformat(state["start_date"]), only_missing=True)
    await audit(admin, "dailywords.fill", None, result)
    return DrawOut(**result)


@router.post("/daily-words/{day}/{kind}/replace", response_model=DailyWordOut)
async def replace_word(day: int, kind: str, body: ReplaceIn, admin: dict = Depends(require_admin)):
    if kind not in ("main", "bonus"):
        raise HTTPException(status_code=404, detail="Unknown puzzle type.")
    state = await get_state()
    if state["status"] not in ("ACTIVE", "SCHEDULED"):
        raise HTTPException(status_code=400, detail="Words can only be replaced while the tournament is running.")
    if state["current_day"] and day < state["current_day"]:
        raise HTTPException(status_code=400, detail="Past days cannot be changed.")
    doc = await db.puzzles.find_one({"tournament_id": TOURNAMENT_ID, "day": day, "kind": kind}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="No word has been drawn for that day.")
    played = await plays_count(doc["id"])
    if played and not body.emergency:
        raise HTTPException(status_code=409, detail="Players have already started this puzzle. Tick 'emergency replacement' to proceed.")
    entry = await replacement_entry(day, doc["answer"], doc["entry_id"])
    if not entry:
        raise HTTPException(status_code=400, detail="No unused words remain in the word bank. Import more words first.")
    now = datetime.now(timezone.utc)
    # Completed plays keep the word they actually played (answer + explanation shown on their result screen).
    await db.plays.update_many(
        {"puzzle_id": doc["id"], "status": {"$in": ["solved", "failed"]}, "snapshot": {"$exists": False}},
        {"$set": {"snapshot": {k: doc[k] for k in ("answer", "category", "difficulty", "hint", "definition", "example", "fact")}}},
    )
    try:
        await db.puzzles.update_one(
            {"id": doc["id"], "revision": doc.get("revision", 1)},
            {"$set": {"answer": entry["answer"], "entry_id": entry["id"], **{k: entry[k] for k in ("category", "difficulty", "hint", "definition", "example", "fact")},
                      "selected_at": now, "updated_at": now, "revision": doc.get("revision", 1) + 1}},
        )
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="That word was just assigned elsewhere. Try again.")
    # In-progress attempts were made against the old word: reset them. Completed scores are kept.
    reset = await db.plays.update_many({"puzzle_id": doc["id"], "status": "in_progress"},
                                       {"$set": {"guesses": [], "guess_count": 0, "hint_used": False, "updated_at": now}})
    await db.selection_history.insert_one({
        "id": str(uuid.uuid4()), "tournament_id": TOURNAMENT_ID, "day": day, "kind": kind, "answer": entry["answer"],
        "entry_id": entry["id"], "event": "emergency_replace" if played else "replace", "previous_answer": doc["answer"],
        "reason": body.reason, "admin_email": admin["email"], "created_at": now,
    })
    await audit(admin, "dailywords.emergency_replace" if played else "dailywords.replace", doc["id"],
                {"day": day, "kind": kind, "from": doc["answer"], "to": entry["answer"], "reason": body.reason,
                 "plays_before": played, "in_progress_reset": reset.modified_count})
    new = await db.puzzles.find_one({"id": doc["id"]}, {"_id": 0})
    return DailyWordOut(day=day, kind=kind, answer=new["answer"], category=new["category"], difficulty=new["difficulty"],
                        hint=mask_hint(new["hint"], new["answer"]), selection_date=new["selection_date"], selected_at=new["selected_at"],
                        revision=new["revision"], plays_count=played, phase="today" if day == state["current_day"] else "upcoming")


# ---------------- exports ----------------
@router.get("/export/data")
async def export_data(admin: dict = Depends(require_admin)):
    """Tournament + drawn daily words + selection history + word bank (no users, no secrets)."""
    def clean(docs):
        return [{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in d.items()} for d in docs]
    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "tournament": clean([await get_raw()])[0],
        "daily_words": clean(await db.puzzles.find({}, {"_id": 0}).sort([("day", 1), ("kind", -1)]).to_list(None)),
        "selection_history": clean(await db.selection_history.find({}, {"_id": 0}).sort("created_at", 1).to_list(None)),
        "word_bank": clean(await db.word_bank.find({}, {"_id": 0}).sort("created_at", 1).to_list(None)),
    }
    await audit(admin, "export.data", None, {"daily_words": len(payload["daily_words"])})
    return Response(content=json.dumps(payload, indent=2, default=str), media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="findle-tournament-export.json"'})


@router.get("/export/source")
async def export_source(admin: dict = Depends(require_admin)):
    """Complete project ZIP (frontend, backend, tests, scripts, docs). Secrets and .env files are excluded."""
    from lib.export import build_source_zip
    data, count = build_source_zip()
    await audit(admin, "export.source", None, {"files": count})
    return Response(content=data, media_type="application/zip",
                    headers={"Content-Disposition": 'attachment; filename="findle-source.zip"'})


# ---------------- participants ----------------
@router.get("/participants", response_model=ParticipantsPage)
async def participants(q: str = "", status: str | None = Query(None, pattern="^(active|suspended)$"), page: int = Query(1, ge=1)):
    filt: dict = {"role": "player"}
    if status:
        filt["status"] = status
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        filt["$or"] = [{"name": rx}, {"email": rx}, {"college": rx}]
    total = await db.users.count_documents(filt)
    size = 20
    pages = max(1, math.ceil(total / size))
    page = min(page, pages)
    users = await db.users.find(filt, {"_id": 0, "password_hash": 0}).sort("created_at", -1).skip((page - 1) * size).limit(size).to_list(size)
    totals = await user_totals()
    items = [
        ParticipantOut(**{k: u.get(k, "") for k in ("id", "email", "name", "college", "status", "created_at")},
                       points=totals.get(u["id"], {}).get("points", 0),
                       main_solved=totals.get(u["id"], {}).get("main_solved", 0),
                       bonus_solved=totals.get(u["id"], {}).get("bonus_solved", 0))
        for u in users
    ]
    return ParticipantsPage(total=total, page=page, pages=pages, items=items)


async def _set_status(uid: str, status: str, admin: dict) -> OkOut:
    user = await db.users.find_one({"id": uid, "role": "player"}, {"_id": 0, "email": 1})
    if not user:
        raise HTTPException(status_code=404, detail="Participant not found.")
    await db.users.update_one({"id": uid}, {"$set": {"status": status}})
    await audit(admin, f"participant.{'suspend' if status == 'suspended' else 'reactivate'}", uid, {"email": user["email"]})
    return OkOut(message=f"Participant {'suspended' if status == 'suspended' else 'reactivated'}")


@router.post("/participants/{uid}/suspend", response_model=OkOut)
async def suspend(uid: str, admin: dict = Depends(require_admin)):
    return await _set_status(uid, "suspended", admin)


@router.post("/participants/{uid}/reactivate", response_model=OkOut)
async def reactivate(uid: str, admin: dict = Depends(require_admin)):
    return await _set_status(uid, "active", admin)


@router.get("/participants/export")
async def export_participants(admin: dict = Depends(require_admin)):
    users = await db.users.find({"role": "player"}, {"_id": 0, "password_hash": 0}).sort("created_at", 1).to_list(None)
    totals = await user_totals()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["id", "name", "email", "college", "status", "registered_at", "points", "main_solved", "bonus_solved"])
    for u in users:
        t = totals.get(u["id"], {})
        name = u.get("name", "")
        if name[:1] in ("=", "+", "-", "@"):
            name = "'" + name  # neutralise spreadsheet formula injection
        w.writerow([u["id"], name, u["email"], u.get("college", ""), u["status"], u["created_at"].isoformat(),
                    t.get("points", 0), t.get("main_solved", 0), t.get("bonus_solved", 0)])
    await audit(admin, "participant.export", None, {"count": len(users)})
    return Response(content=buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="findle-participants.csv"'})


# ---------------- announcements ----------------
@router.post("/announcements", response_model=AnnouncementOut, status_code=201)
async def create_announcement(body: AnnouncementIn, admin: dict = Depends(require_admin)):
    doc = {"id": str(uuid.uuid4()), "title": body.title.strip(), "body": body.body.strip(),
           "created_by": admin["id"], "created_at": datetime.now(timezone.utc)}
    await db.announcements.insert_one(doc)
    await audit(admin, "announcement.create", doc["id"], {"title": doc["title"]})
    return AnnouncementOut(**doc)


@router.delete("/announcements/{aid}", response_model=OkOut)
async def delete_announcement(aid: str, admin: dict = Depends(require_admin)):
    res = await db.announcements.delete_one({"id": aid})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Announcement not found.")
    await audit(admin, "announcement.delete", aid)
    return OkOut(message="Announcement deleted")


# ---------------- audit ----------------
@router.get("/audit-logs", response_model=AuditPage)
async def audit_logs(page: int = Query(1, ge=1), action: str = ""):
    filt = {"action": {"$regex": "^" + re.escape(action)}} if action else {}
    total = await db.audit_logs.count_documents(filt)
    size = 25
    pages = max(1, math.ceil(total / size))
    page = min(page, pages)
    docs = await db.audit_logs.find(filt, {"_id": 0}).sort("created_at", -1).skip((page - 1) * size).limit(size).to_list(size)
    return AuditPage(total=total, page=page, pages=pages, items=[AuditLogOut(**d) for d in docs])
