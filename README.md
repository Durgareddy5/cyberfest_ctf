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
   npm run dev
   ```
5. Deploy to **Vercel** and add the exact same environment variables from `.env.example` in Vercel Project Settings.

## Interactive Preview (Before Adding `.env`)
Before plugging in Firebase credentials, you can visually inspect every page and interaction locally using `?demo=1`:
- Landing: `http://localhost:3000/`
- Arena (Grid ↔ Node Graph, Hints, First Blood): `http://localhost:3000/arena.html?demo=1`
- Live Scoreboard + Projector Mode: `http://localhost:3000/scoreboard.html?demo=1` (`&projector=1`)
- Admin War Room: `http://localhost:3000/admin.html?demo=1`
