# FINXplore presents FINDLE

A daily finance-themed word game (Wordle-style) for the FINXplore intercollege competition.
Students register, solve one **main** word and one **bonus** word per day for 45 days, and compete on
daily, weekly and overall leaderboards. Daily words are drawn **at random** from the organiser's approved
word bank when the tournament starts, identical for every player, and stored permanently in MongoDB.

| Layer | Tech |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui, TanStack Query (`frontend/`) |
| Backend | Python 3.11, FastAPI, Pydantic v2, Motor (async MongoDB) (`backend/`) |
| Database | MongoDB 6+ |
| Auth | Email + password (PBKDF2-SHA256), JWT in httpOnly cookie `finword_session` (30 days) |

All API routes live under **`/api/v1/`**. The frontend always calls relative `/api/...` paths, so the app must be
served with the frontend and `/api` on the **same origin** (Vite proxy in dev, nginx / any reverse proxy in production).

> **Setting FINDLE up on a new host? Follow [`DEPLOY.md`](DEPLOY.md)**: plain step-by-step instructions for a Docker
> server or a hosting service with MongoDB Atlas, plus a launch checklist and backups.

---

## 1. Project layout

```
backend/            FastAPI app
  server.py         app, admin bootstrap, CSRF origin guard, friendly validation errors, router wiring
  lib/              db (indexes), security (hash/JWT/cookie), tournament (IST days), words (random draw),
                    game_logic (feedback/scoring/dictionary), stats (leaderboards/streaks/achievements), audit, export
  routers/          auth, public, game, player (dashboard/profile/leaderboard), admin
  models/schemas.py Pydantic request/response models (mirrored by frontend/src/lib/types.ts)
  data/words.txt    guess dictionary (4–7 letter English words, open word list)
  tests/            pytest end-to-end suite
  requirements.prod.txt   portable dependency list (use this outside Emergent)
  Dockerfile
frontend/           React app (src/pages, src/components, src/lib), nginx.conf, Dockerfile
scripts/            init_db.py, create_admin.py, import_word_bank.py, export_source.py, backup_db.sh, restore_db.sh
data/               the approved word bank (FINDLE_word_bank.csv / .json)
docs/DATABASE.md    collections, fields, indexes, backup/restore/migration
.env.example        every environment variable
docker-compose.yml  mongo + backend + frontend (nginx)
```

## 2. Install

```bash
# backend
cd backend
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.prod.txt
cp ../.env.example .env        # then edit .env (see section 3)

# frontend
cd ../frontend
yarn install                   # Node 20+
```

> `frontend/package.json` lists two Emergent dev-only packages (`@emergentbase/overlay`, `@emergentbase/visual-edits`)
> downloaded from public URLs. They are optional: set `DISABLE_VISUAL_EDITS=true DISABLE_EMERGENT_OVERLAY=true`
> (or delete both lines from package.json) and the build works without them.

## 3. Environment variables (`backend/.env`)

| Variable | Purpose |
|---|---|
| `MONGO_URL` | MongoDB connection string (local, Atlas `mongodb+srv://…`, etc.) |
| `DB_NAME` | Database name |
| `JWT_SECRET` | Long random string used to sign sessions. If missing, one is generated and stored in the `app_config` collection. |
| `COOKIE_SECURE` | `true` on HTTPS → cookie is `Secure; SameSite=None; Partitioned` (also works inside iframes). `false` for plain-http localhost. |
| `CORS_ORIGINS` | Leave empty when frontend and `/api` share an origin. Otherwise exact origins, comma-separated. Wildcard never allows credentials. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | First administrator, created at startup only if that email does not exist. |
| `APP_TZ` | `Asia/Kolkata` (competition timezone; day math is fixed to IST in `lib/tournament.py`). |

## 4. Connect a new MongoDB & create the first administrator

1. Create a database (local `mongod`, MongoDB Atlas, …) and put its URI in `MONGO_URL`.
2. `cd backend && python ../scripts/setup_tournament.py` creates the indexes and the tournament (NOT_STARTED), checks
   `data/tournament_settings.json` against the app and imports the 90-entry word bank (only while it is empty).
3. `python ../scripts/create_admin.py admin@finxplore.in "FINXplore Admin"` creates the admin (prompts for the password).
   Alternatively set `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env` and the server seeds it at startup.
4. Additional admins / password reset: `python ../scripts/create_admin.py someone@college.edu "Name"` (prompts for the password).

## 5. Import the word list

