# Wave 2 — Stage 6 Policy Approval Dossiers (`W2-EXT-STAGE6-CANARY`)

**Header field key (clarified in the item-5 remediation round — read this
before the table):** the first three rows below (`DOCUMENT_STATUS`,
`DOCUMENT_AUTHORITY`, `DOCUMENT-LEVEL APPROVAL`) describe **this document's
own** canonical standing — they state that this dossier, as a document, is
not canonical and grants no approval by itself. They do **not** mean no
policy decision exists. The next two rows (`POLICIES APPROVED`,
`POLICIES RESOLVED`) are a **separate, per-policy** count of actual
`PROJECT_OWNER` governance acts recorded elsewhere (in dedicated decision
records) and merely mirrored here. A `DOCUMENT-LEVEL APPROVAL: NOT GRANTED`
row does **not** negate a `POLICIES APPROVED: 2 / 8` row two lines below it
— they answer different questions ("does this document grant approval?" vs.
"how many of the 8 policy items have a recorded owner decision?").

| Field | Value |
|---|---|
| **DOCUMENT_STATUS** (this document's own standing) | **DRAFT / PREPARATION ONLY / NON-CANONICAL** — unchanged; this dossier is not, and does not become, a canonical document by recording Item 5's decision. |
| **DOCUMENT_AUTHORITY** (this document's own standing) | **NONE** — this dossier itself has no canonical/approval authority. Per-policy approval authority is `PROJECT_OWNER` (role, established `b76c58e2437d0b378df477d3924f5b1cf96572a8`); the authority-bearing governance act for any resolved item is that item's own decision record, not this dossier. |
| **DOCUMENT-LEVEL APPROVAL** (this document's own standing) | **NOT GRANTED** — no one has approved *this document* as canonical, and it does not grant approval merely by existing. This is independent of, and does not negate, the per-policy `POLICIES APPROVED` count immediately below. |
| **POLICIES APPROVED** (per-policy count, mirrored from decision records) | **2 / 8** — Item 5: `FORMAL_NOT_APPLICABLE`, `PROJECT_OWNER`, `OWNER_DECISION_RECORDED_AT` 2026-09-16T14:31:42+03:00 — see `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` §2A/§7 for the authorization provenance and the (superseded) failed-candidate timestamp. Item 6: `SINGLE_NAMED_APPROVER` / `CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`, `PROJECT_OWNER`, `OWNER_DECISION_RECORDED_AT` 2026-09-17T19:54:15+03:00 — see `STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`. |
| **POLICIES RESOLVED** (per-policy count, mirrored from decision records) | **2 / 8** (Item 5 + Item 6; Items 1–4, 7–8 unchanged) |
| **APPROVAL OWNER** | **`PROJECT_OWNER`** (role-based, exclusive; established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`; previously `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`) |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT AUTHORIZED** |
| **SOURCE PROPOSAL PACK** | `e97fad9556d89670e809239037813c325714fc22` (`docs/observability/STAGE6_POLICY_DECISION_PROPOSALS.md`) |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).
It is not listed in that README's canonical Documents table. This remains
true after Item 5's decision was recorded — recording a decision in a
dedicated decision record, and mirroring its result here for traceability,
does not make this dossier canonical.

**What this document answers:** *"What exact information, evidence, review
material, unresolved questions, and approval fields must be ready before a
future legitimate approver can make each Policy Decision?"*

**What this document does NOT answer, for the 7 items still undecided
(Items 1–4, 6–8):** *"What is the approved value?"* No dossier section below,
for those 7 items, states a proposed numeric value, a chosen mechanism, or a
selected provider. Where the source proposal pack drafted a structural
(non-numeric) observation, that observation is referenced here as **existing
local analysis**, not repeated as a new recommendation. **Item 5 is the one
exception, narrowly:** it now records an actual `PROJECT_OWNER` decision
(`FORMAL_NOT_APPLICABLE`) — not a numeric value, not a mechanism, not a
provider selection, and not a recommendation made by this dossier or by any
AI — see §5 below and `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md`.
This narrow exception does not imply any other item is decided, and does not
change this document's own non-canonical status.

**Companion of:** `docs/observability/STAGE6_POLICY_DECISION_PROPOSALS.md`
(the decision alternatives/trade-offs/risks layer) and
`docs/architecture/DEFERRED_EXTERNAL_GATES.md` §5 / the runbook §4 (the
canonical 8-item register itself). This document adds a fourth, still
subordinate layer: **evidence readiness**, not decision content.

---

## 0. Evidence classification scheme (applies to every dossier below)

Every evidence input cited in a dossier is tagged with exactly one of:

| Tag | Meaning |
|---|---|
| `LOCAL_EXISTING` | Already present in the repository today (a test class, a canonical document section, an accepted local technique). |
| `LOCAL_DERIVABLE` | Not written down yet, but computable/producible from local, zero-cost, non-hosted work (e.g. a formal write-up of an already-reasoned structural point). |
| `EXTERNAL_PREEXECUTION_REQUIRED` | Needs a real hosted, non-authoritative target environment (the class of evidence `EV-A`…`EV-J` describe) but not live Stage-6 traffic specifically. |
| `LIVE_STAGE6_REQUIRED` | Can only be produced by Stage 6 actually running (`DEFERRED_EXTERNAL_GATES.md` §4.2 territory — collected only after separate authorization, never by this document). |
| `POLICY_JUDGMENT_REQUIRED` | No amount of evidence alone resolves this — it is a value judgment a human approver must make. |
| `APPROVAL_AUTHORITY_REQUIRED` | Blocked purely on `APPROVAL_AUTHORITY_ESTABLISHED` (§10 below) existing, independent of any further evidence. |

---

## 1. Policy Item 1 dossier — Clean-window duration

| Field | Value |
|---|---|
| POLICY ITEM | 1 — Clean-window duration |
| CANONICAL DECISION QUESTION | What is the clean-window duration for the `DEFERRED_EXTERNAL_GATES.md` §4.3 exit evaluation? |
| CURRENT STATE | DRAFTED / NOT APPROVED / NOT RESOLVED |
| WHY APPROVAL IS NEEDED | §M34's exit gate ("a sustained clean window") has no meaning without a bound; an unbounded or mis-set bound risks either a false-clean read or an indefinitely delayed later wave. |
| CANONICAL SOURCE REFERENCES | `DEFERRED_EXTERNAL_GATES.md` §5 row 1; runbook §4 row 1; `MIGRATION_ROADMAP.md` §M34 ("shadow comparison window completed... duration = runbook decision"); proposal pack §1. |
| AVAILABLE LOCAL EVIDENCE | The canonical rejection condition text itself (`LOCAL_EXISTING`); the proposal pack's structural comparison of fixed / volume-based / hybrid alternatives (`LOCAL_EXISTING`, already drafted). |
| EVIDENCE THAT DOES NOT YET EXIST | A formal write-up translating the structural hybrid observation into a decision-ready recommendation memo (`LOCAL_DERIVABLE` — could be drafted locally, still not a decision). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | Comparable Wave-0/Wave-1 shadow-comparison windows, once produced (`LOCAL_DERIVABLE` if produced by local/zero-cost work per §M8.1's `DEV_READY` model — not confirmed to exist yet); real observed traffic volume at a deployed, non-authoritative target environment (`EXTERNAL_PREEXECUTION_REQUIRED` — needs `EV-A`'s deployed target). |
| DECISION ALTERNATIVES | (a) fixed calendar duration; (b) volume-based duration (ends once Item 4's floor is met); (c) hybrid (whichever is longer). No value chosen for any. |
| DRAFT ANALYSIS | Proposal pack §1 already drafted the structural point that alternative (c) is the only one that cannot, by construction, satisfy the canonical rejection condition without also satisfying Item 4's floor. This is existing local analysis, referenced here, not restated as a new preference. |
| RISK COMPARISON | (a) false-clean read on thin traffic; (b) unbounded wait if the volume floor is never reached; (c) added specification complexity only. |
| REJECTION CONDITIONS | A duration that could plausibly complete with near-zero traffic (must pair with Item 4). |
| DEPENDENCIES | Item 4 (explicit pairing in the rejection condition); Item 8 (shares an evidence base, per §5 row 8). |
| DOWNSTREAM EV PACKAGES | None directly. Gates the `DEFERRED_EXTERNAL_GATES.md` §4.3 exit evaluation, which is post-entry, not a pre-execution `EV` item. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | Which of the three alternatives to adopt; how the alternative interacts with whatever Item 4 floor is eventually approved; whether Wave-0/1 comparable-window data must be waited for or is not required for this specific gate. |
| APPROVAL QUESTIONS | Is a calendar-only duration acceptable given the canonical rejection condition, or must a volume component be present? Should Items 1 and 8 be decided in the same review pass? |
| INDEPENDENT REVIEW QUESTIONS | Does the recorded decision record actually name a duration and rationale (not just a placeholder)? Was the reviewer someone other than whoever proposed the value? |
| REVALIDATION TRIGGERS | A change to the approved cohort size (Item 6) or its expected command frequency (feeds Item 4, which this item pairs with); a change to the target environment. |
| CURRENT BLOCKERS | No real target-environment traffic data exists; Item 4 is unresolved. (`APPROVAL_AUTHORITY_ESTABLISHED` is now `YES` — `PROJECT_OWNER`, established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — this no longer blocks the item; the evidence gap above does.) |
| APPROVAL FIELDS | Approval actor: **EMPTY**. Approval timestamp: **EMPTY**. Approval authority evidence: **NOT YET AVAILABLE**. Independent reviewer: **EMPTY**. Reviewer result: **NOT YET AVAILABLE**. |
| DOSSIER READINESS | `NEEDS_EXTERNAL_EVIDENCE` |
| DECISION RESULT | NOT YET AVAILABLE |

---

## 2. Policy Item 2 dossier — Maximum rejection threshold

| Field | Value |
|---|---|
| POLICY ITEM | 2 — Maximum rejection threshold |
| CANONICAL DECISION QUESTION | What is the maximum rejection rate/threshold the Stage-6 canary should tolerate before halting? |
| CURRENT STATE | DRAFTED / NOT APPROVED / NOT RESOLVED |
| WHY APPROVAL IS NEEDED | Separates ordinary noise from a signal the canary should halt on; the wrong setting either masks a real defect or false-halts on ordinary noise. |
| CANONICAL SOURCE REFERENCES | `DEFERRED_EXTERNAL_GATES.md` §5 row 2; runbook §4 row 2; runbook `EV-C` verification matrix (C1–C11); proposal pack §2. |
| AVAILABLE LOCAL EVIDENCE | The local `Stage5FailClosedValidationIT` / `Stage6FailClosedIT` rejection-reason taxonomy (`LOCAL_EXISTING`); the `EV-C` matrix's enumeration of distinct rejection scenarios and their expected outcomes (`LOCAL_EXISTING`). |
| EVIDENCE THAT DOES NOT YET EXIST | A formal mapping from each `EV-C` scenario (C1–C11) to "expected noise" vs. "real defect" category, if a category-scoped model is pursued (`LOCAL_DERIVABLE`). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | Real observed rejection rate at real volume against the deployed target (`EXTERNAL_PREEXECUTION_REQUIRED` for the pre-entry portion; `LIVE_STAGE6_REQUIRED` for any live-canary-observed rate used to validate the threshold in practice). |
| DECISION ALTERNATIVES | (a) a flat rate; (b) a rate scoped per rejection-reason category. No value chosen. |
| DRAFT ANALYSIS | Proposal pack §2 already noted, as existing local analysis, that the `EV-C` matrix's distinct causes (ambiguity, timeout, outage, malformed response, rate limit) could support a category-scoped model — offered as a consideration only. |
| RISK COMPARISON | Too loose → masks a real defect; too tight → false halts on ordinary noise (applies to both alternatives if miscalibrated). |
| REJECTION CONDITIONS | A threshold that would never trigger given the approved cohort's expected volume. |
| DEPENDENCIES | Indirectly related to Item 6 (cohort size shapes "expected volume") — not a hard canonical dependency the way Item 4 → Item 6 is. |
| DOWNSTREAM EV PACKAGES | None directly named as a prerequisite. Required before `READY_FOR_EXTERNAL_AUDIT` (runbook §5) and before any live canary window. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | Whether to adopt flat or category-scoped; if category-scoped, which `EV-C` scenarios group together; the actual rate value(s). |
| APPROVAL QUESTIONS | Does a category-scoped model add more operational value than its bookkeeping cost, at the expected cohort scale? |
| INDEPENDENT REVIEW QUESTIONS | Was the chosen rate checked against the rejection-reason taxonomy for a threshold that "would never trigger" (the canonical rejection condition)? |
| REVALIDATION TRIGGERS | A change to the `EV-C` verification matrix or its scenarios; a change to the approved cohort size. |
| CURRENT BLOCKERS | No real-volume rejection-rate data exists. (`APPROVAL_AUTHORITY_ESTABLISHED` is now `YES` — `PROJECT_OWNER`, established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — this no longer blocks the item; the evidence gap above does.) |
| APPROVAL FIELDS | Approval actor: **EMPTY**. Approval timestamp: **EMPTY**. Approval authority evidence: **NOT YET AVAILABLE**. Independent reviewer: **EMPTY**. Reviewer result: **NOT YET AVAILABLE**. |
| DOSSIER READINESS | `NEEDS_EXTERNAL_EVIDENCE` |
| DECISION RESULT | NOT YET AVAILABLE |

---

## 3. Policy Item 3 dossier — Maximum failure threshold

| Field | Value |
|---|---|
| POLICY ITEM | 3 — Maximum failure threshold |
| CANONICAL DECISION QUESTION | What is the maximum failure rate the Stage-6 canary should tolerate before halting, and by what method is it evaluated? |
| CURRENT STATE | DRAFTED / NOT APPROVED / NOT RESOLVED |
| WHY APPROVAL IS NEEDED | Distinguishes a transient blip from a genuine defect that should stop admissions. |
| CANONICAL SOURCE REFERENCES | `DEFERRED_EXTERNAL_GATES.md` §5 row 3; runbook §4 row 3; `PLATFORM_ARCHITECTURE.md` §O35/§O36 (SLO tiers/targets), §O39 (burn-rate alerting method, LOCKED); proposal pack §3. |
| AVAILABLE LOCAL EVIDENCE | A fresh read of `PLATFORM_ARCHITECTURE.md` §O36 (this task and the prior one both confirm rows 1–12 name no Account Lifecycle / Stage-6 SLO row) (`LOCAL_EXISTING`); §O39's explicit platform-wide lock on the multi-window, multi-burn-rate **methodology** (not its numbers) (`LOCAL_EXISTING`). |
| EVIDENCE THAT DOES NOT YET EXIST | A written methodology-adoption memo formally proposing the §O39 method (not numbers) for Account Lifecycle, for the approver's review (`LOCAL_DERIVABLE`). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | Real observed failure rate at real volume (`EXTERNAL_PREEXECUTION_REQUIRED` pre-entry / `LIVE_STAGE6_REQUIRED` for live-canary validation); the specific burn multipliers and window sizes are explicitly "operational tuning" per §O39, i.e. `POLICY_JUDGMENT_REQUIRED` once real data exists. |
| DECISION ALTERNATIVES | (a) a flat rate; (b) a burn-rate-style multi-window approach (§O39 method only). No numbers chosen for either. |
| DRAFT ANALYSIS | Proposal pack §3 already drafted, as existing local analysis (MEDIUM confidence there), that adopting the already-locked §O39 **method** (not its numbers) is structurally consistent with the rest of the platform's alerting posture. This is referenced, not re-decided, here. |
| RISK COMPARISON | Same class as Item 2 — too loose masks a defect, too tight false-halts on noise, for either method if miscalibrated. |
| REJECTION CONDITIONS | Same class as Item 2 (a threshold that would never trigger given expected volume). |
| DEPENDENCIES | None stated canonically beyond sharing an evidence class with Item 2. |
| DOWNSTREAM EV PACKAGES | None directly named. Required before `READY_FOR_EXTERNAL_AUDIT` and before any live canary window. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | Whether to adopt the §O39 method for this gate; the actual burn multipliers/window sizes/flat-rate value, once real failure-rate data exists. |
| APPROVAL QUESTIONS | Should Account Lifecycle Stage-6 get an explicit §O36 tier row of its own in a future ADR, rather than an ad-hoc gate-scoped rule? (Observation only — this document does not propose that ADR.) |
| INDEPENDENT REVIEW QUESTIONS | Was the chosen method/threshold checked against the confirmed absence of an existing §O36 tier row for Account Lifecycle, so the rationale is not silently borrowing an inapplicable tier's numbers? |
| REVALIDATION TRIGGERS | A future ADR adding an Account Lifecycle §O36 tier row; a change to §O39's method itself. |
| CURRENT BLOCKERS | No real-volume failure-rate data exists; the burn multipliers/window sizes (if the §O39 method is adopted) are unset. (`APPROVAL_AUTHORITY_ESTABLISHED` is now `YES` — `PROJECT_OWNER`, established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — this no longer blocks the item; the evidence gaps above do.) |
| APPROVAL FIELDS | Approval actor: **EMPTY**. Approval timestamp: **EMPTY**. Approval authority evidence: **NOT YET AVAILABLE**. Independent reviewer: **EMPTY**. Reviewer result: **NOT YET AVAILABLE**. |
| DOSSIER READINESS | `NEEDS_EXTERNAL_EVIDENCE` |
| DECISION RESULT | NOT YET AVAILABLE |

---

## 4. Policy Item 4 dossier — Minimum meaningful command/event volume

| Field | Value |
|---|---|
| POLICY ITEM | 4 — Minimum meaningful command/event volume |
| CANONICAL DECISION QUESTION | What is the minimum command/event volume a Stage-6 canary window must observe before it can be read as "clean"? |
| CURRENT STATE | DRAFTED / NOT APPROVED / NOT RESOLVED |
| WHY APPROVAL IS NEEDED | Directly closes the observability gap named by the open Low `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — without a floor, a near-zero-traffic window would trivially satisfy the §4.3 exit gate's zero-tolerance bullets without proving anything. |
| CANONICAL SOURCE REFERENCES | `DEFERRED_EXTERNAL_GATES.md` §5 row 4, §4.3 exit-gate structure; runbook §4 row 4; proposal pack §4. |
| AVAILABLE LOCAL EVIDENCE | The canonical framing that a near-zero-traffic window "must NOT be read as clean" (`LOCAL_EXISTING`, `DEFERRED_EXTERNAL_GATES.md` §4.3). |
| EVIDENCE THAT DOES NOT YET EXIST | The approved cohort size (Item 6 must resolve first) — previously tagged `APPROVAL_AUTHORITY_REQUIRED` (transitively via Item 6); now that `APPROVAL_AUTHORITY_ESTABLISHED: YES` (`PROJECT_OWNER`), Item 6's own remaining gap is external/organizational evidence (a governance-model choice and a real roster — `EXTERNAL_PREEXECUTION_REQUIRED`, transitively via Item 6, re-tagged this round), not a missing approver; expected command frequency for that cohort, which itself needs either historical analogue data or a first-principles estimate (`LOCAL_DERIVABLE` once Item 6's cohort size is known, otherwise blocked). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | Real observed command/event volume at real deployed scale, to validate whatever floor is chosen (`LIVE_STAGE6_REQUIRED` — this is inherently circular with the decision itself, since the floor must be set *before* the window that would produce this data). |
| DECISION ALTERNATIVES | (a) a fixed minimum command count; (b) a minimum-active-cohort-member-fraction. No value chosen. |
| DRAFT ANALYSIS | Proposal pack §4 already drafted, as existing local analysis (LOW confidence), that alternative (b) scales automatically with whatever cohort size Item 6 approves, avoiding a stale fixed count. Referenced, not re-decided. |
| RISK COMPARISON | (a) miscalibration if the cohort-size assumption is wrong; (b) cannot be evaluated in practice until Item 6 resolves. |
| REJECTION CONDITIONS | A volume floor of zero or near-zero. |
| DEPENDENCIES | **Item 6 (explicit, canonical)** — the evidence-inputs column names the approved cohort size directly. Paired with Item 1 (its rejection condition names Item 4 explicitly). |
| DOWNSTREAM EV PACKAGES | None directly named as a prerequisite. It is the precondition for the `DEFERRED_EXTERNAL_GATES.md` §4.3 exit evaluation being meaningful at all. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | The approved cohort size and structure (from Item 6); which alternative to adopt; the actual count/fraction value. |
| APPROVAL QUESTIONS | Should this decision be deferred until Item 6 is resolved, or can a provisional floor be set now and revalidated once Item 6 resolves? |
| INDEPENDENT REVIEW QUESTIONS | Does the chosen floor, applied to the actual approved cohort size, produce a volume that is not "near-zero" by construction? |
| REVALIDATION TRIGGERS | Any change to the approved cohort size (Item 6) or membership; a change to expected command frequency assumptions. |
| CURRENT BLOCKERS | Item 6 is unresolved (hard blocker — this item's core evidence input does not exist without it; Item 6's own remaining gap is now external/organizational evidence, not a missing approver — see Item 6's dossier, §6). (`APPROVAL_AUTHORITY_ESTABLISHED` is now `YES` — `PROJECT_OWNER`, established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — this no longer independently blocks the item.) |
| APPROVAL FIELDS | Approval actor: **EMPTY**. Approval timestamp: **EMPTY**. Approval authority evidence: **NOT YET AVAILABLE**. Independent reviewer: **EMPTY**. Reviewer result: **NOT YET AVAILABLE**. |
| DOSSIER READINESS | `NOT_READY` (blocked upstream on Item 6) |
| DECISION RESULT | NOT YET AVAILABLE |

---

## 5. Policy Item 5 dossier — Backlog / lag threshold (conditional)

| Field | Value |
|---|---|
| POLICY ITEM | 5 — Backlog/lag threshold, if applicable |
| CANONICAL DECISION QUESTION | Does a backlog/lag threshold apply to Stage 6 at all, and if so, what is it? |
| CURRENT STATE | **RESOLVED — `FORMAL_NOT_APPLICABLE`** (decided by `PROJECT_OWNER`, 2026-09-16T14:31:42+03:00; see `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md`). Architecture-conditional: automatically reopens on any REVALIDATION TRIGGERS event below. |
| WHY APPROVAL IS NEEDED | Only relevant if a future Stage-6 design reintroduces an async/event-fed element; the current `Stage6AccountCommandService` design is synchronous-command-only and has no backlog concept. |
| CANONICAL SOURCE REFERENCES | `DEFERRED_EXTERNAL_GATES.md` §5 row 5; runbook §4 row 5; proposal pack §5. |
| NON-CANONICAL SUPPORTING EVIDENCE (traceability only — not an approval authority) | `STAGE6_LOCAL_DECISION_EVIDENCE.md` §5 (`e1b2ba49e18fca3b23c527a8c1718eb5fe31eded`) — certified source/dependency/schema inspection of the execution model; `STAGE6_DOSSIER_READINESS_REASSESSMENT.md` §9/§15 (`4e6b56e9df5aa1861e93b067f5702ccb92b4239a`) — certified reassessment recommending this readiness update. Neither document is canonical architecture; neither changes the decision state below. |
| AVAILABLE LOCAL EVIDENCE | `CURRENT_STAGE6_COMMAND_EXECUTION_MODEL: SYNCHRONOUS_ONLY` (`LOCAL_EXISTING_VERIFIED`) — certified via direct inspection of `Stage6AccountCommandService.execute()` (fully synchronous, in-process, single-transaction; no `@Async`/`CompletableFuture`/event publish/queue enqueue), a repository-wide search of `platform-account/src/main/java` for async/scheduling/queue-consumer constructs (zero matches), `platform-account/pom.xml`'s dependency list (no messaging client), and `AccountStandingRepository.applyTransition` (a single local CAS transaction with no backlog/lag concept). The reusable `platform_work_queue` primitive exists elsewhere in the repository (`platform-foundation`) but has zero references from any Stage-6 class. |
| EVIDENCE THAT DOES NOT YET EXIST *(historical — true as of the preparation round; superseded, see next sentence)* | **As of the preparation round** that produced `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md`: Path A's local technical investigation was `LOCAL_DERIVED_COMPLETE` and a draft `NOT_APPLICABLE` rationale was locally draft-supportable, with the remaining gap being `POLICY_JUDGMENT_REQUIRED` — the established authority had not yet exercised it. **That gap is now closed**: the `PROJECT_OWNER` has exercised that authority — see `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` §2A for the authorization act and §4 for the decision itself. **Path B (async introduced) remains unchanged and current**: the async design itself still does not exist; no evidence can be gathered about a design that has not been proposed. |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | **Path B only, current:** real observed backlog/lag data from whatever async mechanism is eventually designed (`LIVE_STAGE6_REQUIRED`, contingent on a design that does not exist today). Not applicable to Path A, which is now decided. |
| DECISION ALTERNATIVES | Path A: formal `NOT_APPLICABLE`. Path B: a backlog/lag threshold, using the same evidence/rejection-condition discipline as Items 1–4. **Path A has now been chosen** by the `PROJECT_OWNER` (`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md`) — this row is retained to show what the alternatives were, not to imply the choice is still open. |
| DRAFT ANALYSIS *(historical — describes the preparation-round state; the decision itself is recorded elsewhere, see next sentence)* | Proposal pack §5 explicitly declined to mark `NOT_APPLICABLE` at that time, per instruction that it required a future, separate, formally recorded decision even though the design was already synchronous. `STAGE6_LOCAL_DECISION_EVIDENCE.md` re-grounded that same non-closure in fresh, direct source/dependency/schema inspection rather than architectural description alone, and `STAGE6_DOSSIER_READINESS_REASSESSMENT.md` certified the resulting local evidence package as draft-supportable for a future `NOT_APPLICABLE` determination. **That non-closure has since ended**: a `NOT_APPLICABLE` classification, approval, and resolution have now been made — not by this dossier, but by the `PROJECT_OWNER`'s explicit decision act, recorded in `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md`. |
| RISK COMPARISON | Path A: none while synchronous. Path B: a design change adopted without ever making this decision — the canonical rejection condition itself. |
| REJECTION CONDITIONS | A design change is adopted without ever making this decision. |
| DEPENDENCIES | Depends entirely on a future, separate architectural decision (whether Stage-6 gains an async element) that this document has no basis to anticipate. |
| DOWNSTREAM EV PACKAGES | None. Conditional and currently inapplicable to the accepted synchronous design. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | **Path A: PROVIDED — no longer outstanding.** The confirmation this row asked for (that the synchronous design was expected to remain so, sufficient to formally record `NOT_APPLICABLE`) was supplied by the `PROJECT_OWNER`'s explicit decision act (`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` §2A). **Path B, still outstanding:** the async design itself, once proposed elsewhere. |
| APPROVAL QUESTIONS | **Answered.** This asked whether a standing trigger should be established rather than leaving the item silently dormant. Yes — the REVALIDATION TRIGGERS row above and `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` §6 now establish exactly such a standing, mandatory-reopen trigger set. |
| INDEPENDENT REVIEW QUESTIONS *(still open — no independent review has occurred)* | Is the recorded `NOT_APPLICABLE` traceable back to the specific architecture fact (synchronous design) that justifies it, so a later design change is detectable? This is a legitimate question for a future independent reviewer; `APPROVAL FIELDS` above records `Independent reviewer: EMPTY` / `Reviewer result: NOT YET AVAILABLE` — no independent review has certified this decision, only the underlying technical basis was reverified by the recording AI session itself. |
| REVALIDATION TRIGGERS | Any change introducing an async/event-fed element into the Stage-6 command path — concretely, per the certified local evidence: an `@Async`/executor/queue-consumer construct appearing in the Stage-6 command path, a messaging-client dependency added to `platform-account/pom.xml`, `platform_work_queue` (or an equivalent) wired into any Stage-6 class, or `AccountStandingRepository.applyTransition` changing from a single local transaction into a multi-step or eventually-consistent write. Any of these reopens Item 5 and invalidates the `SYNCHRONOUS_ONLY` finding. |
| CURRENT BLOCKERS | **Path A: NONE — resolved.** The formal `NOT_APPLICABLE` determination that was the last remaining blocker has now been made by the `PROJECT_OWNER` (`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md`). *(Historical, for context: at the preparation-round stage, local technical investigation and the draft rationale were complete and dossier-ready, and the remaining blocker was exclusively governance-decision work — that gap is what closed.)* **Path B:** no async design exists to evaluate; remains inapplicable to the current synchronous design. |
| APPROVAL FIELDS | Approval actor: **`PROJECT_OWNER`**. Approval timestamp: **2026-09-16T14:31:42+03:00**. Approval authority evidence: `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` (authority) + `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` (this decision). Independent reviewer: **EMPTY** — no independent post-decision review has been performed; this recording round does not self-certify one. Reviewer result: **NOT YET AVAILABLE**. |
| ITEM5_PRE_DECISION_READINESS (historical, unchanged) | `LOCAL_DRAFT_READY` (Path A: local evidence package and draft `NOT_APPLICABLE` rationale complete, ready for a future authorized governance decision that may formally determine `NOT_APPLICABLE` if the synchronous architecture remains true; Path B: no design exists, remains inapplicable to evaluate) — this is the state as of the preparation round that produced `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md`, preserved verbatim, not rewritten. |
| POLICY_RESOLUTION_STATUS | **`RESOLVED`** — Path A adopted: formal `FORMAL_NOT_APPLICABLE`, `PROJECT_OWNER`, 2026-09-16T14:31:42+03:00. Conditional/architecture-bound (see REVALIDATION TRIGGERS above); not a permanent architectural guarantee. |
| DECISION RESULT | **`FORMAL_NOT_APPLICABLE`** — see `STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` for the full formal record (authority basis, technical basis, decision semantics, revalidation triggers, non-authorization boundaries). |

**`ITEM5_DOSSIER_STATUS`** (post-decision; pre-decision values preserved above as `ITEM5_PRE_DECISION_READINESS`):

```
CURRENT EXECUTION MODEL:              SYNCHRONOUS_ONLY
LOCAL ANALYSIS:                       COMPLETE
LOCAL NOT_APPLICABLE RATIONALE:       FORMALLY ADOPTED (was DRAFT-SUPPORTABLE)
FORMAL NOT_APPLICABLE DECISION:       MADE — FORMAL_NOT_APPLICABLE
APPROVAL:                             GRANTED — PROJECT_OWNER, 2026-09-16T14:31:42+03:00
RESOLUTION:                           GRANTED
ITEM5_APPROVED:                       YES
ITEM5_RESOLVED:                       YES
```

**Post-decision update (2026-09-16T14:31:42+03:00, `PROJECT_OWNER`, see
`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` for the full formal
record — this note does not restate it in full):** the paragraph below,
describing what `LOCAL_DRAFT_READY` meant, is **preserved unchanged as a
historical statement about the preparation round that produced it**; it is
no longer the current decision state of Item 5. `LOCAL_DRAFT_READY` meant
only that the local/derivable technical investigation was complete and the
dossier's local evidence package — including a locally draft-supportable
rationale for a possible future `NOT_APPLICABLE` determination — was ready
for governance consideration. It did **not**, at the time it was written,
mean Item 5 was `NOT_APPLICABLE`, `APPROVED`, or `RESOLVED`. That governance
decision has now been made: Item 5 **is** `FORMAL_NOT_APPLICABLE`,
`APPROVED`, and `RESOLVED`, subject to the REVALIDATION TRIGGERS recorded
above and in the decision record — it reopens automatically, and is not a
permanent architectural guarantee, the instant any trigger fires. This
decision does not, by itself, authorize external evidence collection,
Stage-6 entry, a staff canary, or a cutover for any item — those boundaries
are independently unchanged (see the decision record's non-authorization
section) and are not evaluated by this note.

---

## 6. Policy Item 6 dossier — Approved staff cohort selection / approval authority

**No real names, emails, UUIDs, or an actual staff list appear anywhere in
this dossier.**

**Reassessed post-authority-establishment this round** (source lineage
`b76c58e2437d0b378df477d3924f5b1cf96572a8`; see
`STAGE6_ITEM6_POST_AUTHORITY_READINESS_REASSESSMENT.md` for the full
analysis). Only the fields marked **[UPDATED]** below changed; every other
field is the original, unedited historical content.

**Governance-model decision synchronized this round** (source:
`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`,
2026-09-16T15:41:48+03:00). Only the fields marked **[MODEL-SYNC]** below
changed; every field above (including every **[UPDATED]** field from the
prior reassessment round) is preserved unedited. **This synchronization
does not make Item 6 `APPROVED`, `RESOLVED`, or fully policy-decided** — it
records only that the governance-*model* component of the compound
canonical question has been answered; the "who" component (an actual
named approver) has not.

**`EV-J` resolution-cycle defect corrected this round.** A strict corrective
audit found that the `CURRENT BLOCKERS` and `ITEM6_RESOLVED` rows below (and
the equivalent passage in
`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md` §6)
stated that Item 6's own resolution required `EV-B`/`EV-J` evidence. That is
circular: `EV-J`'s own canonical `Prerequisite`
(`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`) is itself "`EV-B` PASS; Policy
Decision item 6 (§4) resolved" — `EV-J` cannot simultaneously be a
precondition of the very Item 6 resolution it depends on. The rows marked
**[EVJ-CYCLE-FIX]** below correct this: Item 6's own resolution now depends
only on governance-policy facts (the actual approver identity and a full,
separate Project Owner approval act), never on `EV-B`, `EV-J`, the real
roster, or the staff-identity mechanism, which remain real, separately-
tracked gaps that block **downstream** real-cohort execution and `EV-J`
collection, not Item 6's own policy resolution. No field value
(`ITEM6_POLICY_DECISION`, `ITEM6_APPROVED`, `ITEM6_RESOLVED`,
`ACTUAL_ITEM6_APPROVER_IDENTITY`, the policy counts) changes as a result —
only the stated reasoning for why `ITEM6_RESOLVED` remains `NO` today is
corrected.

**Actual operational approver selected in a prior round** (source:
`STAGE6_POLICY_ITEM6_ACTUAL_APPROVER_PROJECT_OWNER_DECISION_RECORD.md`,
2026-09-17T19:03:14+03:00). The Project Owner selected themselves
(`CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`) as the actual operational
approver under the already-selected `SINGLE_NAMED_APPROVER` model, and
separately stated an intent to possibly join the future staff cohort. That
selection answered the "who" half of the compound canonical question, and
`ITEM6_POLICY_DECISION` accordingly moved to `MADE` — but did not, by
itself, make Item 6 `APPROVED` or `RESOLVED`.

**Full Project Owner approval recorded this round** (source:
`STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`,
2026-09-17T19:54:15+03:00). Only the fields marked **[FULL-APPROVAL]** below
changed. The Project Owner has now given the full, separate, explicit
approval act that both preceding decision records identified as the sole
remaining requirement. Both named conditions for `ITEM6_APPROVED`/
`ITEM6_RESOLVED` (per
`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md` §6 —
the "who" half answered, and a full separate approval act recorded) are now
met, so `ITEM6_APPROVED: YES` and `ITEM6_RESOLVED: YES`. **This does NOT
mean:** a real cohort exists, a roster exists, `EV-B`/`EV-J` are collected
or authorized, a staff-identity mechanism is selected, the self-approval-
exception gap is resolved, or any production/canary/cutover/M8 boundary has
moved. No real cohort member is added, no roster is created, and no
self-approval exception is defined by this synchronization.

| Field | Value |
|---|---|
| POLICY ITEM | 6 — Approved staff cohort selection / approval authority |
| CANONICAL DECISION QUESTION | Who may approve staff-cohort membership, and by what governance model? |
| CURRENT STATE **[MODEL-SYNC]**, **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **`APPROVED` / `RESOLVED`** — governance model selected (`SINGLE_NAMED_APPROVER`, `PROJECT_OWNER`, 2026-09-16T15:41:48+03:00); actual operational approver selected (`CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`, `PROJECT_OWNER`, 2026-09-17T19:03:14+03:00); full Project Owner approval act recorded (`PROJECT_OWNER`, 2026-09-17T19:54:15+03:00; see `STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`). `ITEM6_POLICY_DECISION: MADE`, `ITEM6_APPROVED: YES`, `ITEM6_RESOLVED: YES` — see those rows below. **This does not mean** a real cohort exists, `EV-B`/`EV-J` are collected, a staff-identity mechanism is selected, or any production boundary has moved (§ `EXTERNAL / PRODUCTION BOUNDARIES` unaffected). |
| CANONICAL APPROVAL OWNER **[UPDATED]** | `PROJECT_OWNER` (role-based; established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`). Previously `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`. |
| AUTHORITY MODEL **[UPDATED]** | `EXCLUSIVE_ROLE_BASED_AUTHORITY` |
| SOLE APPROVAL AUTHORITY **[UPDATED]** | `YES` — no co-approver, no default delegation |
| CURRENT AUTHORITY STATUS **[UPDATED]** | `ESTABLISHED` — this answers *who may approve*; it does not itself answer *what is approved* (§ below) |
| WHY APPROVAL IS NEEDED | No self-enrollment is permitted; someone concrete must approve who is in scope and revoke them. |
| CANONICAL SOURCE REFERENCES | `DEFERRED_EXTERNAL_GATES.md` §4.1 category B, §5 row 6; runbook §4 row 6, `EV-B`, `EV-J`; proposal pack §6. |
| AVAILABLE LOCAL EVIDENCE | The canonical rejection condition (no self-approval) (`LOCAL_EXISTING`); the three canonical governance alternatives (`LOCAL_EXISTING`); the proposal pack's structural comparison (`LOCAL_EXISTING`). |
| EVIDENCE THAT DOES NOT YET EXIST **[UPDATED]**, **[MODEL-SYNC]** | *(Historical, superseded in part — preserved, not deleted:)* at the reassessment round, this row named "a governance-model choice and a real roster" together as organizational information not yet supplied. **The governance-model choice is no longer part of this gap** — `SELECTED_GOVERNANCE_MODEL: SINGLE_NAMED_APPROVER` (see below). **Current, still missing:** the organizational staff roster and "smallest practical initial set" sizing. Previously tagged `APPROVAL_AUTHORITY_REQUIRED`; that tag's own definition (§0) is "blocked purely on `APPROVAL_AUTHORITY_ESTABLISHED` existing" — now `YES`, so that tag no longer applies. Tagged `EXTERNAL_PREEXECUTION_REQUIRED` (organizational information the established authority may act on, but has not yet supplied; still not derivable locally). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | None strictly required to choose the **governance model** itself; the `EV-J` record set (governance-model application to real members) is collected only after Item 6 resolves and is out of scope here. |
| DECISION ALTERNATIVES **[MODEL-SYNC]**, **[APPROVER-SELECTED]** | (a) a single named approver; (b) a two-person rule; (c) a committee. **Alternative (a) is selected** by `PROJECT_OWNER` as the governance model (`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`, 2026-09-16T15:41:48+03:00). **The actual named approver under this model is now selected** — `CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME` (`STAGE6_POLICY_ITEM6_ACTUAL_APPROVER_PROJECT_OWNER_DECISION_RECORD.md`, 2026-09-17T19:03:14+03:00) — see `SELECTED_GOVERNANCE_MODEL` / `ACTUAL_ITEM6_APPROVER_IDENTITY` rows below. |
| DRAFT ANALYSIS | Proposal pack §6 already drafted, as existing local analysis (MEDIUM confidence), the observation that alternative (b) more directly forecloses the canonical self-approval rejection condition than (a) does. Referenced here as available analysis; the proposal-pack's preference is explicitly **DRAFT / NON-CANONICAL** and is **not** elevated to a recommendation by being cited here. |
| RISK COMPARISON | (a) concentrates risk, including the barred self-approval scenario if the approver is also a prospective member; (b) coordination overhead for a small cohort; (c) slowest, may be disproportionate for "the smallest practical initial cohort." |
| REJECTION CONDITIONS **[MODEL-SYNC]**, **[APPROVER-SELECTED]** | An approver who is also a prospective cohort member approving themselves. Under the now-selected `SINGLE_NAMED_APPROVER` model, the canonical `SELF_ENROLLMENT: PROHIBITED` / `SELF_APPROVAL: PROHIBITED` constraints (§4.1 categories B/J) apply exactly as they already did — this is a reaffirmation, not a new owner choice. **Precise scope:** this does **not** categorically bar the named approver from ever being a prospective cohort member. It requires only that **if** the approver is ever themselves considered for cohort membership, they must not approve their own membership — someone other than themselves would need to approve that specific case. **This is now a live, not merely hypothetical, concern:** the selected approver (`CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`) has stated an intent to possibly join the future staff cohort (`PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER: YES`, below). No cohort membership has been approved for them or anyone. Who the alternate approval path would be for that specific future case is **still not decided**, is **not** authorized here, and is **not** assigned to `PROJECT_OWNER` or any other role by default — `SELF_APPROVAL_EXCEPTION_PATH: UNDEFINED`. |
| DEPENDENCIES | Must resolve before the staff-identity-source mechanism (§7 below) is implemented and before any cohort member is approved. |
| DOWNSTREAM EV PACKAGES **[MODEL-SYNC]**, **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **`EV-B`** — its `Prerequisite` field is **`EV-A` PASS** (a real target environment), not "Policy Decision item 6 resolved." `EV_B_PREREQUISITE_MODEL: FAITHFUL`. `EV-B` remains `NOT_COLLECTED`. **`EV-J`** — its own `Prerequisite` field (runbook, verbatim) is genuinely **"`EV-B` PASS; Policy Decision item 6 (§4) resolved."** `ITEM6_RESOLVED` is now `YES` (below), so **the "Policy Decision item 6 (§4) resolved" clause of `EV-J`'s prerequisite is now satisfied.** This satisfies **only that one clause** of `EV-J`'s two-part prerequisite — it does **not** mean `EV-B` PASS, `EV-J` PASS, `EV-J` collection authorized, external evidence collection authorized, a real cohort exists, or a staff-identity mechanism is selected. `EV-B` remains `NOT_COLLECTED`; `EV-J` remains `NOT_COLLECTED`; `EXTERNAL_EVIDENCE_COLLECTION: NOT_AUTHORIZED`. Neither `EV-B` nor `EV-J` is authorized or collected by this synchronization. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY **[MODEL-SYNC]**, **[EVJ-CYCLE-FIX]**, **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **HISTORICAL — Item 6's own policy decision/approval/resolution is now fully closed; nothing further is required from the approval authority to progress `ITEM6_RESOLVED` itself.** *(Historical record, preserved: this row previously opened with "Which governance model to adopt" — answered; then "Who specifically will hold the single named approver role" — answered; then "a full, separate Project Owner approval act" — now also recorded, see `STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`. All three are now closed.)* **Separately, still required later for downstream real-cohort execution — not a prerequisite to Item 6's own resolution, which is already closed:** the organizational staff roster and the smallest-practical-cohort size, which feed `EV-J`; and, distinctly, a resolution to the self-approval-exception gap before the selected approver's own stated cohort-membership intent could ever be acted on. |
| APPROVAL QUESTIONS | What organizational approval authority is valid for this decision? How is self-approval prevented in practice under the chosen model? How is revocation recorded? What audit trail is required? How is "smallest practical cohort" interpreted numerically? *(This dossier raises these questions; it does not answer them organizationally.)* |
| INDEPENDENT REVIEW QUESTIONS | Does every resulting cohort-approval record have a real, non-self approver (the `EV-J` independent-reviewer requirement)? Does a self-enrollment path exist anywhere in the chosen model? |
| REVALIDATION TRIGGERS | A change to the organizational roster; a change to the chosen governance model; any detected self-approval incident. |
| CURRENT BLOCKERS **[UPDATED]**, **[MODEL-SYNC]**, **[EVJ-CYCLE-FIX]**, **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **NONE — `ITEM6_RESOLVED` has no remaining policy-resolution blocker.** `APPROVAL_AUTHORITY_ESTABLISHED` is `YES`; the governance model is selected; the actual named approver is selected; the full, separate Project Owner approval act has now been recorded (`STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`, 2026-09-17T19:54:15+03:00). *(HISTORICAL — preserved for audit trail: this row previously named, in turn, the absence of approval authority; the unselected governance model; the unselected approver; the organizational staff roster, `STAFF_IDENTITY_SELECTION`, `EV-B`, and `EV-J` [a circular-dependency defect corrected in a prior round]; and finally the missing full approval act. Each has been closed in the order shown across this dossier's revision history.)* **Separately — NOT an Item 6 policy-resolution blocker, an OPEN downstream cohort-admission governance gap, unaffected by Item 6's resolution:** the selected approver has stated an intent to possibly join the future staff cohort (`PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER: YES`), and no alternate approval path exists yet for that specific case (`SELF_APPROVAL_EXCEPTION_PATH: UNDEFINED`) — this blocks only that future cohort-admission scenario, never Item 6's own (now-closed) policy resolution. The organizational staff roster and the staff-identity mechanism [`STAFF_IDENTITY_SELECTION: UNRESOLVED`] likewise remain real, open, downstream execution/evidence gaps that block real-cohort execution and `EV-J` collection specifically — not Item 6's own policy resolution. |
| APPROVAL FIELDS **[FULL-APPROVAL]** | Approval actor: **`PROJECT_OWNER`**. Approval timestamp: **2026-09-17T19:54:15+03:00**. Approval authority evidence: `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` (authority) + `STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` (this decision). Independent reviewer: **EMPTY** — no source in this lineage requires independent review as a prerequisite to Item 6 policy decision, approval, or resolution (that requirement attaches to `EV-B`/`EV-J`/`EV-H` evidence collection specifically, a separate, downstream, still-outstanding concern). Reviewer result: **NOT_REQUIRED** *(not "NOT YET AVAILABLE" — no review is a precondition here; mirrors the same distinction Item 5's own `APPROVAL FIELDS` row draws)*. |
| DOSSIER READINESS **[UPDATED]**, **[FULL-APPROVAL]** | **HISTORICAL, no longer an active gap-tracking field for Item 6** — `NEEDS_EXTERNAL_EVIDENCE` was the readiness label while Item 6's own policy resolution remained outstanding; per this dossier's own established vocabulary (§0), that label means "the remaining gap is real-world evidence... not merely 'no approver exists'" — a description of what blocks *resolution*. Item 6's policy resolution is now closed (`ITEM6_RESOLVED: YES`), so, mirroring the precedent Item 5 already set (Item 5 carries no separate post-resolution readiness row at all — its `CURRENT STATE` row alone states `RESOLVED`), this field no longer tracks an active blocking gap for Item 6's own resolution. `NEEDS_EXTERNAL_EVIDENCE` is preserved below as `ITEM6_PRE_APPROVAL_READINESS (historical, unchanged)` rather than invented into a new token — no repository vocabulary defines a distinct "fully resolved" readiness label, so none is fabricated here. |
| ITEM6_PRE_APPROVAL_READINESS (historical, unchanged) **[FULL-APPROVAL]** | `NEEDS_EXTERNAL_EVIDENCE` (was `NEEDS_APPROVAL_AUTHORITY` before that; see `STAGE6_ITEM6_POST_AUTHORITY_READINESS_REASSESSMENT.md`) — the state as of immediately before this round's full approval act, preserved verbatim, not rewritten. |
| DECISION RESULT **[FULL-APPROVAL]** | **`SINGLE_NAMED_APPROVER` / `CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`** — see `STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` for the full formal record (authority basis, fresh source verification, decision semantics, non-authorization boundaries). Composed from the two already-certified field values below (`SELECTED_GOVERNANCE_MODEL`, `ACTUAL_ITEM6_APPROVER_IDENTITY`) rather than a new invented token, since no other named decision-result vocabulary exists in this lineage for a real selection of this kind (contrast Item 5's `FORMAL_NOT_APPLICABLE`, which is a not-applicable determination, a different kind of decision). |
| SELECTED_GOVERNANCE_MODEL **[MODEL-SYNC]** | `SINGLE_NAMED_APPROVER` (source option (a)) — `PROJECT_OWNER`, 2026-09-16T15:41:48+03:00. See `STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`. |
| PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORDED **[MODEL-SYNC]** | `YES` — this field tracks only the governance-model sub-decision, regardless of the compound question's overall state. It is deliberately kept separate from `ITEM6_POLICY_DECISION` / `ITEM6_APPROVED` / `ITEM6_RESOLVED` below, which track the full compound canonical question ("who may approve... **and by what governance model**"). |
| ACTUAL_ITEM6_APPROVER_IDENTITY **[MODEL-SYNC]**, **[APPROVER-SELECTED]** | `CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME` — selected by explicit Project Owner statement, this session (`STAGE6_POLICY_ITEM6_ACTUAL_APPROVER_PROJECT_OWNER_DECISION_RECORD.md`, 2026-09-17T19:03:14+03:00). This is a governance reference to the specific human who issued the decision, not an abstract, perpetually-transferable role assignment: `FUTURE_PROJECT_OWNER_SUCCESSOR_AUTO_INHERITS_OPERATIONAL_APPROVER: NOT_ESTABLISHED`. No personal legal/display name, email, UUID, or account identifier is recorded (`PERSONAL_NAME: NOT_RECORDED`; `CANONICAL_UUID: NOT_REQUIRED_FOR_POLICY_SELECTION`). |
| ACTUAL_APPROVER_SELECTION **[APPROVER-SELECTED]** | `MADE` |
| ORGANIZATIONAL_CANDIDATE_SOURCE **[APPROVER-SELECTED]** | `PROJECT_OWNER_DIRECT_ATTESTATION` |
| PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER **[APPROVER-SELECTED]** | `YES` — the selected approver has stated an intent to possibly join the future staff cohort. This is intent only: no cohort exists, no roster exists, and no membership is approved by this fact (§ `CURRENT BLOCKERS` above). |
| SELF_APPROVAL **[APPROVER-SELECTED]** | `PROHIBITED` — unchanged, reaffirmed; see `REJECTION CONDITIONS` above |
| SELF_MEMBERSHIP_APPROVAL **[APPROVER-SELECTED]** | `NOT_PERFORMED` |
| SELF_APPROVAL_EXCEPTION_PATH **[APPROVER-SELECTED]** | `UNDEFINED` — no backup approver, second approver, Project Owner override, temporary approver, delegation, recusal authority, automatic exclusion, committee, or two-person rule is defined or invented; this remains a genuinely open governance question |
| APPROVED_STAFF_COHORT **[UPDATED]** | `NOT_SELECTED` |
| ITEM6_POLICY_DECISION **[UPDATED]**, **[APPROVER-SELECTED]** | `MADE` — the canonical question is compound ("who... and by what governance model?"); both halves are now substantively answered (`SELECTED_GOVERNANCE_MODEL: SINGLE_NAMED_APPROVER`; `ACTUAL_ITEM6_APPROVER_IDENTITY: CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`), so the policy decision is `MADE`. This is distinct from, and does not by itself cause, `ITEM6_APPROVED`/`ITEM6_RESOLVED` becoming `YES` — see those rows below and `STAGE6_POLICY_ITEM6_ACTUAL_APPROVER_PROJECT_OWNER_DECISION_RECORD.md` §10 for the fresh source verification this reasoning is based on. |
| ITEM6_APPROVED **[UPDATED]**, **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **`YES`** — full approval of Item 6 required a new, separate, explicit Project Owner approval act for the *completed* decision, distinct from the compound question's content being answered; that act has now occurred (`STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`, `PROJECT_OWNER`, 2026-09-17T19:54:15+03:00). *(HISTORICAL: this row previously read `NO` while that act remained outstanding.)* |
| ITEM6_RESOLVED **[UPDATED]**, **[EVJ-CYCLE-FIX]**, **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **`YES`** — resolution required that same full, separate Project Owner approval act — governance-policy facts only — and it has now been recorded. *(Corrected in a prior round: resolution does **not** require the real roster, a staff-identity-mechanism selection, `EV-B`, or `EV-J` — those are downstream execution/evidence artifacts gated **by** Item 6's resolution, per `EV-J`'s own canonical `Prerequisite`, "`EV-B` PASS; Policy Decision item 6 (§4) resolved" — never a prerequisite **to** it. HISTORICAL: this row previously read `NO` while the approval act remained outstanding.)* This does **not** authorize `EV-B`/`EV-J` collection, a real cohort, a staff-identity mechanism, or any production/canary/cutover/M8 transition — see `EXTERNAL / PRODUCTION BOUNDARIES` (unaffected). |
| FULL_ITEM6_APPROVAL_REQUIRES_NEW_OWNER_ACT **[APPROVER-SELECTED]**, **[FULL-APPROVAL]** | **`SATISFIED`** — the required act has been recorded (`STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`, 2026-09-17T19:54:15+03:00). The governance-model-selection timestamp (`2026-09-16T15:41:48+03:00`) and the actual-approver-selection timestamp (`2026-09-17T19:03:14+03:00`) remain scoped to their own acts only and were not reused for this one. |

**`ITEM6_DOSSIER_STATUS`** (post-approval; pre-approval readiness preserved
above as `ITEM6_PRE_APPROVAL_READINESS`, mirroring Item 5's own
`ITEM5_DOSSIER_STATUS` block):

```
GOVERNANCE MODEL:                     SINGLE_NAMED_APPROVER — PROJECT_OWNER, 2026-09-16T15:41:48+03:00
ACTUAL APPROVER:                      CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME — PROJECT_OWNER, 2026-09-17T19:03:14+03:00
FULL APPROVAL ACT:                    RECORDED — PROJECT_OWNER, 2026-09-17T19:54:15+03:00
ITEM6_POLICY_DECISION:                MADE
ITEM6_APPROVED:                       YES
ITEM6_RESOLVED:                       YES
DOWNSTREAM COHORT-ADMISSION GAP:      OPEN — PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER: YES; SELF_APPROVAL_EXCEPTION_PATH: UNDEFINED (unaffected by resolution)
REAL_STAFF_ROSTER:                    NOT_CREATED
APPROVED_STAFF_COHORT:                NOT_SELECTED
STAFF_IDENTITY_SELECTION:             MADE — Option A, "Explicit managed allow-list (keyed by canonical `sub` UUID)", selected by PROJECT_OWNER; see `STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_RECORD.md`. A local, empty-mechanism implementation is now IMPLEMENTED_AND_CERTIFIED (account_lifecycle.staff_allowlist_entry/_transition/outbox, V008; see `STAGE6_STAFF_IDENTITY_LOCAL_EMPTY_MECHANISM_IMPLEMENTATION_STATE_RECORD.md`) — CURRENT_PRODUCTION_STAFF_IDENTITY_SOURCE remains ABSENT (composition-absent, no production wiring); does not create REAL_STAFF_ROSTER or APPROVED_STAFF_COHORT (unchanged below).
EV_B:                                 NOT_COLLECTED
EV_J:                                 NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:         NOT_AUTHORIZED
```

**Post-approval note (2026-09-17T19:54:15+03:00, `PROJECT_OWNER`, see
`STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` for the
full formal record — this note does not restate it in full):** Item 6's
policy decision, approval, and resolution are now all closed. This closure
does not, by itself, authorize external evidence collection, a real staff
roster, a staff-identity mechanism, Stage-6 entry, a staff canary, or a
cutover — those boundaries are independently unchanged (see the decision
record's non-authorization section) and are not evaluated by this note. The
open downstream cohort-admission gap (self-approval exception path,
`UNDEFINED`) is likewise unaffected and is not evaluated by this note.

---

## 7. Staff identity mechanism dossier (NOT Policy Item 6 — open technical/provider decision)

**Classification: `OPEN_PROVIDER_DECISION`.** This is *how the system
technically checks* staff membership — distinct from *who may approve*
membership (Policy Item 6, above).

| Category | Local questions | External evidence later required | Fail-closed proof needed | Credential implications | Provider-dependency implications |
|---|---|---|---|---|---|
| Server-side allow-list / config | Who edits the list, and under what change-control? (This is still Item 6's governance question, applied to a specific technology.) | None to prove the *mechanism* works — but the full `EV-C` matrix (C1–C11) must still be run against the real deployed adapter (`EXTERNAL_PREEXECUTION_REQUIRED`). | Must still prove `INDETERMINATE` (never `STAFF`) on malformed/ambiguous input even for a simple list lookup. | Minimal — no third-party credential needed; the list itself becomes a sensitive artifact needing its own access control. | None — no external provider in the loop. |
| Provider-backed source | Which provider's role/group API would be queried? (Not chosen here.) | Full `EV-C` matrix against the real provider (`EXTERNAL_PREEXECUTION_REQUIRED`) — malformed response, timeout, outage, rate limit, revocation, forged-claim rejection. | Same matrix; additionally must prove outage (`C6`) and rate-limit (`C8`) scenarios fail closed to legacy. | A provider credential is required — scoped least-privilege, rotation/revocation procedure (`DEFERRED_EXTERNAL_GATES.md` §4.1 category D). | Introduces a dependency on the provider's own availability and API stability. |
| External IdP-backed membership | Which IdP, and which claim/group represents "staff"? (Not chosen here.) | Same `EV-C` matrix, run against the real IdP (`EXTERNAL_PREEXECUTION_REQUIRED`). | Same matrix; the server must never trust a client-supplied claim — only a server-side-resolved check counts. | An IdP credential/integration is required, with the same least-privilege/rotation requirements. | Adds a second external dependency (identity) on top of the primary hosting decision. |

**No category is selected here.** Every category requires the same `EV-B`/`EV-C`
governance and verification evidence before being treated as correct — this
dossier does not shortcut that for any of them.

---

## 8. Policy Item 7 dossier — Legacy staff-account writer-fencing mechanism

**This is the most detailed dossier, per instruction — the single hardest
open item.** `POLICY7_MECHANISM_SELECTION: UNRESOLVED`.
`EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM` is preserved unchanged.

| Field | Value |
|---|---|
| POLICY ITEM | 7 — Legacy staff-account writer-fencing mechanism |
| CANONICAL DECISION QUESTION | Which §M35 mechanism (or equivalent) fences the legacy Supabase/dashboard/operator suspension path for staff-cohort accounts specifically, before the first real Stage-6 authoritative write? |
| CURRENT STATE | DRAFTED / NOT APPROVED / NOT RESOLVED |
| WHY APPROVAL IS NEEDED | `DEFERRED_EXTERNAL_GATES.md` §4.1 category H — the single hardest open item; real Stage-6 requires target authority for staff-cohort accounts, and the legacy path must be prevented from concurrently mutating those same accounts. |
| CANONICAL SOURCE REFERENCES | `MIGRATION_ROADMAP.md` §M35 (mechanism/verification menus, read fresh); §M34 (cutover procedure, fencing step); `DEFERRED_EXTERNAL_GATES.md` §4.1 category H; runbook §3 `EV-H`, §5 row 7; proposal pack §7/§7.1. |
| AVAILABLE LOCAL EVIDENCE | The full §M35 nine-mechanism menu and five-method verification menu (`LOCAL_EXISTING`); the accepted local `Stage5PrivilegeMatrixIT`/`Stage6FailClosedIT` catalog-based privilege-check technique, directly analogous to §M35's "DB-role write test" (`LOCAL_EXISTING`); the proposal pack's nine-mechanism × eight-dimension comparison matrix (`LOCAL_EXISTING`, already drafted). |
| EVIDENCE THAT DOES NOT YET EXIST | Confirmation of how the real Supabase dashboard's suspension path is actually implemented internally — e.g. whether it consults an application-level switch, or writes directly via a database role, or only via operator credentials (`EXTERNAL_PREEXECUTION_REQUIRED` — this is a fact about the real legacy system, not derivable from this repository alone). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | The `EV-H` controlled dry run itself, once a mechanism is chosen (`EXTERNAL_PREEXECUTION_REQUIRED`, synthetic-only, pre-entry); its independent re-verification by a second operator (`EXTERNAL_PREEXECUTION_REQUIRED`). |
| DECISION ALTERNATIVES | The full §M35 menu, scoped to fencing only the staff cohort's accounts on the legacy path — see the comparison table below. None selected. |
| DRAFT ANALYSIS | See the comparison table below (reproduced from proposal pack §7.1, per this task's instruction to make this the most detailed dossier). This is existing local analysis; no mechanism is chosen or newly ranked here. |
| RISK COMPARISON | See "Scope-leakage risk" and "Ambiguity handling" columns below. |
| REJECTION CONDITIONS | A mechanism with no independent-verification method. |
| DEPENDENCIES | `EV-H`'s environment requirement depends on this decision (`EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM`). |
| DOWNSTREAM EV PACKAGES | **`EV-H`** (prerequisite: `EV-A`, `EV-B`, `EV-E` PASS + Policy Decision item 7 resolved). |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | How the real Supabase legacy suspension path is actually implemented (a fact-finding step, not a policy judgment, but one this document cannot perform); which mechanism to adopt given that fact; how to scope it to the staff cohort only. |
| APPROVAL QUESTIONS | Is a mechanism whose verification method already has a local precedent (see comparison table) preferable purely for lower implementation risk, independent of any other factor? Should the fact-finding step above be commissioned before or as part of choosing a mechanism? |
| INDEPENDENT REVIEW QUESTIONS | Per runbook `EV-H`: does a reviewer distinct from the operator who ran the drill independently re-attempt the stale-owner mutation against the same fenced test account? Was any ambiguous result treated as a `STOP`, never as success? |
| REVALIDATION TRIGGERS | Any change to how the legacy Supabase suspension path is implemented; any change to the approved staff cohort's scope. |
| CURRENT BLOCKERS | The internal implementation of the real legacy suspension path is not established locally; no mechanism is chosen; `EV-A`, `EV-B`, `EV-E` (this item's own EV-H prerequisites) are themselves `NOT_COLLECTED`. (`APPROVAL_AUTHORITY_ESTABLISHED` is now `YES` — `PROJECT_OWNER`, established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — this no longer blocks the item; the evidence gaps above do.) |
| APPROVAL FIELDS | Approval actor: **EMPTY**. Approval timestamp: **EMPTY**. Approval authority evidence: **NOT YET AVAILABLE**. Independent reviewer: **EMPTY**. Reviewer result: **NOT YET AVAILABLE**. |
| DOSSIER READINESS | `NEEDS_EXTERNAL_EVIDENCE` |
| DECISION RESULT | NOT YET AVAILABLE |

### 8.1 §M35 canonical mechanism menu — detailed comparison (informational — no selection made)

Scope reminder: the fence must apply **only** to the staff cohort's accounts
on the legacy path; non-staff accounts must remain mutable via legacy
throughout.

| Canonical option (§M35) | Architectural fit | Legacy-path compatibility | One-writer guarantee | Stale writer rejection | Activation evidence needed | Deactivation evidence needed | Reversibility | Blast-radius / scope leakage | Ambiguity handling | `EV-H` compatibility | Environment prerequisites | Credential/privilege implications | Local evidence available now | External evidence required later | Unresolved questions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Routing removal | Designed for a service whose clients reach it through an owned edge/BFF. | Weak unless the legacy dashboard's write path is *exclusively* reachable through that routed edge — likely not true for a direct admin-dashboard action. | Depends on the above. | Only if the routed edge is the sole path. | Route-config change log. | Same. | High — easy to restore. | High if the dashboard bypasses the route entirely. | Weak if the route is not the only path. | Plausible if a synthetic account routes identically to a real one. | The application-level router/BFF must be the enforcement point. | None beyond existing route-config access. | None specific to this mechanism. | Whether the dashboard's write path is provably routed at all (`EXTERNAL_PREEXECUTION_REQUIRED`). | Is the dashboard's suspend action routed through anything this repository controls? |
| Feature / ownership switch | Requires every legacy mutation path, including the dashboard, to consult the switch. | Unconfirmed whether Supabase's dashboard UI consults any application-level switch. | Strong, if consulted everywhere. | Same condition. | Switch-flip log. | Same. | High. | High if the dashboard does not consult the switch. | Straightforward if switch state is queryable. | Plausible. | The legacy write path must have a switch-check inserted or already present. | None beyond existing config access. | None specific to this mechanism. | Whether the dashboard's suspend path can be made to consult a switch at all (`EXTERNAL_PREEXECUTION_REQUIRED`). | Can a switch check be added to a third-party dashboard's write path, or only to paths this repository owns? |
| DB role / write-privilege revocation | Enforced at the database, independent of which UI/path is used. | Strong — applies regardless of how the legacy write is issued, as long as it goes through the same DB role. | Strong. | Strong, for the same reason. | Privilege-grant DDL/DML event (recordable). | Same. | Reversible via re-grant; re-grant timing needs governance. | Needs row-level or per-account scoping, since a role-level revocation is naturally table-scoped, not row-scoped — open question. | The existing `Stage5PrivilegeMatrixIT`/`Stage6FailClosedIT` catalog-based technique already gives an independent method. | Directly compatible with §M35's "DB-role write test." | Requires knowing which DB role the legacy dashboard's writes actually execute as. | Revoking a shared role's privilege could affect more than the staff cohort if the role is not itself scoped per account. | The accepted local privilege-matrix technique (`EV-E`). | Confirmation of which DB role the Supabase dashboard's writes use, and whether that role is shared across non-staff accounts (`EXTERNAL_PREEXECUTION_REQUIRED`). | Can the dashboard's write role be scoped to exclude specific (staff) rows only? |
| Deployment-generation fencing | Designed for fencing a stale instance of a service this repository deploys. | Not obviously applicable — a third-party dashboard has its own deployment lifecycle this repository does not control. | N/A in the same sense. | Not obviously applicable. | N/A. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged likely not applicable. | Would require deploy-generation awareness inside a system this repository does not operate. | N/A. | None specific. | Whether any generation-aware hook exists on the legacy side at all (unlikely, `EXTERNAL_PREEXECUTION_REQUIRED` to confirm). | Is this mechanism realistically adaptable to a third-party dashboard? |
| Epoch fencing | Designed for a sharded/placement-style context this repository owns. | Not obviously applicable to a third-party dashboard. | N/A. | Not obviously applicable. | N/A. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged likely not applicable. | Would require an epoch concept inside the legacy system. | N/A. | None specific. | Same as above. | Same as above. |
| Command-owner generation | Assumes a command router this repository controls. | Not obviously applicable — the legacy path is a third-party dashboard, not a command router this repository owns. | N/A. | Not obviously applicable. | N/A. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged likely not applicable. | Would require a command-router concept inside the legacy system. | N/A. | None specific. | Same as above. | Same as above. |
| Credential revocation | Requires the legacy dashboard's operator access to be itself credential-gated and revocable per scope. | Plausible if Supabase operator access can be scoped/revoked per account or per operator. | Strong if operator credentials are the only path to legacy mutation. | Strong, for the same reason. | Credential-revocation event (recordable). | Same. | Reversible via re-issuance; same re-grant-timing governance question as DB-role revocation. | Revoking operator-level access may be broader than the staff cohort alone if access is not scoped per account — open question. | Depends on whether "operator cannot act on account X" is testable per-account or only per-operator. | Plausible if a synthetic operator/account pairing can be tested. | Requires understanding Supabase's own operator-access model. | A real operator credential/access-scope change is itself a human-approval, provider-authentication-class action (`DEFERRED_EXTERNAL_GATES.md` §8). | None specific. | Confirmation of whether Supabase operator access can be scoped per account (`EXTERNAL_PREEXECUTION_REQUIRED`). | Can operator access actually be scoped to exclude specific accounts, or only revoked wholesale? |
| Process drain + ownership lease | Designed for a live service handing off an in-flight workload. | Does not map cleanly onto a human operator using a dashboard UI — there is no "process" to drain in the same sense. | N/A in the same sense. | Not obviously applicable. | N/A. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged likely not applicable. | Would require a lease concept inside the legacy system. | N/A. | None specific. | Same class as generation/epoch mechanisms. | Is there any analogous "session" or "lease" concept in how Supabase dashboard operator sessions work? |
| Equivalent independently-verifiable mechanism | Open by definition. | Depends entirely on the specific mechanism proposed. | Depends. | Depends. | Depends. | Depends. | Depends. | Depends. | Depends. | Would need its own dry-run design before `EV-H` could exercise it. | Depends entirely on the proposal. | Depends. | None yet — no specific proposal exists. | Whatever the specific mechanism requires. | What specific mechanism, if any, would be proposed under this catch-all? |

**No mechanism is chosen or ranked as a formal preference in this dossier.**
The two mechanisms whose verification method already has a directly
analogous local precedent (DB role/write-privilege revocation and credential
revocation) are simply the ones with the least new verification-technique
risk — this is an observation about verification-method maturity, not a
ruling on architectural fit, since both also carry open scope-leakage
questions of their own.

---

## 9. Policy Item 8 dossier — Rollback decision / observation window

| Field | Value |
|---|---|
| POLICY ITEM | 8 — Rollback decision / observation window |
| CANONICAL DECISION QUESTION | What is the bounded period after Stage-6 cutover during which traffic-fallback rollback is still safe? |
| CURRENT STATE | DRAFTED / NOT APPROVED / NOT RESOLVED |
| WHY APPROVAL IS NEEDED | §M36: "a bounded period after cutover during which traffic fallback is safe" is a runbook decision; Stage 6 is a scoped authority transfer, so the same open question applies to it. |
| CANONICAL SOURCE REFERENCES | `MIGRATION_ROADMAP.md` §M34 (cutover gates), §M36 (rollback strategy, read fresh in full); `DEFERRED_EXTERNAL_GATES.md` §5 row 8; runbook §4 row 8; proposal pack §8. |
| AVAILABLE LOCAL EVIDENCE | §M36's full model (`LOCAL_EXISTING`): the **reversible window** (traffic-fallback rollback still safe), the **forward-fix point** (past which re-enabling the old writer is disallowed), and **divergence accumulation** (target writes since cutover are preserved, never discarded, and are the input to either reconcile-forward or forward-fix). |
| EVIDENCE THAT DOES NOT YET EXIST | A written memo translating §M36's model into the specific Stage-6 staff-cohort context (`LOCAL_DERIVABLE`). |
| EXTERNAL / HOSTED EVIDENCE REQUIRED LATER | How fast a clean flag-off can happen in practice, and how quickly real divergence accumulates once Stage 6 is live (`LIVE_STAGE6_REQUIRED` — inherently circular with the decision, same class as Item 1's target-environment-traffic evidence). |
| DECISION ALTERNATIVES | (a) a fixed window; (b) a window bounded by the first detected divergence. No value chosen. |
| DRAFT ANALYSIS | Proposal pack §8 already drafted, as existing local analysis (LOW/MEDIUM confidence), the §M36-grounded relationship between the reversible window, the forward-fix point, and divergence accumulation, plus the observation that Items 1 and 8 share an evidence base per the canonical register. Referenced, not re-decided, here. |
| RISK COMPARISON | A window long enough that forward-fix becomes the only realistic outcome even for a trivial issue (applies to either alternative if miscalibrated). |
| REJECTION CONDITIONS | A window long enough that forward-fix becomes the only realistic outcome even for a trivial issue. |
| DEPENDENCIES | Shares an evidence base with Item 1 (`DEFERRED_EXTERNAL_GATES.md` §5 row 8's own "Evidence that should inform it" column) — should be considered alongside Item 1, not necessarily resolved to the same value. |
| DOWNSTREAM EV PACKAGES | None directly. Governs the post-cutover rollback decision (§M34/§M36), downstream of Stage-6 entry, not a pre-execution `EV` item. |
| INFORMATION REQUIRED FROM FUTURE APPROVAL AUTHORITY | Which alternative to adopt; how "first detected divergence" (alternative b) would be operationalized as a concrete trigger, if chosen; the window value. |
| APPROVAL QUESTIONS | Should Items 1 and 8 be resolved in the same review pass, given their shared evidence base? |
| INDEPENDENT REVIEW QUESTIONS | Does the recorded decision explain why the chosen window does not risk forward-fix becoming the only realistic outcome for a trivial issue? |
| REVALIDATION TRIGGERS | Any change to Item 1's decision (shared evidence base); any change to the target/legacy reconciliation tooling referenced by §M36. |
| CURRENT BLOCKERS | No real cutover-speed or divergence-accumulation data exists; Item 1 is unresolved (shared-evidence-base dependency). (`APPROVAL_AUTHORITY_ESTABLISHED` is now `YES` — `PROJECT_OWNER`, established `b76c58e2437d0b378df477d3924f5b1cf96572a8` — this no longer blocks the item; the evidence gaps above do.) |
| APPROVAL FIELDS | Approval actor: **EMPTY**. Approval timestamp: **EMPTY**. Approval authority evidence: **NOT YET AVAILABLE**. Independent reviewer: **EMPTY**. Reviewer result: **NOT YET AVAILABLE**. |
| DOSSIER READINESS | `NEEDS_EXTERNAL_EVIDENCE` |
| DECISION RESULT | NOT YET AVAILABLE |

---

## 10. Approval authority establishment preparation (NON-POLICY) — **[UPDATED: authority now ESTABLISHED]**

**`APPROVAL_AUTHORITY_ESTABLISHMENT_PREPARATION`** — this is **not** Policy
Item 9, not a gate ID, not an M8 state, and not a lifecycle state. Its sole
purpose was to list what evidence must exist before any of the 8 Policy
Items above could legitimately become **APPROVED** or **RESOLVED**.

**Historical note (preserved, not rewritten):** at the time this section
was originally drafted, no item's canonical approval owner was defined —
every row of `DEFERRED_EXTERNAL_GATES.md` §5 read
`APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, and the table below was
accordingly blank. **This gap is now closed**, per an explicit owner
governance decision recorded in
`docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` and
reflected canonically in `DEFERRED_EXTERNAL_GATES.md` §5 (commit
`b76c58e2437d0b378df477d3924f5b1cf96572a8`). The table below is updated to
record that fact — **it does not, by itself, approve or resolve any of the
8 Policy Items.** (Post-decision note: Item 5 was subsequently approved and
resolved by a separate, later `PROJECT_OWNER` act — §5 below and
`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_RECORD.md` — not by this §10
authority-establishment record itself. Items 1–4 and 6–8 remain 0/8
approved and 0/8 resolved.)

| Field | Value |
|---|---|
| Approval authority basis | An explicit owner governance decision — see `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` §1 |
| Approval role/person/committee | `PROJECT_OWNER` role (role-bound, not person-bound); current holder referenced only as `CURRENT_PROJECT_OWNER` — no personal name is the canonical authority |
| Scope of authority | `STAGE6_POLICY_DECISIONS_AND_ASSOCIATED_GOVERNANCE_APPROVALS` — does not extend to architecture (`PLATFORM_ARCHITECTURE.md` remains closed) or to bypassing evidence/security/M8-sequencing/writer-fencing requirements |
| Effective date | Commit `b76c58e2437d0b378df477d3924f5b1cf96572a8` |
| Evidence artifact | `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`; `DEFERRED_EXTERNAL_GATES.md` §5 (Canonical Approval Owner column, all 8 rows) |
| Independent verification | **COMPLETED / PASS** — the authority-establishment commit `b76c58e2437d0b378df477d3924f5b1cf96572a8` has passed independent governance audit, corrective independent governance audit, and final architecture/governance certification in the accepted governance lineage; this dossier does not introduce a separate certification artifact. *(Historical note, preserved and corrected for chronology: when the original pre-authority version of this §10 section was first drafted, the canonical approval owner was not yet defined and no authority-establishment audit/certification could therefore exist — that historical state predates commit `b76c58e2437d0b378df477d3924f5b1cf96572a8`. By the time the Item 6 post-authority reassessment (`979520910796e99893189b08e58b217e9e27cf82`) was authored, `b76c58e2437d0b378df477d3924f5b1cf96572a8` had already completed its independent audit, corrective audit, and final certification; that reassessment's own `NOT YET AVAILABLE` wording for this field was a stale metadata placeholder at the time it was written, not an accurate historical snapshot.)* |

`PLATFORM_ARCHITECTURE.md` still names no approval owner anywhere (that
remains true and unchanged — architecture is closed and does not govern
this question); `MIGRATION_ROADMAP.md` §M41's `Owner` column remains
risk-ownership vocabulary only, not canonical decision-approval authority.
The canonical approval owner is now established via
`DEFERRED_EXTERNAL_GATES.md` §5 and the governance record cited above —
**a role, `PROJECT_OWNER`, not a personal name** — consistent with that
record's own `PERSONAL_NAME_AS_CANONICAL_AUTHORITY: NO` /
`ROLE_BOUND_AUTHORITY: YES` model.

---

## 11. Master approval packet template (reusable — every approval-sensitive field blank)

| Field | Value |
|---|---|
| Policy item | *(which of Items 1–8)* |
| Decision question | *(reference the dossier's CANONICAL DECISION QUESTION)* |
| Proposed outcome | *(the specific value/mechanism/model being proposed for approval)* |
| Proposal version | *(a version tag/date for the specific proposal being reviewed)* |
| Evidence inventory | *(list of evidence items considered, each tagged per §0's classification scheme)* |
| Evidence freshness | *(when each evidence item was last verified — see each dossier's REVALIDATION TRIGGERS)* |
| Alternatives considered | *(reference the dossier's DECISION ALTERNATIVES)* |
| Risk comparison | *(reference the dossier's RISK COMPARISON)* |
| Rejected alternatives | *(which alternatives were not chosen, and why — not populated by this document)* |
| Rejection-condition check | *(explicit confirmation the proposed outcome does not trigger the dossier's REJECTION CONDITIONS)* |
| Dependencies satisfied | *(confirmation that this item's DEPENDENCIES, if any, are themselves resolved)* |
| Open questions | *(reference the dossier's APPROVAL QUESTIONS / INDEPENDENT REVIEW QUESTIONS)* |
| Approval authority evidence | **NOT YET AVAILABLE** — requires §10 (`APPROVAL_AUTHORITY_ESTABLISHMENT_PREPARATION`) to be satisfied first |
| Approval actor | **EMPTY** |
| Approval result | **NOT YET AVAILABLE** |
| Approval timestamp | **EMPTY** |
| Independent reviewer | **EMPTY** |
| Reviewer result | **NOT YET AVAILABLE** |
| Traceability reference | *(e.g. `DEFERRED_EXTERNAL_GATES.md` §5's register row, or the runbook §6 traceability log if the decision also produces evidence)* |
| Revalidation triggers | *(reference the dossier's REVALIDATION TRIGGERS)* |
| Resulting status | DRAFTED / PROPOSED ONLY (cannot become APPROVED/RESOLVED via this template alone) |

**Every approval-sensitive field above defaults to `NOT YET AVAILABLE` or
`EMPTY`. No approval evidence is fabricated anywhere in this document.**

---

## 12. Readiness matrix — Items 1–8

| Policy Item | Local analysis readiness | External evidence dependency | Approval authority dependency | Specific EV dependency | Current dossier state | Can be approved today? |
|---|---|---|---|---|---|---|
| 1 — Clean-window duration | Structural analysis drafted (proposal pack §1) | Real target-environment traffic; comparable Wave-0/1 windows | Yes | None directly (gates §4.3 exit evaluation) | `NEEDS_EXTERNAL_EVIDENCE` | **NO** |
| 2 — Max rejection threshold | Structural analysis drafted (proposal pack §2) | Real observed rejection rate at volume | Yes | None directly | `NEEDS_EXTERNAL_EVIDENCE` | **NO** |
| 3 — Max failure threshold | Method-level analysis drafted (proposal pack §3); §O36 gap confirmed fresh | Real observed failure rate at volume | Yes | None directly | `NEEDS_EXTERNAL_EVIDENCE` | **NO** |
| 4 — Min meaningful volume | Structural analysis drafted (proposal pack §4) | Real observed volume (circular with Item 6) | Yes | None directly, but gates §4.3 meaningfulness | `NOT_READY` (blocked on Item 6) | **NO** |
| 5 — Backlog/lag threshold | Path A: local investigation + draft `NOT_APPLICABLE` rationale complete (draft-supportable, `e1b2ba4`/`4e6b56e`); Path B has no design | Contingent on a hypothetical future async design | Yes | None (conditional/inapplicable today) | `LOCAL_DRAFT_READY` | **NO** |
| 6 — Cohort approval authority | Governance-model comparison drafted (proposal pack §6) | None to choose a model or the actual approver; roster/org input needed only for downstream real-cohort execution | Established (`PROJECT_OWNER`, `b76c58e2437d0b378df477d3924f5b1cf96572a8`) | `EV-B`, `EV-J` (downstream of resolution, not a prerequisite to it) | `RESOLVED` **[UPDATED, was `NEEDS_EXTERNAL_EVIDENCE`, was `NEEDS_APPROVAL_AUTHORITY` — see §6 above]** | **APPROVED — see §6** |
| 7 — Legacy writer-fencing mechanism | Most detailed comparison drafted (this document §8.1) | Real facts about the Supabase legacy path's internals | Yes | `EV-H` | `NEEDS_EXTERNAL_EVIDENCE` | **NO** |
| 8 — Rollback window | §M36-grounded analysis drafted (proposal pack §8) | Real cutover-speed/divergence data (circular with Item 1) | Yes | None directly | `NEEDS_EXTERNAL_EVIDENCE` | **NO** |

**HISTORICAL — no longer accurate as a blanket statement.** This table
predates both Item 5's and Item 6's resolution and was not updated at the
time of Item 5's decision either; it is preserved for its per-item local-
analysis columns, not as a live approval-status summary. As of this
dossier's current state (see §5 and §6 above, and the header `POLICIES
APPROVED` / `POLICIES RESOLVED` counts): Item 5 is `APPROVED`/`RESOLVED`
(`FORMAL_NOT_APPLICABLE`); Item 6 is `APPROVED`/`RESOLVED`
(`SINGLE_NAMED_APPROVER` / `CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`).
Items 1–4, 7, and 8 remain `NO`, unchanged, per their own dedicated
sections.

---

## 13. Provider / environment boundary

**Preserved:** `KPSS_OS_TEST_AS_STAGE6_TARGET: CANDIDATE_ONLY`. Nothing in
this document changes that classification. The `kpss-os-test` Supabase
project (`DEFERRED_EXTERNAL_GATES.md` §6) remains only a candidate; it is not
a deployed Spring target, not a qualified target, not a selected environment,
and not `targetProvisioned: true` evidence.

**No vendor is chosen anywhere in this document.** The following remain open
provider/environment decisions, untouched by this dossier round: hosting,
PostgreSQL provider, compute provider, secret manager, IdP, observability
backend. §7 above (Staff identity mechanism dossier) compares categories at
the evidence-requirement level only and selects none of them.

---

## 14. External execution boundary (hard fence)

**This dossier does NOT authorize:**

- `EV-A`, `EV-B`, `EV-C`, `EV-D`, `EV-E`, `EV-F`, `EV-G`, `EV-H`, `EV-I`, `EV-J`
- Provider access
- Billing
- Credential use
- Hosted deployment
- Real staff selection
- Writer-fencing activation
- Kill-switch activation
- External evidence collection
- `EXTERNAL_CERTIFIED`
- `TARGET_AUTHORITY`
- M8 advancement

No example anywhere in this document is presented as real hosted, provider,
external-certification, or production evidence. Where an illustrative shape
is used (e.g. the master approval packet's blank fields), it is a **format
only**, never populated data.

This dossier is local, free, non-external, evidence-**preparation** only. It
changes no governance state and grants no approval.
