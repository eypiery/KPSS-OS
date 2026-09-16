# Stage-6 Policy Item 5 — Project Owner Decision Packet

**Document authority:** `SAFE_NON_CANONICAL`
**Purpose:** `OWNER_DECISION_PREPARATION_ONLY`

This document does not approve, resolve, or formally determine anything. It
packages the already-certified local evidence for **Policy Item 5** into the
single artifact a `PROJECT_OWNER` needs to make — or defer — the formal
decision. It supersedes nothing; it restates and organizes facts already
recorded in `DEFERRED_EXTERNAL_GATES.md` §5 row 5,
`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5, `STAGE6_LOCAL_DECISION_EVIDENCE.md`
§5, and `STAGE6_DOSSIER_READINESS_REASSESSMENT.md` §9/§15.

Prepared against accepted lineage head
`12169076e97b25ddfd7012804c8bdc6fe763aa12` (branch
`stage6-item6-chronology-remediation`, itself an ancestor of all 23
`stage6-*` preparation branches — verified with
`git merge-base --is-ancestor` for each branch tip during this round).

---

## 1. Canonical policy identity

| Field | Value |
|---|---|
| Policy item | 5 |
| Canonical label | Backlog / lag threshold, if applicable |
| Canonical source row | `DEFERRED_EXTERNAL_GATES.md` §5, row 5 |
| Canonical decision question (as recorded there) | Does a backlog/lag threshold apply to Stage 6 at all, and if so, what is it? |
| Governance scope | `Account Lifecycle` Stage-6 (`MIGRATION_ROADMAP.md` §M12.4, Stage 6 row: "authoritative for a staff-only cohort... admin suspend/reactivate flows... exit gate: canary clean") |

## 2. Current accepted readiness (unchanged by this document)

```
ITEM5_READINESS:                    LOCAL_DRAFT_READY
CURRENT_STAGE6_COMMAND_EXECUTION:   SYNCHRONOUS_ONLY
FORMAL_NOT_APPLICABLE_DETERMINATION: NOT MADE
ITEM5_POLICY_DECISION:              NOT MADE
ITEM5_APPROVED:                     NO
ITEM5_RESOLVED:                     NO
```

## 3. Accepted authority identity

```
AUTHORITY_MODEL:               EXCLUSIVE_ROLE_BASED_AUTHORITY
APPROVAL_ROLE:                 PROJECT_OWNER
SOLE_APPROVAL_AUTHORITY:       YES
CO_APPROVER:                   NONE
DEFAULT_DELEGATION:            NOT_ALLOWED
CURRENT_ROLE_HOLDER:           CURRENT_PROJECT_OWNER
APPROVAL_AUTHORITY_ESTABLISHED_AT: b76c58e2437d0b378df477d3924f5b1cf96572a8
```

Source: `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`. This packet does not
re-derive or re-argue that establishment; it treats it as accepted upstream
fact.

---

## 4. Fresh source verification performed this round (read-only)

Reproduced directly against the accepted-lineage worktree (commit
`1216907...`), not assumed from prior documents:

| # | Check | Method | Result |
|---|---|---|---|
| 1 | `Stage6AccountCommandService` exists as real `src/main/java` source | `git show <head>:services/spring-platform/platform-account/src/main/java/dev/kpssos/platform/account/stage6/Stage6AccountCommandService.java` | Exists. First added `7b321f0` (`feat(account): add stage-6 local canary preparation`). |
| 2 | `execute()` mutation call is synchronous, in-process, single call site | Direct read of the method body | `execute()` calls `standingRepository.applyTransition(...)` inline and returns/rethrows synchronously. No `Future`, no callback, no dispatch. |
| 3 | No async/scheduling/queue-consumer construct anywhere in the Stage-6 package | `git grep -nE "@Async\|CompletableFuture\|ExecutorService\|KafkaTemplate\|RabbitTemplate\|JmsTemplate\|AmqpTemplate\|MessageProducer\|WorkQueue\|platform_work_queue\|@EnableAsync" <head> -- .../account/stage6/` | Zero matches. |
| 4 | No messaging-client dependency anywhere in the repository's Maven build | `git grep -nE "kafka\|rabbitmq\|amqp\|jms\|spring-messaging\|spring-kafka\|spring-cloud-stream" <head> -- '*pom.xml'` | Zero matches in any `pom.xml`. |
| 5 | `platform_work_queue` primitive exists but is unreferenced by Stage-6 | Read `PostgresWorkQueue.java` (`platform-foundation`); grepped `stage6` package for any reference | Primitive is real (used by the unrelated M9.4 durable-work-queue capability); zero references from any Stage-6 class. |
| 6 | `AccountStandingRepository.applyTransition` is a single local transaction | Read `PostgresAccountStandingRepository.applyTransition` | Wraps one `TransactionTemplate.execute(...)` call around one JDBC statement invoking the `account_lifecycle.apply_standing_transition` SQL primitive. No multi-step or eventually-consistent write. |
| 7 | Stage-6 is not reachable from the production composition (context, not part of the Item 5 fact itself) | Read `Stage6NoProductionActivationTest` (ArchUnit) | Confirms no Spring stereotype/web annotation, no runner, no scheduled method anywhere in `dev.kpssos.platform.account.stage6`. |
| 8 | All 23 `stage6-*` branches are ancestors of the accepted head, not divergent candidates | `git merge-base --is-ancestor <branch> 1216907...` for each of the 23 branches | All 23 confirmed ancestors. Single linear lineage. |

**`ITEM5_TECHNICAL_FACT_REPRODUCTION: PASS`** — the accepted
`CURRENT_STAGE6_COMMAND_EXECUTION: SYNCHRONOUS_ONLY` finding is reproduced
against the actual source at the accepted head, not merely repeated from a
prior document.

---

## 5. Item 5 decision question (freshly derived, not assumed)

The canonical row's question ("Does a backlog/lag threshold apply to Stage 6
at all, and if so, what is it?") is a two-part question whose second half
(what the threshold *is*) has no evaluable content while no async element
exists — there is nothing to set a numeric threshold *on*. Collapsing it to
a single, answerable, owner-facing question without inventing content the
canonical row didn't put there:

> **Given that the current Stage-6 command execution model
> (`Stage6AccountCommandService`) is verified synchronous-only, with no
> async/event/queue mechanism anywhere in its call path or its module's
> dependency set, should Policy Item 5 ("Backlog / lag threshold, if
> applicable") be formally determined `NOT_APPLICABLE` to the current
> architecture — subject to mandatory revalidation the moment any of the
> listed technical triggers (§8 below) is introduced?**

This tracks the dossier's own "Path A / Path B" framing
(`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5) rather than replacing it: Path A =
the question above; Path B (an async design is adopted) is explicitly out of
scope for this packet because no such design exists to evaluate.

