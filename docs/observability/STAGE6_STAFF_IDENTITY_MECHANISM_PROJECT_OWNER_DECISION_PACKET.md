# Stage-6 Staff Identity Mechanism — Project Owner Decision Packet

```
ARTIFACT_AUTHORITY:                   SAFE_NON_CANONICAL
PURPOSE:                              OWNER_DECISION_PREPARATION_ONLY
DECISION_AUTHORITY:                   PROJECT_OWNER
AI_DECISION_AUTHORITY:                NONE
STAFF_IDENTITY_SELECTION:             NOT_PERFORMED_BY_THIS_PACKET
REAL_STAFF_ROSTER_CREATION:           NOT_PERFORMED
COHORT_MEMBERSHIP_APPROVAL:           NOT_PERFORMED
SELF_APPROVAL_EXCEPTION_DEFINITION:   NOT_PERFORMED
EXTERNAL_EVIDENCE_COLLECTION:         NOT_AUTHORIZED
```

This document does not select, recommend, rank, or imply a preference for
any staff identity mechanism. It packages the current, freshly-verified
identity model and the source-supported candidate mechanisms into the
artifact a `PROJECT_OWNER` needs to make, or defer, that decision. It
mirrors the structure of the two prior Item 6 decision packets
(`aeb2791`, `a385e7d`) only where this question's shape actually matches
theirs; where it does not — this is a technical/provider mechanism
question, not a governance-authority question — it does not borrow their
semantics.

Prepared against accepted lineage head
`ae43a54e7dbef459fd0a7fe14449e1c5b6e29af1` (Policy Item 6 fully `APPROVED`
and `RESOLVED`; `POLICIES_APPROVED: 2/8`; `POLICIES_RESOLVED: 2/8`).

---

## 1. Why this packet now

