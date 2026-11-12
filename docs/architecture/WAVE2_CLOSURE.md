# Wave 2 — DEV_READY Closure Record

Status date: 2026-11-11. Normative sources: `MIGRATION_ROADMAP.md` §M12 (Wave 2 — Account Lifecycle), §M8.1
(`DEV_READY` / `EXTERNAL_CERTIFIED`), §M7 (dependency graph). This file records the local qualification state of
Wave 2 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of
`MIGRATION_ROADMAP.md`. Templates: the Wave 1 closure (`535f7a3`, `SPRING_FOUNDATION_BASELINE.md`) and the Wave 4
closure (`WAVE4_REMAINING_PLAN.md` "Wave 4 DEV_READY closure").

> **Wave 2 status: `DEV_READY` — PASS, CLOSED (2026-11-11).** A local / hermetic qualification only. CLOSED by the
> closure approval `W2-OWN-4` (decided 2026-11-11 by delegated owner authority), which was conditional on no NOT MET row
> remaining after `W2-OWN-5`; none remains (table below). NOT `EXTERNAL_CERTIFIED(2)`: every external gate in
> `DEFERRED_EXTERNAL_GATES.md` §4 stays `DEFERRED`, and "CLOSED" here is the local `DEV_READY` closure only. No
> authority has moved; Account Lifecycle stays `LEGACY_AUTHORITY`, and Core `profiles` + Supabase Auth stay
> authoritative.
>
> The three local gaps of the earlier PARTIAL record are closed:
>
> 1. **§M12.1 platform-global restrictions** — built after the delegated decision `W2-OWN-2` (V014,
>    `account/restriction/*`, `account.restrictions.changed` v1).
> 2. **§M12.1 lifecycle state-machine rules** — the full matrix is built after the delegated decision `W2-OWN-1`
>    (V014, cancel / terminate services, `account.deletion_cancelled` v1).
> 3. **§M12.2 race path "new registrations trigger `account.registered`"** — proven across runtimes by
>    `CrossRuntimeRegistrationRelayIT`: rows written by the REAL Node producer are relayed by the REAL Node relay and
>    consumed by the REAL Spring consumer, on one PostgreSQL 17 container. The run found and fixed a real producer bug
>    (see "Gap 3").
>
> Every §M12 local exit item is now DONE_LOCAL or deferred by a recorded decision (table below). The Stage-6 policy
> values and alert levels are deferred to `EXTERNAL_CERTIFIED` by `W2-OWN-3`. The deletion grace window is 30 days by
> default (`W2-OWN-5`): a validated configuration property (1..365 days, invalid values abort startup), enforced by the
> V015 primitives, so system termination of a `pending_deletion` account happens only after it expires.

## Delegated owner decisions (decided 2026-11-11 by delegated owner authority)