---

## 6. Decision options

### Option A — `FORMAL_NOT_APPLICABLE`
No backlog/lag threshold applies to the current synchronous-only Stage-6
command path, because no backlog can accumulate where there is no queue,
relay, or async boundary for work to sit in. This is the dossier's "Path A."

### Option B — `KEEP_UNRESOLVED`
Do not formally classify Item 5 yet. It stays `POLICY_DECISION_REQUIRED_BEFORE_REAL_CANARY`
/ `LOCAL_DRAFT_READY` indefinitely, pending further governance analysis or an
actual architecture change. Nothing about the current evidence forces a
decision now — `MIGRATION_ROADMAP.md` §M34 gates Stage 6 entry on cohort,
window, rejection, failure, and volume policy (Items 1–4), none of which
require Item 5 to resolve first (Item 5's own canonical row explicitly scopes
it to "before any asynchronous Stage-6 design requiring a backlog/lag policy
is approved").

### Option C — `OTHER_OWNER_SPECIFIED_DECISION`
The `PROJECT_OWNER` role is established as sole, non-delegable approval
authority with no canonical restriction on the shape of its policy
determinations (`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`). Nothing in
the canonical sources forbids the owner from recording a different
source-consistent determination — for example, a standing rule that Item 5
auto-reopens the instant any trigger in §8 fires (this exact idea is already
flagged, **non-authoritatively**, as an open `APPROVAL QUESTIONS` entry in
`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5: *"Should a standing trigger be
established... rather than leaving the item silently dormant?"*). This
option exists so the owner is not forced into a binary A/B choice the source
material doesn't actually impose. **No such alternative is drafted,
recommended, or ranked by this packet** — Option C is a placeholder for the
owner's own wording, not a suggestion.

No async-threshold value or async design is proposed under any option — none
exists to threshold.

---

## 7. Evidence matrix for Option A (`FORMAL_NOT_APPLICABLE`)

| Evidence | Classification | Basis |
|---|---|---|
| Stage-6 command execution is synchronous, in-process, single-call-site | `SOURCE_VERIFIED` | §4 rows 1–2, this round |
| No async/scheduling/queue-consumer construct in the Stage-6 package | `SOURCE_VERIFIED` | §4 row 3, this round (`git grep`, zero matches) |
| No messaging-client dependency anywhere in the Maven build | `SOURCE_VERIFIED` | §4 row 4, this round (`git grep` on every `pom.xml`, zero matches) |
| `platform_work_queue` exists but is unwired from Stage-6 | `SOURCE_VERIFIED` | §4 row 5, this round |
| `AccountStandingRepository.applyTransition` is one local transaction, not a multi-step/eventually-consistent flow | `SOURCE_VERIFIED` | §4 row 6, this round |
| Canonical "backlog/lag" signal family (`migration.queue.lag` / `migration.relay.lag`, §M38) presumes an async relay/queue boundary that Stage-6 does not have | `DERIVED` | Combines `MIGRATION_ROADMAP.md` §M38 (canonical metric catalog) with the source facts above — no canonical doc states this combination directly |
| Item 5's own canonical row already frames the current design as having "no backlog concept" | `CANONICAL` | `DEFERRED_EXTERNAL_GATES.md` §5 row 5, verbatim |
| Local dossier already certifies this as `LOCAL_DRAFT_READY` / draft-supportable for a future `NOT_APPLICABLE` | `ACCEPTED_NONCANONICAL` | `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5 — explicitly self-labeled non-canonical, traceability only |
| Whether the `PROJECT_OWNER` will in fact determine this `NOT_APPLICABLE` | `UNKNOWN` | Not decidable from source; this is precisely the decision being packaged |

No evidence row overstates absence beyond what was directly inspected this
round (§4) or what the canonical sources state verbatim.

---

## 8. Revalidation / reopen triggers

Carried forward from `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5's
`REVALIDATION TRIGGERS` field, re-verified against source this round rather
than merely copied:

- An `@Async`, executor, or queue-consumer construct appears anywhere in the
  Stage-6 command path (`dev.kpssos.platform.account.stage6..*`).
- A messaging-client dependency (Kafka, RabbitMQ, JMS, AMQP, Spring
  Cloud Stream, or equivalent) is added to `platform-account/pom.xml` or any
  `pom.xml` the Stage-6 module depends on.
- `platform_work_queue` (`PostgresWorkQueue` or an equivalent durable-work
  primitive) is wired into any Stage-6 class.
- `AccountStandingRepository.applyTransition` — or whatever replaces it —
  changes from a single local transaction into a multi-step or
  eventually-consistent write.
- Any other architecture change that creates measurable pending work or
  observable lag on the Stage-6 command path (general clause, so a
  mechanism not on this specific list still reopens the item — the trigger
  set is the *kind* of change, not only the named examples).

None of these trigger candidates were invented for this packet; all trace to
either direct source inspection (§4) or the existing dossier's own trigger
field.

**`ITEM5_REVALIDATION_TRIGGER_SET: FAITHFUL`** — every trigger is grounded in
source inspection or an existing accepted document; none is broader than
what those sources support, and the general closing clause is disclosed as
such rather than hidden inside the specific examples.

---

## 9. Risks / limitations — what a `NOT_APPLICABLE` determination would and would not mean

A formal `NOT_APPLICABLE` on Item 5, if the owner later chooses Option A,
would **only** mean: *no backlog/lag threshold value needs to be set for the
Stage-6 architecture as it exists right now.* It would explicitly **not**
mean:

- Async mechanisms can never be introduced into Stage-6 or Account
  Lifecycle. They can — doing so simply reopens Item 5 (§8).
- No future backlog/lag policy will ever be required. One will be required
  the moment Path B's precondition (an async design) exists.
- The Stage-6 canary is authorized. It is not — `REAL_STAGE6_PRODUCTION_STAFF_CANARY: NOT_AUTHORIZED`
  and `EXTERNAL_CERTIFIED: NO / DEFERRED` are both untouched by this packet
  and by any decision made from it.
- Policy Items 1–4, 6, 7, or 8 are resolved. Each has its own independent
  dossier and blocker chain (Item 4 depends on Item 6; Item 6 depends on
  external staff-roster evidence not yet collected; Item 7's mechanism is
  unselected).
- External evidence requirements for any other item are satisfied.
  `EXTERNAL_EVIDENCE_COLLECTION: NOT_AUTHORIZED` is unaffected.
- Production authority, writer fencing, or cutover posture changes in any
  way. `ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY`, `TARGET_AUTHORITY: NOT_AUTHORIZED`,
  `WRITER_SWITCH: NONE` are all untouched.

**False-confidence risk:** a `NOT_APPLICABLE` determination on a currently-true
fact ("no async element exists today") can be misread later as a permanent
architectural guarantee ("Stage-6 will never be async") rather than a
point-in-time classification that a trigger can invalidate. The §8 trigger
set exists specifically to prevent that misreading from surviving a future
architecture change unnoticed — but the trigger set only works if it is
actually checked before any async Stage-6 work is accepted. This packet
cannot enforce that; it can only record the obligation.

---

## 10. Owner decision section

*(Left for the `PROJECT_OWNER` to complete. Nothing below this line is
filled in by this document.)*

### 10.1 — Formal decision act template

```
DECISION_ACTOR:                        PROJECT_OWNER
CURRENT_ROLE_HOLDER:                   CURRENT_PROJECT_OWNER

DECISION:                              UNSET
DECISION_RATIONALE:                    UNSET
EFFECTIVE_POINT:                       UNSET
APPROVAL_TIMESTAMP:                    UNSET

POLICY_ITEM:                           5
POLICY_LABEL:                          Backlog / lag threshold, if applicable

PRE_DECISION_READINESS:                LOCAL_DRAFT_READY
POST_DECISION_READINESS:               UNSET
POLICY_RESOLUTION_STATUS:              UNSET
REVALIDATION_TRIGGER_SET_ACCEPTED:     UNSET
```

`DECISION` — if completed, must be one of: `FORMAL_NOT_APPLICABLE` |
`KEEP_UNRESOLVED` | an owner-authored alternative (Option C). No other value
in this template may be pre-filled, inferred, defaulted, or selected by an
implementer.

---

## 11. Post-decision consequence model (described, not executed)

### If the Project Owner selects Option A (`FORMAL_NOT_APPLICABLE`)

A **separate, explicitly authorized implementation round** would need to:

- Record the owner's decision, rationale, and timestamp in the formal
  decision act (§10.1) — actor and timestamp fields populated only by an
  authorized act, never inferred or backfilled by an implementer.
- Update Policy Item 5's decision/result fields in
  `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5 (`DOSSIER READINESS`,
  `DECISION RESULT`, `ITEM5_DOSSIER_STATUS` block).
- Update the approval actor / timestamp / evidence fields in the same
  dossier entry.
- Update Item 5's readiness/resolution status in whatever consolidated
  synthesis document tracks the 8-item roster
  (`STAGE6_CONSOLIDATED_POLICY_DOSSIER_READINESS_SYNTHESIS.md`) and the
  `POLICIES_APPROVED` / `POLICIES_RESOLVED` counters.
- Update `DEFERRED_EXTERNAL_GATES.md` §5 row 5's `STATUS` **only if**
  canonical governance rules require the Policy Decision Register itself to
  reflect resolved items — that determination belongs to the implementation
  round, not this packet.
- Preserve every architecture fact this packet relies on (§4) unchanged.
- Preserve the full §8 revalidation trigger set unchanged, and wire it
  somewhere it will actually be checked against future Stage-6 changes
  (per the §9 false-confidence risk) — this packet does not specify the
  mechanism.

None of this is performed here.

### If the Project Owner selects Option B (`KEEP_UNRESOLVED`)

Nothing changes. `ITEM5_READINESS` stays `LOCAL_DRAFT_READY`,
`ITEM5_POLICY_DECISION` stays `NOT MADE`, and no document listed above is
touched. The item remains available for reconsideration at any later time
without any further preparation work — the local evidence package (§4, §7)
does not expire or need to be redone unless a §8 trigger fires first, in
which case the entire Item 5 evidence package (not just the readiness label)
must be redone before any future decision.

### If the Project Owner selects Option C

Consequences depend entirely on the owner's own wording and are not
predictable from this packet. At minimum, the same documents listed under
Option A would need updating to reflect whatever determination was actually
recorded, by a separate authorized round.

---

## 12. Non-authorization boundaries

```
AI_PREPARES_PACKET:                    YES
AI_MAKES_DECISION:                     NO
PROJECT_OWNER_DECISION_REQUIRED:       YES
PROJECT_OWNER_DECISION_RECORDED:       NO

ITEM5_POLICY_DECISION:                 NOT MADE
ITEM5_APPROVED:                        NO
ITEM5_RESOLVED:                        NO
FORMAL_NOT_APPLICABLE:                 NOT DETERMINED

DOSSIER_MUTATION:                      NO
CANONICAL_DOC_MUTATION:                NO

POLICIES_APPROVED:                     0 / 8
POLICIES_RESOLVED:                     0 / 8

EXTERNAL_EVIDENCE_COLLECTION:          NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:   NOT_AUTHORIZED
PRODUCTION_CUTOVER:                    NOT_AUTHORIZED
ACCOUNT_LIFECYCLE_M8:                  LEGACY_AUTHORITY
EXTERNAL_CERTIFIED:                    NO / DEFERRED
TARGET_AUTHORITY:                      NOT_AUTHORIZED

MERGE:                                 NOT_AUTHORIZED
PUSH:                                  NOT_AUTHORIZED
```

This packet does not approve Item 5, mark it `NOT_APPLICABLE`, claim
`PROJECT_OWNER` approval, fill any approval actor or timestamp, sign any
decision, select a Policy Item 7 mechanism, collect external evidence,
authorize a canary, or authorize a cutover. The `PROJECT_OWNER` role is the
only decision authority; this document changes nothing about that.
