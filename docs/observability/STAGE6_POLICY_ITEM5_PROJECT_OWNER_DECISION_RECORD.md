# Stage-6 Policy Item 5 — Project Owner Formal Decision Record

```
DOCUMENT_TYPE:   FORMAL_PROJECT_OWNER_POLICY_DECISION_RECORD
```

This is **not** a preparation, proposal, dossier, reassessment, or synthesis
document. It records that an actual formal decision was made by the
`PROJECT_OWNER` role for Policy Item 5. It supersedes nothing else in the
Stage-6 governance lineage: it resolves exactly one item, on exactly one
architecture-conditional basis, and changes no other item's state.

**Explicit statement of what this is:** this is a **Project Owner governance
action**, recorded on the owner's explicit instruction. It is **not** an AI
policy selection, recommendation, or default. The implementer that wrote
this record did not choose `FORMAL_NOT_APPLICABLE` over `KEEP_UNRESOLVED` or
any owner-authored alternative — that choice was made by the `PROJECT_OWNER`
and communicated as an already-decided instruction to record, consistent
with the boundaries `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md`
§12 laid out in advance (`AI_MAKES_DECISION: NO`).

---

## 1. Identity

| Field | Value |
|---|---|
| POLICY_ITEM | 5 |
| POLICY_LABEL | Backlog / lag threshold, if applicable |
| Canonical source row | `DEFERRED_EXTERNAL_GATES.md` §5, row 5 |
| Canonical decision question | Does a backlog/lag threshold apply to Stage 6 at all, and if so, what is it? |
| Preceding preparation artifact | `docs/observability/STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md` (commit `bfa97eeb0942c37ac6965eabbe417ef03cbf0979`) — read in full before this record was written; not rewritten by this record |

## 2. Authority basis

```
DECISION_ACTOR:                 PROJECT_OWNER
CURRENT_ROLE_HOLDER:            CURRENT_PROJECT_OWNER
AUTHORITY_MODEL:                EXCLUSIVE_ROLE_BASED_AUTHORITY
SOLE_APPROVAL_AUTHORITY:        YES
CO_APPROVER:                    NONE
DEFAULT_DELEGATION:             NOT_ALLOWED
APPROVAL_AUTHORITY_ESTABLISHED: YES, at b76c58e2437d0b378df477d3924f5b1cf96572a8
```

Source: `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`. This
record does not re-establish or re-argue that authority; it exercises it,
for Policy Item 5 only.

## 3. Technical basis (reverified fresh against the accepted lineage this round)

```
STAGE6_IMPLEMENTATION_EXISTENCE:      REAL_SOURCE_IMPLEMENTATION
STAGE6_SERVICE_INTRODUCING_COMMIT:    7b321f0ae4da6dac5ec6a5c2a4eb31eeb8b0414a
CURRENT_STAGE6_COMMAND_EXECUTION:     SYNCHRONOUS_ONLY
STAGE6_RUNTIME_REACHABILITY:          COMPOSITION_ABSENT
PLATFORM_WORK_QUEUE_EXISTS:           YES (platform-foundation; unrelated M9.4 capability)
STAGE6_WORK_QUEUE_WIRING:             NONE
STAGE6_MESSAGING_DEPENDENCY:          NONE
ITEM5_TECHNICAL_FACT_REPRODUCTION:    PASS
```

Reverification method, this round, against worktree HEAD
`bfa97eeb0942c37ac6965eabbe417ef03cbf0979`:

- `git grep -nE "@Async|CompletableFuture|\bFuture\b|ExecutorService|Executor\b|Kafka|RabbitMQ|Rabbit|JMS|AMQP|spring-messaging|MessageProducer|WorkQueue|platform_work_queue|@EnableAsync|@Scheduled"` scoped to `services/spring-platform/platform-account/src/main/java/dev/kpssos/platform/account/stage6/` → **zero matches**.
- `git grep -nE "kafka|rabbitmq|amqp|jms|spring-messaging|spring-kafka|spring-cloud-stream"` scoped to every `pom.xml` in the tree → **zero matches**.
- `Stage6AccountCommandService.execute()` and `PostgresAccountStandingRepository.applyTransition` are unchanged since the decision packet round (`git diff` between `12169076e97b25ddfd7012804c8bdc6fe763aa12` and `bfa97eeb0942c37ac6965eabbe417ef03cbf0979` touches only the decision packet markdown file — no `src/main/java` change).

No source code was read as modified, and none was modified by this record.

