# Setting up FINDLE on a new host

This guide takes FINDLE from this package to a live website at your own address. Follow it top to bottom.
Every step has commands you can copy and paste, followed by **✅ You should now see…** so you know it worked.

> The new site starts **empty**: no players, no admin and the tournament *Not started*. You create the admin
> in step 5, load the word bank in step 6 and press **Start** yourself when you are ready (step 8).

---

## 1. What you need

| You need | Free option | Notes |
|---|---|---|
| A place to run FINDLE | — | **Option A:** one Linux server (DigitalOcean, AWS Lightsail, Hetzner, a college server). **Option B:** a hosting service (this guide uses Render). |
| A MongoDB database | MongoDB Atlas *M0* (free) | Option A can also run MongoDB on the same server; it is built into the Docker setup. |
| Your own web address (optional) | — | For example `findle.finxplore.in`. |
| This package | — | Unzip `findle-source.zip` or use **Code → Download ZIP** on your private GitHub repository `findle`. |

What is in the package:

```
backend/     server (FastAPI, Python)        frontend/   player website + admin panel (React)
data/        FINDLE_word_bank.csv / .json, tournament_settings.json
scripts/     setup_tournament.py, create_admin.py, backup_db.sh, restore_db.sh, …
docs/        DATABASE.md (collections and indexes)
.env.example blank settings template         docker-compose.yml  one-command setup (Option A)
```

**Pick one option:**
- **A: Docker server.** You control everything, it never sleeps, and the database runs on the same machine.
- **B: hosting service + Atlas.** There is no server to look after.

Choose a plan that is always on. Free tiers that go to sleep make the first student wait at midnight.

---

## 2. Option A: one server with Docker

1. Create a Linux server (Ubuntu 22.04/24.04, 1 GB RAM or more) and open ports **80** and **443**.
2. Log in to it and install Docker:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. Copy the package to the server and unzip it (or `git clone` your private repository):
   ```bash
   sudo apt-get install -y unzip && unzip findle-source.zip && cd findle
   ```
4. Create the settings file. Fill it in as described in **step 4** below, then come back:
   ```bash
   cp .env.example backend/.env
   nano backend/.env
   ```
   With Docker, leave `MONGO_URL` as it is. docker-compose points it at the built-in database automatically.
5. Start everything:
   ```bash
   docker compose up -d --build
   ```
   ✅ **You should now see** three containers running in `docker compose ps` (`mongo`, `backend`, `frontend`).
   Opening `http://YOUR-SERVER-IP:8080` shows the FINDLE landing page.
6. In steps 5 and 6, run the commands **inside the backend container** by putting this in front of them:
   ```bash
   docker compose exec backend  <command>
   ```
   For example: `docker compose exec backend python ../scripts/setup_tournament.py`.

HTTPS for Option A is in step 7.

---

## 3. Option B: hosting service (Render) + MongoDB Atlas

**3a. Database (MongoDB Atlas)**
1. Sign up at <https://www.mongodb.com/atlas> and create a free **M0** cluster (region: Mumbai `ap-south-1`).
2. **Database Access** → add a database user with a password (save it).
3. **Network Access** → *Allow access from anywhere* (`0.0.0.0/0`). Render has no fixed address on most plans.
4. **Connect** → *Drivers* → copy the address. It looks like
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`.

✅ **You should now see** the cluster status as *Active* in Atlas.

**3b. Put the code on GitHub.** Your private `findle` repository is already there. Render reads it directly.

**3c. Server (Render "Web Service")**
1. At <https://render.com>: **New → Web Service** → connect GitHub → pick `findle`.
2. Settings:
   - Root Directory: *(leave empty)*
   - Runtime: **Python 3**
   - Build Command: `pip install -r backend/requirements.prod.txt`
   - Start Command: `cd backend && uvicorn server:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips "*"`
3. **Environment**: add every value from step 4, plus `PYTHON_VERSION` = `3.11.9`.
4. Create it. Note its address, for example `https://findle-api.onrender.com`.

✅ **You should now see** `{"message":"FINDLE API","version":"v1"}` when you open `https://findle-api.onrender.com/api/`.

**3d. Website (Render "Static Site")**
1. **New → Static Site** → pick `findle` again.
2. Settings:
   - Root Directory: `frontend`
   - Build Command: `yarn install --frozen-lockfile && yarn build`
   - Publish Directory: `dist`
   - Environment: `DISABLE_VISUAL_EDITS` = `true` and `DISABLE_EMERGENT_OVERLAY` = `true`
3. **Redirects/Rewrites**, in this order:

   | Source | Destination | Action |
   |---|---|---|
   | `/api/*` | `https://findle-api.onrender.com/api/*` | Rewrite |
   | `/*` | `/index.html` | Rewrite |

4. Go back to the **Web Service → Environment** and set `CORS_ORIGINS` to the static site's address, for example
   `https://findle.onrender.com`, or your own domain after step 7. FINDLE then accepts sign-ins arriving
   through that address.

✅ **You should now see** the FINDLE landing page at the static site's address.

---

## 4. Fill in the settings

Every value the new host needs is listed in `.env.example`. With Option A, they go in `backend/.env`. With
Option B, they go in the Render Web Service's **Environment** tab.

| Setting | What to put |
|---|---|
| `MONGO_URL` | Option A: leave as is. Option B: the Atlas address from 3a. |
| `DB_NAME` | `findle` |
| `JWT_SECRET` | A **new** long random value. Make one with `python3 -c "import secrets;print(secrets.token_urlsafe(48))"`. Never reuse an old one. |
| `COOKIE_SECURE` | `true` once the site uses `https://`. Use `false` only while testing on plain `http://YOUR-SERVER-IP:8080`. |
| `CORS_ORIGINS` | Option A: leave empty. Option B: your website address (see 3d step 4). |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Leave **empty**. You create the admin safely in step 5. |
| `APP_TZ` | `Asia/Kolkata` |

