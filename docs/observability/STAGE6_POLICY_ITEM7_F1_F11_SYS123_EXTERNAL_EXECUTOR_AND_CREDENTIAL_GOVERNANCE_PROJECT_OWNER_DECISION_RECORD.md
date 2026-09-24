```
DOCUMENT_TYPE: POLICY7_F1_F11_SYS123_EXTERNAL_EXECUTOR_AND_CREDENTIAL_GOVERNANCE_PROJECT_OWNER_DECISION_RECORD
CATEGORY_STATUS: NON_CANONICAL_GOVERNANCE_DECISION_RECORD
ARTIFACT_AUTHORITY: PROJECT_OWNER_DECISION_RECORD
SOURCE_ACCEPTED_HEAD: ed79fc9e3e0233036a03a9671e9a95d3ad8bf0af
PROJECT_OWNER_A_TO_D_DECISION: MADE
PROJECT_OWNER_EXTERNAL_EXECUTOR_MODEL_DECISION: MADE
SELECTED_EXTERNAL_EXECUTOR_MODEL: HUMAN_INTERACTIVE_SESSION_WITH_AI_OBSERVATION_ONLY
PROJECT_OWNER_CONCRETE_EXTERNAL_EXECUTOR_DECISION: MADE
SELECTED_EXTERNAL_EXECUTOR: CURRENT_PROJECT_OWNER_HOLDER_AS_HUMAN_OPERATOR
PROJECT_OWNER_CREDENTIAL_OWNERSHIP_MODEL_DECISION: MADE
SELECTED_CREDENTIAL_OWNERSHIP_MODEL: HUMAN_HELD_CREDENTIAL_WITH_NON_SECRET_AI_HANDOFF
PROJECT_OWNER_CREDENTIAL_PROVISIONER_DECISION: MADE
SELECTED_CREDENTIAL_PROVISIONER: SYSTEM_SPECIFIC_AUTHORIZED_OPERATOR
SESSION_START_DECISION: NOT_MADE
SESSION_START_CURRENT_ELIGIBILITY: NOT_ELIGIBLE_YET
SESSION_START_AUTHORIZED: NO
SYS1_ACCESS_READY: NOT_ESTABLISHED
SYS2_ACCESS_READY: NOT_ESTABLISHED
SYS3_ACCESS_READY: NOT_ESTABLISHED
CREDENTIAL_PROVISIONING_STATUS: NOT_PERFORMED
EXTERNAL_EXECUTION_SESSION_STARTED: NO
FACT_COLLECTION_PERFORMED: NO
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H: BLOCKED
ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY
```

# Stage 6 — Policy Item 7 — F1–F11 — SYS-1/2/3 External Executor and Credential Governance — Project Owner Decision Record

## §0. Scope / authority

This document records the Project Owner's four currently-eligible A–D
decisions from `ed79fc9e`'s ballot. Its authority is
`PROJECT_OWNER_DECISION_RECORD`. It authorizes a governance *model* only —
no external system is contacted, no credential is provisioned or used, no
readiness evidence is collected, no session starts, and no F1–F11 fact is
collected by this round.

**Provenance note**, consistent with every prior decision in this chain:
the quoted decision text was self-asserted inside the pasted instruction.
It was independently confirmed by direct question-and-answer with the
Project Owner in the operating session before this file was written.

## §1. Accepted lineage

```
OVERALL_LINEAGE_HEAD (accepted):                        ed79fc9e3e0233036a03a9671e9a95d3ad8bf0af
EXECUTOR_CREDENTIAL_GOVERNANCE_PREPARATION_HEAD:        ed79fc9e3e0233036a03a9671e9a95d3ad8bf0af (PASS/ACCEPTED)
SYS123_ACCESS_DECISION_RECORD_HEAD:                     ccaaaba8c25a64d6b5d978cde090e11148b1a4b1 (PASS/ACCEPTED — Option H)
MAIN (untouched):                                       2922cadccd248176e8a39d4c8d8c642f8aedadb7
```