## 4. Decision

```
DECISION:            FORMAL_NOT_APPLICABLE
POLICY_ITEM:         5
DETERMINED_AT:       2026-09-16T14:10:33+03:00  (2026-09-16T11:10:33Z)
```

**Decision semantics.** For the current accepted Stage-6 architecture,
Policy Item 5 — Backlog / lag threshold, if applicable — is formally
`NOT_APPLICABLE`, because the currently accepted Stage-6 command execution
path (`Stage6AccountCommandService`) is synchronous-only and contains no
applicable async/event/queue backlog or lag mechanism (§3). No backlog can
accumulate where there is no queue, relay, or async boundary for work to
wait in.

**This determination is architecture-conditional, not permanent.** It holds
only as long as the technical basis in §3 remains true. It is automatically
subject to reopening / revalidation — see §6 — the moment the architecture
changes in a way that creates measurable pending work, backlog, lag,
asynchronous execution, eventual consistency, queue processing, or
equivalent behavior. This decision does **not** prohibit a future
asynchronous Stage-6 architecture; it makes no statement about whether such
an architecture should ever be adopted.

**Why no numeric backlog/lag threshold is set here.** A backlog/lag
threshold is a bound on a measurable quantity — depth of a queue, age of the
oldest pending item, replication/relay lag. None of those quantities exist
today: there is no queue, no relay, and no async boundary in the Stage-6
command path to measure (§3). Setting a numeric value against a
non-existent measurement would not be a real threshold; it would be an
invented number with nothing to constrain. `NOT_APPLICABLE` is the accurate
determination precisely *because* there is nothing to threshold — not a
placeholder for a number that was simply not chosen yet. If a future design
introduces the missing mechanism, a real threshold becomes decidable against
real measurable quantities at that time, using the same evidence/
rejection-condition discipline already applied to Items 1–4
(`DEFERRED_EXTERNAL_GATES.md` §5).

## 5. Effective point

```
EFFECTIVE_FOR:   CURRENT_ACCEPTED_STAGE6_ARCHITECTURE
```

Canonical governance defines no commit- or version-pinned "effective point"
model for a policy decision (`DEFERRED_EXTERNAL_GATES.md` §5 has no such
column; `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` defines none either).
Rather than inventing one, this decision is scoped the way its own technical
basis is scoped: it is effective for as long as the current accepted
Stage-6 architecture (§3) remains true, and stops being effective — without
requiring a separate repeal act — the instant a §6 trigger fires. The
recording timestamp (§4, §7) is a separate fact from this scope and must not
be read as an expiry date.

## 6. Revalidation / reopen triggers

`REVALIDATION_TRIGGER_SET_ACCEPTED: YES` — the certified trigger set from
`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5 / `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md`
§8 is adopted unchanged, not expanded or narrowed:

1. `@Async` / asynchronous execution introduced into the Stage-6 command path.
2. `Executor` / `ExecutorService` / future-based command processing introduced.
3. A queue producer or consumer introduced.
4. A messaging client / broker introduced (Kafka, RabbitMQ, JMS, AMQP, Spring Cloud Stream, or equivalent).
5. `platform_work_queue` or an equivalent durable-work primitive wired into any Stage-6 class.
6. Event-driven command processing introduced into the Stage-6 path.
7. `AccountStandingRepository.applyTransition`, or its replacement, changes from a single local synchronous transaction into a multi-step or eventually-consistent write.
8. Any other architecture change that creates measurable backlog, pending work, or lag on the Stage-6 command path (general clause — the trigger is the *kind* of change, not only the seven named examples).

```
ITEM5_REOPEN_ON_TRIGGER: REQUIRED
```

Any of the above reopens Item 5, invalidates the `SYNCHRONOUS_ONLY` finding
in §3, and returns Item 5 to `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY`
until re-evaluated. This record does not, and cannot, mechanically enforce
that check — a future round touching the Stage-6 command path is
responsible for checking against this trigger set before proceeding.

## 7. Decision recording timestamp

```
DECISION_RECORDED_AT: 2026-09-16T14:10:33+03:00  (UTC: 2026-09-16T11:10:33Z)
```

Captured from the local system clock at the time this record was written,
offset-aware, not backdated, not invented. No canonical document defines a
separate `APPROVAL_TIMESTAMP` distinct from the decision-recording
timestamp for this governance lineage (`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`'s
own authority-establishment record uses a single commit-anchored timestamp
model the same way); this record therefore uses the one recorded timestamp
above consistently everywhere it appears (§4, §7, and the mirrored value in
`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5).

