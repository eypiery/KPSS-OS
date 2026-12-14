# Wave 9 — DEV_READY Closure Record

Status date: 2026-12-15. Normative sources: `MIGRATION_ROADMAP.md` §M22 (Wave 9 — Assessment), §M23 (Assessment Deep Dive), §M2.2 / §M2.4 / §M5 / §M6 / §M7 / §M30 / §M31 / §M33 / §M38 / §M42 (Assessment tables, service & cron baseline), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`). Execution sources: `WAVE9_EXECUTION_BRIEF.md` (T1–T17, C1–C15, D-W9-1 … D-W9-13, L-1 … L-3, W9-L through W9-O). This file records the local qualification state of Wave 9 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `0f2cae553a4a400383ccf3e7c84f78d21d9a11a9` (`main`, after `W9-G` and slice commits).

> **Wave 9 status: `DEV_READY` — PASS, CLOSED (2026-12-15); open product and mapping items (`D-W9-1..13`, externalized scope) are carved out, and `W9-EXT-*` gates are deferred to `DEFERRED_EXTERNAL_GATES.md` §4G.** Closed on the local evidence of the single `EV9` evidence run at `0f2cae553a4a400383ccf3e7c84f78d21d9a11a9` (19/19 commands exit 0, 434 indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty, zero skipped / zero failing tests) and the `W9-G` readiness gate run (`verdict: PASS`, `identity.current: true`, `evidenceFindings: []`), recorded under `W9-OWN-CLOSURE` (decided 2026-12-15 by delegated owner authority). `DEV_READY(9)` is a local, non-authoritative qualification only (off by default, no production deployment, no stage is `EXTERNAL_CERTIFIED`), qualifying only what `§M8.1` permits; every gate in `DEFERRED_EXTERNAL_GATES.md` §4G stays `EXTERNAL` (`DEFERRED` or `BLOCKED`). Legacy `exams-api` keeps `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false` across all entries (incl. `assessment`), and no context is `TARGET_AUTHORITY` (`architecture-boundaries.test.ts`).

## Delegated owner decisions, carve-outs & carried TBDs (`D-W9-*`, `W9-OWN-*`, `W3-OWN-2`)

| Id | Scope / Policy note | Disposition |
|---|---|---|
| `W9-OWN-CLOSURE` | `DEV_READY(9)` local closure on `EV9` (`0f2cae553a4a400383ccf3e7c84f78d21d9a11a9`, `evidence-index.json` sha256 `f720191bc20de4f381eefee0cbcb0566b3da915ce45dd096626b53df5a5d92b8`) and `W9-G` gate (`verdict: PASS`, sha256 `d6142ca1551a5f218a3e4cd46e428dd0667c50834def69e7246310aee8d2dbc9`). Decided 2026-12-15 by delegated owner authority. | Closes Wave 9 locally (`DEV_READY(9)` — `PASS`, `CLOSED`, non-authoritative, off by default); `assessment` and `exam-catalog` stay `LEGACY_AUTHORITY`. |
| `W9-OWN-1` | Open product & domain policy items deferred out of Wave 9 scope: Learning fold rule & consumer (`D-W9-3`), §AI17 post-submit review projection (`D-W9-8`), attempt blueprint/form & timer (`D-W9-6`), multi-Preparation attempts (`D-W9-7`), trend tie-break beyond `(date, createdAt)` (`C9`), and §M40 handling of stale `MIGRATION_BASELINE` rows for newly ineligible users (`T8`). | `CARVED_OUT` — open owner work; neither settled nor implemented in `DEV_READY(9)`. |
| `W3-OWN-2` | Topic-to-concept mapping for historical denemeler (`D-W9-4`). | `CARVED_OUT` — inherited open owner work until concept mapping is supplied. |

- **Local defaults applied during implementation (`D-W9-1..13`):**
  - `D-W9-1` Scoring policy configuration (`ExamScoringPolicy`, `V022__exam_catalog_scoring_policy.sql`, `kpss_scoring_policy_v1.json`) registered in Exam Catalog behind `kpss.platform.examcatalog.scoring-policy-registration.enabled` (off by default).
  - `D-W9-2` / `D-W9-5` Assessment pins published `QuestionVersion` attempt snapshots + grading keys in `assessment.{pinned_question,grading_key}` via `PinningBackboneReader` (`V021__provision_assessment.sql`); historical denemeler backfill as `MIGRATION_BASELINE` rows (`id = exams.id`, no fabricated attempts).
  - `D-W9-3` Outbox relay (`assessment.attempt.completed` v1) stays off by default.
  - `D-W9-3` / `D-W9-4` / `D-W9-6` / `D-W9-7` / `D-W9-8` Out-of-scope features (`CARVED_OUT` under `W9-OWN-1` / `W3-OWN-2`): learning fold, historical topic-concept folding, attempt blueprint/timer, multi-Preparation attempts, and review projection remain deferred.
  - `D-W9-9` / `D-W9-10` / `D-W9-11` / `D-W9-12` / `D-W9-13` No interim legacy quiz engine exists in `exams-api`; local census (`scripts/assessment/exams-census.ts`) + writer-fence drill (`fence-exams-writer.ts` / `verify-exams-fence.ts`) preserve local parity without touching `src/application/cron.ts` or `exams-api` write paths; cutover SLO/lag thresholds remain open runbook TBDs (`W9-EXT-CUTOVER`). Also tracked: 0-question pool subject coverage gap in `@kpss/study-content` baseline fixtures (`W9-L`).

## Exit criteria (`§M22.4` / `§M23` / `§M31` / `§M33` / `WAVE9_EXECUTION_BRIEF.md` §5 — 34 gate items)

Every `PASS`, `DONE_LOCAL`, and `DONE_LOCAL_SHADOW` row cites `scripts/w9/assessment-readiness-gate.ts` (`W9-G`) and sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0`).

