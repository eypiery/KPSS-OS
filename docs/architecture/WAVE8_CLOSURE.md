# Wave 8 — DEV_READY Closure Record

Status date: 2026-12-14. Normative sources: `MIGRATION_ROADMAP.md` §M21 (Wave 8 — Planner), §M2.1 / §M2.2 / §M2.4 / §M6 (Planner tables & service baseline), §M31 (Planner cron transition notes), §M33 (Planner reconciliation row), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`). Execution sources: `WAVE8_EXECUTION_BRIEF.md` (T1–T17, C1–C19, D-W8-1 … D-W8-14, W8-L through W8-O). This file records the local qualification state of Wave 8 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `84a24fcb843b2454985ea85986082cf3a28a8f00` (`main`, after `W8-G` commit).

> **Wave 8 status: `DEV_READY` — PASS, CLOSED (2026-12-14); `W8-OWN-1` (`post-cutover question totals`), `W8-OWN-2` (`PreparationConceptPriority`), and human policy items (`C4`, `C7`) are carved out, and `W8-EXT-*` gates are deferred to `DEFERRED_EXTERNAL_GATES.md` §4F.** Closed on the local evidence of the single `EV8` evidence run at `84a24fcb843b2454985ea85986082cf3a28a8f00` (30/30 commands exit 0, 412 indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty, zero skipped / zero failing tests) and the `W8-G` readiness gate run (`verdict: PASS`, `identity.current: true`, `evidenceFindings: []`), approved under `W8-OWN-3` (decided 2026-12-14 by delegated owner authority). `DEV_READY(8)` is a local, non-authoritative qualification only (off by default, no production deployment), authorizing only what `§M8.1` lists; every gate in `DEFERRED_EXTERNAL_GATES.md` §4F stays `EXTERNAL` (`DEFERRED` or `BLOCKED`). Legacy `planner-api` keeps `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false` across all entries, and no context is `TARGET_AUTHORITY` (`architecture-boundaries.test.ts`).
>
> Open `NEEDS_HUMAN` policy items remain `W8-HUM-PROGRAM-CYCLE` (`C4`) and `W8-HUM-SEALED-DAY-POLICY` (`C7`); neither is decided or resolved locally.

## Delegated owner decisions, carve-outs & NEEDS_HUMAN (`D-W8-*`, `W8-OWN-*`, `W8-HUM-*`)

| Id | Decision / Carve-out | Effect |
|---|---|---|
| `W8-OWN-1` | Post-cutover per-task question totals via Spring Learning query (D-W8-9): out of scope for `DEV_READY(8)`. Decided 2026-12-14 by delegated owner authority for deferral tracking. | Deferred until after Learning cutover (`CARVED_OUT`; `W8-EXT-CUTOVER`). |
| `W8-OWN-2` | `PreparationConceptPriority` (`D-W8-13`): Planner stays topic-keyed in Wave 8 while topic->concept mapping stays unsealed. Decided 2026-12-14 by delegated owner authority for deferral tracking. | Marked `CARVED_OUT` in exit table until concept mapping is sealed. |
| `W8-OWN-3` | `DEV_READY(8)` local closure approval on `EV8` (`84a24fcb843b2454985ea85986082cf3a28a8f00`, `evidence-index.json` sha256 `8ad400e782c246232a64451171c81ed029dfadaa371be8f38374b988f6cd8258`) and `W8-G` gate (`verdict: PASS`, sha256 `b794a2664069386ad58f058be7b59524940aa93e96f73827b89299ae5a788d15`). Decided 2026-12-14 by delegated owner authority. | Closes Wave 8 locally (`DEV_READY(8)` — PASS, CLOSED, non-authoritative, off by default); `planner` remains `LEGACY_AUTHORITY`. |
| `W8-HUM-PROGRAM-CYCLE` | Fixed 82-day `@kpss/planner-program` calendar ended 2026-10-04 (`C4`, `D-W8-6`); post-2026-10-04 schedule plan is open. | `NEEDS_HUMAN` — fixtures use fixed `asOf`; never treated as decided locally. |
| `W8-HUM-SEALED-DAY-POLICY` | Legacy `planner-api` does not block post-seal mutations outside `sealDay` (`C7`, `T7`); whether Spring rejects post-seal edits after cutover is open. | `NEEDS_HUMAN` — Wave 8 mirrors post-seal edits as `planner_post_seal_change`; never treated as decided locally. |

- **Implemented local defaults (`D-W8-1..14`):** `D-W8-1` local `DEV_READY(8)` scope (T1, §M8.1); `D-W8-2` full-row-state facts on `planner_fact_stream` (`planner.day.changed` v1 unchanged); `D-W8-3` in-process attribution (W3-F untouched, BFF `preparation_id` forwarding deferred to `W8-EXT-CUTOVER`); `D-W8-4` deterministic JSON resource + Q corpus; `D-W8-5` append-only sealed-day history; `D-W8-7` cron & BFF seam remain callers of `planner-api` until cutover; `D-W8-8` no Spring day-close worker before authority (`W8-EXT-CRON-MOVE`); `D-W8-10` provisioning/settings-api deferred to `W8-EXT-CUTOVER`; `D-W8-11` erasure deferred (`INELIGIBLE` learners parked by backfill); `D-W8-12` Flyway `V020__provision_planner.sql` pinned after `V019`.

## Exit criteria (`§M21` / `§M31` / `§M33` / `WAVE8_EXECUTION_BRIEF.md` §5 — 41 gate items)

Every `PASS` and `DONE_LOCAL` row cites `scripts/w8/planner-readiness-gate.ts` (`W8-G`) and sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0`).

