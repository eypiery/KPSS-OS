# Wave 2 — Stage 6 Policy Decision Proposals (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / PREPARATION ONLY / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **APPROVAL** | **NOT GRANTED** |
| **POLICY DECISIONS RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT AUTHORIZED** |
| **APPROVAL OWNER** | **`APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`** |

**Companion of:** `docs/architecture/DEFERRED_EXTERNAL_GATES.md` §5 (the Policy
Decision Register) and `docs/observability/STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`
§4 (the same 8-item register, mirrored verbatim, no new decisions, no numeric
values assigned). This document adds a third, still-subordinate layer:
**drafted proposal material** for a future decision-maker to review — nothing
here is a decision.

**This document is NOT canonical.** It does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain described in
`docs/architecture/README.md`, and is not listed in that README's canonical
Documents table. If anything here ever conflicts with
`PLATFORM_ARCHITECTURE.md`, `MIGRATION_ROADMAP.md`, or
`DEFERRED_EXTERNAL_GATES.md`, those documents are authoritative and this one
is wrong. No canonical document has been modified to create this one.

**What this document is:** drafted / proposed candidate material — decision
alternatives, trade-offs, risks, evidence inputs, and open questions — for
each of the 8 Policy Decision Register items, prepared so a future approver
has less work to do once approval authority exists.

**What this document is NOT:**
- It does not approve, resolve, or certify any policy decision.
- It does not select real staff, name real people, or create cohort membership.
- It does not select a legacy writer-fencing mechanism.
- It does not select a hosted provider, environment, or vendor.
- It does not collect, simulate, or imply external evidence.
- It does not change `targetProvisioned`, `EXTERNAL_CERTIFIED`,
  `TARGET_AUTHORITY`, Account Lifecycle M8, or any other governance state.
- It does not assign or invent a canonical approval owner.

---

## 0. Decision status model (explanatory legend — NOT a repository state machine)

**EXPLANATORY MODEL ONLY. NOT A REPOSITORY STATE MACHINE.** This legend exists
so a reader of this document knows what each status word means; it is not a
new canonical vocabulary and does not replace or extend `DEFERRED_EXTERNAL_GATES.md`'s
enums (§2) or the runbook's `NOT_COLLECTED` / `PREPARATION_ONLY` states.

| State | Meaning |
|---|---|
| **DRAFTED** | A proposal exists; no approval implied. |
| **PROPOSED** | A candidate decision is prepared for review. |
| **APPROVED** | Valid approval authority has approved, and approval evidence is recorded. |
| **RESOLVED** | The decision has both an accepted value/outcome **and** valid approval evidence. |

Every item in this document is **DRAFTED** or, at most, **PROPOSED**. Nothing
in this document is or can become **APPROVED** or **RESOLVED** by virtue of
being written here.

---

## 0.1 Approval authority prerequisite

`APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` means: **the canonical repository
does not currently identify the approval owner for this decision.** It does
**not** mean nobody has authority, no approver exists, or organizational
approval is impossible.

**`APPROVAL_AUTHORITY_ESTABLISHED`** is a governance prerequisite, not a new
Policy Decision item and not a new gate ID: before any item in this document
(or in `DEFERRED_EXTERNAL_GATES.md` §5) can count as **APPROVED** or
**RESOLVED**, a valid approval authority must be identified by a separate,
out-of-band governance act, and approval evidence from that authority must
exist. This document does not perform that act, does not name a person, job
title, committee, or company officer as that authority, and does not add a
new Account Lifecycle M8 state. Drafting proposals below in no way requires
or assumes that prerequisite is satisfied.

**Canonical narrow separation-of-duties rules already in force** (this
document does not broaden them):
- the evidence collector is never the independent reviewer of the same item
  (runbook §2 schema field, §5 checklist, §6 `reviewer` field);
- policy decisions require independent review where the Register specifies it
  (every row's "Approval evidence required" column in `DEFERRED_EXTERNAL_GATES.md`
  §5 says "reviewed independently");