| §M22 / §M33 / §5 item | Disposition | Gate item id | Evidence & Notes |
|---|---|---|---|
| W3-F Preparation fence green (routes added only for W9-P) | `PASS` | `w3f-fence-green` | `selected-preparation-contract` + `PreparationTransportFenceTest` + `PreparationTransportStructureTest`. |
| `assessment` & `exam-catalog` stay `LEGACY_AUTHORITY` | `PASS` | `assessment-legacy-authority` | `governance/governance-state.json`: `assessment` & `exam-catalog` = `LEGACY_AUTHORITY`, all `targetProvisioned = false`. |
| `W9-L` golden & fixtures unchanged since L commit (`9b5eb1df`) | `PASS` | `w9l-golden-unchanged` | `governance/w9l-integrity.json` + `w9-fixtures-check` (`generate-w9-fixtures.ts --check` exit 0) + `w9-legacy-output-golden` + `w9-net-formula-copies`. |
| `V021` & `V022` frozen/pinned before `EV9` | `PASS` | `v021-v022-frozen` | `governance/v021-v022-pin.json` + `MigrationHistoryImmutabilityTest` + `read-api-scope-fence` + `AssessmentSchemaIT` + `ExamCatalogSchemaIT`. |
| Spring Assessment reactor suite (`Assessment*IT`, `Wave9*IT`) | `PASS` | `spring-assessment-suite` | `spring-test`: 11 modules / 2777 tests / 0 skipped / 0 failures. |
| Assessment & scoring-policy contracts (`W9-C`) | `PASS` | `assessment-contracts` | `assessment-attempt`, `assessment-attempt-completed-events`, `assessment-historical-baseline`, `exam-scoring-policy`. |
| Baseline snapshot route & watermark (`W9-B`) | `PASS` | `baseline-snapshot-watermark` | `historical-results-baseline-route`, `historical-results-baseline-ceiling`, `historical-results-baseline.live-pg`, `assessment-baseline-caller-ceiling`. |
| Pure domain rules & reconciliation parity (`W9-D`, `W9-R`) | `PASS` | `domain-pure-and-reconciliation` | `w9-assessment-reconciliation-independent`, `ScoringRuleV1Test`, `GraderTest`, `HistoricalResultCanonicalTest`, `TrendRuleV1Test`, `AssessmentParityReconcilerTest`. |
| Local historical census CLI (`W9-N`) | `PASS` | `exams-historical-census-local` | `w9-exams-census` (8/0/0) on `W9-L` seed via real routes on PG17. |
| 1. Own schema (`assessment`) + 3 roles, off by default (§M28) | `DONE_LOCAL` | `own-schema-roles-off-by-default` | `AssessmentSchemaIT`, `AssessmentPrivilegeIT`, `AssessmentDefaultBootIT`, `AssessmentAppIT`; provider backup/restore deferred to `W9-EXT-PROVIDER-BACKUP-RESTORE`. |
| 2. Greenfield attempt engine & deterministic server grading (§AI17) | `DONE_LOCAL` | `attempt-engine-deterministic-grading` | `AttemptServiceIT`, `Wave9AttemptEngineAppIT`, `Wave9AssessmentRoutesAppIT`, `w9-assessment-e2e`; production traffic switch deferred to `W9-EXT-CUTOVER`. |
| 3. Grading parity on frozen fixture set (`24/24`, §M22.4) | `DONE_LOCAL` | `grading-parity-frozen-fixtures` | `PinnedBaselineFixtureTest`, `AttemptServiceIT`, `w9-assessment-e2e` (`24/24` matched); hosted CI deferred to `W9-EXT-HOSTED-CI`. |
| 4. Net parity vs legacy calculator across both copies (§M10) | `DONE_LOCAL` | `net-parity-both-copies` | `ScoringRuleV1Test`, `w9-net-formula-copies`; hosted CI deferred to `W9-EXT-HOSTED-CI`. |
| 5. Historical denemeler -> `MIGRATION_BASELINE` (local data, §M32/§M33) | `DONE_LOCAL` | `historical-denemeler-migration-baseline` | `HistoricalBackfillIT`, `HistoricalResultCanonicalTest`, `w9-assessment-e2e` (`CLEAN`, `usersSeen: 4`, `imported: 3`, `skippedIneligible: 1`); production backfill deferred to `W9-EXT-PROD-HISTORICAL-BACKFILL`. |
| 6. No `Assessment -> live QB DB` path (§M22.4, §M44) | `DONE_LOCAL` | `no-assessment-live-qb-db-path` | `AssessmentPrivilegeIT`, `PinningArchTest`, `AssessmentCompositionSeamBiteTest`, `PinnedReadUnderQbOutageIT`, `Wave9AssessmentOutageIT`, `w9-assessment-e2e` (`487/487` pinned, `qbIsolationDenied: true`); staging pipeline deferred to `W9-EXT-DEPLOYED-PIPELINE`. |
| 7. Keys never reach any learner payload (`R7`, §M23) | `DONE_LOCAL` | `keys-never-reach-learner-payload` | `answer-key-leak`, `Wave9AssessmentRoutesAppIT`, `w9-assessment-e2e` (`keyLeakScanFindings: 0`); hosted CI deferred to `W9-EXT-HOSTED-CI`. |
| 8. Scoring config in Exam Catalog (`V022`, §M22.2) | `DONE_LOCAL` | `scoring-config-in-exam-catalog` | `ExamScoringPolicyIT`, `ExamCatalogSchemaIT`, `ExamCatalogPrivilegeIT`; hosted CI deferred to `W9-EXT-HOSTED-CI`. |
| 9. Trend inputs: Spring `TrendInputProjection` in shadow with parity | `DONE_LOCAL_SHADOW` | `trend-inputs-shadow-parity` | `TrendRuleV1Test`, `TrendInputProjectionTest`, `w9-assessment-e2e` (`matchedUsers: 3`, `mismatches: 0`); cron remains in Node (`src/application/cron.ts` untouched) until `W9-EXT-CUTOVER`. |
| 10. `assessment.attempt.completed` v1 emitted to outbox (`n <= 120` <= 16,384 B, relay off) | `DONE_LOCAL` | `completed-event-produced-under-cap` | `AttemptServiceIT` (real `n = 120` insert) & `w9-assessment-e2e` (`outboxValidated: 24`); deployed relay deferred to `W9-EXT-DEPLOYED-PIPELINE`. |
| 11. Writer-fence drill on `exams-api` (`W9-N`, local pre-authority) | `DONE_LOCAL` | `writer-fence-drill-local` | `w9-exams-fence` (19/0/0); production fence & verification deferred to `W9-EXT-CUTOVER`. |
| Learning fold (`W9-OWN-1`, `D-W9-3`) | `CARVED_OUT` | `learning-fold-out-of-scope` | Out of `DEV_READY(9)` scope; relay off in Wave 9. |
| Post-submit review projection (`W9-OWN-1`, `D-W9-8`) | `CARVED_OUT` | `post-submit-review-projection` | Open owner work; keys/rubrics/rationales stay server-only. |
| Attempt blueprint & timer (`W9-OWN-1`, `D-W9-6`) | `CARVED_OUT` | `attempt-blueprint-and-timer` | v1 accepts explicit pinned `questionVersionId` list; product TBD. |
| Multi-Preparation attempts (`W9-OWN-1`, `D-W9-7`) | `CARVED_OUT` | `multi-preparation-attempts` | v1 binds to `BaselineTarget.KPSS_V1`; open owner item. |
| Historical topic-to-concept mapping (`W3-OWN-2`, `D-W9-4`) | `CARVED_OUT` | `historical-topic-concept-mapping` | Inherited open owner work (`W3-OWN-2`). |
| Trend tie-break & stale baseline for ineligible users (`W9-OWN-1`, `C9`, `T8`) | `CARVED_OUT` | `trend-tie-break-policy` | Ties classify as `AMBIGUOUS`; stale §M40 rows open owner work. |
| Wave 9 gates, `W9-X` & live-PG lanes in hosted CI | `EXTERNAL` | `ext-hosted-ci` | Deferred to `W9-EXT-HOSTED-CI`. |
| Production backfill counts, hash parity & deletion census | `EXTERNAL` | `ext-prod-historical-backfill` | Deferred to `W9-EXT-PROD-HISTORICAL-BACKFILL`. |
| Deployed `platform-assessment` & BFF `core` Stage-1 credentials | `EXTERNAL` | `ext-service-identity` | Deferred to `W9-EXT-SERVICE-IDENTITY`. |
| Deployed QB relay -> pinning consumer -> assessment outbox relay | `EXTERNAL` | `ext-deployed-pipeline` | Deferred to `W9-EXT-DEPLOYED-PIPELINE`. |
| `Authoritative, new attempts routed` | `EXTERNAL` | `ext-cutover` | Deferred to `W9-EXT-CUTOVER` (§M8.1 forbids target authority under `DEV_READY`). |
| `Trend cron moved` | `EXTERNAL` | `ext-cutover` | Deferred to `W9-EXT-CUTOVER`; Node cron continues calling `exams-api`. |
| `exams-api retired` | `EXTERNAL` | `ext-retire-exams-api` | Deferred to `W9-EXT-RETIRE-EXAMS-API` (§M4.12 historical-read window first). |
| §M38 `start · submit · grading` browser journey in hosted CI (`C12`) | `EXTERNAL` | `ext-critical-journey` | Deferred to `W9-EXT-CRITICAL-JOURNEY` (learner UI TBD). |
| Provider backups & scratch restore of `assessment` schema | `EXTERNAL` | `ext-provider-backup-restore` | Deferred to `W9-EXT-PROVIDER-BACKUP-RESTORE`. |

