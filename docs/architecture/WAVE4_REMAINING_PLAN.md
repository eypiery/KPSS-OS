# Wave 4 — Remaining Execution Plan

Status date: 2026-11-11. Owner of this plan: the KPSS-OS finish mode (Claude only, work in the main checkout,
QA-pass → commit → push to the private `origin/main`).

Normative sources: `MIGRATION_ROADMAP.md` §M14 (Wave 4) and §M8.1 (DEV_READY), `PLATFORM_ARCHITECTURE.md`
§R6 (causal RYW), §R8–§R10 (projection pipeline, gaps, rebuild), §J15 (rebuild orchestration), §J16 (outbox relay),
§J17 (bounded handlers). This file only sequences the remaining work; it adds no new rule.

> **Wave 4 status: `DEV_READY` — PASS, CLOSED (2026-11-11).** Local closure only — NOT `EXTERNAL_CERTIFIED(4)`.
> Basis, gate counts and the deferred external items: "Wave 4 DEV_READY closure" below and
> `DEFERRED_EXTERNAL_GATES.md` §4A.
>
> **Prerequisite note (added 2026-11-11):** this closure was recorded before any `DEV_READY(3)` record, against the
> §M8.1 progression rule. The owner accepted that out-of-order state on 2026-11-11 (`W3-OWN-3`, delegated owner
> authority), for local, non-authoritative work only. Wave 3 is now recorded `DEV_READY — PASS, CLOSED (2026-11-11)`
> with the topic↔concept mapping carved out (`WAVE3_CLOSURE.md`, `W3-OWN-1` / `W3-OWN-5`), so the prerequisite is met
> locally from that date; nothing external is certified by it.

## Where Wave 4 stands

| M14 step | State | Evidence |
|---|---|---|
| 1 Projection shadow build | **Done locally — all five dashboard sources end to end, composed into the LearnerHome read model behind a read route (served to the dashboard since W4-S)** | W4-A source contract, W4-B L4 store + ordered apply engine, W4-C…H owner clients (Preparation baseline, Progress snapshot, Account eligibility), W4-I study-session projector + replace-at-watermark attach, W4-J historical bootstrap (T01–T04), W4-K runtime (composition root, worker entry, consume loop + WARMING bootstrap sweep), W4-L Planner source, W4-M Assessment source, W4-N Progress review-item + Analytics insight sources, W4-O LearnerHome read model + `GET /v1/internal/learner-home` + BFF client + equivalence proof |
| 2 Comparison | **Done locally (`53f065f`)** | W4-P `LEARNER_HOME_COMPARE` (`src/lib/learner-home/compare*.ts`), background per-tile comparison with the bounded W4-O allowlist and value-free logs |
| 3 Per-tile rollout | **Done locally (`53f065f`)** | W4-Q `LEARNER_HOME_TILES` (`src/lib/learner-home/routing.ts`), per-tile read-model routing with selective fan-out fallback |
| 4 Causal RYW | **Done locally (`53f065f`)** | W4-R causal tokens on 13 owner commands (incl. task append and wrong-answer delete), `causalCoverage` on the read route, signed highwater cookie (`src/lib/causal-highwater.ts`) |
| 5 Cutover | **Done locally (`53f065f`)** | W4-S: `LEARNER_HOME_TILES` unset = all nine tiles from the read model; `LEARNER_HOME_TILES=` (empty) or a list = rollback; real-environment cutover stays behind `EXTERNAL_CERTIFIED(4)` |
| §J15 rebuild workflow | **Done locally (working tree, not yet committed at closure)** | W4-T `RebuildProjection` (`services/read-api/src/rebuild/projection-rebuild.ts`, read pointer `projection_pointer`, operator CLI `npm run rebuild -w @kpss/read-api`), decisions T1–T12 in `W4O_TO_W4T_READ_PATH.md` "W4-T decisions" |