## 8. Post-decision state (repository-faithful, no invented vocabulary)

```
ITEM5_PRE_DECISION_READINESS:      LOCAL_DRAFT_READY   (historical, preserved unchanged)
POLICY_RESOLUTION_STATUS:          RESOLVED
ITEM5_POLICY_DECISION:             FORMAL_NOT_APPLICABLE
ITEM5_APPROVED:                    YES
ITEM5_RESOLVED:                    YES
FORMAL_NOT_APPLICABLE:             DETERMINED
```

`ITEM5_PRE_DECISION_READINESS` and `POLICY_RESOLUTION_STATUS` are kept as
two distinct fields deliberately: the first describes the evidence-readiness
state as of the preparation round that produced
`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md` (unchanged,
historical), and the second describes the outcome of the separate governance
act recorded here. Neither label was invented for this record — both trace
to the packet's own §10.1 template, which is the nearest existing
repository-defined vocabulary for this distinction; no new readiness token
(e.g. `RESOLVED_READY`, `NOT_APPLICABLE_READY`, `COMPLETE`, `PASS`) is
introduced.

## 9. Policy roster impact

```
POLICIES_APPROVED:   1 / 8   (Item 5 only)
POLICIES_RESOLVED:   1 / 8   (Item 5 only)
```

Items 1, 2, 3, 6, 7, 8 remain `NEEDS_EXTERNAL_EVIDENCE` /
`APPROVED: NO` / `RESOLVED: NO`, unchanged. Item 4 remains `NOT_READY`
(blocked on Item 6) / `APPROVED: NO` / `RESOLVED: NO`, unchanged. This
record does not evaluate, select, or advance any of them.

## 10. Non-authorization boundaries

```
AI_PREPARES_RECORD:                    YES
AI_MAKES_DECISION:                     NO   (decision was the PROJECT_OWNER's; this round records it)
DECISION_ACTOR:                        PROJECT_OWNER
PROJECT_OWNER_DECISION_RECORDED:       YES

EXTERNAL_EVIDENCE_COLLECTION:          NOT_AUTHORIZED
STAFF_IDENTITY_SELECTION:              UNRESOLVED
REAL_STAFF_ROSTER:                     NOT_CREATED
APPROVED_STAFF_COHORT:                 NOT_SELECTED
POLICY7_MECHANISM_SELECTION:           UNRESOLVED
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

This record resolves Policy Item 5 alone. It does not select a Policy Item 7
mechanism, select an Item 6 cohort, create a staff roster, collect external
evidence, authorize a canary, authorize a cutover, authorize a writer
switch, or advance the Account Lifecycle M8 state in any way.

## 11. Source provenance

| Artifact | Role |
|---|---|
| `docs/observability/STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md` (`bfa97eeb0942c37ac6965eabbe417ef03cbf0979`) | Preceding preparation artifact — evidence, options, and blank decision template this record fills in. Not rewritten. |
| `docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5 | Active dossier — updated alongside this record to mirror the same decision (see that file's diff in this same commit). |
| `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` | Authority basis (§2 above). |
| `docs/architecture/DEFERRED_EXTERNAL_GATES.md` §5, row 5 | Canonical policy catalog row this decision resolves. Left unchanged by this record — see below. |
| This round's fresh `git grep` reverification (§3) | Technical basis, reproduced directly rather than assumed from any prior document. |

**`docs/architecture/DEFERRED_EXTERNAL_GATES.md` was deliberately left
unchanged.** Its §5 table has no per-row resolution-status column — its
columns are `Decision`, `Why it matters`, `Evidence that should inform it`,
`Canonical Approval Owner`, `Suggested coordination role`, and `When it must
be decided`; none of them is a mutable "current decision result" cell. The
document's own stated purpose is to catalog which decisions are needed
("this register records each one so it cannot be silently skipped,
invented, or forgotten... No numeric value is assigned by this document"),
not to track live resolution state — that role belongs to
`STAGE6_POLICY_APPROVAL_DOSSIERS.md` (§10 there already draws exactly this
distinction between the canonical "8-item register" and the "evidence
readiness" / decision-tracking layer). Row 5's own text remains accurate
description of the conditional policy regardless of whether it has since
been decided. No canonical rule requires this register to be edited to
record a resolution; editing it here would be a speculative canonical edit,
which this round is instructed not to make.