Either **Admin → Word Bank → Import** (upload `data/FINDLE_word_bank.csv` or `.json`, click *Validate only*, then *Import words*), or:

```bash
cd backend && python ../scripts/import_word_bank.py ../data/FINDLE_word_bank.csv --dry-run
cd backend && python ../scripts/import_word_bank.py ../data/FINDLE_word_bank.csv
```

Columns: `answer, category, difficulty, hint, definition, example, fact` (`day`/`type` columns are ignored).
Rules: answers 4–7 letters A–Z (stored upper-case), text stored verbatim, exact duplicate rows skipped, a word may
appear at most twice (each with its own clue). Hints that contain their own answer are shown with the word blanked
(`______`) to players; the stored text is unchanged.

**Starting the tournament** (Admin → Tournament): set the start date (IST), click *Start*. All 45 × 2 words are drawn
once with a cryptographically secure RNG, stored in `puzzles`, and never change on restart. Main ≠ bonus on every day.
Day 1 opens at 00:00 IST on the start date; each new day opens at midnight IST.

## 6. Run

```bash
# backend (port 8001)
cd backend && uvicorn server:app --host 0.0.0.0 --port 8001 --reload
# frontend dev server (port 3000, proxies /api → :8001)
cd frontend && yarn dev
# production frontend build → frontend/dist
cd frontend && DISABLE_VISUAL_EDITS=true DISABLE_EMERGENT_OVERLAY=true yarn build
```

For plain-http local development set `COOKIE_SECURE="false"` in `backend/.env`.

## 7. Tests

```bash
cd backend && python -m pytest tests/test_findle.py -n 0 -q
```
Covers feedback (repeated letters), scoring, IST midnight rollover, hint masking, registration/login/logout,
CSRF guard, roles, suspension, word-bank validation, random draw (90 slots, no duplicate entries, main ≠ bonus,
persistence), gameplay (invalid/duplicate guesses, hints, attempts, bonus unlock, concurrent duplicate submissions),
leaderboards, emergency word replacement, exports and tournament end/lock.
**Run it only on a NOT_STARTED instance with the word bank imported**: it starts a tournament and resets it afterwards.
Frontend type check: `cd frontend && yarn typecheck`.

## 8. Deploy elsewhere

Step-by-step: **[`DEPLOY.md`](DEPLOY.md)**. Summary:


**Docker (simplest):** `cp .env.example backend/.env` (edit it), then `docker compose up -d --build` (the backend image is
built from the project root and `.dockerignore` keeps every `.env` out of it) → http://localhost:8080.
Put a TLS-terminating proxy (Caddy, Cloudflare, a load balancer) in front for HTTPS and keep `COOKIE_SECURE=true`.

**Without Docker:** run the backend with `uvicorn server:app --host 0.0.0.0 --port 8001 --proxy-headers`, build the frontend,
and serve `frontend/dist` with any web server that also proxies `/api/` to the backend on the same domain
(see `frontend/nginx.conf`). Platforms: Render/Railway/Fly.io (backend) + any static host with a rewrite of `/api/*` to the backend
URL **on the same domain**, plus MongoDB Atlas.

## 9. Back up, restore & migrate data

```bash
scripts/backup_db.sh                       # mongodump of everything → backups/findle-<timestamp>/
scripts/restore_db.sh backups/findle-<timestamp>/<db_name> [--drop]
```
Admin → Downloads also provides **findle-source.zip** (complete project, no secrets) and
**findle-tournament-export.json** (tournament settings, drawn daily words, selection history, word bank).
See `docs/DATABASE.md` for collection schemas, indexes and a step-by-step migration checklist.
User accounts migrate with their password hashes (via mongodump), so players keep their logins; keep the same `JWT_SECRET`
if you want existing sessions to stay valid, otherwise everyone simply signs in again.

## 10. Running on the Emergent preview link: limitations

- Preview pods **sleep after ~30 minutes without traffic**. The link then shows a wake-up screen and takes about 10–40 seconds to resume
  (a visitor clicks *Wake up servers*, or you click **Resume Preview** / **Code** in Emergent).
- The in-pod MongoDB is backed up when the pod pauses and restored when it wakes, so accounts, scores and the drawn words survive sleep.
- Preview links are meant for development and testing. They are not guaranteed to be permanent, they can't be kept awake automatically, and they run on shared resources.
- For a competition with many students playing at midnight IST, **deploy** (always-on, own database) or self-host using section 8.
