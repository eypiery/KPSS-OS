# Wave 2 — DEV_READY Closure Record

Status date: 2026-11-11. Normative sources: `MIGRATION_ROADMAP.md` §M12 (Wave 2 — Account Lifecycle), §M8.1
(`DEV_READY` / `EXTERNAL_CERTIFIED`), §M7 (dependency graph). This file records the local qualification state of
Wave 2 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of
`MIGRATION_ROADMAP.md`. Templates: the Wave 1 closure (`535f7a3`, `SPRING_FOUNDATION_BASELINE.md`) and the Wave 4
closure (`WAVE4_REMAINING_PLAN.md` "Wave 4 DEV_READY closure").

> **Wave 2 status: `DEV_READY` — PARTIAL (2026-11-11).** NOT PASS, NOT CLOSED, and NOT `EXTERNAL_CERTIFIED(2)`.
>
> §M12.4 Stages 1–5 and the Stage-6 local preparation are done locally, and the audit's local gaps S1–S5 (status
> events, deletion request, lazy initialization, reconciliation runner, the three Low-finding mechanisms) and the
> Node registration producer (N1) are now built and tested in the working tree. Three §M12 items are **local
> requirements that are not met** and are not deferrable under §M8.1 (they are not external / provider / CI evidence):
>
> 1. **§M12.1 "platform-global account-security restrictions"** — not built. There is no restriction vocabulary
>    (only examples in `PLATFORM_ARCHITECTURE.md` §FTA6); defining it is an owner decision (`W2-OWN-2`).
> 2. **§M12.1 "the lifecycle state-machine rules"** — only `active ⇄ suspended` (Stage 6) and
>    `active → pending_deletion` (S2) are implemented. The rest of the matrix (`suspended → pending_deletion`,
>    cancelling `pending_deletion`, reactivating `terminated`, who may terminate) waits for the owner decision
>    `W2-OWN-1`.
> 3. **§M12.2 race path "new registrations trigger `account.registered` → Account Lifecycle creates `active`"** — both
>    halves exist locally (Node: `handle_new_user()` → `domain_outbox` → `registration-relay.ts` → backbone; Spring:
>    the registration shadow consumer), but the Spring consumer has **never been run on rows the Node producer
>    wrote** (no cross-runtime test reads `contracts/conformance/account.registered.v1.golden.json` or a Node-written
>    backbone row from Java). That is a local proof that is still missing.
>
> Until these are met, Wave 2 may not be recorded as `DEV_READY — PASS`.

## Basis per §M12 item

