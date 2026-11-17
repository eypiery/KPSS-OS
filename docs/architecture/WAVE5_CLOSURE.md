# Wave 5 — DEV_READY Closure Record

Status date: 2026-11-13. Normative sources: `MIGRATION_ROADMAP.md` §M15 (Wave 5 — Knowledge Engine / Question Bank
Authoring, in particular the §M15.4 "Wave 5 bootstrap/shadow exit"), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`), §M7
(dependency graph). Execution sources: `WAVE5_KE_QB_PLAN.md` (§5 "`DEV_READY(5)` exit"), `WAVE5_EXECUTION_BRIEF.md`
(corrections C1–C21, decisions T1–T9 and D1–D6, §7 window decisions W1-1 … W7-5) and `WAVE6_EXECUTION_BRIEF.md` (§1
C1–C26, §4 W5-O, D-W6-14). This file records the local qualification state of Wave 5 only; it adds no new rule and
changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`. Templates:
`WAVE2_CLOSURE.md` and `WAVE3_CLOSURE.md`. Repository state recorded: `main` at `970f06c` (Wave 5 code complete and
pushed; the last code commits are `4269aca` W5-I and `074535d` W5-W2).

> **Wave 5 status: `DEV_READY` — PASS, CLOSED (2026-11-13).** A local / hermetic qualification only, NOT
> `EXTERNAL_CERTIFIED(5)`: every gate in `DEFERRED_EXTERNAL_GATES.md` §4C stays `DEFERRED`, and "CLOSED" here is the
> local `DEV_READY` closure only. CLOSED by the closure approval `W5-OWN-1` (decided 2026-11-13 by delegated owner
> authority, D-W6-14). No authority has moved: Core KE (schema `public`) stays the only Knowledge Engine writer,
> Knowledge Engine and Question Bank stay `LEGACY_AUTHORITY`, every Spring KE / QB bean is off by default, and no learner
> path reads Spring.
>
> **Gate evidence (Wave 6 brief Gate 0 step 1, C18).** The cross-runtime W5-I e2e
> `src/test/w5-ke-shadow-e2e.test.ts` ran **unskipped** in the W7 window gate (5/5 passed, including "the unwired shadow
> consumer drains every fact and the operator parity report over the full corpus is CLEAN") and again alone (5/5), with
> Docker up and the KE classpath record present (`WAVE5_EXECUTION_BRIEF.md` §7 **W7-5**, recorded in commit `970f06c`;
> the code under test is `4269aca` + `074535d`). That is the §M15.4 "Spring KE shadowing with publication output
> parity" evidence. A skipped run of that file is never gate evidence (C18, W7-1). `DEV_READY(5)` is therefore recorded
> as PASS, not PARTIAL; the Gate 0 PARTIAL path of the Wave 6 brief (§3.1, W6-O flip) is not needed.
>
> **Out of scope, still blocked:** the §M15.4 authoring-**authority** cutover (Core KE read-only, Spring KE
> authoritative, writer fencing, `profiles.ke_role` → Spring grant, retirement). It is not an exit-table row; see "Out of
> DEV_READY(5) scope" below. It stays blocked on the Wave 6 serving-readiness gate, `EXTERNAL_CERTIFIED(5)` and the Java
> port of the KE validation engine.

## Delegated owner decisions

| Id | Decision | Effect |
|---|---|---|
| `W5-OWN-1` | ACCEPTED: `DEV_READY(5)` closes as PASS, CLOSED on the local evidence in the exit table below (every §M15.4 bootstrap/shadow exit item DONE_LOCAL, the W5-I e2e unskipped in the W7 window gate), with the authority cutover outside the closure and every external item deferred to `DEFERRED_EXTERNAL_GATES.md` §4C. **Decided 2026-11-13 by delegated owner authority.** | Wave 5 status PASS, CLOSED (local only). Local Wave 6 work may proceed (§M8.1). Nothing is relaxed: states stay `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false`, zero `TARGET_AUTHORITY` contexts stays asserted (`architecture-boundaries.test.ts`). |
| D1–D6 | The plan's defaults (`WAVE5_EXECUTION_BRIEF.md` §5): D1 no `ContentVersion` for deprecated / archived artifacts (map disposition `NO_CONTENT_VERSION`); D2 baseline the `@kpss/study-content` pool into QB, local only; D3 `correct_answer` stays in KE `assessment` blocks with an allow-list projection; D4 own `question_bank_role_grant`; D5 a page `ContentVersion` captures the resolved pinned block versions; D6 snapshot transport is a CLI file export. Decided 2026-11-12 by delegated owner authority. | Implemented as listed in the exit table. |

## Exit criteria (§M15.4 bootstrap / shadow exit, `WAVE5_KE_QB_PLAN.md` §5)

| §M15.4 / plan §5 item | Class | Evidence |
|---|---|---|
| Spring KE module + schema (prerequisite of every item below) | DONE_LOCAL | W5-A `03a8094`: module `platform-knowledge-engine`, `V016__provision_knowledge_engine.sql` (Spring schema `knowledge_engine`; the Core KE tables stay in Core schema `public`), off by default; `KnowledgeEngineSchemaIT` (manifest-checked parity with `src/db/schema/knowledge-engine/*`), `KnowledgeEnginePrivilegeIT`, `KnowledgeEngineArchTest`, `KnowledgeEngineOutboxIT`, `KnowledgeEngineAppIT`. W5-B `e43e220`: pure domain parity with Core (`KeDomainDifferentialParityTest` over the committed differential corpus). W5-C `8013619` (TS) + `3c6bbad` (Java): KE contracts, RFC 8785 canonical JSON, `content_hash` goldens in both runtimes. |
| Core emits one authoring fact per KE mutation, atomically | DONE_LOCAL | W5-D1a `170424e` (ambient KE transaction, no behaviour change), W5-D1 `860ef1c` (graph ops, Core migration `0054_ke_authoring_fact`), W5-D2 `a6b3cbb` (review / validation / governance; source-scan guard `src/test/ke-write-path-scan.test.ts`), W5-D1b `ad1327a` (actor bound in every KE mutation Server Action, `ke-actor-attribution.test.ts`; W2-5 / W3-3). |
| Snapshot → backfill at watermark W, live tail on the platform backbone | DONE_LOCAL · EXTERNAL (real Core snapshot, deployed relay) | W5-E `e8ace25` + `ccccc54`: Core relay `ke_authoring_fact` → `platform_event_backbone` and the snapshot exporter CLI (both refuse a non-local `DATABASE_URL`); integration files on private throwaway Core databases (W6-5). W5-F `0171187`: `AuthoringBackfillService` (FK order, checkpoint, restartable, fail-closed; `AuthoringBackfillIT`). External: `W5-EXT-REAL-CORE-SNAPSHOT`, `W5-EXT-DEPLOYED-RELAY-CONSUMER`. |
| M15.4 "Spring KE shadowing with publication output parity" (plan §5.1: clean parity report over the full scenario corpus — publication output, governance state, review transitions) | DONE_LOCAL (W5-I e2e unskipped, W7-5) · EXTERNAL (real Core data) | W5-G1 `aaf1033` (all graph ops, real recorded Core op corpus, `GraphApplyCorpusIT`) and W5-G2 `156fc3a` (review / validation / governance, `ReviewGovernanceApplyCorpusIT`, catch-all `ApplyCatchAllIT`); W5-H `c3587af` (`V018`, shadow consumer: receipts, strict order, gap halt, incidents — `KeShadowConsumerIT`, `KeShadowCrashRetryIT`, `KeShadowGapHaltAndResumeIT`, `KeShadowCursorLateCommitIT`, `KeShadowSameXidBatchIT`); W5-I `4269aca` (`KeParityReconciler` + `KeParityCli`, `KeParityReconcilerIT`, and the cross-runtime e2e: Core op → fact → relay → backbone → Spring consumer → operator parity report CLEAN over the 28-op corpus, 70 real Core facts). Unskipped run: W7 window gate 5/5 and alone 5/5 (`WAVE5_EXECUTION_BRIEF.md` §7 W7-5, `970f06c`). Accepted deviation W7-1 (direction reversed: vitest drives the Java `KeShadowE2EDriver`; Core DB in the driver's Testcontainers PG17). Real data: `W5-EXT-REAL-CORE-SNAPSHOT`. |
| Plan §5.1 "injected drift detected" | DONE_LOCAL | W5-I e2e test "injected drift — a Core row, a Spring row, a Core content body and a Spring content body — is always detected and named" (in the same unskipped W7-5 run); `KeParityReconcilerIT`; duplicate snapshot keys are a `DUPLICATE_SNAPSHOT_KEY` drift (W7-3). |
| M15.4 "`ContentVersion` identity mapping recorded" (plan §5.2: baseline + `legacy_ke_artifact_map`, deterministic, re-run-stable) | DONE_LOCAL · EXTERNAL (real publish history) | W5-F `0171187`: `ContentVersionIdentity` (name-based ids from artifact id + publish sequence), `BaselinePublicationService` (one `MIGRATION_BASELINE` version per published artifact, D1 dispositions), `legacy_ke_artifact_map` (`LegacyArtifactRefTest`, `ContentVersionIdentityTest`, `AuthoringBackfillIT` re-run no-op); W5-G1 mints shadow-time versions through the same identity (W3-7); `knowledge_engine.content_version.published` v1 carries identity + `contentHash` only (C12). Core has no publish history: baselines start at sequence 1 with migration-time `published_at` (plan risk 5). Real data: `W5-EXT-REAL-CORE-SNAPSHOT`. |
| Concept usability for Curriculum (plan W5-J) | DONE_LOCAL | W5-J `8254354`: `ConceptUsabilityQueryService` (contract types, redirect resolution) and Curriculum's `SpringKeShadowConceptCatalog` (`catalogLabel = "spring-ke-shadow"`, Curriculum imports no KE package); readiness follows the shadow apply cursor (W3-8, W6-1, `ConceptUsabilityShadowCursorReadinessIT`). |
| M15.4 "Question Bank authoring modules built" (plan §5.3: published versions immutable) | DONE_LOCAL | W5-K `a36b51d` (module `platform-question-bank`, `V017__provision_question_bank.sql`; `QuestionBankSchemaIT`, `QuestionBankPrivilegeIT` — secret table INSERT-only for the app role, SELECT-only for `kpss_question_bank_secure`, immutability triggers); W5-L `29bebd0` (draft → review → publish, four-eyes, gapless `publish_sequence`, deterministic `QuestionVersion` ids, `question_bank.question_version.published` v1; `QuestionBankAuthoringIT`); W5-N `12ceeef` (`MIGRATION_BASELINE` import of the 487-item pool, 116/157/105/109/0, idempotent, `BaselineQuestionImporterIT`; measured duplicates W5-5); W5-W `d2c03c4` and W5-W2 `074535d` (composition and the off-by-default operator importer; `Wave5CompositionAppIT`, `Wave5OperatorEntryPointsAppIT`, `Wave5DefaultBootIT`). |
| M15.4 "contract test proves no answer-key leakage in learner-facing artifacts" (plan §5.4: green in TS and Java) | DONE_LOCAL | W5-M `d4d3350`: `question-delivery.v1` schema (learner artifact and attempt snapshot closed at every level); `QuestionArtifactDeriver` in `questionbank/derivation` is the only secret reader (W2-6), derive-on-read (W4-8); Java `AnswerKeyLeakContractTest`, `LearnerSafetyTest`, `QuestionArtifactDerivationIT`, `QuestionBankArchTest` (`delivery` never depends on the secret plane), KE `AssessmentDeliveryProjectionTest` (`projection/AssessmentDeliveryProjection`, W4-7); TS `packages/contracts/src/__tests__/answer-key-leak.test.ts`, `services/content-api/src/__tests__/content-api.test.ts` tests 12–14 (route classification; recursive key + value scan of all 6 public routes over every slug; `internal-game` classified secure and the scanner bites on it), `content-drift.test.ts`. Pre-existing leaks outside QB are findings F1–F4 below, not fixed. |
| Plan §5.5 "No authority moved: Core KE remains the only writer; no learner path reads Spring" | DONE_LOCAL | `migrationGovernance` keeps `knowledge-engine`, `question-bank` and `content-delivery` at `LEGACY_AUTHORITY`; `architecture-boundaries.test.ts` asserts zero `TARGET_AUTHORITY` contexts; `contexts.ts` keeps `targetProvisioned: false`; every Spring KE / QB module, backfill and importer is off by default (`Wave5DefaultBootIT`), the KE backfill runs only behind its flag after `KnowledgeEngineBackfillPrivilegeGuard` (W7-4); the shadow consumer is not wired in the module (W6-4); no route serves Spring KE / QB data. |

### Out of DEV_READY(5) scope

| Item | Class | Note |
|---|---|---|
| §M15.4 authoring-authority cutover (new KE mutations route to Spring, Core KE read-only then retired, writer fencing §M35, `profiles.ke_role` → Spring KE grant, `TARGET_AUTHORITY` for KE / QB) | BLOCKED (W6 serving-readiness gate + EXTERNAL_CERTIFIED(5) + Java validation port) | §M8.1: `DEV_READY` never authorizes `TARGET_AUTHORITY` (Wave 6 brief C13). Production cutover gate: `W6-EXT-KE-AUTHORITY-CUTOVER` (Wave 6, `DEFERRED_EXTERNAL_GATES.md` §4D, written by W6-O). |
| Java port of the 9-level KE validation engine with a TS ↔ Java differential gate | BLOCKED (cutover prerequisite, later wave) | The shadow mirrors Core's recorded verdicts (W5-4, plan risk 8); Spring cannot be authoring authority without the port. |
| Consuming `content_version.published` / `question_version.published`, delivery-ready materialization, `content-api` serving immutable generations, outage test, learner question artifact materialization | DEFERRED (Wave 6, `WAVE6_EXECUTION_BRIEF.md`) | No relay runs the KE / QB outboxes yet (Wave 6 brief C4): every KE baseline / shadow event and the 487 QB baseline events sit unrelayed (W5-6). |
| Assessment attempt-serving snapshot, secure grading artifact materialization and its transport | DEFERRED (Wave 9) | The Wave 5 secure plane is derive-on-read from the authoring DB (W4-8) and does not survive an authoring outage (Wave 6 brief C10, D-W6-3). |

## Governance metadata (not changed by this record)

`scripts/check-core-runtime-boundaries.ts` and `src/lib/migration/contexts.ts` are not edited by W5-O: in this wave
W5-O is docs-only (Wave 6 brief C17), and the notes move to W6-O (R3). At `970f06c` the three entries are stale and
say less than this record, never more: `knowledge-engine` "Authoring authority remains in Core until the Spring target
migration begins." (`currentAuthority: "Core knowledge_engine schema"`; the Core tables are in schema `public`),
`question-bank` "…is not bootstrapped.", and `content-delivery` `currentAuthority: "content-api with live Core
Knowledge Engine dependency"` (false, Wave 6 brief C1 / C2: `content-api` holds no DB connection and serves the
compiled `@kpss/study-content`). All three keep `LEGACY_AUTHORITY`. W6-O rewrites their `currentAuthority` / `notes`
in the Wave 2 / 3 style (`LOCAL / DEV only`, non-authoritative, `DEV_READY(5) is PASS, CLOSED (WAVE5_CLOSURE.md) as a
local qualification only`) and generalises the closure-coupling `it` block of `architecture-boundaries.test.ts` to
read this record (status line, exit-table column 2, the `W5-OWN-1` row). This record is written to that format: no
table row's second column begins with a not-met or pending-review class.

## Findings log (carried forward; none is fixed by Wave 5 unless stated)

| # | Finding | Source | Disposition |
|---|---|---|---|
| F1 | `sectionTitle` in the `internal-game` payload reveals the answer for 19 or more pool items (`services/content-api/src/routes/internal-game.ts` returns `item.sectionTitle`). | W5 brief risk 10, W4-10 | Not fixed. Wave 6 keeps `internal-game` byte-identical (D-W6-4, T7); recorded again by W6-O. The QB baseline never carries `sectionTitle` (T8). |
| F2 | cog01 (`/ders`) carries `correctIndex` (likely in the RSC payload) and every answer sits at index 0. | W5 brief risk 10, W4-10 | Not fixed; bundled into Next, outside `content-api` and every automated leak test (Wave 6 D-W6-5 known gap). |
| F3 | `internal-game` lets a credentialed caller enumerate the whole answer-bearing pool by repeated scope requests. | W4-10 | Not fixed (D-W6-4). |
| F4 | `game_sessions.items` (game-api, `items JSONB NOT NULL`) stores answer keys at rest. | W5 brief risk 10 | Not fixed. Game-api also discards `contentVersion` (Wave 6 risk 15). |
| F5 | Stale header: `packages/study-content/src/data/lessons-data.ts` (lines 6-8) still says the `/notlar` authored registry "was never merged"; it is committed (`src/app/(app)/notlar/lesson/registry.ts` + 64 content files, `35a88df`). `content-drift.test.ts` does not repeat that claim: its header presents `lessons-data.ts` as the committed canonical projection (the generator was removed) and already notes C13 — nothing syncs `/notlar` into `lessons-data.ts`. | W5 brief C13 | Not fixed (the `lessons-data.ts` header text and the sync both). `/notlar` and cog01 stay bundled in Next (Wave 6 D-W6-5 known gap). |
| F6 | Weak leak tests before W5-M (narrow public-route checks). | W5 brief §4 W5-O | Closed for `content-api` by W5-M `d4d3350` (tests 12–14 above, TS and Java leak suites). Residual: no automated test scans the lesson content bundled into Next (how F2 survives). |
| F7 | The Supabase TEST project named in `.env.test.local` no longer exists: Core integration tests skip by default, and the two Supabase-Auth suites (`src/actions/knowledge-engine/__tests__/authz.integration.test.ts` and the `governance_event — RLS` describe in `governance.integration.test.ts`) are environment-blocked; they fail in every KE integration gate run (W6-6, W7-5). The KE real-PG17 lane runs on a local throwaway PG17 instead. | W1-2 | `DEFERRED_EXTERNAL_GATES.md` §4C `W5-EXT-SUPABASE-TEST-PROJECT`. |
| F8 | `knowledge_engine_role_grant` is a snapshot-per-`recorded_at` log that cannot express "no roles left" (no revocation / empty-set marker, no runtime INSERT); a full role removal keeps the last non-empty snapshot. | W1-4, W4-4 | Accepted for Wave 5; a forward migration in a later wave. |
| F9 | `legacy_ke_artifact_map` allows one row per `legacy_ref` for life. | W1-4 | Accepted; a forward migration if a slice needs more. |
| F10 | The snapshot watermark moves only on fact-emitting writes: a `profiles.ke_role` change or a `validation_rule` seed changes snapshot content without moving it, and a role change after an export is never carried by the stream. | W4-2 | The role mirror is re-snapshot-only; parity counts drift there as a known difference. |
| F11 | `stale_dependency_queue` rows are never fact effects and are not mirrored. | W4-4 | Known difference in parity. |
| F12 | The W4-5 IT gaps (merge into a terminal concept, loser↔winner direct edge as graph / contradicts conflict, merge `redirect_conflict`, the AP-26 disallowed transition, M-03 contradicts on `page.append_block`). | W4-5 | **Closed by W5-G2** (`156fc3a`, `GraphApplyDomainRuleIT`), not by W5-I. |
| F13 | Measured pool data (rev-c46701e1): 487 = 116/157/105/109/0 and 142 non-pool challenges as planned, but **0 true duplicates** (same stem + same answer) and **4 shared-stem pairs** with different answers, not the plan's "7 duplicate texts". The 4 pairs are separate questions with a reason on their map rows; the `DUPLICATE` rule is proven synthetically. | W5-5 | Spec amended to measured data. |
| F14 | A QB re-import at a new revision cannot detect an explanation-only change (the explanation lives in the secret table the runtime role cannot read). The import emits 487 `question_bank.question_version.published` events; no relay or consumer exists. | W5-6 | Accepted for Wave 5. Relay execution is Wave 6 (W6-R, Wave 6 brief C4). |
| F15 | Recovery after a shadow halt at an update fact is fresh-mirror-only: the insert-only backfill refuses an in-place re-backfill (`CONFLICTING_EXISTING_ROW`); an operator "abandon backfill run" / mirror-reset path and a reconciling backfill mode are not built. | W6-2 | Deferred to the cutover wave; Flyway `V019` stays reserved for the mirror reset (Wave 6 brief C21). |
| F16 | The parity report is not a hard precondition of a re-backfill; the operator rules (stop the consumer first, re-backfill only a fresh or reset mirror) live in the `KeShadowConsumer` javadoc only. | W6-3 | Deferred with F15. |
| F17 | `KeShadowSnapshot` exports `validation_rule` and `stale_dependency_queue` from the Spring reference, not from a real Core export; `shadow_require_backfill_settled` cannot see an uncommitted backfill checkpoint (the overlap window is caught fail-closed by the backfill's row-hash read-back); the consumer is not wired in the module. | W6-4 | Accepted. |
| F18 | Databases from killed W5-E runs (`w5e_relay_core_*`, `w5e_snapshot_core_*`, `w5e_relay_bb_*`) are not auto-cleaned on the local test server. | W6-5 | Harmless local leftovers. |
| F19 | `runValidation`, `assertReviewExit` and `recordAuditLog` stay role-ungated; a caller without a KE role produces a fact with `actorSource = "unresolved"`, which the shadow counts and never drops. | W3-4 | Accepted (no authorization change in Wave 5). |
| F20 | Spring is stricter than Core for submit_outcome, propose_rfc, grant_exception / override, record_audit_log and transfer_ownership: the server-derived identity must equal the fact's actor; a direct service caller binding another actor surfaces as a parity incident. | W5-3 | Accepted; the intended signal. |
| F21 | The Java port of the 9-level validation engine (with a TS ↔ Java differential gate) is a hard prerequisite of the authority cutover; the shadow trusts Core's recorded verdicts. | W5 brief risk 9, plan §4 | Out of `DEV_READY(5)` scope (table above). |
| F22 | `ke_role` model gap: Core is single-valued, Spring is multi-row; the Wave 5 mirror is 1:1. Widening needs a Governance RFC. | W5 brief risk 12 | Recorded; no migration code. |
| F23 | The DB-connection ownership audit (`auditDbConnectionAccess`) sees only `process.env.X`; injected-env reads such as `env.EVENT_BACKBONE_DATABASE_URL` in progress / planner / exams / analytics / read-api are invisible to it, so "every DB variable is owned" (§M2.5 / §M11) is not machine-proven for them. | Wave 6 brief C22 | Recorded; the Wave 6 materializer's backbone access gets an extra package scope test (W6-E). |
| F24 | `src/test/w5-ke-shadow-e2e.test.ts` prints `[w5-ke-shadow-e2e] SKIPPED` and passes when Docker or the recorded KE classpath (`target/w5i-e2e/classpath.txt`, written by the KE Maven verify) is missing (skip-as-pass). | Wave 6 brief C18, W7-1 | Never gate evidence; `DEV_READY(5)` cites the unskipped W7-5 run; the Wave 6 gate rejects `skipped > 0` (W6-G). |
| F25 | The `content-api` Docker image cannot start at `970f06c`: the tsc emit layout (`dist/services/content-api/src/index.js`, no `rootDir`) does not match the Dockerfile `CMD` (`dist/index.js`), and the emitted `@kpss/*` imports resolve to `.ts` workspace sources that Node 20 cannot load (no `tsx` in the `--omit=dev` runner). Pre-existing, not Wave 5. | Wave 6 brief C26 | Fixed by W6-D (owns `services/content-api/tsconfig.json` and the Dockerfile). |
| F26 | `KeParityCli` is not packaged as an operator artifact; `scripts/ke/run-parity.ts` runs it from the recorded classpath, refuses (code 2) on a missing entry and has no freshness check (re-run the KE verify first). The "ever published" orphan `LEGACY_SHADOW` check is impossible without a Core signal. | W7-2 | Deferred to the cutover runbook. |
| F27 | Pool ids are not edit-stable (step renumbering, sibling-dependent membership): a re-import at a new revision appends, and historical `game_answers.item_id` values resolve only through `legacy_item_map`. | W5 brief risk 11 | Accepted. |
| F28 | Roadmap factual errors: `content-api` described as reading Core KE (it serves the compiled `@kpss/study-content`, no DB), practice questions "(if any)" (487 with answer keys exist), "no answer keys stored anywhere", and the Core KE tables placed in a `knowledge_engine` schema (they are in `public`). | Plan §1.6, Wave 6 brief C1 / C2 | Fixed in `MIGRATION_ROADMAP.md` by W5-O (factual only, marked "fact corrected 2026-11-13"); the `content-delivery` `currentAuthority` text in the boundary script is fixed by W6-O (C17). |
| F29 | The W7 experimental parallel gate (TS and 4 Maven modules at once) produced load-only failures (vitest 30 s timeouts, one Hikari connection timeout in `AccountInitializationCheckpointIT`) and took 88 min instead of about 35. | W7-5 | The full gate is sequential again; agent Maven verifies are capped at 2 concurrent. Every affected file / case was green when re-run alone. |

## Gate results (local, `main` checkout on Windows, Docker running — not a provider / cloud / hosted-CI claim)

### W7 window gate (W5-I ∥ W5-W2), recorded in `WAVE5_EXECUTION_BRIEF.md` §7 W7-5 (`970f06c`)

Run by the tech lead on the combined W7 tree (committed as `4269aca` and `074535d`), after a Docker Desktop restart
(stale AF_UNIX socket files under `%LOCALAPPDATA%\Docker\run` and `docker-secrets-engine` blocked startup; the folders
were renamed, no data lost):

| Gate | Result |
|---|---|
| typecheck, lint, contracts check, boundaries, curriculum check, KE schema manifest `--check`, both KE corpora `--check` | green |
| KE integration files (`vitest.integration.config.ts`, local PG17 lane) | 340 passed; only the two Supabase-Auth suites failed (F7) |
| Spring (all 8 modules) | green except one `AccountInitializationCheckpointIT` case (Hikari connection timeout under load), green when re-run alone |
| Full vitest | 4594 / 4604; the 10 failures were load-only (9 × 30 s timeouts, 1 read-api-client assertion); all 7 affected files green 307 / 307 when re-run alone |
| **W5-I e2e `src/test/w5-ke-shadow-e2e.test.ts`** | **unskipped, 5 / 5 in the gate and 5 / 5 alone** (Docker up, KE classpath record present) — the `DEV_READY(5)` evidence |

### Earlier window gates

W6 (H, E-iso; `8ea2a4d`, §7 W6-6): typecheck / lint / contracts / boundaries / curriculum / manifest / corpora green;
vitest 4593 / 4594 (only the whole-repo boundary scan timeout, then raised to 120 s with assertions unchanged); KE
integration 340 passed with only the two Supabase-Auth suites failing; Spring 9 reactor projects BUILD SUCCESS. The
W1–W5 window decisions are recorded in `b8e9dd9` (W1 / W2), `ae36b0f` (W3), `1e90c98` (W4) and `04ec4bd` (W5).

Not re-run for this record: W5-O is docs-only and changes no code, test or registry file; its gate is the lead's docs
review, the roadmap grep below and a `git diff --stat` limited to the owned docs.

## Slice commits

| Slice | Commits |
|---|---|
| Execution brief (corrections C1–C21, decisions) | `11241cd` |
| W5-A KE module + `V016` | `03a8094` |
| W5-B KE domain parity | `e43e220` |
| W5-C KE contracts, canonical JSON, `content_hash` | `8013619` (TS), `3c6bbad` (Java) |
| W5-D1a ambient KE transaction | `170424e` |
| W5-D1 graph-op facts (Core `0054`) | `860ef1c` |
| W5-D2 review / validation / governance facts | `a6b3cbb` |
| W5-D1b actor binding | `ad1327a` |
| W5-E Core relay + snapshot exporter | `e8ace25`, isolation `ccccc54` |
| W5-F backfill + baseline publication | `0171187` |
| W5-G1 graph apply services | `aaf1033` |
| W5-G2 review / validation / governance apply | `156fc3a` |
| W5-H shadow consumer + `V018` | `c3587af` |
| W5-I parity reconciler, CLI, cross-runtime e2e | `4269aca` |
| W5-J concept usability + Curriculum adapter | `8254354` |
| W5-K QB module + `V017` | `a36b51d` |
| W5-L QB authoring workflow + contracts | `29bebd0` |
| W5-M derived artifacts + leak contract | `d4d3350` |
| W5-N QB baseline import | `12ceeef` |
| W5-W composition, off by default | `d2c03c4` |
| W5-W2 operator entry points, backfill privilege guard, integrity metric | `074535d` |
| Window records | `b8e9dd9`, `ae36b0f`, `1e90c98`, `04ec4bd`, `8ea2a4d`, `970f06c` |
| W5-O closure (this record, `DEFERRED_EXTERNAL_GATES.md` §4C, roadmap factual fixes) | working tree at this record (not committed; committed by the lead) |

## Owner actions

| Id | Action | State |
|---|---|---|
| `W5-OWN-1` | May `DEV_READY(5)` close as PASS, CLOSED on the local evidence above, with the authority cutover outside the closure? | **Decided 2026-11-13 by delegated owner authority:** yes; local qualification only, every external item in §4C deferred. |

Still a human owner task from Wave 3 (not a Wave 5 item): `W3-OWN-2`, the reviewed topic→concept mapping exercise. A
local Spring KE concept catalog now exists (W5-J), but it shadows the synthetic / fixture corpus only; the reviewed
mapping needs real KE concepts (`W5-EXT-REAL-CORE-SNAPSHOT`) and stays a blocker of Wave 7 local re-keying.

## Remaining work

- Nothing blocks `DEV_READY(5)` — PASS, CLOSED.
- Wave 6 (`WAVE6_EXECUTION_BRIEF.md`): relay execution, delivery-ready materialization, `content-api` serving
  immutable generations, the outage proof, the boundary-script notes and the generalised closure-coupling test (W6-O).
- The authority cutover and its prerequisites ("Out of DEV_READY(5) scope").
- Findings F1–F5 and F8–F27 as dispositioned above.
- Everything external in `DEFERRED_EXTERNAL_GATES.md` §4C.

## What is NOT certified (`EXTERNAL_CERTIFIED(5)`)

`DEFERRED_EXTERNAL_GATES.md` §4C: `W5-EXT-REAL-CORE-SNAPSHOT`, `W5-EXT-HOSTED-CI`, `W5-EXT-DEPLOYED-RELAY-CONSUMER`,
`W5-EXT-PROVIDER-BACKUP-RESTORE`, `W5-EXT-SUPABASE-TEST-PROJECT`. Each is `blockingForDevelopment: NO` and
`blockingForProductionCutover: YES`. Nothing in this record is, or may be read as, external evidence. Wave 5 proves the
shadow on synthetic corpora and fixtures only: there is no live KE traffic and no publish history (plan risk 1 / 5).

## History

First record (2026-11-13, W5-O, Wave 6 window R1, docs only). Written after Gate 0 step 1 of the Wave 6 brief was met
(the W5-I e2e unskipped in the W7 window gate), so the status is PASS, CLOSED from the start; no PARTIAL version
exists.
