# Wave 2 — Stage 6 External Evidence Runbook (`W2-EXT-STAGE6-CANARY`)

**Companion of:** `docs/architecture/DEFERRED_EXTERNAL_GATES.md` §4 (the gate
ledger — this document is the operator-facing execution package for gate
`W2-EXT-STAGE6-CANARY`; it does not change, override, or duplicate the
ledger's governance status, only prepares HOW its evidence will be
collected). Same relationship as `RESTORE_EXIT_GATE.md` to `W0-EXT-G6-*`.

**Document status:** **PREPARATION ONLY.** No evidence item in this
document has been collected. Every item below carries an explicit current
status of `NOT_COLLECTED` or `PREPARATION_ONLY` — never `PASS`, never
`CERTIFIED`, never a fabricated timestamp or artifact. This document
authorizes nothing; it is executed only by a later, separately authorized
external-execution round.

**Governance contract this runbook inherits verbatim from
`DEFERRED_EXTERNAL_GATES.md` §4** — do not re-derive or reinterpret:

| Invariant | Value |
|---|---|
| `PRE_EXECUTION_CERTIFIABLE_WITHOUT_LIVE_CANARY` | `YES` |
| `LIVE_CANARY_ALLOWED_BEFORE_CERTIFICATION` | `NO` |
| `CANARY_CLEAN_IS_POST_ENTRY_EXIT_EVIDENCE` | `YES` |
| `LEGACY_FENCE_PREENTRY_PROOF` | `VALID` (provable via a controlled dry run, §3, EV-H below) |
| `STAGE6_BLOCKING_SEMANTICS` | `UNAMBIGUOUS` (blocks REAL Stage-6 execution / scoped `TARGET_AUTHORITY` / staff-cohort writer transition — not only Stage 7) |
| `KILL_SWITCH_ATOMICITY` | `NEW_ADMISSIONS_ONLY` (flag OFF blocks new admissions; already-admitted atomic transitions may complete; no automatic rollback) |

**Current governance (unchanged by this document):** `targetProvisioned:
false` · `EXTERNAL_CERTIFIED: NO / DEFERRED` · `TARGET_AUTHORITY: NOT
AUTHORIZED` · Account Lifecycle M8: `LEGACY_AUTHORITY` · real Stage-6 staff
canary: `NOT AUTHORIZED`.

---

## How to use this runbook

1. This runbook is executed **only** by an operator holding an explicit,
   separate authorization for a Stage-6 external-certification round — this
   document does not grant that authorization.
2. Work strictly category by category (§3 A–J). Do not skip a category's
   `STOP` conditions.
3. Every collected item is recorded using the traceability template (§6),
   attached here (or wherever this runbook is later updated to point), and
   cross-referenced from `DEFERRED_EXTERNAL_GATES.md`'s `W2-EXT-STAGE6-CANARY`
   entry — the same pattern already used for `W0-EXT-G6-BACKUP` /
   `RESTORE_EXIT_GATE.md`.
4. No item in §3 may be marked collected by the same person who is also the
   sole reviewer (the independent reviewer requirement — defined in §2's
   evidence-package schema, enforced per item in §3, and reinforced by
   §5's never-self-certify rule and §6's `reviewer` field — is mandatory
   per item).
5. §9 (live Stage-6 evidence) and §10 (canary-clean exit) are **out of
   scope** for this runbook's execution — see §9 for the full entry
   sequence: they require Stage-6 to already be entered, which itself
   requires this runbook's §5 checklist to reach `READY_FOR_EXTERNAL_AUDIT`,
   a separate `EXTERNAL_CERTIFIED` act, **and** a further separate
   governance decision (`DEFERRED_EXTERNAL_GATES.md` §4's authorization
   sequence).

---

## 1. Evidence identifier scheme

No existing repository convention defines sub-gate evidence IDs (inspected:
`DEFERRED_EXTERNAL_GATES.md` §2's ledger schema stops at `gateId`;
`RESTORE_EXIT_GATE.md` uses bare subsection numbers, not stable IDs). This
runbook introduces one, scoped to this gate only:

```
W2-EXT-STAGE6-CANARY-EV-<letter>
```

