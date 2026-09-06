# Deferred External Certification Gates — Ledger

| Field | Value |
|---|---|
| **Document** | `docs/architecture/DEFERRED_EXTERNAL_GATES.md` |
| **Status** | **CANONICAL EXECUTION GOVERNANCE COMPANION** — subordinate to `MIGRATION_ROADMAP.md` (execution authority) and `PLATFORM_ARCHITECTURE.md` (target authority). It does not outrank either. |
| **Target Architecture** | **UNCHANGED / CLOSED.** This document changes nothing in `PLATFORM_ARCHITECTURE.md`. Bounded-context ownership, runtime ownership, the Preparation / Learning models, Question Bank / Content Delivery / Assessment boundaries, AI ownership, Go Realtime Game ownership, database ownership, the security model, event/outbox semantics, the §M8 state machine, writer fencing, rollback semantics, deletion-resurrection protections, migration-credential retirement, and the no-fabricated-history rule are all untouched. |
| **Purpose** | Track the real external / cloud / provider / hosted-CI **certification gates that are intentionally deferred** while development proceeds at zero infrastructure cost, and record exactly what each gate needs before it can be certified. |
| **Hard rule** | **This document NEVER converts local evidence into external certification.** A local drill result is recorded under `localStatus` only. `externalStatus` moves to `CLOSED` / `CERTIFIED` **only** with real external evidence, attached and independently re-audited. |
| **Companion of** | `MIGRATION_ROADMAP.md` §M8.1 (execution governance gates — `DEV_READY` / `EXTERNAL_CERTIFIED`), §M10 (Wave 0), §M11 (Wave 1). |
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

## 4. Provider PITR — closed evidence (NOT a deferred gate)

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

## 5. Paid transition runbook (future)

When funding becomes available, the deferred gates are certified in this order.
Every cost-bearing or destructive step requires **explicit human approval** (see
§6).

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

## 6. One-prompt future orchestration

The future paid transition **may** be coordinated by a single comprehensive AI
orchestration prompt that sequences the §5 runbook technically.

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

## 7. Portability principle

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

## 8. What this document does not do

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
