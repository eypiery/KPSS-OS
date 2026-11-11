# Wave 3 — DEV_READY Closure Record

Status date: 2026-11-11. Normative sources: `MIGRATION_ROADMAP.md` §M13 (Wave 3 — Exam Catalog / Curriculum
Registry / Preparation), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`), §M7 (dependency graph). This file records the
local qualification state of Wave 3 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the
normative text of `MIGRATION_ROADMAP.md`. Templates: the Wave 1 closure (`535f7a3`, `SPRING_FOUNDATION_BASELINE.md`)
and the Wave 4 closure (`WAVE4_REMAINING_PLAN.md` "Wave 4 DEV_READY closure").

> **Wave 3 status: `DEV_READY` — PARTIAL (2026-11-11).** NOT PASS, NOT CLOSED, and NOT `EXTERNAL_CERTIFIED(3)`.
>
> The three Spring contexts (Curriculum Registry, Exam Catalog, Preparation), their contracts, the KPSS v1
> publication path, the deterministic ids, the topic↔concept governance gate, the migrated-baseline Preparation
> logic, the selected-pointer read route (opt-in flag until `W3-OWN-4`), the BFF selection resolver, the legacy
> learner-state evidence routes, the curriculum snapshot exporter and the Core write guard are all built and tested
> locally. The BFF piece is a resolver only: it does not forward to any learner endpoint and nothing calls it yet
> (see item 2). Two §M13.5 exit-gate items are
> **local requirements that are not met** and are not deferrable under §M8.1 (they are not external / provider / CI
> evidence):
>
> 1. **`topic → concept` mapping "generated, reviewed, and validated"** — the governance gate exists (W3-E, V012:
>    proposal / review / seal tables and the seal check), but no reviewed KPSS mapping exists. It needs a human
>    review exercise (owner action `W3-OWN-2`) and a Knowledge Engine concept source (`ConceptCatalogView` has no
>    adapter — Wave 5 work). This cannot be simulated.
> 2. **"every learner has one migrated Preparation with a resolving selected pointer" and "the user-scoped →
>    Preparation adapter round-trips"** — the baseline and the selected pointer are proven in Spring (ITs against
>    stub owners), and the Node side can resolve the pointer against a stand-in Spring owner. But §M13.4 defines the
>    adapter as one that "resolves user_id → selected preparation_id **and forwards**", and the Node module
>    (`src/lib/preparation/selected-preparation.ts`) does NOT forward: its own header says it calls no learner
>    service, and no production module imports it (only tests). So the adapter half is **not met in Node**, not
>    merely unproven across runtimes. Two pieces of local work are missing: the forwarding wiring of at least one
>    user-scoped BFF learner endpoint through the adapter (`W3-N7`, not built), and the cross-runtime proof (`W3-N6`,
>    `src/test/w3-dev-ready-e2e.test.ts`: real Spring + real local Node owners + disposable learners → local
>    bootstrap → selected pointer → that forwarding endpoint round trip), which has **not been built or run**.
>
> Until both are met (item 1 additionally needs the owner decision `W3-OWN-1` on whether Wave 3 may close with the
> mapping carved out), Wave 3 may not be recorded as `DEV_READY — PASS`.

## Governance note — out-of-order closure

Wave 4 was recorded `DEV_READY — PASS, CLOSED` (`194d063`) without a `DEV_READY(3)` record. Under the §M8.1
progression rule, local Wave 4 work needed `DEV_READY(3) = PASS` first. This record does not repair that retroactively:
`DEV_READY(3)` is PARTIAL, so the Wave 4 closure rests on a prerequisite that is not yet closed. The owner must accept
or reject that state explicitly (`W3-OWN-3`). `WAVE5_KE_QB_PLAN.md` line 9 already requires `DEV_READY(3)` before
W5-A; with this record that prerequisite is **not satisfied**.

Also note: `WAVE5_KE_QB_PLAN.md` plans `V013__provision_knowledge_engine.sql` for W5-A. V013 is now taken by the
Wave 2 Account Lifecycle migration (`V013__account_lifecycle_status_events_and_deletion_request.sql`, see
`WAVE2_CLOSURE.md`); W5-A must use the next free version.

## Exit criteria (§M13)

| §M13 item | Class | Evidence |
|---|---|---|
| M13.1 target structures (ExamDefinition / ExamVersion sections, CurriculumVersion, many Preparations per user) | DONE_LOCAL | `3d2a543` vocabulary, `c4c71c1` (+`4e10697`) Curriculum Registry, `24f1e3c` Exam Catalog, `75c39ae` Preparation. Removing Core's `OWNER_USER_ID`, `program_phase` and topic keys belongs to W7 / W8 / W11, not Wave 3. |
| M13.2 KPSS `ExamVersion` + `CurriculumVersion v1` published and immutable | DONE_LOCAL | V009 / V010 triggers and grants; `CurriculumImportIT`, `ExamCatalogAppIT`, `MigrationHistoryImmutabilityTest`, `WaveThreePinConsistencyTest`. Working tree: `platform-app/.../bootstrap/LocalBootstrapCommand` runs curriculum publish → exam publish → baseline migration → all three reconcilers behind a flag, refused in production (`LocalBootstrapFenceTest`, PG17 `LocalBootstrapIT` run twice, same clean report). Publication in a real environment is `W3-EXT-PUBLICATION`. |
| M13.2 deterministic ids | DONE_LOCAL | `CurriculumIdentity`, `ExamCatalogIdentity`, `PreparationIdentity`. |
| M13.2 `legacy_topic_id → curriculum_topic_id` map | **NOT MET end to end (`W3-N6`)** (each part tested) · EXTERNAL (real ids) | Working tree: Node `scripts/export-curriculum-snapshot.ts` (local `DATABASE_URL` only, `src/test/w3-export-curriculum-snapshot.test.ts`); Spring `SnapshotLegacyCurriculumSource` + `CurriculumLegacyIdMap` (refuses a partial map; `SnapshotLegacyCurriculumSourceTest`). The two were not run against each other on one local database (part of the W3-N6 gap). Real provider ids: `W3-EXT-LEGACY-IDS`. |
| M13.2 node-for-node reconciliation | **NOT MET end to end (`W3-N6`)** (reconciler tested) · EXTERNAL (real tree) | Working tree: `CurriculumReconciler` now reconciles against the Core snapshot and detects missing, reordered and extra nodes, Core rows without a canonical key, and conflicting legacy ids; `src/test/w3-curriculum-drift.test.ts` pins the Spring topics JSON byte-identical to `docs/master-program` and the exam sections to `SUBJECTS_SEED` / `curriculum-data.ts`. The reconciler's Spring tests use a hand-built snapshot (`SnapshotLegacyCurriculumSourceTest` writes its own JSON); it has never reconciled a snapshot produced by the Node exporter, so cross-runtime format compatibility is unproven until `W3-N6`. Real-tree reconciliation: `W3-EXT-LEGACY-IDS`. |
| M13.3 topic ↔ concept mapping generated, reviewed, validated | **NOT MET** (governance DONE_LOCAL; mapping NEEDS_HUMAN) | `604d0d6` / V012 seal gate + review tables. No reviewed KPSS mapping; no KE concept adapter (Wave 5). Owner actions `W3-OWN-1`, `W3-OWN-2`. |
| M13.4 one migrated Preparation per learner with state + selected pointer resolves | **NOT MET locally end to end** (each runtime DONE_LOCAL) | `75c39ae`, `22de25f` baseline logic. Working tree: Node evidence routes `GET /v1/internal/{progress,planner,exams}/learner-state-evidence` (contract `migration.getLegacyLearnerStateEvidence` v1, caller `platform-preparation` only; `src/test/w3-learner-state-evidence.test.ts`); Spring `HttpLegacyLearnerSource` against a stub HTTP owner (`HttpLegacyLearnerSourceTest`, `LocalBootstrapIT`: no baseline for a learner without state, checkpoint resume). Missing: `W3-N6` cross-runtime run. Production backfill: `W3-EXT-BASELINE-BACKFILL`. |
| M13.4 user-scoped → Preparation adapter round-trips | **NOT MET** — Spring route DONE_LOCAL (opt-in); Node half NOT MET (resolution only, no forwarding, no call site) | Working tree: Spring `GET /v1/internal/preparation/selected` (`SelectedPreparationController`, BFF workload `core` + delegated user, exact-empty request, `NO_SELECTED_PREPARATION` → 404; `SelectedPreparationTransportIT`). Node `src/lib/preparation/selected-preparation.ts` behind `SELECTED_PREPARATION_ADAPTER=on` (`selected-preparation.test.ts`, `w3-selected-preparation-roundtrip.test.ts` against a stand-in owner) **only resolves the selection**: its header states it forwards no Preparation key to any learner service, and no module under `src/app` or `src/lib` imports `resolveSelectedPreparation` / `requireSelectedPreparation` (only tests do). §M13.4's "resolves user_id → selected preparation_id and forwards" therefore has no Node implementation; the forwarding wiring of at least one user-scoped BFF learner endpoint is `W3-N7`. Contract: `preparation.get-selected-preparation.v1.json` still declares `transport: NOT BOUND`. Binding it is a deliberate contract change (fences A1 in `preparation-baseline-fence.test.ts`, the W3-F `selected-preparation-contract.test.ts` checks and the hash pin in `migrated-baseline-preparation-contract.test.ts`) and waits for `W3-OWN-4`. So that the shipped code does not contradict an open decision, the Spring route is now off by default: it needs the Preparation datasource AND `kpss.platform.preparation.selected-route.enabled=true` (env `KPSS_PLATFORM_PREPARATION_SELECTED_ROUTE_ENABLED`); without the flag it is a plain 404 (`MigratedBaselinePreparationTransportIT`; annotation pinned by `PreparationTransportStructureTest` and fence A5). |
| M13.5 Core `subjects` / `topics` read-only | DONE_LOCAL (code guard) · EXTERNAL (database) | Working tree: `check-core-runtime-boundaries.ts` now flags writes to these tables outside `src/db/seed/**`: drizzle `.insert/.update/.delete` on the table imported by name, by alias or through a namespace import (`schema.topics`, `schema["topics"]`), and raw SQL that spells the table or interpolates the drizzle table object (`` sql`UPDATE ${topics} …` ``). `src/test/w3-curriculum-write-guard.test.ts` proves each form is caught. The namespace and interpolation forms were missed by the first version of the guard and were added after review. It is a static code guard: dynamic SQL built from runtime strings is not covered. Database-level read-only enforcement is production writer fencing: `W3-EXT-CORE-READONLY`. |
| M13.5 authority transfer | EXTERNAL | Production cutover; out of scope for `DEV_READY`. Governance metadata unchanged: `exam-catalog`, `curriculum-registry`, `preparation` stay `LEGACY_AUTHORITY` (notes refreshed in `check-core-runtime-boundaries.ts`; they state "DEV_READY(3) is PARTIAL (WAVE3_CLOSURE.md), not PASS"). |

## Gate results (local, `main` checkout on Windows, Docker running — not a provider / cloud / hosted-CI claim)

The gates ran on the working tree at `194d063` plus the uncommitted Wave 2 / Wave 3 gap-closure work (nothing
committed). See "Gate results" in `WAVE2_CLOSURE.md` — both waves share one run.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run -s typecheck` | PASS — exit 0, 0 errors |
| Lint | `npm run -s lint` | PASS — exit 0, 0 errors, 14 warnings (all pre-existing `no-unused-vars` in 8 files outside Waves 2 / 3) |
| Core-runtime boundaries | `npm run -s test:boundaries` | PASS — 1797 files scanned, no unexpected violations, 0 residual gaps (includes the new W3-N5 `subjects` / `topics` write guard) |
| Contracts | `npm run -s contracts:check` | PASS — every generated target present, current and orphan-free |
| Curriculum | `npm run -s curriculum:check` | PASS — up to date |
| Unit + cross-service e2e | `npx vitest run --reporter=dot` | PASS — 291 files passed, 1 skipped (292); 4278 tests passed, 26 skipped (4304); final run clean, no reruns. (The first run had 4 failures: 3 fences that encoded an absence the gap closure deliberately changes — fixed narrowly, see below — and 1 transport-timeout test, `progress-snapshot-client.test.ts` T18, which passed alone 45/45 and in the final full run.) |
| Spring verify (Testcontainers) | `node scripts/spring.mjs test` | PASS — BUILD SUCCESS, 7/7 modules, 1323 tests, 0 failures / errors / skips: foundation 106 + 69, Account Lifecycle 175 + 288, Curriculum Registry 124 + 81, Exam Catalog 31 + 24, Preparation 132 + 85, application 125 + 83 (unit + IT, 12:41 min) |

The skipped tests are the live-PostgreSQL lanes (they skip without their `TEST_*_DATABASE_URL`).

**Fences updated in this closure (each encoded an absence the gap closure deliberately changes; each was narrowed,
not removed, and new pins were added):**

- `packages/contracts/src/__tests__/account-lifecycle-contracts.test.ts` (W2-B): the "no account.* event producer"
  rule now exempts exactly `account/events/AccountEventOutboxStore.java` and `AccountEventRelays.java` (W2-S1), which
  must stay composition-absent (no Spring stereotype / bean / listener / scheduler / `@Import`) and may not be
  referenced from any other main-source file of any Spring module. Every other account file keeps the original rule;
  the controller and Supabase-admin rules are unchanged.
- `src/test/preparation-baseline-fence.test.ts` (A5): the controller list adds `SelectedPreparationController.java`
  (W3-S3) with pins: in `platform-app/.../app/preparation/`, exactly one `@GetMapping`, no write mapping, spells
  exactly the selected route, no create / select / baseline-migration vocabulary.
- `services/read-api/src/__tests__/scope-fence.test.ts`: the Flyway chain is now V001–V013; V013 is pinned by name
  (`V013__account_lifecycle_status_events_and_deletion_request.sql`) and may not mention a read-api / projection
  object, so the read-api still owns no Spring migration.

Fence changes made earlier by the build agents (to be reviewed with the commit): Spring
`PreparationTransportFenceTest`, `PreparationTransportStructureTest`, `MigratedBaselinePreparationTransportIT`,
`SelectedPreparationContractTest`, `Stage5CrossUserIsolationIT`, `AccountMaterializationTransportStructureTest`,
`MigrationHistoryImmutabilityTest`; Node `preparation-baseline-fence.test.ts` A4 and
`selected-preparation-contract.test.ts` (one-file exemptions for the BFF adapter).

**Review corrections (2026-11-11, after an independent review of this record; still working tree, nothing
committed):**

- M13.4 adapter: the Node half is reclassified **NOT MET** (resolution only, no forwarding, no call site), and the
  forwarding wiring is added as remaining local work `W3-N7`. The Spring selected route is now behind the default-off
  flag `kpss.platform.preparation.selected-route.enabled` (`@ConditionalOnBooleanProperty`, `matchIfMissing = false`)
  until `W3-OWN-4`. `MigratedBaselinePreparationTransportIT` now asserts the route is a 404 for GET and POST when
  Preparation is wired without the flag. Before, it asserted a 403 for the Read API workload with the route always on;
  that case is still covered with the flag on by `SelectedPreparationTransportIT`. The annotation is pinned by
  `PreparationTransportStructureTest` and fence A5. `SelectedPreparationTransportIT` and `LocalBootstrapIT` set the
  flag.
- M13.5 write guard: `auditCurriculumTableWrites` missed namespace imports (`schema.topics`) and drizzle table objects
  interpolated into raw SQL (`` sql`update ${topics} …` ``). Both are now caught, and new cases in
  `w3-curriculum-write-guard.test.ts` cover them plus their read and look-alike negatives.
- M13.2: the legacy-id map and node-for-node reconciliation rows say **NOT MET end to end (`W3-N6`)**, and
  `W3-EXT-LEGACY-IDS` local status is `IN_PROGRESS` (it was `PASS`).
- Governance notes: the four Wave 2 / Wave 3 notes now say "DEV_READY(n) is PARTIAL (WAVE{n}_CLOSURE.md), not PASS"
  instead of "no DEV_READY(n) is recorded". `architecture-boundaries.test.ts` now reads the status line of each
  closure record, requires the note to state that status, and forbids a DEV_READY PASS / CLOSED claim. Before, it
  required the old wording.
- Slice commits: `9fa102c` is no longer counted as a W3-F slice.

Re-run after these corrections (same checkout, same Windows host, Docker running; local only): typecheck PASS (exit
0); lint PASS (0 errors, the same 14 pre-existing warnings); `test:boundaries` PASS (1797 files, no unexpected
violations, 0 residual gaps); `contracts:check` PASS; `curriculum:check` PASS; `npx vitest run` PASS: 291 files
passed, 1 skipped; 4281 tests passed, 26 skipped. The first full run had 2 failures: the W4-A / W4-N out-of-band
`scripts/` writer inventories matched an uppercase SQL keyword in a new comment in `check-core-runtime-boundaries.ts`.
The comment was lowercased and those inventories are unchanged. `node scripts/spring.mjs test`: BUILD SUCCESS, 7/7
modules, 1324 tests, 0 failures / errors / skips (application 126 + 83; the other modules match the counts above),
20:42 min.

## Slice commits

| Slice | Commits |
|---|---|
| W3-A domain vocabulary | `3d2a543` |
| W3-B Curriculum Registry foundation | `c4c71c1`, `4e10697` |
| W3-C Exam Catalog foundation | `24f1e3c` |
| W3-D Preparation foundation | `75c39ae` |
| W3-E topic↔concept governance | `604d0d6` |
| W3-F selected-Preparation contract | `d2ecaca`, `1f03677` |
| Gap closure (Spring S1–S4, Node N1–N5) | working tree at this record (not committed) |

Not a slice: `9fa102c` is a maintenance repair of the W2-B `PlatformApplication` `@Import` membership test, which had
gone red after W3-B. Its message says it is "not a Wave-3 slice and no architecture or migration progress", so it is
not counted as Wave 3 evidence.

## Owner actions (NEEDS_HUMAN — not done, not simulated)

| Id | Action |
|---|---|
| `W3-OWN-1` | Decide whether `DEV_READY(3)` may close with the topic↔concept mapping carved out. If yes, it stays deferred and blocks Wave 7 local re-keying (§M13.3 "validated before Wave 7"). |
| `W3-OWN-2` | Run the reviewed topic→concept mapping exercise (proposals, review decisions, approval records, seal). Requires the Wave 5 KE concept source first. |
| `W3-OWN-3` | Accept or reject the out-of-order state: Wave 4 closed `DEV_READY` while `DEV_READY(3)` is PARTIAL. |
| `W3-OWN-4` | Approve binding the selected-Preparation contract transport (contract change + fence updates), or keep it `NOT BOUND` until a later slice. Until decided, the Spring route ships behind the default-off flag `kpss.platform.preparation.selected-route.enabled`, so "keep it `NOT BOUND`" is consistent with what runs by default. |

## Remaining local work before `DEV_READY(3) — PASS`

- `W3-N7`: forwarding wiring for §M13.4. At least one user-scoped BFF learner endpoint must resolve the user's
  selected Preparation through `src/lib/preparation/selected-preparation.ts` and forward it, so the adapter has a real
  call site. This has to be designed against the M19/M20 fence, under which learner calls stay user-scoped: it may
  need an owner decision on which endpoint and what is forwarded. Not built.
- `W3-N6`: `src/test/w3-dev-ready-e2e.test.ts` — real Spring (local bootstrap + `HttpLegacyLearnerSource` + selected
  route with its opt-in flag) against the real local Node evidence routes with disposable learners; assert exactly one
  baseline per learner with state, none without, the selected pointer resolves, and the `W3-N7` forwarding endpoint
  round-trips through the adapter. Include the exporter → `SnapshotLegacyCurriculumSource` → legacy-id map →
  reconciler path on the same disposable database (this closes the M13.2 map and reconciliation rows and moves
  `W3-EXT-LEGACY-IDS` local status from `IN_PROGRESS` to `PASS`).
- The topic↔concept mapping (after `W3-OWN-1` / `W3-OWN-2`), or the owner's explicit carve-out.

## What is NOT certified (`EXTERNAL_CERTIFIED(3)`)

`DEFERRED_EXTERNAL_GATES.md` §4B: `W3-EXT-PUBLICATION`, `W3-EXT-LEGACY-IDS`, `W3-EXT-BASELINE-BACKFILL`,
`W3-EXT-CORE-READONLY`, `W3-EXT-HOSTED-CI`. Each is `blockingForDevelopment: NO` and `blockingForProductionCutover:
YES`. Nothing in this record is, or may be read as, external evidence.
