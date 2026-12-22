"""FINDLE end-to-end API tests (random daily-word edition).

Requires: tournament NOT_STARTED, no drawn schedule, and the approved word bank imported (>= 90 entries).
Everything the test creates (test players, plays, the drawn schedule, selection history, audit entries)
is removed in teardown and the tournament is reset to NOT_STARTED. The word bank is never modified.
Run: cd backend && python -m pytest tests/test_findle.py -n 0 -q
"""

import json
import os
import random
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path

import httpx
import pytest
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).parent.parent / ".env")
BASE = os.environ.get("BACKEND_URL", "http://localhost:8001") + "/api/v1"
TEST_DOMAIN = "findletest.in"
COOKIE = "finword_session"

from lib.game_logic import evaluate, score_for  # noqa: E402
from lib.tournament import compute_day, today_ist  # noqa: E402
from lib.words import mask_hint  # noqa: E402

WORDS = [w.strip() for w in open(Path(__file__).parent.parent / "data" / "words.txt") if w.strip()]


# ---------------- pure logic ----------------
def test_feedback_repeated_letters():
    assert evaluate("SPEED", "ABIDE") == ["absent", "absent", "present", "absent", "present"]
    assert evaluate("EERIE", "THREE") == ["present", "absent", "correct", "absent", "correct"]
    assert evaluate("LLAMA", "HELLO") == ["present", "present", "absent", "absent", "absent"]
    assert evaluate("ALLOT", "HELLO") == ["absent", "present", "correct", "present", "absent"]
    assert evaluate("MONEY", "MONEY") == ["correct"] * 5


def test_scoring_tables():
    assert [score_for("main", True, n, False) for n in range(1, 7)] == [100, 80, 65, 50, 35, 25]
    assert [score_for("bonus", True, n, False) for n in range(1, 7)] == [30, 25, 20, 15, 10, 5]
    assert score_for("main", True, 1, True) == 95
    assert score_for("bonus", True, 6, True) == 0
    assert score_for("main", False, 6, True) == 0


def test_ist_day_calculation_and_midnight_rollover():
    assert today_ist(datetime(2027, 1, 1, 18, 29, 59, tzinfo=timezone.utc)) == date(2027, 1, 1)  # 23:59:59 IST
    assert today_ist(datetime(2027, 1, 1, 18, 30, tzinfo=timezone.utc)) == date(2027, 1, 2)  # 00:00 IST
    start = date(2027, 1, 1)
    assert compute_day(start, date(2027, 1, 1)) == 1
    assert compute_day(start, today_ist(datetime(2027, 1, 1, 18, 30, tzinfo=timezone.utc))) == 2
    assert compute_day(start, date(2027, 2, 14)) == 45
    assert compute_day(start, date(2026, 12, 31)) == 0


def test_hint_masking():
    assert mask_hint("A process used to verify a customer's identity.", "VERIFY") == "A process used to ______ a customer's identity."
    assert mask_hint("An asset pledged to support a loan.", "PLEDGE") == "An asset _______ to support a loan."
    assert mask_hint("No answer here.", "BOND") == "No answer here."


# ---------------- API helpers ----------------
def client(token: str | None = None) -> httpx.Client:
    return httpx.Client(base_url=BASE, cookies={COOKIE: token} if token else None, timeout=30)