- Policy Item 6 specifically bars a prospective cohort member from approving
  their own inclusion (§5 row 6's Rejection condition).

---

## 1. Policy Item 1 — Clean-window duration

| Field | Value |
|---|---|
| Policy Decision ID / Number | 1 |
| Canonical decision statement | Clean-window **duration** for the `DEFERRED_EXTERNAL_GATES.md` §4.3 exit evaluation. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | §M34's exit gate ("a sustained clean window") is meaningless without a bound — too short risks a false-clean read, too long delays every later wave with no safety benefit. |
| Canonical evidence inputs | Comparable Wave-0/Wave-1 shadow-comparison windows once they exist; real observed traffic volume at the target environment. |
| Decision alternatives | (a) a fixed calendar duration; (b) a volume-based duration (ends once Item 4's minimum volume is reached); (c) a hybrid (whichever is longer). |
| Trade-offs | A fixed duration is simple to state but can complete on near-zero traffic; a volume-based duration guarantees a meaningful sample but has no calendar ceiling; a hybrid trades simplicity for both guarantees. |
| Risks of each alternative | (a) false-clean read if traffic is thin; (b) an unbounded wait if traffic never reaches the floor; (c) none beyond added specification complexity. |
| Rejection conditions | A duration that could plausibly complete with near-zero traffic (must pair with Item 4). |
| Dependencies | Item 4 (minimum meaningful volume) — explicitly paired in the canonical rejection condition. Item 8 (rollback window) shares the same evidence inputs per §5 row 8 and should be considered alongside this item, not necessarily resolved with the same value. |
| Which EV package(s), if any, it gates | None directly. It gates the `DEFERRED_EXTERNAL_GATES.md` §4.3 canary-clean exit evaluation, which is post-entry (§4.2 data), not a pre-execution EV-A…EV-J item. |
| When it must be resolved | Before any live Stage-6 canary observation window (`DEFERRED_EXTERNAL_GATES.md` §4.2/§4.3) begins. |
| Approval evidence required | A recorded decision record naming the duration and its rationale, reviewed independently. |
| Independent review evidence required | Independent review of the same recorded decision record (no separate canonical field beyond "reviewed independently"). |
| Open questions | Whether the hybrid alternative should require Item 4's floor to be met, or only benefit from it being met sooner; this document does not resolve that. |
| Draft recommendation | A structural (non-numeric) observation only: alternative (c) hybrid is the only alternative that cannot, by construction, satisfy the canonical rejection condition ("could plausibly complete with near-zero traffic") without also satisfying Item 4's volume floor. No duration value is proposed. |
| Recommendation confidence | LOW — structurally grounded in the canonical rejection condition, but no real operational traffic data exists yet to validate it. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

---

## 2. Policy Item 2 — Maximum rejection threshold

| Field | Value |
|---|---|
| Policy Decision ID / Number | 2 |
| Canonical decision statement | Maximum **rejection** threshold. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | Separates ordinary noise from a signal the canary should halt on. |
| Canonical evidence inputs | The local `Stage5FailClosedValidationIT` / `Stage6FailClosedIT` rejection-reason taxonomy, re-observed at real volume. |
| Decision alternatives | (a) a flat rate; (b) a rate scoped per rejection-reason category. |
| Trade-offs | A flat rate is simpler to state and monitor; a per-category rate can distinguish an expected-noise reason (e.g. a bounded `INDETERMINATE` outcome) from a reason that indicates a real defect, at the cost of more bookkeeping. |
| Risks of each alternative | Too loose → masks a real defect; too tight → false halts on ordinary noise (applies to both alternatives at the wrong setting). |
| Rejection conditions | A threshold that would never trigger given the approved cohort's expected volume. |
| Dependencies | Indirectly related to Item 6 (cohort size shapes "expected volume," per this item's own rejection condition) — not stated as a hard canonical dependency the way Item 4 → Item 6 is. |
| Which EV package(s), if any, it gates | None directly named in the runbook's EV prerequisite fields. Required before `READY_FOR_EXTERNAL_AUDIT` (runbook §5) and before any live canary window. |
| When it must be resolved | Before any live Stage-6 canary observation window begins. |
| Approval evidence required | Recorded decision record + rationale, reviewed independently. |
| Independent review evidence required | Independent review of the same recorded decision record. |
| Open questions | Whether category-scoping should follow the exact `EV-C` verification-matrix scenario taxonomy (C1–C11) if categorization is chosen — this document does not decide the categorization scheme. |
| Draft recommendation | A structural observation only: the `EV-C` verification matrix (runbook §3) already enumerates rejection scenarios with materially different causes (ambiguity, timeout, outage, malformed response, rate limit) — a per-category threshold could avoid conflating an expected-noise category with a real-defect category. This is offered as a consideration, not a value. |
| Recommendation confidence | LOW — this is an inference from the existing `EV-C` matrix structure, not a canonically stated preference. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

---

## 3. Policy Item 3 — Maximum failure threshold

| Field | Value |
|---|---|
| Policy Decision ID / Number | 3 |
| Canonical decision statement | Maximum **failure** threshold. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | Distinguishes a transient blip from a genuine defect that should stop admissions. |
| Canonical evidence inputs | §O36-style SLO framing scoped to this gate — **confirmed by a fresh read of `PLATFORM_ARCHITECTURE.md` §O35/§O36**: Account Lifecycle has no existing SLO-tier row of its own in the §O36 canonical target table (rows 1–12 cover Learning, Assessment, Content Delivery, Game Core, AI, etc.; none names Account Lifecycle or Stage-6 suspend/reactivate commands). |
| Decision alternatives | (a) a flat rate; (b) a burn-rate-style multi-window approach (§O39 **method**, not its specific numbers). |
| Trade-offs | A flat rate is simple but reacts the same way to a brief spike as a sustained problem; a multi-window burn-rate approach (§O39) pages fast on a fast burn and tickets a slow burn, matching how the rest of the platform already alerts. |
| Risks of each alternative | Same class of risk as Item 2 (too loose masks a defect; too tight false-halts on noise). |
| Rejection conditions | Same class as Item 2 (a threshold that would never trigger given expected volume). |
| Dependencies | None stated canonically beyond the shared evidence class with Item 2. |
| Which EV package(s), if any, it gates | None directly named. Required before `READY_FOR_EXTERNAL_AUDIT` and before any live canary window. |
| When it must be resolved | Before any live Stage-6 canary observation window begins. |
| Approval evidence required | Recorded decision record + rationale, reviewed independently. |
| Independent review evidence required | Independent review of the same recorded decision record. |
| Open questions | §O39 explicitly leaves burn multipliers and window sizes as unlocked operational tuning — this document does not propose numbers for either alternative. |
| Draft recommendation | `PLATFORM_ARCHITECTURE.md` §O39 already **locks** the multi-window, multi-burn-rate **methodology** platform-wide ("not raw static threshold alerts alone"). Adopting that already-locked method (alternative (b)) for consistency with the rest of the platform's alerting posture is a structural, method-only preference — no burn multiplier or window size is proposed. |
| Recommendation confidence | MEDIUM — §O39's method lock is explicit and platform-wide; nothing canonical suggests Account Lifecycle should deviate from it. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

---

## 4. Policy Item 4 — Minimum meaningful command/event volume

| Field | Value |
|---|---|
| Policy Decision ID / Number | 4 |
| Canonical decision statement | Minimum meaningful **command/event volume**. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | Directly closes the observability gap named `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` (open Low) — a window must have SEEN enough traffic to mean anything. |
| Canonical evidence inputs | The approved cohort size (Item 6) × expected command frequency for that cohort. |
| Decision alternatives | (a) a fixed minimum command count; (b) a minimum-active-cohort-member-fraction. |
| Trade-offs | A fixed count is simple but can be miscalibrated if the eventual cohort is smaller or larger than assumed; a fraction-of-cohort floor scales automatically with whatever cohort size Item 6 eventually approves, at the cost of needing that cohort size to be known first. |
| Risks of each alternative | (a) miscalibration risk if the cohort size assumption is wrong; (b) requires Item 6 resolved before the fraction can be evaluated in practice. |
| Rejection conditions | A volume floor of zero or near-zero. |
| Dependencies | **Item 6 (explicit, canonical)** — the evidence inputs column names the approved cohort size directly. |
| Which EV package(s), if any, it gates | None directly named. It is the required precondition for treating `DEFERRED_EXTERNAL_GATES.md` §4.3's "clean" exit evaluation as meaningful — a window with near-zero traffic must not be read as clean **because**, at near-zero volume, the exit gate's zero-tolerance bullets (zero isolation violations, zero illegal transitions, etc.) are trivially true whether or not the system actually works; they provide no real assurance without a volume floor. |
| When it must be resolved | Before any live Stage-6 canary observation window begins. |
| Approval evidence required | Recorded decision record + rationale, reviewed independently. |
| Independent review evidence required | Independent review of the same recorded decision record. |
| Open questions | This item cannot be meaningfully evaluated in practice until Item 6 is resolved (cohort size known) — this document does not resolve either. |
| Draft recommendation | A structural observation only: alternative (b) ties the floor to whatever cohort size Item 6 eventually approves rather than a number chosen before that cohort exists, reducing the risk of a stale fixed count. No count or fraction value is proposed. |
| Recommendation confidence | LOW — reasonable on its face, but Item 6 must resolve first for this to be evaluable at all. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

---

## 5. Policy Item 5 — Backlog / lag threshold (conditional)

| Field | Value |
|---|---|
| Policy Decision ID / Number | 5 |
| Canonical decision statement | **Backlog/lag** threshold, if applicable. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | Only relevant if a future Stage-6 design reintroduces an async/event-fed element; the current command-driven design (`Stage6AccountCommandService`) has no backlog concept. |
| Canonical evidence inputs | Whether Stage-6's real design stays synchronous-command-only or gains an async element. |
| Decision alternatives | **Path A — synchronous design retained:** a candidate formal `NOT_APPLICABLE` proposal (not marked now — see below). **Path B — async design introduced:** a backlog/lag threshold decision becomes required, using the same class of evidence and rejection-condition discipline as Items 1–4. |
| Trade-offs | N/A while Path A holds; if Path B is ever adopted, the trade-offs mirror Items 1–4 (flat vs. scoped, simplicity vs. sensitivity). |
| Risks of each alternative | Path A: none while the design stays synchronous. Path B: a design change adopted without ever making this decision — the canonical rejection condition for this item. |
| Rejection conditions | A design change is adopted without ever making this decision. |
| Dependencies | Depends entirely on a future, separate architectural decision (whether Stage-6 gains an async element) that this document does not make and has no basis to anticipate. |
| Which EV package(s), if any, it gates | None. Conditional — "not applicable to the current synchronous command-driven design" per canonical text. |
| When it must be resolved | Before any asynchronous Stage-6 design requiring a backlog/lag policy is approved — only if such a design is adopted; not applicable to the current synchronous design. |
| Approval evidence required | Recorded decision record, only if/when an async design is proposed. |
| Independent review evidence required | Independent review of that same future recorded decision, if it is ever produced. |
| Open questions | Whether a future async element is ever introduced at all — genuinely unknown, not a drafting gap. |
| Draft recommendation | **None recorded here.** Per explicit instruction, a `NOT_APPLICABLE` classification is **not** marked in this document — it requires a future, separate, formally recorded decision, even though the current design is synchronous today. |
| Recommendation confidence | NONE |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

---

## 6. Policy Item 6 — Approved staff cohort selection / approval authority

**Kept strictly separate from `STAFF_IDENTITY_MECHANISM` (§6.1 below), which is
an open technical/provider decision, not this policy item.**

| Field | Value |
|---|---|
| Policy Decision ID / Number | 6 |
| Canonical decision statement | Approved staff cohort **selection / approval authority**. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | No self-enrollment is permitted (§B of `DEFERRED_EXTERNAL_GATES.md` §4.1); someone concrete must approve who is in scope, and revoke them. |
| Canonical evidence inputs | Organizational staff roster; the smallest practical initial set. |
| Decision alternatives | (a) a single named approver; (b) a two-person rule; (c) a committee. |
| Trade-offs | A single approver is fastest to operate but concentrates risk; a two-person rule adds friction but structurally prevents one person from both proposing and approving their own inclusion; a committee is slowest but spreads accountability furthest. |
| Risks of each alternative | (a) a single approver who is also a prospective member creates exactly the barred self-approval scenario; (b) coordination overhead for a small cohort; (c) slowest to operate, may be disproportionate for "the smallest practical initial cohort." |
| Rejection conditions | An approver who is also a prospective cohort member approving themselves. |
| Dependencies | Must be resolved before the staff-identity-source mechanism (§6.1) is implemented and before any cohort member is approved. |
| Which EV package(s), if any, it gates | **`EV-B`** (prerequisite: "Policy Decision item 6 resolved" — the mechanism itself is a Policy Item 6 output) and **`EV-J`** (prerequisite: "`EV-B` PASS; Policy Decision item 6 resolved"). |
| When it must be resolved | Before the staff-identity-source mechanism is implemented and before any cohort member is approved (`EV-B`, `EV-J`). |
| Approval evidence required | The `EV-J` record set, independently reviewed. |
| Independent review evidence required | Reviewer independently confirms no self-enrollment path exists and each record has a real (non-self) approver (runbook `EV-J` independent-reviewer requirement). |
| Open questions | Whether the approval authority for Item 6 itself is the same authority contemplated by `APPROVAL_AUTHORITY_ESTABLISHED` (§0.1) generally, or a narrower role — this document does not decide either. |
| Draft recommendation | A structural observation only: alternative (b), the two-person rule, more directly forecloses the canonical rejection condition (self-approval) than a single named approver does, since no single person can both propose and approve under it. No approver is named or selected. |
| Recommendation confidence | MEDIUM — this follows directly from the canonical rejection condition's own logic, though it does not resolve who the two people would be. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

**No real staff names, no selected cohort members, and no canonical approver
are recorded anywhere in this document — this is a governance-model proposal
only.**

### 6.1 Staff identity mechanism — options (NOT Policy Item 6; open technical / provider decision)

This is the technical mechanism `EV-B`/`EV-C` describe: a real `StaffCohortPort`
adapter, server-side bound to the JWT `sub` / canonical user UUID, never a
client-supplied claim, failing closed (`INDETERMINATE`, never `STAFF`) on
ambiguity, timeout, malformed response, or outage (`DEFERRED_EXTERNAL_GATES.md`
§4.1 category B/C). It is distinct from *who may approve* cohort membership
(Policy Item 6) — it is *how the system technically checks* membership.

| Category | Description | Assessed against canonical EV-B/EV-C requirements |
|---|---|---|
| Server-side allow-list / config | A server-held list of member UUIDs, checked directly, no third party. | Simplest to make server-side-bound and auditable; add/remove/revoke governance (§B) would be whatever process edits the list — still needs Item 6's approval-authority answer, not a specific technology. |
| Provider-backed source | An existing provider's role/group membership API queried server-side for the checked UUID. | Must independently satisfy the full `EV-C` verification matrix (C1–C11 — malformed response, timeout, outage, rate limit, revocation, forged-claim rejection) before being treated as correct; canonical text does not name a provider. |
| External IdP-backed membership | An external identity provider's group/claim, resolved server-side (never trusting a client-supplied claim). | Same `EV-C` matrix applies; adds a dependency on the IdP's own outage/rate-limit behavior, which `EV-C` scenario C6/C8 explicitly requires failing closed against. |

**No category is selected here.** Whichever is chosen later must still pass
the full `EV-C` verification matrix and the `EV-B` governance/audit-trail
requirements before it can be treated as correct — this document does not
shortcut that.

---

## 7. Policy Item 7 — Legacy staff-account writer-fencing mechanism

**This is the single hardest open item** (`DEFERRED_EXTERNAL_GATES.md` §4.1
category H). **No mechanism is selected in this document.**
`EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM` is preserved unchanged
— which environment `EV-H`'s controlled dry run needs depends on which
mechanism below is eventually approved.

| Field | Value |
|---|---|
| Policy Decision ID / Number | 7 |
| Canonical decision statement | Legacy staff-account **fencing mechanism**. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | §4.1 category H — the single hardest open item; §M35 leaves the mechanism choice open per context. |
| Canonical evidence inputs | The §M35 mechanism/verification menus, evaluated against how the real legacy suspension path is actually operated (Supabase dashboard today). |
| Decision alternatives | The full §M35 menu, scoped to fencing **only** the staff cohort's accounts on the legacy (Supabase dashboard/operator) suspension path — see the comparison matrix below. |
| Trade-offs | See comparison matrix below — each mechanism trades operational fit against how cleanly it maps onto a third-party admin dashboard rather than a service this repository owns end-to-end. |
| Risks of each alternative | See comparison matrix below (scope-leakage and ambiguity columns). |
| Rejection conditions | A mechanism with no independent-verification method. |
| Dependencies | `EV-H`'s environment requirement depends on this decision (`EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM`). |
| Which EV package(s), if any, it gates | **`EV-H`** (prerequisite: "`EV-A`, `EV-B`, `EV-E` PASS. Policy Decision item 7 resolved — the mechanism itself is not chosen by this runbook."). |
| When it must be resolved | Before the legacy staff-account writer-fencing mechanism is implemented and independently dry-run verified (`EV-H`). |
| Approval evidence required | The `EV-H` drill result, independently reviewed. |
| Independent review evidence required | A reviewer distinct from the operator who ran the drill independently re-attempts the stale-owner mutation against the same fenced test account (runbook `EV-H`, "YES, mandatory, no exception"). |
| Open questions | §M35's mechanisms are described generically for a cutover between an old and new **service**; several (deployment-generation fencing, epoch fencing, command-owner generation) are not obviously applicable to fencing a **third-party admin dashboard** (Supabase) rather than a service this repository operates end-to-end. This document flags that mismatch; it does not resolve it. |
| Draft recommendation | **None.** Given this is the runbook's own highest-risk item and the open question above (canonical mechanisms not all mapping cleanly onto a third-party dashboard), this document declines to propose a preliminary preference. |
| Recommendation confidence | NONE — deliberately withheld. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

### 7.1 §M35 mechanism comparison matrix (informational — no selection made)

Scope reminder: the fence must apply **only** to the staff cohort's accounts
on the legacy path; non-staff accounts must remain mutable via legacy
throughout (`DEFERRED_EXTERNAL_GATES.md` §4.1 category H).

| Mechanism (§M35) | One-writer guarantee | Stale legacy mutation rejection | Auditable activation | Auditable deactivation | Reversibility | Scope-leakage risk | Ambiguity detection | Compatibility with `EV-H` controlled dry run |
|---|---|---|---|---|---|---|---|---|
| Routing removal | Depends on whether the legacy path is reachable other than through the routed edge (e.g. a direct Supabase dashboard action may bypass application-level routing entirely). | Only if the legacy write path is *exclusively* reachable through the routed edge. | Route-config change can be logged. | Same. | High — routing is easy to restore. | If routing removal cannot cover every legacy entry point (e.g. the dashboard itself), scope-leakage risk is **high** for this specific legacy system. | Straightforward if the route is the only path; weak otherwise. | Plausible if a synthetic test account can be routed identically to a real one. |
| Feature / ownership switch | Strong, if the switch is checked on every legacy mutation path, including direct dashboard actions. | Same condition. | Switch-flip can be logged. | Same. | High. | Depends entirely on whether the legacy suspension path (dashboard) itself consults the switch — open question, not confirmed canonically for Supabase's dashboard UI. | Straightforward if the switch state is queryable. | Plausible. |
| DB role / write-privilege revocation | Strong — a revoked role cannot write regardless of which UI/path is used, because the constraint is enforced at the database, not the application. | Strong, for the same reason. | A privilege-grant change is a recordable DDL/DML event. | Same. | Reversible via re-grant, but re-grant timing itself needs governance. | Scoping to *only* the staff cohort's rows (not the whole table/context) needs a row-level or per-account mechanism — flagged as an open question, since a role-level revocation is naturally table-scoped, not row-scoped. | The `Stage5PrivilegeMatrixIT` / `Stage6FailClosedIT` class of catalog-based check (`has_table_privilege`, etc.) already gives an independent verification method (per `EV-E`'s accepted local technique). | Directly compatible with `EV-H`'s "DB-role write test" verification listed in §M35. |
| Deployment-generation fencing | Designed for fencing a stale instance of a service this repository deploys — does not obviously apply to a third-party dashboard with its own deployment lifecycle. | Not applicable in the same sense. | N/A to a third-party dashboard. | N/A. | N/A. | Not a natural fit for this specific legacy system. | Not a natural fit. | Flagged as likely **not applicable** to the Supabase-dashboard case — open question. |
| Epoch fencing | Same class of concern as deployment-generation fencing — designed for a service/context this repository owns (e.g. a sharded placement resolver), not a third-party dashboard. | Not obviously applicable. | N/A. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged as likely **not applicable** — open question. |
| Command-owner generation | Same concern — assumes a command router this repository controls; the legacy path is a third-party dashboard, not a command router this repository owns. | Not obviously applicable. | N/A. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged as likely **not applicable** — open question. |
| Credential revocation | Strong if the legacy dashboard's operator access is itself credential-gated and that credential can be revoked/rotated for the fenced scope only. | Strong, if operator credentials are the only path to legacy mutation. | A credential-revocation event is recordable. | Same. | Reversible via re-issuance, with the same re-grant-timing governance question as DB-role revocation. | Revoking operator-level access may be **broader than the staff cohort alone** if the legacy dashboard's access model is not scoped per-account — flagged as an open scope-leakage question. | Depends on whether "operator can no longer act on account X" can be tested per-account or only per-operator. | Plausible if a synthetic operator/account pairing can be tested. |
| Process drain + ownership lease | Designed for a live service handing off an in-flight workload — does not map cleanly onto a human operator using a dashboard UI, who has no "process" to drain in the same sense. | Not obviously applicable. | N/A in the same sense. | N/A. | N/A. | Not a natural fit. | Not a natural fit. | Flagged as likely **not applicable** — open question. |
| Equivalent independently-verifiable mechanism | Open by definition — §M35 explicitly allows "any mechanism whose effect can be independently proven." | Depends entirely on the specific mechanism proposed. | Depends. | Depends. | Depends. | Depends. | Depends. | Depends — would need its own dry-run design before `EV-H` could exercise it. |

**Read of the matrix (observation, not a recommendation):** of the nine
canonical §M35 mechanisms, **DB role / write-privilege revocation** and
**credential revocation** are the two whose verification method (§M35's
"DB-role write test") already has a directly analogous, already-accepted
local precedent (`EV-E`'s privilege-matrix technique). The three
generation/epoch-style mechanisms appear, on the available canonical
description, designed for a service this repository operates end-to-end
rather than a third-party dashboard — this is flagged as an open question for
whoever resolves Item 7, not a ruling that they cannot be adapted. **No
mechanism is chosen or ranked as a formal preference.**

---

## 8. Policy Item 8 — Rollback decision / observation window

| Field | Value |
|---|---|
| Policy Decision ID / Number | 8 |
| Canonical decision statement | Rollback decision / observation window. |
| Current status | DRAFTED / NOT APPROVED / NOT RESOLVED |
| Why the decision exists | §M36: "a bounded period after cutover during which traffic fallback is safe (runbook decision)" — Stage 6 is a scoped authority transfer, so the same open question applies to it. |
| Canonical evidence inputs | The same evidence that informs Item 1, plus how fast a clean flag-off can happen before real divergence accumulates once Stage 6 is live. |
| Decision alternatives | (a) a fixed window; (b) a window bounded by the first detected divergence. |
| Trade-offs | A fixed window is predictable but may outlast or undershoot the point where reconciliation is still cheap; a divergence-bounded window adapts to what actually happens but is harder to state as a simple operational rule in advance. |
| Risks of each alternative | A window long enough that forward-fix becomes the only realistic outcome even for a trivial issue (the canonical rejection condition, applicable to either alternative if miscalibrated). |
| Rejection conditions | A window long enough that forward-fix becomes the only realistic outcome even for a trivial issue. |
| Dependencies | Shares its evidence base with Item 1 (clean-window duration) per the canonical "Evidence that should inform it" column — the two should be considered together, though not necessarily resolved to the same value. |
| Which EV package(s), if any, it gates | None directly. Governs the post-cutover rollback decision (§M34/§M36), which is downstream of Stage-6 entry, not a pre-execution EV item. |
| When it must be resolved | Before any live Stage-6 canary observation window begins. |
| Approval evidence required | Recorded decision record + rationale, reviewed independently. |
| Independent review evidence required | Independent review of the same recorded decision record. |
| Open questions | How exactly "first detected divergence" (alternative b) would be operationalized as a trigger — this document does not design that mechanism. |
| Draft recommendation | A sequencing observation only, grounded in §M36's own model: the **reversible window** is the period in which traffic-fallback rollback is still "safe" and, if a reverse-sync were ever designed, could still cleanly apply; past the **forward-fix point**, §M36's default posture switches to forward-fix and re-enabling the old writer is explicitly disallowed; the longer the target operates as authoritative before a rollback decision, the more **divergence accumulates** that a reverse-sync would need to reconcile (per §M36's own flow: target writes since cutover are preserved, never discarded, and are the input to either reconcile-forward or forward-fix). Because Items 1 and 8 share an evidence base, resolving them in the same review pass (not necessarily to the same value) is suggested. No window value is proposed. |
| Recommendation confidence | LOW/MEDIUM — the shared-evidence-base observation is explicit in canonical text (§5 row 8); the sequencing suggestion beyond that is this document's own inference. |
| Approval owner | `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` |
| Decision state | DRAFTED / PROPOSED ONLY |

---

## 9. Approval package template (reusable — blank)

This is the shape a future, real approval record would take. **Every
approval-specific field below is intentionally left empty.** No approval
evidence is fabricated anywhere in this document.

| Field | Value |
|---|---|
| Policy item | *(which of Items 1–8)* |
| Proposed outcome | *(the specific value/mechanism/model being proposed for approval)* |
| Alternatives considered | *(reference this document's comparison for that item)* |
| Evidence reviewed | *(what real evidence, if any, informed the proposal)* |
| Risks | *(reference this document's risk column for that item)* |
| Rejection conditions | *(reference this document's rejection-condition column for that item)* |
| Why this outcome is preferred | *(rationale, if any — may be none)* |
| Approval authority evidence | **NOT YET AVAILABLE** — requires `APPROVAL_AUTHORITY_ESTABLISHED` (§0.1) first |
| Approval actor | **EMPTY** |
| Approval timestamp | **EMPTY** |
| Independent reviewer | **EMPTY** |
| Reviewer result | **NOT YET AVAILABLE** |
| Resulting decision status | DRAFTED / PROPOSED ONLY (cannot become APPROVED/RESOLVED via this template alone) |
| Traceability reference | *(where this record would be attached — e.g. `DEFERRED_EXTERNAL_GATES.md` §5's register row, or the runbook §6 traceability log if the decision also produces evidence)* |
| Revalidation triggers | *(what would make this decision stale — e.g. a cohort-size change for Item 4, a provider-configuration change for staff-identity-mechanism decisions)* |

---

## 10. Appendix — non-policy provider / environment decisions

These are **not** Policy Decision Register items. They are open
implementation/vendor choices explicitly left open by
`DEFERRED_EXTERNAL_GATES.md` §9's Portability principle and related sections.
No vendor is chosen here.

| Decision | Classification | Why |
|---|---|---|
| Hosted target environment (staging vs. production-readonly vs. other) | `OPEN_PROVIDER_DECISION` | `DEFERRED_EXTERNAL_GATES.md` §9: topology "as chosen at provisioning time... an infrastructure decision, not a locked Final Target Architecture requirement." |
| Hosted PostgreSQL / provider | `OPEN_PROVIDER_DECISION` | Same §9 principle: "Dedicated provider PostgreSQL / Supabase database / project topology, as chosen at provisioning time." |
| Hosted compute (where the Spring modular monolith runs) | `OPEN_PROVIDER_DECISION` | No canonical document names a compute provider or platform for this. |
| Staff identity mechanism (technical category) | `OPEN_PROVIDER_DECISION` | See §6.1 above — categories are compared, none selected. |
| Secret-storage product / mechanism | `CANONICALLY_FIXED_PATTERN` (property) / `OPEN_PROVIDER_DECISION` (product) | The **property** is fixed: `DEFERRED_EXTERNAL_GATES.md` §4.1 category D requires "secret injection via the platform's per-workload scoped mechanism — no secret baked into a container image." The specific **product** implementing that property is not named canonically. |
| OTLP / observability backend | `CANONICALLY_FIXED_PATTERN` (protocol) / `OPEN_PROVIDER_DECISION` (backend product) | The **integration** is fixed: the runbook's `EV-G` already requires `Stage6CanaryTelemetry`'s real (non-noop) `OpenTelemetry`/OTLP wiring. The specific backend **product** it exports to is "as chosen at provisioning time" (same pattern as `W0-EXT-RED-BASELINE`). |

**Preserved:** `KPSS_OS_TEST_AS_STAGE6_TARGET: CANDIDATE_ONLY`. The
`kpss-os-test` Supabase project (`DEFERRED_EXTERNAL_GATES.md` §6, ref
`phdjqdsylbouexulzbjj`) appears in the repository only as closed PITR
evidence. No canonical document designates it as the Spring Account Lifecycle
Stage-6 target. It is not a deployed Spring target, not a qualified target,
not a selected environment, and not `targetProvisioned: true` evidence.

---

## 11. Evidence execution boundary (hard fence)

**This proposal pack does NOT authorize, perform, simulate, or imply any of
the following:**

- Execution of `EV-A`, `EV-B`, `EV-C`, `EV-D`, `EV-E`, `EV-F`, `EV-G`, `EV-H`,
  `EV-I`, or `EV-J`.
- Contact with any external provider (Supabase or otherwise).
- Any billing, cost, or spend action.
- Use, creation, rotation, or viewing of any credential or secret value.
- Collection of any external evidence of any kind.
- Selection or approval of any real staff member or cohort.
- Activation of any legacy writer-fencing mechanism.
- Activation of any kill switch.
- Real Stage-6 execution or entry.
- `EXTERNAL_CERTIFIED` status of any kind.
- `TARGET_AUTHORITY` of any kind.
- Advancement of Account Lifecycle M8 beyond `LEGACY_AUTHORITY`.

This document is local, free, non-external, drafting-only preparation. It
changes no governance state.