`progress-api` (study sessions, and review items since W4-N), `planner-api` (W4-L), `exams-api` (W4-M) and
`analytics-api` (W4-N) have a transactional outbox. Since W4-S the dashboard reads the LearnerHome read model by
default; the four-owner fan-out below remains only as the selective per-tile fallback (read model unavailable, tile
warming, source behind the session's own write) and as the rollback (`LEARNER_HOME_TILES=`):

| Dashboard value | Fan-out source (fallback / rollback) |
|---|---|
| today's tasks, program overview, week task totals / question target | `planner-api` (`getToday`, `getProgramOverview`, `getRangeSummary`) |
| due reviews (at-risk topics), week question actuals | `progress-api` (`getDueReviews`, `getDailyActivity`) |
| recent exams | `exams-api` (`listExams`) |
| top active insight | `analytics-api` (`listActiveInsights`) |
| discipline score, streak | derived daily metrics (`src/lib/derived-daily-metrics.ts`) |

Every one of these owners now publishes ordered events and exposes a snapshot contract, as §R10 requires ("each
source domain that supports projection rebuild exposes a snapshot / export contract + the watermark for it").

## Remaining slices, in order

Each slice is closed only after: targeted + full unit tests, typecheck, lint, boundaries, contracts check, the Spring
gate when Spring is touched, an independent Claude review with adversarial verification, then commit + push.

1. ~~**W4-K — Read API runtime.**~~ **Done** (worker `npm run runner -w @kpss/read-api`; learners enter with their first
   event — a historical user roster for learners with no new event is still open and belongs to W4-T's rebuild). A composition root that binds the real event backbone reader, the Progress source and the
   W4-J bootstrap orchestrator into a bounded, resumable consumption runner (one process entrypoint, graceful shutdown,
   lag/health observability). Evolves the read-api scope fence deliberately (it currently forbids any entrypoint).
2. ~~**W4-L — Planner as a projection source.**~~ **Done** (`W4L_PLANNER_SOURCE.md`, decisions §6–§6.2):
   `planner.day.changed` v1 + `planner.getDaySnapshot` v1, planner outbox + per-learner stream + relay + day snapshot
   route, read-api planner client / L4 days + tasks / projector / bootstrap / runtime binding, cross-service e2e
   (`src/test/w4l-planner-source-e2e.test.ts`). The shared envelope cap is 262 144 bytes (D1 amended).
3. ~~**W4-M — Assessment as a projection source.**~~ **Done** (`W4M_ASSESSMENT_SOURCE.md`): `assessment.exam.changed`
   v1 (live state or tombstone per exam) + `assessment.getExamSnapshot` v1, exams outbox + per-learner stream + relay +
   snapshot route (caller `read-api` only), read-api exams client / L4 `learner_home_exams` + subject results /
   projector / bootstrap / runtime binding (three sources), cross-service e2e (`src/test/w4m-exams-source-e2e.test.ts`).
   Import also tombstones the exams it removes; legacy rows the contract cannot represent degrade or are left out of
   stream and snapshot, never blocking a write. Open: compose wiring of `READ_API_EXAMS_SERVICE_SECRET`.
4. ~~**W4-N — Remaining tiles.**~~ **Done** (`W4N_REMAINING_TILE_SOURCES.md`): `review.item.changed` v1 (live state
   or tombstone per SR item, a second Progress aggregate on the existing outbox + relay) +
   `progress.getReviewItemSnapshot` v1, and `insight.changed` v1 (live state or tombstone per insight) +
   `analytics.getInsightSnapshot` v1 (Analytics gets its own outbox + per-learner stream + relay + backbone migrator on
   the shared 262 144 cap); snapshot routes caller
   `read-api` only; read-api review-item and insight clients / L4 `learner_home_review_items` + `learner_home_insights`
   / projectors / bootstrap / runtime binding (five sources); cross-service e2e
   (`src/test/w4n-review-items-source-e2e.test.ts`, `src/test/w4n-insights-source-e2e.test.ts`). Week activity needs
   no new source (study sessions, W4-I); the derived discipline score / streak are computed from planner days and study
   sessions in W4-O. Decisions (spec §6 D1–D9): imports never take over another learner's wrong answers, SR items or
   insights (409 `WRONG_ANSWER_OWNERSHIP_CONFLICT` / `REVIEW_ITEM_OWNERSHIP_CONFLICT` / `INSIGHT_OWNERSHIP_CONFLICT`);
   one ascending-user-id stream lock order; foreign-learner tombstones for legacy cross-learner links; unrepresentable
   review items travel as tombstones; display placeholders (`bilinmiyor`, `(başlıksız içgörü)`, `(açıklama yok)`); the
   Analytics `createdAt` clamp; an insights import tombstones exactly the rows it removed, and the read-api deletes them.
   Local compose registers the read-api caller for Progress and Analytics (placeholders) and documents the relay
   workers and the read-api runner (not added as services). Open: `sr_reviews` still moves owners on import (no event;
   follow-up).
5. ~~**W4-O — LearnerHomeReadModel.**~~ **Done** (`W4O_TO_W4T_READ_PATH.md` "W4-O"): the dashboard formulas are ONE
   shared implementation in `@kpss/contracts` (`learner-home-metrics.ts`; `src/domain/discipline.ts` / `report.ts`
   re-export it) and the `readApi.getLearnerHome` v1 contract (`learner-home-read-model.ts`, nine tiles, each `ready` or
   `warming`, per-source `{ watermark, streamState }`, `projectionVersion`, `asOf`, `today`); read-api
   `projection/learner-home-read-model.ts` (one REPEATABLE READ snapshot, Europe/Istanbul `today`, warming per §R5.1, the
   response checked against the contract before it leaves) and the Preparation scope cache `learner_home_preparations`
   (§R5.2, refreshed by every bootstrap baseline answer, cleared on NO_BASELINE, purged by the subject fence); read-api's
   first HTTP server (`npm run serve -w @kpss/read-api`: health + the one route, strict Stage-1 caller `core`; a fenced
   learner is 404, an unknown one 200 with every tile warming); the BFF client `src/lib/api-edge/read-api-client.ts`
   (null on every failure). Equivalence proof `src/test/w4o-learner-home-equivalence.test.ts`: real writes in all four
   owners → outboxes → relays → one backbone → read-api runtime (WARMING buffer, bootstrap through every real snapshot
   route, live events) → the real read route over HTTP through the BFF client, tile by tile equal to the
   `dashboard-data.ts` fan-out against the same owners' real HTTP apps on a fixed clock. Intentional differences,
   asserted: `reviewQueueCount` counts each due item once (the fan-out counts overdue items twice), `atRiskTopics`
   carries `topicId` (the BFF renders the label), exam nets are rounded to 2 decimals. Open: `READ_API_PORT` /
   `READ_API_SERVICE_AUTH_CALLERS_JSON` / `READ_API_BASE_URL` / `READ_API_SERVICE_SECRET` are not wired into compose or
   the env docs, and the core-runtime boundary script does not yet list the read-api client and its secrets;
   `dashboard-data.ts` still carries its own inline copies of the week, due-count, at-risk and exam/insight selection
   rules (switched to the shared helpers with W4-P/W4-Q); no live-Postgres run of the read route yet.
6. ~~**W4-P — Comparison (M14 step 2).**~~ **Done** (`53f065f`) (`W4O_TO_W4T_READ_PATH.md` "W4-P
   decisions"): `LEARNER_HOME_COMPARE` (`off` | `sample:N` | `on`; default `on` only in development, unparseable =
   `off`), started from `getDashboardCore` and never awaited; tile-by-tile comparison in the dashboard's shape with the
   four W4-O differences classed `allowed` within strict bounds; mismatch classes `presence` / `length` / `membership` /
   `order` / `value`; log lines carry tile, field path and class only; in-process counters per tile and per run.
7. ~~**W4-Q — Per-tile routing flags (step 3).**~~ **Done** (`53f065f`) ("W4-Q decisions"):
   `LEARNER_HOME_TILES` comma list; a listed tile uses the read model and falls back to its fan-out value when the read
   model is missing, throws or the tile is warming; the core fan-out is skipped only when all five core tiles come from
   the read model; routing counters per tile. Local wiring: compose `read-api-db` / `read-api-server` (3010) / opt-in
   `read-api-worker`, exams-api caller list (`core`, `read-api`), boundary script blocks the read-api client and its
   secrets in client components, `.env.example` (gitignored by `.env*`: needs `git add -f`). This closes the W4-O
   open items on compose wiring, env docs and the boundary script.
8. ~~**W4-R — Causal read-your-writes (step 4, §R6).**~~ **Done** (`53f065f`) ("W4-R decisions"): 11
   owner commands return `causal: { stream, streamSequence }` (absent when nothing was emitted); the read route takes
   an optional strict `causal` query and reports `causalCoverage` from the same snapshot; the BFF keeps a signed,
   learner-bound, httpOnly highwater cookie (`CAUSAL_HIGHWATER_SECRET`) and serves a behind tile from its group's
   authoritative fallback (no mini-view, no full fan-out, no waiting). Open: the study-session follow-up planner
   reconcile reports no position; same-request cookie visibility in Next 15 not verified.
9. ~~**W4-S — Cutover (step 5).**~~ **Done** (`53f065f`) ("W4-S decisions"): `LEARNER_HOME_TILES` unset =
   all nine tiles from the read model; the fan-out is only the selective fallback of W4-Q/W4-R. Rollback without a code
   change: `LEARNER_HOME_TILES=` (empty) restores the full fan-out, a list keeps only the listed tiles; a list of only
   unknown names serves no tile. Compare mode is unchanged and still available. The W4-O equivalence proof pins the
   rollback value for its fan-out side and then proves the cutover default end to end over the real read route. A
   real-environment cutover stays behind `EXTERNAL_CERTIFIED(4)`; the live-local-stack run with compare at zero
   mismatches belongs to the DEV_READY closure below.
10. ~~**W4-T — Projection rebuild workflow (§J15).**~~ **Done locally (working tree, not yet committed at closure)**
    ("W4-T decisions" T1–T15): versioned `v_next` build (start = active + 1, idempotent), per-source snapshot through
    the existing bootstrap orchestrators with per-learner resume rows, tails by dual-apply (the consume pass resolves
    its targets after each fetch and acks only after both versions commit), validation (per-source row counts, blocked
    `v_next` streams, a deterministic read-model sample of both versions; any failure pauses, never switches), one
    compare-and-set read-pointer switch, proof-based `v_old` retirement and `v_next` cancel (every L4 write proves its
    version is still writable under a shared version lock that the switch / cancel / retire take exclusively — T13), a
    single runner per rebuild (T14), operator CLI `npm run rebuild -w @kpss/read-api` (start / resume / accept-failures /
    status / stats / cancel / retire).
11. ~~**Wave 4 DEV_READY closure** (§M8.1)~~ **`DEV_READY` — PASS, CLOSED** (see the closure section below).
    Explicitly NOT `EXTERNAL_CERTIFIED`.

## Wave 4 DEV_READY closure

> **Status: `DEV_READY` — PASS, CLOSED** (2026-11-11, §M8.1). Wave 4 (§M14 Read / Projection Decoupling) is complete
> locally: the dashboard is served from the LearnerHome read model by default, compared with the fan-out, routed per
> tile, read-your-writes preserved, and the projection is rebuildable source by source with an atomic read-pointer
> switch. NON-AUTHORITATIVE for production — no production deployment, no real-environment dashboard cutover, no
> authority transfer, no `EXTERNAL_CERTIFIED` claim. `PLATFORM_ARCHITECTURE.md` and the normative text of
> `MIGRATION_ROADMAP.md` are unchanged by this closure.
>
> **This is NOT `EXTERNAL_CERTIFIED(4)`.** The external items are recorded in `DEFERRED_EXTERNAL_GATES.md` §4A.

**Closure basis (local, `main` checkout on Windows, Docker running — not a provider / cloud / hosted-CI claim):**

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run -s typecheck` | PASS — exit 0, 0 errors |
| Lint | `npm run -s lint` | PASS — exit 0, 0 errors, 14 warnings (all pre-existing `no-unused-vars` in 8 files outside Wave 4) |
| Core-runtime boundaries | `npm run -s test:boundaries` | PASS — 1785 files scanned, no unexpected violations, 0 residual gaps |
| Contracts | `npm run -s contracts:check` | PASS — every generated target present, current and orphan-free |
| Curriculum | `npm run -s curriculum:check` | PASS — up to date |
| Unit + cross-service e2e | `npx vitest run --reporter=dot` | PASS — 282 files passed, 1 skipped (283); 4108 tests passed, 26 skipped (4134); no timeouts, no reruns needed (re-run after the W4-T T13–T15 review fixes; the extra skip is the T13 live-lane test) |
| Spring verify (Testcontainers) | `node scripts/spring.mjs test` | PASS — BUILD SUCCESS, 7/7 modules, 1233 tests, 0 failures / errors / skips (unit + Testcontainers IT): foundation 106 + 69, Account Lifecycle 159 + 249, Curriculum Registry 115 + 81, Exam Catalog 31 + 24, Preparation 132 + 85, application 110 + 72 (14:03 min) |

The skipped tests are the live-PostgreSQL lanes (they skip without their `TEST_*_DATABASE_URL`), whose execution is
`W4-EXT-LIVE-PG-LANES`.

**End-to-end proofs (all in the suite above, PGlite lane):**

- `src/test/w4-dev-ready-e2e.test.ts` — the closure proof. ONE deterministic fixture learner on a fixed clock: real
  writes in all four DATA owners (Progress study sessions + review items, Planner, Exams, Analytics) → each owner's outbox →
  each owner's existing relay → one shared backbone → the read-api WORKER (`runProjectionLoop` over
  `composeReadApiRuntime`: consume, WARMING buffer, the unattended bootstrap sweep through every owner's real snapshot
  route) → the real read route over HTTP → the real BFF dashboard functions at the W4-S default (every tile from the
  read model, routing counters prove it) with compare mode on: zero non-allowlisted mismatches (the only `allowed` is
  the W4-O review double count), dashboard equal to the pure fan-out tile by tile. Then a W4-T rebuild v1 → v2 with real
  owner writes landing mid-rebuild (an already-snapshotted source applied live in v2, a not-yet-snapshotted one
  buffered and covered by its snapshot), the read route serving v1 throughout, validation passed (row counts equal, no
  blocked stream, sample equal), the pointer switched (active 2, previous 1), v1 ≡ v2, the dashboard still equal to
  the fan-out with a clean comparison; then v1 retired, a post-retire write applied to v2 only, and the dashboard still
  equal with a clean comparison. No compare mismatch / unavailable / failure was logged and no log line carries the
  learner id. Bite-checked: serving the initial version instead of the pointer's fails it. **Not exercised by this
  proof (honest scope):** the PLATFORM owner — Account materialization eligibility and the Preparation migrated
  baseline, served by the Spring platform in reality — is a stand-in HTTP owner in this test (fixed answers: eligible,
  one baseline Preparation), and the dashboard's Supabase session is mocked; the Spring endpoints are covered by the
  Spring suite and the read-api client tests, not end to end here (`W4O_TO_W4T_READ_PATH.md` T15).
- `src/test/w4o-learner-home-equivalence.test.ts` — W4-O equivalence (four documented differences asserted), the
  W4-S cutover and rollback, and W4-R causal coverage with a deliberately behind source.
- `src/test/w4pq-learner-home-dashboard.test.ts`, `src/test/w4r-learner-home-causal.test.ts` — compare / routing /
  causal paths of the nine tiles.
- `src/test/w4l-planner-source-e2e.test.ts`, `src/test/w4m-exams-source-e2e.test.ts`,
  `src/test/w4n-review-items-source-e2e.test.ts`, `src/test/w4n-insights-source-e2e.test.ts` — each source end to end.
- `services/read-api/src/__tests__/projection-rebuild.test.ts`, `runtime-end-to-end.test.ts` — the rebuild workflow
  (happy path, resume, failing source / learner, pause, cancel, retire, dual-apply, decisions T1–T15 — including the
  proof-based retire / cancel with stalled passes, bootstraps and scope repairs, and the single runner) and the composed
  runtime.

**Slice commits (W4-A … W4-T):**

| Slice | Commits |
|---|---|
| W4-A study-session source contract | `d2781c3` |
| W4-B L4 store + consumer reliability | `c0103fe` |
| W4-C / W4-D Preparation migrated baseline (owner / client) | `22de25f`, `584d0d0` |
| W4-E / W4-F Progress snapshot route / client | `e5db406`, `f84052c` |
| W4-G / W4-H Account materialization eligibility (owner / client) | `ab6e66f`, `dec6557`, `ebf8f92`, `a286615` |
| W4-I study-session projector + attach | `11fcd4b`, `4721de2`, `e3c86dc`, `fb5790a` |
| W4-J historical bootstrap (T01–T04) | `67a8d61`, `1f198a2`, `650b93a`, `7573930`, `291b199` |
| Plan | `c3ac5a7` |
| W4-K read-api runtime | `4160466` |
| W4-L Planner source | `2b6a2ff`, `68a8538`, `4870f4b`, `4fd59ea` |
| W4-M Assessment source | `d29bdfa`, `d3894df`, `eb5aa4a`, `e3c8a3c` |
| W4-N review-item + insight sources | `9a18935`, `a040d5e`, `db10072`, `d3899f1`, `44ee73c`, `c275a76` |
| W4-O LearnerHome read model + route + BFF client | `1987be8`, `9dd07aa`, `76fbd4a` |
| W4-P / W4-Q / W4-R / W4-S compare, routing, causal RYW, cutover | `53f065f` |
| W4-T projection rebuild workflow | working tree at closure (not yet committed); the gates above ran on it |

**What is NOT certified (`EXTERNAL_CERTIFIED(4)`, `DEFERRED_EXTERNAL_GATES.md` §4A):** hosted-CI execution of these
gates (`W4-EXT-HOSTED-CI`); real deployed owner relays, backbone, read-api worker, read route and rebuild CLI
(`W4-EXT-DEPLOYED-PIPELINE`); the live-PostgreSQL concurrency lanes, including the cross-connection rebuild races that
PGlite cannot express (`W4-EXT-LIVE-PG-LANES`); and the production cutover of the dashboard to the read model
(`W4-EXT-DASHBOARD-CUTOVER`). Each is `blockingForDevelopment: NO` and `blockingForProductionCutover: YES`. This
closes local `DEV_READY` only — it is not, and must not be read as, `EXTERNAL_CERTIFIED` evidence.

## Deferred external gates (unchanged, not blocking DEV_READY)

The hosted security gate (needs a real Supabase TEST DB / GitHub Actions billing), staging, and real-data validation
stay listed in `DEFERRED_EXTERNAL_GATES.md`; they are required before a production cutover, not before DEV_READY.
Wave 4's own external items are `DEFERRED_EXTERNAL_GATES.md` §4A (`W4-EXT-HOSTED-CI`, `W4-EXT-DEPLOYED-PIPELINE`,
`W4-EXT-LIVE-PG-LANES`, `W4-EXT-DASHBOARD-CUTOVER`).