## Gate results (`EV9` and `W9-G` real run; local Windows mirror, PG17 — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV9`) | `npx tsx scripts/w9/collect-evidence.ts --live-pg-url <PG17 lane URL>` on clean mirror `C:/Projects/.kpss-gate` against live PG17 lane `127.0.0.1:54371`; 19/19 commands exit 0. |
| `evidenceCommit` | `0f2cae553a4a400383ccf3e7c84f78d21d9a11a9` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:/Projects/_evidence/w9/evidence-index.json`, sha256 `f720191bc20de4f381eefee0cbcb0566b3da915ce45dd096626b53df5a5d92b8`, 434 entries (19 command logs, 3 governance/W9-L/pin JSONs, 393 Spring XMLs = 2777 Spring tests / 0 skipped / 0 failures, 17 vitest JSON = 292 tests / 0 skipped / 0 failures, `w9x/x-report.json` + parity reports). |
| `W9-G` gate JSON | Archived at `C:/Projects/_evidence/w9/w9-assessment-readiness-gate.json`, sha256 `d6142ca1551a5f218a3e4cd46e428dd0667c50834def69e7246310aee8d2dbc9`: `verdict: PASS`, `identity.current: true`, `evidenceFindings: []`, `postEvidenceDiff: []`, `docs.findings: []`, 34/34 items evaluated (9 `PASS`, 10 `DONE_LOCAL`, 1 `DONE_LOCAL_SHADOW`, 6 `CARVED_OUT`, 8 `EXTERNAL`). |

## Governance metadata (changed by `W9-O` inside `W9-G` AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: updated `assessment.currentAuthority`/`assessment.notes` and extended `exam-catalog.currentAuthority`/`exam-catalog.notes` inside `migrationGovernance` to record `DEV_READY(9)` local qualification (`LOCAL / DEV only`, `non-authoritative`, carved-out scope noted, `no stage is EXTERNAL_CERTIFIED`) while preserving Wave 3 assertions and keeping `migrationState: "LEGACY_AUTHORITY"`.
- `src/test/architecture-boundaries.test.ts`: extended `keeps the Wave 2 / 3 / 5 / 6 / 7 / 8 / 9 / 11 governance notes truthful: local Spring and Node work exists, authority has not moved` with Wave `9` (`W9-OWN-CLOSURE`, `["assessment", 9]`).
- `src/lib/migration/contexts.ts`: header JSDoc comment note only (`assessment.targetProvisioned` unchanged at `false`).

## Slice commits

| Slice | Commit | Scope |
|---|---|---|
| `W9-L` | pre-tail (`9b5eb1df`) | Legacy characterization golden, record hashes, net & grading fixtures |
| `W9-C` | `c79ca91b` | Contracts & conformance goldens (`assessment.v1`, `exam-scoring-policy.v1`, `assessment.attempt.completed` v1, baseline query) |
| `W9-B` | `14c5e8a3` | Read-only `historical-results-baseline` route, SQL projection & caller ceiling |
| `W9-A` | `5189e9fc` | `platform-assessment` module, `V021__provision_assessment.sql`, ports/stores & Spring registrations |
| `W9-K` | `43944329` | `V022__exam_catalog_scoring_policy.sql`, `ExamScoringPolicy` & registration runner |
| `W9-D` | `1d03c9a6` | Pure Java domain (`Attempt`, `Grader`, `ScoringRule`, `HistoricalResultCanonical`, `TrendRuleV1`) |
| `W9-S` | `8a8b434d` | Question pinning consumer, backbone reader pool & QB isolation |
| `W9-E` | `3a5ce535` | JDBC stores, greenfield attempt engine & frozen `pinned-baseline-questions.v1.json` |
| `W9-H` | `18c4489c` | Restartable historical backfill & HTTP baseline client |
| `W9-N` | `2026a997` | Local `exams-api` writer-fence drill & historical census CLI |
| `W9-R` | `573808bf`, `0f2cae55` | Historical/grading/trend parity reconciler, CLI & independent TS oracle |
| `W9-P` | `95b9a5f3` | Off-by-default attempt & results internal transport routes + T9 caller policy |
| `W9-X` | `934fb44a` | Cross-runtime Assessment & Question Bank outage E2E proof |
| `W9-G` | `230af99b` | Evidence collector, `W9-G` readiness gate & `V021`/`V022` immutability pins |
| `W9-O` | pending | Closure docs, `§4G` deferred gates ledger, roadmap §M2.2/§M2.4/§M5/§M6/§M7/§M22/§M23/§M30/§M31/§M33/§M38/§M42 updates & 3 AST-masked governance entries |
