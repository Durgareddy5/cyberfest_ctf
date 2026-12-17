# Production readiness research — 2026-12-11

Scope: planning only for the existing desktop website: vanilla JavaScript, Vercel Node functions, Firebase Auth/Admin and Firestore. No application implementation, deployment, security scan, or capacity test is part of this memo.

## Evidence and limits

Repository observations supplied by the coordinating review: `api/scoreboard.js` rebuilds standings from teams, solves and hints per request; scoreboard fetching uses `no-store` and ten-second polling. `js/pages/arena.js` loads three resources together and polls every fifteen seconds; its initial refresh failure prevents polling from being scheduled. Existing solve/hint paths already update per-team scoreboard documents. Challenge content handlers lack the active-challenge check used in the submit/hint paths. Challenge cores contain a known development fallback for `FLAG_PEPPER`.

Read-only inspection confirms the arena startup behavior and `lib/rate-limit.js`: warm-instance memory buckets supplement a non-atomic Firestore history query; database-query errors are swallowed. The cross-instance query checks the per-challenge budget, while the global team budget depends on memory.

The coordinating review's bounded local sample recorded 457 requests, zero errors, and scoreboard p95 increasing from 144.5 ms at one worker to 1908.5 ms at twenty. These are local observations, not production capacity or a supported-team-count measurement. Hosting plan, actual regions, deployed rules/indexes/IAM, secrets and backup configuration remain unverified.

## What comparable platforms establish

CTFd separates its application, database and caching service; its docs recommend Redis instead of the filesystem cache. Current rCTF uses Redis for leaderboard snapshots and rate limiting, with a dedicated leaderboard worker role available. These support removing repeated aggregation from the request path; they do not establish that this project needs Python, PostgreSQL, Redis or a framework migration. [CTFd installation](https://docs.ctfd.io/docs/deployment/installation/), [rCTF architecture](https://rctf.osec.io/installation/architecture/), [rCTF scaling](https://rctf.osec.io/installation/scaling/).

## Phase 1 — correctness and trust boundaries

Require an explicit production flag pepper; reject missing configuration instead of silently generating development-derived values. Keep it server-side with narrowly scoped access, redact secrets from logs and plan coordinated rotation: changing a deterministic flag key changes participant artifacts/expected flags. OWASP recommends managed secret lifecycles and least privilege. [OWASP secrets management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html).

Make authentication, team ownership, role, event timing and challenge availability checks consistent across every applicable endpoint, including content/download handlers. Verify Firebase ID tokens on the backend; ordinary verification does not automatically check revocation, so define a policy for revoked users and admin actions. Firestore Admin/server clients bypass Security Rules: API authorization and least-privilege IAM remain necessary even with restrictive client rules. [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [Firebase insecure rules guidance](https://firebase.google.com/docs/firestore/security/insecure-rules).

Replace history-based admission with an atomic shared team/per-challenge budget. A transactional Firestore budget is a valid first step; adopt an atomic Redis limiter if measured contention or cost warrants it. Define explicit dependency-failure behavior, return meaningful retry responses, and bound payloads/methods. Preserve exactly-once solve awards and hint charges using atomic, idempotent writes. Firestore may rerun transaction callbacks, which must avoid external side effects. [OWASP REST security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html), [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions).

## Phase 2 — remove repeated work

Before a production event, also fix the functional defects recorded in the existing QA report: preserve stage/node hint metadata during admin edits, implement a real frozen standings snapshot, preserve unsaved admin forms during polling, and make manual score adjustments atomic with concurrent solves. These are repo-specific correctness requirements, separate from the platform documentation. See the prior website QA report (kept outside this repository).

Extend the existing transactional per-team scoreboard projection with required first-blood/domain counters and deterministic tie-break fields; query bounded standings and keep history separate/bounded. Reconcile projections against the authoritative solve/hint ledger. Avoid one globally hot document. Firebase documents workload-dependent contention and recommends testing the actual workload. Place compute near the existing database after verifying both regions. [Firestore best practices](https://firebase.google.com/docs/firestore/best-practices).

Cache only an explicitly public, identical-for-everyone scoreboard response. Start with a short shared TTL and timestamp; retain private/no-store handling for team/admin responses and per-team artifacts. Vercel's CDN cache requires eligible GET/HEAD responses without request Authorization or response Set-Cookie, and without private/no-store directives. Verify actual cache headers and isolation rather than assuming caching works. [Vercel CDN criteria](https://vercel.com/docs/caching/cdn-cache), [cache headers](https://vercel.com/docs/caching/cache-control-headers).

Translate rCTF's worker concept into durable projections and short public caching; Vercel request functions must not depend on a persistent background `setInterval`. Make browser refresh single-flight, recover after initial failure, back off with jitter, pause hidden tabs, and refresh after successful mutations. Desktop work should prioritize expensive graph/effects rendering and keyboard accessibility within the current visual design.

## Phase 3 — rehearsal and operations

The following are proposed acceptance targets, not measured results:

| Gate | Proposed criterion |
| --- | --- |
| Integrity | Concurrent repeat submissions produce one award/charge; inactive content and unauthorized cross-team actions are rejected. |
| Speed | At the agreed realistic peak mix, public scoreboard p95 below 500 ms and authenticated reads below 800 ms; report cold/warm and cache hit/miss separately. |
| Freshness | Aim for score visibility within five seconds using an initial two-second cache and two-second polling budget; measure propagation and stale serving before accepting this target. |
| Reliability | Below 0.5% unexpected errors during a 30-minute staging rehearsal; refresh resumes after recoverable failure. |
| Recovery | A timed restore rehearsal meets an agreed RPO/RTO and reproduces scores from the ledger. |

Monitor endpoint latency/errors, transaction retries, cache hit rate, reads/writes and cost, and route alerts to an owner. Firestore usage dashboards are estimates; Cloud Monitoring supports operational alerts. [Firestore monitoring](https://firebase.google.com/docs/firestore/monitor-usage).

Scheduled backups restore to a new database, exclude TTL policies and require checking restored IAM. Rehearse application rebinding and independently preserve Auth/configuration/attachments; a Firestore backup is not a full platform backup. Keep intentionally vulnerable challenge environments isolated from participant data/platform credentials. Prepare rollback, pause/resume and incident communication procedures. [Firestore backup limits](https://firebase.google.com/docs/firestore/backups), [rCTF operations](https://rctf.osec.io/meta/running-a-successful-ctf/).
