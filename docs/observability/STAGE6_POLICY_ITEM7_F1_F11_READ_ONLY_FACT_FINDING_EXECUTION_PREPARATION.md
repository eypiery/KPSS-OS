```
DOCUMENT_TYPE: STAGE6_POLICY7_F1_F11_READ_ONLY_FACT_FINDING_EXECUTION_PREPARATION
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL
POLICY_ITEM: 7
SOURCE_ACCEPTED_HEAD: 9a0c17417115740ffd5d4ff41b15e620559c71a6
TECHNICAL_EXECUTOR: CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTOR_SCOPE: THIS_POLICY7_EXECUTION_ROUND_ONLY
EXECUTION_AUTHORIZATION: AUTHORIZED
EXECUTION_PREPARATION: PREPARED
EXECUTION_SESSION_STARTED: NO
EXECUTION_START_AUTHORIZATION: NOT_GRANTED_IN_THIS_ROUND
```

# Stage 6 — Policy Item 7 — F1–F11 Read-Only Fact-Finding — Execution Preparation

## §0. Authority and scope

This document prepares — it does not perform — the F1–F11 read-only
fact-finding execution already authorized in
`STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_PROJECT_
OWNER_EXECUTION_AUTHORIZATION_DECISION_RECORD.md` (commit `632dc624`) and
whose executor was named in
`STAGE6_POLICY_ITEM7_TECHNICAL_EXECUTOR_IDENTIFICATION_AND_EXECUTION_SESSION_
PREPARATION_DECISION_RECORD.md` (commit `9a0c174`). No external system is
contacted, no credential is obtained or used, no F1–F11 fact is collected,
and no execution session is started by this round.

This document is operational readiness paperwork, not a second
authorization. `EXECUTION_START_AUTHORIZATION: NOT_GRANTED_IN_THIS_ROUND`
means exactly that: a further, separate act — supplying (or interactively
establishing) real least-privilege access, at a time when its scope can be
checked against what is written here — is still required before any fact is
collected. This document does not lower that bar and does not pre-commit the
named executor to proceeding once that access appears; §7 below states that
explicitly.

## §1. Accepted lineage

```
OVERALL_LINEAGE_HEAD (accepted):                    9a0c17417115740ffd5d4ff41b15e620559c71a6
POLICY7_EXECUTOR_SELECTION_HEAD:                    9a0c17417115740ffd5d4ff41b15e620559c71a6 (PASS/ACCEPTED)
POLICY7_EXECUTION_AUTHORIZATION_DECISION_HEAD:      632dc6248a6398b3e3b5825c83a0f5192e5b3fd0 (PASS/ACCEPTED)
MAIN (untouched):                                   2922cadccd248176e8a39d4c8d8c642f8aedadb7
TECHNICAL_EXECUTOR:                                 CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTOR_SCOPE:                                     THIS_POLICY7_EXECUTION_ROUND_ONLY
EXECUTION_AUTHORIZATION:                            AUTHORIZED
EXECUTION_PREPARATION:                              PREPARED
EXECUTION_SESSION_STARTED:                          NO
EXECUTION_START_AUTHORIZATION:                      NOT_GRANTED_IN_THIS_ROUND
POLICY7_MECHANISM_SELECTION:                        UNRESOLVED
EV_H:                                               BLOCKED
ACCOUNT_LIFECYCLE_M8:                               LEGACY_AUTHORITY
```

## §2. Per-system execution-readiness profiles

Drawn without modification from the accepted authorization decision record's
§5/§9/§10 matrices — nothing added, nothing re-scoped.

| SYS | System | Facts | Readiness state | Blocking gap |
|---|---|---|---|---|
| SYS-1 | Supabase project console | F1, F2, F5 | NOT_READY | No confirmed least-privilege viewer session established yet |
| SYS-2 | Supabase-hosted Postgres (metadata only) | F3, F4, F6(DB), F7(DB) | NOT_READY | No confirmed metadata-only DB role/session established yet |
| SYS-3 | Deployment/serverless/cron inventory | F8, F9, F10 | NOT_READY | No confirmed read-only console/session established yet |
| SYS-4 | Vendor public documentation / support | F1, F2, F5, F6 | READY | No credential required; public/existing access only |
| SYS-5 | Internal operational documentation | F7, F10 | READY_IF_DOCUMENT_EXISTS | Depends on whether a relevant internal runbook exists in-repo; none has been confirmed to exist beyond the already-read canonical/observability set |

