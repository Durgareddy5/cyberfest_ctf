# CyberFest 2027 · National-Level CTF Platform

Official offline national-level Capture The Flag platform for **CyberFest 2027**, hosted by the **Digital Defence Club (DDC), CBIT Hyderabad** (`29–30 January 2027`).

## Architecture
- **Frontend:** Pure HTML, CSS, and Vanilla ES Modules (`index.html`, `login.html`, `arena.html`, `scoreboard.html`, `admin.html`) styled in `cyberfest.in`'s obsidian + `#86BECE` ice-blue aesthetic, featuring a 3D-projected orbital attack-surface lattice, magnetic targeting reticle cursor, Web Audio procedural synth FX, dual Grid ↔ Neural Node Graph Arena, interactive `Ctrl+K` CLI terminal, live Canvas Top-10 progression graph, and Auditorium Projector Mode (`?projector=1`).
- **Backend:** Vercel Node.js Serverless Functions in `api/` (`api/team/*`, `api/admin/*`) using standard Web `Request` / `Response` handlers.
- **Database:** Shared **Cloud Firestore** with `cyberfest.in` (`registrations`, `teamMembers`, `teams`, `scoreboard` + isolated `ctf*` collections).
- **Auth:** Shared **Firebase Authentication** (**Google Sign-In only** — individual player accounts resolve automatically to their CTF team; Admins verified via `ADMIN_EMAILS`).
- **Scoring:** Fixed points per tier (**Easy** ≥30m: `300 + 50 FB`, **Medium** ≥1h: `500 + 100 FB`, **Hard** ≥1h30m: `800 + 150 FB`) with immediate hint-penalty deduction (`teams.hintSpend`) and atomic Firestore Transaction First Blood arbitration. Flag format: `DDC{...}`.

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Firebase Admin SDK, Firebase Web SDK, `ADMIN_EMAILS`, and `FLAG_PEPPER` values.
3. Merge the `ctf*` blocks from `firestore.rules` into your existing `cyberfest.in` Firestore rules, and deploy `firestore.indexes.json` so `ctfSecrets` is strictly server-only (`allow read, write: if false`).
4. Run locally (mirrors Vercel static + Web `Request`/`Response` `api/` handlers):
   ```bash
   node tools/serve.mjs
   ```
5. Deploy to **Vercel** and add the exact same environment variables from `.env.example` in Vercel Project Settings.

## Running Locally (Exact `cyberfest.in` Setup)
Run any of:
```bash
npm run dev
# or
npm start
# or
node tools/serve.mjs
```

- **Contributors WITHOUT `.env` credentials:** Automatically launches local **Firebase Emulators** (`project: demo-cyberfest-2027`, Firestore `127.0.0.1:8180`, Auth `127.0.0.1:9199`, Emulator UI `127.0.0.1:4407`), auto-seeds sample teams/registrations/challenges (`admin@cbit.ac.in`, `player1@cbit.ac.in`, `player2@iitb.ac.in`), and routes all reads & writes locally.
- **Maintainers WITH `.env` / `.env.local` credentials:** Automatically connects directly to your **live Cloud Firebase** project. *(Run `node tools/serve.mjs --emulators` if you have `.env` and still want local emulators.)*
- **Automated Tests & Deploy Check:**
  - `npm run emulator` — starts standalone emulators (`demo-cyberfest-2027`, ports `8180`/`9199`)
  - `npm run test:api` — runs end-to-end API tests against local emulators
  - `npm run test:refresh` — checks failed-load recovery, single-flight polling, hidden-tab suspension and request timeouts
  - `npm run check:deploy` — verifies all `api/` routes under Vercel's `--no-experimental-require-module` flag

## Scoreboard and arena refresh

The desktop arena uses `/api/team/state` to share one team resolution and progress read between its HUD and challenge list. Authenticated responses remain `no-store`. Unchanged progress is cached internally by verified team ID and a revision advanced in the solve/hint transaction; authorization and bans are checked on every request. Public challenge metadata has a one-second instance cache.

The scoreboard stores public per-team summaries and at most 128 chart points per team. Awards, hint charges and manual adjustments update the team and summary in the same transaction. Existing records are upgraded from their solve/hint ledger on first read; warm the scoreboard once in the target environment before the event. This first legacy upgrade can take longer than subsequent reads. External score-writing integrations must update this projection transactionally too, or rebuild it from the ledger before the event.

Public scoreboard/status/announcement responses use a one-second Vercel CDN TTL. Standings additionally coalesce refreshes in a one-second instance cache. Verify actual `x-vercel-cache` behavior in a deployed preview; localhost does not emulate the CDN. No shared cache is enabled for private team data or challenge artifacts.

Freezing persists a consistent snapshot of rankings, first bloods and graph history; live team scores continue to change privately. Unfreezing publishes current standings. An existing deployment already marked frozen without a saved snapshot must be unfrozen and frozen again after upgrade. Snapshot documents live under `ctfScoreboardSnapshots`; keep them server-only and include them in Firestore backups.

Arena polling runs every three seconds and public standings every two seconds while visible, with bounded request timeouts, single-flight refresh, retry backoff, focus/online recovery and visible retry controls. Mission pages retry initial reads a limited number of times and offer a page retry after transient failures; submissions are never automatically replayed. Admin polling preserves edited config fields until saved.