| §M12 item | Class | Evidence |
|---|---|---|
| Stage 1 Contract | DONE_LOCAL | `172c9da`, `458d4b4`: `contracts/schema/{shared/account-standing,events/account-*,commands/account.*}.v1.json`, `account-lifecycle-contracts.test.ts`, neutral-parity locks. Working tree: `account.registered` `x-contract.source` updated (no longer "NOT YET IMPLEMENTED") and a conformance golden added. |
| Stage 2 Provisioned (own schema / role, health, OTel) | DONE_LOCAL · EXTERNAL ("deployed non-prod") | `9337d3e`, `06eabf0`: V003 / V004, `platform-account`, `AccountLifecyclePrivilegeIT`, `AccountLifecycleRuntimePrivilegeGuardIT`, readiness check. Deployed non-prod: `W2-EXT-STAGE2-DEPLOYED`. |
| Stage 3 Backfill (restartable, idempotent, tombstone-safe, reconciliation) | DONE_LOCAL · EXTERNAL (real enumeration, 100% real parity) | `2fbd545`: V005, `init/*`, `AccountInitializationRunnerIT`, `AccountInitializationReconciliationIT` over `SyntheticIdentityEnumeration`. Real Supabase admin enumeration: `W2-EXT-STAGE3-REAL-ENUMERATION`. |
| Stage 4 Shadow (event-fed, canary propagation) | DONE_LOCAL (each runtime) · see gap 3 · EXTERNAL (live clean window) | `bea9deb`, `cdd48bc`, `16a4b89`, `a897c34`: V006 / V007, `shadow/*`, relay / backbone ITs, test-only `CanaryStandingProjection`. Working tree: `CanaryProjectionFromRealCommandsIT` (projection fed by events from real `Stage6AccountCommandService` commands); Node producer `src/db/migrations/0053_account_registered_outbox.sql` + `src/lib/account-lifecycle/registration-relay.ts` (`src/test/w2-account-registered-producer.test.ts`, 14 tests; 0053 also fixes the trigger's write to the dropped `social_profiles`). Live shadow: `W2-EXT-STAGE4-LIVE-SHADOW`. |
| Stage 5 Validation (isolation, fail-closed) | DONE_LOCAL | `fa96bc2`: `Stage5CrossUserIsolationIT`, `Stage5FailClosedValidationIT`, `Stage5PrivilegeMatrixIT`, `Stage5ShadowNonAuthorityProofTest`. Working tree: `Stage5CrossUserIsolationIT` now expects the conflicting replay to be **rejected** (S5) instead of masked as a duplicate; its safety assertions are unchanged. |
| Stage 6 Canary — local prep | DONE_LOCAL · EXTERNAL (certification, live run) | `7b321f0`, `34ab7ab`: `stage6/*`, V008 allow-list, `Stage6*` tests. `W2-EXT-STAGE6-CANARY` `localStatus: PASS` (§4.1); §4.2 / §4.3 live evidence external. |
| Stages 7–10 cutover, fencing, stabilise, legacy removal | EXTERNAL | Production authority transfer; forbidden under `DEV_READY`. |
| §M12.1 `AccountStanding` + states | DONE_LOCAL | V003 (`active` / `suspended` / `pending_deletion` / `terminated` only). |
| §M12.1 lifecycle state-machine rules | **NOT MET** (partial) | See gap 2; owner action `W2-OWN-1`. |
| §M12.1 platform-global restrictions | **NOT MET** | See gap 1; owner action `W2-OWN-2`. |
| §M12.1 `RequestAccountDeletion` + `pending_deletion` | DONE_LOCAL (narrow rule) | Working tree (S2): V013 `request_account_deletion` (only `active → pending_deletion`, own user only, repeat = no-op, every refusal writes nothing, later backfill / registration does not undo it) emitting `account.status.changed(deletion_requested)` + `account.deletion_requested` with one correlation id; `RequestAccountDeletionServiceTest`, `RequestAccountDeletionIT`. Composition-absent. The Node runtime still hard-deletes through `auth.admin.deleteUser` (legacy authority, unchanged). |
| §M12.1 immutable audited transitions | DONE_LOCAL | V004 `apply_standing_transition` + append-only transition history. |
| §M12.1 `account.status.changed` on the backbone | DONE_LOCAL | Working tree (S1): V013 — `apply_standing_transition` (signature unchanged) writes one M9.2-envelope outbox row per committed transition (`aggregateVersion = status_version`, `change` discriminator; rollback leaves none); `events/AccountEventOutboxStore` + `AccountEventRelays` (the unchanged Wave-1 `OutboxRelay`, drains only `account.*` rows); `AccountStatusEventProducerIT`, `V013PrivilegeMatrixIT`, `AccountLifecycleGapClosureArchTest`. Composition-absent (driven by ITs only; the fence in `account-lifecycle-contracts.test.ts` pins the seam to exactly these two files). |
| §M12.2 missing-user lazy `active` | DONE_LOCAL (synthetic port) · EXTERNAL (real adapter) | Working tree (S3): `lazy/IdentityConfirmationPort`, `LazyAccountStandingInitializer` (only CONFIRMED creates; UNCONFIRMED / INDETERMINATE deny with no write); `LazyAccountStandingInitializerTest`, `LazyInitializationRaceIT` (racing backfill and registration → exactly one row, one audit entry). Real confirmation adapter: `W2-EXT-STAGE3-REAL-ENUMERATION`. |
| §M12.2 race with new registrations | DONE_LOCAL (Spring side) · **gap 3** (cross-runtime) | `LazyInitializationRaceIT`; see gap 3. |
| §M12.2 / §M12.5 continuous reconciliation + divergence alert | DONE_LOCAL (mechanism) · NEEDS_HUMAN (thresholds) · EXTERNAL (deployed job) | Working tree (S4): `init/AccountReconciliationRunner` (off by default, bounded gap-count telemetry, divergence signal, never repairs); `AccountReconciliationRunnerIT` (a simulated dashboard delete is detected). Alert levels: `W2-OWN-3`. Deployed job: `W2-EXT-STAGE4-LIVE-SHADOW`. |
| Low findings `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`, `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`, `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` | DONE_LOCAL (mechanism) · still **Low / open** | Working tree (S5): receipt payload digest + `RegistrationReceiptConflictException` (`RegistrationReceiptPayloadBindingIT`); the test projection rejects a same-version different-standing event and denies; `isCleanWindow(minVolume)` counts rejections and needs a minimum volume. Per `DEFERRED_EXTERNAL_GATES.md` §4.1 these findings close only with real operational evidence; they are not closed here. Policy values (item 4 minimum volume etc.): `W2-OWN-3`. |
| Governance metadata | DONE_LOCAL | Working tree (N2): `migrationGovernance["account-lifecycle"].notes` refreshed in `scripts/check-core-runtime-boundaries.ts` (state stays `LEGACY_AUTHORITY`; the note says "DEV_READY(2) is PARTIAL (WAVE2_CLOSURE.md), not PASS", corrected after review from an earlier "no DEV_READY(2) is recorded"), pinned in `src/test/architecture-boundaries.test.ts` (the test reads the status line of this record, requires the note to state the same status, and forbids a DEV_READY PASS / CLOSED claim); `SPRING_FOUNDATION_BASELINE.md` §1 annotated. |

## Gate results (local, `main` checkout on Windows, Docker running — not a provider / cloud / hosted-CI claim)

The gates ran on the working tree at `194d063` plus the uncommitted Wave 2 / Wave 3 gap-closure work (nothing
committed). Wave 2 and Wave 3 share this one run.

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

## Slice commits

| Slice | Commits |
|---|---|
| W2-A contracts | `172c9da`, `458d4b4` |
| W2-B provisioning | `9337d3e`, `06eabf0` |
| W2-C existing-user initialization | `2fbd545` |
| W2-D registration shadow | `bea9deb`, `cdd48bc`, `16a4b89`, `a897c34` |
| W2-E Stage-5 validation | `fa96bc2` |
| Stage-6 local prep | `7b321f0`, `34ab7ab` |
| Gap closure (Spring S1–S5, Node N1–N2) | working tree at this record (not committed) |

(`668e6d6` / `46810cc` belong to the security track's "Wave 2", not migration Wave 2.)

## Owner actions (NEEDS_HUMAN — not done, not simulated)

| Id | Action |
|---|---|
| `W2-OWN-1` | Lock the standing transition matrix: `suspended → pending_deletion`, cancellation of `pending_deletion`, reactivation of `terminated`, who may terminate directly. |
| `W2-OWN-2` | Define the platform-global account-security restriction vocabulary (e.g. a global lock, a step-up requirement). |
| `W2-OWN-3` | Decide Stage-6 Policy Register items 1–8 (`DEFERRED_EXTERNAL_GATES.md` §5: thresholds, minimum volume, cohort, approver) and the reconciliation divergence alert levels. |
| `W2-OWN-4` | Approve the Wave 2 `DEV_READY` closure once the local gaps above are closed. |

## Remaining local work before `DEV_READY(2) — PASS`

- Implement the rest of the transition matrix after `W2-OWN-1`.
- Implement the restriction vocabulary after `W2-OWN-2`.
- A cross-runtime test: Node `handle_new_user()` → `domain_outbox` → `registration-relay.ts` → local backbone →
  Spring registration shadow consumer → one `active` standing (and the conformance golden read from Java).

## What is NOT certified (`EXTERNAL_CERTIFIED(2)`)

`DEFERRED_EXTERNAL_GATES.md` §4 / §4.0: `W2-EXT-STAGE2-DEPLOYED`, `W2-EXT-STAGE3-REAL-ENUMERATION`,
`W2-EXT-STAGE4-LIVE-SHADOW`, `W2-EXT-STAGE6-CANARY` (§4.1, with §4.2 / §4.3 live evidence). Each is
`blockingForDevelopment: NO` and `blockingForProductionCutover: YES`. Nothing in this record is, or may be read as,
external evidence.