## §2. Direct Project Owner A–D decision

```
A: A5 — HUMAN_INTERACTIVE_SESSION_WITH_AI_OBSERVATION_ONLY
B: CURRENT_PROJECT_OWNER_HOLDER_AS_HUMAN_OPERATOR
C: C5 — HUMAN_HELD_CREDENTIAL_WITH_NON_SECRET_AI_HANDOFF
D: SYSTEM_SPECIFIC_AUTHORIZED_OPERATOR
```

Session-start authorization was explicitly withheld and remains deferred
(§14).

## §3. Decision A — external executor model

```
PROJECT_OWNER_EXTERNAL_EXECUTOR_MODEL_DECISION: MADE
SELECTED_EXTERNAL_EXECUTOR_MODEL:                HUMAN_INTERACTIVE_SESSION_WITH_AI_OBSERVATION_ONLY
MODEL_OPTION:                                     A5
```

Meaning: the human controls authentication and navigation; the AI receives
only non-secret evidence/result material; the AI does not independently
authenticate or initiate a provider session; the human remains the
interactive external operator; all work stays bounded by the approved
read-only/non-secret ceilings (§10). This is not session-start authorization,
readiness establishment, credential provisioning, fact-collection
authorization, or mutation authority.

## §4. Decision B — concrete external executor

```
PROJECT_OWNER_CONCRETE_EXTERNAL_EXECUTOR_DECISION: MADE
SELECTED_EXTERNAL_EXECUTOR:                         CURRENT_PROJECT_OWNER_HOLDER_AS_HUMAN_OPERATOR
```

This identifies the current Project Owner holder as the human external
operator for this Policy7 evidence-access model — a role designation, not a
personal name.

```
EXECUTOR_SUCCESSOR_INHERITANCE:                            NOT_ESTABLISHED
OWNERSHIP_TRANSFER_AUTO_REAUTHORIZES_EXTERNAL_EXECUTOR:    NO
```

No accepted source establishes automatic succession of this technical role
on a future Project Owner change — Project Owner final-policy authority and
the external-executor technical role remain distinct concepts even while
held by the same person today.

## §5. Decision C — credential ownership model

```
PROJECT_OWNER_CREDENTIAL_OWNERSHIP_MODEL_DECISION: MADE
SELECTED_CREDENTIAL_OWNERSHIP_MODEL:                HUMAN_HELD_CREDENTIAL_WITH_NON_SECRET_AI_HANDOFF
MODEL_OPTION:                                        C5
```

Meaning: authentication material remains human-held; the AI does not
receive credential content; the AI may receive only approved non-secret
evidence/output; passwords, tokens, API keys, JWTs, session cookies, private
keys, and environment-variable values remain prohibited from prompt,
evidence, or repository capture regardless. This does not mean any
credential already exists, is provisioned, tested, or used, and does not
establish system access readiness or session-start authority.

## §6. Decision D — credential provisioner

```
PROJECT_OWNER_CREDENTIAL_PROVISIONER_DECISION: MADE
SELECTED_CREDENTIAL_PROVISIONER:                SYSTEM_SPECIFIC_AUTHORIZED_OPERATOR
```

Meaning: provisioning may be performed by an appropriately authorized
operator specific to the relevant system/provider. This does not itself
identify or authorize a concrete SYS-1/SYS-2/SYS-3 operator:

```
SYS1_CONCRETE_CREDENTIAL_PROVISIONER: NOT_ESTABLISHED
SYS2_CONCRETE_CREDENTIAL_PROVISIONER: NOT_ESTABLISHED
SYS3_CONCRETE_CREDENTIAL_PROVISIONER: NOT_ESTABLISHED
```

Given the human-operator model (§3/§4), the practical expectation is that
the Project Owner, already holding their own Supabase/Vercel account access,
is the natural concrete provisioner for each system — but this record does
not assert that as decided; it is a reasonable expectation the human
operator confirms in practice when they actually go do it, not a separate
Project-Owner policy vote this document manufactures.

## §7. Executor / owner / provisioner role separation

