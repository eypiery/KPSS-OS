# Wave 2 — Stage 6 Writer-Fencing Mechanism Specification Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL TECHNICAL SPECIFICATION PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICY ITEM** | **7 — LEGACY WRITER-FENCING MECHANISM** |
| **POLICY7_MECHANISM_SELECTION** | **UNRESOLVED** |
| **EV_H_ENVIRONMENT_MODEL** | **DEPENDS_ON_FENCING_MECHANISM** |
| **EV_H_COLLECTION** | **NOT_AUTHORIZED** |
| **WRITER_SWITCH** | **NONE** |
| **TARGET_AUTHORITY** | **NOT_AUTHORIZED** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT_AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT_AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `6bc2fd032707a8accd5ba05e05e2462c3beb2e23` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
or any canonical architecture document. No source code, migration, config,
or test is modified by this document.

---

## 0. Purpose

Answer only: *"What technical properties, controls, verification steps,
failure handling, and evidence requirements would each canonical §M35
writer-fencing mechanism require?"*

This document does **not** answer *"which writer-fencing mechanism is
selected?"* — `POLICY7_MECHANISM_SELECTION` remains `UNRESOLVED` throughout,
exactly as it enters this round.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE, SPECIFY,
DOCUMENT, MODEL, PACKAGE_FOR_REVIEW. **Forbidden verbs, never used to mean an
actual outcome below:** SELECT, DEPLOY, ENABLE, DISABLE, REVOKE REAL
PRIVILEGES, ROTATE REAL CREDENTIALS, SWITCH WRITER, FENCE PRODUCTION,
AUTHORIZE, APPROVE, RESOLVE, CERTIFY, ADVANCE M8.

---

## 1. Current write-path baseline

Reproduced fresh this round from repository source (not restated from memory
of prior documents): `V004__account_lifecycle_mutation_boundary.sql`,
`V003__provision_account_lifecycle.sql`,
`AccountStandingRepository.java` / `PostgresAccountStandingRepository.java`,
`Stage6AccountCommandService.java`, and
`PLATFORM_ARCHITECTURE.md` §SEC64 / §RTM lines describing Account Lifecycle's
current-state gap.

### 1.1 What "legacy writer" means for this specific fencing decision

| Fact | Classification | Evidence |
|---|---|---|
| Account Lifecycle (application-level account standing: `active`/`suspended`/`pending_deletion`/`terminated`) **does not exist as a running legacy application**. `PLATFORM_ARCHITECTURE.md` states plainly: "Account lifecycle — does not exist — no `suspended`/`pending_deletion`/account-standing state; deletion is a manual Supabase-dashboard purge (§SEC64)." | `LOCAL_EXISTING_VERIFIED` (an absence) | `PLATFORM_ARCHITECTURE.md` current-vs-target gap table, read fresh this round |
| The runbook itself names the legacy authority explicitly: "the real legacy authority path (today: the Supabase / dashboard / operator suspension mechanism)" and the Policy Item 7 decision template: "how the real legacy suspension path is actually operated (Supabase dashboard today)." | `LOCAL_EXISTING_VERIFIED` | `STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` §3 `EV-H` row "Exact environment required"; §4 item 7 |
| A repository-wide read of `services/spring-platform` this round found **no code implementing, calling, or configuring** a legacy Supabase-dashboard/operator suspension write path. It is an external, human-operated process this repository does not run, deploy, or observe. | `LOCAL_EXISTING_VERIFIED` (an absence) | Fresh repository read this round |

**Consequence for this document:** every one of the 9 canonical mechanisms
has a **target side** (this repository, fully inspectable) and a **legacy
side** (a third-party dashboard/operator process, not represented in this
repository at all). The two sides are analyzed separately in §4–§12 below.
Any claim about the legacy side's internals is `EXTERNAL_FACT_REQUIRED`
without exception — this is not a gap this repository can close by reading
more of its own source.

### 1.2 Target-side authoritative write entry point

| Fact | Classification | Evidence |
|---|---|---|
| The only application-code write path to `account_lifecycle.account_standing` is `PostgresAccountStandingRepository.bootstrapActive(...)` / `.applyTransition(...)`, which call `account_lifecycle.bootstrap_active_standing(uuid, text)` / `account_lifecycle.apply_standing_transition(uuid, bigint, text, text)` respectively — both are plain `SELECT ... FROM account_lifecycle.<function>(...)` calls inside a `REQUIRES_NEW` / `READ_COMMITTED` transaction. No other class in the repository issues DML against these two tables. | `LOCAL_EXISTING_VERIFIED` | `PostgresAccountStandingRepository.java` lines 63–106, read fresh this round |
| Both functions are `LANGUAGE plpgsql`, `SECURITY DEFINER`, with a fixed, explicitly pinned `SET search_path = account_lifecycle, pg_temp` (no caller-controlled object resolution). `EXECUTE` on both is `REVOKE ALL ... FROM PUBLIC` at creation, then selectively re-granted only to `kpss_account_lifecycle_app` by `reconcile_runtime_privileges()`. | `LOCAL_EXISTING_VERIFIED` | `V004__account_lifecycle_mutation_boundary.sql` lines 101–129, 140–203, read fresh this round |
| `apply_standing_transition` is a single-statement CAS: `SELECT ... FOR UPDATE` the current row, compare `status_version` to the caller-supplied expected version, raise SQLSTATE `AS001` (fail-closed, "stale account standing version") on any mismatch or missing row, otherwise `UPDATE` to `expected+1` and `INSERT` exactly one immutable `account_standing_transition` row — all inside the function's own implicit transaction boundary. The newer standing is never overwritten by a stale caller. | `LOCAL_EXISTING_VERIFIED` | `V004__account_lifecycle_mutation_boundary.sql` lines 140–198, read fresh this round |
| `bootstrap_active_standing` is `INSERT ... ON CONFLICT (user_id) DO NOTHING` — an existing `pending_deletion`/`terminated` row is returned unchanged, never resurrected as `active`; no transition row is written on the no-op path. | `LOCAL_EXISTING_VERIFIED` | Same file, lines 101–129 |

### 1.3 DB role / privilege state (target side)

| Fact | Classification | Evidence |
|---|---|---|
| The runtime role `kpss_account_lifecycle_app` holds **no** `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER` on `account_standing` or `account_standing_transition`. `V004`'s `reconcile_runtime_privileges()` explicitly `REVOKE`s all six on both tables from that role, unconditionally, every time it runs. | `LOCAL_EXISTING_VERIFIED` | `V004__account_lifecycle_mutation_boundary.sql` lines 234–239, read fresh this round |
| The same role holds `SELECT` on both tables and `EXECUTE` on exactly three functions: `bootstrap_active_standing`, `apply_standing_transition`, `reconcile_runtime_privileges` itself. Nothing else. | `LOCAL_EXISTING_VERIFIED` | Same file, lines 241–249 |
| `reconcile_runtime_privileges()` is itself `SECURITY DEFINER`, parameterless, fixed-body, pinned `search_path`; it converges **both** missing and excess privilege on the one fixed role name, cannot widen privilege, cannot reach another schema, and grants its caller nothing. It is a safe-to-repeat idempotent seam, not an ad-hoc DBA script. | `LOCAL_EXISTING_VERIFIED` | Same file, lines 205–253 |
| No `CREATE ROLE` / `CREATE USER` statement for `kpss_account_lifecycle_app` exists anywhere in the migration set. `V003` comments this explicitly: "infra provisions the login role" — i.e. role creation, its login credential, and its connection-string propagation are an out-of-repository (external/infra) concern. | `LOCAL_EXISTING_VERIFIED` (an absence) | `V003__provision_account_lifecycle.sql` lines 96–108, read fresh this round |
| `EXECUTE` on `apply_standing_transition` is a standard PostgreSQL object privilege — `REVOKE`-able in one statement without touching table structure, other functions, or other roles. This is a structural (schema-level) fact about the grant, not a behavioral claim about production. | `LOCAL_EXISTING_VERIFIED` | Same file, lines 201–203 |