`NOT_READY` here means only that no session has been established — it is
not a statement that access is unavailable, denied, or that a credential
should now be sought. Establishing readiness for SYS-1/2/3 is exactly the
"further separate act" §0 refers to, and is out of scope for this
preparation round.

## §3. Expected authentication classes

```
SYS-1: interactive human session (Supabase dashboard login) OR a scoped
       read-only access token, if Supabase supports one — which of the two
       applies is UNKNOWN and unconfirmed by any canonical source read
       across this Policy7 chain.
SYS-2: reachable either via an already-authenticated Supabase SQL Editor
       session (inheriting SYS-1's session) or a dedicated metadata-only
       Postgres role/password — UNKNOWN which applies until checked.
SYS-3: interactive human console session (e.g. Vercel dashboard login) or a
       scoped read-only deployment-viewer token — UNKNOWN which applies.
SYS-4: none beyond existing public/support access.
SYS-5: existing internal document-viewer access already held.
```

Where marked `UNKNOWN`, this document leaves it `UNKNOWN` rather than
guessing — the accepted authorization record's credential model (§7)
already established this and this round does not resolve it.

## §4. Least-privilege requirements

Unchanged from the accepted authorization decision record §5/§10:

```
SYS-1: Supabase project viewer (read-only) — no Owner/Admin/write/billing role
SYS-2: Postgres metadata-only role — catalog access scoped to
       information_schema / pg_catalog / pg_roles / pg_proc; no auth.users
       row grant
SYS-3: Deployment-inventory viewer (read-only console role)
SYS-4: none beyond existing public/support access
SYS-5: existing internal document-viewer access
```

If a provider offers no role narrower than one of the prohibited tiers
(Owner/Admin/write/billing/deployment-management/user-management/
secret-management) for a required read, this is a STOP (§7) and
`BLOCKED_SCOPE` for the affected fact(s) — never an acceptance of the
broader role.

## §5. Credential-class status (no secret values)

```
CRED-1 (SYS-1 viewer session):       STATUS: NOT_ESTABLISHED   SECRET_VALUE_HELD: NO
CRED-2 (SYS-2 metadata-only role):   STATUS: NOT_ESTABLISHED   SECRET_VALUE_HELD: NO
CRED-3 (SYS-3 viewer session):       STATUS: NOT_ESTABLISHED   SECRET_VALUE_HELD: NO
CRED-4 (SYS-4 none required):        STATUS: NOT_APPLICABLE    SECRET_VALUE_HELD: NO
CRED-5 (SYS-5 existing access):      STATUS: ALREADY_HELD (pre-existing, non-secret) SECRET_VALUE_HELD: NO
```

```
MUST_NOT_BE_RETAINED_IN_EVIDENCE: YES
MUST_NOT_BE_COMMITTED:            YES
MUST_NOT_BE_LOGGED:               YES
```

No credential value of any class is obtained, requested, or referenced by
this document beyond its class, purpose, and current (non-)establishment
status.

## §6. Human-interactive-auth requirements

```
HUMAN_INTERACTIVE_AUTHENTICATION_MODEL: POSSIBLE_IF_REQUIRED_AND_WITHIN_APPROVED_CEILING
```

If SYS-1 and/or SYS-3 require an interactive human login (rather than a
portable read-only token), the Project Owner would authenticate personally;
the named executor would then operate only inside the resulting bounded
read-only session, never holding the underlying account credential itself.
This document does not decide whether that will be necessary — it depends on
what SYS-1/SYS-3 actually offer, which is unconfirmed (§3).

## §7. Session-start preconditions

All of the following must hold before any future round may begin actual
F1–F11 collection. This is a precondition checklist, not a request for
approval to skip any item:

```
1. The specific credential/access being used for each system is confirmed,
   at that time, to be no broader than §4's least-privilege ceiling.
2. The Project Owner (or the interactive session they establish) is the
   source of that access — the named executor does not independently seek,
   request, or provision credentials.
3. No secret value will be exposed to, logged by, or retained by the
   executor during the session.
4. The executor re-confirms, at session start, that nothing about the
   accepted ceiling (this document, and the two decision records preceding
   it) has been superseded or contradicted by a newer canonical source.
5. The Project Owner is aware the session is about to start and has not
   revoked authorization.
```

Item 4 exists because this preparation round cannot itself guarantee that
no later, contradicting governance round has been recorded between now and
whenever execution actually happens — the executor must check freshness at
that time, not rely solely on this document.

## §8. Fail-closed BLOCKED_PERMISSION / BLOCKED_SCOPE outcomes

Carried forward unaltered from the accepted authorization decision record
§8/§16 (technical-executor-selection round) and the certified runbook:

