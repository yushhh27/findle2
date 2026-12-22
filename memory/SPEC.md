# FINXplore presents FINDLE (tournament name: "FINDLE Daily Challenge")

Daily finance Wordle for an intercollege competition. FastAPI + MongoDB backend, React 19 + Vite + TS frontend.
All APIs under `/api/v1/` (api_router `/api` → v1 router). Public URL: https://findle-daily--39jyil1u.preview.emergentagent.com

## Auth & roles
- Email/password, PBKDF2-SHA256 (passlib, 310k rounds). JWT (HS256, `JWT_SECRET`) in httpOnly cookie `finword_session`, 30 days, SameSite=Lax, Secure per `COOKIE_SECURE`.
- Register always creates `player`; RegisterIn has `extra="forbid"` so a supplied `role` → 422.
- Every protected request reloads user from DB; `status != active` → 403 (login too). Admins cannot play (403 on /game).
- First admin bootstrapped at startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` in backend/.env (only if that email doesn't exist; never overwrites).
- Cookie: over HTTPS `Secure; SameSite=None; Partitioned` (works in the Emergent preview iframe); written manually (Starlette partitioned needs py3.14). COOKIE_SECURE=false → Lax.
- CSRF: server.py origin_guard rejects POST/PUT/PATCH/DELETE on /api whose Origin/Referer host ≠ request host (X-Forwarded-Host) or CORS_ORIGINS. CORS never allows credentials with "*".
- 422s are converted to one readable `detail` sentence (validation_handler). Login email is a plain string → bad emails get "Invalid email or password".
- JWT_SECRET missing → generated once and stored in `app_config`.
- `/auth/session` = anonymous-safe probe used by the frontend (200 `{user:null}` when signed out).

## Tournament (singleton `tournament` doc id="main")
- Stored status NOT_STARTED | ACTIVE | COMPLETED; effective adds SCHEDULED (started, start date in future). 45 days, Asia/Kolkata.
- Day = (today_IST − start_date) + 1, computed server-side (lib/tournament.py). Auto-COMPLETED after day 45.
- Start date editable only while NOT_STARTED, must be ≥ today IST. Start requires start date + all 90 slots published unless `force:true`. End early requires `confirm:"END"`. COMPLETED is locked; cannot restart.

## Word bank & random daily words (lib/words.py)
- `word_bank`: approved entries imported from CSV/JSON (Admin → Word Bank or scripts/import_word_bank.py). day/type columns ignored.
  Answer 4–7 A–Z (upper-cased), text verbatim, exact duplicate rows skipped, max 2 entries per word (organiser approved: the 5
  duplicate words CREDIT, LIQUID, RETAIL, YIELD, FUTURE may repeat once, each with its own clue). Official bank: 90 entries / 85 words.
- On tournament start, all 90 slots (45 days × main/bonus) are drawn once with secrets.SystemRandom from ONE mixed pool
  (organiser choice), main ≠ bonus each day, each bank entry used once. Stored in `puzzles` with tournament_id, day, kind,
  answer, entry_id, clue metadata, selection_date, selected_at, revision. Unique (tournament_id, day, kind) and
  (tournament_id, entry_id). Never re-drawn on restart; `selection_history` logs every draw/replace.
- Admin: /admin/daily-words (schedule incl. upcoming answers — admin only), /history, /fill (draw empty slots after adding words),
  /{day}/{kind}/replace (reason ≥10 chars; if plays exist requires emergency=true → in-progress plays reset, completed kept; audited).
- Hints containing their own answer are masked at display time (mask_hint): e.g. "verify" → "______".
- Readiness = pool_report (usable entries ≥ 90) instead of per-day publication; force-start allowed with a shortage.

## Gameplay (routers/game.py)
- Only current day's published puzzle. Guess validation (letters, length, dictionary = backend/data/words.txt (dwyl english-words 4–7 letters) ∪ puzzle answers, duplicates) → 400, no attempt consumed.
- Two-pass feedback for repeated letters. Six guesses. Bonus locked until main solved/failed; locked state exposes no length/category/difficulty.
- Hint once per puzzle (idempotent), −5 at scoring. Main 100/80/65/50/35/25, bonus 30/25/20/15/10/5, floor 0.
- Concurrency: guess update uses optimistic filter (status in_progress, guess_count, hint_used) via find_one_and_update; mismatch → 409. Plays unique on (user_id, puzzle_id).

## Stats
- Leaderboard sort: points desc, main solved desc, bonus solved desc, main guesses (solved) asc, bonus guesses (solved) asc; competition ranking for exact ties. Excludes admins + suspended. Overall includes all active players; daily/weekly only those who played. 10/page, `q` name search, podium = top 3, `me`.
- Streak = consecutive days with main solved; today not yet solved doesn't break it; missed day resets.
- Achievements (derived): first_solve, perfect_solve (1st guess, no hint), streak_7/14/21, perfect_week (all 14 puzzles in a 7-day block), bonus_hunter (10 bonus solves), champion (rank 1 after COMPLETED).

## Collections
users, tournament, word_bank, puzzles (drawn daily words), selection_history, plays, announcements, audit_logs, app_config. See docs/DATABASE.md.

## Frontend routes
/ , /login, /register, /dashboard, /play, /bonus, /leaderboard, /profile (players); /admin, /admin/:section (overview, analytics, tournament, daily, words, participants, announcements, audit, exports).

## Tests
backend/tests/test_findle.py — run `cd /app/backend && python -m pytest tests/test_findle.py -n 0`. Requires tournament NOT_STARTED, 0 drawn puzzles, word bank imported (≥90). Creates test players + starts a tournament, then deletes test data, drawn schedule, TEST-ONLY bank words and resets the tournament. Never touches the official word bank or real users.

## Portability
README.md, .env.example, docs/DATABASE.md, scripts/ (init_db, create_admin, import_word_bank, export_source, backup_db.sh, restore_db.sh), docker-compose.yml + Dockerfiles + frontend/nginx.conf, backend/requirements.prod.txt (PyPI-only). Admin → Downloads serves findle-source.zip (lib/export.py, no .env / credentials) and the tournament JSON export.

## Source handover (download links + new-host kit)
- `GET /api/v1/download/{token}` (public, no login): serves `exports/findle-source.zip` (built on the fly if absent).
  Tokens are issued by `scripts/create_download_link.py BASE_URL [DAYS]`; only a SHA-256 hash is stored in
  `download_links` {token_hash, created_at, expires_at, downloads}. Unknown/expired -> 404.
- New-host kit: `DEPLOY.md` (Docker server or Render + Atlas), `data/tournament_settings.json` (config only, no start date),
  `scripts/setup_tournament.py` (indexes + NOT_STARTED tournament + word bank import, idempotent).
- Docker: backend image built from project root (`docker-compose.yml` context `.`), `/.dockerignore` keeps every `.env`
  and test credentials out; image holds the full source at /app/source so Admin > Downloads returns the complete package.