| Id | Decision | How it is implemented |
|---|---|---|
| `W2-OWN-1` | Standing transition matrix: `active ⇄ suspended`; `active → pending_deletion` and `suspended → pending_deletion` (a deletion request is a user right even while suspended); `pending_deletion` cancelled within the grace window returns to the standing it had before the request (`active` or `suspended`), as its own audited transition and event; `pending_deletion → terminated` only by the system after the grace window expires, or explicitly by an authorized staff / admin principal; `terminated` is final (no reactivation; a new account is a new identity); no other transitions. **Decided 2026-11-11 by delegated owner authority.** | V014 enforces the matrix in the one audited CAS core every primitive goes through (SQLSTATE `AS003` for anything else). The generic `apply_standing_transition` keeps its signature but now performs only `active ⇄ suspended`. New primitives: `cancel_account_deletion` (account owner only, restores exactly the pre-request standing read from the immutable request audit row, emits `account.status.changed` + the new `account.deletion_cancelled` v1 under one correlation id), `terminate_expired_account_deletion` (system, after the window), `terminate_account_by_staff` (active staff allow-list principal whose OWN account standing exists, is `active` and carries no `global_lock` — a staff principal with no standing row fails closed — never on its own account; every staff refusal is `AS009`). Deletion-request and cancellation rows record `user:<id>`, system termination `system` and staff termination `staff:<id>` (restriction audit rows also record `staff:<id>`). `active ⇄ suspended` rows (admin suspend / reactivate through the generic `apply_standing_transition`, and anything written by V013's internal `transition_standing_with_event`) carry a NULL actor, because that caller is authorized outside the database. Java: `AccountStandingTransitionMatrix` (mirror), `AccountStaffAuthority` / `AllowlistAccountStaffAuthority`, `CancelAccountDeletionService`, `TerminateAccountService` (with an expired-request sweep). Composition-absent (driven by tests only), like the existing deletion service. Tests: `AccountStandingTransitionMatrixTest`, `AccountTransitionMatrixIT` (DB matrix = Java mirror cell for cell), `CancelAccountDeletionIT`, `TerminateAccountIT`, `CancelAndTerminateServiceTest`, `V014PrivilegeMatrixIT`, `StaffPrincipalsTest`, `StaffOwnAccountAuthorityIT`. |
| `W2-OWN-2` | Restriction vocabulary, orthogonal to standing, platform-global, audited, versioned like standing: exactly `{ global_lock (all authenticated actions refused), step_up_required (sensitive actions require recent re-authentication) }`; set / clear by authorized staff / admin only; changes emit an event on the account stream. **Decided 2026-11-11 by delegated owner authority.** | V014: restriction state separate from standing plus an append-only `account_restriction_transition` audit (actor + reason). Changes advance the same per-account `status_version` as standing, so standing and restriction events of one account share one `aggregateVersion` order. `change_account_restriction` requires an active staff principal that is not the target and whose own account is `active` and not under `global_lock` (re-checked in the database, `AS009`; mirrored by `AllowlistAccountStaffAuthority`) and emits the new `account.restrictions.changed` v1 (additive contract per the repo's versioning rules). Pure decision helper `AccountRestrictionPolicy`: `global_lock` refuses everything, `step_up_required` refuses sensitive actions without recent re-authentication. The database itself enforces `global_lock` on the self-service commands this context executes (deletion request and cancellation, `AS006`) and on the staff powers of a locked staff account (`AS009`). `RequestAccountDeletionService` / `CancelAccountDeletionService` check `global_lock` BEFORE their idempotent "already requested" / "already cancelled" answers (and again before the lost-race answer), so a locked account is refused rather than told the no-op succeeded. Step-up freshness is checked at the request edge, which knows the last login; no request edge is wired while Account Lifecycle is non-authoritative (Stage 6 / 7 composition, EXTERNAL). Tests: `AccountRestrictionIT`, `AccountRestrictionPolicyTest`, `ChangeAccountRestrictionServiceTest`. |
| `W2-OWN-3` | Stage-6 policy thresholds (Policy Register items 1–8) and the reconciliation divergence alert levels are deferred to `EXTERNAL_CERTIFIED`: they need real traffic. Not blocking `DEV_READY`. **Decided 2026-11-11 by delegated owner authority.** | Recorded in `DEFERRED_EXTERNAL_GATES.md` §5 and §4.1. The local mechanisms (`AccountReconciliationRunner`, `isCleanWindow(minVolume)`) take the values as inputs and invent none. |
| `W2-OWN-5` | The deletion grace window is 30 days by default, as a configurable property with fail-closed validation (positive, bounded 1..365 days); system termination of `pending_deletion` accounts happens only after it expires. **Decided 2026-11-11 by delegated owner authority.** | `platform-account`: `AccountDeletionGracePeriod` (value type, 1..365, default 30) bound from `kpss.platform.account.deletion.grace-period-days` (`AccountLifecycleProperties.Deletion`, `@DefaultValue("30")`); an out-of-range or non-integer value fails the binding and aborts startup; `AccountLifecycleModule` exposes the validated value as a bean (no deletion service is wired; they stay composition-absent). `V015__account_lifecycle_deletion_grace_window.sql` replaces the V014 row-reading primitives with `cancel_account_deletion(uuid, bigint, text, integer)` and `terminate_expired_account_deletion(uuid, bigint, text, integer)`: the database re-checks 1..365 (`AS007`, nothing written) before reading the target and measures the window from the immutable audit row of the accepted request. It drops the never-seeded `account_deletion_policy` table and its `deletion_grace_period()` helper so the validated property is the only window source, and replaces `reconcile_runtime_privileges()` (V004 signature) to converge the new signatures. `CancelAccountDeletionService` / `TerminateAccountService` take the window; cancellation is accepted only inside it. Tests: `AccountDeletionGracePeriodTest` (default 30, bounds), `AccountDeletionGracePeriodStartupIT` (the REAL `AccountLifecycleModule` on PostgreSQL 17: nothing configured = 30, 1 / 7 / 365 honoured, 0 / -30 / 366 / 100000 / `thirty` / `30d` fail startup), `TerminateAccountIT` (request 30 days minus 5 minutes old: refused, sweep terminates nothing, snapshot unchanged; 30 days plus 5 minutes: terminated, one audited `system` transition + one `account.status.changed (terminated)`; a 7-day configuration terminates what the default still protects; the database refuses 0 / -1 / 366 / NULL with no write), `CancelAccountDeletionIT` (inside / after the 30-day window; database bound), `V015PrivilegeMatrixIT` (the two primitives runtime-only, the helper callable by nobody, the four retired objects absent, install-ordering convergence, startup guard), `CancelAndTerminateServiceTest`. Time is simulated by moving the request's audit row back (`AccountLifecycleSeeds.backdateDeletionRequest`, test-only, owner connection). |
| `W2-OWN-4` | Wave 2 `DEV_READY` closure APPROVED: status "DEV_READY — PASS, CLOSED (2026-11-11)", local only (not `EXTERNAL_CERTIFIED`), provided no NOT MET row remains after `W2-OWN-5`. **Decided 2026-11-11 by delegated owner authority.** | The condition holds: after `W2-OWN-5` every row of "Basis per §M12 item" is DONE_LOCAL, EXTERNAL or deferred by a recorded decision (no NOT MET, no PENDING_REVIEW). The status line above says PASS, CLOSED; the governance note repeats it and `architecture-boundaries.test.ts` refuses a CLOSED claim unless this row is recorded as decided. |

## Basis per §M12 item

| §M12 item | Class | Evidence |
|---|---|---|
| Stage 1 Contract | DONE_LOCAL | `172c9da`, `458d4b4`: `contracts/schema/{shared/account-standing,events/account-*,commands/account.*}.v1.json`, `account-lifecycle-contracts.test.ts`, neutral-parity locks. Working tree: `account.registered` `x-contract.source` updated, conformance golden added; new additive contracts `account-deletion-cancelled.v1.json` and `account-restrictions-changed.v1.json` with generated code (manifest 40 → 42). |
| Stage 2 Provisioned (own schema / role, health, OTel) | DONE_LOCAL · EXTERNAL ("deployed non-prod") | `9337d3e`, `06eabf0`: V003 / V004, `platform-account`, `AccountLifecyclePrivilegeIT`, `AccountLifecycleRuntimePrivilegeGuardIT`, readiness check. Working tree: the runtime privilege guard also checks the V014 objects. Deployed non-prod: `W2-EXT-STAGE2-DEPLOYED`. |
| Stage 3 Backfill (restartable, idempotent, tombstone-safe, reconciliation) | DONE_LOCAL · EXTERNAL (real enumeration, 100% real parity) | `2fbd545`: V005, `init/*`, `AccountInitializationRunnerIT`, `AccountInitializationReconciliationIT` over `SyntheticIdentityEnumeration`. Real Supabase admin enumeration: `W2-EXT-STAGE3-REAL-ENUMERATION`. |
| Stage 4 Shadow (event-fed, canary propagation) | DONE_LOCAL (both runtimes and across them) · EXTERNAL (live clean window) | `bea9deb`, `cdd48bc`, `16a4b89`, `a897c34`: V006 / V007, `shadow/*`, relay / backbone ITs, test-only `CanaryStandingProjection`. Working tree: `CanaryProjectionFromRealCommandsIT`; Node producer `src/db/migrations/0053_account_registered_outbox.sql` + `src/lib/account-lifecycle/registration-relay.ts` (`src/test/w2-account-registered-producer.test.ts`, 14 tests); cross-runtime `CrossRuntimeRegistrationRelayIT` (gap 3 below). Live shadow: `W2-EXT-STAGE4-LIVE-SHADOW`. |
| Stage 5 Validation (isolation, fail-closed) | DONE_LOCAL | `fa96bc2`: `Stage5CrossUserIsolationIT`, `Stage5FailClosedValidationIT`, `Stage5PrivilegeMatrixIT`, `Stage5ShadowNonAuthorityProofTest`. Working tree: `Stage5CrossUserIsolationIT` expects a conflicting replay to be **rejected** (S5); its safety assertions are unchanged. |
| Stage 6 Canary — local prep | DONE_LOCAL · EXTERNAL (certification, live run) | `7b321f0`, `34ab7ab`: `stage6/*`, V008 allow-list, `Stage6*` tests. `W2-EXT-STAGE6-CANARY` `localStatus: PASS` (§4.1); §4.2 / §4.3 live evidence external; policy values deferred by `W2-OWN-3`. |
| Stages 7–10 cutover, fencing, stabilise, legacy removal | EXTERNAL | Production authority transfer; forbidden under `DEV_READY`. |
| §M12.1 `AccountStanding` + states | DONE_LOCAL | V003 (`active` / `suspended` / `pending_deletion` / `terminated` only). |
| §M12.1 lifecycle state-machine rules | DONE_LOCAL (`W2-OWN-1`, `W2-OWN-5`) | V014 + the services and tests listed under `W2-OWN-1` above; the grace window (30 days by default, validated 1..365 at startup, re-checked by the V015 primitives) and its tests under `W2-OWN-5`. Staff termination does not depend on the window. |
| §M12.1 platform-global restrictions | DONE_LOCAL (`W2-OWN-2`) | V014 + `account/restriction/*`, `account.restrictions.changed` v1; tests listed under `W2-OWN-2` above. Request-edge enforcement belongs to composition (Stage 6 / 7, EXTERNAL). |
| §M12.1 `RequestAccountDeletion` + `pending_deletion` | DONE_LOCAL | V013 `request_account_deletion` (own user only, repeat = no-op, every refusal writes nothing, later backfill / registration does not undo it) emitting `account.status.changed(deletion_requested)` + `account.deletion_requested` with one correlation id. V014 widens it to `suspended → pending_deletion` (`W2-OWN-1`) and refuses it under `global_lock` (the service refuses a locked account even where the answer would be the repeat no-op). V014 also replaces the body of the V013 `append_account_deletion_requested(uuid, text)` helper (same signature) so `account.deletion_requested` carries `aggregateVersion` = the version its request transition wrote (optional in the v1 contract, now always emitted): the request orders before its cancellation on the one account sequence. `RequestAccountDeletionServiceTest`, `RequestAccountDeletionIT` (the suspended case now expects acceptance, as decided). Composition-absent. The Node runtime still hard-deletes through `auth.admin.deleteUser` (legacy authority, unchanged). |
| §M12.1 immutable audited transitions | DONE_LOCAL | V004 `apply_standing_transition` + append-only transition history; V014 adds the audit actor (set on deletion, cancellation and termination rows; NULL on the generic `active ⇄ suspended` path) and the restriction audit. |
| §M12.1 `account.status.changed` on the backbone | DONE_LOCAL | V013 (S1): one M9.2-envelope outbox row per committed transition (`aggregateVersion = status_version`); `events/AccountEventOutboxStore` + `AccountEventRelays`; `AccountStatusEventProducerIT`, `V013PrivilegeMatrixIT`, `AccountLifecycleGapClosureArchTest` (now also covers the `restriction` package). Composition-absent. |
| §M12.2 missing-user lazy `active` | DONE_LOCAL (synthetic port) · EXTERNAL (real adapter) | S3: `lazy/IdentityConfirmationPort`, `LazyAccountStandingInitializer`; `LazyAccountStandingInitializerTest`, `LazyInitializationRaceIT`. Real confirmation adapter: `W2-EXT-STAGE3-REAL-ENUMERATION`. |
| §M12.2 race with new registrations | DONE_LOCAL (cross-runtime) | `LazyInitializationRaceIT` (Spring side) + `CrossRuntimeRegistrationRelayIT` (Node producer → Node relay → backbone → Spring consumer, gap 3 below). The real Supabase Auth hook stays EXTERNAL (`W2-EXT-STAGE4-LIVE-SHADOW`). |
| §M12.2 / §M12.5 continuous reconciliation + divergence alert | DONE_LOCAL (mechanism) · deferred to EXTERNAL_CERTIFIED (alert levels, `W2-OWN-3`) · EXTERNAL (deployed job) | S4: `init/AccountReconciliationRunner` (off by default, bounded gap-count telemetry, divergence signal, never repairs); `AccountReconciliationRunnerIT`. Deployed job: `W2-EXT-STAGE4-LIVE-SHADOW`. |
| Low findings `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`, `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`, `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` | DONE_LOCAL (mechanism) · still **Low / open** | S5: receipt payload digest + `RegistrationReceiptConflictException` (`RegistrationReceiptPayloadBindingIT`); the test projection rejects a same-version different-standing event; `isCleanWindow(minVolume)`. Per `DEFERRED_EXTERNAL_GATES.md` §4.1 these close only with real operational evidence. |
| Governance metadata | DONE_LOCAL | `migrationGovernance["account-lifecycle"].notes` in `scripts/check-core-runtime-boundaries.ts` (state stays `LEGACY_AUTHORITY`; the note says "DEV_READY(2) is PASS, CLOSED (WAVE2_CLOSURE.md) as a local qualification only", names the closure approval `W2-OWN-4` and the 30-day window `W2-OWN-5`, and says no stage is externally certified), pinned in `src/test/architecture-boundaries.test.ts`: the test reads the status line of this record, requires the note to state the same status, allows PASS only when this table holds no "NOT MET" / "PENDING_REVIEW" row, allows CLOSED only on top of PASS and only when the `W2-OWN-4` row is recorded as decided (and no `W2-OWN-4` row says open), forbids a closure claim the record does not make, and forbids any external-certification claim. |

## Gap 3 — the cross-runtime registration proof

`services/spring-platform/platform-account/src/test/java/dev/kpssos/platform/account/shadow/CrossRuntimeRegistrationRelayIT.java`
(4 tests, Testcontainers PostgreSQL 17, part of `node scripts/spring.mjs test`). Placement: a Spring IT that runs the
Node half as a child process (`src/test/__tests__/cross-runtime/w2-registration-producer-driver.ts`, launched through
the repository's own `node_modules/tsx` by `platform-foundation` test support `CrossRuntimeNode`). A Spring test may
not import Node code and a Node service test may not import another service; a child process keeps both runtimes
real. The driver sits under `__tests__` so the Core-runtime boundary scan treats it as test code, and it takes its
connection strings on stdin, so no database environment name is introduced.

- **Node:** a disposable Core database on the Spring suite's container gets the Supabase stubs and every committed Core
  migration (0000–0053). A plain `INSERT INTO auth.users` fires the real `on_auth_user_created` → `handle_new_user()`
  trigger, which writes one `domain_outbox` row. The production relay (`relayAccountRegisteredOnce` over postgres.js,
  the production Core driver) publishes it to the backbone database that `PostgresEventBackbone` provisions.
- **Spring:** the real `RegistrationBackboneReader` (narrow read-only role), `RegistrationEventValidator` and
  `RegistrationShadowConsumer` over the real Account Lifecycle migrations.
- **Proven:** three Node sign-ups give three `active` standings at version 0, each with exactly one audited
  `null → active` transition and a consumer receipt keyed by the Node outbox row id. No rejection. The envelopes omit
  `aggregateVersion` / `traceparent` and keep `causationId: null`. An at-least-once redelivery (row re-claimed after
  publish) is `ALREADY_PRESENT` on the backbone and changes nothing in Spring; a full replay is pure duplicates. A
  registration for an already-initialized account is a no-op (`bootstrapExisting`, no second audit row). The golden
  vector `contracts/conformance/account.registered.v1.golden.json` is read from Java: the production Node builder
  reproduces it byte for byte (canonical form) and the Spring consumer accepts it.
- **Bug found and fixed:** on real PostgreSQL through postgres.js, the relay stored every envelope as a JSON *string*
  (postgres.js JSON-encodes a value bound to a `jsonb` slot; the PGlite suite never saw it). The Spring consumer
  rejected all of them. Fix in `registration-relay.ts`: bind the envelope as text and cast in SQL
  (`$4::text::jsonb`). The 14 PGlite producer tests still pass.

Not proven here (EXTERNAL): the Supabase Auth hook in a real project, a deployed relay and a live clean window
(`W2-EXT-STAGE4-LIVE-SHADOW`).

## Gate results (local, `main` checkout on Windows, Docker running — not a provider / cloud / hosted-CI claim)

### Review-fix round, 2026-11-12

Fixes for the verified review findings on the staged Wave 2 / 3 gap closure (V014 / V015 are unreleased and were edited
in place; V001–V013 untouched; the V014 pin in `MigrationHistoryImmutabilityTest` was re-pinned to the edited file):
`global_lock` is checked before the idempotent "already requested" / "already cancelled" answers of
`RequestAccountDeletionService` / `CancelAccountDeletionService`; `account.deletion_requested` carries
`aggregateVersion` (V014 replaces the V013 appender body, same signature); the `account.deletion_cancelled` contract
points at the V015 primitive and documents its shared `aggregateVersion` / `correlationId` with the paired
`account.status.changed`; `contracts/README.md` lists both new v1 events; and staff authority now also requires the
staff member's OWN account to be `active` and not under `global_lock` (no standing row fails closed), in the database
(`active_staff_principal`, `AS009`) and in Java (`AllowlistAccountStaffAuthority`). Nothing committed.

| Gate | Command | Result |
|---|---|---|
| Account Lifecycle verify (Testcontainers PostgreSQL 17) | `./mvnw.cmd -B -pl platform-account -am verify` | BUILD SUCCESS (11:57 min), first run: foundation 106 unit + 69 IT, Account Lifecycle 210 unit + 348 IT, 0 failures / errors / skips. New / changed: `StaffOwnAccountAuthorityIT` 3, `StaffPrincipalsTest` 5, `RequestAccountDeletionServiceTest` 9, `CancelAndTerminateServiceTest` 10, `RequestAccountDeletionIT` 11, `CancelAccountDeletionIT` 12, `TerminateAccountIT` 10, `AccountRestrictionIT` 13 |
| Contracts + architecture vitest | `npx vitest run packages/contracts src/test/architecture-boundaries.test.ts` | 19 files, 675 tests passed |
| Typecheck | `npm run -s typecheck` | exit 0 |
| Contracts | `npm run -s contracts:generate` then `npm run -s contracts:check` | regenerated (description / source text only); all targets present, current, orphan-free |

Not re-run in this round: lint, `test:boundaries`, the full vitest suite and the other Spring modules' integration tests
(`node scripts/spring.mjs test` — the application ITs also migrate the chain through the edited V014, so they remain
to be re-run before commit).

### Closure round (W2-OWN-5 / W2-OWN-4 / W3-OWN-5), 2026-11-11

Run sequentially on the working tree at `0a8ee17` plus every uncommitted change of this round (the earlier W2-OWN-1 /
W2-OWN-2 / W3-OWN-4 / W3-N6 / W3-N7 work, then V015 + the grace-window code and tests, the governance notes, the
status-pin test and these records). Nothing committed.

| Gate | Command | Result |
|---|---|---|
| Account Lifecycle verify (Testcontainers PostgreSQL 17) | `node scripts/spring.mjs -- -B -pl platform-account -am verify` | PASS — BUILD SUCCESS (8:51 min): foundation 106 unit + 69 IT, Account Lifecycle 205 unit + 343 IT, 0 failures / errors / skips. The first run had one failure, `AccountLifecycleSchemaIT.upgradeFromADatabaseAlreadyAtV002Succeeds` (expected 10 tables, found 9: its upgrade-path count still included the table V015 drops); the count was corrected to 9 (the same exact table list as the fresh-install assertion), and the full command was re-run green. New / changed tests in that run: `AccountDeletionGracePeriodTest` 3, `AccountDeletionGracePeriodStartupIT` 3, `V015PrivilegeMatrixIT` 4, `TerminateAccountIT` 10, `CancelAccountDeletionIT` 11, `CancelAndTerminateServiceTest` 8, `V014PrivilegeMatrixIT` 3, `AccountTransitionMatrixIT` 5, `AccountRestrictionIT` 13, `AccountStatusEventProducerIT` 9, `AccountLifecycleSchemaIT` 8 |
| Spring check (all modules, no Docker) | `node scripts/spring.mjs check` | PASS — BUILD SUCCESS, 7/7 modules, unit + ArchUnit: foundation 106, Account Lifecycle 205, Curriculum Registry 124, Exam Catalog 31, Preparation 132, application 126 |
| Typecheck | `npm run -s typecheck` | PASS — exit 0 |
| Lint | `npm run -s lint` | PASS — exit 0, 0 errors, 14 warnings (the same 14 pre-existing `no-unused-vars` warnings) |
| Core-runtime boundaries | `npm run -s test:boundaries` | PASS — 1799 files scanned, no unexpected violations, 0 residual gaps |
| Contracts | `npm run -s contracts:check` | PASS — every generated target present, current and orphan-free |
| Unit + cross-service e2e | `npx vitest run --reporter=dot` | PASS — 293 files passed, 1 skipped (294); 4321 tests passed, 26 skipped (4347); first run clean, no timeout reruns needed |

Not re-run in this round: the full `node scripts/spring.mjs test` (the Curriculum Registry / Exam Catalog / Preparation /
application integration tests, including `WaveThreeCrossRuntimeE2EIT` and `LocalBootstrapIT`, which also migrate the
chain up to V015) and `npm run -s curriculum:check` (no curriculum input changed). Their last results are the earlier
run below, which predates V015.

### Earlier run of this round (before W2-OWN-5)

The gates ran sequentially on the working tree at `0a8ee17` plus the uncommitted W2-OWN-1 / W2-OWN-2 / W3-OWN-4
implementation, the W3-N7 forwarding wiring, the two cross-runtime proofs and these records (nothing committed).
Wave 2 and Wave 3 share this one run. After the review-correction round (fence rewrite in
`selected-preparation-contract.test.ts`, the PENDING_REVIEW extension of the status pin, governance notes and these
records; no Spring file changed) typecheck, lint, `test:boundaries`, `contracts:check`, `curriculum:check` and vitest
were re-run with the results below; the Spring row is the earlier run, unchanged because no Spring source or test
changed.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run -s typecheck` | PASS — exit 0, 0 errors |
| Lint | `npm run -s lint` | PASS — exit 0, 0 errors, 14 warnings (the same 14 pre-existing `no-unused-vars` warnings in 8 files as the earlier record) |
| Core-runtime boundaries | `npm run -s test:boundaries` | PASS — 1799 files scanned, no unexpected violations, 0 residual gaps |
| Contracts | `npm run -s contracts:check` | PASS — every generated target present, current and orphan-free (includes the two new account event contracts and the bound selected-Preparation transport) |
| Curriculum | `npm run -s curriculum:check` | PASS — up to date |
| Unit + cross-service e2e | `npx vitest run --reporter=dot` | PASS — 293 files passed, 1 skipped (294); 4321 tests passed, 26 skipped (4347) after the review-correction round (one new fence test; the earlier run had 4320 / 4346); first run clean, no timeout reruns needed |
| Spring verify (Testcontainers) | `node scripts/spring.mjs test` | PASS — BUILD SUCCESS, 7/7 modules, 1404 tests, 0 failures / errors / skips: foundation 106 + 69, Account Lifecycle 202 + 334 (incl. `CrossRuntimeRegistrationRelayIT` 4), Curriculum Registry 124 + 81, Exam Catalog 31 + 24, Preparation 132 + 85, application 126 + 90 (incl. `WaveThreeCrossRuntimeE2EIT` 5), unit + IT, 13:42 min |

The skipped vitest tests are the live-PostgreSQL lanes (they skip without their `TEST_*_DATABASE_URL`). The Spring
cross-runtime ITs need `node` on `PATH` and the repository's `node_modules` (they fail, never skip, without them).

**Code fixed by this round's proofs (Wave 2 / 3 caused):** `src/lib/account-lifecycle/registration-relay.ts` —
envelope bound as text and cast in SQL (`$4::text::jsonb`), see "Gap 3".

**Fences and pins changed in this round.** Most are extended. Some were relaxed or reversed; each of those is marked
below with the decision that relaxed it, so "none loosened" does not describe this round.

Closure round (W2-OWN-5 / W2-OWN-4 / W3-OWN-5):

- `src/test/architecture-boundaries.test.ts` — **extended and relaxed by `W2-OWN-4` / `W3-OWN-5`.** Relaxed: a note may
  now state "PASS, CLOSED" when the closure record's status line says CLOSED (before, any CLOSED claim failed). Extended
  in the same change: CLOSED is accepted only on top of PASS, only when the wave's closure-approval row (`W2-OWN-4` /
  `W3-OWN-5`) is recorded as "decided 2026-11-11 by delegated owner authority" and no row for it says open, and a
  carve-out named in the status line must be named by every note of that wave. Unchanged: the note must repeat the
  recorded status, PASS needs an exit table with no NOT MET / PENDING_REVIEW row, a closure the record does not state
  is forbidden, external certification is forbidden, `LEGACY_AUTHORITY` is required.
- `V014PrivilegeMatrixIT` — **narrowed because V015 dropped the objects (`W2-OWN-5`):** its lists no longer contain the
  3-argument `cancel_account_deletion` / `terminate_expired_account_deletion`, `deletion_grace_period()` and
  `account_deletion_policy`. Replaced by `V015PrivilegeMatrixIT`: the 4-argument primitives runtime-only, the
  `deletion_grace_window(integer)` helper callable by nobody, the four retired objects proven absent, install-ordering
  convergence and the startup guard (repairs, or fails closed without the reconciler).
- `AccountRestrictionIT` "no raw DML" list — the `INSERT INTO account_deletion_policy` probe (table dropped by V015) is
  replaced by a probe that the runtime cannot call the internal `deletion_grace_window(30)`.
- `TerminateAccountIT` / `CancelAccountDeletionIT` / `AccountTransitionMatrixIT` — the "no configured policy fails closed"
  case is gone with the policy row (`W2-OWN-5` sets a default); it is replaced by the database refusing a missing or
  out-of-bounds window (0 / -1 / 366 / NULL, `AS007`, no write). Windows of milliseconds seeded into the policy row are
  replaced by the real 30-day default with the request's audit row moved back in time (test-only helper
  `AccountLifecycleSeeds.backdateDeletionRequest`: owner connection, append-only trigger suspended for that one UPDATE
  inside one transaction).
- `AccountLifecycleSchemaIT` — exact table list 10 → 9 and the upgrade-path count 10 → 9 (V015 drops
  `account_deletion_policy`).
- Extended: `MigrationHistoryImmutabilityTest` pins V015; `services/read-api/src/__tests__/scope-fence.test.ts` Flyway
  chain V001–V015 with V015 pinned by name and free of read-api objects; `AccountLifecycleRuntimePrivilegeGuard` checks
  the V015 signatures and NO EXECUTE on the window helper (and no longer the dropped table).

Earlier in this round:

- `src/test/architecture-boundaries.test.ts` — **relaxed by this round's closure work (not an owner decision).** The pin
  used to require the status PARTIAL and forbid any PASS or CLOSED claim. It now accepts PASS or PARTIAL from the
  closure record, PASS only when the record's exit table holds no "NOT MET" or "PENDING_REVIEW" row, and a closure
  claim only when the record states it. Unchanged: the note must repeat the recorded status, external certification is
  forbidden, `LEGACY_AUTHORITY` is required.
- `scripts/check-core-runtime-boundaries.ts`: the four Wave 2 / 3 governance notes state the recorded statuses (states
  unchanged: `LEGACY_AUTHORITY`).
- `src/test/preparation-baseline-fence.test.ts` — A1 **relaxed by `W3-OWN-4`**: the bound-transport allowlist gains
  `preparation.get-selected-preparation.v1.json` (still no create / select transport). A5 **reversed by `W3-OWN-4`**:
  it used to require `matchIfMissing = false` (selected route off by default) and now requires `matchIfMissing = true`
  (route on by default; the flag is only a kill switch).
- Selected-Preparation contract pins — **relaxed by `W3-OWN-4`**: the hash pin in
  `migrated-baseline-preparation-contract.test.ts` moves to the bound schema, and the former "transport NOT BOUND"
  checks (`selected-preparation-contract.test.ts`, the bound-manifest list in `migrated-baseline-preparation-contract.test.ts`,
  Spring `PreparationTransportStructureTest`, `SelectedPreparationContractTest`, `MigratedBaselinePreparationContractTest`)
  now require exactly the one bound internal GET (exact text, no other method, no client-controlled identity). The BFF
  check in `selected-preparation-contract.test.ts` no longer claims "nothing in the BFF changed": it follows the import
  graph and pins exactly one BFF consumer, `src/app/(app)/dashboard-data.ts` through `learner-home-scope.ts` (the only
  importer of the adapter); the name-based check stays as well.
- Deletion expectations — **relaxed by `W2-OWN-1`**: `RequestAccountDeletionServiceTest` and `RequestAccountDeletionIT`
  used to expect a suspended account's deletion request to be refused and now expect it to be accepted.
- Extended: `services/read-api/src/__tests__/scope-fence.test.ts` (Flyway chain V001–V014, V014 pinned by name and free
  of read-api objects); the `packages/contracts` account manifest list and count (40 → 42); Spring
  `AccountLifecycleSchemaIT` (table list 7 → 10), `MigrationHistoryImmutabilityTest` (pins V014),
  `AccountLifecycleGapClosureArchTest` (covers `restriction`). Five Testcontainers tests that reached `pending_deletion` / `terminated` through the generic primitive (now
  forbidden by the matrix, `W2-OWN-1`) reach them through the real request / termination paths (`AccountLifecycleSeeds`).
- Test support added: `platform-foundation` `CrossRuntimeNode` (child-process launcher), `ShadowBackboneHarness`
  exposes its backbone JDBC URL; Node drivers under `src/test/__tests__/cross-runtime/`.

## Slice commits

| Slice | Commits |
|---|---|
| W2-A contracts | `172c9da`, `458d4b4` |
| W2-B provisioning | `9337d3e`, `06eabf0` |
| W2-C existing-user initialization | `2fbd545` |
| W2-D registration shadow | `bea9deb`, `cdd48bc`, `16a4b89`, `a897c34` |
| W2-E Stage-5 validation | `fa96bc2` |
| Stage-6 local prep | `7b321f0`, `34ab7ab` |
| Gap closure (Spring S1–S5, Node N1–N2) | `97336e9`, `ed6ee53`, record `0a8ee17` |
| Owner decisions W2-OWN-1 / W2-OWN-2, gap 3 cross-runtime proof | working tree at this record (not committed) |
| Owner decisions W2-OWN-5 (V015 grace window) / W2-OWN-4 (closure) | working tree at this record (not committed) |

(`668e6d6` / `46810cc` belong to the security track's "Wave 2", not migration Wave 2.)

## Owner actions

| Id | Action | State |
|---|---|---|
| `W2-OWN-1` | Lock the standing transition matrix. | **Decided 2026-11-11 by delegated owner authority** (see above); implemented. |
| `W2-OWN-2` | Define the platform-global restriction vocabulary. | **Decided 2026-11-11 by delegated owner authority**; implemented. |
| `W2-OWN-3` | Stage-6 Policy Register items 1–8 and the divergence alert levels. | **Decided 2026-11-11 by delegated owner authority:** deferred to `EXTERNAL_CERTIFIED`; not blocking `DEV_READY`. |
| `W2-OWN-4` | Approve the Wave 2 `DEV_READY` closure. | **Decided 2026-11-11 by delegated owner authority:** approved, conditional on no NOT MET row after `W2-OWN-5` (met); Wave 2 is PASS, CLOSED, local only. |
| `W2-OWN-5` | Set the deletion grace-window length. | **Decided 2026-11-11 by delegated owner authority:** 30 days by default, configurable 1..365 days with fail-closed startup validation; implemented (V015 + `kpss.platform.account.deletion.grace-period-days`). A deployed deletion workflow (§M40) still needs its EXTERNAL gates. |

## Remaining work (none of it reopens `DEV_READY(2) — PASS, CLOSED`)

- An independent review of the V014 / V015 / restriction / cancel / terminate implementation and of the cross-runtime
  tests (the build agents' own runs are not a review).
- Composing the deletion services (who runs the expired-request sweep, and how often) is later, non-authoritative
  wiring; no scheduler exists.
- Everything external in `DEFERRED_EXTERNAL_GATES.md` §4.

## What is NOT certified (`EXTERNAL_CERTIFIED(2)`)

`DEFERRED_EXTERNAL_GATES.md` §4 / §4.0: `W2-EXT-STAGE2-DEPLOYED`, `W2-EXT-STAGE3-REAL-ENUMERATION`,
`W2-EXT-STAGE4-LIVE-SHADOW`, `W2-EXT-STAGE6-CANARY` (§4.1, with §4.2 / §4.3 live evidence). Each is
`blockingForDevelopment: NO` and `blockingForProductionCutover: YES`. Nothing in this record is, or may be read as,
external evidence.

## History

A second record of 2026-11-11 (uncommitted) stated `DEV_READY — PASS`, not CLOSED, with `W2-OWN-4` (closure approval)
and `W2-OWN-5` (grace-window length; system termination refused without it) open. This version records both as decided
2026-11-11 by delegated owner authority, implements `W2-OWN-5` (V015 + the validated property) and, since no NOT MET
row remains, records the approved closure: PASS, CLOSED, local only.

The first record of 2026-11-11 (`0a8ee17`) was `DEV_READY — PARTIAL` with three unmet local requirements (gaps 1–3
above) and owner actions `W2-OWN-1` … `W2-OWN-4` open. Its gate run (working tree at `194d063` plus the gap closure):
typecheck, lint (14 pre-existing warnings), `test:boundaries` (1797 files), `contracts:check`, `curriculum:check` all
PASS; vitest 291 files / 4278 tests passed, 26 skipped; Spring 1323 tests, 0 failures. The fences narrowed in that
closure (`account-lifecycle-contracts.test.ts` W2-B, `preparation-baseline-fence.test.ts` A5, read-api
`scope-fence.test.ts`) are unchanged in intent; this round changes them as listed under "Gate results" (extended, or relaxed by the
named decision).