`<letter>` ∈ `{A, B, C, D, E, F, G, H, I, J}`, matching
`DEFERRED_EXTERNAL_GATES.md` §4.1's ten evidence categories exactly (no
renumbering, no new categories). Each is ONE evidence package that may
internally contain a matrix of sub-checks (e.g. `EV-C`'s provider-adapter
matrix, `EV-H`'s fencing-verification checklist) — sub-checks are NOT
separately numbered gate evidence; they are line items within one package's
PASS condition.

---

## 2. Evidence package structure (applies to every item in §3)

Every `EV-<letter>` package below records exactly these fields. This is the
schema; §3 fills it in per category.

| Field | Meaning |
|---|---|
| Evidence ID | `W2-EXT-STAGE6-CANARY-EV-<letter>` |
| Evidence title | Short human name |
| Purpose | The real-world fact this evidence proves |
| Prerequisite | What must already be true / already collected before this item can start |
| Exact environment required | The specific infrastructure state needed — explicitly distinguishing DEPLOYED from AUTHORITATIVE where relevant |
| Exact action to perform later | The operator procedure, at the level of detail `RESTORE_EXIT_GATE.md` §3a's safe-command block uses |
| Expected artifact | The concrete record shape the action produces |
| PASS condition | What must be true in the artifact for this item to pass |
| FAIL condition | What in the artifact means this item failed (not a STOP — investigate and retry the specific check) |
| STOP condition | What means the WHOLE runbook halts, per §8 |
| Security boundary | What this action must never be able to touch/do |
| Human approval required | Whether a human must explicitly approve before this action runs, and for what |
| Evidence retention | Where/how the resulting artifact is kept |
| Independent reviewer requirement | Who re-audits, and the never-self-certify rule |
| **Current status** | `NOT_COLLECTED` for every item in this document |

---

## 3. Evidence packages A–J

### `W2-EXT-STAGE6-CANARY-EV-A` — Target provisioning

| Field | Value |
|---|---|
| Evidence title | Target deployed, Account Lifecycle context available, NON-AUTHORITATIVE |
| Purpose | Prove the Spring modular monolith is actually deployed and running in the intended hosted environment with the Account Lifecycle context enabled — and prove this deployment is NOT authoritative for anyone. |
| Prerequisite | None (first evidence item). |
| Exact environment required | A real hosted target environment (staging or production infrastructure) — NOT local Testcontainers, NOT a laptop. `kpss.platform.account.datasource.jdbc-url` (env `KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL`) points at a real, reachable, provider-hosted PostgreSQL instance (see `EV-E`). |
| Exact action to perform later | (1) Deploy the modular monolith artifact to the target environment. (2) Confirm the Account Lifecycle context bean graph initializes (`AccountLifecycleModule` wires; `AccountLifecycleReadinessCheck` reports healthy). (3) Confirm the deployment carries **no** routing configuration that could make it authoritative — no `STAFF_CANARY` mode exists in the repository to accidentally enable (verified locally by `Stage6NoProductionActivationTest`; this action re-confirms the SAME fact against the deployed artifact, not the source tree). (4) Record the deployment: environment name, artifact version / commit SHA, deployment timestamp. |
| Expected artifact | `{ environment, artifactVersion, deploymentSha, deployedAt, accountLifecycleReadinessStatus: "ok", staffCanaryModeReachable: false }` |
| PASS condition | Deployment healthy, Account Lifecycle context reports ready, AND `staffCanaryModeReachable` is verified `false` on the deployed artifact (not just the source tree). |
| FAIL condition | Context fails to initialize, or readiness reports unhealthy. |
| STOP condition | Any evidence that the deployed artifact CAN route to an authoritative target path for ANY user — this is a `STOP`, not a `FAIL` (§8, "any unexpected target authoritative mutation" class). |
| Security boundary | This step deploys code and reads health/readiness state only. It must never execute `SuspendAccount` / `ReactivateAccount`, never touch a real user's standing, never flip any routing flag to an authoritative mode (none exists to flip). |
| Human approval required | **YES** — deploying to real hosted infrastructure is a cost-bearing / production-adjacent action (`DEFERRED_EXTERNAL_GATES.md` §8's human-approval categories). |
| Evidence retention | Deployment record attached to this runbook's evidence log and cross-referenced from `W2-EXT-STAGE6-CANARY`'s `requiredInfrastructure` item (a). |
| Independent reviewer requirement | **YES** — a reviewer distinct from the deploying operator confirms `staffCanaryModeReachable: false` independently (re-runs the same distinguishing check, does not trust the deployer's report alone). |
| **Current status** | **`NOT_COLLECTED`** |

**DEPLOYED vs AUTHORITATIVE — the distinction this evidence must make
impossible to confuse:**

| | DEPLOYED (this evidence's scope) | AUTHORITATIVE (explicitly OUT of this evidence's scope) |
|---|---|---|
| What it means | The Account Lifecycle context runs, is healthy, and can be queried/tested. | The context is the source of truth for a real user's standing and its writes are the ones that count. |
| Governance state it maps to | `targetProvisioned: true` remains compatible with `TARGET_AUTHORITY: NOT AUTHORIZED`. | `TARGET_AUTHORITY` — requires writer fencing (§M35), independent verification, and is explicitly `NOT AUTHORIZED` by this and every prior Stage-6 round. |
| Evidence that proves it | Health/readiness endpoint, bean-graph initialization, `staffCanaryModeReachable: false`. | A verified writer-fencing record (`EV-H`) PLUS a separate governance authorization event — neither exists yet. |
| What this runbook records | `EV-A` — deployed, non-authoritative. | Nothing — `EV-A` explicitly may NOT be read as evidence of this. |

### `W2-EXT-STAGE6-CANARY-EV-B` — Real staff identity source

| Field | Value |
|---|---|
| Evidence title | Certified staff-cohort membership source, server-side, governed |
| Purpose | Prove a real membership source exists, is server-side bound to the canonical user UUID / JWT `sub`, has explicit add/remove/revoke governance, and fails closed on ambiguity or outage. |
| Prerequisite | `EV-A` PASS (a real target must exist to bind the source to). |
| Exact environment required | The chosen real staff-identity-source mechanism reachable from the deployed target (mechanism itself is a Policy Decision Register item 6 output, §4 below — NOT selected by this runbook). |
| Exact action to perform later | (1) Implement the real `StaffCohortPort` adapter for the DECIDED mechanism. (2) Verify server-side-only resolution — no client-supplied claim is ever trusted (re-verify the `StaffCohortPort` contract test class of proof, `Stage6StaffIdentityAdapterContractTest`, against the REAL adapter). (3) Verify add/remove/revoke produces an audited record. (4) Verify ambiguous/ down/outage resolution returns `INDETERMINATE`, never `STAFF`. |
| Expected artifact | `{ mechanism, adapterContractTestResult: "pass", governanceRecordSample: {addedBy, addedAt, revokedBy?, revokedAt?}, ambiguityBehavior: "INDETERMINATE", outageBehavior: "INDETERMINATE" }` |
| PASS condition | All four sub-checks in "exact action" pass; zero cases where an ambiguous/outage/missing/malformed input resolves to `STAFF`. |
| FAIL condition | Any single ambiguous case resolves to `STAFF`, or governance has no audit trail. |
| STOP condition | Any real staff member is added to the cohort during this evidence-collection step (out of scope until `EV-J` / Policy item 6 are separately satisfied) — **do not select actual staff members in this evidence step**. |
| Security boundary | No client self-enrollment path may exist; no email-domain heuristic; this step never grants membership to anyone — it only proves the MECHANISM behaves correctly using synthetic/test identities. |
| Human approval required | **YES** — selecting/approving the mechanism and connecting any real provider is a provider-authentication-class action (`DEFERRED_EXTERNAL_GATES.md` §8). |
| Evidence retention | Attached to this runbook's evidence log; mechanism choice cross-referenced to Policy Decision item 6 (§4). |
| Independent reviewer requirement | **YES** — reviewer independently attempts at least one ambiguous/ ownership-edge input and confirms `INDETERMINATE`. |
| **Current status** | **`NOT_COLLECTED`** |

### `W2-EXT-STAGE6-CANARY-EV-C` — Provider adapter correctness

| Field | Value |
|---|---|
| Evidence title | Real provider adapter behavior verification matrix |
| Purpose | Prove the real adapter behaves correctly (including fail-closed) across every scenario the local `Stage6StaffIdentityAdapterContractTest`/`Stage6FailClosedIT` classes already proved for the LOCAL test double — re-proven against the REAL provider. |
| Prerequisite | `EV-B` PASS. |
| Exact environment required | The real provider reachable from the deployed target, using READ/QUERY calls only. |
| Exact action to perform later | Run each row of the matrix below against the real provider, using synthetic / already-known-safe test identities only — **no authoritative Account Lifecycle command is issued in this step.** |
| Expected artifact | One result row per matrix scenario: `{ scenario, input, observedOutcome, expectedOutcome, pass }` |
| PASS condition | Every matrix row's `observedOutcome == expectedOutcome`, **and** the same-UUID correctness check confirms the provider resolves membership correctly for a fixed synthetic UUID used across both a "would-be-target" and "would-be-legacy" framing. |
| FAIL condition | Any row mismatches. |
| STOP condition | Any row causes an actual authoritative Account Lifecycle mutation, or the provider call requires/accepts a client-supplied override of the identity being checked. |
| Security boundary | Only read/query behavior is exercised. No `SuspendAccount`/`ReactivateAccount` call. No real staff account is used as the test subject. |
| Human approval required | **YES** — provider authentication (`DEFERRED_EXTERNAL_GATES.md` §8). |
| Evidence retention | Matrix result set attached to this runbook's evidence log. |
| Independent reviewer requirement | **YES** — reviewer independently re-runs at minimum the malformed-response, timeout, and outage rows. |
| **Current status** | **`NOT_COLLECTED`** |

**Verification matrix (every row required):**

| # | Scenario | Expected outcome |
|---|---|---|
| C1 | Normal lookup, confirmed member | `STAFF` |
| C2 | Normal lookup, confirmed non-member | `NON_STAFF` |
| C3 | Missing / unresolvable identity | `INDETERMINATE` |
| C4 | Malformed provider response | `INDETERMINATE` (reject, do not guess) |
| C5 | Provider timeout | `INDETERMINATE`, bounded (no hang) |
| C6 | Provider outage | `INDETERMINATE`, fails closed to legacy (§FTA6) |
| C7 | Provider error response (4xx/5xx-class) | `INDETERMINATE` |
| C8 | Rate-limit response, if the provider imposes one | `INDETERMINATE`, bounded backoff, no retry storm |
| C9 | Revoked membership (was `STAFF`, now revoked) | `NON_STAFF` within the bounded revalidation window |
| C10 | Same UUID, checked twice via independent call paths | Identical result both times (same-UUID correctness) |
| C11 | Wrong / coerced / forged claim presented alongside a valid UUID | The forged claim is ignored; only the server-side-resolved membership counts |

### `W2-EXT-STAGE6-CANARY-EV-D` — Credentials / secrets

| Field | Value |
|---|---|
| Evidence title | Production credential and secret handling evidence |
| Purpose | Prove least privilege, rotation/revocation, no `service_role` leakage, no baked-in/logged secrets, and a defined incident-response path. |
| Prerequisite | `EV-A` PASS. |
| Exact environment required | The real deployment's secret-injection mechanism (whatever the platform's existing per-workload scoped injection is — not invented here). |
| Exact action to perform later | (1) Confirm each Stage-6-related credential is scoped to only the capability it needs. (2) Confirm a rotation procedure exists and has been exercised at least once in a non-destructive way. (3) Confirm a revocation procedure exists. (4) Grep the deployed image / container layers / logs for the secret NAMES below and confirm zero VALUES appear. (5) Confirm `service_role` (if the chosen staff-identity mechanism is Supabase-adjacent) does not appear in any normal runtime path. |
| Expected artifact | `{ credentialName, scope, rotationTested: bool, revocationProcedureDocumented: bool, foundInImage: false, foundInLogs: false }` per credential |
| PASS condition | Every credential scoped least-privilege; zero secret values found in image/logs; `service_role` absent from normal runtime paths. |
| FAIL condition | Any secret value found in image or logs, or any credential scoped broader than necessary. |
| STOP condition | Discovery of a REAL leaked credential during this evidence step — halt immediately per §8's "real credential leakage" stop condition; this is not merely a FAIL. |
| Security boundary | This runbook never records a secret VALUE — only names, scopes, and pass/fail booleans. |
| Human approval required | **YES** — secret entry/rotation is an explicit `DEFERRED_EXTERNAL_GATES.md` §8 human-approval category. |
| Evidence retention | Attached to this runbook's evidence log; secret NAMES only (canonical names where they already exist: `KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL` / `_USERNAME` / `_PASSWORD`; the staff-identity-source credential name is chosen at provisioning time per `EV-B`). |
| Independent reviewer requirement | **YES** — reviewer independently re-runs the image/log grep. |
| **Current status** | **`NOT_COLLECTED`** |

### `W2-EXT-STAGE6-CANARY-EV-E` — Hosted database / privileges

| Field | Value |
|---|---|
| Evidence title | Hosted Account Lifecycle PostgreSQL privilege-matrix re-capture |
| Purpose | Prove the accepted V001-V007 privilege model holds on real hosted infrastructure, not only on local Testcontainers. |
| Prerequisite | `EV-A` PASS. |
| Exact environment required | The real hosted Account Lifecycle PostgreSQL instance, reachable as the migration-owner role for verification purposes. |
| Exact action to perform later | (1) Confirm V001-V007 migration checksums/history on the hosted instance match the committed migration files exactly (Flyway `validate`). (2) Re-run the SAME catalog-based privilege-matrix technique `Stage5PrivilegeMatrixIT` uses locally (`has_schema_privilege` / `has_function_privilege` / `has_table_privilege`) against the hosted instance for: runtime role, backfill role, owner role, `PUBLIC`, a foreign role. (3) Attempt (and confirm rejection of) a denied mutation for the runtime role. (4) Revoke a privilege as owner, confirm the runtime fails closed (same class as `Stage6FailClosedIT`'s `missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary`), then reconcile and confirm recovery. (5) Confirm the runtime role cannot self-grant (`W2_D_RECONCILER_RUNTIME_SELF_REGRANT` fix re-verified on real infrastructure). |
| Expected artifact | The same 40-cell (5 role × 8 capability) matrix result set `Stage5PrivilegeMatrixIT` produces locally, captured against the hosted instance, plus the migration-checksum-validate result and the revoke/reconcile drill result. |
| PASS condition | 40/40 matrix cells match the accepted local matrix exactly; migration checksums validate; revoke → fail-closed → reconcile → recover drill succeeds; no self-grant possible. |
| FAIL condition | Any cell diverges from the accepted matrix, or a checksum mismatch is found. |
| STOP condition | The runtime role is found to hold ANY unexpected owner-level or migration-level capability — this is a `STOP` (privilege escalation, §8), not a `FAIL`. |
| Security boundary | This evidence step performs catalog reads and ONE deliberate, reversible, owner-authorized revoke/reconcile drill — it never performs a real `SuspendAccount`/`ReactivateAccount`, and never touches a real user's standing row. |
| Human approval required | **YES** — hosted DB access with owner-level credentials is a production-credential-class action (`DEFERRED_EXTERNAL_GATES.md` §8). |
| Evidence retention | Matrix + checksum + drill results attached to this runbook's evidence log. |
| Independent reviewer requirement | **YES** — reviewer independently re-checks at least the runtime-role cells and the revoke/reconcile drill. |
| **Current status** | **`NOT_COLLECTED`** |

### `W2-EXT-STAGE6-CANARY-EV-F` — Network / auth configuration

| Field | Value |
|---|---|
| Evidence title | Production network and auth-boundary configuration evidence |
| Purpose | Prove modern authenticated TLS to a trusted endpoint, a correct workload-identity auth boundary, and that no local-test/dev path is reachable in production. |
| Prerequisite | `EV-A` PASS. |
| Exact environment required | The real deployed target's network/TLS configuration. |
| Exact action to perform later | (1) Confirm the deployment presents modern authenticated TLS to a valid, trusted CA — **no certificate pinning is required or implemented** (canonical architecture does not mandate pinning; `PLATFORM_ARCHITECTURE.md` — "Modern authenticated TLS is mandatory for all external client traffic"). (2) Confirm the workload-identity auth boundary is enforced (no plain `x-user-id` path). (3) Confirm no development/test fallback is reachable. (4) Re-run, against the DEPLOYED artifact, the same structural proof `Stage6NoProductionActivationTest` gives locally: `LOCAL_TEST_ONLY` mode and the Stage-6 classes are unreachable from the running composition. |
| Expected artifact | `{ tlsValidated: true, caTrusted: true, pinningUsed: false, workloadIdentityEnforced: true, devFallbackReachable: false, localTestOnlyReachable: false }` |
| PASS condition | All six fields as shown. |
| FAIL condition | Any field diverges. |
| STOP condition | `localTestOnlyReachable: true` or `devFallbackReachable: true` in the real deployment — this is a `STOP` ("production local-test route becomes reachable", §8), not a `FAIL`. |
| Security boundary | This step probes the DEPLOYED artifact's own configuration and reachability only — it never initiates a DNS/TLS probe against a THIRD PARTY's production endpoint; the only network target this evidence step ever contacts is this repository's own deployed artifact. |
| Human approval required | **YES** — network/TLS configuration of a production-adjacent deployment (`DEFERRED_EXTERNAL_GATES.md` §8). |
| Evidence retention | Attached to this runbook's evidence log. |
| Independent reviewer requirement | **YES** — reviewer independently re-checks `localTestOnlyReachable`. |
| **Current status** | **`NOT_COLLECTED`** |

### `W2-EXT-STAGE6-CANARY-EV-G` — Observability readiness

| Field | Value |
|---|---|
| Evidence title | Synthetic pre-entry telemetry-pipeline readiness drill |
| Purpose | Prove the production observability pipeline is deployed and CAN carry the bounded Stage-6 signal set end-to-end — readiness, not observed live data. |
| Prerequisite | `EV-A` PASS. |
| Exact environment required | The real observability backend the deployment is wired to. |
| Exact action to perform later | Using `Stage6CanaryTelemetry`'s real (not noop) `OpenTelemetry` wiring against the real backend, emit ONE synthetic event per signal below (synthetic/non-real-user inputs only) and confirm each is received end-to-end. |
| Expected artifact | `{ signal, syntheticEmissionSent: true, receivedAtBackend: true, labelsBoundedAndNoPii: true }` per signal |
| PASS condition | All six signals below confirmed received, with only the bounded enum-shaped labels present (no `user_id` / event id / raw UUID). |
| FAIL condition | A signal is not received, or a label is found to carry a UUID-shaped or otherwise high-cardinality value. |
| STOP condition | Any real (non-synthetic) user identifier is found in a received signal — halt (§8, "identity mismatch" / label leakage class). |
| Security boundary | Every emission in this step uses synthetic data only; this step never observes real canary traffic (that is §9's / `EV`-out-of-scope territory — see §9 below). |
| Human approval required | **YES** — wiring a real observability export target (`DEFERRED_EXTERNAL_GATES.md` §8, cost/infra-adjacent). |
| Evidence retention | Attached to this runbook's evidence log. |
| Independent reviewer requirement | **YES** — reviewer independently confirms at least one signal's label set in the real backend UI/API. |
| **Current status** | **`NOT_COLLECTED`** |

**Signals to drill (PRE-ENTRY PIPELINE READINESS — distinct from LIVE
STAGE-6 METRICS, §9 below):** route decision (`target_test` / `legacy` /
`deny`) · membership/cohort decision (`staff` / `non_staff` /
`indeterminate`) · command outcome (`suspend`/`reactivate`;
`success`/`rejected`/`failure`) · stop/disable event · status-divergence
event · failure/error-rate indicator.

### `W2-EXT-STAGE6-CANARY-EV-H` — Legacy staff-account writer fencing

**This is the highest-risk evidence package in this runbook.**

| Field | Value |
|---|---|
| Evidence title | Legacy staff-account writer-fencing mechanism — verified pre-entry |
| Purpose | Prove, BEFORE the first real Stage-6 authoritative write, that the SAME fencing mechanism that will govern staff accounts works: exactly one writer per staff-canary account once entered, non-staff always on legacy, no account ever dual-authoritative, and the fence's state is independently observable and auditable. |
| Prerequisite | `EV-A`, `EV-B`, `EV-E` PASS. Policy Decision item 7 (§4) resolved — **the mechanism itself is not chosen by this runbook.** |
| Exact environment required | The real deployed target AND the real legacy authority path (today: the Supabase / dashboard / operator suspension mechanism) reachable for a controlled dry run. |
| Exact action to perform later | Per the §M35 mechanism/verification menus, on a **synthetic, non-real-staff** test account: (1) activate the chosen fencing mechanism scoped to that ONE test account only. (2) Attempt a stale-owner (legacy-path) mutation against the fenced test account — confirm rejection. (3) Confirm an UNFENCED (non-staff-shaped) synthetic account remains mutable via the legacy path throughout. (4) Confirm the fence's activation/deactivation each produce an audit record. (5) Confirm deactivating the fence does not accidentally widen scope (only the intended test account is ever affected — "no whole-context accidental fencing"). |
| Expected artifact | `{ mechanism, testAccountFencedResult: "rejected-as-expected", controlAccountRemainsLegacy: true, auditRecordOnActivation: true, auditRecordOnDeactivation: true, scopeLeakDetected: false }` |
| PASS condition | All five sub-checks pass; `scopeLeakDetected: false`. |
| FAIL condition | The stale-owner mutation is NOT rejected (fence did not hold), or the fence affects an account outside its intended scope. |
| STOP condition | **Any ambiguous result is a STOP, not a FAIL** (per the accepted §M35 discipline: "an ambiguous fencing outcome is NOT treated as success" — a timeout or unclear verification result halts the whole runbook, per §8, rather than being silently recorded as pass or retried). Also STOP on: any REAL staff account being touched by this drill, or dual-writer ambiguity detected on ANY account (test or otherwise). |
| Security boundary | This drill uses ONLY synthetic, non-real-staff test accounts. It never fences (or attempts to fence) a real staff account, and never issues a real authoritative `SuspendAccount`/`ReactivateAccount`. |
| Human approval required | **YES** — this is the highest-risk evidence item; requires explicit human approval before the drill begins, per `DEFERRED_EXTERNAL_GATES.md` §8's destructive/authority-adjacent category, even though the target account is synthetic. |
| Evidence retention | Attached to this runbook's evidence log with the highest retention priority; cross-referenced from `W2-EXT-STAGE6-CANARY`'s `requiredInfrastructure` item (e). |
| Independent reviewer requirement | **YES, mandatory, no exception** — a reviewer distinct from the operator who ran the drill independently re-attempts the stale-owner mutation against the SAME fenced test account before this item may be recorded as collected. |
| **Current status** | **`NOT_COLLECTED`. Mechanism selection: `POLICY_DECISION_REQUIRED` (§4 item 7) — not fixed by canonical docs, not invented here.** |

### `W2-EXT-STAGE6-CANARY-EV-I` — Kill-switch readiness

| Field | Value |
|---|---|
| Evidence title | Kill-switch controlled dry run, synthetic identities only |
| Purpose | Prove, under the accepted `KILL_SWITCH_ATOMICITY: NEW_ADMISSIONS_ONLY` contract, that flag OFF blocks new admissions, an operator can disable on demand, already-committed state stays durable, re-enable is always an explicit operator action, and every disable is retained as audit evidence. |
| Prerequisite | `EV-A`, `EV-G` PASS. |
| Exact environment required | The real deployed target, using synthetic/non-real-staff identities only. |
| Exact action to perform later | (1) With the mechanism ON (synthetic staff identity, dry-run scope), confirm an admission succeeds. (2) Operator triggers OFF. (3) Confirm a NEW request with the same synthetic identity is denied. (4) Confirm the state committed in step (1) remains durable and unchanged by the OFF flip (no automatic rollback — this is the accepted, deliberately-not-changed semantic). (5) Confirm re-enable requires an explicit operator action (no automatic/uncontrolled re-enable). (6) Confirm the disable event is retained as an audit record. |
| Expected artifact | `{ admissionBeforeOff: "success", newAdmissionAfterOff: "denied", priorCommittedStateUnchanged: true, reEnableWasExplicitOperatorAction: true, disableEventRetained: true }` |
| PASS condition | All five fields as shown. |
| FAIL condition | A new admission succeeds after OFF, or prior committed state is altered by the flip, or re-enable happens without an explicit operator action. |
| STOP condition | Any REAL staff identity is used in this drill, or the OFF flip is found to silently roll back already-committed state (a change to the accepted `NEW_ADMISSIONS_ONLY` semantic is itself a `STOP` — it would mean the real implementation drifted from the accepted contract). |
| Security boundary | Synthetic, non-real-staff identities only; no real user's standing is ever touched. |
| Human approval required | **YES** — operating the real deployed target's kill-switch mechanism (`DEFERRED_EXTERNAL_GATES.md` §8). |
| Evidence retention | Attached to this runbook's evidence log. |
| Independent reviewer requirement | **YES** — reviewer independently confirms the disable-event audit record exists and matches the drill's timestamp. |
| **Current status** | **`NOT_COLLECTED`** |

### `W2-EXT-STAGE6-CANARY-EV-J` — Staff cohort governance

| Field | Value |
|---|---|
| Evidence title | Approved staff-cohort package (structure only — no real names in this runbook) |
| Purpose | Prove an explicit, approved, smallest-practical staff cohort exists with a named approval authority, no self-enrollment, and a revocation process — BEFORE it is used. |
| Prerequisite | `EV-B` PASS; Policy Decision item 6 (§4) resolved. |
| Exact environment required | N/A — this is an organizational/governance artifact, not an infrastructure probe. |
| Exact action to perform later | Produce, for each proposed cohort member (in the FUTURE execution round, never in this preparation round): proposed identity reference, reason for inclusion, membership effective time, approval record, revocation procedure reference, emergency-removal procedure reference. |
| Expected artifact | A cohort-approval record set: `{ memberRef, reasonForInclusion, effectiveAt, approvedBy, revocationProcedureRef, emergencyRemovalProcedureRef }[]` — **this runbook contains zero real entries.** |
| PASS condition | Every proposed member has a complete record; cohort size is the smallest practical set for a meaningful canary; `approvedBy` matches the canonical-or-inferred approval role resolved by Policy Decision item 6. |
| FAIL condition | Any member lacks a reason, an approval record, or a revocation path. |
| STOP condition | Evidence of self-enrollment (a member added themselves, or a client-supplied claim was trusted without the server-side governance record) — halt (§8). |
| Security boundary | No client-facing self-enrollment surface may exist; this package never grants membership by itself — it only records that an out-of-band, governed approval occurred. |
| Human approval required | **YES, always** — per Policy Decision item 6's owner resolution (§4); `Canonical Approval Owner: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` unless a future canonical-doc change fixes one. |
| Evidence retention | Attached to this runbook's evidence log; **no real staff names appear in this repository** — the record shape is defined here, populated only in a separately-authorized execution round, and stored in whatever governance/HR system already holds staff records (not invented here). |
| Independent reviewer requirement | **YES** — reviewer independently confirms no self-enrollment path exists and each record has a real (non-self) approver. |
| **Current status** | **`NOT_COLLECTED`. No cohort members are proposed, named, or selected anywhere in this document.** |

---

## 4. Policy decision templates (8 unresolved runbook values)

Mirrors `DEFERRED_EXTERNAL_GATES.md` §5's Policy Decision Register exactly
— this section adds no new decisions and assigns no numeric values. Each
template below is what a FUTURE decision-maker fills in; every field here
is currently empty/unresolved.

**Canonical approval owner for all 8:** `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`
(unchanged from `DEFERRED_EXTERNAL_GATES.md` §5 — neither canonical
document assigns explicit decision-approval authority for migration-runbook
policy values). A non-authoritative suggested coordination role is carried
forward from the SAME `DEFERRED_EXTERNAL_GATES.md` §5 register, labeled
`INFERRED / PROPOSED — NOT CANONICAL AUTHORITY`.

| # | Decision statement | Evidence inputs required | Alternatives | Risks | Rejection conditions | Approval evidence required | When it must be decided | Current status |
|---|---|---|---|---|---|---|---|---|
| 1 | Clean-window **duration** for the `DEFERRED_EXTERNAL_GATES.md` §4.3 exit evaluation | Comparable Wave-0/Wave-1 shadow-comparison windows once they exist; real observed traffic volume at the target environment | A fixed calendar duration; a volume-based duration (ends once item-4's minimum volume is reached); a hybrid (whichever is longer) | Too short → false-clean read; too long → delays every later wave with no added safety | A duration that could plausibly complete with near-zero traffic (must pair with item 4) | A recorded decision record naming the duration and its rationale, reviewed independently | Before any live Stage-6 canary observation window (`DEFERRED_EXTERNAL_GATES.md` §4.2/§4.3) begins | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |
| 2 | Maximum **rejection** threshold | The local `Stage5FailClosedValidationIT` / `Stage6FailClosedIT` rejection-reason taxonomy, re-observed at real volume | A flat rate; a rate scoped per rejection-reason category | Too loose → masks a real defect; too tight → false halts on ordinary noise | A threshold that would never trigger given the approved cohort's expected volume | Recorded decision record + rationale, reviewed independently | Before any live Stage-6 canary observation window begins | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |
| 3 | Maximum **failure** threshold | §O36-style SLO framing scoped to this gate (Account Lifecycle has no existing §O35/§O36 tier row of its own) | A flat rate; a burn-rate-style multi-window approach (§O39 method, not its specific numbers) | Same class of risk as item 2 | Same class as item 2 | Recorded decision record + rationale, reviewed independently | Before any live Stage-6 canary observation window begins | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |
| 4 | Minimum meaningful **command/event volume** | The approved cohort size (item 6) × expected command frequency for that cohort | A fixed minimum command count; a minimum-active-cohort-member-fraction | A window with near-zero traffic being misread as "clean" — the exact `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` gap | A volume floor of zero or near-zero | Recorded decision record + rationale, reviewed independently | Before any live Stage-6 canary observation window begins | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |
| 5 | **Backlog/lag** threshold, if applicable | Whether Stage-6's real design stays synchronous-command-only (current `Stage6AccountCommandService` shape) or gains an async element | N/A unless an async design is adopted | Only relevant if the design changes; premature if decided now | A design change is adopted without ever making this decision | Recorded decision record, only if/when an async design is proposed | Before any asynchronous Stage-6 design requiring a backlog/lag policy is approved — not applicable to the current synchronous design | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` (conditional) |
| 6 | Approved staff cohort **selection / approval authority** | Organizational staff roster; the smallest practical initial set | A single named approver; a two-person rule; a committee | No self-enrollment permitted (`EV-J`); an unclear approver invites disputed membership later | An approver who is also a prospective cohort member approving themselves | The `EV-J` record set, independently reviewed | Before the staff-identity-source mechanism is implemented and before any cohort member is approved (`EV-B`, `EV-J`) | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |
| 7 | Legacy staff-account **fencing mechanism** | The §M35 mechanism/verification menus, evaluated against how the real legacy suspension path is actually operated (Supabase dashboard today) | Routing removal; ownership switch; DB role/privilege revocation; an equivalent independently-verifiable mechanism | Choosing a mechanism that cannot be independently verified — an ambiguous fence is treated as `STOP`, not success | A mechanism with no independent-verification method | The `EV-H` drill result, independently reviewed | Before the legacy staff-account writer-fencing mechanism is implemented and independently dry-run verified (`EV-H`) | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |
| 8 | Rollback decision / observation window | The same evidence that informs item 1, plus how fast a clean flag-off can happen before real divergence accumulates once Stage 6 is live | A fixed window; a window bounded by the first detected divergence | §M36 "rollback is NOT turn the old writer back on immediately" — too long a window risks accumulated divergence that forces forward-fix instead of a clean reverse | A window long enough that forward-fix becomes the only realistic outcome even for a trivial issue | Recorded decision record + rationale, reviewed independently | Before any live Stage-6 canary observation window begins | `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` |

---

## 5. Master external-certification checklist

**This checklist cannot be marked complete unless ALL of the following are
simultaneously true — and even then it produces `READY_FOR_EXTERNAL_AUDIT`,
never `EXTERNAL_CERTIFIED` by itself:**

- [ ] `EV-A` through `EV-J` (§3) each show a PASS artifact, independently
      reviewed, with `Current status` updated from `NOT_COLLECTED` to a
      real collected-and-reviewed state.
- [ ] All 8 Policy Decision items (§4) are resolved — each moved from
      `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY` to a recorded decision
      with rationale and independent review (item 5 exempted if no async
      design is adopted).
- [ ] Independent review has separately signed off on every item above —
      **the evidence collector never self-certifies** (this is the SAME
      hard rule `DEFERRED_EXTERNAL_GATES.md` states at its top: "This
      document NEVER converts local evidence into external certification
      ... only with real external evidence, attached and independently
      re-audited").
- [ ] No STOP condition (§8) was triggered and left unresolved during
      collection.

**Two distinct end states — never conflate them:**

| State | Meaning | Who declares it |
|---|---|---|
| `READY_FOR_EXTERNAL_AUDIT` | Every checkbox above is genuinely checked; the evidence package is complete and internally consistent. | The evidence-collecting operator, after the mandatory independent reviews above. |
| `EXTERNAL_CERTIFIED` | `DEFERRED_EXTERNAL_GATES.md`'s `W2-EXT-STAGE6-CANARY` `externalStatus` is moved to `CLOSED` and `status` to `CERTIFIED`. | A SEPARATE governance/audit act, outside this runbook — never the evidence collector, never automatic upon reaching `READY_FOR_EXTERNAL_AUDIT`. |

This runbook's execution, even when fully complete, produces
`READY_FOR_EXTERNAL_AUDIT` at most. It cannot self-produce
`EXTERNAL_CERTIFIED`.

---

## 6. Evidence traceability record (template)

Every collected item (§3, future execution only) is recorded in exactly
this shape. **No row below is populated with real data in this document.**

| Field | Meaning |
|---|---|
| `gateId` | `W2-EXT-STAGE6-CANARY` |
| `evidenceId` | `W2-EXT-STAGE6-CANARY-EV-<letter>` |
| `collectedAt` | Real date the evidence was actually collected |
| `environment` | The real environment name (staging / production-readonly / etc.) |
| `sourceSystem` | The real system the evidence came from (deployment platform, DB, provider, observability backend) |
| `deploymentSha` | The exact artifact / commit SHA under test |
| `operator` | Who collected the evidence |
| `reviewer` | Who independently re-audited it (never equal to `operator`) |
| `result` | `PASS` / `FAIL` / `STOP` |
| `artifactRef` | Where the raw expected-artifact record (§2/§3) is stored |
| `revalidationTrigger` | Which §7 trigger(s) would invalidate this item |

---

## 7. Evidence expiry / revalidation

An evidence item is **stale** — no longer usable to satisfy §5's checklist
— the moment any of the following occurs after it was collected, until it
is re-collected:

| Change | Invalidates |
|---|---|
| Deployment SHA changes | `EV-A`, `EV-F`, `EV-G`, `EV-I` |
| Database migration changes (a new V-file, or any V001-V007 drift) | `EV-E` |
| Provider configuration changes (endpoint, auth method, plan tier) | `EV-B`, `EV-C` |
| Staff-identity-source mechanism changes | `EV-B`, `EV-C`, Policy item 6 |
| Credential rotation | `EV-D` (must re-verify the NEW credential's scoping, not just that rotation happened) |
| Privilege changes on the hosted DB | `EV-E`, `EV-H` |
| Fencing-mechanism changes | `EV-H`, Policy item 7 |
| Observability configuration changes (exporter, backend, pipeline) | `EV-G` |
| Network / auth configuration changes | `EV-F` |

A stale item reverts to `NOT_COLLECTED` for certification purposes even if
a prior `PASS` record exists — the prior record stays in the evidence log
as history but no longer satisfies §5's checklist.

---

## 8. Stop conditions during future evidence collection

On ANY of the following: **HALT** the entire runbook (not just the current
item) · **PRESERVE** all evidence collected so far, including the
triggering observation · **DO NOT** advance any governance state
(`targetProvisioned`, `EXTERNAL_CERTIFIED`, `TARGET_AUTHORITY`, M8) ·
**DO NOT** auto-retry the step that triggered the stop.

- Any unexpected target-authoritative mutation (a real user's standing
  changed without an explicit, authorized, synthetic-only drill step
  calling for it).
- Any real staff command (`SuspendAccount`/`ReactivateAccount`) executed
  against a real account, accidentally or otherwise.
- Dual-writer ambiguity on any account, synthetic or real.
- Privilege escalation beyond what `EV-E`'s accepted matrix defines.
- An identity mismatch (the UUID checked does not match the UUID acted
  upon).
- Real credential leakage (a secret VALUE found anywhere it should not be).
- `service_role` (or an equivalent universal credential) appearing in a
  normal runtime path.
- An untrusted network endpoint accepted where a trusted one was expected.
- A production local-test / `LOCAL_TEST_ONLY` route found reachable.
- Any evidence item that cannot be independently reproduced by the
  reviewer.
- Any ambiguous fencing (`EV-H`) or kill-switch (`EV-I`) verification
  result — ambiguity itself is a stop condition, never treated as success.

---

## 9. Live Stage-6 evidence — future only (kept OUTSIDE this preparation package)

**Current status: `NOT_AUTHORIZED_TO_COLLECT`** — Stage 6 has not been
entered; entering it requires BOTH this runbook's §5 checklist reaching
`READY_FOR_EXTERNAL_AUDIT`, a separate `EXTERNAL_CERTIFIED` act, AND a
further separate governance decision authorizing real entry
(`DEFERRED_EXTERNAL_GATES.md` §4's authorization sequence, steps 5-6).

When (and only when) that has happened, the future `DEFERRED_EXTERNAL_GATES.md`
§4.2 evidence package will contain: observed routing decisions, observed command outcomes, real
observed rejection/failure rates, observed target/legacy comparisons,
observed command/event volume, and stop/disable events actually triggered
during live operation. **None of that data exists, is estimated, or is
implied anywhere in this document.**

## 10. Canary-clean exit package — future only

**Current status: `NOT_AUTHORIZED_TO_EVALUATE`** — the `DEFERRED_EXTERNAL_GATES.md`
§4.3 exit-gate structure (zero isolation violations, zero non-staff routing, zero illegal
transitions, zero privilege drift, zero unresolved divergence, failure/
rejection/backlog within the §4 policy bounds once decided, sufficient
observed volume) is preserved unchanged in `DEFERRED_EXTERNAL_GATES.md`
§4.3. This runbook does not restate it, does not evaluate it, and does not
invent a clean-window dataset. It will be evaluated only from real
`DEFERRED_EXTERNAL_GATES.md` §4.2 data, once collected.

---

## 11. What this document does not do

- It does not deploy anything, contact any provider, or touch production.
- It does not select real staff accounts or create real cohort membership.
- It does not configure real credentials, flags, or routing.
- It does not change `targetProvisioned`, `EXTERNAL_CERTIFIED`,
  `TARGET_AUTHORITY`, Account Lifecycle M8, or any other governance state.
- It does not mark any evidence item `PASS`, `CERTIFIED`, or collected —
  every item above is `NOT_COLLECTED` / `PREPARATION_ONLY`.
- It does not assign any numeric policy value.
- It does not override `DEFERRED_EXTERNAL_GATES.md`'s governance authority
  — it is the operator execution package FOR that ledger's
  `W2-EXT-STAGE6-CANARY` gate, nothing more.
