# Deferred External Certification Gates — Ledger

| Field | Value |
|---|---|
| **Document** | `docs/architecture/DEFERRED_EXTERNAL_GATES.md` |
| **Status** | **CANONICAL EXECUTION GOVERNANCE COMPANION** — subordinate to `MIGRATION_ROADMAP.md` (execution authority) and `PLATFORM_ARCHITECTURE.md` (target authority). It does not outrank either. |
| **Target Architecture** | **UNCHANGED / CLOSED.** This document changes nothing in `PLATFORM_ARCHITECTURE.md`. Bounded-context ownership, runtime ownership, the Preparation / Learning models, Question Bank / Content Delivery / Assessment boundaries, AI ownership, Go Realtime Game ownership, database ownership, the security model, event/outbox semantics, the §M8 state machine, writer fencing, rollback semantics, deletion-resurrection protections, migration-credential retirement, and the no-fabricated-history rule are all untouched. |
| **Purpose** | Track the real external / cloud / provider / hosted-CI **certification gates that are intentionally deferred** while development proceeds at zero infrastructure cost, and record exactly what each gate needs before it can be certified. |
| **Hard rule** | **This document NEVER converts local evidence into external certification.** A local drill result is recorded under `localStatus` only. `externalStatus` moves to `CLOSED` / `CERTIFIED` **only** with real external evidence, attached and independently re-audited. |
| **Companion of** | `MIGRATION_ROADMAP.md` §M8.1 (execution governance gates — `DEV_READY` / `EXTERNAL_CERTIFIED`), §M10 (Wave 0), §M11 (Wave 1), §M12 (Wave 2 — Account Lifecycle, Stages 2–4 and Stage 6), §M13 (Wave 3 — Exam Catalog / Curriculum Registry / Preparation), §M14 (Wave 4 — Read / Projection Decoupling). |
| **Safety** | Documentation / governance only. No application code, schema, migration, RLS, Supabase, dependency, Docker, CI, or infrastructure change is made by this document. No secret values appear here — secret **names** only. |

---

## 1. Why this ledger exists

The user cannot spend money on infrastructure for approximately two months. The
migration must continue as **zero-cost local development** while preserving the
exact paid / cloud **Final Target Architecture**.

The previous implicit execution rule —

> "Wave N+1 cannot begin until all external evidence for Wave N is closed."

— is **superseded** by the dual-gate model defined canonically in
`MIGRATION_ROADMAP.md` §M8.1:

- **`DEV_READY(N) = PASS`** may unlock **local implementation / local shadow**
  validation of Wave N+1.
- **`EXTERNAL_CERTIFIED(N)`** is required **before any dependent production
  cutover / authority transfer / writer fencing / legacy retirement** for that
  context.

This is **not** a weakening of the target and **not** a weakening of production
cutover safety. It only lets later-wave *local* work proceed while the *external*
certification for earlier waves is explicitly, visibly deferred here.

**Local evidence must never be represented as external evidence.**

---

## 2. Ledger schema

Every entry below carries these fields. Status vocabularies are bounded enums.

| Field | Meaning |
|---|---|
| `gateId` | Stable identifier for the external gate. |
| `wave` | The canonical migration wave the gate belongs to. |
| `requirement` | The real-world external condition the gate certifies. |
| `localStatus` | Zero-cost / local / hermetic qualification result. |
| `externalStatus` | Real external / cloud / provider / hosted-CI qualification result. |
| `blockingForDevelopment` | Whether an unmet gate blocks *local* implementation of dependent later waves. |
| `blockingForProductionCutover` | Whether an unmet gate blocks a dependent *production* cutover / authority transfer. |
| `requiredInfrastructure` | The external infrastructure that must be provisioned to execute the gate. |
| `requiredSecretNames` | Canonical secret / config **names** only — never values. |
| `requiredEvidence` | The concrete external artifacts that would certify the gate. |
| `estimatedExecutionSteps` | The bounded step list to execute the gate once funded. |
| `dependencyGateIds` | Other gates that must be certified first. |
| `status` | Overall governance status of the gate. |
| `lastVerifiedAt` | Date the recorded statuses were last checked. |

### `localStatus` enum

| Value | Meaning |
|---|---|
| `PASS` | Local / hermetic evidence complete and green. |
| `IN_PROGRESS` | Local work started, not complete. |
| `BLOCKED` | Local work cannot complete due to a local blocker. |
| `NOT_APPLICABLE` | No local analogue exists for this gate. |

### `externalStatus` enum

| Value | Meaning |
|---|---|
| `OPEN` | External certification not started; no specific blocker beyond "not executed". |
| `OPEN_BLOCKED_EXTERNAL_BILLING` | Blocked by paid-plan / billing unlock at the provider or CI host. |
| `OPEN_EXTERNAL_INFRA_REQUIRED` | Blocked pending provisioning of external infrastructure (DBs, runners). |
| `OPEN_DEPLOYED_ENV_REQUIRED` | Requires a real deployed environment (staging or production-readonly window). |
| `OPEN_DEPENDS_ON_REAL_ARTIFACT` | Blocked until a prerequisite gate produces a real external artifact. |
| `CLOSED` | External certification complete with real, attached, re-audited evidence. |
| `CLOSED_KNOWN_UNAVAILABLE_PLAN_LIMITED` | Question resolved by external observation: the capability is unavailable under the current plan; no paid upgrade performed. Not a blocker. |

### `status` enum

| Value | Meaning |
|---|---|
| `DEFERRED` | Intentionally postponed under zero-cost development; local analogue (if any) is green. |
| `BLOCKED` | Cannot progress even if funded, pending a dependency or decision. |
| `CERTIFIED` | External certification complete; the gate no longer constrains dependent cutovers. |
| `CLOSED_EVIDENCE_ONLY` | The underlying question is answered by external evidence, but this was never a "pass/fail capability" gate (e.g. a plan-limitation fact). Not re-opened as a blocker. |

---

## 3. Current Wave-0 deferred external gates

> All four gates below are **`blockingForDevelopment: NO`** under the §M8.1
> dual-gate model, and **`blockingForProductionCutover: YES`** for any context
> whose cutover depends on them. None may be marked `CERTIFIED` without real
> external evidence.

### 3.1 `W0-EXT-E1` — Critical browser journeys in hosted CI

| Field | Value |
|---|---|
| `gateId` | `W0-EXT-E1` |
| `wave` | Wave 0 — Safety Baseline (§M10) |
| `requirement` | The critical current browser journeys (login → create Preparation → study → dashboard → assessment → AI → account) execute in **hosted CI** on a real runner, not only on a local machine. |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A usable GitHub Actions hosted runner (billing / spending limit unlocked for the repository or org). |
| `requiredSecretNames` | Existing CI test secrets already referenced by `ci.yml` / `restore-validation.yml` (names only; no new secret introduced by this gate). |
| `requiredEvidence` | A hosted-CI run of the M38 critical-journey suite: run URL, commit SHA, per-journey pass/fail, artifact of the journey report. |
| `estimatedExecutionSteps` | 1. Unlock hosted-runner billing (human approval). 2. Trigger the existing journey workflow on `main`. 3. Attach the run URL + journey report to this entry. 4. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-09-07 |

**Known local evidence:** the critical-journey registry
(`src/test/migration/e2e/journey-registry.ts`) holds **24** journeys — **14**
`CURRENTLY_RUNNABLE` (all PASS locally) and **10** `FUTURE_CONTEXT_REQUIRED`
(architecture-dependent, correctly gated until their target contexts exist).
This is local evidence only. No payment is recommended and nothing is triggered
by this document.

### 3.2 `W0-EXT-G6-BACKUP` — Real persistent backup artifacts for the 8 service DBs

| Field | Value |
|---|---|
| `gateId` | `W0-EXT-G6-BACKUP` |
| `wave` | Wave 0 — Safety Baseline (§M10) |
| `requirement` | Real, persistent backup artifacts exist for each of the 8 standalone service databases (not synthetic, not local-only). |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` (for any service-DB context cutover / legacy retirement that depends on a proven backup path) |
| `requiredInfrastructure` | Reachable provider PostgreSQL instances for the 8 service DBs, plus the artifact store already wired in `.github/workflows/service-db-backup.yml`. |
| `requiredSecretNames` | `PLANNER_DATABASE_URL` · `PROGRESS_DATABASE_URL` · `EXAMS_DATABASE_URL` · `SETTINGS_DATABASE_URL` · `ANALYTICS_DATABASE_URL` · `SOCIAL_DATABASE_URL` · `AI_DATABASE_URL` · `GAME_DATABASE_URL` *(names only — no values in this document)* |
| `requiredEvidence` | For each of the 8 DBs: a real `pg_dump --no-owner --no-privileges --format=plain --schema=public` artifact + its `manifest-<id>.json` (`dumpSha256`, `capturedAt`, `workflowRunId`, no connection string) from a hosted `service-db-backup.yml` run. |
| `estimatedExecutionSteps` | 1. Provision the 8 provider DBs. 2. Configure the 8 canonical secret **names** with real values outside this document (human approval). 3. Run `service-db-backup.yml`. 4. Confirm 8/8 artifacts + manifests + C-01 auth/storage guard pass. 5. Attach run URL + manifest SHAs. 6. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-09-07 |

**Known local evidence:** 8/8 real **local** PostgreSQL dump drill PASS
(`pg_dump` against local dedicated service DBs). Local only — not external
certification. `service-db-backup.yml` exists but produces no artifact until the
eight `<SVC>_DATABASE_URL` secrets are configured with real values.

### 3.3 `W0-EXT-G6-RESTORE` — Real backup artifact → safe external scratch restore

| Field | Value |
|---|---|
| `gateId` | `W0-EXT-G6-RESTORE` |
| `wave` | Wave 0 — Safety Baseline (§M10) |
| `requirement` | A real backup artifact is restored into **safe external scratch** PostgreSQL infrastructure and verified (schema parity, table parity, row-count parity), proving the artifact → recovery path end-to-end off a developer machine. |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Safe external scratch PostgreSQL instance(s) whose host / database name contain `scratch` or `test` (the harness safety guard rejects anything else) and whose project ref is not a known production ref. |
| `requiredSecretNames` | `CORE_SCRATCH_DATABASE_URL` · per-service scratch DB URL name(s) as chosen at provisioning time · `KPSS_SCRATCH_RESTORE_CONFIRM` *(names only — no values)* |
| `requiredEvidence` | Per DB: `{ dbId, restoredAt, sourceDumpSha256, tablesPresent[], rowCountByCriticalTable{}, schemaParity, durationMs }` captured from a restore into external scratch — the shape the harness already produces for the synthetic path, captured for real. |
| `estimatedExecutionSteps` | 1. Certify `W0-EXT-G6-BACKUP`. 2. Provision safe external scratch PostgreSQL. 3. Configure the scratch URL name(s) + `KPSS_SCRATCH_RESTORE_CONFIRM` outside this document. 4. Restore each real artifact into scratch. 5. Verify schema / table / row-count parity. 6. Attach the per-DB result records. 7. Independent re-audit. |
| `dependencyGateIds` | `W0-EXT-G6-BACKUP` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-09-07 |

**Known local evidence:** PG16 source → real `pg_dump` → PG17 local scratch →
8/8 table parity → row-count parity → schema parity (the real local G6 drill).
Local only — not external certification.

### 3.4 `W0-EXT-RED-BASELINE` — Recorded real operational RED baseline

| Field | Value |
|---|---|
| `gateId` | `W0-EXT-RED-BASELINE` |
| `wave` | Wave 0 — Safety Baseline (§M10) |
| `requirement` | A real operational RED (Rate / Errors / Duration) baseline is recorded from a **deployed** environment, against the §O36 targets, so later waves can detect regression from a real starting point. |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A deployed environment — **staging** or a bounded **production-readonly observation window**. Hermetic / local provenance does **not** qualify. |
| `requiredSecretNames` | Observability export configuration name(s) as chosen at provisioning time (OTLP endpoint / auth header names) — names only, no values. |
| `requiredEvidence` | A recorded RED baseline dataset with **deployed provenance** (environment name, time window, per-surface Rate/Errors/Duration percentiles), covering the instrumented runtime surfaces, plus the §O36 comparison. |
| `estimatedExecutionSteps` | 1. Stand up staging (or schedule a production-readonly window — human approval). 2. Point the existing OTel instrumentation at a real collector/backend. 3. Record the baseline over a bounded window. 4. Attach the dataset + provenance. 5. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-09-07 |

**Known local evidence:** 10/10 runtime surfaces instrumented; RED instrumentation
validated locally. Local / hermetic provenance **must not** qualify as the
operational baseline.

---

## 4. Current Wave-2 deferred external gates

> This entry is **`blockingForDevelopment: NO`** under the §M8.1 dual-gate
> model — Stage-6 LOCAL PREP (commit `7b321f0ae4da6dac5ec6a5c2a4eb31eeb8b0414a`,
> branch `stage6-local-prep`) proceeded and closed **DEV_READY PASS** without
> it. It is **`blockingForProductionCutover: YES`**: `MIGRATION_ROADMAP.md`
> §M12.4 Stage 6 ("authoritative for a staff-only cohort") is a SCOPED
> authority transfer (§M8.1 — `EXTERNAL_CERTIFIED` required before
> `TARGET_AUTHORITY`, production writer fencing, production authority
> transfer). This blocks, specifically: **REAL Stage-6 execution**, **scoped
> `TARGET_AUTHORITY` for the staff cohort**, and **any production writer
> transition for staff-cohort accounts** — not only a full Stage-7 cutover.
> None of §4's three subsections may be marked `CERTIFIED` / treated as
> satisfied without real external evidence exactly as scoped below.

**This ledger separates three distinct lifecycle moments** — collapsing them
into one gate previously produced a circular requirement
(`W2_STAGE6_EXTERNAL_GATE_CIRCULAR_CERTIFICATION`, remediated here):

| Moment | Subsection | When evidence is collectable |
|---|---|---|
| **A. Pre-execution external certification** | §4.1 | Before the FIRST real Stage-6 authoritative staff write — a real deployed, non-authoritative target is sufficient; no live canary traffic is required or permitted as evidence here. |
| **B. Live Stage-6 operational evidence** | §4.2 | Only AFTER §4.1 is `CERTIFIED` **and** real Stage-6 execution has been separately, explicitly authorized. |
| **C. Stage-6 "canary clean" exit evidence** | §4.3 | Evaluated from §4.2's evidence — determines readiness to progress toward Stage 7. It is the Stage-6 **exit** gate, not the qualification to **enter** Stage 6. |

**Real Stage-6 authorization sequence** (informational — no step below is
authorized by this document; this documentation round authorizes none of
them):

1. Stage-6 LOCAL PREP: `DEV_READY PASS / CLOSED` *(done — commit `7b321f0`)*.
2. Target MAY be provisioned/deployed in a **NON-AUTHORITATIVE** state.
3. Pre-execution external evidence (§4.1, categories A–J) is collected.
4. Independent external certification closes the pre-execution gate
   (§4.1 `externalStatus` → `CLOSED`, `status` → `CERTIFIED`).
5. `EXTERNAL_CERTIFIED` MAY then be satisfied for Stage-6 entry — subject to
   a SEPARATE, explicit governance approval; certification alone does not
   self-authorize entry.
6. Only then may REAL Stage-6 staff-canary authority be separately
   authorized.
7. Live operational evidence (§4.2) is collected while Stage 6 runs.
8. The "canary clean" exit gate (§4.3) is evaluated against that evidence.
9. Only if §4.3 passes may progression toward Stage 7 be considered.

### 4.0 Wave 2 Stages 2–4 external gates and wave-level status (added 2026-11-11)

> Wave-level status: **`DEV_READY(2)` — PASS, CLOSED (2026-11-11)** (local qualification only, not
> `EXTERNAL_CERTIFIED(2)`; closure record: `WAVE2_CLOSURE.md`). The three local §M12 gaps of the earlier PARTIAL record
> are closed: the transition matrix (`W2-OWN-1`) and the restriction vocabulary (`W2-OWN-2`), both built in V014, and the
> cross-runtime registration proof (`CrossRuntimeRegistrationRelayIT`). The deletion grace window is 30 days by default
> (`W2-OWN-5`, built in V015 + `kpss.platform.account.deletion.grace-period-days`, validated 1..365 at startup). The
> closure was approved under `W2-OWN-4` once no NOT MET row remained. All four decided 2026-11-11 by delegated owner
> authority. The CLOSED status is a local closure only; it certifies nothing external. The three gates below cover the
> external halves of §M12.4 Stages 2–4. All are
> **`blockingForDevelopment: NO`** and **`blockingForProductionCutover: YES`**; none may be marked `CERTIFIED`
> without real, attached, independently re-audited external evidence.

| Field | `W2-EXT-STAGE2-DEPLOYED` | `W2-EXT-STAGE3-REAL-ENUMERATION` | `W2-EXT-STAGE4-LIVE-SHADOW` |
|---|---|---|---|
| `wave` | Wave 2 — Account Lifecycle (§M12.4 Stage 2) | Wave 2 (§M12.2, §M12.4 Stage 3) | Wave 2 (§M12.2, §M12.3, §M12.4 Stage 4, §M12.5) |
| `requirement` | The Spring platform with the Account Lifecycle context runs **deployed in a non-production environment** with its own schema / role, `/health/ready` and OTel green ("deployed non-prod"). | A real, certified Supabase Auth **administrative identity-enumeration adapter** (replacing `SyntheticIdentityEnumeration`) and a real **identity-confirmation adapter** for `IdentityConfirmationPort` (lazy init); the backfill runs against the real enumeration and reaches 100 % enumeration ↔ standing parity with zero unexplained gaps. | The real `account.registered` producer path (the Supabase sign-up trigger of migration 0053 in the real Core DB, or an approved Auth hook) + a deployed relay feed the deployed shadow consumer; the projection propagates to a canary over a real clean window; the `AccountReconciliationRunner` runs continuously as a deployed job with the divergence alert wired to real monitoring. |
| `localStatus` | `PASS` (Testcontainers ITs, local container smoke) | `PASS` for the mechanism (synthetic enumeration / confirmation, restartable, tombstone-safe, race ITs) | `PASS` — each runtime proven locally and across runtimes: `CrossRuntimeRegistrationRelayIT` runs the real Core trigger (0053) and the real Node relay into the backbone and the real Spring consumer on one local PostgreSQL 17 (`WAVE2_CLOSURE.md` gap 3) |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` | `OPEN_EXTERNAL_INFRA_REQUIRED` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) | `NO` (per §M8.1) | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` | `YES` | `YES` |
| `requiredInfrastructure` | A non-production deployment target and PostgreSQL for the platform. | Supabase project admin access through an approved admin / export interface (never a direct `auth.users` query). | The deployed Stage-2 target, the real Core DB trigger, a backbone database, monitoring for the divergence alert. |
| `requiredSecretNames` | `KPSS_PLATFORM_DB_URL`, `KPSS_PLATFORM_DB_USER`, `KPSS_PLATFORM_DB_PASSWORD`, `KPSS_PLATFORM_MIGRATION_DB_URL`, `KPSS_PLATFORM_MIGRATION_DB_USER`, `KPSS_PLATFORM_MIGRATION_DB_PASSWORD` (names only) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE` — held only by the approved enumeration adapter, never by the Account Lifecycle runtime (names only) | `EVENT_BACKBONE_DATABASE_URL`, `DATABASE_URL` (names only) |
| `requiredEvidence` | Deployment manifest + commit SHA; health / OTel observations. | Adapter certification record; enumeration run log with cursor checkpoints; parity report (counts only, no identities). | Relay lag + consumer receipt counts over a defined window; reconciliation gap-count series; one triggered and acknowledged divergence alert. |
| `estimatedExecutionSteps` | 1. Provision (human approval, cost). 2. Deploy. 3. Observe health / OTel. 4. Attach. 5. Re-audit. | 1. Approve the admin interface (human). 2. Implement + certify the adapters. 3. Run the backfill. 4. Attach parity. 5. Re-audit. | 1. Certify `W2-EXT-STAGE2-DEPLOYED`. 2. Deploy the producer path, relay and runner. 3. Observe a clean window. 4. Attach. 5. Re-audit. |
| `dependencyGateIds` | *(none)* | `W2-EXT-STAGE2-DEPLOYED` | `W2-EXT-STAGE2-DEPLOYED`, `W2-EXT-STAGE3-REAL-ENUMERATION` |
| `status` | `DEFERRED` | `DEFERRED` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-11 | 2026-11-11 | 2026-11-11 |

**Low findings — mechanism update (2026-11-11, not a closure).** The working tree adds local mechanisms for the
three Low findings carried in §4.1 (receipt payload digest + conflicting-replay rejection; projection rejection of a
same-version different standing; clean-window rejection counting with a minimum volume). Per §4.1 these findings stay
**Low / open** until real operational evidence closes them; the table in §4.1 is unchanged.

### 4.1 `W2-EXT-STAGE6-CANARY` — Account Lifecycle Stage 6, PRE-EXECUTION external certification

**Scope note (binding on this entire subsection):** this gate certifies
**only** evidence obtainable **before** the first real Stage-6 authoritative
staff write. It does **not** require — and must never be read as requiring —
executing a real authoritative Stage-6 command, an observed live traffic
window, or an observed "canary clean" dataset. Those are §4.2 / §4.3
evidence, collected **only after** this gate reaches `CERTIFIED` **and** a
separate governance decision authorizes real Stage-6 entry (steps 5–6 above).