Per `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 `DEPENDENCIES` (unchanged
throughout the Item 6 lineage): the staff-identity-source mechanism "must
resolve **after**" Item 6's own governance question. Item 6 is now
`RESOLVED` (`ae43a54`), so this dependency is satisfied and the staff-
identity-mechanism decision surface may now be prepared. **This does not
authorize implementation or mechanism selection** — it authorizes
*preparing the decision surface* only, exactly as the certified next-action
label states (`STAGE6_STAFF_IDENTITY_MECHANISM_DECISION_PREPARATION`).

---

## 2. The narrow decision subject

> **What mechanism will authoritatively determine whether a canonical
> authenticated user is recognized as an approved staff/cohort identity for
> Stage-6 operational use?**

Five distinct concepts, source-verified as genuinely separate facts, not to
be collapsed:

| # | Concept | Current fact (source-verified this round) |
|---|---|---|
| 1 | **Authentication identity** | Supabase Auth verifies the credential and issues a signed JWT. This proves *who is authenticated*, nothing about staff status. |
| 2 | **Canonical user identifier** | The verified JWT `sub` claim, a UUID — `JwksUserVerifier.verify()` rejects any token without a UUID-shaped `sub` before a `UserPrincipal` can exist. This identifies *which authenticated person*, still nothing about staff status. |
| 3 | **Staff identity/source mechanism** | **UNRESOLVED — this packet's subject.** *How* the system would authoritatively check "is this canonical `sub` UUID a recognized staff identity." No real implementation exists (§4 below). |
| 4 | **Approved staff cohort membership** | A separate, real-world fact: *which specific* canonical UUIDs are actually, currently granted staff status. `REAL_STAFF_ROSTER: NOT_CREATED`; `APPROVED_STAFF_COHORT: NOT_SELECTED`. |
| 5 | **Operational authorization/admission** | Whether a specific Stage-6 command (`SuspendAccount`/`ReactivateAccount`) is actually permitted for a request, which depends on cohort membership (4) resolving to `STAFF` **and** every other Stage-6 guard (routing, fail-closed, kill-switch) also passing. |

Authentication success (1) does **not** automatically mean staff identity
(3), approved cohort membership (4), or operational admission (5) — each is
gated on the next, and none is implied by the previous one alone.

---

## 3. Current identity model — reconstructed fresh, explicitly classified

Classification legend: `CANONICAL` (stated in `PLATFORM_ARCHITECTURE.md` /
`MIGRATION_ROADMAP.md` / `DEFERRED_EXTERNAL_GATES.md`), `ACCEPTED_GOVERNANCE`
(established in an accepted Stage-6 governance record), `LOCAL_IMPLEMENTATION`
(verified directly against the actual committed source this round),
`INFERENCE_ONLY` (a reasonable but not directly stated conclusion),
`UNRESOLVED` (an open question with no current answer), `ABSENT` (verified
this round to not exist anywhere in the repository).

| Field | Value | Classification | Evidence |
|---|---|---|---|
| `AUTHENTICATION_AUTHORITY` | Supabase Auth | `CANONICAL` | `PLATFORM_ARCHITECTURE.md` — canonical auth model; `JwksUserVerifier`'s own javadoc: "Supabase JWT verification via JWKS" |
| `CANONICAL_USER_ID` | JWT `sub` claim, UUID | `CANONICAL` — established in `PLATFORM_ARCHITECTURE.md` §6 "Identity" and §D1.1 Canonical Data Ownership Table (`user_id` = Supabase Auth `sub` claim, plain `UUID`, no FK); also affirmed as `ACCEPTED_GOVERNANCE` in `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §2; additionally enforced locally, see `LOCAL_IMPLEMENTATION` evidence | `PLATFORM_ARCHITECTURE.md:484` (Canonical Data Ownership Table — `user_id`: Supabase Auth `sub` claim, plain `UUID` in every domain, no FK) — the canonical architectural authority; implementation enforcement (not the authority source): `JwksUserVerifier.verify()` rejects a missing/non-UUID `sub` before constructing a principal (`services/spring-platform/platform-foundation/.../JwksUserVerifier.java:75-84`); `UserPrincipal` record constructor throws if `userId` is null |
| `JWT_SUB_SEMANTICS` | Verified server-side only; never a caller-supplied value | `LOCAL_IMPLEMENTATION` | `UserPrincipal.java` javadoc: "always a UUID (§SEC12: never a caller-supplied value)" |
| `CURRENT_ROLE_CLAIM_USAGE` | Present (`email`, `role` string claims parsed), defaults `role` to `"authenticated"` when absent, carried on `UserPrincipal`, but consumed **only** by a diagnostic probe endpoint | `LOCAL_IMPLEMENTATION` | `JwksUserVerifier.java:86-88`; `AuthProbeController.java:74` — the only call site, returning `Map.of("userId", ..., "role", ...)` as a diagnostic response, never as an authorization check |
| `CURRENT_STAFF_CLAIM_USAGE` | None — no JWT claim named `staff`, `is_staff`, or equivalent exists anywhere in the verified claim set or downstream code | `ABSENT` | `JwksUserVerifier.java` parses only `sub`, `email`, `role`; repository-wide search for `is_staff`/`staffId`/`app_metadata`/`staff_roster`/`allowlist`/`whitelist` in relation to staff/cohort found zero matches (§4 below) |
| `CURRENT_STAFF_IDENTITY_SOURCE` | None | `ABSENT` | `StaffCohortPort.java` javadoc, verbatim: "A real adapter (Supabase-backed or otherwise) is explicitly FORBIDDEN this round — only local/in-memory test doubles exist against this port today"; the only implementation, `InMemoryStaffCohortPort`, is under `src/test/`, not `src/main/` |
| `CURRENT_COHORT_MEMBERSHIP_SOURCE` | None | `ABSENT` | `REAL_STAFF_ROSTER: NOT_CREATED`; `APPROVED_STAFF_COHORT: NOT_SELECTED` (`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6, unaffected by Item 6's resolution); no schema, table, or config file defines cohort membership data anywhere in the repository |
| `CURRENT_OPERATIONAL_ADMISSION_SOURCE` | `Stage6AccountCommandService` calls `StaffCohortPort.resolve(userId)` and treats any thrown exception or `null` as `INDETERMINATE` (deny) | `LOCAL_IMPLEMENTATION` | `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §5 `CURRENT_IMPLEMENTATION` (verified fresh, unchanged); `StaffMembershipDecision.java` — three-value enum, `STAFF`/`NON_STAFF`/`INDETERMINATE`, never a boolean |
| `CURRENT_REVOCATION_PATH` | No mechanism exists to revoke, since no mechanism exists to grant | `ABSENT` | Same as `CURRENT_STAFF_IDENTITY_SOURCE`; `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §14 discusses only a **future, unselected** revocation model, no numeric SLA, no mechanism chosen |
| `CURRENT_AUDIT_TRAIL` | No staff-standing audit trail exists, since no staff standing exists to audit | `ABSENT` | Same; §11 of the preparation doc proposes only a **future schema shape** (`staff_roster_entry { canonical_sub_uuid, added_by, added_at, revoked_by, revoked_at, administrative_change_reference }`), explicitly "a shape... not populated, not adopted, and not required by this document" |

---

## 4. Claim authority hard check

Repository-wide search performed this round for: `role`, `roles`, `staff`,
`is_staff`, `staff_id`, `claims`, `app_metadata`, `user_metadata`, `JWT`,
`sub`, Supabase auth metadata, authorization guards, cohort membership,
staff roster, allowlist, whitelist, admission.

**Findings:**

- The only claims the verified JWT path (`JwksUserVerifier`) extracts are
  `sub` (mandatory, UUID, canonical), `email` (optional, informational), and
  `role` (optional, defaults to `"authenticated"`).
- `role`'s only consumer in the entire codebase is `AuthProbeController`, a
  diagnostic probe endpoint gated to non-production environments
  (`ProbeEnabledCondition`'s own strict allowlist) — it returns the claim
  value in a JSON response; it never gates access, never appears in an
  authorization check, and is not read by `Stage6AccountCommandService` or
  `StaffCohortPort` anywhere.
- No claim named `staff`, `is_staff`, or equivalent is ever parsed, stored,
  or referenced.
- Every `allowlist`/`whitelist` hit repository-wide is unrelated to staff or
  cohort membership (MIME-type allowlists, non-production-environment
  allowlists, error-message allowlists, telemetry-dimension whitelists —
  none reference Stage-6, staff, or cohort concepts).
- `StaffCohortPort.resolve(UUID)` accepts only a server-verified UUID —
  its own javadoc states it "never accepts or trusts a client-supplied
  claim."

```
ROLE_CLAIM_AUTHORITY:    DIAGNOSTIC_ONLY / NON-AUTHORITATIVE — present in the
                         verified claim set, but consumed only by a
                         non-production diagnostic probe; never an
                         authorization input anywhere in the codebase.
STAFF_CLAIM_AUTHORITY:   ABSENT — no such claim exists in the verified claim
                         set, is parsed, or is referenced by any
                         authorization path.
```

No claim is called authoritative merely because it exists in a JWT — `role`
is present but structurally excluded from every authorization decision
point in the current implementation.

---

## 5. Source-supported candidate mechanisms

These five candidates are reproduced from the accepted, unmodified
`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §4 comparison table
(re-verified fresh this round, byte-identical to its prior accepted
content) — no candidate is invented here, and none beyond these five is
source-supported. **No option is ranked, scored, or recommended.**

### A. Explicit managed allow-list (keyed by canonical `sub` UUID)

| Field | Description |
|---|---|
| `IDENTITY_BINDING` | Direct — the list is keyed by `sub` UUID from the start |
| `AUTHORITATIVE_SOURCE` | A server-side list/table this repository (or its operators) directly control |
| `WRITE_AUTHORITY` | Whoever administers the list (§8 of the prep doc — not decided anywhere) |
| `READ_PATH` | A local, in-process/DB lookup — no external network call required |
| `REVOCATION_PATH` | Immediate at the data layer once removed from the list, subject to any future cache |
| `AUDITABILITY` | Straightforward — a single administered list with change history |
| `SELF_ENROLLMENT_RISK` | Strong resistance *if* the administration path has no user-facing self-service entry (not decided) |
| `SELF_APPROVAL_RISK` | Same as any model — depends on who administers the list, not on this option specifically (§8 relationship, §10 of this packet) |
| `DEPENDENCY_ON_PROVIDER` | None |
| `DEPENDENCY_ON_APP_DB` | Yes — the list itself is app-owned data |
| `FAILURE_MODE` | Must fail closed (`INDETERMINATE`) if the store is unreachable; fully locally testable today, no network dependency |
| `MIGRATION_IMPACT` | Low — a list is easy to replace with a richer mechanism later since the `StaffCohortPort` interface is unchanged |
| `EV-J_COMPATIBILITY` | Compatible in principle — would need its own future evidence package proving the adapter's fail-closed behavior, distinct from `EV-J`'s cohort-approval-record concern |

### B. Provider-backed directory/group membership

| Field | Description |
|---|---|
| `IDENTITY_BINDING` | Requires a mapping step from the provider's own user identifier to the canonical `sub` UUID |
| `AUTHORITATIVE_SOURCE` | A third-party directory API (e.g. an identity platform's group/role API) |
| `WRITE_AUTHORITY` | The provider's own directory administration, plus whatever bridges provider-admin actions into this repository's trust boundary |
| `READ_PATH` | A real network call to the external provider at check time (or through a cache, §10 of the prep doc) |
| `REVOCATION_PATH` | Depends on provider propagation semantics — `EXTERNAL_FACT_REQUIRED`, not locally provable |
| `AUDITABILITY` | Depends on whether the provider exposes an audit/change-log API |
| `SELF_ENROLLMENT_RISK` | Depends entirely on whether the provider's own directory has a self-service group-join path this repository would need to exclude |
| `SELF_APPROVAL_RISK` | Same class of dependency as enrollment risk — provider-side |
| `DEPENDENCY_ON_PROVIDER` | High — a new external service dependency with its own availability/versioning/rate-limit risk |
| `DEPENDENCY_ON_APP_DB` | Low — only a mapping/cache layer, if any |
| `FAILURE_MODE` | Must fail closed if the provider is unreachable; real outage/timeout/malformed-response behavior is `EXTERNAL_FACT_REQUIRED` |
| `MIGRATION_IMPACT` | Moderate — replacing one provider with another requires a new adapter but the same port contract |
| `EV-J_COMPATIBILITY` | Would require the full future `EV-C`-class real-provider verification matrix before being treated as correct |

### C. External IdP / enterprise group mapping

| Field | Description |
|---|---|
| `IDENTITY_BINDING` | Requires a mapping step from the IdP's subject/group claim to the canonical `sub` UUID |
| `AUTHORITATIVE_SOURCE` | A separate enterprise IdP's group/claim system |
| `WRITE_AUTHORITY` | The IdP's own group administration, plus the same bridging concern as B |
| `READ_PATH` | A real network call to the external IdP |
| `REVOCATION_PATH` | Depends on IdP propagation semantics — `EXTERNAL_FACT_REQUIRED`, not locally provable |
| `AUDITABILITY` | Depends on the IdP's own audit capability |
| `SELF_ENROLLMENT_RISK` | Same concern as B, for the IdP's group model |
| `SELF_APPROVAL_RISK` | Same class as B |
| `DEPENDENCY_ON_PROVIDER` | High — same class of dependency as B, for identity specifically |
| `DEPENDENCY_ON_APP_DB` | Low |
| `FAILURE_MODE` | Must fail closed if the IdP is unreachable; real behavior `EXTERNAL_FACT_REQUIRED` |
| `MIGRATION_IMPACT` | Moderate — same class as B |
| `EV-J_COMPATIBILITY` | Same evidentiary requirement as B, against a different external system |

### D. Signed/managed entitlement source with canonical-`sub` mapping

| Field | Description |
|---|---|
| `IDENTITY_BINDING` | Requires the entitlement to explicitly embed or map to the canonical `sub` UUID |
| `AUTHORITATIVE_SOURCE` | A signed entitlement token or managed grant record, independently issued and verifiable |
| `WRITE_AUTHORITY` | Whoever issues/revokes the entitlement |
| `READ_PATH` | Local verification of a presented/stored entitlement (verification logic may be locally testable with a hermetic key source, analogous to `JwksUserVerifier`'s hermetic `JWKSource` pattern) |
| `REVOCATION_PATH` | Depends on entitlement expiry/revocation design |
| `AUDITABILITY` | Depends on whether entitlement issuance/revocation is itself logged |
| `SELF_ENROLLMENT_RISK` | Depends on who is authorized to issue an entitlement to themselves |
| `SELF_APPROVAL_RISK` | Same — depends on issuance-authority design, not decided |
| `DEPENDENCY_ON_PROVIDER` | Low–moderate, depending on whether issuance is self-hosted or third-party |
| `DEPENDENCY_ON_APP_DB` | Depends on where issued entitlements are stored/tracked |
| `FAILURE_MODE` | Must fail closed if verification cannot complete; issuance/administration flow is not locally testable, verification logic may be |
| `MIGRATION_IMPACT` | Moderate — depends on how tightly other systems come to depend on entitlement shape |
| `EV-J_COMPATIBILITY` | Requires real entitlement-issuance and verification behavior evidence under failure |

### E. Equivalent independently auditable mechanism

Open by definition — the prep doc's own framing. Every field `Depends
entirely on the specific proposal`; no additional concrete option is
invented here beyond what the accepted preparation already names.

---

## 6. Option status classification

```
A. Explicit managed allow-list:              LOCALLY_FEASIBLE
B. Provider-backed directory:                EXTERNAL_FACT_REQUIRED
C. External IdP / enterprise group mapping:  EXTERNAL_FACT_REQUIRED
D. Signed/managed entitlement source:        LOCALLY_FEASIBLE (issuance/administration flow) /
                                              EXTERNAL_FACT_REQUIRED (real verification behavior)
E. Equivalent independently auditable:       UNSUPPORTED AS A CONCRETE OPTION (open by definition;
                                              cannot be classified until a specific proposal exists)
```

**`LOCALLY_FEASIBLE` is not `APPROVED` and is not `CANONICAL`.** None of
these five is source-selected, source-preferred, or closer to being
"the decision" than any other by virtue of this classification — it
describes only what can currently be locally implemented/tested versus
what additionally requires a real external fact before it could be
verified correct.

---

## 7. External facts required — decision inputs only, not collected here

None of the following is collected, simulated, or authorized by this
packet:

- Real provider-side claim/group mutability and propagation timing
  (Options B, C).
- Real provider-side administrative controls and self-service surfaces, if
  any (Options B, C).
- Real hosted JWT/claim behavior under provider outage, malformed response,
  rate limiting (Options B, C, and the verification side of D).
- Real production metadata ownership — who at the organization would
  actually operate a chosen mechanism's administration surface (all
  options, especially A's "§8 not decided" write-authority gap).
- Real staff identities and real roster membership — genuinely out of
  scope for a mechanism decision; this is Item 6's already-closed cohort-
  selection question applied to real people, gated separately on `EV-J`.

These are named as decision inputs the Project Owner may want before
choosing, not facts this packet gathers.

---

## 8. Security / governance guardrails

| Guardrail | Status |
|---|---|
| Canonical user identity must remain tied to JWT `sub` UUID | `CANONICAL` / `LOCAL_IMPLEMENTATION` — enforced today by `JwksUserVerifier`/`UserPrincipal`; any future mechanism's `PROPOSED_TARGET_SEMANTICS` (prep doc §5) requires an answer traceable to this same canonical key |
| No self-enrollment | `CANONICAL` (`DEFERRED_EXTERNAL_GATES.md` §4.1 category B/J) — reaffirmed, not re-decided |
| No self-approval | `CANONICAL` (same) — reaffirmed; see §10 below for the specific, still-open Project-Owner-as-candidate case |
| One authoritative source for staff identity at a time | `INFERENCE_ONLY` — not verbatim stated as a rule, but follows directly from `StaffCohortPort`'s single-method contract and the "one authoritative writer" discipline this codebase applies elsewhere (§M35); labeled inferred, not canonical |
| No client-controlled field may silently grant staff authority | `LOCAL_IMPLEMENTATION` — `StaffCohortPort` javadoc: "never accepts or trusts a client-supplied claim"; `role`/`email` are parsed but structurally unused for authorization (§3–§4 above) |
| Revocation must be independently enforceable | `ACCEPTED_GOVERNANCE` (prep doc §14) — semantics only, no mechanism chosen |
| Audit trail must identify who changed staff standing and when | `ACCEPTED_GOVERNANCE` (prep doc §11 proposed schema shape: `added_by`/`added_at`/`revoked_by`/`revoked_at`) — a shape, not an implementation |
| Staff identity ≠ cohort approval | `ACCEPTED_GOVERNANCE` — this packet's own §2 table; distinguished throughout the Item 6 lineage (`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §7's own header: "NOT Policy Item 6 — open technical/provider decision") |
| Staff identity ≠ operational approver role | `ACCEPTED_GOVERNANCE` — the Item 6 operational approver (`CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`) is a governance role over cohort *approval*, never itself a staff-identity mechanism or a cohort member by default |
| Authentication ≠ staff authorization | `LOCAL_IMPLEMENTATION` — confirmed in §3–§4: a valid, authenticated `UserPrincipal` carries no staff signal usable for authorization |

---

## 9. Item 6 relationship — closed, not reopened

```
ITEM6_POLICY_DECISION:   MADE
ITEM6_APPROVED:          YES
ITEM6_RESOLVED:          YES
POLICIES_APPROVED:       2 / 8
POLICIES_RESOLVED:       2 / 8
```

Unchanged, unaffected, not touched by this packet. Staff identity mechanism
selection is explicitly downstream of Item 6 (`STAGE6_POLICY_APPROVAL_DOSSIERS.md`
§6 `DEPENDENCIES`) and does not regress, reopen, or re-evaluate any part of
Item 6's now-closed decision.

---

## 10. Project Owner cohort intent — unaffected, not solved here

```
PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER:   YES
SELF_APPROVAL:                               PROHIBITED
SELF_MEMBERSHIP_APPROVAL:                    NOT_PERFORMED
SELF_APPROVAL_EXCEPTION_PATH:                UNDEFINED
```

Selecting a staff identity mechanism does **not** automatically solve the
Project Owner's own future self-membership-approval path. Whichever
mechanism is eventually chosen, the same open question remains: if the
Project Owner (the current Item 6 operational approver) is later actually
considered for cohort membership, who approves that specific case? This
packet does not solve it, and no mechanism choice by itself resolves it —
the gap is about *who approves a specific person's case*, not about *how
membership is technically checked*.

---

## 11. Item 4 — unaffected

```
ITEM4_STATUS:   NOT_READY
ITEM4_EFFECT:   NONE
```

Preparing (or even eventually selecting) a staff identity mechanism
supplies neither factor of Item 4's formula (`approved cohort size ×
expected command frequency`, `DEFERRED_EXTERNAL_GATES.md` §5 row 4). Item 4
remains dependent on later real-cohort facts.

---

## 12. EV-B / EV-J — unaffected

```
EV-B Prerequisite:  EV-A PASS
EV-J Prerequisite:  EV-B PASS; Policy Decision item 6 (§4) resolved

EV_B:                          NOT_COLLECTED
EV_J:                          NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:  NOT_AUTHORIZED
```

The "Policy Decision item 6 (§4) resolved" clause of `EV-J`'s two-part
prerequisite is already satisfied (Item 6 is `RESOLVED`, `ae43a54`) — this
was already true before this packet and is not affected by it. The `EV-B`
clause remains unsatisfied. This packet does not collect, simulate, or
authorize collection of either. A staff identity mechanism *selection*
(not performed here) would still not itself constitute `EV-B` — `EV-B` is
the real, externally-certified evidence that the chosen mechanism's
adapter behaves correctly (`DEFERRED_EXTERNAL_GATES.md` §4.1 category B;
`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` `EV-B` entry).

---

## 13. Project Owner decision template — blank

```
DECISION_ACTOR:                              PROJECT_OWNER

SELECTED_STAFF_IDENTITY_MECHANISM:           <BLANK>
AUTHORITATIVE_IDENTITY_SOURCE:               <BLANK>
CANONICAL_USER_BINDING:                      <BLANK>
STAFF_STANDING_WRITE_AUTHORITY:              <BLANK>
STAFF_STANDING_REVOCATION_MECHANISM:         <BLANK>
AUDIT_TRAIL_MECHANISM:                       <BLANK>
SELF_ENROLLMENT_GUARDRAIL_ACKNOWLEDGED:      <BLANK>
SELF_APPROVAL_GUARDRAIL_ACKNOWLEDGED:        <BLANK>

OWNER_DECISION_STATEMENT:                    <BLANK>
OWNER_DECISION_TIMESTAMP:                    <BLANK>
```

No field above is pre-filled, defaulted, or biased toward any option.
`SELECTED_STAFF_IDENTITY_MECHANISM`, if completed, must reference one of
Options A–E (§5) or an owner-authored equivalent (Option E's own open
definition) — none is pre-selected here.

---

## 14. What this packet does not authorize

This packet does **not**:

- select a staff identity mechanism;
- implement any mechanism;
- mutate any schema;
- mutate any auth-provider configuration;
- mutate any JWT claim;
- create a real staff roster;
- create cohort membership;
- approve the Project Owner's (or anyone's) cohort membership;
- define an alternate self-approval path;
- collect `EV-B`;
- collect `EV-J`;
- authorize external evidence collection;
- authorize a real Stage-6 staff canary;
- authorize a production cutover;
- authorize a writer switch;
- advance Account Lifecycle M8 beyond `LEGACY_AUTHORITY`.

---

## 15. Current policy roster state (reference only — not mutated by this packet)

```
POLICIES_APPROVED:   2 / 8   (Item 5 + Item 6)
POLICIES_RESOLVED:   2 / 8   (Item 5 + Item 6)

Item 1: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 2: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 3: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 4: NOT_READY / APPROVED NO / RESOLVED NO
Item 5: FORMAL_NOT_APPLICABLE / APPROVED YES / RESOLVED YES
Item 6: SINGLE_NAMED_APPROVER / CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME / APPROVED YES / RESOLVED YES
Item 7: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 8: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
```

`STAGE6_POLICY_APPROVAL_DOSSIERS.md` is **not** modified by this packet —
this section is a reference snapshot, not a mutation.

### Low ledger (reference, unchanged)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

### Non-ledger observations (reference, unchanged, 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

---

## 16. External / production boundaries — preserved exactly

```
EXTERNAL_EVIDENCE_COLLECTION:          NOT_AUTHORIZED
EV_B:                                  NOT_COLLECTED
EV_J:                                  NOT_COLLECTED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:   NOT_AUTHORIZED
PRODUCTION_CUTOVER:                    NOT_AUTHORIZED
WRITER_SWITCH:                         NONE
ACCOUNT_LIFECYCLE_M8:                  LEGACY_AUTHORITY
targetProvisioned:                     false
EXTERNAL_CERTIFIED:                    NO / DEFERRED
TARGET_AUTHORITY:                      NOT_AUTHORIZED
LEGACY_READ_ONLY:                      NOT_AUTHORIZED
LEGACY_RETIRED:                        NOT_AUTHORIZED

MERGE:                                 NOT_AUTHORIZED
PUSH:                                  NOT_AUTHORIZED
```

---

## 17. Source provenance

| Artifact | Role |
|---|---|
| `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` | Primary source for the candidate-mechanism comparison (§4), `StaffCohortPort` semantics (§5), revocation model (§14), roster schema shape (§11) — re-verified byte-identical this round, not modified |
| `services/spring-platform/platform-foundation/.../JwksUserVerifier.java`, `UserPrincipal.java` | Live code verification of `AUTHENTICATION_AUTHORITY`, `CANONICAL_USER_ID`, `ROLE_CLAIM_AUTHORITY` |
| `services/spring-platform/platform-account/.../StaffCohortPort.java`, `StaffMembershipDecision.java`, `InMemoryStaffCohortPort.java` | Live code verification of `CURRENT_STAFF_IDENTITY_SOURCE` (absent), `CURRENT_OPERATIONAL_ADMISSION_SOURCE` |
| `services/spring-platform/platform-app/.../AuthProbeController.java` | Live code verification of `STAFF_CLAIM_AUTHORITY` (absent) and `role`'s diagnostic-only usage |
| `docs/architecture/DEFERRED_EXTERNAL_GATES.md` §4.1 categories B/J, §5 row 6 | Canonical no-self-enrollment/no-self-approval/named-approval-authority requirements |
| `docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6, §7 | Current Item 6 closed state; staff-identity-mechanism track separation |
| `docs/observability/STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`, `..._ACTUAL_APPROVER_..._DECISION_RECORD.md`, `..._FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` | Item 6 closure provenance; Project Owner cohort-intent/self-approval state |

`docs/architecture/DEFERRED_EXTERNAL_GATES.md`,
`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`, the three Item 6 decision
records, canonical architecture docs, and source code are **not** modified
by this packet.