```
CREDENTIAL_OWNER:        the human Project Owner (§5 C5)
CREDENTIAL_PROVISIONER:  a system-specific authorized operator (§6) — in practice, expected to be the same human, per §6's note
EXECUTOR:                the human Project Owner, interactively (§3/§4) — the AI is never the executor of an external read under this model
```

## §8. Project Owner authority preservation

```
AUTHORITY_MODEL:      EXCLUSIVE_ROLE_BASED_AUTHORITY
SOLE_APPROVAL_ROLE:   PROJECT_OWNER
```

Exactly one final approval authority; no co-approval; no final-policy
delegation. The fact that the selected human executor is the current
Project Owner holder does not collapse policy authority and technical
external execution into one governance concept (§7).

## §9. Ownership-transfer / executor-successor semantics

Restated from §4: no accepted source in this repository establishes that a
future change in who holds the Project Owner role automatically transfers
this Decision B executor designation. A future role-holder change would
require this executor question to be revisited, not assumed.

## §10. Executor capability ceiling

Unchanged, and not weakened by A5/B/C5/D:

```
READ_ONLY
NON_SECRET
METADATA_ONLY where applicable
NO PROVIDER MUTATION
NO DATABASE MUTATION
NO DEPLOYMENT MUTATION
NO POLICY DECISION AUTHORITY
NO EV-H AUTHORITY
NO WRITER-SWITCH AUTHORITY
NO M8 AUTHORITY
NO REAL-USER DATA
NO STAFF-IDENTITY HARVESTING
NO service_role
NO superuser
NO Owner/Admin, unless separately justified and explicitly authorized
```

## §11. Fixed non-secret invariants

Not affected by this decision — apply regardless:

```
CREDENTIAL_VALUE_CAPTURE_ALLOWED:      NO
SESSION_STORAGE_ALLOWED:               NO
POST_SESSION_RETENTION_ALLOWED:        NO
SECRET_LOGGING_ALLOWED:                NO
SCREENSHOT_SECRET_CAPTURE_ALLOWED:     NO
PROMPT_SECRET_CAPTURE_ALLOWED:         NO
REPOSITORY_SECRET_STORAGE_ALLOWED:     NO
```

## §12. Fixed STOP triggers

Unchanged from `b9aeb774` §14 / `ed79fc9` §14, carried forward in full —
applies regardless of executor/credential model.

## §13. Technical readiness remains unestablished

```
SYS1_ACCESS_READY: NOT_ESTABLISHED
SYS2_ACCESS_READY: NOT_ESTABLISHED
SYS3_ACCESS_READY: NOT_ESTABLISHED
```

The A–D decisions establish governance model, not technical readiness.

## §14. Session-start remains deferred

```
DEFERRED_PROJECT_OWNER_DECISION:      SESSION_START_AUTHORIZATION
SESSION_START_DECISION:                NOT_MADE
SESSION_START_CURRENT_ELIGIBILITY:    NOT_ELIGIBLE_YET
SESSION_START_AUTHORIZED:              NO
EXTERNAL_EXECUTION_SESSION_STARTED:    NO
FIRST_EXTERNAL_EXECUTION_COMMAND_PERFORMED: NO
```

The Project Owner explicitly declined to authorize session start in this
round. Nothing in A–D implies session-start eligibility.

**Note on what the human-operator model changes about the next step.** Under
A5/C5, the party who would actually run future SYS-1/SYS-2/SYS-3 checks is
the Project Owner themselves, using access they already legitimately hold to
their own infrastructure — not the AI executor authenticating on their
behalf. This materially changes the shape of "session start": it is not a
question of authorizing an AI to log in, but of the Project Owner choosing
when to run a short set of read-only checks themselves and share the
non-secret results. §27 reflects this directly.

## §15. No credential / no execution state

```
CREDENTIAL_PROVISIONING_STATUS: NOT_PERFORMED
CREDENTIAL_USE_PERFORMED:       NO
SECRET_ACCESS_PERFORMED:        NO
NETWORK_ACCESS_PERFORMED:       NO
FACT_COLLECTION_PERFORMED:      NO
```