| §M21 / §M33 / §5 item | Disposition | Gate item id | Evidence & Notes |
|---|---|---|---|
| W3-F `selected-preparation-contract` fence green | `PASS` | `w3f-fence-green` | `selected-preparation-contract` (45/0/0), zero `preparation_id` leaks in `planner-api/src`. |
| Planner governance remains `LEGACY_AUTHORITY` | `PASS` | `planner-legacy-authority` | `governance-state.json` verified at `84a24fcb843b2454985ea85986082cf3a28a8f00` (`planner = LEGACY_AUTHORITY`, all `targetProvisioned = false`). |
| `W8-L` legacy golden unchanged since L commit | `PASS` | `w8l-golden-unchanged` | `w8l-integrity.json` + `w8-planner-legacy-golden` (19/0/0) + `w8-planner-call-inventory` (6/0/0). |
| `V020__provision_planner.sql` pinned before EV | `PASS` | `v020-frozen` | `v020-pin.json` matches `a5ab7853826e6d7b48c5ef17b6c8c17ce362c6d7f6427cbb1d6214c4f3dfdb3f` in `MigrationHistoryImmutabilityTest`. |
| Module + schema/role split (`platform-planner`, `V020`) | `PASS` | `module-schema-role-split` | `W8-A`: `PlannerArchTest`, `PlannerSchemaIT`, `PlannerPrivilegeIT`, `PlannerAppIT`, `PlannerDefaultBootIT`, `PlannerCompositionSeamBiteTest`. |
| Spring reactor suite (10 modules, 0 skipped) | `PASS` | `spring-planner-suite` | `spring-test`: 10 modules / 2513 tests (180 surefire + 168 failsafe XML, 0 skipped, 0 failures; `platform-planner` 129/0/0, `platform-app` 422/0/0). |
| Planner event/baseline/digest contracts (`W8-C`) | `PASS` | `planner-contracts` | `planner-program-day-state-changed-contract` (15/0/0), `planner-task-state-changed-contract` (19/0/0), `planner-baseline-snapshot` (12/0/0), `planner-row-digest` (8/0/0). |
| Baseline snapshot route & watermark (`W8-B`) | `PASS` | `baseline-snapshot-watermark` | `planner-legacy-values` (23/0/0), `planner-baseline-route` (24/0/0), `planner-baseline-ceiling` (14/0/0), `planner-baseline-caller-ceiling` (6/0/0), `planner-baseline.live-pg` (5/0/0), `planner-cutover` (6/0/0). |
| Producer facts emitted in transaction (`W8-P`) | `PASS` | `producer-facts-in-transaction` | `planner-fact-producer` (14/0/0), `planner-fact-legacy-values` (4/0/0), `planner-fact-write-path-scan` (4/0/0), `planner-fact-producer.live-pg` (3/0/0), `planner-day-source-producer` (28/0/0). |
| Platform backbone relay off by default (`W8-T`) | `PASS` | `platform-relay` | `platform-relay-config` (10/0/0), `platform-outbox-relay` (16/0/0), `platform-outbox-relay.live-pg` (7/0/0), `planner-day-source-relay` (10/0/0). |
| Java legacy ports (`W8-D`) | `PASS` | `java-legacy-ports` | `LegacyCorpusTest`, `LegacyGoldenReplayTest`, `CarryLedgerTest`, `PlannerRowDigestGoldenTest`, `BaselineRowStatesGoldenTest`. |
| Deterministic program output (`W8-Q`, `W8-D`, `W8-K` check 4) | `PASS` | `deterministic-program-output` | `q-corpus-check` + `planner-differential-corpus` (10/0/0) + `ProgramSliceV1Test` + `w8x/k-live-clean.json` check 4. |
| Decision replay (`carryInput`/`reconcileInput`, K check 5) | `PASS` | `decision-replay` | `w8x/k-live-clean.json` check 5 + `PlannerParityReconcilerTest`. |
| Active state migrated, `(preparation_id, date, task)` | `DONE_LOCAL` | `active-state-migrated` | `W8-E` (`PlannerBackfillIT`, `PlannerBackfillIntegrityTest`, `PlannerStoresIT`), `Wave8CompositionAppIT`, `w8x/k-live-clean.json` check 1; real learners / backfill belong to `W8-EXT-PROD-BACKFILL`. |
| Carryover parity in = out, before and after (`C19`) | `PASS` | `carryover-parity` | `W8-D`, `w8x/k-live-clean.json` check 2, `W8-X`. |
| Sealed-day history intact (`T7`, `W8-F`, `W8-K` check 3) | `PASS` | `sealed-history-intact` | `PlannerShadowConsumerIT`, `w8x/k-live-clean.json` check 3, `w8x/x-report.json`. |
| Sealed-day enforcement (`C7`, `T7`) | `CARVED_OUT` | `sealed-day-enforcement` | Legacy does not enforce sealed days; post-cutover enforcement is `NEEDS_HUMAN` under `W8-HUM-SEALED-DAY-POLICY`. |
| Shadow from `planner.*` facts (`W8-P`, `W8-T`, `W8-F`, `W8-X`) | `PASS` | `shadow-from-planner-facts` | `w8-planner-shadow-e2e` (5/0/0), `w8x/k-live-clean.json` `CLEAN`. |
| Composition off by default | `PASS` | `composition-off-by-default` | `PlannerDefaultBootIT`, `Wave8DefaultBootIT`, `platform-outbox-relay` disabled path. |
| Reconciliation & parity CLI (`W8-K`) | `PASS` | `reconciliation-parity-cli` | `w8-planner-reconciliation-independent` (9/0/0), `PlannerParityCliTest`, `PlannerParityCliIT`, `w8x/k-corrupted-mirror.json` `DRIFT`. |
| `W8-X` compared set = attributed set | `PASS` | `x-compared-is-attributed` | `x-report.json` (`backfill.completedCheckpoints = 3`, `compared = 3`, `NB1` + `IN1` parked `NOT_COMPARED`). |
| `read-api` learner-home non-interference | `PASS` | `learner-home-non-interference` | `w8-learner-home-unaffected` (1/0/0) + `w8-planner-shadow-e2e` control run. |
| Local writer fence drill (`W8-N`) | `PASS` | `writer-fence-drill` | `w8-planner-fence` (21/0/0). |
| Local carry-ledger census (`W8-N`) | `PASS` | `carry-ledger-census-local` | `w8-carry-ledger-census` (8/0/0). |
| Local rollback (§3.6) | `DONE_LOCAL` | `local-rollback` | Verified off-by-default flags + disabled relay; inert schema drop & §M36 fallback belong to `W8-EXT-CUTOVER`. |
| Carry-ledger informational counts (`restDayResets`, anomalies, post-seal) | `INFORMATIONAL` | `carry-ledger-informational` | `EV8` observed: `restDayResets = 4`, `legacyLedgerAnomalies = 1`, `postSealChanges = 4`, `restDayLinks = 15/15`; real-data census is `W8-EXT-LEDGER-CENSUS`. |
| Parked learners (`NO_BASELINE`, `INELIGIBLE`) | `INFORMATIONAL` | `parked-learners` | `EV8` observed: `NO_BASELINE = 1`, `INELIGIBLE = 1`, `LAGGING = 0`; disposition belongs to `W8-EXT-CUTOVER` / `W8-EXT-PROD-BACKFILL`. |
| Fixed program cycle after 2026-10-04 (`C4`) | `CARVED_OUT` | `program-cycle` | `NEEDS_HUMAN`: tracked under `W8-HUM-PROGRAM-CYCLE`. |
| Post-cutover task question totals (`D-W8-9`) | `CARVED_OUT` | `post-cutover-task-question-totals` | `W8-OWN-1` — post-cutover Spring Learning query. |
| `PreparationConceptPriority` | `CARVED_OUT` | `preparation-concept-priority` | `W8-OWN-2` (`D-W8-13`) — topic-keyed Planner while topic->concept mapping stays unsealed. |
| `Authoritative, commands routed` | `EXTERNAL` | `authoritative-commands-routed` | Deferred to `W8-EXT-CUTOVER` (§M8.1 forbids authority under `DEV_READY`). |
| `Cron slice moved` | `EXTERNAL` | `cron-slice-moved` | Deferred to `W8-EXT-CRON-MOVE` (D-W8-8: no Spring day-close worker before authority). |
| `planner-api retired` | `EXTERNAL` | `planner-api-retired` | Deferred to `W8-EXT-RETIRE` (§M27; read-only adapter first; no table/schema/credential deletion). |
| Deployed relay, backbone & shadow clean window | `EXTERNAL` | `deployed-shadow` | Deferred to `W8-EXT-DEPLOYED-SHADOW` (lag threshold TBD). |
| Backfill on real learners | `EXTERNAL` | `production-backfill` | Deferred to `W8-EXT-PROD-BACKFILL`. |
| Carry-ledger census on real data | `EXTERNAL` | `ledger-census-production` | Deferred to `W8-EXT-LEDGER-CENSUS`. |
| Baseline page size & latency at production volume | `EXTERNAL` | `snapshot-volume` | Deferred to `W8-EXT-SNAPSHOT-VOLUME`. |
| Writer fence on real DB + independent verification | `EXTERNAL` | `writer-fence-production` | Deferred to `W8-EXT-WRITER-FENCE` (§M35). |
| Backup & restore incl. schema `planner` & `planner_fact_stream` | `EXTERNAL` | `backup-restore` | Deferred to `W8-EXT-RESTORE`. |
| `platform-planner` caller, baseline credential & relay flag deployed | `EXTERNAL` | `service-identity` | Deferred to `W8-EXT-SERVICE-IDENTITY`. |
| Wave 8 gates plus `W8-X` in hosted CI | `EXTERNAL` | `hosted-ci` | Deferred to `W8-EXT-HOSTED-CI`. |

