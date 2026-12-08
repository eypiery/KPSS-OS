# Wave 3 — DEV_READY Closure Record

Status date: 2026-11-11. Normative sources: `MIGRATION_ROADMAP.md` §M13 (Wave 3 — Exam Catalog / Curriculum
Registry / Preparation), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`), §M7 (dependency graph). This file records the
local qualification state of Wave 3 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the
normative text of `MIGRATION_ROADMAP.md`. Templates: the Wave 1 closure (`535f7a3`, `SPRING_FOUNDATION_BASELINE.md`)
and the Wave 4 closure (`WAVE4_REMAINING_PLAN.md` "Wave 4 DEV_READY closure").

> **Wave 3 status: `DEV_READY` — PASS, CLOSED (2026-11-11), topic↔concept mapping carved out by `W3-OWN-1`.** A
> local / hermetic qualification only, NOT `EXTERNAL_CERTIFIED(3)`: every gate in `DEFERRED_EXTERNAL_GATES.md` §4B
> stays `DEFERRED`, and "CLOSED" here is the local `DEV_READY` closure only. No authority has moved; Exam Catalog,
> Curriculum Registry and Preparation stay `LEGACY_AUTHORITY`.
>
> **Re-scope note (Wave 7 W7-O, D-W7-3 / C15):** The later-wave `W3-OWN-5` BFF `preparation_id` forwarding
> obligation did not trigger in Wave 7 because topic→concept re-keying stayed carved out (`W7-OWN-1`, C13) and
> `progress-api` remains user-scoped under the W3-F fence while `LEGACY_AUTHORITY`. In Wave 7 `preparation_id` is
> attributed in-process inside Spring Learning only (T8); BFF key forwarding moves to `W7-EXT-CUTOVER`
> (`DEFERRED_EXTERNAL_GATES.md` §4E, `WAVE7_CLOSURE.md`), and `W3-OWN-5` / the W3-F fence remain unchanged.
>
> **What changed from PARTIAL:** the §M13.4 exit item "user-scoped → Preparation adapter round-trips" was
> PENDING_REVIEW because what is built forwards no key: it is a scope binding (the LearnerHome read model is served
> only when its `preparationId` equals Spring's selection, otherwise the user-scoped fallback), and every Progress /
> Planner / Exams / Analytics call stays user-scoped. `W3-OWN-5` (decided 2026-11-11 by delegated owner authority)
> ACCEPTS that reading: §M13.4's user-scoped → Preparation compatibility is satisfied locally by the selected-Preparation
> route plus the BFF adapter binding the preparation scope of LearnerHome, because no learner service accepts a
> Preparation key until M19 / M20. Forwarding the key to the learner services is a **later-wave obligation** (Wave 7,
> recorded here and in `DEFERRED_EXTERNAL_GATES.md` §4B). The row is DONE_LOCAL with that scope note, so under
> `W3-OWN-1` the status is PASS, CLOSED.
>
> The topic↔concept mapping is CARVED OUT by the delegated decision `W3-OWN-1` ("DEV_READY(3) closes with the
> topic↔concept mapping carved out"). The carved-out mapping stays deferred. It **blocks Wave 7 local re-keying**
> (§M13.3 "validated before Wave 7") and remains a human owner task once the Wave 5 Knowledge Engine concept source
> exists (`W3-OWN-2`, a human review exercise that is never simulated).
>
> The other gaps of the earlier PARTIAL record are closed:
>
> - **§M13.4 transport** — the selected-Preparation contract transport is BOUND (`W3-OWN-4`) and the Spring route is on
>   by default. The BFF adapter has a production call site (`W3-N7`), but it stays behind the
>   `SELECTED_PREPARATION_ADAPTER` flag, which is **off by default** (only the literal `on` enables it). With the flag
>   unset the dashboard serves the read model unchanged (outcome `unscoped`) and makes no owner call. All §M13.4 adapter
>   evidence below runs with the flag forced on.
> - **§M13.4 baseline + selected pointer, §M13.2 legacy-id map + node-for-node reconciliation** — proven across
>   runtimes by `WaveThreeCrossRuntimeE2EIT` (`W3-N6`): real Spring against the real Node owner HTTP apps (whose
>   databases are embedded PGlite, not the suite's PostgreSQL 17), the real Node exporter and the real BFF adapter.
>
> The out-of-order Wave 4 closure is accepted, local and non-authoritative only (`W3-OWN-3`).

## Delegated owner decisions (decided 2026-11-11 by delegated owner authority)

| Id | Decision | Effect |
|---|---|---|
| `W3-OWN-1` | `DEV_READY(3)` closes with the topic↔concept mapping CARVED OUT. The mapping stays deferred, blocks Wave 7 local re-keying (§M13.3 "validated before Wave 7"), and becomes an owner / human task once the Wave 5 KE concept source exists. **Decided 2026-11-11 by delegated owner authority.** | The M13.3 row below is `CARVED OUT`. Any Wave 7 local slice that re-keys learner state from topics to concepts must first have a sealed, reviewed mapping (V012 seal gate). |
| `W3-OWN-2` | Unchanged: the reviewed topic→concept mapping is a human review exercise (proposals, review decisions, approval records, seal) after the Wave 5 concept source exists. Never simulated. | Still open (NEEDS_HUMAN), after Wave 5. |
| `W3-OWN-3` | The out-of-order Wave 4 closure is ACCEPTED (local, non-authoritative only). **Decided 2026-11-11 by delegated owner authority.** | The governance note below is resolved. Wave 4 stays `DEV_READY — PASS, CLOSED`, local only. |
| `W3-OWN-5` | ACCEPTED: §M13.4's user-scoped → Preparation compatibility is satisfied locally by the selected-Preparation route + the BFF adapter binding the preparation scope of LearnerHome. No learner service accepts a Preparation key until M19 / M20; forwarding the key to them is a later-wave obligation. **Decided 2026-11-11 by delegated owner authority.** | The M13.4 adapter row below is DONE_LOCAL with that scope note; with `W3-OWN-1` the wave status is PASS, CLOSED. The later-wave obligation (BFF forwards the selected `preparation_id` once the Wave 7 learner endpoints accept it; Wave 7 may not close without it) is recorded under "Adapter scope" and in `DEFERRED_EXTERNAL_GATES.md` §4B. Nothing is built or relaxed by this decision: the BFF adapter flag stays off by default and every learner call stays user-scoped. |
| `W3-OWN-4` | BIND the selected-Preparation contract transport: contract change + generated code + fence updates; the Spring route enabled by default; still only for caller `core` + the delegated user. **Decided 2026-11-11 by delegated owner authority.** | `contracts/schema/queries/preparation.get-selected-preparation.v1.json` binds `GET /v1/internal/preparation/selected` (BFF workload `core` + the delegated user's own token, exact-empty request, `NO_SELECTED_PREPARATION` → NOT_FOUND); generated code regenerated (`contracts:check` current). `SelectedPreparationController` is `@ConditionalOnBooleanProperty(..., matchIfMissing = true)`: on whenever the Preparation datasource is wired; `kpss.platform.preparation.selected-route.enabled=false` is now only a kill switch (`SelectedPreparationKillSwitchIT`). Fences changed by this decision, several of them relaxed (listed in `WAVE2_CLOSURE.md` "Fences and pins changed in this round"): A1 (bound-transport allowlist gains the contract) and A5 (reversed: now requires `matchIfMissing = true`) in `preparation-baseline-fence.test.ts`; the former "transport NOT BOUND" checks and the hash pin in `selected-preparation-contract.test.ts` / `migrated-baseline-preparation-contract.test.ts` and Spring `PreparationTransportStructureTest`, `SelectedPreparationContractTest`, `MigratedBaselinePreparationContractTest` now pin the one bound GET. Extended: the BFF check in `selected-preparation-contract.test.ts` pins exactly one BFF consumer (`dashboard-data.ts` via `learner-home-scope.ts`) by import graph. The BFF adapter flag `SELECTED_PREPARATION_ADAPTER` is not part of this decision and stays off by default. |

## Governance note — out-of-order closure (resolved)

Wave 4 was recorded `DEV_READY — PASS, CLOSED` (`194d063`) before any `DEV_READY(3)` record existed, against the §M8.1
progression rule. The owner accepted that state on 2026-11-11 (`W3-OWN-3`, delegated authority), for local,
non-authoritative work only. `DEV_READY(3)` is now PASS, CLOSED (2026-11-11, `W3-OWN-5` + `W3-OWN-1`), so the
prerequisite in `WAVE5_KE_QB_PLAN.md` line 9 ("`DEV_READY(3)` before W5-A") is satisfied locally.

`WAVE5_KE_QB_PLAN.md` plans `V013__provision_knowledge_engine.sql` for W5-A. V013, V014 and V015 are taken by the
Wave 2 Account Lifecycle migrations (`V013__account_lifecycle_status_events_and_deletion_request.sql`,
`V014__account_lifecycle_transition_matrix_and_restrictions.sql`, `V015__account_lifecycle_deletion_grace_window.sql`);
W5-A must use the next free version (V016).

## Exit criteria (§M13)

| §M13 item | Class | Evidence |
|---|---|---|
| M13.1 target structures (ExamDefinition / ExamVersion sections, CurriculumVersion, many Preparations per user) | DONE_LOCAL | `3d2a543` vocabulary, `c4c71c1` (+`4e10697`) Curriculum Registry, `24f1e3c` Exam Catalog, `75c39ae` Preparation. Removing Core's `OWNER_USER_ID`, `program_phase` and topic keys belongs to W7 / W8 / W11, not Wave 3. |
| M13.2 KPSS `ExamVersion` + `CurriculumVersion v1` published and immutable | DONE_LOCAL · EXTERNAL (deployed publication) | V009 / V010 triggers and grants; `CurriculumImportIT`, `ExamCatalogAppIT`, `MigrationHistoryImmutabilityTest`, `WaveThreePinConsistencyTest`; `LocalBootstrapCommand` (`LocalBootstrapFenceTest`, `LocalBootstrapIT`); `WaveThreeCrossRuntimeE2EIT` (published from the Node-exported Core snapshot, second run publishes nothing). Deployed publication: `W3-EXT-PUBLICATION`. |
| M13.2 deterministic ids | DONE_LOCAL | `CurriculumIdentity`, `ExamCatalogIdentity`, `PreparationIdentity`. |
| M13.2 `legacy_topic_id → curriculum_topic_id` map | DONE_LOCAL (end to end, `W3-N6`) · EXTERNAL (real provider ids) | `WaveThreeCrossRuntimeE2EIT`: a local Core database (every Core migration, catalogue rows from `SUBJECTS_SEED` and `@kpss/curriculum`, random `gen_random_uuid()` ids) → the real exporter CLI `scripts/export-curriculum-snapshot.ts` → `SnapshotLegacyCurriculumSource` → `CurriculumLegacyIdMap`. Every published `curriculum_topic.legacy_topic_id` / `curriculum_subject.legacy_subject_id` equals the Core row ids the exporter read (sets compared exactly); `legacyTopicIdsMapped` equals the Core topic count; zero unresolved rows. Unit level unchanged: `w3-export-curriculum-snapshot.test.ts`, `SnapshotLegacyCurriculumSourceTest`. Real provider ids: `W3-EXT-LEGACY-IDS`. |
| M13.2 node-for-node reconciliation | DONE_LOCAL (end to end, `W3-N6`) · EXTERNAL (real tree) | `WaveThreeCrossRuntimeE2EIT`: the bootstrap reconciles the published CurriculumVersion against the Node-exported snapshot, `isNodeForNodeMatch()` true, report CLEAN with curriculum source `core-snapshot`. This closes the earlier "format compatibility unproven" caveat. Drift pin `w3-curriculum-drift.test.ts` unchanged. Real-tree reconciliation: `W3-EXT-LEGACY-IDS`. |
| M13.3 topic ↔ concept mapping generated, reviewed, validated | **CARVED OUT** (`W3-OWN-1`) · governance DONE_LOCAL · mapping NEEDS_HUMAN (`W3-OWN-2`) | `604d0d6` / V012 seal gate + review tables. No reviewed KPSS mapping; no KE concept adapter (Wave 5). Blocks Wave 7 local re-keying. |
| M13.4 one migrated Preparation per learner with state + selected pointer resolves | DONE_LOCAL (end to end, `W3-N6`) · EXTERNAL (real learners) | `WaveThreeCrossRuntimeE2EIT`: Spring's `HttpLegacyLearnerSource` reads the REAL `GET /v1/internal/{progress,planner,exams}/learner-state-evidence` routes of the real progress-api / planner-api / exams-api HTTP apps (each owner's evidence source is observed to be read). Those three owners run on **embedded PGlite** (`createTest*Database()`), not on the suite's PostgreSQL 17, so the evidence-route SQL is not exercised on real PostgreSQL through postgres.js in this proof (the Wave 2 proof found exactly such a driver difference, `WAVE2_CLOSURE.md` "Gap 3"); the owners' live-PostgreSQL lanes exist but skip without their `TEST_*_DATABASE_URL`. Five disposable learners whose rows are spread over the three owners (first nibbles chosen so uuid order is non-trivial; one learner in all three owners) get exactly one `migration_baseline` Preparation each, with the deterministic id; an account without state gets none; the Preparation reconciliation is exact (5 / 5); a second bootstrap creates nothing. Earlier per-runtime evidence unchanged: `w3-learner-state-evidence.test.ts`, `HttpLegacyLearnerSourceTest`, `LocalBootstrapIT` (checkpoint resume). Production backfill: `W3-EXT-BASELINE-BACKFILL`. |
| M13.4 user-scoped → Preparation adapter round-trips | DONE_LOCAL (`W3-OWN-5`, scope binding) · later-wave obligation (key forwarding, Wave 7 / M19–M20) · EXTERNAL (real Next.js runtime) | Scope note (`W3-OWN-5`, decided 2026-11-11 by delegated owner authority): the Wave 3 compatibility is the selected-Preparation route plus the BFF adapter binding the preparation scope of LearnerHome; no learner service accepts a Preparation key until M19 / M20, so nothing is forwarded to them, and forwarding is a Wave 7 obligation ("Adapter scope" below). Spring route bound and on by default (`W3-OWN-4`); the BFF adapter is behind `SELECTED_PREPARATION_ADAPTER`, **off by default**, and everything below runs with it forced on. Call site (`W3-N7`): `src/lib/preparation/learner-home-scope.ts`, used by `src/app/(app)/dashboard-data.ts` for the LearnerHome read model (every routed tile and the background comparison). Cross-runtime (`W3-N6`): for every learner the REAL Node adapter (`createSelectedPreparationAdapter`, flag on, real `fetch`) makes exactly one exact-empty GET of the bound Spring route as caller `core` with the session user's own token, gets a body that passes the Node contract guard, resolves the learner's migrated baseline, and the REAL scope binding (`readScopedLearnerHome`) serves the read model scoped to it (`match`). Fail-closed against the real route: stateless account → typed `NO_SELECTED_PREPARATION` → `no_selection`; read model scoped to another Preparation → `mismatch`; another user's token → `user_mismatch`; wrong workload credential → `auth_refused`; no credential → no call. In-BFF wiring with the dashboard module: `src/test/w3n7-preparation-forwarding.test.ts`, `learner-home-scope.test.ts`. Limits of this evidence: the cross-runtime run builds the LearnerHome read model itself (it does not run the real read-api or load the dashboard module), and the three Node owners run on embedded PGlite. See "Adapter scope" below. Real Next.js runtime: `W3-EXT-BASELINE-BACKFILL`. |
| M13.5 Core `subjects` / `topics` read-only | DONE_LOCAL (code guard) · EXTERNAL (database) | `check-core-runtime-boundaries.ts` flags writes outside `src/db/seed/**` (named, aliased, namespace imports; raw SQL naming or interpolating the table); `src/test/w3-curriculum-write-guard.test.ts`. Static guard only; database-level enforcement: `W3-EXT-CORE-READONLY`. |
| M13.5 authority transfer | EXTERNAL | Production cutover; out of scope for `DEV_READY`. Governance metadata: `exam-catalog`, `curriculum-registry`, `preparation` stay `LEGACY_AUTHORITY`; their notes in `check-core-runtime-boundaries.ts` state "DEV_READY(3) is PASS, CLOSED (WAVE3_CLOSURE.md) as a local qualification only" and all three name the carve-out (the Preparation note also names the default-off BFF flag, `W3-OWN-5` and the Wave 7 forwarding obligation), pinned by `src/test/architecture-boundaries.test.ts` (PASS allowed only while this table holds no "NOT MET" or "PENDING_REVIEW" row; CLOSED only on top of PASS and only while the `W3-OWN-5` row is recorded as decided; a carve-out named in the status line must be named by every Wave 3 note). |

### Adapter scope (§M13.4) — ACCEPTED (`W3-OWN-5`, decided 2026-11-11 by delegated owner authority)

§M13.4 asks for an adapter that "resolves `user_id → selected preparation_id` and forwards" (its flowchart: an
"adapter that injects the migrated preparation_id"). Today no Progress, Planner, Exams or Analytics contract or service
accepts a Preparation key (fences A2 / A3 in `preparation-baseline-fence.test.ts`). Learner state is attached to a
`preparation_id` only by the Learning re-keying (M19 / M20, Wave 7).

What is built is therefore a **scope binding, not key injection**: the only BFF learner read that knows a Preparation
(LearnerHome, whose response names its `preparationId`) is served only when that id equals the Spring owner's
selection, and fails closed to the user-scoped fallback otherwise. Nothing is forwarded to a learner service.

This is a re-reading of the requirement, and the roadmap text argues against it as much as for it: the §M13.4
rollback row says "drop the migrated Preparation rows + the adapter; learner APIs revert to user-scoped", which
presumes the adapter made them Preparation-scoped first. (An earlier version of this section paraphrased that row as
"learner APIs stay user-scoped until Learning cuts over"; that paraphrase was wrong.) No delegated decision covers the
re-reading: `W3-OWN-4` binds the Spring transport only.

`W3-OWN-5` (decided 2026-11-11 by delegated owner authority) answers it: the scope binding is ACCEPTED as the Wave 3
adapter. §M13.4's user-scoped → Preparation compatibility is satisfied locally by the selected-Preparation route plus
the BFF adapter binding the preparation scope of LearnerHome; the row is DONE_LOCAL with that scope note.

**Later-wave obligation (recorded by `W3-OWN-5`).** Key injection follows with Wave 7: once the Learning re-keying
(M19 / M20) makes the Progress / Planner / Exams / Analytics endpoints accept a Preparation key, the BFF must forward
the selected `preparation_id` to them ("resolves and forwards"), and the §M13.4 rollback row ("learner APIs revert to
user-scoped") applies from then on. Wave 7 may not close without it. Until then every learner call stays user-scoped.
The acceptance does not change any code or fence: the BFF adapter flag `SELECTED_PREPARATION_ADAPTER` stays off by
default, and the evidence limits listed in the M13.4 row (PGlite owners, test-built read model) stand.

### W3-N6 — how it runs

`services/spring-platform/platform-app/src/test/java/dev/kpssos/platform/app/it/WaveThreeCrossRuntimeE2EIT.java`
(5 tests, Testcontainers PostgreSQL 17, part of `node scripts/spring.mjs test`). The Node half runs as child
processes (`src/test/__tests__/cross-runtime/w3-n6-node-driver.ts`, steps `snapshot` and `serve`, through
`CrossRuntimeNode`). The full Spring application context (Curriculum Registry + Exam Catalog + Preparation + LOCAL
bootstrap, non-production environment) boots against the Node owners. No property enables the selected route, so the
run also proves the W3-OWN-4 default. The Node owners (progress-api, planner-api, exams-api) are their real HTTP apps
over their real schemas, but on **embedded PGlite** (`createTest*Database()` without a `TEST_*_DATABASE_URL`), not on
the Testcontainers PostgreSQL 17; only the `snapshot` step (Core migrations + exporter) uses PostgreSQL 17. The BFF
adapter in the child process runs with `SELECTED_PREPARATION_ADAPTER=on` forced by the driver; the default is off. Placement is a Spring IT for the same reason as the Wave 2 proof: neither
runtime may import the other, and Spring needs the Testcontainers database.

Supplied by the test, not by a runtime: the BFF session (user id and that user's own access token, minted by the
suite's test JWKS; Supabase issues it in production) and the LearnerHome read model (contract-valid, the test chooses
its `preparationId`). The real read-api worker is not part of this run, and the dashboard module is not loaded in the
child process (it needs a Next request scope); its wiring onto the same `readScopedLearnerHome` is proven by
`w3n7-preparation-forwarding.test.ts`.

## Gate results (local, `main` checkout on Windows, Docker running — not a provider / cloud / hosted-CI claim)

See "Gate results" in `WAVE2_CLOSURE.md`: both waves share one run.

## Slice commits

| Slice | Commits |
|---|---|
| W3-A domain vocabulary | `3d2a543` |
| W3-B Curriculum Registry foundation | `c4c71c1`, `4e10697` |
| W3-C Exam Catalog foundation | `24f1e3c` |
| W3-D Preparation foundation | `75c39ae` |
| W3-E topic↔concept governance | `604d0d6` |
| W3-F selected-Preparation contract | `d2ecaca`, `1f03677` |
| Gap closure (Spring S1–S4, Node N1–N5) | `97336e9`, `ed6ee53`, record `0a8ee17` |
| W3-OWN-4 binding, W3-N7 forwarding, W3-N6 cross-runtime proof | working tree at this record (not committed) |
| W3-OWN-5 acceptance (records only, no code) | working tree at this record (not committed) |

Not a slice: `9fa102c` is a maintenance repair of the W2-B `PlatformApplication` `@Import` membership test.

## Owner actions

| Id | Action | State |
|---|---|---|
| `W3-OWN-1` | May `DEV_READY(3)` close with the topic↔concept mapping carved out? | **Decided 2026-11-11 by delegated owner authority:** yes; the mapping blocks Wave 7 local re-keying. |
| `W3-OWN-2` | Run the reviewed topic→concept mapping exercise. | **Open (NEEDS_HUMAN)**, a human owner task after the Wave 5 KE concept source exists; it blocks Wave 7 local re-keying. Never simulated. |
| `W3-OWN-3` | Accept or reject the out-of-order Wave 4 closure. | **Decided 2026-11-11 by delegated owner authority:** accepted (local, non-authoritative only). |
| `W3-OWN-4` | Bind the selected-Preparation contract transport. | **Decided 2026-11-11 by delegated owner authority:** bound; Spring route on by default (the BFF adapter flag stays off by default). |
| `W3-OWN-5` | Accept or reject the §M13.4 scope-binding reading ("Adapter scope"): is the LearnerHome scope binding the Wave 3 user-scoped → Preparation adapter, with key injection deferred to Wave 7? | **Decided 2026-11-11 by delegated owner authority:** ACCEPTED. The M13.4 row is DONE_LOCAL with the scope note; key forwarding is a Wave 7 obligation; `DEV_READY(3)` is PASS, CLOSED with the mapping carved out. |

## Remaining work

- Nothing blocks `DEV_READY(3)` — PASS, CLOSED any more.
- `W3-OWN-2` (human owner task, after Wave 5), required before Wave 7 local re-keying (carved out by `W3-OWN-1`).
- The Wave 7 obligation recorded by `W3-OWN-5`: forward the selected `preparation_id` to the learner services once
  M19 / M20 let them accept it.
- An independent review of the W3-OWN-4 binding, the W3-N7 wiring and the cross-runtime tests.
- Everything external in `DEFERRED_EXTERNAL_GATES.md` §4B.

## What is NOT certified (`EXTERNAL_CERTIFIED(3)`)

`DEFERRED_EXTERNAL_GATES.md` §4B: `W3-EXT-PUBLICATION`, `W3-EXT-LEGACY-IDS`, `W3-EXT-BASELINE-BACKFILL`,
`W3-EXT-CORE-READONLY`, `W3-EXT-HOSTED-CI`. Each is `blockingForDevelopment: NO` and `blockingForProductionCutover:
YES`. Nothing in this record is, or may be read as, external evidence.

## History

The first record of 2026-11-11 (`0a8ee17`) was `DEV_READY — PARTIAL`: the topic↔concept mapping was not met, the
Node adapter only resolved the selection with no call site (`W3-N7`), the cross-runtime proof `W3-N6` was not built,
the selected route was behind a default-off flag pending `W3-OWN-4`, and `W3-EXT-LEGACY-IDS` was `IN_PROGRESS`. Its
review corrections (default-off flag, write-guard namespace / interpolation forms, NOT MET reclassifications, notes
wording) are superseded by this record where they conflict; the write-guard additions stand.

A second version of this record (same day, uncommitted) stated `DEV_READY — PASS, CLOSED`. Review found that the
§M13.4 adapter row rested on an unapproved re-reading of "resolves and forwards" (and misquoted the rollback row), that
the record did not say the BFF adapter flag is off by default or that the W3-N6 Node owners run on embedded PGlite,
and that "fences updated, not loosened" hid relaxed pins. A third version corrected those points: the adapter row was
PENDING_REVIEW (`W3-OWN-5`, then open), so the status was PARTIAL.

This version (same day, uncommitted) records `W3-OWN-5` as decided 2026-11-11 by delegated owner authority (the
scope-binding reading ACCEPTED, key forwarding a Wave 7 obligation). The M13.4 row moves from PENDING_REVIEW to
DONE_LOCAL with the scope note, and the status becomes PASS, CLOSED with the mapping carved out by `W3-OWN-1`. No Wave 3
code changed for this; the gate run is the shared one in `WAVE2_CLOSURE.md`.