## §16. Policy6 non-inheritance

```
DECISION2_QUESTION_SCOPE:                    STAFF_IDENTITY_ALLOWLIST_WRITE_ONLY
WRITE2_OPERATIONAL_OBJECT:                   STAFF_ALLOWLIST_MUTATIONS
DECISION2_CROSS_POLICY_APPLICABILITY:        NONE
DECISION2_POLICY7_EXPLICIT_LINK:             NO
WRITE_TO_READONLY_EXECUTION_INHERITANCE:     NOT_ESTABLISHED
PROJECT_OWNER_NOT_DIRECT_EXECUTOR_SCOPE:     STAFF_IDENTITY_WRITE_SCOPED
DELEGATED_TECHNICAL_EXECUTION_GENERAL_MODEL: NOT_ESTABLISHED
```

This Policy7 decision stands on its own lineage.

## §17. F1–F11 preservation

No fact is collected, advanced, verified, or marked inconclusive by this
decision record.

## §18. Full-evaluation semantics

```
FULL_EVALUATION_SEMANTIC_MODEL:                  NOT_SOURCE_DEFINED
ALL_FACTS_VERIFIED_REQUIRED_FOR_FULL_EVALUATION: NO
OPTION_H_CAN_POLICY7_BE_FULLY_EVALUATED:         UNKNOWN
OPTION_H_CAN_ALL_F1_F11_BECOME_VERIFIED:         NO
```

## §19. SYS-5 scope

```
LOCAL_OPERATIONAL_RUNBOOK_FOUND:  NO
SYS5_ABSENCE_PROOF_SCOPE:         LOCAL_REPOSITORY_ONLY
```

## §20. Policy7

```
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
POLICY7_APPROVED:               NO
POLICY7_RESOLVED:               NO
POLICY7_DECISION_READINESS:     BLOCKED_BY_EXTERNAL_FACTS
```

## §21. EV-H

```
EV_H:          BLOCKED
EV_H_BLOCKER:  POLICY7_MECHANISM_UNRESOLVED
```

## §22. Policy counts

```
POLICIES_APPROVED: 2 / 8
POLICIES_RESOLVED: 2 / 8
ITEM4_STATUS:        NOT_READY
```

## §23. Production / M8

```
PRODUCTION_WIRING:                       ABSENT
WRITER_SWITCH:                           NONE
ACCOUNT_LIFECYCLE_M8:                    LEGACY_AUTHORITY
TARGET_AUTHORITY:                        NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:     NOT_AUTHORIZED
PRODUCTION_CUTOVER:                      NOT_AUTHORIZED
LEGACY_RETIREMENT:                       NOT_AUTHORIZED
```

## §24. Historical Low ledger

Preserved exactly, unaltered, total 5:

**OPEN (3):** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED (2):** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

## §25. Non-ledger observations

Preserved exactly, unaltered, total 6:

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

```
NON_LEDGER_COUNT: 6
```

## §26. Candidate-specific Low

```
STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
STATUS: OPEN_NON_BLOCKING
```

## §27. Next safe action

```
IMMEDIATE_NEXT_ACTION: STAGE6_POLICY_ITEM7_F1_F11_SYS123_EXTERNAL_EXECUTOR_AND_CREDENTIAL_GOVERNANCE_PROJECT_OWNER_DECISION_RECORD_AUDIT
```

Per the Project Owner's explicit direction to close out certified decisions
and reach topology evidence execution by the shortest safe path without
generating unnecessary further preparation layers: given the A5/C5 model
just recorded, the next step does not require another abstract
governance-preparation document. It requires the Project Owner — who
already holds their own least-privilege-capable access to their own
Supabase project and deployment console — to run a short, bounded set of
read-only checks personally and share the non-secret results for synthesis
into F1–F11. That concrete checklist is provided directly to the Project
Owner outside this document, in the same operating session, rather than as
a further preparation artifact.