## Gate results (`EV8` and `W8-G` real run; local Windows mirror, PG17 — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV8`) | `npx tsx scripts/w8/collect-evidence.ts --live-pg-url <PG17 lane URL>` on clean mirror `C:/Projects/.kpss-gate` against live PG17 lane `127.0.0.1:54371`; 30/30 commands exit 0. |
| `evidenceCommit` | `84a24fcb843b2454985ea85986082cf3a28a8f00` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:/Projects/_evidence/w8/w8-evidence/evidence-index.json`, sha256 `8ad400e782c246232a64451171c81ed029dfadaa371be8f38374b988f6cd8258`, 412 entries (30 logs, 3 governance/pin/integrity JSONs, 180 surefire + 168 failsafe XML = 2513 Spring tests / 0 skipped / 0 failures, 28 vitest JSON = 352 tests / 0 skipped / 0 failures, 2 parity reports, 1 `w8x/x-report.json`). |
| `W8-G` gate JSON | Archived at `C:/Projects/_evidence/w8/w8-planner-readiness-gate.json`, sha256 `b794a2664069386ad58f058be7b59524940aa93e96f73827b89299ae5a788d15`: `verdict: PASS`, `identity.current: true`, `evidenceFindings: []`, 41/41 items evaluated (22 `PASS`, 2 `DONE_LOCAL`, 2 `INFORMATIONAL`, 4 `CARVED_OUT`, 11 `EXTERNAL`). |

## Governance metadata (changed by `W8-O` inside `W8-G` AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: updated `planner.notes` inside `migrationGovernance` to record `DEV_READY(8) is PASS, CLOSED (WAVE8_CLOSURE.md) as a local qualification only`, `LOCAL / DEV only`, `non-authoritative`, `carved out` (`W8-OWN-1`, `W8-OWN-2`, and the two open human policy items), `no stage is EXTERNAL_CERTIFIED`, while keeping `migrationState: "LEGACY_AUTHORITY"`.
- `src/test/architecture-boundaries.test.ts`: extended `keeps the Wave 2 / 3 / 5 / 6 / 7 / 8 / 11 governance notes truthful: local Spring / Node work exists, authority has not moved` with Wave `8` (`W8-OWN-3`, `["planner", 8]`).
- `src/lib/migration/contexts.ts`: header JSDoc comment note only (`planner.targetProvisioned` unchanged at `false`).

## Slice commits

| Slice | Commit | Scope |
|---|---|---|
| `W8-L` | pre-tail (`81dbbdfa`) | Legacy characterization golden & call inventory (unmodified since L commit) |
| `W8-Q` | pre-tail | Canonical program v1 resource & differential corpus (`--check`) |
| `W8-C` | pre-tail | Contracts & conformance goldens (`planner.program-day.state.changed`, `planner.task.state.changed`, `planner.get-planner-baseline`, `planner.row-digest`) |
| `W8-B` | `84a25d7f` | Baseline route, T4/T5 DDL, caller ceiling & legacy-values projection |
| `W8-A` | `e9f8c0d2` | `platform-planner` module, `V020__provision_planner.sql`, ports/stores & Spring registrations |
| `W8-D` | `396bdad9` | Java legacy Planner ports, `CarryLedger` & `PlannerRowDigest` |
| `W8-P` | `77b719d1` | `planner_fact_stream`, emitter & repository fact producers |
| `W8-E` | `78d467a8` | JDBC stores & `PlannerBackfill` |
| `W8-T` | `d0e903ff` | Platform relay (off by default) & governance allowance |
| `W8-H` | `83fe7328` | `platform-app` composition config, baseline client & backfill runner |
| `W8-F` | `7aec6e10` | Unwired shadow consumer & append-only sealed-day history |
| `W8-K` | `222a4baa` | Reconciliation, parity CLI (`Wave8CompositionPackagesNotEmptyTest`) & TS expected-state recomputation |
| `W8-N` | `dbfe469a` | Local writer fence drill & carry-ledger census |
| `W8-X` | `f0a606da` | Cross-runtime Planner shadow E2E harness |
| `W8-G` | `84a24fcb` | Evidence collector, `W8-G` readiness gate & `V020` pin |
| `W8-O` | pending | Closure docs, §4F deferred gates ledger, roadmap §M2.2/§M2.4/§M6/§M21/§M31/§M33 updates & 3 AST-masked governance entries |
