# CyberFest 2027 · National-Level CTF Platform

Official offline national-level Capture The Flag platform for **CyberFest 2027**, hosted by the **Digital Defence Club (DDC), CBIT Hyderabad** (`29–30 January 2027`).

## Architecture
- **Frontend:** Pure HTML, CSS, and Vanilla ES Modules (`index.html`, `login.html`, `arena.html`, `scoreboard.html`, `admin.html`) styled in `cyberfest.in`'s obsidian + `#86BECE` ice-blue aesthetic, featuring a 3D-projected orbital attack-surface lattice, magnetic targeting reticle cursor, Web Audio procedural synth FX, dual Grid ↔ Neural Node Graph Arena, interactive `Ctrl+K` CLI terminal, live Canvas Top-10 progression graph, and Auditorium Projector Mode (`?projector=1`).
- **Backend:** Vercel Node.js Serverless Functions in `api/` (`api/team/*`, `api/admin/*`) using standard Web `Request` / `Response` handlers.
- **Database:** Shared **Cloud Firestore** with `cyberfest.in` (`registrations`, `teamMembers`, `teams`, `scoreboard` + isolated `ctf*` collections).
- **Auth:** Shared **Firebase Authentication** (**Google Sign-In only** — individual player accounts resolve automatically to their CTF team; Admins verified via `ADMIN_EMAILS`).
- **Scoring:** Fixed points per tier (**Hard** ≥30m: `300 + 50 FB`, **Very Hard** ≥1h: `500 + 100 FB`, **Intense** ≥1h30m: `800 + 150 FB`) with immediate hint-penalty deduction (`teams.hintSpend`) and atomic Firestore Transaction First Blood arbitration. Flag format: `DDC{...}`.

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
  - `npm run check:deploy` — verifies all `api/` routes under Vercel's `--no-experimental-require-module` flag
