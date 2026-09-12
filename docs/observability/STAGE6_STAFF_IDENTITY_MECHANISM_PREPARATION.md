# Wave 2 — Stage 6 Staff Identity Mechanism Specification Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL TECHNICAL SPECIFICATION PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **STAFF_IDENTITY_SELECTION** | **UNRESOLVED** |
| **REAL STAFF ROSTER** | **NONE** |
| **REAL STAFF IDENTITIES** | **NONE** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `e87f05b0095e6421e95535003ac4d46561dd3aad` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md` or any canonical architecture document.
No source code, migration, config, or test is modified by this document.

---

## 0. Purpose

Answer only: *"What technical identity-membership mechanism could later back
`StaffCohortPort` safely, and what properties must any selected mechanism
satisfy?"*

This document does **not** answer *"which mechanism is selected?"* —
`STAFF_IDENTITY_SELECTION` remains `UNRESOLVED` throughout, exactly as it
enters this round.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE, SPECIFY,
DOCUMENT, PACKAGE_FOR_REVIEW. **Forbidden verbs, never used to mean an actual
outcome below:** SELECT, DEPLOY, CONNECT, AUTHORIZE, APPROVE, RESOLVE,
ESTABLISH, ENROLL REAL STAFF, CREATE REAL ROSTER.

---

## 1. Current technical baseline

Fresh this-round inspection of the actual source files (not restated from
memory of prior documents) —
`services/spring-platform/platform-account/src/main/java/dev/kpssos/platform/account/stage6/StaffCohortPort.java`,
`StaffMembershipDecision.java`, `Stage6AccountCommandService.java`,
`src/test/.../stage6/InMemoryStaffCohortPort.java`,
`platform-foundation/src/main/java/dev/kpssos/platform/foundation/auth/JwksUserVerifier.java`,
`UserPrincipal.java`, `platform-app/src/main/java/dev/kpssos/platform/app/probe/AuthProbeController.java`,
and the `account_lifecycle` migrations (V003–V007) plus `platform-account/pom.xml`.

| Fact | Classification | Evidence |
|---|---|---|
| `StaffCohortPort` is a `@FunctionalInterface` with a single method `resolve(UUID userId) -> StaffMembershipDecision`, deliberately provider-neutral — its own Javadoc states a real adapter is "explicitly FORBIDDEN this round." | `LOCAL_EXISTING_VERIFIED` | `StaffCohortPort.java` lines 1–33 |
| `StaffMembershipDecision` is a **three-value** enum — `STAFF`, `NON_STAFF`, `INDETERMINATE` — deliberately not a boolean, per its own Javadoc: an unresolvable/ambiguous lookup is "a DIFFERENT fact from 'confirmed not staff'," and both `NON_STAFF` and `INDETERMINATE` deny target-command authority. | `LOCAL_EXISTING_VERIFIED` | `StaffMembershipDecision.java` lines 1–34 |
| The only implementation of `StaffCohortPort` anywhere in the repository is `InMemoryStaffCohortPort` (`src/test`, never a Spring bean) — a fixed in-memory `Set<UUID>` for staff and a separate set for `indeterminate`, with a `simulateResolverFailure()` toggle for tests. `userId == null` resolves to `INDETERMINATE`. | `LOCAL_EXISTING_VERIFIED` | `InMemoryStaffCohortPort.java`, confirmed via repository-wide search for other implementations (none found) |
| `Stage6AccountCommandService.resolveMembershipFailClosed(UUID)` wraps every call to `staffCohortPort.resolve(userId)` in a `try/catch (RuntimeException)` that returns `INDETERMINATE` on any thrown exception, **and additionally treats a `null` return value as `INDETERMINATE`** (not merely "callers must not return null" — the call site defends against it). | `LOCAL_EXISTING_VERIFIED` | `Stage6AccountCommandService.java` lines 127–133 |
| The routing decision (`resolveRoutingFailClosed`) applies the identical pattern one level up: any exception or `null` from `routingPolicy.decide(...)` resolves to `DENY`. | `LOCAL_EXISTING_VERIFIED` | `Stage6AccountCommandService.java` lines 136–143 |
| `UserPrincipal(UUID userId, String email, String role)` documents `userId` as "the canonical Supabase user id — the verified JWT `sub` claim, always a UUID (§SEC12: never a caller-supplied value)"; `email`/`role` are documented as "convenience claims" and are nullable. The constructor throws if `userId` is null. | `LOCAL_EXISTING_VERIFIED` | `UserPrincipal.java` lines 1–32 |
| `JwksUserVerifier.verify(...)` performs asymmetric signature verification against a JWKS, exact issuer/audience/expiry checks with bounded clock skew, requires a non-empty **UUID-shaped** `sub` claim (throws `UnauthenticatedException` if absent, blank, or not a valid UUID), and defaults the `role` claim to the literal string `"authenticated"` if the token carries none — never null-propagates a missing role into an authorization decision. Every failure path throws; the method's own doc comment states "Returns a `UserPrincipal` or throws — never null." | `LOCAL_EXISTING_VERIFIED` | `JwksUserVerifier.java` lines 33–97 |
| A repository-wide search for `.role()` outside test code found **exactly one** call site: `AuthProbeController.java` line 74, which returns it in a diagnostic JSON map (`Map.of("userId", ..., "role", user.role())`) — a probe endpoint, not an authorization decision. The only other `.role()` hits are `ContextBoundDataSource.java`'s unrelated `spec.role()` (a database-role string for a JDBC connection pool, not the JWT claim). | `LOCAL_EXISTING_VERIFIED` | Repository-wide grep this round |
| No `cohort`, `staff`, `broker`, or `kafka` token appears in any migration file (`V001`–`V007`); every `queue` hit belongs to the unrelated `platform_work_queue` durable-work-queue primitive (§M9.4/§J3). No persistent staff-cohort table exists anywhere in the schema. | `LOCAL_EXISTING_VERIFIED` | Fresh grep this round across `platform-foundation/src/main/resources/db/migration/*.sql` |
| `platform-account/pom.xml`'s dependencies are `platform-foundation`, `spring-boot-starter-jdbc`, `postgresql` (plus test-scoped JUnit/ArchUnit/OTel-testing/Postgres-test/`spring-boot-starter-test`) — no HTTP client, SDK, or directory/IdP integration library of any kind. | `LOCAL_EXISTING_VERIFIED` | Fresh read this round |
| No canonical architecture document mentions a Supabase custom-claim or auth token-hook feature being configured (`PLATFORM_ARCHITECTURE.md` search this round: zero matches for "custom claim" / "token hook"). | `LOCAL_EXISTING_VERIFIED` (absence) | Fresh grep this round |
| A real staff roster exists nowhere in this repository. | `LOCAL_EXISTING_VERIFIED` (absence) | No roster file, table, or fixture beyond test-scoped synthetic UUIDs found anywhere |

**Everything from §2 onward in this document is `PROPOSED_SPECIFICATION` —
none of it is implemented, wired, or selected today.** The distinction is
maintained explicitly at each section.

---

## 2. Canonical identity key

```
CANONICAL_IDENTITY_KEY: JWT_SUB_UUID
```

`LOCAL_EXISTING_VERIFIED`: this is not a new rule invented by this document —
it is the existing, implemented boundary. `JwksUserVerifier` accepts only a
UUID-shaped `sub`; `UserPrincipal` throws if `userId` is null; `StaffCohortPort.resolve(UUID
userId)` is typed to accept exactly this canonical identity, never a string,
email, or claim bundle.

**`PROPOSED_SPECIFICATION` — required of any future mechanism:** membership
must be keyed by this same canonical `sub` UUID. Any alternative lookup
attribute a mechanism might use internally (an email address for a directory
lookup, a display name in a provider UI, a Git username, a mutable role
claim) must resolve back to the canonical `sub` UUID **before** the
authorization decision is made — never substitute for it as the membership
key itself. None of the following may become the canonical membership
identity: email address, display name, Git username, provider UI label,
mutable role claim.

---

## 3. Role claim boundary

```
ROLE_CLAIM: DIAGNOSTIC_ONLY / NON-AUTHORITATIVE
```

`LOCAL_EXISTING_VERIFIED`, not merely proposed: `UserPrincipal.role()` is
documented as a "convenience claim"; its only non-test call site
(`AuthProbeController`) is a diagnostic probe, never an authorization check;
`JwksUserVerifier` defaults it to `"authenticated"` when absent rather than
treating absence as a security-relevant signal; and no canonical
architecture document establishes a Supabase custom-claim/token-hook path
that would make a role claim trustworthy for authorization. No repository
code today treats any JWT claim other than the verified `sub` as an
authorization signal.

**`PROPOSED_SPECIFICATION`:** a role claim (or any other JWT claim besides
`sub`) must **not** independently grant Stage-6 staff membership under any
future mechanism. If a future mechanism wanted to use an IdP group/claim as
an input, that claim would need to be treated as a raw signal feeding into
a server-side membership resolution — never trusted directly as "claim says
staff, therefore staff."

---

## 4. Candidate mechanism options (no selection)

| | A. Explicit managed allow-list (keyed by `sub` UUID) | B. Provider-backed directory/group membership | C. External IdP / enterprise group mapping | D. Signed/managed entitlement source with canonical-sub mapping | E. Equivalent independently auditable mechanism |
|---|---|---|---|---|---|
| **Identity source** | A server-side list/table this repository (or its operators) directly control | A third-party directory API (e.g. an identity platform's group/role API) | A separate enterprise IdP's group/claim system | A signed entitlement token or managed grant record, independently issued and verifiable | Open by definition |
| **Canonical key mapping** | Direct — the list is keyed by `sub` UUID from the start | Requires a mapping step from the provider's own user identifier to the canonical `sub` UUID | Requires a mapping step from the IdP's subject/group claim to the canonical `sub` UUID | Requires the entitlement to explicitly embed or map to the canonical `sub` UUID | Depends on the specific proposal |
| **Write/administration authority** | Whoever administers the list (§8 — not decided here) | The provider's own directory administration, plus whatever bridges provider-admin actions into this repository's trust boundary | The IdP's own group administration, plus the same bridging concern | Whoever issues/revokes the entitlement | Depends |
| **Revocation behavior** | Immediate at the data layer once removed from the list (subject to any cache, §10) | Depends on provider propagation semantics — not locally provable | Depends on IdP propagation semantics — not locally provable | Depends on entitlement expiry/revocation design | Depends |
| **Propagation latency** | Effectively immediate at the source of truth (again subject to cache) | `EXTERNAL_FACT_REQUIRED` — provider-specific | `EXTERNAL_FACT_REQUIRED` — IdP-specific | Depends on the entitlement's own refresh/verification cadence | Depends |
| **Outage behavior (required posture, all options)** | Must fail closed (`INDETERMINATE`) if the list store is unreachable | Must fail closed (`INDETERMINATE`) if the provider is unreachable — `EXTERNAL_FACT_REQUIRED` for actual provider outage behavior | Must fail closed (`INDETERMINATE`) if the IdP is unreachable — `EXTERNAL_FACT_REQUIRED` | Must fail closed (`INDETERMINATE`) if verification cannot complete | Must fail closed regardless of specific mechanism |
| **Fail-closed capability** | Fully locally testable today — no network dependency | Requires exercising real provider failure modes to prove (`EXTERNAL_PREEXECUTION_REQUIRED`, same class as the accepted dossiers' `EV-C` matrix) | Same as B, against a different external system | Requires exercising the entitlement verifier's own failure modes | Depends |
| **Stale membership risk** | Lowest — no intermediate directory to desynchronize from | Present if any local cache exists between provider and this repository (§10) | Same as B | Present if the entitlement has a validity window that outlives an intended revocation | Depends |
| **Auditability** | Straightforward — a single administered list with change history | Depends on whether the provider exposes an audit/change-log API | Depends on the IdP's own audit capability | Depends on whether entitlement issuance/revocation is itself logged | Depends |
| **Self-enrollment resistance** | Strong if the administration path has no user-facing self-service entry (§7) | Depends entirely on whether the provider's own directory has a self-service group-join path this repository would need to exclude | Same concern as B, for the IdP's group model | Depends on who is authorized to issue an entitlement to themselves | Depends |
| **Operational complexity** | Lowest — no new integration surface | Moderate–high — a new provider integration, credential, and mapping layer | Moderate–high — a new IdP integration, credential, and mapping layer | Moderate — an entitlement-issuance/verification component | Depends |
| **Provider dependence** | None | High — a new external service dependency with its own availability/versioning/rate-limit risk | High — same class of dependency, for identity specifically | Low–moderate, depending on whether issuance is self-hosted or third-party | Depends |
| **Local testability** | Fully local — the existing `InMemoryStaffCohortPort` shape already proves what any implementation must satisfy | Only the port-contract shape is locally testable; the provider's actual behavior is not (`EXTERNAL_PREEXECUTION_REQUIRED`) | Same as B | The verification logic may be locally testable with a hermetic key source (analogous to `JwksUserVerifier`'s hermetic `JWKSource` pattern); the issuance/administration flow is not | Depends |
| **Production evidence needed** | None to prove the *mechanism* works; still needs the full future `EV-C`-class fail-closed matrix against the real deployed adapter | Real provider malformed-response/timeout/outage/rate-limit behavior (`EXTERNAL_PREEXECUTION_REQUIRED`) | Real IdP malformed-response/timeout/outage/rate-limit behavior (`EXTERNAL_PREEXECUTION_REQUIRED`) | Real entitlement-issuance and verification behavior under failure (`EXTERNAL_PREEXECUTION_REQUIRED`) | Depends entirely on the proposal |
| **Migration/replacement complexity** | Low — a list is easy to replace with a richer mechanism later since the port interface is unchanged | Moderate — replacing one provider with another requires a new adapter but the same port contract | Same as B | Moderate — depends on how tightly other systems come to depend on entitlement shape | Depends |

**No option is ranked as a winner.** This table is offered for future
technical review, exactly as the accepted dossiers' own §7 (Staff identity
mechanism dossier) already did at a coarser grain — this document elaborates
it without contradicting or superseding it.

---

## 5. `StaffCohortPort` semantics (provider-neutral specification)

### `CURRENT_IMPLEMENTATION` (fact, verified this round)

- Input: `UUID userId` — no other parameter; no email, no claim bundle.
- Output: one of `StaffMembershipDecision.{STAFF, NON_STAFF, INDETERMINATE}`.
- The only real caller (`Stage6AccountCommandService.resolveMembershipFailClosed`)
  treats a thrown `RuntimeException` **and** a `null` return as `INDETERMINATE`.
- The only implementation (`InMemoryStaffCohortPort`, test-only) treats a
  `null` `userId` as `INDETERMINATE`, and offers a `simulateResolverFailure()`
  toggle that makes `resolve(...)` throw.
- No real (non-test) implementation exists anywhere in the repository today.

### `PROPOSED_TARGET_SEMANTICS` (specification only — not implemented)

| Input condition | Required output | Rationale |
|---|---|---|
| Provider/mechanism unavailable (network error, timeout, outage) | `INDETERMINATE` — deny | Matches the existing call-site fail-closed pattern; **`EXTERNAL_FACT_REQUIRED`** for how any *specific* future provider actually signals unavailability |
| Identity malformed (not a valid UUID reaching the port — should not occur given `JwksUserVerifier`'s own upstream validation, but the port must not assume it) | `INDETERMINATE` — deny | Defense in depth; the port must not trust its caller's validation alone |
| Identity missing / `null` | `INDETERMINATE` — deny | Already the `CURRENT_IMPLEMENTATION` behavior at both the test double and the call site; any future real implementation must preserve it |
| Mechanism returns an answer that cannot be traced to the canonical `sub` UUID (e.g. a directory match on an unverified secondary attribute) | `INDETERMINATE` — deny | Preserves §2's canonical-key requirement; an answer not traceable to the canonical key is not a trustworthy answer |
| Stale cache is suspected (§10) | Conservative — treat as `INDETERMINATE` unless the mechanism can positively confirm freshness | **`PROPOSED_SPECIFICATION` only** — no current implementation has any cache at all, so there is no existing behavior to preserve here; this is a forward-looking default, not a description of what exists |

This document does **not** invent new source-code behavior and present it as
existing fact anywhere above — every `PROPOSED_TARGET_SEMANTICS` row is
explicitly a specification for a mechanism that does not yet exist.

---

## 6. Failure model (future implementation — no live test execution)

| Failure state | Expected authorization result | Fail closed? | Observability requirement | Retry safe? | Manual intervention required? |
|---|---|---|---|---|---|
| Provider/mechanism unavailable | `INDETERMINATE` | Yes | Emit a bounded, low-cardinality `mechanism_unavailable` signal (§O11 discipline — no raw UUIDs as labels) | Yes, with backoff — this is the class of transient failure retries exist for | No, unless sustained (then an operational alert, not a data-correctness one) |
| Timeout | `INDETERMINATE` | Yes | Same signal class, `reason=timeout` | Yes, bounded | No |
| Invalid token identity (should be caught upstream by `JwksUserVerifier`; listed for completeness of the port's own defense) | `INDETERMINATE` | Yes | Should not occur in practice if the upstream boundary holds; if observed, it is itself an anomaly worth a distinct signal | N/A — this indicates an upstream contract violation, not a transient condition | Yes — investigate why an unverified identity reached the port at all |
| Missing `sub` | Denied before the port is even reached (`JwksUserVerifier` throws `UnauthenticatedException`) | Yes | Already covered by existing auth-layer observability | N/A | No |
| Malformed UUID | Same as above — denied at the `JwksUserVerifier` boundary today | Yes | Already covered | N/A | No |
| Unknown user (resolvable identity, confirmed not in cohort) | `NON_STAFF` — distinct from `INDETERMINATE`, per the existing three-value design | Yes (in the sense of denying Stage-6 authority) | `reason=not_staff`-class signal (already exists at the command-service level) | N/A — not a failure, a confirmed negative | No |
| Revoked membership | `NON_STAFF` (if the mechanism can positively confirm the revocation) or `INDETERMINATE` (if revocation state cannot be confirmed) | Yes either way | Distinguish `revoked` from an ordinary `non_staff` decision if the mechanism can — future observability enhancement, not required by any current signal | N/A | Possibly, if revocation state is itself ambiguous |
| Stale membership cache detected | `INDETERMINATE` (conservative default, §10) | Yes | `reason=stale_cache`-class signal | Depends on cache design — not decided here | Possibly |
| Conflicting membership sources (if a future design ever combined more than one source) | `INDETERMINATE` — a conflict is itself an ambiguity, never resolved by picking one source silently | Yes | A distinct `reason=conflicting_sources` signal | No — a conflict needs investigation, not a retry | Yes |
| Duplicate records (e.g. two entries for the same canonical `sub`) | Should not be structurally possible if the mechanism enforces the canonical key as a uniqueness constraint; if observed, `INDETERMINATE` | Yes | A data-integrity signal, distinct from a normal membership check | No | Yes |
| Directory/mapping failure (the step that maps a provider's own identifier back to canonical `sub`) | `INDETERMINATE` | Yes | `reason=mapping_failure`-class signal | Depends on the specific failure | Possibly |
| Signature/verification failure (relevant to option D, or any signed-entitlement approach) | `INDETERMINATE` | Yes | `reason=verification_failed`-class signal | No — a verification failure is not transient | Yes — investigate |

**No live test execution accompanies this table.** It is a specification for
tests a future implementation round would write and run, per §15 below.

---

## 7. Self-enrollment prohibition (resistance analysis, no controls implemented)

Canonical rule preserved: a user must not be able to add themselves to the
real staff cohort through ordinary application-facing flows
(`DEFERRED_EXTERNAL_GATES.md` §4.1 category B; Policy Item 6's own rejection
condition).

| Mechanism | Self-enrollment resistance | Privilege-escalation resistance | Mutable-profile-field abuse resistance | Role-claim spoofing/misuse resistance | User-controlled email/domain trick resistance |
|---|---|---|---|---|---|
| A. Managed allow-list | Strong, structurally — the list has no user-facing write path by construction; resistance depends entirely on the administration path (§8) never exposing a self-service add | Strong, for the same reason | N/A — the list is not keyed by any mutable profile field | N/A — the mechanism never reads a role claim | N/A — the mechanism never reads an email/domain |
| B. Provider-backed directory | Depends on whether the *provider's own* directory has a self-service group-join feature that would need to be disabled or excluded — a fact this repository cannot determine locally | Depends on the provider's own privilege model | Depends on whether the provider's group membership can be influenced by a mutable profile field the provider exposes | N/A unless the provider itself derives group membership from a claim | Depends on whether the provider's directory uses email-domain heuristics — if so, this is a known-risky pattern the canonical rule explicitly warns against |
| C. External IdP / enterprise group | Same class of concern as B, for the IdP's own group administration | Depends on the IdP's own privilege model | Depends on the IdP's own claim/attribute mutability | Same concern, if the IdP's claim shape could be influenced by the user | Same concern as B |
| D. Signed entitlement source | Strong if issuance requires an administrative act distinct from any user-facing flow; weak if the issuance path itself has a self-service or overly broad auto-issuance rule | Depends on the issuance authority's own scoping | N/A unless issuance criteria consult a mutable profile field | N/A unless the entitlement issuance itself consults a role claim (which §3 already forbids for authorization) | N/A unless issuance criteria consult email/domain |
| E. Equivalent auditable mechanism | Depends entirely on the specific proposal | Depends | Depends | Depends | Depends |

**No control is implemented by this document.** This is an analysis of
structural resistance per candidate, to inform a future selection —
not itself a security control.

---

## 8. Administration / mutation authority

```
STAFF_IDENTITY_ADMIN_OWNER: NOT CANONICALLY DEFINED
```

No canonical document names who would administer a future staff-identity
mechanism. This document does not invent one.

**Kept explicitly separate — these may or may not ultimately be the same
organizational actor(s), and this document does not decide:**

| Role | What it does | Decided here? |
|---|---|---|
| Approval authority for Policy Item 6 | Approves the cohort-selection governance model itself (`STAGE6_APPROVAL_AUTHORITY_PREPARATION.md` §3/§6) | No — `NEEDS_APPROVAL_AUTHORITY`, unchanged |
| Staff identity mechanism administrator | Whoever would operate/maintain the eventual mechanism (add/remove list entries, manage a provider integration, issue/revoke entitlements) | No |
| Staff roster approver | Whoever approves a *specific individual's* inclusion in the real cohort, once Item 6's governance model exists | No |
| Evidence collector | Whoever runs a future `EV-B`/`EV-C`-class drill against a real deployed mechanism | No |
| Independent reviewer | Whoever independently re-verifies that drill, per the runbook's own requirement | No |

For each candidate mechanism (§4), the kind of future administrative
authority it would require:

- **A (allow-list):** an administrator with write access to the list itself,
  plus an audit trail of every change.
- **B (provider-backed):** an administrator with directory/group-management
  privileges at the provider, plus whoever bridges that provider's grants
  into this repository's trust boundary.
- **C (external IdP):** an administrator with group-management privileges at
  the IdP, plus the same bridging concern as B.
- **D (signed entitlement):** an issuance authority empowered to mint/revoke
  entitlements, distinct from the entitlement holder.
- **E (equivalent):** depends entirely on the specific proposal.

No person, title, or organizational body is named for any of these roles.

---

## 9. Real roster separation

```
REAL_STAFF_ROSTER: NOT_CREATED
```

No real names, emails, UUIDs, phone numbers, or employee IDs appear anywhere
in this document. A future roster **schema** (not data) might resemble:

```
staff_roster_entry {
  canonical_sub_uuid:    <blank>   # the ONLY identity field required by §2
  added_by:              <blank>
  added_at:              <blank>
  revoked_by:            <blank>
  revoked_at:            <blank>
  administrative_change_reference: <blank>
}
```

This is a **shape**, offered only if useful to a future implementation
round. It is not populated, not adopted, and not required by this document.

---

## 10. Cache / freshness model (no numeric TTL)

| Option | Description | Revocation-safety characteristic | Convenience characteristic |
|---|---|---|---|
| No cache | Every check calls the mechanism fresh | Strongest — a revocation is visible on the very next check | Weakest — highest per-request latency/load on the mechanism |
| Short-lived cache | A bounded, small cache reduces load; a revocation may be visible only after the cache entry expires | Weaker than no-cache by construction — the cache window is exactly the revocation-blind window | Better than no-cache |
| Event-invalidated cache | A cache that is proactively invalidated on a membership-change event (add/remove/revoke), rather than relying on a fixed expiry | Strong, provided the invalidation event itself is reliable (at-least-once delivery, per this platform's own event-backbone conventions) and the cache fails closed if an invalidation event might have been missed | Good — avoids most staleness without a blind window, at the cost of needing a reliable event source |
| Equivalent model | Open by definition | Depends | Depends |

**Required posture, regardless of which option is eventually chosen:**
revocation safety must dominate convenience. A cache design that trades
revocation timeliness for lower latency is only acceptable if the resulting
maximum staleness window is itself an explicit, reviewed decision — never a
silent side effect of an implementation detail.

**No TTL duration, SLA, or numeric freshness threshold is proposed anywhere
in this document.** Any such value remains:

```
NOT YET DECIDED
```

---

## 11. Auditability (schema only, no real records)

A future implementation might emit an audit record shaped like:

```
staff_membership_check_record {
  canonical_user_id:            <blank>
  membership_decision:          <blank>   # STAFF | NON_STAFF | INDETERMINATE
  mechanism_type:                <blank>   # which of A-E, once selected
  decision_source:               <blank>
  source_version:                <blank>
  checked_at:                    <blank>
  trace_id:                      <blank>
  reason:                        <blank>
  cache_state:                   <blank>
  revocation_version:            <blank>
  administrative_change_reference: <blank>
}
```

No real record is populated anywhere in this document. This schema does not
log sensitive token contents (no raw JWT, no signature material) — only the
already-canonical `sub` UUID and structural decision metadata, consistent
with this platform's existing bounded, low-cardinality telemetry discipline
(§O11) and the existing `Stage6CanaryTelemetry` signal shapes already
certified in `STAGE6_LOCAL_DECISION_EVIDENCE.md`.

---

## 12. Privacy / data minimization

`PROPOSED_SPECIFICATION`, consistent with (not contradicting) canonical
security posture:

- The canonical `sub` UUID should be sufficient for the membership decision
  itself wherever possible — no email, name, or other PII should be
  required as the membership *key* (§2).
- Avoid unnecessary PII in any future membership record or audit log beyond
  what a specific mechanism structurally requires (e.g. a provider-backed
  mechanism may need to store a provider-side identifier to complete the
  mapping in §4, but that identifier is not the canonical key).
- No raw JWT should be persisted anywhere in a membership-check flow unless
  a canonical design explicitly requires it — none is proposed here.
- No email-based authorization — consistent with the existing canonical
  rejection of "no implicit inference" and "no email-domain heuristic"
  already stated in `DEFERRED_EXTERNAL_GATES.md` §4.1 category B.
- No token or credential contents should ever appear in logs (§11's schema
  above deliberately excludes them).
- Least-data principle: a future implementation should collect and retain
  only what the audit and revocation-safety requirements (§11, §14) actually
  need.

---

## 13. Provider outage model (comparison only — no empirical claims)

| Mechanism | Required posture under outage | Empirically tested here? |
|---|---|---|
| A. Allow-list | Fail closed (`INDETERMINATE`) if the list's own storage is unreachable | Locally testable (no external provider involved); this document makes no claim beyond the existing local test-double behavior already verified in §1 |
| B. Provider-backed directory | Fail closed (`INDETERMINATE`) if the provider is unreachable | **`EXTERNAL_FACT_REQUIRED`** — no claim is made here about how any specific real provider actually behaves under outage; this document does not assert empirical testing occurred |
| C. External IdP | Fail closed (`INDETERMINATE`) if the IdP is unreachable | **`EXTERNAL_FACT_REQUIRED`**, same caveat as B |
| D. Signed entitlement | Fail closed (`INDETERMINATE`) if verification cannot complete | **`EXTERNAL_FACT_REQUIRED`** if verification depends on an external key/issuance service; locally testable if verification is fully local (analogous to `JwksUserVerifier`'s hermetic test pattern) |
| E. Equivalent | Fail closed, whatever the specific mechanism | Depends |

**No claim anywhere in this document asserts that external provider outage
behavior has been empirically tested.** Every such fact is marked
`EXTERNAL_FACT_REQUIRED`.

---

## 14. Revocation model (semantics only, no mechanism chosen, no numeric SLA)

- Staff membership removal must be enforceable — a future mechanism must
  provide *some* path by which a removed member's next check returns
  `NON_STAFF` or is treated conservatively as `INDETERMINATE` until
  confirmed.
- Stale membership must not silently grant indefinite access — this is the
  same concern §10's cache model addresses; a design with no bound on
  staleness at all would violate this requirement regardless of which
  mechanism is chosen.
- Revocation must be auditable — every revocation event should be traceable
  in the schema proposed in §11 (`administrative_change_reference`).
- A future mechanism should support **deterministic confirmation** —
  meaning a caller should be able to determine, without ambiguity, whether
  a given membership check reflects post-revocation state, rather than an
  unknowable race with an in-flight cache or propagation delay.
- Self-reinstatement is forbidden — the same self-enrollment prohibition
  (§7) applies symmetrically to reinstatement: a revoked identity must not
  be able to restore its own membership through any application-facing
  flow.

**No numeric revocation SLA (e.g. "revocation must take effect within N
seconds") is proposed anywhere in this document.**

---

## 15. Local test specification (future test cases — not implemented, not run)

This is a specification for tests a future implementation round would write.
**No test is implemented or executed by this documentation-only round.**

| # | Scenario | Expected security behavior |
|---|---|---|
| 1 | Known member (canonical `sub` present in the mechanism's source) | `STAFF` |
| 2 | Unknown user (canonical `sub` not present, mechanism reachable) | `NON_STAFF` |
| 3 | Missing `sub` reaching the port (should not occur given upstream verification; defense-in-depth case) | `INDETERMINATE` |
| 4 | Malformed UUID reaching the port | `INDETERMINATE` |
| 5 | Provider/mechanism unavailable | `INDETERMINATE` |
| 6 | Stale membership cache detected | `INDETERMINATE` (conservative default, §10) |
| 7 | Revoked membership | `NON_STAFF` or `INDETERMINATE`, never `STAFF` |
| 8 | Conflicting membership sources (if a future design combines more than one) | `INDETERMINATE` |
| 9 | Role claim says "staff" (or equivalent) but the membership source says no | `NON_STAFF` — the role claim must never override the membership source (§3) |
| 10 | Membership source says member, with a valid canonical `sub` | `STAFF` |

**Fail-closed-where-ambiguous is the expected behavior in every scenario
above that involves any uncertainty (3, 4, 5, 6, 8).** This mirrors the
already-existing, already-tested pattern in `Stage6StaffIdentityAdapterContractTest`
and `Stage6FailClosedIT` (certified in `STAGE6_LOCAL_DECISION_EVIDENCE.md`
§6) — this table extends that existing pattern to mechanism categories that
do not exist yet, it does not claim these specific new test cases already
exist or have been run.

---

## 16. External evidence requirements (per mechanism — none collected)

```
EXTERNAL_EVIDENCE_COLLECTION: NOT AUTHORIZED
```

| Mechanism | What would eventually require external evidence |
|---|---|
| A. Allow-list | The full future `EV-C`-class fail-closed matrix against the real deployed adapter (even a "no external provider" mechanism still needs its real deployment verified) |
| B. Provider-backed directory | Actual provider/group behavior; revocation propagation timing; provider outage behavior; production mapping correctness (provider identifier → canonical `sub`); audit-export availability from the provider |
| C. External IdP | The same categories as B, for the IdP specifically |
| D. Signed entitlement | Real issuance/verification behavior under failure; revocation propagation for entitlement-based revocation |
| E. Equivalent | Whatever the specific proposal implies |

No item in this list is collected, probed, or simulated as if real anywhere
in this document.

---

## 17. Selection criteria (future matrix — no scoring, no selection)

Criteria a future selection could weigh (no numeric weights invented, no
mechanism scored):

- canonical-`sub` fidelity (how directly the mechanism keys on the canonical
  identity vs. requiring a mapping step)
- fail-closed support (how completely the mechanism's own failure modes
  reduce to `INDETERMINATE`)
- revocation strength
- self-enrollment resistance
- auditability
- operational simplicity
- external dependency (none, vs. one new provider, vs. one new IdP)
- local testability
- migration complexity (how easily a future mechanism could be replaced)
- privacy/data minimization
- provider lock-in

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
```

No mechanism is selected, ranked, or scored against these criteria anywhere
in this document.

---

## 18. Item 6 boundary

Choosing a staff identity mechanism later does **NOT**, by itself:

- approve Policy Item 6;
- establish approval authority;
- create the staff roster;
- approve staff cohort membership;
- authorize a canary.

```
Policy Item 6: NEEDS_APPROVAL_AUTHORITY
```

unchanged by this document. Selecting *how* membership is technically
checked (this document's subject) is a separate question from *who* may
approve *that a specific cohort model or specific members* are in scope
(`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 / `STAGE6_APPROVAL_AUTHORITY_PREPARATION.md`
§6).

---

## 19. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Staff identity mechanism preparation is a
technical specification exercise; it does not mutate approval-authority
governance in any way, and nothing in §1–§17 above proposes, implies, or
depends on `APPROVAL_AUTHORITY_ESTABLISHED` becoming true.

---

## 20. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `e87f05b0095e6421e95535003ac4d46561dd3aad`):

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

## 21. Decision / gap matrix

| Mechanism | Canonical-sub compatible? | Fail-closed capable? | Self-enrollment resistance? | Revocation support? | Auditability? | External dependency? | Local testability? | External evidence eventually required? | Selected? |
|---|---|---|---|---|---|---|---|---|---|
| A. Managed allow-list | Yes (direct) | Yes | Strong (structural) | Yes (administered) | Strong | None | Full | Deployment/adapter-level only | **NO** |
| B. Provider-backed directory | Yes (via mapping) | Yes (design requirement) | Depends on provider | Depends on provider propagation | Depends on provider | High | Port-contract shape only | Yes — provider behavior, outage, mapping correctness | **NO** |
| C. External IdP / group | Yes (via mapping) | Yes (design requirement) | Depends on IdP | Depends on IdP propagation | Depends on IdP | High | Port-contract shape only | Yes — IdP behavior, outage, mapping correctness | **NO** |
| D. Signed entitlement source | Yes (via mapping) | Yes (design requirement) | Depends on issuance path | Depends on entitlement design | Depends on issuance logging | Low–moderate | Verification logic may be local; issuance is not | Yes — issuance/verification/revocation behavior | **NO** |
| E. Equivalent auditable mechanism | Depends | Depends | Depends | Depends | Depends | Depends | Depends | Depends | **NO** |

**All five: `SELECTED? NO`.**

---

## 22. Safe local actions (what this document does)

- Interface specification (§5).
- Candidate comparison (§4, §21).
- Failure taxonomy (§6).
- Test-case specification (§15).
- Audit schema preparation (§11).
- Revocation requirement preparation (§14).
- Privacy requirements (§12).
- Selection criteria (§17).

---

## 23. Prohibited actions (explicitly NOT done by this document)

- No mechanism selection.
- No provider connection.
- No provider account configuration.
- No real directory/group lookup.
- No real roster.
- No staff enrollment.
- No approval authority establishment.
- No Policy Item 6 approval.
- No external evidence collection.
- No Stage-6 canary.
- No `EXTERNAL_CERTIFIED`.
- No M8 advancement.

---

## 24. Next step (not performed here)

If this specification package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a) an
organizational/technical decision selecting one of A–E (or an equivalent);
(b) building the real adapter behind the unchanged `StaffCohortPort`
interface; (c) executing the future `EV-B`/`EV-C`-class evidence collection
against that real adapter, once separately authorized; (d) only after Policy
Item 6's own governance model and roster are separately resolved
(`STAGE6_APPROVAL_AUTHORITY_PREPARATION.md`), approving actual cohort
membership. This document performs none of these.