### 1.4 Ownership / generation / lease / routing primitives — target side

| Concept | Local status | Evidence |
|---|---|---|
| Writer ownership metadata (an owner id, writer-generation column, or equivalent carried by a standing row or a mutation call) | `LOCAL_ABSENT_VERIFIED` | `apply_standing_transition(p_user_id, p_expected_version, p_new_standing, p_reason)` — signature carries only user id, optimistic version, target state, and a free-text reason; no owner/generation parameter. `account_standing` / `account_standing_transition` columns (read fresh this round) carry no owner/generation column either. |
| Generation/epoch fields on the aggregate | `LOCAL_ABSENT_VERIFIED` | Same source; `status_version` is an optimistic-concurrency counter for the *value*, not a writer-identity/generation token. |
| Lease primitives (a lease token / lease owner / lease expiry) applied to the Account Lifecycle write path specifically | `LOCAL_ABSENT_VERIFIED` for Account Lifecycle | No lease column or lease-acquisition call exists on `account_standing`. |
| An **analogous** lease + generation CAS pattern exists elsewhere in this same repository, applied to a *different* context (the M9.4/M9.6 durable work queue: `lease_token`, `lease_owner`, `lease_expires_at`, and a `completed_by_token`/`completed_by_owner` "completing generation" recorded to defeat a stale worker's false-idempotent ACK). | `LOCAL_EXISTING_VERIFIED` (different context) | `PostgresWorkQueue.java` (`platform-foundation`), read fresh this round. This is cited only to show the repository has working local precedent for a lease/generation *pattern* in general — it is **not** wired to, and does not apply to, the Account Lifecycle writer-fencing decision. |
| Credential-based writer control (an application-level DB credential that could be revoked/rotated independent of the fixed role's privilege grants) | `LOCAL_ABSENT_VERIFIED` as application code; role/credential provisioning itself is `EXTERNAL_FACT_REQUIRED` (§1.3) | No credential-management code exists in `platform-account` or `platform-foundation`; `platform-account/pom.xml` has no HTTP/SDK/secrets-manager client dependency. |
| Routing switches that could remove a client's path to a writer's write endpoint | `LOCAL_ABSENT_VERIFIED` for the legacy Supabase dashboard path (this repository does not front it); `LOCAL_EXISTING_VERIFIED` for a **different**, already-built routing seam — `LocalCanaryRoutingPolicy` (`TARGET_TEST`/`LEGACY`/`DENY`), which governs which synthetic Stage-6 identities are routed to the target write path at all. This is an admission-time routing control, not a fence on the legacy Supabase path itself. | `LOCAL_EXISTING_VERIFIED` (scope: target-side admission routing only) | `LocalCanaryRoutingPolicy.java`, cross-checked against `STAGE6_LOCAL_DECISION_EVIDENCE.md` §9, read fresh this round |

---

## 2. Canonical §M35 menu

Reproduced exactly from `MIGRATION_ROADMAP.md` §M35 ("Acceptable mechanisms
(choose one or more per context — the roadmap does not mandate a fixed
combination)"), read fresh this round:

1. Routing removal
2. Feature / ownership switch
3. DB role / write-privilege revocation
4. Deployment-generation fencing
5. Epoch fencing
6. Command-owner generation
7. Credential revocation
8. Process drain + ownership lease
9. Equivalent independently-verifiable mechanism

```
CANONICAL_M35_MENU_COUNT: 9
MECHANISMS_SELECTED: 0
```

No alias, rename, merge, or tenth mechanism is introduced anywhere in this
document.

---

## 3. Mechanism comparison matrix

**No score, weight, or rank is assigned. Every row: `SELECTED: NO`.**

| # | Mechanism | Control plane | Enforcement point | Legacy-side requirement | Target-side requirement | Local support today | Local missing primitives | External/provider dependency | Fail-closed capable | Race-window consideration | Rollback implication | Observability requirement | Independent verifiability | EV-H evidence shape | Implementation complexity | Production execution risk | Selected |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Routing removal | Edge/BFF or the legacy dashboard's own front door | Admission (before a request reaches a writer) | The legacy Supabase-dashboard path would need a removable route this repository can reach — `EXTERNAL_FACT_REQUIRED` | None beyond the existing `LocalCanaryRoutingPolicy` admission gate (already present, different purpose — §1.4) | `EXTERNAL_FACT_REQUIRED` for the legacy side; `LOCAL_EXISTING_VERIFIED` only for an unrelated target-side admission gate | A legacy-side route inventory and a removal mechanism, neither of which exists in this repository | High — the legacy path is a third-party dashboard product | Depends on whether "no route" fails closed or falls through to another path (unknown externally) | A request already admitted before removal may still complete — admission fence ≠ execution fence (§14) | Reversible if the route can be restored; reversal authorization is out of scope (Item 8) | `routing_state`, `checked_at`, `evidence_reference` | Route/owner-registry assertion + negative mutation test (§M35) | A rejected mutation attempt via the removed route, replayed by an independent reviewer | Unknown until the legacy side's routing is externally documented | High if attempted against a system this repository cannot introspect | NO |
| 2 | Feature / ownership switch | Application-level flag consulted by the writer itself | Admission, at the writer | Legacy dashboard would need to consult a switch this repository controls — `EXTERNAL_FACT_REQUIRED`; no evidence such a switch exists | None — `Stage6AccountCommandService`/`LocalCanaryRoutingPolicy` already model target-side "is this identity routed to the target write path" but do not, and cannot, reach into the Supabase dashboard's own decision logic | `EXTERNAL_FACT_REQUIRED` for the legacy side | A legacy-side switch-consultation point, which cannot be added to a third-party dashboard by this repository | High | A flag flip is not itself proof of enforcement without confirming the writer actually consults it | Same admission-vs-execution distinction as #1 | Reversible if the switch can be flipped back; still just "not authoritative," not proof of a clean state | `routing_state`/feature-flag state, `checked_at` | Route/owner-registry assertion + negative mutation test | A rejected mutation attempt with the switch OFF | Not assessable — depends entirely on whether the legacy dashboard exposes any such switch | Unknown | NO |
| 3 | DB role / write-privilege revocation | PostgreSQL GRANT/REVOKE, enforced by the database itself | Execution (the DB refuses the DML/EXECUTE, not merely the app layer) | Whether the legacy Supabase write path is issued through a revocable DB role reachable by this project is `EXTERNAL_FACT_REQUIRED` | **Already implemented on the target side**: `kpss_account_lifecycle_app` has no direct DML on the two tables; `EXECUTE` on `apply_standing_transition`/`bootstrap_active_standing` is a single, cleanly revocable object privilege (§1.3) | `LOCAL_EXISTING_VERIFIED` (target side) — the strongest local precedent of the nine; `EXTERNAL_FACT_REQUIRED` (legacy side) | None on the target side; a legacy-side role/privilege model, which this repository cannot observe | Low on target side (self-hosted precedent already proven); high on legacy side | **Yes, and this is the target side's only mechanism that is fail-closed by construction today** — no `EXECUTE` grant means every `apply_standing_transition` call raises a permission-denied error, not a silent no-op | An in-flight transaction that started before revocation and has already acquired the `FOR UPDATE` row lock can still complete within its own transaction if revocation lands in the gap between grant-check and commit — see §14; PostgreSQL checks privileges at call time, not per-statement inside a single already-running function invocation | Trivially reversible on the target side (`GRANT EXECUTE ... TO kpss_account_lifecycle_app`, i.e. exactly what `reconcile_runtime_privileges()` already does); legacy-side reversibility unknown | `db_role_state`, `checked_at`, `evidence_reference` | DB-role write test (§M35) — attempt the primitive as the fenced role, confirm `permission denied for function` | An independent reviewer re-runs the same DB-role write test against the same fenced role/connection | Lowest of the nine for the target side (mechanism already exists, is tested structurally, and requires no new code); legacy side unknown | Low on target side if ever exercised as a drill in a non-prod copy; legacy-side risk unknown | NO |
| 4 | Deployment-generation fencing | A deployment/release/instance generation marker consulted by the writer | Admission or execution, depending on design | Legacy dashboard has "its own, separate deployment lifecycle this repository does not observe or control" (verified absence of any hook into it) | `LOCAL_ABSENT_VERIFIED` — no deployment/release/instance-generation concept exists anywhere in this repository's Stage-6 or Account Lifecycle code | `LOCAL_ABSENT_VERIFIED` (target); `EXTERNAL_FACT_REQUIRED` (legacy, and likely `LOCALLY_UNSUPPORTED` in practice since the legacy side is not this repository's deployable) | A generation-marking primitive on both sides, neither of which exists today | High (would require the legacy dashboard vendor's own generation concept, which is not evidenced anywhere) | Would need to be purpose-built; no existing fail-closed default | A stale instance's writes must be rejected, not merely flagged — undesigned today | Reversible only if generation numbers can be un-superseded, which most generation designs deliberately forbid (monotonic) | `deployment_generation`, `checked_at` | Equivalent independent proof, purpose-built | Would require a net-new generation-comparison test harness | High (new primitive, both sides) | Not assessable without a concrete design | NO |
| 5 | Epoch fencing | An epoch/version token carried by write requests, validated by the DB or writer | Execution, at validation time | Unknown whether the legacy path carries or checks any epoch concept | `LOCAL_ABSENT_VERIFIED` — no epoch/version token exists in the Account Lifecycle schema or code; this repository's only other use of "epoch" (`§S9` placement-resolver epochs) is for an unrelated sharded context | `LOCAL_ABSENT_VERIFIED` (target); `EXTERNAL_FACT_REQUIRED` (legacy) | An epoch column + epoch-carrying call signature on the target side; an equivalent on the legacy side (unknown if even meaningful there) | Depends on whether a bump-and-compare epoch design is even applicable to a dashboard-driven legacy path | Not evaluated — no design exists to assess | Reversible in the sense that another epoch bump can restore authority, but each bump is itself a new fence event needing its own verification | `epoch`, `checked_at` | Ownership-epoch mismatch (§M35) | An independent reviewer confirms the old epoch is rejected | New schema + new call-signature work required | Not assessable without a concrete design | NO |
| 6 | Command-owner generation | A command-router / aggregate-owner generation recognized by exactly one owner at a time | Admission, at the command router | `Stage6AccountCommandService` has no command-router/generation concept — it is a plain synchronous service; the legacy dashboard "is not a command router this repository owns" | `LOCAL_ABSENT_VERIFIED` — confirmed by reading `Stage6AccountCommandService.java` and `PostgresAccountStandingRepository.java` fresh this round: no owner-generation field anywhere in the call chain (§1.4) | `LOCAL_ABSENT_VERIFIED` (target); `LOCALLY_UNSUPPORTED` (legacy, since it is not a command router this repository owns at all) | A command-router abstraction with generation tracking, which does not exist for this context | Low technical dependency on an external provider, but requires a repository-owned command router that also does not exist today | Would need to be purpose-built with an explicit fail-closed default | Two generations racing to register as "current" at once is the classic split-brain risk this mechanism exists to prevent — undesigned today | Reversible if generation assignment is itself reversible by design | `writer_generation`, `checked_at` | Route/owner-registry assertion + negative mutation test | An independent reviewer confirms the router recognizes exactly one generation | Highest local-build cost of the nine (a router does not exist; the legacy side cannot participate in one this repository owns) | Not assessable without a concrete design | NO |
| 7 | Credential revocation | Identity/secret management (application auth credential, DB writer credential, or provider credential) | Execution, at connection/authentication time | Whether Supabase operator access can be scoped/revoked per account or per path is unknown — this repository has no code touching Supabase operator credentials at all | This repository has no credential-management code for the Account Lifecycle write path; the runtime DB role's login credential is provisioned by infra, outside this repository (§1.3) | `INCONCLUSIVE` — not "absent," because a fixed DB role's password *could* in principle be rotated by whoever provisions it, but this repository cannot observe or perform that rotation, and does not know if it is scoped narrowly enough to fence only this write path without collateral effect | A documented external process for rotating exactly the account-lifecycle runtime credential without wider blast radius | High — this is inherently an infra/provider action | Depends entirely on the external rotation mechanism's own atomicity, which is unobservable from here | An already-open connection using the old credential may remain valid until the pool cycles it — a race this repository cannot bound without external facts | Reversible if a new credential can be issued; the old one's blast radius during transition is unknown | `credential_state` (rotated/valid/revoked), `checked_at` — **never** the credential value itself | Equivalent independent proof (e.g. a login attempt with the old credential is rejected) | An independent reviewer attempts a connection with the revoked credential | Cannot be assessed for build complexity — the mechanism does not live in this repository | Not assessable; likely nonzero collateral risk to a shared connection pool if scoped incorrectly | NO |
| 8 | Process drain + ownership lease | A running writer process draining in-flight work and releasing a lease the new owner acquires | Execution, at the process/lease level | "A human operator using a dashboard has no 'process' in this repository's sense" — the drain half of this mechanism presumes a running writer process, which the legacy side is not | `LOCAL_ABSENT_VERIFIED` for Account Lifecycle specifically; a **structurally analogous** lease+generation CAS pattern exists in a different context (`PostgresWorkQueue`, §1.4) demonstrating local familiarity but not applicability here | `LOCAL_ABSENT_VERIFIED` (Account Lifecycle); `LOCALLY_UNSUPPORTED` (legacy, no process to drain) | An ownership-lease table/column scoped to Account Lifecycle standing, and a drain protocol — neither exists | Drain is meaningless without a running legacy process to drain; this repository does not run one | A drain without a lease is not a complete fence per the task's own explicit instruction (§11) — undesigned here in either half | In-flight work at drain time must be enumerable and boundable — undesigned for this context | Reversible if the lease can be released back, which most lease designs support | `ownership_lease_state`, `checked_at` | Equivalent independent proof | An independent reviewer confirms the lease is held by exactly one owner | Low to adapt the *existing* work-queue lease pattern technically, but the legacy side has nothing to drain, making the mechanism a poor conceptual fit here | Not assessable; conceptually mismatched to a manual-dashboard legacy side | NO |
| 9 | Equivalent independently-verifiable mechanism | Open by definition (§M35: "any mechanism whose effect can be independently proven") | Depends entirely on the specific proposal | Depends entirely on the specific proposal | Depends entirely on the specific proposal | `INCONCLUSIVE` — no specific proposal exists to classify | Depends on the specific proposal | Depends on the specific proposal | Must be, by definition, or it does not qualify under this menu item | Depends on the specific proposal | Depends on the specific proposal | Depends on the specific proposal | Must be independently verifiable, by definition | Would need its own dry-run design before `EV-H` could exercise it | Depends on the specific proposal | Depends on the specific proposal | NO |

```
M35_MECHANISM_ROW_COUNT: 9
```

---

## 4. Routing removal (mechanism 1 only)

- **Admission vs. in-flight distinction:** routing removal is, by construction, an *admission* fence — it stops a *new* request from reaching the old writer's write endpoint. It says nothing about a request that was admitted a moment before removal and is already executing inside the old writer. That request's outcome depends on the old writer's own transaction semantics, which this repository does not observe for the legacy Supabase-dashboard path.
- **What would have to be true locally:** a BFF/edge layer this repository controls, with a route table naming the legacy write endpoint, and a mechanism to remove that route atomically. No such route table for the legacy dashboard exists in this repository today (§1.1) — the dashboard is not fronted by anything this repository deploys.
- **Verification required:** per §M35, "route/owner-registry assertion + negative mutation test" — confirm the registry names only the new owner **and** a mutation attempt through the old path fails. An ambiguous result (e.g. the route returns a timeout rather than a clean rejection) is not evidence of success (§DP17, reproduced at §M35 line 5: "an ambiguous fencing outcome is NOT treated as success").
- **Rollback model:** restoring the route is technically simple if the route definition was preserved, but restoring a route does not undo any writes that occurred through some *other* still-open path during the fence — reversibility of the fence action is not the same claim as reversibility of its effects (§16, §M36).
- **Race conditions:** a request in flight at removal time; a client-side retry using a cached route; a CDN/DNS layer caching the old route past the removal instant. None of these are locally assessable for a legacy dashboard this repository does not front.
- **External facts required:** whether the legacy Supabase dashboard's write surface is reachable only through a route this repository (or an infra/network layer under this repository's control) could remove — `EXTERNAL_FACT_REQUIRED`, unconditionally.

---

## 5. Feature / ownership switch (mechanism 2 only)

**Explicit distinction required by the task:** a *feature flag* (a boolean
read by *this repository's own* target-side code, e.g. `LocalCanaryRoutingPolicy`'s
`TARGET_TEST`/`LEGACY`/`DENY` states) is **not** the same claim as *actual
authoritative-writer ownership semantics enforced at the legacy writer
itself*.

- `LocalCanaryRoutingPolicy` is `LOCAL_EXISTING_VERIFIED` and does control
  which synthetic Stage-6 identities the **target** write path admits — but
  it has no reach into, and cannot flip, any switch the legacy Supabase
  dashboard might or might not consult. Treating this local routing policy
  as if it were legacy-side fencing would be exactly the "UI flag treated as
  sufficient" error the task instructs against.
- **What would make this mechanism real for the legacy side:** the legacy
  dashboard's own write path would need to consult a switch this repository
  (or an authorized operator) can set, and returning "not authoritative"
  when the switch names the new owner. No evidence exists that such a switch
  is exposed by the legacy dashboard — `EXTERNAL_FACT_REQUIRED`.
- **Verification required:** the same "route/owner-registry assertion +
  negative mutation test" as mechanism 1 — the switch's mere existence is
  not evidence; a rejected mutation attempt against the old owner while the
  switch names the new owner is the actual proof.
- **Rollback model:** if the switch is a pure read-time check with no side
  effects, flipping it back is trivially reversible on the mechanism side;
  whether the legacy dashboard's own state was left consistent during the
  window it thought itself authoritative is a separate, external question.

---

## 6. DB role / write-privilege revocation (mechanism 3 only)

Fresh inspection this round confirms and extends the prior accepted local
evidence exactly (§1.2–§1.3); no drift found.

- **Enforcement point:** PostgreSQL's own privilege system, checked at
  `EXECUTE`/DML time by the database engine — not an application-layer
  check that could be bypassed by a direct connection using the same
  credential.
- **Transaction behavior:** a `REVOKE` takes effect for **new** statements
  immediately, but a transaction that already acquired its `FOR UPDATE` row
  lock and is mid-execution inside `apply_standing_transition` when the
  `REVOKE` commits is not retroactively aborted by the revoke itself — it
  completes or fails on its own terms. This is a general PostgreSQL
  privilege-checking behavior (checked at object access / call time, not
  continuously enforced mid-statement), not a defect of this migration.
- **Connection pooling implications:** a connection pool that already
  authenticated as `kpss_account_lifecycle_app` retains its session
  privileges as they stood at each statement's check, not at connection
  time — so the practical fencing latency is bounded by in-flight statement
  completion, not by how long a pooled connection has been open. A pooled
  connection does not need to be re-authenticated for a `REVOKE` to apply to
  its *next* privileged call.
- **Rollback / re-grant:** trivially reversible — `reconcile_runtime_privileges()`
  already implements exactly this re-grant, idempotently, and is itself a
  tested local primitive (not proposed net-new).
- **Auditability:** PostgreSQL's own catalog (`information_schema.role_routine_grants`,
  `pg_proc.proacl`) is independently queryable to confirm current grant
  state; this is a structural fact about Postgres, not a claim this
  repository invents.
- **Race windows:** the same "in-flight statement completes" window
  described above; no other race is introduced by this mechanism beyond
  ordinary transaction semantics.
- **Local synthetic verification possibilities (not executed this round):**
  connect as the runtime role, call `apply_standing_transition`, confirm
  success; revoke `EXECUTE`; call again, confirm `permission denied for
  function account_lifecycle.apply_standing_transition`; re-grant via
  `reconcile_runtime_privileges()`; call again, confirm success restored.
  This is exactly the shape of `EV-H` sub-checks (1)–(2) scaled down to the
  target side alone, with no legacy-side component.
- **What remains unresolved even with this mechanism fully proven on the
  target side:** the legacy Supabase-dashboard path's own privilege model is
  `EXTERNAL_FACT_REQUIRED` — proving the target side is fenceable this way
  says nothing about whether the *legacy* side can be fenced the same way,
  and §M35's requirement is that the **old** (legacy) writer be fenced, not
  the new one.
- **No real privilege was revoked in the preparation of this document.**

---

## 7. Deployment-generation fencing (mechanism 4 only)

A repository-wide read this round (`services/spring-platform`, all modules)
found no deployment-generation, release-generation, or instance-generation
primitive anywhere in the Account Lifecycle or Stage-6 code paths.

```
LOCAL_ABSENT_VERIFIED
```

**Conceptually, what would be needed** (no implementation implied): a
monotonically increasing generation number assigned at each deployment of
the writer, persisted somewhere both the writer and an external verifier can
read, with the writer's own write path checking "is my generation still
current?" before committing, and treating a stale-generation instance's
write as rejected. This is a purely descriptive sketch, not a design
proposal to build.

The legacy side is a third-party dashboard product with its own, separate
deployment lifecycle this repository does not observe or control — even if
this mechanism were built for the target side, it could not reach the
legacy side without a fact this repository cannot supply (`EXTERNAL_FACT_REQUIRED`).

---

## 8. Epoch fencing (mechanism 5 only)

- **Does an epoch token/version exist?** No. `LOCAL_ABSENT_VERIFIED` in the
  Account Lifecycle schema and code, confirmed by a fresh read of
  `V001`–`V007` this round.
- **Do write requests carry an epoch?** No — `apply_standing_transition`'s
  signature carries `p_expected_version` (an optimistic-concurrency counter
  on the *value*, i.e. `status_version`), not a writer-identity epoch. These
  are different concepts even though both are integers: `status_version`
  answers "is this the standing I last read?", not "am I the current
  authoritative writer generation?"
- **Does the DB validate an epoch?** No epoch column exists to validate.
- **The repository's only other use of "epoch"** is the `§S9`
  placement-resolver epoch for a sharded, unrelated context — not reusable
  here without independent design work.
- **Conceptually, what would be needed:** an epoch value bumped at each
  authority transition, carried by every write request (or looked up
  server-side per request), and checked against a durable "current epoch"
  value before any mutation commits — a mismatch is rejected as
  `ownership-epoch mismatch` (the §M35 verification method of the same
  name). No implementation is proposed here.

---

## 9. Command-owner generation (mechanism 6 only)

- **Does the current command path carry an owner id / generation / writer
  generation?** No. `Stage6AccountCommandService`'s only entry points
  operate on `(userId, expectedVersion, newStanding, reason)` — no
  owner-generation field anywhere in the call chain, confirmed by reading
  `Stage6AccountCommandService.java` and `PostgresAccountStandingRepository.java`
  fresh this round.
- **Is there a command router at all?** No — `Stage6AccountCommandService`
  is "a plain synchronous service" (its own prior-round characterization,
  re-confirmed by this round's read): it invokes the repository directly, it
  does not route commands to a resolved "current owner" among candidates.
- **Explicit non-conflation required by the task:** this is a **different**
  concept from deployment-generation fencing (§7, which fences a *deployable
  instance*) and from epoch fencing (§8, which fences a *value version*).
  Command-owner generation would fence *which logical owner* the command
  router currently recognizes, independent of both deployment identity and
  data version. None of the three exists locally today.
- **Legacy-side applicability:** the legacy dashboard "is not a command
  router this repository owns" — this mechanism presupposes a command-router
  abstraction under this repository's control, which does not exist for the
  legacy side by definition (`LOCALLY_UNSUPPORTED` for that side, not merely
  unverified).

---

## 10. Credential revocation (mechanism 7 only)

Three separate credential classes, kept explicitly distinct per the task's
instruction:

| Credential class | Local status |
|---|---|
| Application authentication credentials (end-user JWT / session) | Out of scope for *writer* fencing — these authenticate end users to the application, not the Account Lifecycle DB writer itself; `JwksUserVerifier` handles this and is unrelated to writer fencing. |
| Database writer credentials (`kpss_account_lifecycle_app`'s login credential) | The role's existence is provisioned externally ("infra provisions the login role" — `V003` comment, §1.3); this repository has no code that creates, stores, or rotates that role's password. `INCONCLUSIVE` whether rotating it would cleanly fence only this write path (a shared pool or shared secret store could create wider blast radius) — this is `EXTERNAL_FACT_REQUIRED`, not derivable from this repository. |
| Provider credentials (a Supabase project/service-role/dashboard operator credential relevant to the legacy suspension path) | This repository has **no code touching Supabase operator credentials at all** — confirmed by a repository-wide search this round, which found only JWT/JWKS verification and documentation/configuration references, never an operator-credential management path. Whether Supabase operator access can be scoped or revoked per account/path is unknown from here — `EXTERNAL_FACT_REQUIRED`. |

No real credential lookup, rotation, or value was performed or printed in
the preparation of this document, per the task's explicit prohibition.

---

## 11. Process drain + ownership lease (mechanism 8 only)

**Explicit separation required by the task:** *drain* (letting in-flight
work finish) and *lease* (an ownership token the new owner acquires) are two
different guarantees. A drain alone does not prevent a stale writer from
starting *new* work after the drain completes — only the lease half
prevents that. A drain without a lease must not be treated as a complete
fence.

- **Does a lease primitive exist for Account Lifecycle?** No —
  `LOCAL_ABSENT_VERIFIED`. No lease column, lease-acquisition call, or
  lease-expiry check exists on `account_standing` or in
  `Stage6AccountCommandService`.
- **Does an analogous lease pattern exist anywhere in this repository?**
  Yes — `PostgresWorkQueue` (`platform-foundation`, M9.4/M9.6) implements
  `lease_token`/`lease_owner`/`lease_expires_at` with a CAS fence against a
  stale worker's renew/complete/fail, and even records a "completing
  generation" to defeat a stale worker's false-idempotent ACK after the
  current holder completes. This demonstrates the repository has *working,
  tested* local familiarity with the lease+generation pattern in general.
  It is cited here strictly as evidence of local pattern-familiarity — it is
  **not** wired to Account Lifecycle and does not, by its mere existence in
  a different context, constitute local support for this mechanism applied
  to writer fencing.
- **Is there a "process" to drain on the legacy side?** The legacy
  authoritative path is "a human operator using a dashboard," which "has no
  'process' in this repository's sense" — the drain half of this mechanism
  presupposes a running writer process, which does not describe the legacy
  side as currently operated. This makes the mechanism a conceptual
  mismatch for this specific context, independent of whether it could be
  built — a fact worth recording distinctly from "not yet built."
- **No deployment, process control, or lease acquisition was performed in
  the preparation of this document.**

---

## 12. Equivalent independently-verifiable mechanism (mechanism 9 only)

This is an **extension slot**, not a mechanism to invent or select. Per
§M35, an entry under this item must satisfy at least:

- blocks legacy authoritative writes;
- independently verifiable;
- reversible under controlled rollback;
- auditable;
- deterministic;
- race behavior understood.

**HYPOTHETICAL EXAMPLE ONLY** (illustrating the *shape* such a mechanism
would need to take, not a proposal, and not evaluated against real legacy
facts): a signed, time-bounded "authoritative writer attestation" token that
the target side presents on every mutation and that an independent verifier
can check against a single source of truth for "who currently holds
authority" — conceptually a hybrid of mechanisms 5–7. This example is
recorded only to demonstrate the extension slot's shape; it is not compared
in §3's matrix as a distinct row, is not scored, and is not selected. No
tenth canonical mechanism is created by naming this example.

---

## 13. Safety invariants

Prepared as invariants a future selected mechanism must satisfy — **not**
claimed as implemented today unless explicitly marked `LOCAL_EXISTING_VERIFIED`:

| Invariant | Status today |
|---|---|
| One authoritative writer at a time | `PROPOSED_SPECIFICATION` for the legacy↔target transition (M8 is `LEGACY_AUTHORITY`; no cutover has occurred); the target side's own CAS (`apply_standing_transition`'s `status_version` check) already prevents *concurrent target-side writers* from both winning — `LOCAL_EXISTING_VERIFIED` for that narrower claim only. |
| No dual-authority window | `PROPOSED_SPECIFICATION` — depends entirely on which mechanism is eventually selected and how its activation is sequenced; §M35 itself requires this but leaves the "how" open. |
| No hidden legacy bypass | `EXTERNAL_FACT_REQUIRED` — this repository cannot enumerate every path into the legacy Supabase dashboard (e.g. direct SQL access outside the dashboard UI, if any exists) without external facts. |
| Direct DB mutation path accounted for | `LOCAL_EXISTING_VERIFIED` for the **target** side only: direct DML on `account_standing`/`account_standing_transition` is already revoked from the runtime role (§1.3) — the only door is the two `SECURITY DEFINER` primitives. The legacy side's direct-mutation surface is `EXTERNAL_FACT_REQUIRED`. |
| Queued/in-flight work accounted for | `PROPOSED_SPECIFICATION` — see §14. |
| Retry behavior accounted for | `PROPOSED_SPECIFICATION` — see §14. |
| Rollback does not create dual writers | `PROPOSED_SPECIFICATION`, and explicitly constrained by §M36 (rollback = traffic fallback only, never "turn the old writer back on immediately" without a designed reverse-sync) — reproduced, not re-litigated, here. |
| Fence state independently observable | `PROPOSED_SPECIFICATION` — an observability schema is drafted in §17; nothing in that schema is wired to a real signal today. |
| Stale process cannot regain authority silently | `PROPOSED_SPECIFICATION` for the legacy side; `LOCAL_EXISTING_VERIFIED` for the analogous-but-unrelated work-queue lease pattern's own stale-worker defense (§11), which does not, by itself, extend to Account Lifecycle. |

---

## 14. In-flight / retry model

Three fence *timings* are distinguished explicitly, as instructed:

- **Admission fence** — prevents a *new* request from reaching the writer
  at all (mechanisms 1, 2, and the routing-admission half of 6). Does
  nothing for a request already admitted.
- **Execution fence** — prevents an admitted request from completing its
  mutation (mechanism 3's `EXECUTE` revocation is the clearest local
  example: a call that has not yet reached the privilege check is
  rejected; one that already passed the check and is mid-statement is not
  retroactively unwound).
- **Commit fence** — would need to guarantee that even a fully-executed,
  about-to-commit transaction cannot land its effect (none of the nine
  mechanisms, as canonically described, operate at this granularity by
  themselves — this would require pairing a mechanism with a
  commit-time check, which is a design detail left to whichever mechanism
  is eventually selected).

Analyzed without inventing timing thresholds:

- **Writes admitted before the fence:** may complete on their own terms
  unless the fence operates at the commit level (uncommon among the nine).
- **Transactions active during the fence:** governed by ordinary database
  transaction semantics for mechanism 3 (§6); unknown for the legacy side
  (`EXTERNAL_FACT_REQUIRED`).
- **Retries after the fence:** a retried call that re-checks privilege (or
  re-consults a switch/epoch/generation) will observe the fenced state and
  fail — this is a property of *where* the check happens, not a guarantee
  this document can make in the abstract.
- **Delayed jobs / stale processes / duplicate delivery:** Account Lifecycle
  has no async/queue component today (`Stage6AccountCommandService` is
  synchronous, per §9 and per the already-accepted `SYNCHRONOUS_ONLY`
  characterization in `STAGE6_LOCAL_DECISION_EVIDENCE.md` §8) — so this
  category of race is `NOT_APPLICABLE` to the current design, not
  "solved."
- **Connection pools:** addressed for mechanism 3 specifically in §6; not
  assessable for the legacy side.

---

## 15. Fail-closed model

**Proposed conservative posture** for any future writer-fencing state that
is:

| Fence state | Proposed posture |
|---|---|
| `UNKNOWN` | Do not grant a new target-authority transition; do not treat as fenced. |
| `STALE` | Treat as `UNKNOWN` — a fence check result that is too old to trust is not evidence of a current fence. |
| `UNAVAILABLE` | Do not proceed; unavailability of the check is not evidence of either state. |
| `CONFLICTING` | Do not proceed; a conflicting result is the clearest case where "ambiguous ≠ success" (§M35) applies. |
| `PARTIALLY_APPLIED` | Do not proceed; a partial fence (e.g. one of several intended scopes fenced) is not a complete fence. |

This mirrors the already-canonical §M35/§DP17 discipline ("an ambiguous
fencing outcome is NOT treated as success") and the already-accepted `EV-H`
STOP condition ("Any ambiguous result is a STOP, not a FAIL"). **This
document does not claim any of the above five states are currently detected,
computed, or wired anywhere in this repository** — this is a proposed
posture for a future mechanism's design, not a description of existing
code.

---

## 16. Rollback model

Conceptual only, per mechanism — **no rollback authorization is granted by
this document**, and no numeric rollback window is proposed (Policy Item 8
remains separate, §25).

| Mechanism | Rollback capability (conceptual) |
|---|---|
| 1. Routing removal | Restoring the removed route, if its definition was preserved. |
| 2. Feature / ownership switch | Flipping the switch back, if the legacy side actually consults one (unknown). |
| 3. DB role / write-privilege revocation | Re-`GRANT`, already implemented idempotently by `reconcile_runtime_privileges()` on the target side; legacy-side reversibility unknown. |
| 4. Deployment-generation fencing | Typically not reversible by design (generations are usually monotonic) — a rollback would mean *advancing* to a new generation that re-recognizes the old deployable, not un-superseding it. |
| 5. Epoch fencing | A new epoch bump can restore recognized authority, but each bump is itself a new fence event needing its own verification, not a true "undo." |
| 6. Command-owner generation | Reassigning current-owner status back, if the router design supports it (undesigned here). |
| 7. Credential revocation | Issuing a new credential, if the issuance path is known (external, not derivable here). |
| 8. Process drain + ownership lease | Releasing the lease back to the prior owner, if the lease design supports voluntary release (undesigned here). |
| 9. Equivalent mechanism | Depends entirely on the specific proposal. |

**Rollback capability is distinct from rollback authorization.** This round
grants neither an authorization to roll back nor a decision on how long any
rollback window would be — that is Policy Item 8's separate scope (§25).

---

## 17. Observability

Proposed future evidence/event schema — **no real production evidence is
populated here**; only fields relevant to the mechanism in question would be
populated by a future, separately-authorized implementation:

```
{
  mechanism: <one of the 9 canonical M35 names>,
  fence_state: "UNKNOWN" | "APPLIED" | "STALE" | "UNAVAILABLE" | "CONFLICTING" | "PARTIALLY_APPLIED",
  writer_identity: <opaque reference, never a raw credential>,
  writer_generation: <integer, only if mechanism 6>,
  epoch: <integer, only if mechanism 5>,
  deployment_generation: <integer, only if mechanism 4>,
  db_role_state: <role name + privilege summary, only if mechanism 3>,
  ownership_lease_state: <held | released | expired, only if mechanism 8>,
  routing_state: <route/registry snapshot, only if mechanism 1 or 2>,
  credential_state: <rotated | valid | revoked — never the credential value, only if mechanism 7>,
  checked_at: <timestamp>,
  trace_id: <existing EventEnvelope traceId convention, per PLATFORM_ARCHITECTURE.md>,
  evidence_reference: <pointer to the EV-H artifact or drill record>,
  verification_result: "PASS" | "FAIL" | "STOP"
}
```

This schema is `PROPOSED_SPECIFICATION` in full; no field above is emitted
by any code in this repository today.

---

## 18. EV-H evidence model

Reproduced from, and consistent with, the already-canonical `EV-H`
definition (`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` §3,
`W2-EXT-STAGE6-CANARY-EV-H`) — **not re-executed, not simulated, not
approximated by this document.**

For each mechanism, what a **future**, separately-authorized `EV-H` drill
would need to demonstrate:

| Mechanism | What EV-H would need to show |
|---|---|
| 1. Routing removal | A stale-owner mutation attempt via the removed route is rejected; an unfenced control account remains reachable via the legacy path throughout. |
| 2. Feature / ownership switch | Same shape as #1, with the switch OFF/ON as the activation signal. |
| 3. DB role / write-privilege revocation | A DB-role write test: the fenced role's mutation attempt raises a permission-denied error; the same test against an unfenced control role succeeds. |
| 4. Deployment-generation fencing | A stale-generation instance's write attempt is rejected; a current-generation instance's write succeeds. |
| 5. Epoch fencing | A stale-epoch write attempt is rejected (`ownership-epoch mismatch`); a current-epoch write succeeds. |
| 6. Command-owner generation | The command router recognizes exactly one owner generation; a request naming a superseded generation is rejected. |
| 7. Credential revocation | A connection/authentication attempt using the revoked credential is rejected; the new credential succeeds. |
| 8. Process drain + ownership lease | The drain completes with all in-flight work accounted for; the lease is held by exactly the new owner; a stale holder's renew/complete attempt is rejected. |
| 9. Equivalent mechanism | Whatever independent proof the specific proposal defines — no shape can be specified generically. |

Every row above ends in the same already-canonical EV-H closing conditions,
reproduced without modification: **an independent reviewer, distinct from
the drill operator, must reproduce the rejection independently; any
ambiguous result is a STOP, not a FAIL; only synthetic, non-real-staff test
accounts are ever used.**

```
EV_H_COLLECTION: NOT_AUTHORIZED
```

---

## 19. Local synthetic test specification

**Specification only — no test listed here is implemented, added, or run in
this docs-only round.**

- Simulated legacy writer before fence: a test double standing in for the
  legacy dashboard's write behavior, used only to validate the *shape* of a
  future adapter contract — never a claim about the real dashboard's
  behavior.
- Simulated fence application: apply the chosen mechanism's activation step
  against a synthetic/test-only account.
- Legacy write after fence denied: attempt a mutation via the simulated
  legacy path post-fence; expect rejection.
- Target allowed-path behavior: confirm the target write path (already
  `LOCAL_EXISTING_VERIFIED`, §1.2) continues to succeed for the same
  account once fenced away from the legacy side.
- Stale writer attempt: a writer identity that held authority before the
  fence attempts a write after — expect rejection.
- Retry after fence: a retried call using pre-fence state (e.g. a
  cached route, an old switch reading, a stale generation) — expect
  rejection, not a stale success.
- Conflicting generation: two generations/epochs both claiming current
  status — expect a deterministic, single winner or an explicit conflict
  rejection, never a silent dual-write.
- Expired lease: a lease-holder whose lease has expired attempts to
  act — expect rejection (this repository already has a **structurally
  analogous**, tested example in `PostgresWorkQueue`'s `renewLease`/`complete`/`fail`
  expiry checks, §11 — cited as a pattern reference only, not as coverage
  for Account Lifecycle).
- Revoked privilege simulation: for mechanism 3 specifically, this
  repository already has the exact underlying primitive
  (`reconcile_runtime_privileges()` / `V004`'s `REVOKE`/`GRANT` statements)
  and the already-accepted prior round's test names
  (`Stage6FailClosedIT.missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary`,
  `Stage6StopConditionTest.aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation`)
  are cited from `STAGE6_LOCAL_DECISION_EVIDENCE.md` §8/§10 as already-existing
  local evidence — **not re-run in this round**.
- Rollback simulation: re-grant/re-enable after a simulated fence, confirm
  no dual-writer window and no lost/duplicated transition (an analogous,
  already-accepted local test for the routing/kill-switch angle is
  `Stage6DisableRecoveryIT`, cited, not re-run, from the same source).
- Bypass direct-table write attempt: attempt `INSERT`/`UPDATE`/`DELETE`
  directly against `account_standing`/`account_standing_transition` as the
  runtime role — expect rejection, since direct DML is already revoked
  (§1.3); this specific check is a natural extension of the existing V004
  privilege model, not a new mechanism.
- Independent state readback: confirm fence state is observable via a
  channel independent of the writer itself (e.g. a catalog query for
  mechanism 3, rather than trusting the writer's own self-report).

---

## 20. External facts

Every claim below requires evidence this repository cannot supply and is
explicitly marked, not implied:

- Whether the legacy Supabase-dashboard write surface is reachable only
  through a removable route (mechanism 1) — `EXTERNAL_FACT_REQUIRED`.
- Whether the legacy dashboard consults any switch this repository could
  set (mechanism 2) — `EXTERNAL_FACT_REQUIRED`.
- Whether the legacy write path is issued through a revocable DB role this
  repository can reach (mechanism 3, legacy half) — `EXTERNAL_FACT_REQUIRED`.
- Real connection-pool behavior under privilege revocation in a hosted
  environment (as opposed to the general PostgreSQL semantics reproduced in
  §6, which are documented product behavior, not a hosted-environment
  measurement) — `EXTERNAL_FACT_REQUIRED`.
- Real production deployment/routing topology for any deployment-generation
  design (mechanism 4) — `EXTERNAL_FACT_REQUIRED`.
- Whether Supabase operator credentials can be scoped/revoked per account or
  per path, and real credential-propagation timing (mechanism 7) —
  `EXTERNAL_FACT_REQUIRED`.
- Real drain timing for any process the legacy side might actually run
  (mechanism 8) — `EXTERNAL_FACT_REQUIRED`, and independently, whether the
  legacy side runs a "process" in the relevant sense at all is itself
  presently understood as "no" (§11), pending external confirmation.
- Actual provider/hosted audit logs for any of the above —
  `EXTERNAL_FACT_REQUIRED`.

No external collection was performed in the preparation of this document.

---

## 21. Selection criteria (no scoring, no ranking)

Prepared as a checklist a future decision-maker could apply — this document
applies none of these to reach a selection:

- Enforcement strength (admission vs. execution vs. commit fence, §14).
- Bypass resistance (is there a known door the mechanism does not close,
  e.g. a direct-DML path already closed for mechanism 3's target side,
  §1.3).
- Race-window control (§14).
- Local verifiability (does this repository already contain the primitive,
  §1, §3 columns "local support today").
- External verifiability (can an independent reviewer outside this
  repository confirm the fence took, §18).
- Rollback safety (§16 — capability only, not authorization).
- Operational complexity (how much new human process the mechanism
  requires, distinct from code).
- Implementation complexity (§3 column, per mechanism).
- Provider dependence (§3 column, per mechanism).
- Auditability (§17's schema, per mechanism).
- Stale-process resistance (§13, §19).
- Credential blast radius (§10 — relevant chiefly to mechanisms 3 and 7).
- Migration complexity (how disruptive activating the mechanism is to
  already-running traffic).

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
```

---

## 22. Policy Item 7 boundary

This preparation does **NOT**:

- approve Policy Item 7;
- resolve Policy Item 7;
- select a mechanism;
- deploy a mechanism;
- authorize EV-H;
- fence the legacy writer;
- switch writer authority;
- advance M8.

---

## 23. Item 8 separation

Policy Item 8 (rollback-window duration) is not conflated with Policy Item
7 (mechanism selection) anywhere in this document. §16 above discusses
per-mechanism rollback *capability* only, exactly as §M36 frames it —
conceptually, without a duration. Policy Item 8 remains:

```
NEEDS_EXTERNAL_EVIDENCE
```

No rollback duration is chosen by this document.

---

## 24. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Writer-fencing mechanism preparation is a
technical specification exercise; it does not mutate approval-authority
governance in any way, and nothing in §1–§21 above proposes, implies, or
depends on `APPROVAL_AUTHORITY_ESTABLISHED` becoming true. No mechanism
selection can occur merely because technical preparation is complete.

---

## 25. Staff identity boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
```

Unchanged by this document. Writer-fencing mechanism preparation must not,
and does not, select or alter the staff identity mechanism
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` remains the sole
document addressing that separate open item).

---

## 26. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `6bc2fd032707a8accd5ba05e05e2462c3beb2e23`):

| Item | Readiness (unchanged) |
|---|---|
| 1 | `NEEDS_EXTERNAL_EVIDENCE` |
| 2 | `NEEDS_EXTERNAL_EVIDENCE` |
| 3 | `NEEDS_EXTERNAL_EVIDENCE` |
| 4 | `NOT_READY` |
| 5 | `LOCAL_DRAFT_READY` |
| 6 | `NEEDS_APPROVAL_AUTHORITY` |
| 7 | `NEEDS_EXTERNAL_EVIDENCE` |
| 8 | `NEEDS_EXTERNAL_EVIDENCE` |

---

## 27. Decision matrix

See §3 for the full 9-row comparison matrix.

```
M35_MECHANISM_ROW_COUNT: 9
POLICY7_MECHANISM_SELECTION: UNRESOLVED
```

Every row in §3: `Selected: NO`.

---

## 28. Safe local actions (what this document does)

- Repository capability inventory (§1).
- Canonical mechanism reproduction and comparison (§2, §3).
- Per-mechanism failure/race analysis (§4–§12, §14).
- Safety-invariant preparation (§13).
- Fail-closed posture preparation (§15).
- Rollback-capability preparation, conceptual only (§16).
- Observability schema preparation (§17).
- EV-H evidence-shape preparation, not executed (§18).
- Local synthetic test specification, not implemented (§19).
- Selection-criteria preparation, unweighted, unranked (§21).

---

## 29. Prohibited actions (explicitly NOT done by this document)

- No mechanism selection.
- No privilege revocation (real).
- No routing change.
- No flag flip.
- No credential rotation.
- No process drain.
- No lease acquisition.
- No epoch activation.
- No generation activation.
- No provider call.
- No hosted DB access.
- No EV-H execution.
- No external evidence collection.
- No writer switch.
- No `TARGET_AUTHORITY`.
- No production cutover.
- No M8 advancement.
- No Policy Item 6, 8, 9, or 10 creation or resolution.

---

## 30. Validation performed this round

- Fresh read of `V001`–`V004`, `V003` (role-provisioning comment),
  `PostgresAccountStandingRepository.java`, `Stage6AccountCommandService.java`
  (referenced), `PostgresWorkQueue.java`, `PLATFORM_ARCHITECTURE.md` (§SEC64,
  current-vs-target gap tables), `MIGRATION_ROADMAP.md` §M8/§M17.4/§M34–§M38,
  and the eight `STAGE6_*` observability documents named in the task.
- Repository-wide search this round for `generation`/`epoch`/`lease` outside
  the already-known work-queue context, and for a legacy Supabase-suspension
  write path anywhere in `services/spring-platform` — none found beyond what
  is cited in §1.4/§9/§11.
- No test suite was executed in this round (this is a documentation-only
  preparation round; the already-accepted local test-execution evidence for
  the target-side privilege model is cited by name from
  `STAGE6_LOCAL_DECISION_EVIDENCE.md` §8/§10 in §19 rather than re-run).
- No lint/typecheck/build applicable — no source, config, migration, or
  test file was modified.

---

## 31. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`). No
other file in the repository is modified by this round.

---

## 32. Graphify

Per this round's explicit instruction ("Documentation mutation round... No
Graphify query. No Graphify orientation. No Graphify before final
validation."), no `graphify query`/orientation call was made before or
during drafting. `graphify update .` is run exactly once, after this
document and all validation above are complete, to keep the local knowledge
graph current with the new file — no query, path, or explain call
accompanies it.

---

## 33. Governance (unchanged by this document)

```
Accepted lineage head:      6bc2fd032707a8accd5ba05e05e2462c3beb2e23
Accepted dossier head:      85a98e6759f38779daa80fb5ba8123b4a906358c
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_ENVIRONMENT_MODEL:      DEPENDS_ON_FENCING_MECHANISM
EV_H_COLLECTION:             NOT_AUTHORIZED
WRITER_SWITCH:                NONE
STAFF_IDENTITY_SELECTION:    UNRESOLVED
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER:               APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
Policies approved:            0 / 8
Policies resolved:            0 / 8
External evidence collection: NOT_AUTHORIZED
Real Stage-6 production staff canary: NOT_AUTHORIZED
Account Lifecycle M8:         LEGACY_AUTHORITY
targetProvisioned:            false
EXTERNAL_CERTIFIED:           NO / DEFERRED
TARGET_AUTHORITY:             NOT_AUTHORIZED
Production Cutover:           NOT_AUTHORIZED
Merge:                        NOT_AUTHORIZED
Push:                         NOT_AUTHORIZED
```

---

## 34. Next step (not performed here)

If this specification package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a) the
external legacy-side fact-finding this document repeatedly marks
`EXTERNAL_FACT_REQUIRED` (§1.1, §4–§11, §20); (b) an organizational/technical
decision selecting one of the nine mechanisms (or an equivalent, §12); (c)
building the real mechanism (target-side and, where applicable, legacy-side)
behind the existing write-path boundary (§1.2–§1.3), unchanged by this
document; (d) only after Policy Items 6 and 8 are separately resolved,
executing the future `EV-H` evidence collection against that real mechanism,
under its own separate authorization.

---

## 35. Verdict

```
READY_FOR_STAGE6_WRITER_FENCING_PREP_AUDIT
```
