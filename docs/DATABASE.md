# FINDLE database (MongoDB)

All documents use a string `id` (UUID); Mongo's `_id` is never exposed. Datetimes are stored in UTC.
Indexes are created automatically at startup (`backend/lib/db.py → ensure_indexes`) or with `scripts/init_db.py`.

| Collection | Purpose | Key fields | Indexes |
|---|---|---|---|
| `users` | players + admins | id, email (lower-case), name, college, password_hash (PBKDF2-SHA256), role `player`/`admin`, status `active`/`suspended`, created_at | `id` unique, `email` unique, (role, status) |
| `tournament` | single competition doc (`id="main"`) | name, duration_days=45, timezone, status `NOT_STARTED`/`ACTIVE`/`COMPLETED`, start_date (IST date), started_at, ended_at, ended_early, ended_on_day, forced_start | `id` unique |
| `word_bank` | approved candidate words | id, answer, category, difficulty, hint, definition, example, fact, source_row, created_at | `id` unique, `answer` |
| `puzzles` | **drawn daily words** (one per day per type) | id, tournament_id, day 1–45, kind `main`/`bonus`, answer, entry_id → word_bank.id, clue metadata copied from the bank, selection_date (IST date of that day), selected_at, revision | `id` unique, **(tournament_id, day, kind) unique**, **(tournament_id, entry_id) unique** |
| `selection_history` | append-only log of draws/replacements | id, tournament_id, day, kind, answer, entry_id, event `draw`/`fill`/`replace`/`emergency_replace`, previous_answer, reason, admin_email, created_at | `id` unique, (tournament_id, created_at) |
| `plays` | one per player per puzzle | id, user_id, puzzle_id, day, kind, guesses [{word, feedback[]}], guess_count, hint_used, status `in_progress`/`solved`/`failed`, score, created_at, completed_at | `id` unique, **(user_id, puzzle_id) unique**, (user_id, day, kind), (status, day), puzzle_id |
| `announcements` | admin notices | id, title, body, created_by, created_at | `id` unique, created_at |
| `audit_logs` | every admin action | id, admin_id, admin_email, action, target, details, created_at | `id` unique, created_at |
| `app_config` | fallback JWT secret if `JWT_SECRET` env is missing | id, value | `id` unique |

Integrity guarantees:
- The unique `(tournament_id, day, kind)` index means only one main and one bonus word can ever exist per day, so concurrent
  requests cannot create diverging answers. Words are drawn once at tournament start and never re-drawn on restart.
- Guesses are applied with an optimistic-concurrency `find_one_and_update` (matching `guess_count` + `status`), so
  multiple tabs or double clicks can never score twice.

## Export / backup

```bash
scripts/backup_db.sh                    # full dump (users incl. password hashes, plays, everything)
mongoexport --uri="$MONGO_URL" --db="$DB_NAME" --collection=puzzles --out=daily_words.json   # single collection
```
Admin → Downloads → *Tournament export* returns tournament + daily words + selection history + word bank as JSON (no user data).

## Restore / migrate to a new host

1. Back up: `scripts/backup_db.sh` on the old host (in Emergent: open **Code**, terminal, run it; then download the `backups/` folder).
2. Create the new database (e.g. MongoDB Atlas) and set `MONGO_URL` / `DB_NAME` in the new `backend/.env`.
3. Restore: `scripts/restore_db.sh backups/findle-<timestamp>/<old_db_name>`.
4. Start the backend: indexes are re-applied automatically.
5. Verify: log in as admin → Overview shows the same players / word bank; Daily Words shows the same schedule.