```
BLOCKED_PERMISSION — required access is unavailable within the approved
  ceiling (e.g. only an Owner/Admin role exists, or service_role would be
  required). The affected fact is marked BLOCKED_PERMISSION and left there;
  no substitute or more-privileged source is used instead.

BLOCKED_SCOPE — a required action would exceed the approved F1–F11 /
  SYS-1..SYS-5 scope (e.g. a fact outside F1–F11 becomes reachable, or a
  system outside SYS-1..SYS-5 would need to be contacted). The action is not
  taken; the fact is marked BLOCKED_SCOPE.

Neither outcome triggers escalation of privilege, substitution of source,
or expansion of scope. Both are terminal for the affected fact under the
current authorization.
```

## §9. Future evidence template

The schema a future execution round would populate per collected fact —
unchanged from the certified F1–F11 runbook's evidence package schema, no
instance of it populated here:

```
FACT_ID:
COLLECTION_TIMESTAMP:
SOURCE_SYSTEM:            (SYS-1..SYS-5)
SOURCE_SURFACE:
ACCESS_CLASS:
IDENTIFIER/OBJECT_NAME:
OBSERVED_METADATA:
REDACTED_FIELDS:
VERIFICATION_METHOD:
CROSS_CHECK:
FACT_STATUS:              (NOT_COLLECTED | VERIFIED | INCONCLUSIVE | CONFLICTING | BLOCKED_PERMISSION | BLOCKED_SCOPE)
AUDITOR_NOTES:
```

Redaction before retention (unchanged): no tokens, passwords, secret values,
private keys, JWTs, connection strings, real user emails/names/UUIDs.

## §10. Authorization vs execution distinction

```
EXECUTION_AUTHORIZATION:              AUTHORIZED
EXECUTION_PREPARATION:                PREPARED
EXECUTION_SESSION_STARTED:            NO
EXECUTION_START_AUTHORIZATION:        NOT_GRANTED_IN_THIS_ROUND
EXTERNAL_FACT_FINDING_EXECUTED:       NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED:   NO
PRODUCTION_DATABASE_ACCESS_PERFORMED: NO
PRODUCTION_CREDENTIALS_USED:          NO
PRODUCTION_METADATA_COLLECTED:        NO
REAL_USER_DATA_ACCESSED:              NO
SECRET_VALUES_CAPTURED:               NO
```

## §11. Policy7 / EV-H / production boundary

```
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
POLICY7_APPROVED:               NO
POLICY7_RESOLVED:               NO
EV_H:                           BLOCKED
EV_H_BLOCKER:                   POLICY7_MECHANISM_UNRESOLVED
WRITER_SWITCH:                  NONE
ACCOUNT_LIFECYCLE_M8:           LEGACY_AUTHORITY
TARGET_AUTHORITY:               NOT_AUTHORIZED
```

Execution-readiness preparation does not resolve Policy Item 7, does not
authorize EV-H, and does not change production wiring or M8 lifecycle
authority.

## §12. Policy counts

```
POLICIES_APPROVED: 2 / 8
POLICIES_RESOLVED: 2 / 8
ITEM4_STATUS:       NOT_READY
```

Unchanged.

## §13. Historical Low ledger / non-ledger observations / candidate-specific Low

Preserved exactly, unaltered, as in every prior Policy7 record in this
chain:

```
HISTORICAL_LOW_LEDGER_COUNT: 5   (OPEN 3: W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING,
                                   W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING,
                                   W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS;
                                   CLOSED 2: W2_D_CANARY_GAP_PREMATURE_RECOVERY,
                                   W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS)
NON_LEDGER_COUNT: 6
CANDIDATE_SPECIFIC_LOW: STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT — OPEN_NON_BLOCKING
```

## §14. Next safe action

Execution readiness is now documented, but SYS-1/SYS-2/SYS-3 remain
`NOT_READY` (§2) — no session has been established, and this round does not
establish one. The next safe category is establishing that session for one
system at a time, starting with whichever system the Project Owner actually
wants to begin with, rather than a single combined "start everything" step:

```
NEXT_ACTION: STAGE6_POLICY_ITEM7_SYS_1_SESSION_ESTABLISHMENT_AND_F1_F2_F5_COLLECTION
             (or the Project Owner's chosen starting system)
```

That round is the first one in this entire Policy7 chain that would involve
actual external contact. It must, at minimum: name the exact real
credential/access being used at that time, confirm it against §4's ceiling,
and get the Project Owner's direct, present confirmation that they intend
that specific access to be used right now — not inferred from this or any
prior document in the chain.
