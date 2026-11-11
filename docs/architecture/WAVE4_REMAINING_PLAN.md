# Wave 4 — Remaining Execution Plan

Status date: 2026-11-11. Owner of this plan: the KPSS-OS finish mode (Claude only, work in the main checkout,
QA-pass → commit → push to the private `origin/main`).

Normative sources: `MIGRATION_ROADMAP.md` §M14 (Wave 4) and §M8.1 (DEV_READY), `PLATFORM_ARCHITECTURE.md`
§R6 (causal RYW), §R8–§R10 (projection pipeline, gaps, rebuild), §J15 (rebuild orchestration), §J16 (outbox relay),
§J17 (bounded handlers). This file only sequences the remaining work; it adds no new rule.

## Where Wave 4 stands

| M14 step | State | Evidence |
|---|---|---|
| 1 Projection shadow build | **Done locally — all five dashboard sources end to end, composed into the LearnerHome read model behind a read route; the dashboard does not read it yet** | W4-A source contract, W4-B L4 store + ordered apply engine, W4-C…H owner clients (Preparation baseline, Progress snapshot, Account eligibility), W4-I study-session projector + replace-at-watermark attach, W4-J historical bootstrap (T01–T04), W4-K runtime (composition root, worker entry, consume loop + WARMING bootstrap sweep), W4-L Planner source, W4-M Assessment source, W4-N Progress review-item + Analytics insight sources, W4-O LearnerHome read model + `GET /v1/internal/learner-home` + BFF client + equivalence proof |
| 2 Comparison | Not started | — |
| 3 Per-tile rollout | Not started | — |
| 4 Causal RYW | Not started | — |
| 5 Cutover | Not started | dashboard still fans out (`src/app/(app)/dashboard-data.ts`) |
| §J15 rebuild workflow | Not started | — |

`progress-api` (study sessions, and review items since W4-N), `planner-api` (W4-L), `exams-api` (W4-M) and
`analytics-api` (W4-N) have a transactional outbox. The dashboard still reads four owners by fan-out:

| Dashboard value | Current source |
|---|---|
| today's tasks, program overview, week task totals / question target | `planner-api` (`getToday`, `getProgramOverview`, `getRangeSummary`) |
| due reviews (at-risk topics), week question actuals | `progress-api` (`getDueReviews`, `getDailyActivity`) |
| recent exams | `exams-api` (`listExams`) |
| top active insight | `analytics-api` (`listActiveInsights`) |
| discipline score, streak | derived daily metrics (`src/lib/derived-daily-metrics.ts`) |

So the projection cannot serve the whole dashboard until Planner and Assessment publish ordered events and expose
snapshot contracts, exactly as §R10 requires ("each source domain that supports projection rebuild exposes a snapshot /
export contract + the watermark for it").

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
6. **W4-P — Comparison (M14 step 2).** Per dashboard load, compute projection value vs fan-out value and log structured
   mismatches without business-ID labels.
7. **W4-Q — Per-tile routing flags (step 3).** Serve a tile from the projection once its mismatch rate is clean;
   rollback = flag back to fan-out.
8. **W4-R — Causal read-your-writes (step 4, §R6).** Command responses carry `{stream, stream_sequence, mini-view}`;
   the BFF overlays when the projection watermark is behind the client high-water.
9. **W4-S — Cutover (step 5).** All tiles from the projection; fan-out becomes a selective authoritative fallback only.
10. **W4-T — Projection rebuild workflow (§J15).** Versioned `v_next` build, per-source snapshot + tail attach,
    validation, atomic read-pointer cutover, `v_old` retirement.
11. **Wave 4 DEV_READY closure** (§M8.1): clean local run of every gate with counts, a closure record like the
    Wave 1 one (`535f7a3`), explicitly non-`EXTERNAL_CERTIFIED`.

## Deferred external gates (unchanged, not blocking DEV_READY)

The hosted security gate (needs a real Supabase TEST DB / GitHub Actions billing), staging, and real-data validation
stay listed in `DEFERRED_EXTERNAL_GATES.md`; they are required before a production cutover, not before DEV_READY.