| Field | Value |
|---|---|
| `gateId` | `W2-EXT-STAGE6-CANARY` |
| `wave` | Wave 2 — Account Lifecycle (§M12.4 Stage 6 — staff-only canary; **this gate is PRE-EXECUTION qualification only** — see the scope note above) |
| `requirement` | Before Account Lifecycle may become **authoritative for a staff-only cohort's** `SuspendAccount` / `ReactivateAccount` commands (§M12.4 row 6), real external evidence is required across target provisioning (non-authoritative), a certified real staff-identity source, a correct real provider adapter, production credentials/secrets, hosted-database/privilege evidence, production network/auth configuration, production-observability-pipeline READINESS, independently verified legacy staff-account writer fencing, kill-switch READINESS, and an approved staff cohort — **every item obtainable without executing a real authoritative Stage-6 staff command.** |
| `localStatus` | `PASS` — Stage-6 LOCAL PREP closed DEV_READY PASS (commit `7b321f0ae4da6dac5ec6a5c2a4eb31eeb8b0414a`): provider-neutral `StaffCohortPort` / `CanaryRoutingPolicy` ports + local test doubles; `Stage6AccountCommandService` (reuses the accepted W2-B `applyTransition` CAS mutation boundary unmodified — no new state-machine matrix); cohort-isolation, routing-policy, command-authorization, fail-closed, observability, stop/disable, and no-production-activation proofs — all green against real PostgreSQL 17 (Testcontainers). No deployable `STAFF_CANARY` mode exists anywhere in the repository; nothing is wired into `platform-app`. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` — blocks, specifically: **REAL Stage-6 execution**, **scoped `TARGET_AUTHORITY` for the staff cohort**, and **any production writer transition for staff-cohort accounts**, until this gate is `CERTIFIED` **and** Stage-6 entry is separately authorized (§4's authorization sequence). Do **not** read this as gating only a full Stage-7 cutover. |
| `requiredInfrastructure` | (a) the Spring modular monolith deployed to a real target environment (staging or production) with the Account Lifecycle context enabled in a **NON-AUTHORITATIVE** state — real `targetProvisioned: true` evidence, not a local-Testcontainers analogue, and NOT itself evidence of `TARGET_AUTHORITY`; (b) a real, certified staff-identity source reachable server-side (mechanism open — Policy Decision Register item 6, §5); (c) a hosted (provider) Account Lifecycle PostgreSQL instance with the accepted V001-V007 schema / roles / grants re-verified against real infrastructure; (d) a deployed observability backend confirmed READY to receive the Stage-6 telemetry signals (`account_lifecycle.stage6_canary.*`) — readiness, not observed live data; (e) a verified (controlled dry-run) mechanism fencing the legacy manual / dashboard suspension path for staff-cohort accounts specifically (§H below). |
| `requiredSecretNames` | `KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL` · `KPSS_PLATFORM_ACCOUNT_DATASOURCE_USERNAME` · `KPSS_PLATFORM_ACCOUNT_DATASOURCE_PASSWORD` (the existing canonical Account Lifecycle datasource property names, provider-hosted values) · a real staff-identity-source credential name (as chosen at provisioning time — Policy Decision Register item 6) · observability export configuration name(s) as chosen at provisioning time (OTLP endpoint / auth header names, same pattern as `W0-EXT-RED-BASELINE`) *(names only — no values in this document)* |
| `requiredEvidence` | The ten evidence categories A–J below, **§4.1 pre-execution scope only**: a deployment record, a privilege-matrix capture against the hosted DB, a provider-adapter test report from real-but-non-authoritative (read/query) calls, a fencing-VERIFICATION record from a controlled dry run, a cohort-approval record, and an observability-pipeline READINESS record — each independently re-audited. **Explicitly excluded from this gate's evidence:** any live/observed canary-window dataset, any real authoritative Stage-6 command outcome, and any §4.3 "canary clean" evidence — those are §4.2 / §4.3 evidence, collected only after this gate is `CERTIFIED`. |
| `estimatedExecutionSteps` | 1. Provision the target environment and enable the Account Lifecycle context in a NON-AUTHORITATIVE state (`targetProvisioned: true`; this does NOT imply `TARGET_AUTHORITY`). 2. Decide and implement the real staff-identity source mechanism (§5 item 6) and certify its provider-adapter correctness for the SAME user UUID the Account Lifecycle command would receive, via read/query calls only — no authoritative write (§B / §C). 3. Provision the hosted Account Lifecycle PostgreSQL instance; re-run the V001–V007 migrations; re-verify the privilege matrix against real infrastructure (§E). 4. Configure the canonical secret NAMES with real values outside this document (§D). 5. Wire the Stage-6 telemetry to a real observability backend and confirm it is READY to receive the bounded signal set (§G) — no live canary traffic is required to prove readiness. 6. Design, implement, and INDEPENDENTLY VERIFY the legacy staff-account writer-fencing mechanism (§M35; §H below) via a controlled dry run — do not assume this is already solved. 7. Approve the smallest practical initial staff cohort (§5 item 6; §J below) — no self-enrollment. 8. Dry-run the kill-switch against the real deployed target using synthetic, non-real-staff identities only (§I below). 9. Attach the evidence from steps 1–8; independent re-audit; only then may `externalStatus` move to `CLOSED` and `status` to `CERTIFIED`. **No live canary step exists in this gate's execution steps** — real Stage-6 execution is a separate, later, separately-authorized event (§4's authorization sequence steps 5–9). |
| `dependencyGateIds` | *(none recorded in this ledger — a dedicated Wave-2 target-provisioning gate has not yet been separately ledgered; item A below is this gate's own first execution step, not a separate `gateId`)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-09-12 |

**Known local evidence:** Stage-6 LOCAL PREP — 40/40 focused tests green
(`Stage6CohortIsolationIT`, `Stage6RoutingPolicyTest`,
`Stage6CommandAuthorizationMatrixIT`, `Stage6StaffIdentityAdapterContractTest`,
`Stage6FailClosedIT`, `Stage6ObservabilityIT`, `Stage6StopConditionTest`,
`Stage6DisableRecoveryIT`, `Stage6NoProductionActivationTest`), full Maven
reactor `verify` green, `container-smoke.sh` PASS on two consecutive clean
runs. **Local only — not external certification.**

**Future external-execution package:**
`docs/observability/STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` — the same
relationship `W0-EXT-G6-BACKUP` / `W0-EXT-G6-RESTORE` have to
`RESTORE_EXIT_GATE.md`. It defines the operator-facing execution package
for evidence categories A–J below (evidence IDs
`W2-EXT-STAGE6-CANARY-EV-A` … `-EV-J`), the 8 Policy Decision Register
items' decision templates, the master certification checklist, and
evidence traceability/expiry rules. **It is a preparation document only**
— every item in it is `NOT_COLLECTED` / `PREPARATION_ONLY`; it collects no
real evidence and grants no authorization.

**Accepted kill-switch semantics (`KILL_SWITCH_ATOMICITY: NEW_ADMISSIONS_ONLY`):**
flag OFF prevents **new** Stage-6 admissions. It does **not** roll back
already-committed durable state or already-admitted atomic transitions
(consistent with §M36 — rollback is traffic-fallback-only / forward-fix, never
"turn the old writer back on immediately"). Any future real kill-switch
implementation must preserve this exact semantic; a design that silently
reverts already-committed standing on flag-off would be a NEW, unreviewed
behavior, not this accepted one.

**Authoritative Low findings carried forward unchanged** (exact stable codes
and severities preserved — none renamed, none remediated, none upgraded, none
closed by this documentation round):

| Finding | Status | Relevance to this gate |
|---|---|---|
| `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` | **Low** | Lives entirely in the `account.registered` shadow-ingestion path, which stays composition-absent and outside the Stage-6 suspend/reactivate command surface — not a blocker for `W2-EXT-STAGE6-CANARY` unless a future round wires that path live, at which point it becomes an explicit stop-condition candidate (not automatically). |
| `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` | **Low** | Directly relevant to §4.3's "zero unresolved target/legacy standing divergence" bullet and §H's fencing evidence — real/live external evidence (target/legacy comparison, conflict detection, stop/disable trigger, operator investigation, clean evidence before resume) is required before real Stage-6 execution; the local Stage-6 detect→disable tests are evidence of the MECHANISM only and do **not** by themselves remediate or close this finding. |
| `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` | **Low** | Directly addressed (not closed) by §4.3's clean-window structure and Policy Decision Register item 4 (minimum meaningful volume) — remains Low until real operational evidence proves the structure is sufficient in practice. |
| `W2_D_CANARY_GAP_PREMATURE_RECOVERY` | **CLOSED** | Unchanged — not reopened by this round. |

**A. Target provisioning evidence required**

- The Spring modular monolith is actually deployed and running in the
  intended environment, not merely buildable.
- `targetProvisioned` evidence: a real deployment record (environment,
  version, timestamp), not an assumption.
- Production configuration for the Account Lifecycle context is validated
  (schema binding, pool sizing, timeouts) against the real target — §M9.6 /
  §M12.1 provisioning discipline re-verified on real infrastructure.
- Local Testcontainers provisioning (this round's evidence) is explicitly
  **not** equivalent to hosted provisioning and must not be represented as
  such.

**B. Real staff identity source evidence required**

- A certified source of staff-cohort membership — mechanism decided per
  Policy Decision Register item 6 (§5).
- Explicit membership governance: who may add / remove / revoke a member,
  and an audited record of every change (§M39 audited-privileged-action
  pattern).
- No client self-enrollment; no email-domain heuristic (§SEC22
  capability-scoped authorization — no implicit inference).
- The identity is authenticated and server-side bound to the JWT `sub` /
  canonical user UUID — never a client-supplied claim.
- Evidence that a wrong, missing, or coerced claim fails closed (denies),
  never silently resolves to STAFF.

**C. Real provider adapter evidence required**

- Real external auth / provider behavior observed (not simulated).
- Malformed / unexpected response handling verified.
- Timeout behavior verified (bounded, fails closed).
- Provider outage behavior verified (fails closed to legacy — §FTA6, an
  Account Lifecycle-adjacent outage never grants access).
- Rate-limit behavior documented if the provider imposes one.
- **Provider correctness for the SAME user UUID supplied to the Account
  Lifecycle command** — `STAFF_COHORT_TRUST_BOUNDARY:
  ACCEPTED_SERVER_SIDE_AUTHZ_DEPENDENCY`: the real provider must correctly
  resolve membership for that exact UUID; this correctness itself requires
  external certification and cannot be locally proven.

**D. Production credential / secret evidence required**

- Least-privilege scoping for every Stage-6-related credential.
- A defined rotation / revocation procedure.
- No `service_role` leakage into any Stage-6 path (§M39 — `service_role`
  never browser-exposed, absent from normal application/runtime paths).
- Secret injection via the platform's per-workload scoped mechanism — no
  secret baked into a container image.
- An incident-response procedure for a leaked or compromised Stage-6
  credential.

**E. Hosted database / privilege evidence required**

- Real connectivity from the deployed runtime to the hosted Account
  Lifecycle PostgreSQL instance.
- The full privilege matrix (the same shape `Stage5PrivilegeMatrixIT`
  proved locally) re-captured against the hosted instance: runtime role,
  backfill role, owner role, `PUBLIC`, a foreign role.
- Role isolation confirmed — no unexpected owner- or migration-level
  capability on the runtime role.
- Fail-closed behavior confirmed when a privilege is revoked on the hosted
  instance (the same class of evidence `Stage6FailClosedIT` proved
  locally, re-observed for real).
- Migration checksum / history consistency confirmed between the local
  V001–V007 set and what is actually applied on the hosted instance.

**F. Production network / auth configuration evidence required**

- **Modern authenticated TLS to a trusted endpoint** (valid, trusted CA) —
  no plaintext, no untrusted CA (the exact canonical requirement:
  `PLATFORM_ARCHITECTURE.md` — "Modern authenticated TLS is mandatory for
  all external client traffic" / "encryption at rest with cryptographic
  agility"; canonical architecture does **not** mandate certificate
  pinning, and none is required here).
- The auth boundary (workload identity, no plain `x-user-id`) verified in
  the real deployment.
- No development/test fallback path reachable in production.
- No open local-test activation mechanism (`LOCAL_TEST_ONLY` mode itself
  must remain unreachable from any production-deployed composition — the
  same proof `Stage6NoProductionActivationTest` gives locally, re-verified
  for the real deployment artifact).

**G. Production observability READINESS evidence required (pre-execution
— NOT observed live data; observed live signal values are §4.2 evidence)**

Confirm the observability pipeline is deployed and demonstrably READY to
carry the following bounded, low-cardinality signal set (§O11 / §M38 — no
`user_id` / event id / raw UUID as a label) — evidence here is that a
synthetic/test emission of each signal shape is received end-to-end, not
that real canary traffic has already produced one:

- cohort routing decisions (target / legacy / deny)
- command outcome (suspend / reactivate; success / rejected / failure)
- status-divergence detection events
- stop / disable events
- failure and error rates for the Stage-6 command path

**H. Legacy staff-account writer fencing evidence required — CRITICAL,
pre-execution, provable via a controlled dry run before any real staff
write**

This is the single hardest open item and is **not** claimed solved here.
Real Stage-6 requires target authority for staff-cohort accounts; the
legacy Supabase / dashboard / operator suspension path must therefore be
prevented from concurrently mutating those SAME accounts (§M35 — writer
fencing is REQUIRED at every authority cutover; the one-writer invariant
must be preserved throughout). The fencing MECHANISM and its independent
verification are both provable **before** the first real staff-cohort
authoritative write — no real staff account needs to be mutated to prove
the fence holds.

Before the first real Stage-6 authoritative staff write, required gate
evidence:

- a VERIFIED fencing mechanism (mechanism per runbook, per §M35's open
  menu — routing removal, ownership switch, DB role/privilege revocation,
  or an equivalent independently-verifiable mechanism), scoped to the
  staff cohort specifically (not the whole context, since non-staff
  accounts must remain on legacy);
- evidence that a staff-canary account will have **exactly one**
  authoritative writer once real Stage-6 entry is authorized;
- evidence that a non-staff account remains on legacy authority throughout;
- evidence that **no account** can ever have a dual authoritative writer;
- an INDEPENDENT verification of the fence, via a controlled dry run
  (§M35's acceptable-verification menu — a rejected stale-owner mutation,
  a DB-role write test, an ownership-epoch mismatch, or equivalent) — an
  ambiguous result is **not** treated as success.

**I. Kill-switch / rollback READINESS evidence required (pre-execution —
a controlled dry run using synthetic, non-real-staff identities; NOT live
real-staff operation)**

- Evidence that, in a controlled dry run against the real deployed target
  using synthetic (non-real-staff) identities, flag OFF prevents NEW
  admissions.
- Evidence that an operator can disable the mechanism on demand in that
  dry run.
- Evidence that there is no automatic, uncontrolled re-enable (re-enable is
  always an explicit operator action — the same discipline
  `Stage6StopConditionTest` proved locally).
- Evidence retention: every dry-run disable event is retained.

Live evidence that the SAME mechanism behaves correctly under real
staff-cohort traffic is §4.2 evidence — collected only after Stage-6 is
separately authorized and entered.

**J. Approved staff cohort evidence required**

- An explicit, approved participant list (not selected in this
  documentation round — see the constraint above).
- A named approval authority — Policy Decision Register item 6 (§5).
- No self-enrollment.
- A defined revocation process.
- The smallest practical initial cohort — not a broad rollout.

### 4.2 Live Stage-6 operational evidence

**Not a ledger `gateId` entry — no `externalStatus` transition attaches to
this subsection.** This evidence category is fundamentally different from
§4.1: it can only be produced by Stage 6 actually running, so by
construction it is collected **only after both**:

1. §4.1 (`W2-EXT-STAGE6-CANARY`) has reached `externalStatus: CLOSED` /
   `status: CERTIFIED`; **and**
2. a separate, explicit governance decision has authorized real Stage-6
   entry (§4's authorization sequence, steps 5–6).

**This evidence MUST NOT be required to obtain §4.1's `CERTIFIED` state.**
Examples of what belongs here (illustrative, not exhaustive):

- observed routing decisions (target / legacy / deny) under real traffic;
- observed command outcomes (suspend / reactivate; success / rejected /
  failure) for real staff-cohort accounts;
- real observed failure / rejection rates;
- observed target/legacy standing comparisons;
- observed command/event volume;
- stop / disable events actually triggered during live operation.

This live evidence is the input to the §4.3 exit-gate evaluation below.

### 4.3 Stage-6 "canary clean" exit gate (§M12.4 Stage 6 exit gate: "canary clean") — STAGE-6 OPERATIONAL EXIT EVIDENCE, NOT pre-execution certification

**This subsection is post-entry exit evidence, evaluated from §4.2's live
data. It is NOT part of §4.1's pre-execution certification and must never
be read as a precondition for `W2-EXT-STAGE6-CANARY` reaching `CERTIFIED`.**
It determines whether Stage 6 may progress toward Stage 7 — it is the exit
qualification, not the entry qualification.

The exit gate's numeric thresholds are **not** defined here (§M34: "exact
numeric thresholds are migration-runbook decisions"). The STRUCTURE of the
decision is: a canary window is "clean" only if **all** of the following
hold simultaneously, for the whole observation window —

- zero cross-user isolation violations (the same invariant class
  `Stage6CohortIsolationIT` / `Stage5CrossUserIsolationIT` prove locally);
- zero non-staff target-routing events;
- zero illegal lifecycle transitions accepted;
- zero detected privilege drift on the runtime role;
- zero unresolved target/legacy standing divergence (the accepted
  `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` Low finding's
  operational relevance — the required live evidence for this bullet is
  target/legacy standing comparison, conflicting-standing detection, a
  stop/disable trigger, operator investigation, and clean evidence before
  resuming; local detect→disable tests do not by themselves close this
  finding — it remains **Low**, unchanged);
- the failure rate stays within the approved bound (Policy Decision
  Register item 3);
- the rejection rate stays within the approved bound (item 2);
- backlog / lag, if applicable, stays within the approved bound (item 5);
- **sufficient command/event volume was actually observed** (item 4) — a
  window with near-zero traffic must NOT be read as "clean"; this is the
  exact gap `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` names, and remains
  **Low**, not closed, until real operational evidence proves the
  structure above is sufficient in practice.

Every bullet above is a REQUIRED condition; none may be waived to declare
"canary clean." The numeric bound for each threshold-bearing bullet is a
Policy Decision Register item (§5) and must be resolved before the window
is observed, not inferred afterward from whatever the window happened to
produce.

---

## 4A. Current Wave-4 deferred external gates

> Wave 4 (`MIGRATION_ROADMAP.md` §M14 — Read / Projection Decoupling) closed
> **`DEV_READY` — PASS, CLOSED** on 2026-11-11 (closure record:
> `WAVE4_REMAINING_PLAN.md` "Wave 4 DEV_READY closure"). That closure is local,
> hermetic evidence only — **it is NOT `EXTERNAL_CERTIFIED(4)`**. The four gates
> below are **`blockingForDevelopment: NO`** under §M8.1 (later-wave *local*
> work may proceed) and **`blockingForProductionCutover: YES`**: no production
> dashboard cutover to the LearnerHome read model, no real deployment of the
> owner relays / backbone / read-api worker / read route serving users, and no
> claim of live-PostgreSQL concurrency safety may rest on the local closure.
> None may be marked `CERTIFIED` without real, attached, independently
> re-audited external evidence.

### 4A.1 `W4-EXT-HOSTED-CI` — Wave 4 gates and end-to-end proofs in hosted CI

| Field | Value |
|---|---|
| `gateId` | `W4-EXT-HOSTED-CI` |
| `wave` | Wave 4 — Read / Projection Decoupling (§M14) |
| `requirement` | The Wave 4 gate set (typecheck, lint, boundaries, contracts check, curriculum check, the full unit suite including the cross-service end-to-end proofs `src/test/w4l-*`, `w4m-*`, `w4n-*`, `w4o-*`, `w4pq-*`, `w4r-*` and `w4-dev-ready-e2e.test.ts`, and the Spring verify) runs green on a **hosted CI runner** at the closing commit, not only on the developer machine. |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A usable GitHub Actions hosted runner (billing / spending limit unlocked), with Docker available for the Spring Testcontainers ITs. |
| `requiredSecretNames` | *(none new — the suite runs on PGlite / Testcontainers with synthetic credentials)* |
| `requiredEvidence` | Hosted run URL, commit SHA, per-gate pass/fail with test counts, matching the local closure counts. |
| `estimatedExecutionSteps` | 1. Unlock hosted-runner billing (human approval). 2. Run the existing CI workflow on the closing commit. 3. Attach run URL + counts here. 4. Independent re-audit. |
| `dependencyGateIds` | `W0-EXT-E1` (same billing unlock) |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-11 |

### 4A.2 `W4-EXT-DEPLOYED-PIPELINE` — Real deployed relays, backbone and read-api

| Field | Value |
|---|---|
| `gateId` | `W4-EXT-DEPLOYED-PIPELINE` |
| `wave` | Wave 4 — Read / Projection Decoupling (§M14) |
| `requirement` | The four owner relays (Progress, Planner, Exams, Analytics), the shared event backbone, the read-api worker (`runner`), the read route (`serve`) and the rebuild CLI (`rebuild`) run as **real deployed workloads** against real per-service databases, with the Stage-1 workload credentials provisioned, relay and projection lag observable, and one `RebuildProjection` run (start → switch → retire) executed there. |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A staging environment: the four owner services and their databases, the backbone database, the read-api database, and the relay / runner / server processes. |
| `requiredSecretNames` | `READ_API_DATABASE_URL`, `EVENT_BACKBONE_DATABASE_URL`, `READ_API_SERVICE_AUTH_CALLERS_JSON`, `READ_API_SERVICE_SECRET`, `READ_API_PROGRESS_SERVICE_SECRET`, `READ_API_PLANNER_SERVICE_SECRET`, `READ_API_EXAMS_SERVICE_SECRET`, `READ_API_ANALYTICS_SERVICE_SECRET`, `KPSS_PLATFORM_SERVICE_SECRET`, `CAUSAL_HIGHWATER_SECRET` (names only). |
| `requiredEvidence` | Deployment manifest and commit SHA; relay and projection lag observations over a defined window; the rebuild CLI's JSON status lines for one full rebuild; read-route health. |
| `estimatedExecutionSteps` | 1. Provision staging (human approval, cost). 2. Deploy the owners, relays, backbone, read-api worker and server. 3. Observe lag and run one rebuild. 4. Attach evidence. 5. Independent re-audit. |
| `dependencyGateIds` | `W4-EXT-HOSTED-CI` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-11 |

### 4A.3 `W4-EXT-LIVE-PG-LANES` — Live-PostgreSQL concurrency lanes

| Field | Value |
|---|---|
| `gateId` | `W4-EXT-LIVE-PG-LANES` |
| `wave` | Wave 4 — Read / Projection Decoupling (§M14) |
| `requirement` | The read-api suites (consume / apply engine, bootstrap, read route, W4-T rebuild) and the cross-service end-to-end proofs pass against **real PostgreSQL** (the live lanes), including the cross-connection races the PGlite lane cannot express: concurrent consume passes vs. the rebuild's dual-apply, a cancel or subject fence vs. a running rebuild step (W4-T decision T7), concurrent `run` invocations across processes (T14 single-runner lock), the switch / cancel / retire waiting for an in-flight write of the version they make unwritable (T13 version write guard — one live-lane test exists), and the pointer switch vs. readers. |
| `localStatus` | `IN_PROGRESS` — the live lanes exist and skip without their database URLs; the closure ran on PGlite (the read-api live-lane tests are skipped); the cross-connection races are covered by the lock / compare-and-set design only. |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Real PostgreSQL 17 instances for the read-api store, the backbone and the four owners (a local Docker run is local evidence only; certification needs the CI runner or staging databases). |
| `requiredSecretNames` | `TEST_READ_API_DATABASE_URL`, `TEST_PROGRESS_DATABASE_URL`, `TEST_PLANNER_DATABASE_URL`, `TEST_EXAMS_DATABASE_URL`, `TEST_ANALYTICS_DATABASE_URL`, `EVENT_BACKBONE_DATABASE_URL` (names only). |
| `requiredEvidence` | Live-lane run output with zero skips for the Wave 4 suites, the commit SHA, and a concurrency test log for the races above. |
| `estimatedExecutionSteps` | 1. Provision the databases. 2. Run the live lanes. 3. Add the cross-connection race tests that need a reserved connection. 4. Attach evidence. 5. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-11 |

### 4A.4 `W4-EXT-DASHBOARD-CUTOVER` — Production cutover of the dashboard to the read model

| Field | Value |
|---|---|
| `gateId` | `W4-EXT-DASHBOARD-CUTOVER` |
| `wave` | Wave 4 — Read / Projection Decoupling (§M14 step 5) |
| `requirement` | Real users' dashboards are served from the LearnerHome read model (`LEARNER_HOME_TILES` unset) in production only after a real-environment comparison window (`LEARNER_HOME_COMPARE=sample:N` or `on`) shows zero non-allowlisted mismatches across real learners, with causal read-your-writes verified in the real Next.js runtime and the rollback (`LEARNER_HOME_TILES=`) exercised. |
| `localStatus` | `PASS` |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | `W4-EXT-DEPLOYED-PIPELINE` in staging, then a production deployment of the same pipeline. |
| `requiredSecretNames` | As `W4-EXT-DEPLOYED-PIPELINE`. |
| `requiredEvidence` | Compare-mode counters per tile (samples / matches / allowed / mismatches / warming / unavailable) over a defined real window; routing counters; a recorded rollback drill; the real-data validation items already listed under the Wave 0 gates. |
| `estimatedExecutionSteps` | 1. Certify `W4-EXT-DEPLOYED-PIPELINE`. 2. Run compare mode on real traffic. 3. Roll tiles out per W4-Q with a rollback drill. 4. Attach evidence. 5. Independent re-audit, then a separate governance approval for the cutover. |
| `dependencyGateIds` | `W4-EXT-HOSTED-CI`, `W4-EXT-DEPLOYED-PIPELINE`, `W4-EXT-LIVE-PG-LANES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-11 |