> If you change `backend/.env` later, restart: `docker compose up -d` (Option A). Render restarts by itself.

---

## 5. Create your admin login

Run this. It asks for a **new** password, which is typed hidden and never stored in any file:

```bash
cd backend && python ../scripts/create_admin.py admin@finxplore.in "FINXplore Admin"
```

On Option A, run it from the `findle` folder with
`docker compose exec backend python ../scripts/create_admin.py admin@finxplore.in "FINXplore Admin"`.
On Option B, use the Web Service's **Shell** tab and type the `cd backend && …` command.

✅ **You should now see** `Created administrator admin@finxplore.in.`
You can sign in at `/login` and you'll see the **Admin** menu.

---

## 6. Load the word bank and tournament settings (one command)

```bash
cd backend && python ../scripts/setup_tournament.py
```

The Docker and Render variants are the same as in step 5. This command:
- checks `data/tournament_settings.json` against the app: 45 days, India time, the 6-guess scoring and the hint penalty;
- creates the database indexes and the tournament, which stays *Not started*;
- imports `data/FINDLE_word_bank.csv`: 90 entries, 85 unique words, with CREDIT, LIQUID, RETAIL, YIELD and FUTURE each appearing twice.

✅ **You should now see**:
```
Tournament: FINDLE Daily Challenge - NOT_STARTED (45 days, Asia/Kolkata)
Imported 90 words (0 exact duplicates skipped). Word bank now has 90 entries.
Word bank ready: True (90 usable entries, 85 unique words, 90 needed). …
```
Running it again is harmless: the words are not imported twice.
You can also check it in **Admin → Word Bank**, which should read *Ready*.

---

## 7. Your own domain and HTTPS

**Option A (Docker server), using Caddy for free automatic HTTPS:**
1. At your domain provider, add an **A record**: `findle` → your server's IP address.
2. On the server:
   ```bash
   sudo apt-get install -y caddy
   echo 'findle.finxplore.in {
       reverse_proxy localhost:8080
   }' | sudo tee /etc/caddy/Caddyfile
   sudo systemctl restart caddy
   ```
3. In `backend/.env`, set `COOKIE_SECURE="true"`, then run `docker compose up -d`.

**Option B (Render):** Static Site → **Settings → Custom Domains** → add `findle.finxplore.in` and create the
**CNAME** record Render shows at your domain provider. HTTPS is switched on automatically. Then update
`CORS_ORIGINS` on the Web Service to `https://findle.finxplore.in`.

✅ **You should now see** a padlock and the landing page at `https://findle.finxplore.in`.

---

## 8. Launch checklist

1. Open the site in a private/incognito window, **register a test student** and sign in.
   ✅ The dashboard says the tournament has not started.
2. Sign in as admin → **Admin → Word Bank** shows *Ready* (90 / 85).
3. **Admin → Tournament**: set the start date, then press **Start**. All 45 days of words are drawn now and never change.
   *Do this only when you are ready.* To rehearse first, use a separate test copy, not your real site.
4. As the test student, **play today's main puzzle**. Check that the coloured feedback and the score appear, and that the bonus unlocks.
5. **Leaderboard**: the test student appears with the right points.
6. **Suspend** the test student in **Admin → Participants**. Suspended players are left out of every leaderboard.
7. Share the link with students. A new puzzle opens every night at **00:00 IST**.

---

## 9. Backups and restore

Take a backup before the launch and every day during the tournament. Atlas paid tiers can also back up automatically.

**Option B (Atlas), from your own computer.** Install the free
[MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools). In the unzipped `findle` folder, create
`backend/.env` containing only `MONGO_URL="…your Atlas address…"` and `DB_NAME="findle"`, then:

```bash
./scripts/backup_db.sh
#   ✅ "Backup written to backups/findle-YYYYMMDD-HHMMSS/findle"

./scripts/restore_db.sh backups/findle-YYYYMMDD-HHMMSS/findle           # adds into the database in backend/.env
./scripts/restore_db.sh backups/findle-YYYYMMDD-HHMMSS/findle --drop    # replaces it (asks you to type RESTORE)
```

**Option A (built-in database).** Run these on the server, in the `findle` folder:
```bash
docker compose exec -T mongo mongodump --db findle --archive --gzip > findle-$(date +%F).archive.gz
docker compose exec -T mongo mongorestore --archive --gzip --drop < findle-YYYY-MM-DD.archive.gz   # restore (replaces data)
```
Copy the `.archive.gz` files off the server, for example to Google Drive, so a lost server does not lose them.

More detail on the database collections and indexes is in `docs/DATABASE.md`.

---

## If something goes wrong

| Problem | Fix |
|---|---|
| "Request blocked: cross-site origin" when signing in | Option B: `CORS_ORIGINS` must exactly equal the address in the browser bar (with `https://`). |
| Signed in, but sent straight back to the login page | You're on `http://` with `COOKIE_SECURE="true"`. Use `https://`, or set it to `false` while testing over plain http. |
| Word bank shows *Not ready* | Run step 6 again and read the message it prints. |
| Admin password forgotten | Run step 5 again with the same email. It resets the password. |
| See what the server is doing | Option A: `docker compose logs -f backend`. Option B: the Web Service's **Logs** tab. |