def login(email: str, password: str) -> str:
    r = httpx.post(f"{BASE}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, r.text
    return r.cookies[COOKIE]


def register(name: str) -> tuple[str, str]:
    email = f"{name.lower()}-{uuid.uuid4().hex[:6]}@{TEST_DOMAIN}"
    r = httpx.post(f"{BASE}/auth/register", json={"name": name, "email": email, "college": "Test College", "password": "Password123"}, timeout=30)
    assert r.status_code == 201, r.text
    assert r.json()["role"] == "player"
    return r.cookies[COOKIE], email


def wrong_words(answer: str, n: int) -> list[str]:
    pool = [w for w in WORDS if len(w) == len(answer) and w != answer]
    random.shuffle(pool)
    return pool[:n]


@pytest.fixture(scope="module")
def env():
    mongo = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    assert mongo.tournament.find_one({"id": "main"})["status"] == "NOT_STARTED", "tests need a NOT_STARTED tournament"
    assert mongo.puzzles.count_documents({}) == 0, "tests must not run once daily words are drawn"
    assert mongo.word_bank.count_documents({}) >= 90, "import the approved word bank first"
    bank_before = mongo.word_bank.count_documents({})
    started = datetime.now(timezone.utc)
    admin = login(os.environ["ADMIN_EMAIL"], os.environ["ADMIN_PASSWORD"])
    yield {"admin": admin, "db": mongo}
    users = [u["id"] for u in mongo.users.find({"email": {"$regex": f"@{TEST_DOMAIN}$"}})]
    mongo.plays.delete_many({"user_id": {"$in": users}})
    mongo.users.delete_many({"id": {"$in": users}})
    mongo.puzzles.delete_many({"tournament_id": "main"})
    mongo.word_bank.delete_many({"category": "TEST-ONLY"})
    mongo.selection_history.delete_many({"tournament_id": "main"})
    mongo.announcements.delete_many({"title": {"$regex": "^TEST "}})
    mongo.audit_logs.delete_many({"created_at": {"$gte": started}})
    mongo.tournament.update_one({"id": "main"}, {"$set": {"status": "NOT_STARTED", "start_date": None, "started_at": None,
                                                         "ended_at": None, "ended_early": False, "ended_on_day": None, "forced_start": False}})
    assert mongo.word_bank.count_documents({}) == bank_before


def test_full_flow(env):
    adm = client(env["admin"])

    # --- auth ---
    r = httpx.post(f"{BASE}/auth/register", json={"name": "Evil", "email": f"evil@{TEST_DOMAIN}", "college": "XY", "password": "Password123", "role": "admin"})
    assert r.status_code == 422 and "role" in r.json()["detail"]
    r = httpx.post(f"{BASE}/auth/register", json={"name": "Bad", "email": "not-an-email", "college": "XY", "password": "Password123"})
    assert r.status_code == 422 and r.json()["detail"] == "Please enter a valid email address."
    r = httpx.post(f"{BASE}/auth/register", json={"name": "Bad", "email": f"short@{TEST_DOMAIN}", "college": "XY", "password": "short"})
    assert r.json()["detail"].startswith("Password must be")
    alice_t, alice_email = register("Alice")
    bob_t, _ = register("Bob")
    carol_t, carol_email = register("Carol")
    assert httpx.post(f"{BASE}/auth/register", json={"name": "Dup", "email": alice_email.upper(), "college": "XY", "password": "Password123"}).status_code == 409
    assert httpx.post(f"{BASE}/auth/login", json={"email": alice_email, "password": "wrong-pass"}).json()["detail"] == "Invalid email or password"
    assert httpx.post(f"{BASE}/auth/login", json={"email": "nobody@nowhere", "password": "x"}).status_code == 401
    assert httpx.post(f"{BASE}/auth/login", json={"email": f"  {alice_email.upper()} ", "password": "Password123"}).status_code == 200
    assert client(alice_t).get("/auth/session").json()["user"]["email"] == alice_email
    assert httpx.get(f"{BASE}/auth/session").json()["user"] is None
    assert httpx.get(f"{BASE}/auth/me").status_code == 401
    lo = client(alice_t).post("/auth/logout")
    assert lo.status_code == 200 and "Max-Age=0" in lo.headers.get("set-cookie", "")
    # CSRF guard: cross-site origin rejected on writes
    assert httpx.post(f"{BASE}/auth/login", json={"email": alice_email, "password": "Password123"}, headers={"Origin": "https://evil.example"}).status_code == 403

    alice, bob, carol = client(alice_t), client(bob_t), client(carol_t)
    assert alice.get("/admin/overview").status_code == 403
    assert alice.get("/admin/daily-words").status_code == 403  # no future-answer leakage to players
    assert httpx.get(f"{BASE}/admin/daily-words").status_code == 401
    assert adm.get("/game/main").status_code == 403

    # --- word bank ---
    pool = adm.get("/admin/word-bank/validate").json()
    assert pool["ready"] and pool["usable_entries"] >= 90
    bank = adm.get("/admin/word-bank").json()
    one = bank[0]
    dup_row = {k: one[k] for k in ("answer", "category", "difficulty", "hint", "definition", "example", "fact")}
    r = adm.post("/admin/word-bank/import", json={"format": "json", "content": json.dumps([dup_row]), "dry_run": True}).json()
    assert r["ok"] and r["skipped"] == 1
    r = adm.post("/admin/word-bank/import", json={"format": "json", "content": json.dumps([dict(dup_row, answer="AB")]), "dry_run": True}).json()
    assert not r["ok"] and "4-7 letters" in r["errors"][0]["errors"][0]
    assert alice.get("/game/main").json()["available"] is False

    # --- start: random draw of all 45 days ---
    today = adm.get("/tournament").json()["today"]
    assert adm.post("/admin/tournament/start", json={}).status_code == 400
    assert adm.put("/admin/tournament/start-date", json={"start_date": "2020-01-01"}).status_code == 400
    assert adm.put("/admin/tournament/start-date", json={"start_date": today}).status_code == 200
    r = adm.post("/admin/tournament/start", json={"force": False}).json()
    assert r["tournament"]["status"] == "ACTIVE" and r["tournament"]["current_day"] == 1 and r["scheduled"] == 90
    assert adm.post("/admin/tournament/start", json={"force": True}).status_code == 400
    sched = adm.get("/admin/daily-words").json()
    items = sched["items"]
    assert len(items) == 90 and len({(i["day"], i["kind"]) for i in items}) == 90
    assert all(4 <= len(i["answer"]) <= 7 and i["answer"].isalpha() for i in items)
    per_day = {}
    for i in items:
        per_day.setdefault(i["day"], []).append(i["answer"])
    assert all(len(v) == 2 and v[0] != v[1] for v in per_day.values())  # main != bonus each day
    assert max(Counter(i["answer"] for i in items).values()) <= 2  # approved repeat-once rule
    db_entries = [p["entry_id"] for p in env["db"].puzzles.find({"tournament_id": "main"})]
    assert len(db_entries) == len(set(db_entries))  # no bank entry used twice
    assert {i["selection_date"] for i in items if i["day"] == 1} == {today}
    # persistence: a re-draw never changes selected words
    assert adm.post("/admin/daily-words/fill").json()["drawn"] == 0
    assert [i["answer"] for i in adm.get("/admin/daily-words").json()["items"]] == [i["answer"] for i in items]
    assert len(adm.get("/admin/daily-words/history").json()) == 90
    M = next(i["answer"] for i in items if i["day"] == 1 and i["kind"] == "main")
    B = next(i["answer"] for i in items if i["day"] == 1 and i["kind"] == "bonus")

    # --- same words for every player; nothing revealed before completion ---
    ga, gb = alice.get("/game/main").json(), bob.get("/game/main").json()
    assert ga["length"] == gb["length"] == len(M) and ga["category"] == gb["category"]
    assert ga["reveal"] is None and ga["hint"] is None and M not in json.dumps(ga)
    b = alice.get("/game/bonus").json()
    assert b["locked"] and b["length"] == 0 and b["category"] is None
    assert alice.post("/game/bonus/guess", json={"word": B}).status_code == 403

    # --- invalid guesses don't consume attempts ---
    assert alice.post("/game/main/guess", json={"word": "ABC"}).status_code == 400
    assert alice.post("/game/main/guess", json={"word": "Q" * len(M)}).status_code == 400
    assert alice.post("/game/main/guess", json={"word": ("A1" + "A" * 10)[: len(M)]}).status_code == 400
    w1 = wrong_words(M, 1)[0]
    r = alice.post("/game/main/guess", json={"word": w1.lower()}).json()
    assert r["attempts_left"] == 5 and r["guesses"][0]["feedback"] == evaluate(w1, M)
    assert alice.post("/game/main/guess", json={"word": w1}).status_code == 400  # duplicate
    r = alice.post("/game/main/hint").json()
    assert r["hint_used"] and r["hint"] and M.lower() not in r["hint"].lower()
    alice.post("/game/main/hint")  # idempotent, no double penalty
    r = alice.post("/game/main/guess", json={"word": M}).json()
    assert r["status"] == "solved" and r["score"] == 75 and r["reveal"]["answer"] == M
    assert alice.post("/game/main/guess", json={"word": M}).status_code == 409
    r = alice.post("/game/bonus/guess", json={"word": B}).json()
    assert r["status"] == "solved" and r["score"] == 30

    # same guess -> same server feedback for another player
    assert bob.post("/game/main/guess", json={"word": w1}).json()["guesses"][0]["feedback"] == evaluate(w1, M)
    for w in wrong_words(M, 8):
        if w == w1:
            continue
        r = bob.post("/game/main/guess", json={"word": w})
        assert r.status_code == 200, f"{w}: {r.text}"
        if r.json()["status"] == "failed":
            break
    r = r.json()
    assert r["status"] == "failed" and r["score"] == 0 and len(r["guesses"]) == 6
    assert bob.get("/game/bonus").json()["locked"] is False
    bob.post("/game/bonus/guess", json={"word": wrong_words(B, 1)[0]})
    assert bob.post("/game/bonus/guess", json={"word": B}).json()["score"] == 25

    # concurrent duplicate submissions: exactly one is scored
    with ThreadPoolExecutor(max_workers=5) as ex:
        codes = list(ex.map(lambda _: client(carol_t).post("/game/main/guess", json={"word": M}).status_code, range(5)))
    assert codes.count(200) == 1, codes
    assert carol.get("/game/main").json()["score"] == 100

    # --- leaderboard ---
    lb = alice.get("/leaderboard?scope=overall").json()
    names = [e["name"] for e in lb["entries"] if e["name"] in ("Alice", "Bob", "Carol")]
    assert names == ["Alice", "Carol", "Bob"]
    assert lb["me"]["points"] == 105 and "email" not in json.dumps(lb)
    assert alice.get("/leaderboard?scope=daily&day=1").json()["entries"][0]["name"] == "Alice"
    assert alice.get("/leaderboard?scope=weekly&week=1").json()["total"] == 3
    assert alice.get("/leaderboard?q=car").json()["entries"][0]["name"] == "Carol"
    d = alice.get("/me/dashboard").json()
    assert d["total_points"] == 105 and d["rank"] == 1 and d["current_streak"] == 1
    ach = {a["id"]: a["unlocked"] for a in carol.get("/me/profile").json()["achievements"]}
    assert ach["first_solve"] and ach["perfect_solve"]

    # --- suspension ---
    carol_id = carol.get("/auth/me").json()["id"]
    assert adm.post(f"/admin/participants/{carol_id}/suspend").status_code == 200
    assert carol.get("/auth/me").status_code == 403 and carol.get("/auth/session").status_code == 403
    assert carol.get("/game/main").status_code == 403
    assert httpx.post(f"{BASE}/auth/login", json={"email": carol_email, "password": "Password123"}).status_code == 403
    assert "Carol" not in [e["name"] for e in alice.get("/leaderboard").json()["entries"]]
    assert adm.post(f"/admin/participants/{carol_id}/reactivate").status_code == 200

    # --- daily word replacement rules ---
    day2 = next(i for i in items if i["day"] == 2 and i["kind"] == "main")
    if pool["usable_entries"] == 90:  # every approved word is scheduled: nothing spare to swap in
        r = adm.post("/admin/daily-words/2/main/replace", json={"reason": "Too similar to day 1", "emergency": False})
        assert r.status_code == 400 and "No unused words" in r.json()["detail"]
    bank_answers = {w["answer"] for w in bank}
    for spare in [w for w in WORDS if len(w) == 6 and w not in bank_answers][:2]:
        assert adm.post("/admin/word-bank", json={"answer": spare, "category": "TEST-ONLY", "difficulty": "Easy", "hint": "Test hint",
                                                  "definition": "Test", "example": "Test", "fact": "Test"}).status_code == 201
    r = adm.post("/admin/daily-words/2/main/replace", json={"reason": "Too similar to day 1", "emergency": False})
    assert r.status_code == 200 and r.json()["answer"] != day2["answer"]
    assert adm.post("/admin/daily-words/1/main/replace", json={"reason": "Typo found in clue text", "emergency": False}).status_code == 409
    r = adm.post("/admin/daily-words/1/main/replace", json={"reason": "Typo found in clue text", "emergency": True})
    assert r.status_code == 200 and r.json()["revision"] == 2
    g = alice.get("/game/main").json()
    assert g["score"] == 75 and g["reveal"]["answer"] == M  # completed players keep the word they played
    hist = adm.get("/admin/daily-words/history").json()
    assert any(h["event"] == "emergency_replace" and h["previous_answer"] == M for h in hist)

    # --- admin misc ---
    exp = adm.get("/admin/participants/export")
    assert exp.status_code == 200 and "password" not in exp.text
    data = adm.get("/admin/export/data").json()
    assert len(data["daily_words"]) == 90 and "users" not in data
    a = adm.post("/admin/announcements", json={"title": "TEST Notice", "body": "Hello players"}).json()
    assert adm.delete(f"/admin/announcements/{a['id']}").status_code == 200
    actions = {l["action"] for l in adm.get("/admin/audit-logs").json()["items"]}
    assert {"tournament.start", "participant.suspend", "dailywords.emergency_replace", "announcement.create"} <= actions

    # --- end early & lock ---
    assert adm.post("/admin/tournament/end", json={"confirm": "nope"}).status_code == 400
    r = adm.post("/admin/tournament/end", json={"confirm": "END"}).json()
    assert r["tournament"]["status"] == "COMPLETED" and r["tournament"]["locked"]
    assert adm.post("/admin/tournament/start", json={"force": True}).status_code == 400
    assert alice.get("/game/main").json()["available"] is False
    assert {a["id"]: a["unlocked"] for a in alice.get("/me/profile").json()["achievements"]}["champion"]