---

## 4B. Current Wave-3 deferred external gates

> Wave 3 (`MIGRATION_ROADMAP.md` §M13 — Exam Catalog / Curriculum Registry /
> Preparation) is recorded **`DEV_READY` — PASS, CLOSED (2026-11-11), topic↔concept
> mapping carved out by `W3-OWN-1`** (local qualification only, not
> `EXTERNAL_CERTIFIED(3)`; closure record: `WAVE3_CLOSURE.md`). The §M13.4
> "user-scoped → Preparation adapter round-trips" item is DONE_LOCAL under
> `W3-OWN-5` (ACCEPTED, decided 2026-11-11 by delegated owner authority): the
> compatibility is satisfied locally by the selected-Preparation route plus the BFF
> adapter binding the preparation scope of LearnerHome. No learner service accepts
> a Preparation key until M19 / M20 (Wave 7); forwarding the key to them is a
> **later-wave obligation** (Wave 7), not a Wave 3 item and not an external gate.
> The reviewed topic↔concept mapping is CARVED OUT (`W3-OWN-1`, decided 2026-11-11
> by delegated owner authority): it stays deferred, blocks Wave 7 local re-keying,
> and is a human owner task (`W3-OWN-2`) once the Wave 5 concept source exists. The §M13.4 baseline / selected pointer
> and the §M13.2 legacy-id map and reconciliation are proven across runtimes
> (`W3-N6`, `WaveThreeCrossRuntimeE2EIT`; the three Node owners in that run use
> embedded PGlite, not PostgreSQL 17). The selected route is bound and on by
> default (`W3-OWN-4`); the BFF adapter has a call site (`W3-N7`) behind the
> `SELECTED_PREPARATION_ADAPTER` flag, which is off by default. The out-of-order
> Wave 4 closure is accepted, local only (`W3-OWN-3`). The `WAVE5_KE_QB_PLAN.md`
> prerequisite "`DEV_READY(3)` before W5-A" is satisfied locally (no external gate
> below is thereby closed).
>
> The five gates below are **`blockingForDevelopment: NO`** under §M8.1 and
> **`blockingForProductionCutover: YES`**. None may be marked `CERTIFIED` without
> real, attached, independently re-audited external evidence.

| Field | `W3-EXT-PUBLICATION` | `W3-EXT-LEGACY-IDS` | `W3-EXT-BASELINE-BACKFILL` | `W3-EXT-CORE-READONLY` | `W3-EXT-HOSTED-CI` |
|---|---|---|---|---|---|
| `wave` | Wave 3 (§M13.2, §M13.5) | Wave 3 (§M13.2) | Wave 3 (§M13.4) | Wave 3 (§M13.5) | Wave 3 |
| `requirement` | KPSS `ExamVersion` + `CurriculumVersion v1` published and immutable in a **deployed** platform database (not only in Testcontainers / the local bootstrap). | The `legacy_topic_id → curriculum_topic_id` map is filled from the **real provider Core** `subjects` / `topics` ids (exporter run against the provider DB through an approved read-only path) and the node-for-node reconciliation against that real tree is clean. | The baseline Preparation backfill runs against **real learners** (real legacy owner evidence routes, real workload credentials): exactly one migrated Preparation per learner with state, selected pointer set, and the BFF adapter (`SELECTED_PREPARATION_ADAPTER`) round-trips in the real Next.js runtime. | Core `subjects` / `topics` are **read-only at the database level** in the real Core DB (production writer fencing, §M35); the code-level guard in `check-core-runtime-boundaries.ts` is local evidence only. | The Wave 3 gate set (typecheck, lint, boundaries, contracts, curriculum check, the `w3-*` suites and the Spring verify) runs green on a hosted CI runner. |
| `localStatus` | `PASS` | `PASS` — end to end on one local PostgreSQL 17 (`W3-N6`): local Core DB → real exporter CLI → `SnapshotLegacyCurriculumSource` → map + node-for-node reconciliation; published legacy ids equal the Core row ids | `PASS` for the baseline backfill — end to end (`W3-N6`): real Spring bootstrap over the real Node evidence routes (owner apps on embedded PGlite), one baseline per learner with state. The BFF adapter round-trips through the bound route (on by default, `W3-OWN-4`) into the LearnerHome scope binding (`W3-N7`) with `SELECTED_PREPARATION_ADAPTER` forced on (default off); that scope binding is accepted as the Wave 3 §M13.4 adapter (`W3-OWN-5`, decided 2026-11-11 by delegated owner authority; key forwarding to the learner services is a Wave 7 obligation) | `PASS` (code guard + test; covers named, aliased and namespace imports and table objects interpolated into raw SQL) | `PASS` for the local counts in `WAVE2_CLOSURE.md` "Gate results" (shared Wave 2 / 3 run) |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` | `OPEN_EXTERNAL_INFRA_REQUIRED` | `OPEN_DEPLOYED_ENV_REQUIRED` | `OPEN_DEPLOYED_ENV_REQUIRED` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` | `NO` | `NO` | `NO` | `NO` |
| `blockingForProductionCutover` | `YES` | `YES` | `YES` | `YES` | `YES` |
| `requiredInfrastructure` | Deployed platform + PostgreSQL (`W2-EXT-STAGE2-DEPLOYED` target). | Read-only access to the provider Core DB. | Deployed platform (selected route bound and on by default since `W3-OWN-4`; `KPSS_PLATFORM_PREPARATION_SELECTED_ROUTE_ENABLED=false` is only a kill switch), deployed Progress / Planner / Exams owners, BFF. | Production Core DB change window. | GitHub Actions hosted runner with Docker. |
| `requiredSecretNames` | `KPSS_PLATFORM_DB_URL`, `KPSS_PLATFORM_MIGRATION_DB_URL` (names only) | `DATABASE_URL` (read-only role; names only) | `SPRING_PLATFORM_BASE_URL`, `SPRING_PLATFORM_CORE_SERVICE_SECRET`, `KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON` (names only) | `DATABASE_URL` (migration role; names only) | *(none new)* |
| `requiredEvidence` | Publication log + version ids + immutability check output. | Snapshot export digest (no row data), map coverage counts, reconciliation report. | Backfill run log with checkpoints, per-learner counts (no identities), adapter round-trip observations. | Applied grant / trigger change and a refused write. | Hosted run URL, SHA, counts. |
| `estimatedExecutionSteps` | 1. Certify the deployed target. 2. Run publish. 3. Attach. 4. Re-audit. | 1. Approve read-only access (human). 2. Export. 3. Build map + reconcile. 4. Attach. 5. Re-audit. | 1. Close `W3-N6` and `W3-N7` locally (done 2026-11-11). 2. Deploy. 3. Run backfill. 4. Attach. 5. Re-audit + governance approval. | 1. Governance approval. 2. Apply fencing. 3. Attach. 4. Re-audit. | 1. Unlock billing. 2. Run CI. 3. Attach. 4. Re-audit. |
| `dependencyGateIds` | `W2-EXT-STAGE2-DEPLOYED` | *(none)* | `W3-EXT-PUBLICATION`, `W3-EXT-LEGACY-IDS` | `W3-EXT-LEGACY-IDS`, `W3-EXT-BASELINE-BACKFILL` | `W0-EXT-E1` (same billing unlock) |
| `status` | `DEFERRED` | `DEFERRED` | `DEFERRED` | `DEFERRED` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-11 | 2026-11-11 | 2026-11-11 | 2026-11-11 | 2026-11-11 |

**Owner actions recorded for Waves 2 and 3 (not external gates).** Decided 2026-11-11 by delegated owner authority:
`W2-OWN-1` (standing transition matrix), `W2-OWN-2` (restriction vocabulary `global_lock` / `step_up_required`),
`W2-OWN-3` (Stage-6 policy values and divergence alert levels deferred to `EXTERNAL_CERTIFIED`, see §5),
`W3-OWN-1` (`DEV_READY(3)` closes with the topic↔concept mapping carved out; it blocks Wave 7 local re-keying),
`W3-OWN-3` (out-of-order Wave 4 closure accepted, local only), `W3-OWN-4` (selected-Preparation transport bound),
`W2-OWN-5` (the deletion grace window is 30 days by default, configurable 1..365 days with fail-closed startup
validation; system termination only after it expires), `W2-OWN-4` (the Wave 2 `DEV_READY` closure approved: PASS,
CLOSED, local only) and `W3-OWN-5` (the §M13.4 scope-binding reading accepted: DONE_LOCAL; Wave 3 PASS, CLOSED with
the mapping carved out). Still open (NEEDS_HUMAN, not done, not simulated): `W3-OWN-2` (the reviewed topic→concept
mapping exercise, after the Wave 5 concept source exists; it blocks Wave 7 local re-keying).

**Later-wave obligation recorded by `W3-OWN-5` (not an external gate, not a Wave 3 item).** When the Learning
re-keying (M19 / M20, Wave 7) makes the Progress / Planner / Exams / Analytics endpoints accept a Preparation key, the
BFF must forward the selected `preparation_id` to them (key injection, §M13.4 "resolves and forwards"); until then
every learner call stays user-scoped and only the LearnerHome read is bound to the selected Preparation. Wave 7 may not
close without it.

---

## 4C. Current Wave-5 deferred external gates

> Wave 5 (`MIGRATION_ROADMAP.md` §M15 — Knowledge Engine / Question Bank Authoring) is recorded **`DEV_READY` — PASS,
> CLOSED (2026-11-13)** by the closure approval `W5-OWN-1` (decided 2026-11-13 by delegated owner authority; closure
> record: `WAVE5_CLOSURE.md`). That closure is local, hermetic evidence only — **it is NOT `EXTERNAL_CERTIFIED(5)`**.
> Its gate evidence is the W7 window gate (`WAVE5_EXECUTION_BRIEF.md` §7 W7-5, `970f06c`), in which the cross-runtime
> W5-I e2e `src/test/w5-ke-shadow-e2e.test.ts` ran unskipped (5/5, operator parity report CLEAN over the synthetic
> 28-op corpus) and again alone (5/5). Everything Wave 5 proves runs on Testcontainers / local PostgreSQL 17, local
> Node and Spring processes and synthetic or fixture corpora: there is no live Knowledge Engine traffic and no Core
> publish history. Knowledge Engine and Question Bank stay `LEGACY_AUTHORITY`; Core KE (schema `public`) stays the only
> writer.
>
> The five gates below are **`blockingForDevelopment: NO`** under §M8.1 (Wave 6 *local* work may proceed) and
> **`blockingForProductionCutover: YES`**: no Knowledge Engine / Question Bank authority cutover, no writer fencing of
> Core KE and no claim of real-data parity may rest on the local closure. The production cutover itself is tracked as
> `W6-EXT-KE-AUTHORITY-CUTOVER` (§4D, Wave 6), which depends on every gate below, on the Java port of the KE validation
> engine and on `EXTERNAL_CERTIFIED(5)`. None may be marked `CERTIFIED` without real, attached, independently re-audited
> external evidence.

### 4C.1 `W5-EXT-REAL-CORE-SNAPSHOT` — Real Core snapshot / provider read adapter dry run

