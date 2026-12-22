# FINDLE source code handover: a working download link plus a private GitHub copy

You get the complete FINDLE source code two ways: a one-tap download link posted directly in this chat, and a private copy in your GitHub account.
The package also has everything needed to run FINDLE on a new host: a step-by-step guide, your 90-word bank and your tournament settings.

## Who it's for
- **You, the FINXplore organiser:** you need your own copy of the game, and the download link from last time never reached you.
- **Anyone who helps you host it:** a developer, a college IT team, or you following the guide yourself.

## Core features and experience
- **Why no link reached you last time**
  - The ZIP was only saved inside the project and behind the admin Downloads page; no clickable link was ever posted in chat. This round fixes that.
- **Direct download link in chat**
  - A full web address posted in this chat. Tapping it downloads `findle-source.zip` straight away, with no sign-in.
  - The address contains a long random code, so only someone holding the link can download.
  - The link stops working after 7 days. A new one can be issued at any time.
  - The link is served by the FINDLE preview. If the preview has been asleep, the first tap may show a short "waking up" screen for 10–40 seconds. Tap the link again after it, and the download starts.
  - The link is tested from outside before it is sent to you: it must download the real ZIP, and the ZIP must open with every file inside.
- **Private GitHub copy (the permanent copy)**
  - A new private repository called `findle` in your GitHub account, with every file of the game.
  - Only you can see it unless you invite someone.
  - GitHub's "Code → Download ZIP" button gets the same files any time, with no expiry and no dependence on the preview.
  - The ZIP and the GitHub copy contain the same files.
- **What's inside the package**
  - The full game: the player website, the server, the admin panel, the official logos, the English guess dictionary and the automated tests.
  - **Your data:** the official word bank (90 entries, 85 unique words) as CSV and JSON. Also a tournament settings file with the name, 45 days, India time (IST), scoring and hint rules.
  - **Left out:** player accounts, passwords, private keys and preview settings. A blank settings template lists every value the new host needs.
- **New-host guide (`DEPLOY.md`)**, in plain numbered steps with copy-paste commands and "you should now see…" checks:
  1. What you need: a server or hosting account, and a MongoDB database.
  2. **Option A:** one Docker server (for example DigitalOcean or AWS), using the included one-command setup.
  3. **Option B:** a hosting service for the website and server, plus a free MongoDB Atlas database.
  4. Fill in the settings: database address, a new secret key, your website address.
  5. Create your admin login with a new password.
  6. Load the word bank and tournament settings with one command.
  7. Point your own domain at it and turn on HTTPS.
  8. Launch checklist: register a test student, play one puzzle, check the leaderboard, then press Start.
  9. Database backup and restore commands.
- **Fixes so the Docker option works as documented**
  - The server build no longer copies the private settings file, so sharing the build can't expose it.
  - On a self-hosted install, "Download source" in the admin panel now returns the complete package, not just the server part.

## User flow
1. You approve this plan.
2. The download link is created, tested from outside, and posted in this chat as a full address you can tap.
3. You sign in to GitHub once from a card in this chat.
4. You approve two GitHub actions, each shown on a card first:
   - create the private `findle` repository;
   - upload all the files.
5. The chat shows the repository address. The download link stays usable until it expires.
6. On the new host, you or your helper follows `DEPLOY.md` from top to bottom. The tournament stays "Not started" until you press Start there.

## UI/UX feel
- No visible changes to the game.
- The admin Downloads page gets a short note saying where the full source and the guide are.
- The chat message gives the link on its own line, plus a one-line tip about the wake-up screen.

## Implementation phases
- **Phase 1 (MVP, built now)**
  - Working 7-day direct download link, tested and posted in chat.
  - Private GitHub repository with the complete source.
  - Word bank and tournament settings files.
  - `DEPLOY.md` covering both hosting options.
  - The two Docker fixes.
  - A check that a fresh install from the package starts and lets a student register and play.
- **Phase 2:** keep the GitHub copy updated automatically after future changes. Also a guided move of live data (players, scores, daily words) if you switch hosts after the tournament has started.
- **Phase 3:** hands-on setup help on the host you pick: custom domain, HTTPS, automatic daily database backups, and uptime alerts for the midnight puzzle change.

## Assumptions
- The download link is served by the FINDLE preview, because Emergent file storage cannot create public links of its own. It works while the preview is awake or after the wake-up screen. GitHub is the permanent fallback.
- The link needs no login, is protected only by its long random code, and expires after **7 days**.
- The repository is **private**, named `findle`, on your personal GitHub account rather than an organisation.
- **Tournament settings means configuration only:** name, length, time zone, scoring and hint rules. There is no start date and no drawn daily words; the 45 days are drawn when you press Start on the new host.
- The new host starts with **no players**, and students register again there. The admin account is not copied: you create it with a new password, so the preview password never leaves Emergent.
- The preview app stays as it is and still works for testing. Its tournament stays "Not started".
- The other open review findings (logout on other devices, forgot password, and the rest) are **not part of this round**.