| Field | Value |
|---|---|
| `gateId` | `W5-EXT-REAL-CORE-SNAPSHOT` |
| `wave` | Wave 5 — Knowledge Engine / Question Bank Authoring (§M15.1, §M15.2, §M15.4) |
| `requirement` | The KE snapshot exporter (`scripts/ke/export-authoring-snapshot.ts`) runs against the **real provider Core** Knowledge Engine tables (schema `public`) through an approved read-only path; the Spring backfill imports that snapshot at its watermark into a fresh Spring KE mirror (backfill role checked by `KnowledgeEngineBackfillPrivilegeGuard`), the baseline publication records one `MIGRATION_BASELINE` `ContentVersion` and one `legacy_ke_artifact_map` row per published artifact, and the operator parity report (`KeParityCli` via `scripts/ke/run-parity.ts`) over that real data is CLEAN apart from the recorded known differences (role mirror re-snapshot-only, `stale_dependency_queue` not mirrored). Includes a production-readonly observation of real Core KE row counts and publication states. |
| `localStatus` | `PASS` — on synthetic / fixture data only: snapshot → backfill → baseline → shadow → CLEAN parity in the W5-I e2e (local Core database in the driver's Testcontainers PG17, 28-op corpus, 70 real Core facts), `AuthoringBackfillIT`, `KeParityReconcilerIT`. Both exporters refuse a non-local `DATABASE_URL`, so no real data has been read. |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Approved read-only access to the provider Core database (a dedicated read-only role or a provider read replica); a scratch Spring platform PostgreSQL with `V016`–`V018` applied, off the developer machine for certification. |
| `requiredSecretNames` | `DATABASE_URL` (Core, read-only role), `KPSS_PLATFORM_KNOWLEDGEENGINE_BACKFILL_DATASOURCE_JDBC_URL`, `KPSS_PLATFORM_KNOWLEDGEENGINE_BACKFILL_DATASOURCE_USERNAME`, `KPSS_PLATFORM_KNOWLEDGEENGINE_BACKFILL_DATASOURCE_PASSWORD`, `KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_JDBC_URL` (names only). |
| `requiredEvidence` | Snapshot export digest and watermark (no row data); backfill checkpoint log; baseline counts per artifact kind and map-row dispositions; the parity report JSON (counts and drift kinds only); the exporters' local-only guards widened only through a governance-approved, audited read path. |
| `estimatedExecutionSteps` | 1. Governance approval of the read-only path (human). 2. Provision the read path and the scratch platform DB. 3. Export at a watermark. 4. Fresh-mirror backfill + baseline. 5. Run the parity CLI. 6. Attach evidence. 7. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-13 |

### 4C.2 `W5-EXT-HOSTED-CI` — Wave 5 gates and the cross-runtime e2e in hosted CI

| Field | Value |
|---|---|
| `gateId` | `W5-EXT-HOSTED-CI` |
| `wave` | Wave 5 — Knowledge Engine / Question Bank Authoring (§M15) |
| `requirement` | The Wave 5 gate set (typecheck, lint, contracts check, boundaries, curriculum check, the KE schema manifest and both KE corpora `--check`, the full unit suite, the KE integration files on a real PostgreSQL 17 lane, and `node scripts/spring.mjs test` over all Spring modules) runs green on a **hosted CI runner**, including `src/test/w5-ke-shadow-e2e.test.ts` **unskipped** (Docker available, the KE classpath record written by the KE Maven verify; a `[w5-ke-shadow-e2e] SKIPPED` line or `numPendingTests > 0` fails the gate). |
| `localStatus` | `PASS` — W7 window gate (`WAVE5_EXECUTION_BRIEF.md` §7 W7-5): all static gates green, KE integration 340 passed (only the two Supabase-Auth suites failed, `W5-EXT-SUPABASE-TEST-PROJECT`), Spring 8 modules green (one load-only Hikari timeout green on re-run), vitest load-only failures green on re-run, W5-I e2e unskipped 5/5 in the gate and alone. |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A usable GitHub Actions hosted runner (billing / spending limit unlocked) with Docker for Testcontainers and the cross-runtime e2e, plus a PostgreSQL 17 service for the KE integration lane. |
| `requiredSecretNames` | *(none new — the suites run on Testcontainers / local PostgreSQL with synthetic credentials)* |
| `requiredEvidence` | Hosted run URL, commit SHA, per-gate pass / fail with test counts, and the W5-I e2e vitest JSON report showing 5 passed, 0 skipped, 0 pending. |
| `estimatedExecutionSteps` | 1. Unlock hosted-runner billing (human approval). 2. Add the KE integration lane and the KE verify-before-e2e ordering to the CI workflow. 3. Run on the closing commit. 4. Attach run URL + counts. 5. Independent re-audit. |
| `dependencyGateIds` | `W0-EXT-E1` (same billing unlock) |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-13 |

### 4C.3 `W5-EXT-DEPLOYED-RELAY-CONSUMER` — Deployed Core relay and KE shadow consumer telemetry

| Field | Value |
|---|---|
| `gateId` | `W5-EXT-DEPLOYED-RELAY-CONSUMER` |
| `wave` | Wave 5 — Knowledge Engine / Question Bank Authoring (§M15.1 shadow) |
| `requirement` | The Core authoring-fact relay (`scripts/ke/run-authoring-relay.ts`, `ke_authoring_fact` → `platform_event_backbone`) and the Spring KE shadow consumer run as **real deployed workloads** in a staging environment against real Core KE traffic: relay lag, consumer apply lag, halts and `parity_incident` counts observable over a defined window, one halt → fresh-mirror recovery drill executed (the only supported recovery, `WAVE5_EXECUTION_BRIEF.md` §7 W6-2), and the parity report CLEAN at the end of the window. The consumer is not wired in the Spring module today (W6-4); deploying it needs that wiring first, behind an off-by-default switch. |
| `localStatus` | `PASS` — relay and consumer proven locally (W5-E ITs on private throwaway Core databases; `KeShadowConsumerIT`, `KeShadowCrashRetryIT`, `KeShadowGapHaltAndResumeIT`, `KeShadowCursorLateCommitIT`; the W5-I e2e drives Core op → fact → relay → backbone → consumer → parity). No deployment exists. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A staging environment: Core (Next.js + Core DB with migration `0054`), the platform backbone database (`kpss_platform_backbone`), the Spring platform with the KE context wired, and a relay process. |
| `requiredSecretNames` | `DATABASE_URL` (Core), `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_JDBC_URL`, `KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_USERNAME`, `KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_PASSWORD` (names only). |
| `requiredEvidence` | Deployment manifest and commit SHA; relay and consumer lag series and incident counts over the window; the recovery drill log; the closing parity report (counts only). |
| `estimatedExecutionSteps` | 1. Certify `W5-EXT-REAL-CORE-SNAPSHOT`. 2. Wire the consumer behind an off-by-default switch (code change, later wave). 3. Provision staging (human approval, cost). 4. Deploy relay + consumer. 5. Observe the window and run the recovery drill. 6. Attach evidence. 7. Independent re-audit. |
| `dependencyGateIds` | `W5-EXT-REAL-CORE-SNAPSHOT`, `W5-EXT-HOSTED-CI` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-13 |

### 4C.4 `W5-EXT-PROVIDER-BACKUP-RESTORE` — Provider backups and scratch restore for the Wave 5 data

| Field | Value |
|---|---|
| `gateId` | `W5-EXT-PROVIDER-BACKUP-RESTORE` |
| `wave` | Wave 5 — Knowledge Engine / Question Bank Authoring (§M15) |
| `requirement` | Real, persistent provider backups exist for every database that holds Wave 5 state — the Core KE tables (schema `public`, including `ke_authoring_fact`), the Spring platform database (schemas `knowledge_engine` and `question_bank`, including `question_version_secret`) and the platform backbone database — and each restores into **safe external scratch** with schema / table / row-count parity, with the secret-table grants (`kpss_question_bank_app` INSERT-only, `kpss_question_bank_secure` SELECT-only) and the immutability triggers intact after restore. |
| `localStatus` | `NOT_APPLICABLE` — no provider database exists for the Spring platform or the backbone; the local evidence is the Testcontainers grant / trigger ITs (`KnowledgeEnginePrivilegeIT`, `QuestionBankPrivilegeIT`, `KeShadowPrivilegeIT`) on fresh databases, not a restore. |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Provider PostgreSQL for the Spring platform and the backbone; the existing Core backup path; safe external scratch PostgreSQL for the restores. |
| `requiredSecretNames` | `KPSS_PLATFORM_DB_URL`, `KPSS_PLATFORM_MIGRATION_DB_URL`, `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `DATABASE_URL` (Core), `KPSS_SCRATCH_RESTORE_CONFIRM` (names only). |
| `requiredEvidence` | Per database: backup artifact manifest (sha256, captured-at, run id, no connection string); restore result record with parity counts; a post-restore grant / trigger check output for the two QB roles and the immutable tables. |
| `estimatedExecutionSteps` | 1. Certify `W0-EXT-G6-BACKUP` / `W0-EXT-G6-RESTORE` for the existing DBs. 2. Provision the platform and backbone databases. 3. Back up and restore each into scratch. 4. Run the parity and grant checks. 5. Attach evidence. 6. Independent re-audit. |
| `dependencyGateIds` | `W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-13 |

### 4C.5 `W5-EXT-SUPABASE-TEST-PROJECT` — Restore a Supabase TEST project for the Supabase-Auth suites

| Field | Value |
|---|---|
| `gateId` | `W5-EXT-SUPABASE-TEST-PROJECT` |
| `wave` | Wave 5 — Knowledge Engine / Question Bank Authoring (§M15; local test environment) |
| `requirement` | An isolated Supabase TEST project exists again (the one named in `.env.test.local` no longer exists, `WAVE5_EXECUTION_BRIEF.md` §7 W1-2), migrated with every Core migration, so the two Supabase-Auth integration suites run green: `src/actions/knowledge-engine/__tests__/authz.integration.test.ts` (KE Server Action authorization against real Supabase sessions) and the `governance_event — RLS` describe in `src/actions/knowledge-engine/__tests__/governance.integration.test.ts` (migration 0037 RLS). Without it those suites are **environment-blocked**, not passing: they fail in every KE integration gate run (W6-6, W7-5), and the other Core integration tests skip by default unless pointed at the local PG17 lane. |
| `localStatus` | `BLOCKED` — the two suites need real Supabase Auth (JWT issuance, `auth.users`, RLS roles); a plain local PostgreSQL 17 cannot stand in for them, so no local analogue exists for these two suites. `status` `DEFERRED` here means postponed under zero-cost development (§M8.1) with the local analogue environment-blocked, not green. The rest of the KE integration lane runs on a local throwaway PG17 (340 passed in W7-5). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` (KE authorization and governance RLS must be re-proven before any KE authority cutover) |
| `requiredInfrastructure` | One isolated Supabase TEST project (never production), with every Core migration applied and test users created by the suites' own fixtures. |
| `requiredSecretNames` | `KPSS_TEST_ENV` (must be `true`), `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY`, `TEST_SUPABASE_SERVICE_ROLE`, `TEST_DATABASE_URL` (names only; resolved by `src/db/__tests__/test-env.ts`, which deliberately uses `TEST_*` names that never clash with the production `NEXT_PUBLIC_SUPABASE_*` names; values live in `.env.test.local`, never in this document). |
| `requiredEvidence` | The two suites' vitest JSON reports with every test passed and none skipped, the commit SHA, and the TEST project's migration list (names only). |
| `estimatedExecutionSteps` | 1. Create the TEST project (human; owner decides whether a free-tier project is acceptable). 2. Apply the Core migrations. 3. Set the five `requiredSecretNames` (`KPSS_TEST_ENV=true` plus the four `TEST_*` values of the TEST project) in `.env.test.local` (outside this document); never reuse the production `NEXT_PUBLIC_SUPABASE_*` variables. 4. Run the two suites. 5. Attach evidence. 6. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-13 |

## 4D. Current Wave-6 deferred external gates

> Wave 6 (`MIGRATION_ROADMAP.md` §M16 — Publication / Content Delivery) is recorded in `WAVE6_CLOSURE.md`; its
> `DEV_READY(6)` status is the one that record states (PASS, CLOSED on 2026-11-18: the T16 evidence run at
> `2a25bffb1f2822b7e5dcb48686c01d489fecc0aa`, a W6-G serving-readiness gate PASS and the closure approval
> `W6-OWN-1`, decided 2026-11-18 by delegated owner authority). Whatever that record states is local, hermetic evidence only — **it is NOT `EXTERNAL_CERTIFIED(6)`**.
> Everything Wave 6 proves runs on Testcontainers / local PostgreSQL 17, local Node and Spring processes, a file
> generation store on the developer machine and the reduced W5-F baseline fixtures / the W5-I synthetic corpus: there
> is no deployed relay, materializer or `content-api` with a writable generations root, no CDN, and no real Knowledge
> Engine publication. The serving-readiness gate (§M16 step 5) is declared as a **local qualification only**
> (`WAVE6_EXECUTION_BRIEF.md` C13): it does not unblock the §M15.4 authoring-authority cutover. Knowledge Engine,
> Question Bank and Content Delivery stay `LEGACY_AUTHORITY`.
>
> The seven gates below are **`blockingForDevelopment: NO`** under §M8.1 (later waves' *local* work may proceed) and
> **`blockingForProductionCutover: YES`**. None may be marked `CERTIFIED` without real, attached, independently
> re-audited external evidence. Letters: §4D is Wave 6; §4E is reserved for Wave 7 and §4F / §4G for Waves 8 / 9
> (`CROSS_WAVE_SCHEDULE.md` D-XW-2).

### 4D.1 `W6-EXT-HOSTED-CI` — Wave 6 gates and the evidence run in hosted CI

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-HOSTED-CI` |
| `wave` | Wave 6 — Publication / Content Delivery (§M16) |
| `requirement` | The Wave 6 gate set — typecheck, lint, contracts check, boundaries, curriculum check, the full unit suite, `node scripts/spring.mjs test` over every Spring module, the `content-api` live-PG17 lane (`W6_LIVE_PG_REQUIRED=1`) and the single evidence run (`scripts/w6/collect-evidence.ts`, incl. `WaveSixAuthoringOutageIT`, `WaveSixPipelineHarnessIT` and the W5-I e2e unskipped) followed by the W6-G serving-readiness gate (`scripts/w6/serving-readiness-gate.ts`) — runs green on a **hosted CI runner** on a clean commit; a skipped or pending test, a `[w5-ke-shadow-e2e] SKIPPED` line or a stale evidence index fails it. |
| `localStatus` | `IN_PROGRESS` — R1 / R2 window gates green on the local mirror (`WAVE6_EXECUTION_BRIEF.md` §7 R2-4); the local evidence run (evidence commit `2a25bff`, 29 commands exit 0, 340 indexed entries) and the W6-G real run (verdict PASS) are recorded in `WAVE6_CLOSURE.md`; none of it ran on a hosted runner. |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A usable GitHub Actions hosted runner (billing / spending limit unlocked) with Docker for Testcontainers, a PostgreSQL 17 service for the live lane and enough time budget for one sequential evidence run. |
| `requiredSecretNames` | *(none new — the suites run on Testcontainers / local PostgreSQL with synthetic credentials)* |
| `requiredEvidence` | Hosted run URL, commit SHA, the `evidence-index.json` (sha256 per entry) and the W6-G gate JSON with every item PASS / NOT_REQUIRED_IN_W6 (reason) and no skipped or pending entry. |
| `estimatedExecutionSteps` | 1. Unlock hosted-runner billing (human approval). 2. Port the evidence run and the W6-G gate into the CI workflow (the lead's mirror helpers hard-code local paths). 3. Run on the closing commit. 4. Attach run URL + index + gate JSON. 5. Independent re-audit. |
| `dependencyGateIds` | `W0-EXT-E1`, `W5-EXT-HOSTED-CI` (same billing unlock) |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-18 |

### 4D.2 `W6-EXT-DEPLOYED-DELIVERY-PIPELINE` — Deployed relays, materializer and content-api with a writable generations root

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-DEPLOYED-DELIVERY-PIPELINE` |
| `wave` | Wave 6 — Publication / Content Delivery (§M16 steps 1–3) |
| `requirement` | The publication relays (KE / QB outbox → `platform_event_backbone`), the owner-fetch routes (Stage-1 caller `content-api`), the one-shot delivery materializer (`services/content-api/src/materializer-index.ts`, single runner via its lockfile) and `content-api` serving from a **persistent, writable generations root** run as real deployed workloads in a staging environment: generations are sealed from real published versions, the pointer swaps atomically, `content-api` follows the pointer, incidents halt the materializer without sealing, and a rollback (repoint + hold) and `unpin` are executed. Every switch stays off by default and is turned on only by deployment configuration. |
| `localStatus` | `IN_PROGRESS` — built and proven locally (W6-R `PublicationRelayAppIT`, W6-S / W6-T AppITs, W6-M materializer suites incl. the live-PG17 lane, W6-X1 `WaveSixPipelineHarnessIT`); the evidence run result is recorded in `WAVE6_CLOSURE.md`. No deployment exists. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | A staging environment: the Spring platform with KE / QB datastores and relays enabled, the platform backbone database, a `content-api` deployment with a persistent writable volume for `CONTENT_GENERATIONS_DIR`, and a scheduler or operator runbook for the one-shot materializer. |
| `requiredSecretNames` | The materializer's four variables (`services/content-api/src/materializer/config.ts`): `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `CONTENT_API_PLATFORM_BASE_URL`, `CONTENT_API_PLATFORM_SERVICE_SECRET`, `CONTENT_GENERATIONS_DIR`; Spring: `KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_JDBC_URL`, `KPSS_PLATFORM_QUESTIONBANK_DATASOURCE_JDBC_URL` and their `_USERNAME` / `_PASSWORD` (names only). |
| `requiredEvidence` | Deployment manifest and commit SHA; materializer run log (exit codes, incident files, sealed `generationId`s); pointer history; a rollback + unpin drill log; manifest / artifact responses from the deployed `content-api` (no answer material). |
| `estimatedExecutionSteps` | 1. Certify `W6-EXT-SERVICE-IDENTITY`. 2. Provision staging and the writable volume (human approval, cost). 3. Deploy with the switches on. 4. Run the materializer, verify serving, run the rollback drill. 5. Attach evidence. 6. Independent re-audit. |
| `dependencyGateIds` | `W6-EXT-SERVICE-IDENTITY`, `W5-EXT-DEPLOYED-RELAY-CONSUMER` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-18 |

### 4D.3 `W6-EXT-CDN-OBJECT-STORAGE` — CDN, object storage and multi-instance generation hosting

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-CDN-OBJECT-STORAGE` |
| `wave` | Wave 6 — Publication / Content Delivery (§M16 step 3, T1, C15) |
| `requirement` | Generations live in durable object storage (or an equivalent shared store) instead of one instance's file system, several `content-api` instances serve the same pointer consistently, and a real CDN in front of the delivery routes honours the cache policy (`public, max-age=31536000, immutable` + `ETag "sha256-<artifactKey>"` for artifacts, `max-age=60, stale-while-revalidate=30` for the manifest, `no-store` for handler 404s), with a measured hit ratio and a verified revalidation (`If-None-Match` → `304`). Secure keys never reach the CDN (404). |
| `localStatus` | `NOT_APPLICABLE` — the local store is one file root per instance (T1); the cache headers are proven by W6-F's route tests, not against a CDN. `content-api`'s production callers are server-side today (C15). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | An object store bucket (or equivalent), a CDN in front of `content-api`, at least two `content-api` instances. |
| `requiredSecretNames` | *(TBD — chosen with the provider; names only, recorded when the store adapter is designed)* |
| `requiredEvidence` | Store layout listing (keys and sha256 only), CDN configuration export, hit-ratio and revalidation measurements, a multi-instance pointer-switch log. |
| `estimatedExecutionSteps` | 1. Owner decision on the store / CDN provider (cost). 2. Design and build a store adapter behind the existing `GenerationStoreSource` port (code change, later wave). 3. Provision. 4. Measure. 5. Attach evidence. 6. Independent re-audit. |
| `dependencyGateIds` | `W6-EXT-DEPLOYED-DELIVERY-PIPELINE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-18 |

### 4D.4 `W6-EXT-STAGING-OUTAGE-DRILL` — Authoring outage drill on a deployed environment

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-STAGING-OUTAGE-DRILL` |
| `wave` | Wave 6 — Publication / Content Delivery (§M16 step 4) |
| `requirement` | On staging, with already-ready content served by the deployed `content-api`: stop the Spring platform and its KE / QB datastores (and make the Core KE URL unreachable), then show that every public route keeps answering byte-identical responses with bounded latency for a defined window, that a stall (half-open connections) behaves the same, and that nothing new appears until the materializer runs again. |
| `localStatus` | `IN_PROGRESS` — proven locally by W6-E `delivery-outage` and W6-X `WaveSixAuthoringOutageIT` (outage with a negative control and a restart bite, stall, materializer-down + rollback); the evidence run result is recorded in `WAVE6_CLOSURE.md`. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | The staging environment of `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`, plus the ability to stop the authoring side without affecting `content-api`. |
| `requiredSecretNames` | *(none new beyond `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`)* |
| `requiredEvidence` | Drill runbook and log with timestamps; response digests before / during / after; latency series; the deployed `content-api`'s connection list during the window (no authoring connection). |
| `estimatedExecutionSteps` | 1. Certify `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`. 2. Schedule the drill window (human approval). 3. Run outage, stall and recovery. 4. Attach evidence. 5. Independent re-audit. |
| `dependencyGateIds` | `W6-EXT-DEPLOYED-DELIVERY-PIPELINE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-18 |

### 4D.5 `W6-EXT-REAL-PUBLICATION-PARITY` — Publication output parity on real Knowledge Engine data

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-REAL-PUBLICATION-PARITY` |
| `wave` | Wave 6 — Publication / Content Delivery (§M16 serving-readiness gate: publication output parity) |
| `requirement` | On real Knowledge Engine content: (a) the Core vs Spring publication parity report is CLEAN (via `W5-EXT-REAL-CORE-SNAPSHOT`), (b) every published KE content version and QB question version is either a READY delivery artifact or a held entry with a recorded reason (`run-delivery-parity.ts` CLEAN), and (c) the `ke-delivery-v1` projection holds on the real block-type mix (no leak-scan incident; NOT_DELIVERABLE counts recorded). |
| `localStatus` | `IN_PROGRESS` — local evidence on synthetic / fixture data only: the W5-I e2e (re-run unskipped in the Wave 6 evidence run), W6-Q parity, W6-P `delivery-parity.json`, W6-K / W6-S projection ≡ source; results recorded in `WAVE6_CLOSURE.md`. No live KE traffic or publish history exists (Wave 6 brief risk 11). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | The read path and scratch databases of `W5-EXT-REAL-CORE-SNAPSHOT`, plus the deployed pipeline of `W6-EXT-DEPLOYED-DELIVERY-PIPELINE` (or an equivalent scratch run). |
| `requiredSecretNames` | *(those of `W5-EXT-REAL-CORE-SNAPSHOT` and `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`)* |
| `requiredEvidence` | The KE parity report (counts and drift kinds only), the delivery parity JSON, NOT_DELIVERABLE / held counts per reason, the commit SHA. |
| `estimatedExecutionSteps` | 1. Certify `W5-EXT-REAL-CORE-SNAPSHOT`. 2. Run the publication relays and the materializer over the real baseline. 3. Run both parity reports. 4. Attach evidence. 5. Independent re-audit. |
| `dependencyGateIds` | `W5-EXT-REAL-CORE-SNAPSHOT`, `W6-EXT-DEPLOYED-DELIVERY-PIPELINE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-18 |

### 4D.6 `W6-EXT-SERVICE-IDENTITY` — `content-api` caller in the deployed Stage-1 registry

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-SERVICE-IDENTITY` |
| `wave` | Wave 6 — Publication / Content Delivery (T3, T10) |
| `requirement` | The workload identity `content-api` is registered in the **deployed** Stage-1 caller registry of the Spring platform, with its credential issued and rotated through the deployment's secret store (never in a file in the repository), and the two owner-fetch routes answer `403` to every other caller in that environment (`stage0-legacy` included). |
| `localStatus` | `IN_PROGRESS` — local tests inject the Stage-1 registry (W6-S / W6-T AppITs, W6-X1 harness); the deployed registration does not exist. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | The deployed Spring platform's Stage-1 caller registry and a secret store. |
| `requiredSecretNames` | `CONTENT_API_PLATFORM_SERVICE_SECRET` (names only). |
| `requiredEvidence` | Registry entry listing (caller ids only), a rotation record, `403` responses for a non-`content-api` caller on both routes. |
| `estimatedExecutionSteps` | 1. Provision the secret store entry (human approval). 2. Register the caller in the deployed registry. 3. Verify allow / deny. 4. Attach evidence. 5. Independent re-audit. |
| `dependencyGateIds` | *(none)* |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-11-18 |

### 4D.7 `W6-EXT-KE-AUTHORITY-CUTOVER` — §M15.4 production Knowledge Engine / Question Bank authority cutover

| Field | Value |
|---|---|
| `gateId` | `W6-EXT-KE-AUTHORITY-CUTOVER` |
| `wave` | Wave 6 gate on the Wave 5 cutover (§M15.4 "Wave 5 authority-cutover exit gate", §M16 step 5) |
| `requirement` | The production authoring-authority cutover: new KE mutations route to Spring KE, Core KE becomes read-only and is later retired under writer fencing (§M35), `profiles.ke_role` becomes a Spring KE grant, Question Bank authoring goes live, and Knowledge Engine / Question Bank move to `TARGET_AUTHORITY` — with `content-api` served continuously throughout, including during the authoring outage window. |
| `localStatus` | `BLOCKED` — under §M8.1 `DEV_READY` never authorizes `TARGET_AUTHORITY` (`WAVE6_EXECUTION_BRIEF.md` C13); the Java port of the 9-level KE validation engine and its TS ↔ Java differential gate do not exist (`WAVE5_CLOSURE.md` F21). `architecture-boundaries.test.ts` asserts zero `TARGET_AUTHORITY` contexts. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` (per §M8.1) |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Everything of the dependency gates, plus a production change window and the M34 / M35 cutover and writer-fencing runbooks. |
| `requiredSecretNames` | *(those of the dependency gates)* |
| `requiredEvidence` | `EXTERNAL_CERTIFIED(5)` and `EXTERNAL_CERTIFIED(6)` records; the Java validation port's differential gate report; the cutover runbook log; continuous-serving telemetry of `content-api` across the window. |
| `estimatedExecutionSteps` | 1. Certify every dependency gate. 2. Build the Java validation port + differential gate (later wave). 3. Owner approval of the cutover (human). 4. Execute per M34 / M35. 5. Attach evidence. 6. Independent re-audit. |
| `dependencyGateIds` | `W5-EXT-REAL-CORE-SNAPSHOT`, `W5-EXT-HOSTED-CI`, `W5-EXT-DEPLOYED-RELAY-CONSUMER`, `W5-EXT-PROVIDER-BACKUP-RESTORE`, `W5-EXT-SUPABASE-TEST-PROJECT`, `W6-EXT-HOSTED-CI`, `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`, `W6-EXT-CDN-OBJECT-STORAGE`, `W6-EXT-STAGING-OUTAGE-DRILL`, `W6-EXT-REAL-PUBLICATION-PARITY`, `W6-EXT-SERVICE-IDENTITY` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-11-18 |

---

## 4E. Current Wave-7 deferred external gates

> Wave 7 (`MIGRATION_ROADMAP.md` §M17–§M20 — Learning) is recorded in `WAVE7_CLOSURE.md`; its `DEV_READY(7)` status is
> PASS, CLOSED on 2026-12-08 (local qualification only: EV7 at `bbe306caeb45f938d86c9381d4deaa66b80773a4`, W7-G verdict
> PASS, `W7-OWN-1`/`-2`/`-3` carved out by delegated owner authority). **It is NOT `EXTERNAL_CERTIFIED(7)`**: every
> check ran on Testcontainers / local PG17 and synthetic/fixture inputs, `learning` stays `LEGACY_AUTHORITY`,
> `contexts.ts` keeps `targetProvisioned: false`, and zero `TARGET_AUTHORITY` contexts stays asserted.
>
> **Flyway numbering note (`WAVE7_EXECUTION_BRIEF.md` C18):** Learning took `V019__provision_learning.sql`; KE
> mirror-reset takes the next free Flyway number after V019 (superseding WAVE6 C21's "V019 stays reserved" wording).
>
> **Re-scoped `W3-OWN-5` (`D-W7-3` / C15):** BFF `preparation_id` forwarding moves to `W7-EXT-CUTOVER`; W3-F stays green.

### 4E.1 `W7-EXT-HOSTED-CI` — Wave 7 suites and evidence collector in hosted CI

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-HOSTED-CI` |
| `wave` | Wave 7 — Learning (§M17–§M20) |
| `requirement` | The Wave 7 gate set, `node scripts/spring.mjs test`, every W7 live-PG lane (`W7_LIVE_PG_REQUIRED=1`), `collect-evidence.ts`, and `learning-readiness-gate.ts` pass on a hosted CI runner. |
| `localStatus` | `IN_PROGRESS` — local mirror EV7 (34 commands exit 0, 402 entries) and W7-G PASS at `bbe306ca`; not run on hosted CI. |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W0-EXT-E1`, `W6-EXT-HOSTED-CI` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.2 `W7-EXT-DEPLOYED-SHADOW` — Deployed progress-api platform relay, backbone and Spring shadow

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-DEPLOYED-SHADOW` |
| `wave` | Wave 7 — Learning (§M17.2 / §M17.3 lag criteria) |
| `requirement` | Deployed `progress-api` platform relay, `platform_event_backbone`, and Spring Learning shadow consumer run over a sustained clean window with measured lag below threshold. |
| `localStatus` | `IN_PROGRESS` — local cross-runtime shadow proven in W7-X on PG17; no deployed environment exists. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredSecretNames` | `PROGRESS_DATABASE_URL`, `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `KPSS_PLATFORM_LEARNING_DATASOURCE_JDBC_URL` (names only). |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.3 `W7-EXT-PROD-BACKFILL` — Real-learner backfill and §M18.5 reconciliation

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-PROD-BACKFILL` |
| `wave` | Wave 7 — Learning (§M17.3 / §M18.5) |
| `requirement` | Real-learner snapshot backfill and `LearningParityCli` CLEAN over the sealed real topic→concept mapping after `W7-HUM-*` sign-offs. |
| `localStatus` | `BLOCKED` — requires real learner data and sealed KPSS topic→concept mapping (`W7-HUM-TOPIC-CONCEPT-MAPPING`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W7-HUM-TOPIC-CONCEPT-MAPPING`, `W7-HUM-SR-MERGE-SIGNOFF`, `W7-HUM-GLK-RULE-SIGNOFF`, `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.4 `W7-EXT-SNAPSHOT-VOLUME` — Baseline route load at production volume and backbone envelope bound

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-SNAPSHOT-VOLUME` |
| `wave` | Wave 7 — Learning (§M17.3, Risk 12, C35) |
| `requirement` | Measure `/v1/internal/progress/learning-baseline` page size and cursor fan-out at production volume; establish explicit `platform_event_backbone` envelope bound (`PostgresEventBackbone.java` currently has no SQL CHECK constraint; only `progress-api` `domain_outbox` 8 192-byte CHECK bounds Wave 7 facts, C35). |
| `localStatus` | `NOT_APPLICABLE` — measured locally on synthetic corpus only. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.5 `W7-EXT-TOPIC-CENSUS` — Production topic reference census

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-TOPIC-CENSUS` |
| `wave` | Wave 7 — Learning (§M18.1 / C22) |
| `requirement` | Run `progress-topic-reference-census` against real production `progress-api` DB and resolve quarantined/UUID/unknown topic references (`0` unresolved before real re-keying). |
| `localStatus` | `IN_PROGRESS` — CLI and tests proven locally (`w7-topic-reference-census.test.ts`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.6 `W7-EXT-WRITER-FENCE` — §M35 writer fence on real progress-api DB

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-WRITER-FENCE` |
| `wave` | Wave 7 — Learning (§M17.4 / §M35) |
| `requirement` | Apply and independently verify `fence-progress-writer` / `verify-progress-fence` (`FENCED`) on the real `progress-api` DB at cutover. |
| `localStatus` | `IN_PROGRESS` — pre-authority drill proven locally (`w7-progress-fence.test.ts`); `--unfence` restricted to local pre-authority drill. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.7 `W7-EXT-RESTORE` — Backup/restore verification for Learning schema

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-RESTORE` |
| `wave` | Wave 7 — Learning (§M32 / §O37) |
| `requirement` | Persistent provider backups and scratch restore parity for `learning` schema (append-only `learning_evidence` triggers and grants intact). |
| `localStatus` | `NOT_APPLICABLE` — verified locally via Testcontainers `LearningPrivilegeIT` and `MigrationHistoryImmutabilityTest`. |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.8 `W7-EXT-SERVICE-IDENTITY` — `platform-learning` Stage-1 identity in deployed registry

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-SERVICE-IDENTITY` |
| `wave` | Wave 7 — Learning (T6 / §M30) |
| `requirement` | Register `platform-learning` in the deployed Stage-1 caller registry of `progress-api` with rotated credentials; verify `403` for non-`platform-learning` callers on `/v1/internal/progress/learning-baseline`. |
| `localStatus` | `IN_PROGRESS` — verified locally via `learning-baseline-ceiling.test.ts` and W7-X. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.9 `W7-EXT-CUTOVER` — Production Learning authority cutover, read migration, and retirement

| Field | Value |
|---|---|
| `gateId` | `W7-EXT-CUTOVER` |
| `wave` | Wave 7 — Learning (§M17.4 / §M17.5 / §M18.6 / §M18.7 / §M36) |
| `requirement` | Transition `learning` `TARGET_AUTHORITY` → `LEGACY_RETIRED`; migrate all inventoried readers (`w7-learning-read-path-inventory.test.ts`); implement BFF `preparation_id` forwarding (re-scoped `W3-OWN-5`); decide post-cutover producer identity and `learning.*` outbox (`aggregate_version` stream, C36); implement §M40 per-user erasure path; confirm zero parked learners (`NO_BASELINE = 0`, `ELIGIBILITY_NOT_ESTABLISHED = 0`); execute final fenced re-baseline bringing raw free text into mirrors (T19); deliver `W7-OWN-2` readiness/historical-snapshot model and `W7-OWN-3` pre-migration point-in-time query; lock §M17.4 traffic-fallback rollback window, §M36 reverse-sync decision, and inert-schema operator runbook (§3.6). |
| `localStatus` | `BLOCKED` — §M8.1 forbids `TARGET_AUTHORITY` in `DEV_READY`. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W7-EXT-HOSTED-CI`, `W7-EXT-DEPLOYED-SHADOW`, `W7-EXT-PROD-BACKFILL`, `W7-EXT-SNAPSHOT-VOLUME`, `W7-EXT-TOPIC-CENSUS`, `W7-EXT-WRITER-FENCE`, `W7-EXT-RESTORE`, `W7-EXT-SERVICE-IDENTITY` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-08 |

### 4E.10 Wave-7 `NEEDS_HUMAN` sign-offs (blocking real-data concept re-keying, not `DEV_READY(7)`)

| Id | What | Blocking | Status |
|---|---|---|---|
| `W7-HUM-TOPIC-CONCEPT-MAPPING` | Complete human-reviewed topic→concept mapping exercise (`= W3-OWN-2`, never simulated). | Real-data concept re-keying (`W7-OWN-1`) | `NEEDS_HUMAN` |
| `W7-HUM-SR-MERGE-SIGNOFF` | Learning domain owner signs off SR merge algorithm (`sr-merge-v1` is default only; §M20.2 / §M42) on frozen fixtures + representative sample of real merged concepts. | Real-data Global SR merge execution | `NEEDS_HUMAN` |
| `W7-HUM-GLK-RULE-SIGNOFF` | Domain owner signs off GLK many:1 aggregation and 1:N split rule (`glk-baseline-v1` is default only; C33, D-W7-10) on D1 golden outcomes. | Real-data GLK execution | `NEEDS_HUMAN` |
| `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF` | Domain owner signs off `prep-concept-progress-v1` (1:1 / 1:N / N:1 topic→concept completion rule; C37, D-W7-29) on D1 golden outcomes. | Real-data concept-progress execution | `NEEDS_HUMAN` |
| `W7-HUM-GUNCEL-KE-SUBJECT` | KE governance RFC resolving the 6 `guncel` topics (`KE_SUBJECT_MISSING` in Core `ke_subject` enum & Spring V016; D-W7-16). | `0` `needs_concept` topics in D-W7-13 | `NEEDS_HUMAN` |

---

## 4F. Current Wave-8 deferred external gates

> Added by `W8-O` (`WAVE8_CLOSURE.md`, `DEV_READY(8) — PASS, CLOSED`, local qualification only, `2026-12-14`, `evidenceCommit: 84a24fcb843b2454985ea85986082cf3a28a8f00`). All eleven `W8-EXT-*` gates stay `DEFERRED` or `BLOCKED`, `planner` stays `LEGACY_AUTHORITY`, and zero production deployment or cutover is authorized under `DEV_READY(8)`.

### 4F.1 `W8-EXT-HOSTED-CI`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-HOSTED-CI` |
| `wave` | Wave 8 — Planner (`WAVE8_EXECUTION_BRIEF.md` §6) |
| `requirement` | Run Wave 8 TS checks, 10-module Spring Reactor, live-PG lanes, and cross-runtime `W8-X` (`w8-planner-shadow-e2e.test.ts`) inside hosted CI. |
| `localStatus` | `PASS` — executed locally on Windows mirror + PG17 lane (`127.0.0.1:54371`) in `EV8`. |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Hosted CI runner with PostgreSQL 17, Docker/Testcontainers, Node.js, and JDK/Maven. |
| `requiredSecretNames` | `CI_REGISTRY_TOKEN` (names only; no secret values recorded) |
| `requiredEvidence` | Hosted CI workflow artifact URL + green `collect-evidence` + `planner-readiness-gate` JSON. |
| `estimatedExecutionSteps` | Trigger hosted Wave 8 workflow; archive `w8-evidence` & gate JSON. |
| `dependencyGateIds` | None |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.2 `W8-EXT-DEPLOYED-SHADOW`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-DEPLOYED-SHADOW` |
| `wave` | Wave 8 — Planner |
| `requirement` | Run deployed `planner-api` platform relay, `platform_event_backbone`, and Spring `PlannerShadowConsumer` over a sustained clean window (lag threshold TBD). |
| `localStatus` | `PASS` — proven in hermetic local `W8-F` + `W8-T` + `W8-X` runs only. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployed `planner-api` relay process, deployed `platform_event_backbone` DB, deployed `platform-app` shadow worker. |
| `requiredSecretNames` | `PLANNER_DATABASE_URL`, `PLATFORM_EVENT_BACKBONE_DATABASE_URL` |
| `requiredEvidence` | Sustained zero-incident shadow window metrics and cursor lag report below agreed threshold. |
| `estimatedExecutionSteps` | Deploy backbone + relay (enabled in staging/prod) + shadow consumer; monitor lag and zero incidents over target window. |
| `dependencyGateIds` | `W8-EXT-SERVICE-IDENTITY` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.3 `W8-EXT-PROD-BACKFILL`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-PROD-BACKFILL` |
| `wave` | Wave 8 — Planner |
| `requirement` | Execute `PlannerBackfillRunner` against real learners (`W8-K` `CLEAN`, zero unintended drift, and all parked `NO_BASELINE`/`INELIGIBLE` learners dispositioned). |
| `localStatus` | `PASS` — verified on synthetic local learners in `Wave8CompositionAppIT` and `W8-X` (`3` completed, `1` `NO_BASELINE`, `1` `INELIGIBLE`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Provisioned Spring Planner DB (`V020`), running `planner-api` internal baseline endpoint, Account/Preparation baseline state. |
| `requiredSecretNames` | `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL`, `PLANNER_BACKFILL_JDBC_PASSWORD` |
| `requiredEvidence` | Real-data backfill run summary + `planner-parity` CLI `CLEAN` report. |
| `estimatedExecutionSteps` | Run idempotent backfill by run key on target DB; triage any `NOT_COMPARED` learners before cutover. |
| `dependencyGateIds` | `W8-EXT-SERVICE-IDENTITY`, `W8-EXT-SNAPSHOT-VOLUME` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.4 `W8-EXT-LEDGER-CENSUS`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-LEDGER-CENSUS` |
| `wave` | Wave 8 — Planner (`W8-N` T11 census) |
| `requirement` | Run `scripts/planner/planner-carry-ledger-census.ts` on real `planner-api` data to measure historical `LEGACY_LEDGER_ANOMALY`, `restDayResets` (C19), and `postSealChanges` counts (counts TBD). |
| `localStatus` | `PASS` — census CLI verified on seeded local fixture & `W8-L`/`W8-X` states (`restDayResets = 4`, `legacyLedgerAnomalies = 1`, `postSealChanges = 4` locally). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Read-only access to target `planner-api` database snapshot. |
| `requiredSecretNames` | `PLANNER_DATABASE_URL` |
| `requiredEvidence` | Real-data census JSON output with owner sign-off on anomaly disposition. |
| `estimatedExecutionSteps` | Run `planner-carry-ledger-census.ts` against target replica; record actual counts. |
| `dependencyGateIds` | None |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.5 `W8-EXT-SNAPSHOT-VOLUME`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-SNAPSHOT-VOLUME` |
| `wave` | Wave 8 — Planner |
| `requirement` | Measure `planner.get-planner-baseline` v1 page payload sizes and transaction latencies at real production learner row counts (volume TBD). |
| `localStatus` | `PASS` — keyset `REPEATABLE READ` correctness verified in `planner-baseline.live-pg` locally. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production-scale `planner-api` DB or anonymized volume-equivalent clone. |
| `requiredSecretNames` | `PLANNER_DATABASE_URL` |
| `requiredEvidence` | Page size / p95 query latency report across `limit = 1..10`. |
| `estimatedExecutionSteps` | Benchmark baseline keyset pages on target volume; adjust operational batch page size if needed. |
| `dependencyGateIds` | None |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.6 `W8-EXT-WRITER-FENCE`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-WRITER-FENCE` |
| `wave` | Wave 8 — Planner (§M35, `W8-N`) |
| `requirement` | Apply `fence-planner-writer.ts --fence` (`program_days` & `tasks` only) on the live DB during cutover and confirm `FENCED` via `verify-planner-fence.ts` plus independent verification. |
| `localStatus` | `PASS` — pre-authority local drill passed on disposable PG17 lane (`w8-planner-fence`: 21/0/0). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Privileged cutover session against live Planner DB + `planner-api` HTTP endpoint. |
| `requiredSecretNames` | `PLANNER_FENCE_ADMIN_DATABASE_URL`, `PLANNER_SERVICE_SECRET` |
| `requiredEvidence` | Real cutover `verify-planner-fence.ts` `FENCED` output + post-fence relay catch-up proof. |
| `estimatedExecutionSteps` | Execute pre-cutover fence -> drain Node + platform relays -> verify `FENCED` independently. |
| `dependencyGateIds` | `W8-EXT-DEPLOYED-SHADOW`, `W8-EXT-PROD-BACKFILL` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.7 `W8-EXT-RESTORE`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-RESTORE` |
| `wave` | Wave 8 — Planner |
| `requirement` | Execute provider backup and verified restore drill covering schema `planner` (`V020`), `planner_fact_stream`, and `platform_event_backbone` with clean parity check after restore. |
| `localStatus` | `PASS` — local scratch DB dump/migrate validated in `PlannerSchemaIT` only. |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Managed Postgres backups / PITR snapshot + isolated restore target cluster. |
| `requiredSecretNames` | `BACKUP_STORAGE_CREDENTIALS` |
| `requiredEvidence` | Restore drill report with checksum & cursor-continuity verification. |
| `estimatedExecutionSteps` | Restore backup into scratch target; verify V020 integrity, sealed-day digests, and stream watermarks. |
| `dependencyGateIds` | None |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.8 `W8-EXT-SERVICE-IDENTITY`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-SERVICE-IDENTITY` |
| `wave` | Wave 8 — Planner (`WAVE8_EXECUTION_BRIEF.md` §6) |
| `requirement` | Provision deployed `platform-planner` caller identity, `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL`, and deployed `PLANNER_PLATFORM_RELAY_ENABLED` runtime configuration (alongside existing `PLANNER_DATABASE_URL` / relay / `READ_API_PLANNER_SERVICE_SECRET` secrets). |
| `localStatus` | `PASS` — caller ceiling (`PLANNER_BASELINE_ONLY_CALLER_IDS = ["platform-planner"]`) and off-by-default boot proven locally (`w8-planner-shadow-e2e`, `PlannerDefaultBootIT`). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployment secret manager / runtime configstore for `planner-api` and `platform-app`. |
| `requiredSecretNames` | `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL`, `PLANNER_PLATFORM_RELAY_ENABLED`, `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `PLANNER_DATABASE_URL`, `READ_API_PLANNER_SERVICE_SECRET` |
| `requiredEvidence` | Deployed service-auth smoke verification (`403` for non-`platform-planner` callers on baseline route). |
| `estimatedExecutionSteps` | Provision `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL` in target secret manager; enable relay env var on deployed relay worker. |
| `dependencyGateIds` | None |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.9 `W8-EXT-CRON-MOVE`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-CRON-MOVE` |
| `wave` | Wave 8 — Planner (§M31, `D-W8-8`) |
| `requirement` | Enable the Spring day-close worker on foundation `WorkQueue` + dispatcher and transition `systemCarryover`, `systemSeal`, `systemGetPendingClosures`, and SR-debt `systemAppendTask` onto Spring Planner commands with full topology verification (no cron slice moves before authority cutover). |
| `localStatus` | `BLOCKED` — `D-W8-8` intentionally omits a Spring day-close worker before authority cutover to prevent dual writers. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployed authoritative Spring Planner service + single-logical dispatcher + cron topology tests. |
| `requiredSecretNames` | `CRON_SECRET`, `SPRING_PLATFORM_CORE_SERVICE_SECRET` |
| `requiredEvidence` | Real-topology cron-concurrency & planner-cutover verification logs with Spring commands active. |
| `estimatedExecutionSteps` | After `W8-EXT-CUTOVER`, wire Spring `WorkQueue` day-close worker and redirect `/api/cron/nightly` Planner steps. |
| `dependencyGateIds` | `W8-EXT-CUTOVER` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.10 `W8-EXT-CUTOVER`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-CUTOVER` |
| `wave` | Wave 8 — Planner (`TARGET_AUTHORITY` -> `LEGACY_RETIRED`, §M21 / §M34 / §M36) |
| `requirement` | Authoritative Planner transition: route commands to Spring + re-point BFF (`src/lib/api-edge/planner-client.ts`) / AI (`systemGetToday`) / export clients; keep `read-api` producer compatibility (`C17`); deliver `W8-OWN-1` after Learning cutover; migrate provisioning & settings links (`D-W8-10`); implement §M40 erasure path (`D-W8-11`); run final fenced re-baseline for raw text; wire BFF `preparation_id` forwarding (`D-W8-3`); apply resolved `W8-HUM-SEALED-DAY-POLICY`; verify §M36 traffic fallback window and inert-schema drop runbook (§3.6). |
| `localStatus` | `BLOCKED` — §M8.1 cannot grant `TARGET_AUTHORITY` under `DEV_READY`. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Live Spring Planner + fenced `planner-api` + Learning authoritative query (`W8-OWN-1`). |
| `requiredSecretNames` | `SPRING_PLATFORM_CORE_SERVICE_SECRET`, `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL` |
| `requiredEvidence` | Signed cutover checklist with all dependency gates `PASS` and `planner` promoted only at production cutover. |
| `estimatedExecutionSteps` | Resolve `W8-HUM-*` & dependencies -> fence -> final parity -> switch commands -> verify fallback window. |
| `dependencyGateIds` | `W8-EXT-HOSTED-CI`, `W8-EXT-DEPLOYED-SHADOW`, `W8-EXT-PROD-BACKFILL`, `W8-EXT-LEDGER-CENSUS`, `W8-EXT-SNAPSHOT-VOLUME`, `W8-EXT-WRITER-FENCE`, `W8-EXT-RESTORE`, `W8-EXT-SERVICE-IDENTITY` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.11 `W8-EXT-RETIRE`

| Field | Value |
|---|---|
| `gateId` | `W8-EXT-RETIRE` |
| `wave` | Wave 8 — Planner (§M27) |
| `requirement` | Demote `planner-api` to read-only adapter and retire it after post-cutover stabilization without deleting tables, schemas, or credentials prematurely (§M27). |
| `localStatus` | `BLOCKED` — follows `W8-EXT-CUTOVER` + stabilization. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `NO` (post-cutover stabilization) |
| `requiredInfrastructure` | Stabilized authoritative Spring Planner runtime. |
| `requiredSecretNames` | None (no immediate secret deletion per §M27) |
| `requiredEvidence` | Zero residual legacy writes + post-cutover stabilization window sign-off. |
| `estimatedExecutionSteps` | Switch legacy `planner-api` to read-only -> observe stabilization window -> retire runtime while keeping inert storage per runbook. |
| `dependencyGateIds` | `W8-EXT-CUTOVER`, `W8-EXT-CRON-MOVE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4F.12 Wave-8 `NEEDS_HUMAN` policy items (open; never treated as locally resolved)

| Id | Open item | Blocking | Status |
|---|---|---|---|
| `W8-HUM-PROGRAM-CYCLE` | Plan after fixed 82-day dataset expiration (`2026-10-04`, `C4`, `D-W8-6`). | Post-cycle program window selection | `NEEDS_HUMAN` |
| `W8-HUM-SEALED-DAY-POLICY` | Policy on whether Spring rejects post-seal edits after cutover (`C7`, `T7`). | Cutover write validation (`W8-EXT-CUTOVER`) | `NEEDS_HUMAN` |

---

## 4G. Current Wave-9 deferred external gates

> Added by `W9-O` (`WAVE9_CLOSURE.md`, `DEV_READY(9) — PASS, CLOSED`, local qualification only, `2026-12-15`, `evidenceCommit: 0f2cae553a4a400383ccf3e7c84f78d21d9a11a9`). All eight `W9-EXT-*` gates stay `EXTERNAL` (`DEFERRED` or `BLOCKED`), `exams-api` stays `LEGACY_AUTHORITY`, no cron job has been re-pointed, and `assessment.targetProvisioned` stays `false`.

### 4G.1 `W9-EXT-HOSTED-CI`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-HOSTED-CI` |
| `wave` | Wave 9 — Assessment (`DEV_READY(9)`, §M22) |
| `requirement` | Run Wave 9 Spring, vitest, `W9-X` E2E, and live-PG17 lanes in hosted GitHub Actions CI. |
| `localStatus` | `PASS` — verified locally in `EV9` (`19/19` commands exit `0`, 2777 Spring tests, 292 vitest tests). |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Hosted GitHub Actions billing enabled + PostgreSQL 17 service container. |
| `requiredSecretNames` | None (hermetic synthetic test credentials inside ephemeral CI jobs) |
| `requiredEvidence` | Passing hosted CI workflow run log covering `collect-evidence.ts` and `assessment-readiness-gate.ts`. |
| `estimatedExecutionSteps` | Restore CI billing -> trigger Wave 9 verification workflow -> archive CI evidence index. |
| `dependencyGateIds` | None |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.2 `W9-EXT-PROD-HISTORICAL-BACKFILL`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-PROD-HISTORICAL-BACKFILL` |
| `wave` | Wave 9 — Assessment (§M22 / §M32 / §M33) |
| `requirement` | Execute read-only production historical denemeler backfill, per-record `sha256(JCS)` hash reconciliation (`AssessmentParityCli`), and deletion-status census against governance-approved production data. |
| `localStatus` | `PASS` — local seeded `W9-H` backfill, `W9-N` census, and `W9-R` parity CLI (`CLEAN`) proven. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Provisioned Spring Assessment DB + governance-approved read-only `exams-api` baseline endpoint + Account Lifecycle & Preparation baselines. |
| `requiredSecretNames` | `KPSS_PLATFORM_ASSESSMENT_BACKFILL_DATABASE_URL`, `KPSS_EXAMS_BASELINE_CALLER_CREDENTIAL` |
| `requiredEvidence` | Redacted parity report (`CLEAN`) + checkpoint/watermark audit log with zero unmapped anomalies. |
| `estimatedExecutionSteps` | Obtain governance sign-off -> enable `backfill` against production baseline -> run `run-parity.ts` -> review redacted report. |
| `dependencyGateIds` | `W9-EXT-SERVICE-IDENTITY`, `W9-EXT-PROVIDER-BACKUP-RESTORE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.3 `W9-EXT-SERVICE-IDENTITY`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-SERVICE-IDENTITY` |
| `wave` | Wave 9 — Assessment (§M30 / T9) |
| `requirement` | Provision deployed Stage-1 workload identity registering `platform-assessment` on `exams-api` (`EXAMS_SERVICE_AUTH_CALLERS_JSON`) and BFF `core` on Spring Assessment routes (`KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON`). |
| `localStatus` | `PASS` — Stage-1 caller ceiling verified locally in `W9-B`, `W9-P`, and `W9-X`. |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Secret manager / deployment environment config for `exams-api`, `core`, and `platform-app`. |
| `requiredSecretNames` | `EXAMS_SERVICE_AUTH_CALLERS_JSON`, `KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON`, `KPSS_PLATFORM_ASSESSMENT_DATABASE_URL`, `KPSS_PLATFORM_ASSESSMENT_GRADING_DATABASE_URL` |
| `requiredEvidence` | Live smoke test showing non-allowed callers rejected `403` and registered `core` + `platform-assessment` pairs accepted. |
| `estimatedExecutionSteps` | Mint pair credentials -> store in secret manager -> deploy config -> verify `403`/`401` ceiling. |
| `dependencyGateIds` | None |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.4 `W9-EXT-DEPLOYED-PIPELINE`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-DEPLOYED-PIPELINE` |
| `wave` | Wave 9 — Assessment (T5 / T6 / `D-W9-3`) |
| `requirement` | Deploy QB outbox relay -> `AssessmentPinningLifecycle` consumer (with dedicated `backbone-reader` DB role) -> `assessment.attempt.completed` v1 outbox relay, with lag and incident telemetry. |
| `localStatus` | `PASS` — local 487-question pinning, `n = 120` outbox insert, and QB outage isolation verified. |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Staging PostgreSQL 17 cluster, backbone DB, deployed `platform-app` worker & telemetry collector. |
| `requiredSecretNames` | `KPSS_PLATFORM_ASSESSMENT_PINNING_BACKBONE_READER_DATABASE_URL` |
| `requiredEvidence` | Staging lag & `pin_incident = 0` telemetry snapshot with QB schema isolation check. |
| `estimatedExecutionSteps` | Provision `backbone-reader` role -> enable pinning lifecycle in staging -> soak-test relay lag & incident counters. |
| `dependencyGateIds` | `W9-EXT-SERVICE-IDENTITY` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.5 `W9-EXT-CUTOVER`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-CUTOVER` |
| `wave` | Wave 9 — Assessment (production cutover deferred under `W9-EXT-CUTOVER`, §M22.4 / §M34 / §M35 / §M36) |
| `requirement` | Transfer `TARGET_AUTHORITY(assessment)` (forbidden under `DEV_READY`), execute production `exams-api` writer fence with independent verification (§M35), route BFF attempt/result traffic to Spring, demote `exams-api` to historical read-only adapter, re-point trend cron away from `src/application/cron.ts` to Spring `TrendInputProjection` worker, resolve open owner items & `D-W9-13` thresholds, and execute a §M36 rollback drill. |
| `localStatus` | `BLOCKED` — never `TARGET_AUTHORITY` under `DEV_READY` (§M8.1). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Live Spring Assessment + fenced `exams-api` + Staging/Prod observability + owner sign-offs (`W9-OWN-1`, `W3-OWN-2`). |
| `requiredSecretNames` | `KPSS_PLATFORM_ASSESSMENT_DATABASE_URL`, `KPSS_PLATFORM_ASSESSMENT_GRADING_DATABASE_URL`, `KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON` |
| `requiredEvidence` | Signed cutover checklist, independent fence verification, clean final parity report, and rollback drill log. |
| `estimatedExecutionSteps` | Complete `W9-EXT-PROD-HISTORICAL-BACKFILL` & `W9-EXT-DEPLOYED-PIPELINE` -> freeze/fence `exams-api` -> switch BFF + trend worker -> verify §M36 fallback. |
| `dependencyGateIds` | `W9-EXT-HOSTED-CI`, `W9-EXT-PROD-HISTORICAL-BACKFILL`, `W9-EXT-SERVICE-IDENTITY`, `W9-EXT-DEPLOYED-PIPELINE`, `W9-EXT-PROVIDER-BACKUP-RESTORE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.6 `W9-EXT-CRITICAL-JOURNEY`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-CRITICAL-JOURNEY` |
| `wave` | Wave 9 — Assessment (§M38 / `C12`) |
| `requirement` | Execute the §M38 `start -> submit -> grading` browser critical journey in hosted CI (requires learner attempt UI, which stays open product work per `C12`). |
| `localStatus` | `NOT_APPLICABLE` — learner attempt UI does not exist in Wave 9; API lifecycle proven locally in `W9-P` / `W9-X`. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Learner attempt UI + hosted Playwright runner + live Spring Assessment routes. |
| `requiredSecretNames` | None beyond deployed BFF/Supabase test-project config |
| `requiredEvidence` | Hosted Playwright run log for the §M38 attempt/submit/grading critical journey. |
| `estimatedExecutionSteps` | Deliver learner attempt UI -> add Playwright spec -> pass in hosted CI. |
| `dependencyGateIds` | `W9-EXT-HOSTED-CI`, `W9-EXT-CUTOVER` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.7 `W9-EXT-RETIRE-EXAMS-API`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-RETIRE-EXAMS-API` |
| `wave` | Wave 9 — Assessment (§M4.12 / §M27) |
| `requirement` | Retire `exams-api` after the historical-read compatibility window closes (entry/exit conditions and retirement owner open per §M4.12; never delete schemas or credentials prematurely). |
| `localStatus` | `BLOCKED` — follows `W9-EXT-CUTOVER` and post-cutover stabilization window. |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `NO` (post-cutover stabilization) |
| `requiredInfrastructure` | Stabilized authoritative Spring Assessment serving both live attempts and migrated historical results. |
| `requiredSecretNames` | None (retain historical credentials per runbook during stabilization) |
| `requiredEvidence` | Zero legacy reads/writes across the stabilization window + retirement owner sign-off. |
| `estimatedExecutionSteps` | Observe read-only window -> verify zero callers -> decommission `exams-api` runtime per Wave 13 retirement plan. |
| `dependencyGateIds` | `W9-EXT-CUTOVER` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4G.8 `W9-EXT-PROVIDER-BACKUP-RESTORE`

| Field | Value |
|---|---|
| `gateId` | `W9-EXT-PROVIDER-BACKUP-RESTORE` |
| `wave` | Wave 9 — Assessment (§M2.6 / §DP22 / §DP23) |
| `requirement` | Verify paid provider backups and scratch-restore drill including schema `assessment` (`V021`) and `exam_catalog.exam_scoring_policy` (`V022`). |
| `localStatus` | `NOT_APPLICABLE` — local `DEV_READY(9)` uses ephemeral PostgreSQL 17 Testcontainers + local Docker PG17. |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Paid database provider PITR / encrypted backup storage + isolated scratch restore target. |
| `requiredSecretNames` | Provider backup / restore operator credentials (stored in vault, never repo) |
| `requiredEvidence` | Redacted scratch-restore verification log validating checksums on `assessment.*` and `exam_catalog.exam_scoring_policy`. |
| `estimatedExecutionSteps` | Take encrypted provider snapshot -> restore to scratch DB -> verify table row counts & trigger invariants. |
| `dependencyGateIds` | None |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

---

## 4H. Current Wave-11 deferred external gates

> Ledger section letter `§4H` assigned per `CROSS_WAVE_SCHEDULE.md` **D-XW-2** (`§4F` Wave 8 and `§4G` Wave 9 remain reserved until their respective closures). Added by `W11-O` (`WAVE11_CLOSURE.md`, `DEV_READY(11) — PASS, CLOSED` local qualification only, `2026-12-14`, `evidenceCommit: 8bc571bef025f42121ba1bfced45c09ac662985d`). All seven `W11-EXT-*` gates stay `DEFERRED` or `BLOCKED` and authorize zero production deployment or `TARGET_AUTHORITY`. Note: `W11-HUM-C7` (`PUT /v1/settings/import` rotation markers) is a human decision tracked as `NEEDS_HUMAN` in `WAVE11_CLOSURE.md`, not an external infrastructure gate.

### 4H.1 `W11-EXT-HOSTED-CI`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-HOSTED-CI` |
| `wave` | Wave 11 — Node Domain Ownership Cleanup |
| `requirement` | Execute Wave 11 gates, live-PG suites, and `W11-X` in hosted GitHub Actions CI. |
| `localStatus` | `PASS` (local mirror Windows PG17 qualification at `8bc571be`, `97` indexed entries). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `reason` | GitHub Actions hosted CI billing / runner enablement requires Owner approval. |
| `lastVerifiedAt` | 2026-12-14 |

### 4H.2 `W11-EXT-NOTIFICATION-PROVIDERS`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-NOTIFICATION-PROVIDERS` |
| `wave` | Wave 11 — Notifications (`services/notifications-api`, `D-W11-14`) |
| `requirement` | Select real push/email vendors (§FTA48), wire production credentials outside repo, and verify real deliverability, bounce, and complaint webhooks. |
| `localStatus` | `PASS` (`mock-push` and `mock-email` local channels only; off by default). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `reason` | Real push/email vendors (§FTA48) and vendor API credentials are not provisioned. |
| `lastVerifiedAt` | 2026-12-14 |

### 4H.3 `W11-EXT-OAUTH-WEBHOOK-LIVE`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-OAUTH-WEBHOOK-LIVE` |
| `wave` | Wave 11 — External Integrations (`@kpss/external-integrations`, §M25) |
| `requirement` | Run live OAuth / PKCE and signed webhook round-trips against a real third-party provider with reachable callback endpoints. |
| `localStatus` | `PASS` (`MockProvider`, SSRF-safe fetch, OAuth state, and webhook verifier unit suites pass locally). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `reason` | Real third-party OAuth credentials and public callback endpoint are absent locally. |
| `lastVerifiedAt` | 2026-12-14 |

### 4H.4 `W11-EXT-CREDENTIAL-KMS`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-CREDENTIAL-KMS` |
| `wave` | Wave 11 — External Integrations (§SEC37, §M39) |
| `requirement` | Configure production KMS / secret manager custody and automated key rotation for credential envelopes. |
| `localStatus` | `PASS` (local AEAD credential envelope contract & rotation tests pass with test keys). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `reason` | Paid cloud KMS / managed secret store is not provisioned. |
| `lastVerifiedAt` | 2026-12-14 |

### 4H.5 `W11-EXT-DEPLOYED-RELAYS`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-DEPLOYED-RELAYS` |
| `wave` | Wave 11 — `W11-R` (Game/Social Relays, Notifications Consumer & Delivery Worker) |
| `requirement` | Deploy game/social outbox relays, notifications backbone consumer, and delivery worker in staging and verify production-like telemetry, lag alerts, and DLQ dashboards (`W11-OWN-11`). |
| `localStatus` | `PASS` (local hermetic relays, consumer, worker, and `W11-X` J1–J3 pass; all flags off by default). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `reason` | Staging environment and external observability backend (§O42) are absent locally. |
| `lastVerifiedAt` | 2026-12-14 |

### 4H.6 `W11-EXT-CUTOVER`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-CUTOVER` |
| `wave` | Wave 11 — Node Domain Ownership Cleanup (All 6 contexts) |
| `requirement` | Apply production schemas (`notifications` DB, `game` 0002, `social` moderation/outbox, `settings_refresh_schedule`), wire `game-api` to `content-api` & `FinishSessionOutcome` UI (`W11-OWN-4`, `W11-OWN-9`), resolve `W11-OWN-1` inbox migration, resolve `W11-HUM-C7` + `D5` before dropping legacy `settings` columns, and execute §M34–§M36 cutover with rollback runbook. |
| `localStatus` | `BLOCKED` (§M8.1 forbids `TARGET_AUTHORITY` / production cutover in `DEV_READY`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W11-EXT-HOSTED-CI`, `W11-EXT-NOTIFICATION-PROVIDERS`, `W11-EXT-OAUTH-WEBHOOK-LIVE`, `W11-EXT-CREDENTIAL-KMS`, `W11-EXT-DEPLOYED-RELAYS`, `W11-EXT-SUPABASE-AUTH` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-14 |

### 4H.7 `W11-EXT-SUPABASE-AUTH`

| Field | Value |
|---|---|
| `gateId` | `W11-EXT-SUPABASE-AUTH` |
| `wave` | Wave 11 — Bearer Auth & Core Settings / Refresh-Scheduler Suites |
| `requirement` | Run bearer-authenticated integration suites and Core settings / refresh-scheduler suites against a real Supabase test project (reuses `W5-EXT-SUPABASE-TEST-PROJECT`). |
| `localStatus` | `DEFERRED` (core integration bearer/Supabase suite skipped/failing locally without hosted project; service-level `W11-P` / `W11-S` / `W11-N` / `W11-G` suites PASS locally). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `status` | `DEFERRED` |
| `reason` | Paid hosted Supabase test project (`W5-EXT-SUPABASE-TEST-PROJECT` / `OA-1`) is not provisioned. |
| `lastVerifiedAt` | 2026-12-14 |

---

## 4I. Wave 10 deferred external gates (`W10-EXT-*`, `WAVE10_CLOSURE.md`)

> Wave 10 (`DEV_READY(10)` — `PASS, CLOSED`) qualifies locally with fake AI providers, hermetic local HTTP services, and synthetic credentials only (`blockingForDevelopment: NO` under §M8.1; `blockingForProductionCutover: YES`). None of the gates below are certified locally, and `ai-platform` keeps `LEGACY_AUTHORITY`.

### 4I.1 `W10-EXT-LIVE-MODEL-EVAL`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-LIVE-MODEL-EVAL` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Execute AI quality, tool-output format, and critic safety evaluation against real model providers under approved `W10-HUM-EVAL-THRESHOLDS`. |
| `localStatus` | `NOT_APPLICABLE` (local qualification runs fake providers only; real provider keys/network deferred). |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Real LLM provider accounts (NVIDIA NIM / configured providers) and network egress. |
| `requiredSecretNames` | `NVIDIA_API_KEY` (and configured provider keys; names only). |
| `requiredEvidence` | Signed evaluation report meeting `W10-HUM-EVAL-THRESHOLDS` against real provider endpoints. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4I.2 `W10-EXT-HOSTED-CI`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-HOSTED-CI` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Run all Wave 10 unit, live-PG equivalence, and `W10-X` cross-service E2E suites plus `ai-boundary-gate.ts` on hosted CI runners. |
| `localStatus` | `PASS` (local Windows mirror + local PG17 `EV10` green, 52/52 commands exit 0). |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Hosted CI runner with PG17 service container. |
| `requiredSecretNames` | Hosted CI database & runner secrets (names only). |
| `requiredEvidence` | Hosted CI workflow URL + archived `evidence-index.json` and `w10-gate-report.json`. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4I.3 `W10-EXT-DEPLOYED-AI-PATH`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-DEPLOYED-AI-PATH` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Build the `services/ai-api/Dockerfile` image (incl. `@kpss/curriculum`) and validate the deployed `core -> ai-api -> read-api / owners / content-api` path in staging. |
| `localStatus` | `PASS` (local process composition proven in `W10-X` / `W10-K`; container image build and staging deployment deferred). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Container registry/builder and staging deployment of Core, `ai-api`, `read-api`, and domain APIs. |
| `requiredSecretNames` | `AI_API_READ_API_SERVICE_SECRET`, `AI_API_PROGRESS_SERVICE_SECRET`, `AI_API_SETTINGS_SERVICE_SECRET`, `AI_API_EXAMS_SERVICE_SECRET`, `AI_API_PLANNER_SERVICE_SECRET`, `AI_SERVICE_SECRET`. |
| `requiredEvidence` | Passing container build log + staging smoke trace across all upstreams. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4I.4 `W10-EXT-SERVICE-IDENTITY`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-SERVICE-IDENTITY` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Provision distinct Stage-1 workload secrets/identities for `ai-api`, `read-api`, `core`, and owner internal routes in KMS/secret manager. |
| `localStatus` | `PASS` (fail-closed ceiling and synthetic workload identities proven locally). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Secret manager / KMS for inter-service credentials. |
| `requiredSecretNames` | `AI_SERVICE_AUTH_CALLERS_JSON`, `READ_API_SERVICE_AUTH_CALLERS_JSON`, `PROGRESS_SERVICE_AUTH_CALLERS_JSON`, `PLANNER_SERVICE_AUTH_CALLERS_JSON`, `EXAMS_SERVICE_AUTH_CALLERS_JSON`, `SETTINGS_SERVICE_AUTH_CALLERS_JSON`. |
| `requiredEvidence` | KMS audit showing per-caller credentials with fail-closed ceiling verified. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4I.5 `W10-EXT-RETRIEVAL-SCALE`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-RETRIEVAL-SCALE` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Validate retrieval index build, memory footprint, and latency at production corpus scale (plus vector/embedding decision if enabled). |
| `localStatus` | `PASS` (lexical retrieval over `content-api` baked `g0` generation verified locally). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Staging environment loaded with full production curriculum corpus. |
| `requiredEvidence` | Load/latency benchmark over full corpus within p95 budget. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4I.6 `W10-EXT-CJ-AI-TUTOR`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-CJ-AI-TUTOR` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Run Playwright §M38 `CJ-AI-TUTOR` end-to-end journey against deployed `core -> ai-api` in hosted CI. |
| `localStatus` | `PASS` (coach browser contract parity & NDJSON framing verified locally; live hosted Supabase UI run deferred). |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Hosted CI + Supabase test project (`W5-EXT-SUPABASE-TEST-PROJECT`). |
| `requiredEvidence` | Green Playwright run report for `CJ-AI-TUTOR` on `main`. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4I.7 `W10-EXT-CUTOVER`

| Field | Value |
|---|---|
| `gateId` | `W10-EXT-CUTOVER` |
| `wave` | Wave 10 — AI Boundary Hardening (§M24) |
| `requirement` | Enable production flags (`AI_COACH_ORCHESTRATION_ENABLED=true`, `AI_CONTEXT_SOURCE=projection`), complete stabilization window, and retire Core `src/application/ai/**` fallback path after prerequisite gates certify. |
| `localStatus` | `BLOCKED` (§M8.1 forbids `TARGET_AUTHORITY` / production cutover in `DEV_READY`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W10-EXT-LIVE-MODEL-EVAL`, `W10-EXT-HOSTED-CI`, `W10-EXT-DEPLOYED-AI-PATH`, `W10-EXT-SERVICE-IDENTITY`, `W10-EXT-RETRIEVAL-SCALE`, `W10-EXT-CJ-AI-TUTOR` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

---

## 4J. Wave 12 deferred external gates (`W12-EXT-*`, `WAVE12_CLOSURE.md`)

> Wave 12 (`DEV_READY(12)` — `PASS, CLOSED`) qualifies locally on `go1.27.4 windows/amd64` + PG17 with off-by-default flags and synthetic credentials only (`blockingForDevelopment: NO` under §M8.1; `blockingForProductionCutover: YES`). None of the gates below are certified locally, and both `realtime-game` and `game-core` keep `LEGACY_AUTHORITY`.

### 4J.1 `W12-EXT-HOSTED-CI`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-HOSTED-CI` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Execute `collect-evidence.ts --go-required`, `realtime-readiness-gate.ts --go-required`, Linux `go test -race ./...` (closing `W12-HUM-CGO`), and all 7 live-PG17 suites on hosted Linux CI runners. |
| `localStatus` | `PASS` (local Windows mirror + local PG17 `EV12` green `39/39`; `-race` skipped on Windows absent CGO per `D-W12-21`). |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Linux hosted CI runner with Go toolchain + CGO (`gcc`) + PG17 service container. |
| `requiredEvidence` | Hosted CI workflow run + `go test -race ./...` log + archived `evidence-index.json` and `w12-gate-report.json`. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.2 `W12-EXT-DEPLOYED-GO`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-DEPLOYED-GO` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Package `services/realtime-game` in its container/artifact, wire multi-instance staging DNS/WS TLS + OTLP collector, and verify reserve/checkpoint/finalize across real pods. |
| `localStatus` | `PASS` (local Go binary + `game-api` PG17 cross-language runs green locally; container/staging topology deferred). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Staging environment with WebSocket TLS ingress, shared checkpoint/lease volume, OTLP collector, and deployed `game-api`. |
| `requiredEvidence` | Staging deployment manifest + multi-instance health/OTel/rebind smoke report. |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.3 `W12-EXT-REAL-LOAD`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-REAL-LOAD` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Run connection-storm, steady-soak, cap-saturation, and drain-under-load over deployed network links against staging Go + Game Core (`§O36` row 11). |
| `localStatus` | `PASS` (local loopback load/soak verified in `w12-go-load.live-pg`). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W12-EXT-DEPLOYED-GO` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.4 `W12-EXT-SERVICE-IDENTITY`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-SERVICE-IDENTITY` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Register `realtime-game` in the deployed Stage-1 caller registry (`GAME_SERVICE_AUTH_CALLERS_JSON`) and KMS rotation (§M9.5). |
| `localStatus` | `PASS` (fail-closed `realtime-game` caller ceiling proven locally with synthetic secrets). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredSecretNames` | `GAME_SERVICE_AUTH_CALLERS_JSON`, `REALTIME_GAME_GAME_CORE_CREDENTIAL` (names only). |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.5 `W12-EXT-INTERNAL-MATCHES`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-INTERNAL-MATCHES` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Execute staff-only internal matches (`§M26.2 INT`) on deployed staging/prod-internal endpoint. |
| `localStatus` | `NOT_APPLICABLE` (requires real users and deployed endpoint). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W12-EXT-DEPLOYED-GO`, `W12-EXT-SERVICE-IDENTITY`, `W12-EXT-REAL-LOAD` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.6 `W12-EXT-SHADOW`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-SHADOW` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Run non-ranked shadow sessions with zero durable reward (`§M26.2 SHDW`) and compare outcomes under production telemetry. |
| `localStatus` | `NOT_APPLICABLE` (requires live traffic). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W12-EXT-INTERNAL-MATCHES` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.7 `W12-EXT-CANARY`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-CANARY` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Enable ranked Go active-session authority for a small cohort (`§M26.2 CAN`) while `FinalizeGameSession` remains the durable dedup boundary. |
| `localStatus` | `BLOCKED` (§M8.1 forbids `TARGET_AUTHORITY` / production cohort rollout under `DEV_READY`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W12-EXT-SHADOW` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.8 `W12-EXT-PROD-TELEMETRY`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-PROD-TELEMETRY` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Verify §O22 realtime game metrics and §O36 row 11 finalize latency / error budgets from live production telemetry. |
| `localStatus` | `NOT_APPLICABLE` (requires live production traffic). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W12-EXT-CANARY` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4J.9 `W12-EXT-CUTOVER`

| Field | Value |
|---|---|
| `gateId` | `W12-EXT-CUTOVER` |
| `wave` | Wave 12 — Realtime Game / Go (§M26) |
| `requirement` | Apply `services/game-api/db/migrations/0003_realtime_ownership.sql` to production Game Core DB, enable `GAME_RESERVE_COMMAND_ENABLED=1` / `GAME_FINALIZE_COMMAND_ENABLED=1`, wire client endpoint + DNS/app-store, and transition `realtime-game` after all prerequisite gates certify. |
| `localStatus` | `BLOCKED` (§M8.1 forbids `TARGET_AUTHORITY` / production cutover under `DEV_READY`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `dependencyGateIds` | `W12-EXT-HOSTED-CI`, `W12-EXT-DEPLOYED-GO`, `W12-EXT-REAL-LOAD`, `W12-EXT-SERVICE-IDENTITY`, `W12-EXT-INTERNAL-MATCHES`, `W12-EXT-SHADOW`, `W12-EXT-CANARY`, `W12-EXT-PROD-TELEMETRY` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

---

## 4K. Wave 13 deferred external gates (`W13-EXT-*`, `WAVE13_CLOSURE.md`)

> Ledger section `§4K` assigned per `WAVE13_EXECUTION_BRIEF.md` (`D-W13-12`). Wave 13 (`DEV_READY(13)`) is **local preparation only; zero retirements; every physical retirement row is `EXTERNAL`**. All `18` `W13-EXT-*` gates below are **`blockingForDevelopment: NO`** under §M8.1 and **`blockingForProductionCutover: YES`** (blocking production retirement, destructive drops, credential revocation, and final §M44 certification). None may be marked `CERTIFIED` without real, attached, independently re-audited external evidence; all `17` `migrationGovernance` contexts stay `LEGACY_AUTHORITY`.

### 4K.1 `W13-EXT-HOSTED-CI`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-HOSTED-CI` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27) |
| `requirement` | Execute Wave 13 gates, `auth-census` ratchet, `legacy-import-edges` ratchet, all 5 live-PG17 suites, and `retirement-readiness-gate.ts` on hosted GitHub Actions CI runners. |
| `localStatus` | `PASS` (local Windows mirror + local PG17 `EV13` green). |
| `externalStatus` | `OPEN_BLOCKED_EXTERNAL_BILLING` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | GitHub Actions hosted runner with PostgreSQL 17 service container. |
| `requiredSecretNames` | Hosted CI runner & PG17 test service configuration *(names only)*. |
| `requiredEvidence` | Hosted CI workflow run URL, commit SHA, and archived `evidence-index.json` + `w13-gate-report.json`. |
| `dependencyGateIds` | `W0-EXT-E1` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.2 `W13-EXT-PREREQ-CUTOVERS`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-PREREQ-CUTOVERS` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27) |
| `requirement` | Aggregate precondition: every prerequisite bounded context is `EXTERNAL_CERTIFIED`, holds `TARGET_AUTHORITY` with an independently verified writer fence (§M35), and has completed its §M8 stabilization window (`W2-EXT-STAGE6-CANARY`, §4B W3, `W4-EXT-DASHBOARD-CUTOVER`, `W6-EXT-KE-AUTHORITY-CUTOVER`, `W7-EXT-CUTOVER`, `W7-EXT-WRITER-FENCE`, `W8-EXT-CUTOVER`, `W9-EXT-CUTOVER`, `W10-EXT-CUTOVER`, `W11-EXT-CUTOVER`, `W12-EXT-CUTOVER`). |
| `localStatus` | `BLOCKED` (§M8.1 and §M27 forbid production cutover or retirement under `DEV_READY`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production deployments across all Spring, Node, and Go bounded contexts. |
| `requiredSecretNames` | Per-context production datasource and workload-identity credentials *(names only)*. |
| `requiredEvidence` | Certified cutover records and closed stabilization windows for every prerequisite `W2`–`W12` cutover gate. |
| `dependencyGateIds` | `W2-EXT-STAGE6-CANARY`, `W4-EXT-DASHBOARD-CUTOVER`, `W6-EXT-KE-AUTHORITY-CUTOVER`, `W7-EXT-CUTOVER`, `W7-EXT-WRITER-FENCE`, `W8-EXT-CUTOVER`, `W9-EXT-CUTOVER`, `W10-EXT-CUTOVER`, `W11-EXT-CUTOVER`, `W12-EXT-CUTOVER` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.3 `W13-EXT-PROD-BACKUP-BEFORE-RETIRE`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 / §DP22) |
| `requirement` | Capture real persistent production backups and verify scratch restores (`W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE`) immediately before any destructive table, schema, or FK drop. |
| `localStatus` | `PASS` (non-destructive dry-run `drop-plan.ts` + `identity-map-archive.ts` proven on local `w13_scratch_*` PG17). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Provider PostgreSQL backup artifacts + safe external scratch restore cluster. |
| `requiredSecretNames` | `DATABASE_URL`, `CORE_SCRATCH_DATABASE_URL`, per-service `*_DATABASE_URL` *(names only)*. |
| `requiredEvidence` | Pre-drop `pg_dump` artifact SHA256s + verified external scratch restore manifests. |
| `dependencyGateIds` | `W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.4 `W13-EXT-WRITE-PATH-REMOVAL`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-WRITE-PATH-REMOVAL` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 step 1) |
| `requirement` | Remove legacy domain write routes/mutations (`progress-api`, `planner-api`, `exams-api`, Core KE mutations) and legacy write code (`allowedLegacyFiles`) after each context completes `LEGACY_READ_ONLY` stabilization (`W8-EXT-RETIRE`, `W9-EXT-RETIRE-EXAMS-API`). |
| `localStatus` | `BLOCKED` (zero routes or files removed locally; import edges ratcheted by `W13-C1`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production BFF and standalone legacy Node services post-cutover. |
| `requiredSecretNames` | *(none beyond service deployment config)* |
| `requiredEvidence` | Zero legacy write traffic over stabilization window + boundary/import-edge tests confirming removal + `W13-HUM-RETIREMENT-OWNERS` sign-off. |
| `dependencyGateIds` | `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE`, `W8-EXT-RETIRE`, `W9-EXT-RETIRE-EXAMS-API` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.5 `W13-EXT-CREDENTIAL-REVOCATION`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-CREDENTIAL-REVOCATION` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 steps 2, 6; §M39) |
| `requirement` | Revoke old service DB write roles (keeping `SELECT` only during `LEGACY_READ_ONLY`) and revoke all temporary migration/backfill/relay DB credentials after cutovers stabilize; enforce DB network ACLs per §M28. |
| `localStatus` | `BLOCKED` (`revocation-checklist.ts` generates pure inventory only; zero credentials revoked locally). |
| `externalStatus` | `OPEN_EXTERNAL_INFRA_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production PostgreSQL clusters, role/ACL management, and KMS/secret manager. |
| `requiredSecretNames` | `PROGRESS_DATABASE_URL`, `PLANNER_DATABASE_URL`, `EXAMS_DATABASE_URL`, `SETTINGS_DATABASE_URL`, `ANALYTICS_DATABASE_URL`, `SOCIAL_DATABASE_URL`, `AI_DATABASE_URL`, `GAME_DATABASE_URL`, `KPSS_PLATFORM_*_BACKFILL_*` *(names only)*. |
| `requiredEvidence` | Audited revocation logs, failed-connection negative proof for old credentials, and DB ACL verification. |
| `dependencyGateIds` | `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-WRITE-PATH-REMOVAL` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.6 `W13-EXT-WORKLOAD-IDENTITY-STAGE4`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-WORKLOAD-IDENTITY-STAGE4` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 step 7; §M30 Stage 4) |
| `requirement` | Remove `x-service-auth` shared-secret path and helper calls (`SERVICE_AUTH_HEADER`, `createServiceAuthHeaders`, `requireServiceAuth`, etc.) once §M30 Stage 4 verifiable workload identity (mTLS or signed service tokens) runs on every caller (`W6`–`W12` `*-EXT-SERVICE-IDENTITY`). |
| `localStatus` | `BLOCKED` (`auth-census` ratchets existing `4` `LIT_SERVICE_AUTH` and `41` `SYM_SERVICE_AUTH` entries; zero removed locally). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployed workload identity infrastructure (mTLS / signed service tokens) across BFF, Node services, Spring, and Go. |
| `requiredSecretNames` | `*_SERVICE_AUTH_CALLERS_JSON`, `KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON`, workload signing keys/certs *(names only)*. |
| `requiredEvidence` | `auth-census` showing `LIT_SERVICE_AUTH` / `SYM_SERVICE_AUTH` = `0` on runtime paths + rejected unauthenticated/shared-secret calls in staging/prod. |
| `dependencyGateIds` | `W6-EXT-SERVICE-IDENTITY`, `W7-EXT-SERVICE-IDENTITY`, `W8-EXT-SERVICE-IDENTITY`, `W9-EXT-SERVICE-IDENTITY`, `W10-EXT-SERVICE-IDENTITY`, `W12-EXT-SERVICE-IDENTITY` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.7 `W13-EXT-SERVICE-ROLE-RESTRICTION`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-SERVICE-ROLE-RESTRICTION` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 step 7; §M30; §M42) |
| `requirement` | Remove `SUPABASE_SERVICE_ROLE` (`service_role`) from normal application/runtime paths (`src/lib/supabase/admin.ts` via `src/application/account.ts`, `src/lib/env.ts`) and restrict remaining uses strictly to audited privileged admin/migration/recovery capabilities. |
| `localStatus` | `BLOCKED` (`auth-census` pins `LIT_SERVICE_ROLE=5` incl. `2` `RUNTIME` entries; zero removed locally). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production Supabase Auth project + authoritative Account Lifecycle & §M40 deletion workflow. |
| `requiredSecretNames` | `SUPABASE_SERVICE_ROLE` *(name only)*. |
| `requiredEvidence` | `auth-census` confirming zero unapproved runtime `service_role` usage + audit log of scoped privileged operations. |
| `dependencyGateIds` | `W2-EXT-STAGE6-CANARY`, `W13-EXT-WORKLOAD-IDENTITY-STAGE4` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.8 `W13-EXT-SIGNED-DELEGATION`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-SIGNED-DELEGATION` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 step 7; §M30 Stage 3/4) |
| `requirement` | Replace `userId`-param delegation under service auth (tracked report-only by `RPT_USERID_DELEGATION`, e.g., `InternalBatchTaskQuestionCountRequest`) with §M30 Stage 3 bounded signed delegated-user context or direct token verification while keeping `LIT_USER_ID` (`x-user-id`) runtime usage at zero. |
| `localStatus` | `BLOCKED` (`LIT_USER_ID` = `0` `RUNTIME` locally; `RPT_USERID_DELEGATION` report-only until Stage 3/4). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployed Stage 3/4 signed delegation issuer/verifier across BFF, Node, and Spring services. |
| `requiredSecretNames` | Workload delegation signing key configuration *(names only)*. |
| `requiredEvidence` | Contract/integration proofs for bounded signed delegation + `RPT_USERID_DELEGATION` burned down to `0` and ratcheted. |
| `dependencyGateIds` | `W13-EXT-WORKLOAD-IDENTITY-STAGE4` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.9 `W13-EXT-CRON-DISPATCHER`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-CRON-DISPATCHER` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27; §M31) |
| `requirement` | Move remaining background slices (`learning`, `planner`, `assessment` trend inputs, `settings` rotation) to target owner workers, stand up the §M31 single-logical dispatcher (`D5` / `W13-HUM-DISPATCHER-OWNER`), and reduce/remove Vercel `/api/cron/nightly`. |
| `localStatus` | `BLOCKED` (`vercel.json` and `src/application/cron.ts` untouched locally). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployed Spring/Node owner workers and §M31 durable dispatcher scheduler. |
| `requiredSecretNames` | `CRON_SECRET` *(name only)*. |
| `requiredEvidence` | Dispatcher execution logs across all migrated slices + `vercel.json` / `src/application/cron.ts` retirement diff. |
| `dependencyGateIds` | `W8-EXT-CRON-MOVE`, `W11-EXT-CUTOVER`, `W13-EXT-PREREQ-CUTOVERS` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.10 `W13-EXT-EVENT-SCHEMA-RETIREMENT`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-EVENT-SCHEMA-RETIREMENT` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27; `C9`) |
| `requirement` | Retire legacy `EventEnvelope` forms and unversioned payloads once all deployed consumers run on the canonical §C9 envelope; define and enforce runtime schema-registry rejection (mechanism TBD per `C9`). |
| `localStatus` | `BLOCKED` (only build-time `contracts:check` exists locally; zero runtime schema registry). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Deployed event backbone and runtime schema-registry/validation mechanism across all producers/consumers. |
| `requiredSecretNames` | `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `EVENT_BACKBONE_DATABASE_URL` *(names only)*. |
| `requiredEvidence` | Zero legacy-envelope traffic observed over deprecation window + runtime rejection test for deprecated schemas. |
| `dependencyGateIds` | `W13-EXT-PREREQ-CUTOVERS` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.11 `W13-EXT-IDENTITY-MAP-ARCHIVE`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-IDENTITY-MAP-ARCHIVE` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 step 5) |
| `requirement` | Archive compatibility identity maps (`legacy_topic_id -> concept_id` once `W3-OWN-2` exists, `legacy_user -> preparation_id`, `legacy_ke_artifact_map`) as sha256-manifested NDJSON into durable audit storage after zero consumers resolve through them, then drop the map tables. |
| `localStatus` | `PASS` (`identity-map-archive.ts` proven non-destructive on local `w13_scratch_*` PG17 fixture of `legacy_ke_artifact_map`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production Spring platform DB + durable immutable audit archive store. |
| `requiredSecretNames` | `KPSS_PLATFORM_DB_URL` *(name only)*. |
| `requiredEvidence` | Archived NDJSON + SHA256 manifest in audit storage, zero-consumer window log, and post-backup drop DDL log. |
| `dependencyGateIds` | `W3-EXT-LEGACY-IDS`, `W3-EXT-BASELINE-BACKFILL`, `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.12 `W13-EXT-SHADOW-ADAPTER-REMOVAL`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-SHADOW-ADAPTER-REMOVAL` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27 step 5) |
| `requirement` | Drop Spring shadow schemas/tables (`V016`–`V022` backfill/shadow artifacts), dual-read adapters (`SELECTED_PREPARATION_ADAPTER`, `src/lib/migration/contexts.ts`), transitional `analytics-api` split routes (`R-19`), and `social_notifications` inbox proxy (`R-24`) after production cutovers stabilize. |
| `localStatus` | `BLOCKED` (zero adapters or shadow tables removed locally). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production Core BFF, Node services, and Spring platform DBs after stabilization. |
| `requiredSecretNames` | `KPSS_PLATFORM_DB_URL`, `ANALYTICS_DATABASE_URL`, `SOCIAL_DATABASE_URL`, `NOTIFICATIONS_DATABASE_URL` *(names only)*. |
| `requiredEvidence` | Zero adapter/shadow read telemetry + topological drop verification. |
| `dependencyGateIds` | `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.13 `W13-EXT-CORE-RESIDUAL-RETIRE`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-CORE-RESIDUAL-RETIRE` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M2.3, §M27, `C1`, `C3`, `C4`) |
| `requirement` | Retire Core residual tables and paths after target authority & extraction owners are certified: `profiles` (`R-13`), `domain_outbox` + `0053` `account.registered` relay (`R-15`, `C1`), `subjects`/`topics` (`R-16`), Core KE public tables (`R-17`), `write_rate_limits` (`R-18`, `W13-HUM-RATE-LIMIT-OWNER`), `workbook_cards` extraction (`R-12`, `W13-HUM-WORKBOOK-TARGET`), `daily_metrics` Drizzle export (`R-12`/`R-21`), and Core `/notlar` FS reader (`R-25`). |
| `localStatus` | `BLOCKED` (all Core residual tables & `domain_outbox` `ACTIVE_RESIDUAL` preserved locally). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production Core DB + authoritative Spring (`account-lifecycle`, `curriculum-registry`, `knowledge-engine`) and Node (`content-delivery`, Security) targets. |
| `requiredSecretNames` | `DATABASE_URL` *(name only)*. |
| `requiredEvidence` | Pre-drop backups (`W13-EXT-PROD-BACKUP-BEFORE-RETIRE`), `W13-HUM-*` target decisions, and post-drop schema verification. |
| `dependencyGateIds` | `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.14 `W13-EXT-AUTH-USERS-FK`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-AUTH-USERS-FK` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M27; §M40) |
| `requirement` | Remove `auth.users` `onDelete: cascade` foreign keys (`0026`, `0038`) and legacy `handle_new_user` / `0053` trigger once Account Lifecycle owns production standing and the §M40 owner-by-owner deletion workflow is live. |
| `localStatus` | `BLOCKED` (zero Core migrations added or removed locally). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production Supabase Auth + Core DB + live §M40 durable deletion workflow. |
| `requiredSecretNames` | `DATABASE_URL` *(name only)*. |
| `requiredEvidence` | Live §M40 deletion workflow verification + schema audit confirming zero `auth.users` FKs remain (`user_id` plain UUID). |
| `dependencyGateIds` | `W2-EXT-STAGE6-CANARY`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE`, `W13-EXT-CORE-RESIDUAL-RETIRE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.15 `W13-EXT-JSONB-LEGACY-ROWS`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-JSONB-LEGACY-ROWS` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (`C4`, `D-W13-7`, `D-W13-8`) |
| `requirement` | Either run a production backfill rewriting pre-W13 string-scalar `jsonb` rows (`jsonb_typeof(envelope) = 'string'`) in `analytics-api`, `planner-api`, `exams-api` (and Core KE if applicable) to jsonb objects, or formally sign off on keeping tolerant `parseEnvelope` readers permanently. |
| `localStatus` | `PASS` (new writes emit jsonb objects with identical `canonicalHash` & tolerant readers verified on local PG17 in `W13-J1`/`J2`/`J3`). |
| `externalStatus` | `OPEN_DEPLOYED_ENV_REQUIRED` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production `analytics-api`, `planner-api`, `exams-api`, and Core databases. |
| `requiredSecretNames` | `ANALYTICS_DATABASE_URL`, `PLANNER_DATABASE_URL`, `EXAMS_DATABASE_URL`, `DATABASE_URL` *(names only)*. |
| `requiredEvidence` | Production row-type census (`jsonb_typeof = 'string'` count = `0` after backfill) or formal owner sign-off retaining tolerant readers. |
| `dependencyGateIds` | `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `status` | `DEFERRED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.16 `W13-EXT-SETTINGS-COLUMNS`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-SETTINGS-COLUMNS` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (`C4`, `R-23`, `D-W11-1`) |
| `requirement` | Close the `settings_refresh_schedule` compatibility window and drop legacy `settings` rotation columns in `settings-api` once export/import (`W11-HUM-C7`) and §M31 dispatcher (`D5`) settle in production. |
| `localStatus` | `BLOCKED` (`W11-HUM-C7` & `D5` remain open locally; zero columns dropped). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production `settings-api` DB and §M31 dispatcher. |
| `requiredSecretNames` | `SETTINGS_DATABASE_URL` *(name only)*. |
| `requiredEvidence` | Closed `W11-HUM-C7` disposition, zero legacy-column readers, and post-drop schema check. |
| `dependencyGateIds` | `W11-EXT-CUTOVER`, `W13-EXT-CRON-DISPATCHER`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.17 `W13-EXT-AI-FALLBACK-RETIRE`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-AI-FALLBACK-RETIRE` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (`C4`, `R-20`, `D-W10-17`) |
| `requirement` | Re-point `koc/data.ts`, run `AI_COACH_ORCHESTRATION_IN_AI_API` + `AI_CONTEXT_SOURCE=projection` stably in production, and retire Core AI orchestration (`src/application/ai/**`, `src/lib/ai/**`), `ai-api` `/v1/chat` duplicate, legacy `progress`/`exams` `ai-context` routes/DTOs, and `src/db/schema/ai-coach.ts`. |
| `localStatus` | `BLOCKED` (Core fallback retained under `W10-OWN-3` until `W10-EXT-CUTOVER`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Production Core BFF, `ai-api`, `read-api`, `progress-api`, and `exams-api`. |
| `requiredSecretNames` | `AI_DATABASE_URL`, `DATABASE_URL` *(names only)*. |
| `requiredEvidence` | Closed `W10-EXT-CUTOVER` stabilization + `w10-ai-import-fence` & `auth-census` confirming removal. |
| `dependencyGateIds` | `W10-EXT-CUTOVER`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

### 4K.18 `W13-EXT-FINAL-CERTIFICATION`

| Field | Value |
|---|---|
| `gateId` | `W13-EXT-FINAL-CERTIFICATION` |
| `wave` | Wave 13 — Legacy Retirement / Enforcement (§M44) |
| `requirement` | Final §M44 certification: every canonical bounded context (`17/17`) is in `TARGET_AUTHORITY` or `LEGACY_RETIRED` (or Go explicitly deferred per §M44), CI enforcement is hard-on across all rules (connection audit, workload identity, zero `x-user-id`, zero normal-runtime `service_role`), reconciliation is clean, and migration alerts are converted to steady-state signals. |
| `localStatus` | `BLOCKED` (`DEV_READY(13)` is local preparation only; zero retirements; all 17 contexts stay `LEGACY_AUTHORITY`). |
| `externalStatus` | `OPEN_DEPENDS_ON_REAL_ARTIFACT` |
| `blockingForDevelopment` | `NO` |
| `blockingForProductionCutover` | `YES` |
| `requiredInfrastructure` | Full production KPSS-OS platform across Core BFF, Spring, Node, and Go. |
| `requiredSecretNames` | All canonical production environment contracts *(names only)*. |
| `requiredEvidence` | All `W13-EXT-*` gates `CERTIFIED`, clean cross-context reconciliation, and independent §M44 audit sign-off. |
| `dependencyGateIds` | `W13-EXT-HOSTED-CI`, `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE`, `W13-EXT-WRITE-PATH-REMOVAL`, `W13-EXT-CREDENTIAL-REVOCATION`, `W13-EXT-WORKLOAD-IDENTITY-STAGE4`, `W13-EXT-SERVICE-ROLE-RESTRICTION`, `W13-EXT-SIGNED-DELEGATION`, `W13-EXT-CRON-DISPATCHER`, `W13-EXT-EVENT-SCHEMA-RETIREMENT`, `W13-EXT-IDENTITY-MAP-ARCHIVE`, `W13-EXT-SHADOW-ADAPTER-REMOVAL`, `W13-EXT-CORE-RESIDUAL-RETIRE`, `W13-EXT-AUTH-USERS-FK`, `W13-EXT-JSONB-LEGACY-ROWS`, `W13-EXT-SETTINGS-COLUMNS`, `W13-EXT-AI-FALLBACK-RETIRE` |
| `status` | `BLOCKED` |
| `lastVerifiedAt` | 2026-12-15 |

---

## 5. Policy Decision Register — Account Lifecycle Stage 6

The Stage-6 LOCAL PREP work identified unresolved runbook values.
`MIGRATION_ROADMAP.md` explicitly reserves these as **migration-runbook
decisions** (§M34, §M36) rather than locking them canonically — this
register records each one so it cannot be silently skipped, invented, or
forgotten before real Stage-6 execution. **No numeric value is assigned by
this document.**

**`W2-OWN-3` — decided 2026-11-11 by delegated owner authority:** items 1–8
below and the reconciliation divergence alert levels are deferred to
`EXTERNAL_CERTIFIED` — they require real traffic to set. They do not block
`DEV_READY(2)`; each stays an open value that must be decided, with real
operational evidence, before `W2-EXT-STAGE6-CANARY` can be certified or any real
Stage-6 execution begins.

**Canonical approval owner.** Neither `MIGRATION_ROADMAP.md` nor
`PLATFORM_ARCHITECTURE.md` names an explicit canonical approval authority
for any of the 8 decisions below — the §M41 Risk Register's `Owner` column
(`Migration lead`, `Account Lifecycle owner`, `Security owner`, etc.) is a
vocabulary for **risk ownership**, not an explicit grant of **decision
approval authority** for migration-runbook policy values, and applying it
here by analogy would be an inferred assignment, not a canonical one.
**This gap is now closed by an explicit governance-authority-establishment
decision**, recorded in full in
`docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`: the
canonical approval owner for all 8 decisions below is the **`PROJECT_OWNER`
role** (exclusive, role-bound, sole authority, non-delegable by default,
transferable only on an explicit, recorded ownership transfer — see that
record for the full model). Each row below therefore records its canonical
approval owner as `PROJECT_OWNER` (role-based; see
`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) rather than the prior
placeholder, `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`. **This establishment
identifies WHO may approve each decision below — it does not itself
approve, resolve, or supply a value for any of them**; every decision
remains `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` until a separate,
future, dedicated act by that role does so. A separate, clearly
**non-authoritative** "Suggested coordination role" column offers a
planning-convenience proposal drawn from the §M41 vocabulary by analogy —
it is explicitly `INFERRED / PROPOSED`, **NOT CANONICAL AUTHORITY**, and
must not be read as satisfying any approval requirement on its own.

| # | Decision | Why it matters | Evidence that should inform it | Canonical Approval Owner | Suggested coordination role (INFERRED / PROPOSED — NOT CANONICAL AUTHORITY) | When it must be decided |
|---|---|---|---|---|---|---|
| 1 | Clean-window **duration** | §M34's exit gate ("a sustained clean window") is meaningless without a bound — too short risks a false-clean read, too long delays every later wave with no safety benefit | comparable Wave-0/Wave-1 shadow-comparison windows once they exist; real observed traffic volume at the target environment | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (§M41 risk-ownership vocabulary, by analogy to R1/R10/R19 — cutover/rollback-class risks) | before any live Stage-6 canary observation window (§4.2 / §4.3) begins |
| 2 | Maximum **rejection** threshold | separates ordinary noise from a signal the canary should halt on | the local `Stage5FailClosedValidationIT` / `Stage6FailClosedIT` rejection-reason taxonomy, re-observed at real volume | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (same analogy as item 1) | before any live Stage-6 canary observation window (§4.2 / §4.3) begins |
| 3 | Maximum **failure** threshold | distinguishes a transient blip from a genuine defect that should stop admissions | §O36-style SLO framing, scoped to this gate (Account Lifecycle has no existing `PLATFORM_ARCHITECTURE.md` §O35/§O36 tier row of its own) | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (same analogy as item 1) | before any live Stage-6 canary observation window (§4.2 / §4.3) begins |
| 4 | Minimum meaningful **command/event volume** | directly closes the observability gap in `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — a window must have SEEN enough traffic to mean anything | the approved cohort size (item 6) × expected command frequency for that cohort | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (same analogy as item 1) | before any live Stage-6 canary observation window (§4.2 / §4.3) begins |
| 5 | **Backlog / lag** threshold, if applicable | only relevant if a future Stage-6 design reintroduces an async/event-fed element; the current command-driven design (`Stage6AccountCommandService`) has no backlog concept | whether Stage-6's real design stays synchronous-command-only or gains an async element | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (same analogy as item 1) | before any asynchronous Stage-6 design requiring a backlog/lag policy is approved — only if such a design is adopted; not applicable to the current synchronous command-driven design |
| 6 | Approved staff cohort **selection / approval authority** | no self-enrollment is permitted (§B above); someone concrete must approve who is in scope, and revoke them | organizational staff roster; the smallest practical initial set | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Account Lifecycle owner` jointly with `Security owner` (§M41 risk-ownership vocabulary, by analogy; §SEC22 separation of duties — granting privileged access is itself a gated action) | before the staff-identity-source mechanism is implemented and before any cohort member is approved (§4.1, category J) |
| 7 | Legacy staff-account **fencing mechanism** | §4.1 category H — the single hardest open item; §M35 leaves the mechanism choice open per context | the §M35 mechanism/verification menus, evaluated against how the real legacy suspension path is actually operated (Supabase dashboard today) | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (§M41 risk-ownership vocabulary, by analogy to R1 "dual-authority / split brain" — the same risk class) | before the legacy staff-account writer-fencing mechanism is implemented and independently dry-run verified (§4.1, category H) |
| 8 | Rollback decision / observation window | §M36: "a bounded period after cutover during which traffic fallback is safe (runbook decision)" — Stage-6 is a scoped authority transfer, so the same open question applies to it | the same evidence that informs item 1, plus how fast a clean flag-off can happen before real divergence accumulates once Stage 6 is live | `PROJECT_OWNER` (role-based; see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) | `Migration lead` (§M41 risk-ownership vocabulary, by analogy to R19 "rollback after target writes diverged") | before any live Stage-6 canary observation window (§4.2 / §4.3) begins |

Every row's `STATUS` is `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY`. None
may be resolved by this documentation round; none are resolved by it. No
"Suggested coordination role" entry above may be treated as a canonical
approval — it exists only to aid future planning discussion.

---

## 6. Provider PITR — closed evidence (NOT a deferred gate)

This is recorded as **closed evidence**, not a deferred gate. It is not re-opened
as a blocker.

| Project | Project ref | Plan posture | PITR | Retention |
|---|---|---|---|---|
| `kpss-os` | `kqovzwfxnwrjhzqddpoc` | Free | **NOT ENABLED — `PLAN_LIMITED`** | N/A |
| `kpss-os-test` | `phdjqdsylbouexulzbjj` | Free | **NOT ENABLED — `PLAN_LIMITED`** | N/A |

- **Observed:** 2026-09-06, Supabase Dashboard (manual). Both PITR pages report
  *"Point in Time Recovery is a Pro Plan add-on"* / *"Starts at $100/month"*.
- **Status:** `CLOSED_KNOWN_UNAVAILABLE_PLAN_LIMITED`.
- **No paid upgrade was performed** and none is recommended here.
- PITR-backed RPO is **not applicable** under the current posture; the
  conservative RPO/RTO figures in `src/test/migration/restore/RPO_RTO_POSTURE.md`
  are unchanged.
- Full evidence: `docs/observability/RESTORE_EXIT_GATE.md` §3b.

**Do not re-open this as a blocker.**

---

## 7. Paid transition runbook (future)

When funding becomes available, the deferred gates are certified in this order.
Every cost-bearing or destructive step requires **explicit human approval** (see
§8).

1. **Re-audit** this deferred ledger — confirm each `localStatus` still holds and
   each `requiredEvidence` list is still correct.
2. **Provision only the required external resources** named in the gate entries —
   nothing speculative.
3. **Obtain canonical PostgreSQL connection URLs** for the provisioned DBs.
4. **Configure the canonical secret NAMES with real values outside documentation**
   (CI / secret store) — never in this repo, never in this file.
5. **Run the existing schema migrations** (`migrate.ts` runners / Spring migration
   runner) against the provisioned DBs — expand → migrate → contract.
6. **Execute any wave-specific data motion** in canonical order:
   snapshot → watermark → backfill → live tail → catch-up → reconciliation.
7. **Generate real persistent DB backup artifacts** (`nightly-backup.yml` +
   `service-db-backup.yml`) → certifies `W0-EXT-G6-BACKUP`.
8. **Restore artifacts into safe external scratch infrastructure** and verify
   schema / table / row-count parity → certifies `W0-EXT-G6-RESTORE`.
9. **Capture a real operational RED baseline** from staging or a
   production-readonly window → certifies `W0-EXT-RED-BASELINE`.
10. **Execute hosted CI / browser journeys** on a real runner → certifies
    `W0-EXT-E1`.
11. **Collect and attach evidence** (run URLs, artifact SHAs, datasets) to the
    corresponding ledger entries.
12. **Independent re-audit** of the attached evidence.
13. **Mark a gate `CERTIFIED` only with real external evidence** — never from a
    local drill, never by inference.
14. **Only after every cutover dependency for a context is `CERTIFIED`:**
    authorize that context's `READY_FOR_CUTOVER → TARGET_AUTHORITY` transition
    (canonical §M8 + §M34 gates still apply in full).
15. **Apply independently verified writer fencing** (§M35) at the cutover moment.
16. **After the bounded stabilization window:** proceed through the canonical
    §M8 states (`STABILIZING → LEGACY_READ_ONLY → LEGACY_RETIRED`).
17. **Revoke temporary migration credentials** after each cutover (§M39).

---

## 8. One-prompt future orchestration

The future paid transition **may** be coordinated by a single comprehensive AI
orchestration prompt that sequences the §7 runbook technically.

That orchestration prompt **cannot** invent approval or evidence. Human approval
remains **mandatory** for:

- cost-bearing resource provisioning;
- provider authentication;
- secret entry / rotation;
- destructive production changes;
- authority-cutover approval where the canonical roadmap requires it.

The orchestration prompt may propose and sequence; it may not self-certify a
gate, self-approve a spend, or represent its own local runs as external evidence.

---

## 9. Portability principle

| Horizon | Topology |
|---|---|
| **Now / zero-cost** | Local dedicated PostgreSQL databases per standalone service (`docker-compose.services.yml`), plus the local Core DB. |
| **Future** | Dedicated provider PostgreSQL / Supabase database / project topology, **as chosen at provisioning time**. The physical grouping (how many provider projects, how DBs are colocated) is an infrastructure decision, not a locked Final Target Architecture requirement — unless `PLATFORM_ARCHITECTURE.md` explicitly mandates it. The system is *portable to* that topology. |

The **canonical environment contracts are stable across both horizons**:

```
PLANNER_DATABASE_URL
PROGRESS_DATABASE_URL
EXAMS_DATABASE_URL
SETTINGS_DATABASE_URL
ANALYTICS_DATABASE_URL
SOCIAL_DATABASE_URL
AI_DATABASE_URL
GAME_DATABASE_URL
```

Each service already fails closed if its own `*_DATABASE_URL` is absent and has
**zero fallback** to the Core DB or a sibling. Replacing local infrastructure
with provider infrastructure is a configuration change behind these names — it
**must not require a business-domain rewrite**.

---

## 10. What this document does not do

- It does not change `PLATFORM_ARCHITECTURE.md` or any target decision.
- It does not reorder or renumber migration waves.
- It does not add states to the §M8 machine — `DEV_READY` / `EXTERNAL_CERTIFIED`
  are governance gates, not M8 states.
- It does not weaken: exactly one authoritative writer · mandatory writer
  fencing · shadow ≠ authority · no cross-domain DB access · no distributed 2PC ·
  transactional outbox / at-least-once / idempotency · reconciliation before
  authority · snapshot → watermark → backfill → live tail → catch-up →
  reconciliation → cutover · `pending_deletion` / `deleted` anti-resurrection ·
  `MIGRATION_BASELINE` for missing history · bounded rollback window · migration
  credential revocation · no fabricated external evidence.
- It does not authorize any production deployment, authority transfer, writer
  fencing, or legacy retirement.
- Recording `W2-EXT-STAGE6-CANARY` (§4) and its Policy Decision Register (§5)
  does **not** authorize real Stage-6 execution. After this documentation
  change: `targetProvisioned` stays `false`; `EXTERNAL_CERTIFIED` stays
  `NO` / `DEFERRED`; `TARGET_AUTHORITY`, production cutover, writer switch,
  and legacy retirement all stay NOT AUTHORIZED; Account Lifecycle M8 stays
  `LEGACY_AUTHORITY`. Only real, attached, independently re-audited external
  evidence against every item in §4.1 moves this gate to `CERTIFIED`.
