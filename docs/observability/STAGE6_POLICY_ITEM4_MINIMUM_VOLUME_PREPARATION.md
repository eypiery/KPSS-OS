# Wave 2 — Stage 6 Policy Item 4 Minimum Meaningful Volume Methodology Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL POLICY METHODOLOGY PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICY ITEM** | **4 — MINIMUM MEANINGFUL COMMAND / EVENT VOLUME** |
| **POLICY4_DECISION** | **NOT MADE** |
| **POLICY4_APPROVED** | **NO** |
| **POLICY4_RESOLVED** | **NO** |
| **POLICY4_READINESS** | **NOT_READY** |
| **NUMERIC_THRESHOLD_SELECTED** | **NO** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT_AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT_AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `abeb3de701b45bff25b9798a3b5ded8706cc83b0` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`, or any canonical architecture document.
No source code, migration, config, or test is modified by this document.
**No numeric value of any kind — count, duration, percentage, rate,
percentile, or significance level — is assigned anywhere below.** Every
quantity is a symbolic variable name only.

---

## 0. Purpose

Answer only: *"What methodology, symbolic formulas, evidence model,
dependency model, and future decision criteria would Policy Item 4 need
before an authorized governance process could evaluate it?"*

This document does **not** answer *"what is the minimum meaningful
volume?"* — `POLICY4_DECISION` remains `NOT MADE` throughout, exactly as it
enters this round.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE,
SPECIFY, MODEL, DOCUMENT, DERIVE, PACKAGE_FOR_REVIEW. **Forbidden verbs,
never used to mean an actual outcome below:** SELECT, APPROVE, RESOLVE,
AUTHORIZE, CERTIFY, FINALIZE, CHOOSE_NUMERIC_THRESHOLD,
RUN_PRODUCTION_CANARY, COLLECT_EXTERNAL_EVIDENCE.

---

## 1. Policy Item 4 canonical definition

Reproduced fresh this round from `DEFERRED_EXTERNAL_GATES.md` §4.3 and §5
row 4 (not restated from memory of prior sessions):

| Fact | Classification | Evidence |
|---|---|---|
| Item 4's canonical name is "Minimum meaningful **command/event volume**." Its stated purpose: it "directly closes the observability gap in `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — a window must have SEEN enough traffic to mean anything." | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §5, row 4, read fresh this round |
| Item 4 is one of several bullets that must **all** hold simultaneously for a canary window to be declared "clean" (§4.3): zero isolation violations, zero non-staff target-routing events, zero illegal transitions, zero privilege drift, zero unresolved standing divergence, failure rate within bound (item 3), rejection rate within bound (item 2), backlog/lag within bound if applicable (item 5), **and** sufficient command/event volume observed (item 4). | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.3, read fresh this round |
| The canonical text explicitly frames the failure mode this item exists to prevent: "a window with near-zero traffic must NOT be read as 'clean'." | `LOCAL_EXISTING_VERIFIED` | Same section |
| Item 4's own "Evidence that should inform it" column names exactly one canonical formula shape: "the approved cohort size (item 6) × expected command frequency for that cohort." | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §5, row 4 |
| The exit gate's numeric thresholds (including item 4's) are explicitly **not** defined canonically — "exact numeric thresholds are migration-runbook decisions" (§M34, reproduced by §4.3). | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M34, cross-referenced in `DEFERRED_EXTERNAL_GATES.md` §4.3 |
| `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` is recorded as **Low**, "directly addressed (not closed) by §4.3's clean-window structure and Policy Decision Register item 4 ... remains Low until real operational evidence proves the structure is sufficient in practice." | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §2 open-findings table, read fresh this round |

### 1.1 What "volume" is intended to measure

The canonical text does not itself decide whether "command" and "event" are
synonyms, whether success/rejection/failure all count toward the same
total, or how staff-cohort membership bounds what counts as "Stage-6"
volume at all. These are exactly the methodology gaps this document
prepares (§3–§9) — none is resolved by the canonical text alone, and none
is invented here as if it were.

### 1.2 Relationship to Policy Items 1, 2, 3, 6, 7, 8

| Related item | Relationship (per canonical text, not inferred) |
|---|---|
| Item 1 (clean-window duration) | A **separate** required bullet of the same §4.3 "clean" definition; volume and duration are structurally distinct dimensions of the same gate (§13 below). |
| Item 2 (rejection threshold) | A separate required bullet; shares the same underlying command/event telemetry substrate that item 4's counting methodology must also use, but is its own numeric decision. |
| Item 3 (failure threshold) | Same relationship as item 2 — a separate required bullet, same telemetry substrate. |
| Item 6 (staff cohort governance) | **Directly named as an evidence input** by item 4's own canonical row ("the approved cohort size (item 6)") — the strongest and only canonical cross-item coupling item 4 has (§2, §14). |
| Item 7 (writer-fencing mechanism) | No canonical text links item 4 to item 7; both are §5-register items but address unrelated concerns (fencing mechanism vs. observation volume). Treated as `INDEPENDENT` (§2). |
| Item 8 (rollback window) | No canonical text links item 4 to item 8. Treated as `INDEPENDENT` (§2). |

---

## 2. Dependency graph

```
                     ┌───────────────────────────────┐
                     │  Item 6 — staff cohort         │
                     │  governance (roster, approval, │
                     │  cohort_size)                  │
                     └───────────────┬─────────────────┘
                                     │ HARD_DEPENDENCY
                                     │ (cohort_size is a named
                                     │  formula input, §1, §5)
                                     ▼
┌────────────────────┐   HARD_DEPENDENCY   ┌───────────────────────────┐
│ Local command/event │◄───────────────────►│  Policy Item 4            │
│ observability        │  (the measurement   │  minimum meaningful       │
│ (§3 inventory)       │   substrate itself)  │  volume methodology       │
└────────────────────┘                       └─────────────┬─────────────┘
                                                             │
                     ┌───────────────────────────────────────┼───────────────────────────┐
                     │ SOFT_INPUT                             │ SOFT_INPUT / COMPLEMENTARY │ INDEPENDENT
                     ▼                                        ▼                            ▼
      ┌───────────────────────────┐          ┌───────────────────────────┐   ┌───────────────────────────┐
      │ Rejection/failure          │          │ Item 1 — clean-window     │   │ Item 7 — writer fencing    │
      │ telemetry (Items 2/3       │          │ duration (§12)            │   │ Item 8 — rollback window   │
      │ substrate, also informs    │          └───────────────────────────┘   └───────────────────────────┘
      │ item 4's composition       │
      │ methodology, §8)           │
      └───────────────────────────┘
```

| Relationship | Classification | Why |
|---|---|---|
| Item 4 ← Item 6 (staff cohort governance / `cohort_size`) | `HARD_DEPENDENCY` | Item 4's own canonical evidence-input column names `cohort_size` from item 6 directly (§1); a cohort-proportional floor model cannot be evaluated without it (§5, §11). |
| Item 4 ← local command/event observability (existing OTel counters + DB transition log, §3) | `HARD_DEPENDENCY` | This is the measurement substrate itself — `observed_commands(window)` cannot be computed without it, independent of any policy decision. |
| Item 4 ← Stage-6 cohort membership resolution (`StaffCohortPort` / `StaffMembershipDecision`) | `HARD_DEPENDENCY` | Distinguishing "Stage-6 canary volume" from unrelated legacy/non-staff traffic requires knowing which requests resolved to `staff` (§6, §9); this mechanism is itself downstream of Item 6 / the separate staff-identity-mechanism preparation. |
| Item 4 ← canary entry/exit gate state (§4.1/§4.2/§4.3) | `HARD_DEPENDENCY` | Item 4 has no meaning outside the §4.3 exit-gate context that defines it (§1). |
| Item 4 ← rejection/failure telemetry (Items 2/3 substrate) | `SOFT_INPUT` | Useful for composition methodology (§8 — does the volume include a representative mix of outcomes) but item 4's core "was enough traffic seen" question is answerable from totals alone; composition is a refinement, not a blocking prerequisite. |
| Item 4 ↔ Item 1 (clean-window duration) | `SOFT_INPUT` / complementary | Both are required §4.3 bullets addressing different dimensions (volume vs. time, §13); a rate-based floor model (if ever chosen) would reference `T_window`, but the methodology itself does not require Item 1 to be resolved first (§12). |
| Item 4 ↔ Item 2, Item 3 (rejection/failure thresholds) | `INDEPENDENT` as policy decisions; share telemetry substrate | Sibling §4.3 bullets; no canonical text derives one from another. |
| Item 4 ↔ Item 7 (writer-fencing mechanism) | `INDEPENDENT` | No canonical text couples volume methodology to the fencing-mechanism decision (`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` is unaffected by, and does not affect, this document). |
| Item 4 ↔ Item 8 (rollback window) | `INDEPENDENT` | No canonical text couples volume methodology to the rollback-window decision. |

```
ITEM4_ITEM6_DEPENDENCY: PRESERVED
```

No dependency above is invented; each traces to a specific canonical
sentence or a specific source file cited in §1/§3.

---

## 3. Local measurement inventory

Fresh inspection this round of
`Stage6CanaryTelemetry.java`, `Stage6Command.java`, `Stage6CommandOutcome.java`,
`RoutingDecision.java`, `StaffMembershipDecision.java`, `Stage6ObservabilityIT.java`,
`AccountStandingRepository`/`account_standing_transition` (V004, already
verified in `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §1.2 and
re-confirmed here), and `Stage6AccountCommandService`'s call chain.

| Locally observable quantity | Classification | Source |
|---|---|---|
| Route decisions, by route (`target_test` / `legacy` / `deny`), as an OpenTelemetry `LongCounter` (`account_lifecycle.stage6_canary.route_decision`) | `LOCAL_EXISTING_VERIFIED` | `Stage6CanaryTelemetry.java` lines 39–43, 66–69 |
| Staff-cohort membership resolutions, by membership (`staff` / `non_staff` / `indeterminate`), as a counter (`...cohort_decision`) | `LOCAL_EXISTING_VERIFIED` | Same file, lines 44–48, 71–74 |
| Command outcomes, by command × outcome (+ an optional bounded reason token), as a counter (`...command_outcome`) | `LOCAL_EXISTING_VERIFIED` | Same file, lines 49–53, 76–98 |
| Stop-condition triggers, by reason, as a counter (`...stop_triggered`) | `LOCAL_EXISTING_VERIFIED` | Same file, lines 54–58, 100–107 |
| Simulated standing/projection divergences, by kind, as a counter (`...status_divergence`) | `LOCAL_EXISTING_VERIFIED` | Same file, lines 59–63, 109–116 |
| The command vocabulary these counters can carry is closed: `Stage6Command` defines exactly four wire tokens (`suspend`, `reactivate`, `request_account_deletion`, `terminate_account`), but only `suspend`/`reactivate` are reachable through `Stage6AccountCommandService`'s public methods — the other two exist only so a test can prove their refusal. | `LOCAL_EXISTING_VERIFIED` | `Stage6Command.java`, cross-checked against its own doc comment |
| Every emitted metric attribute VALUE is asserted, by a dedicated test, to come from one small closed enum set — never a UUID, event id, or other high-cardinality/identity-shaped string. The reason-token subset exercised by that test is a bounded, enumerated set (`not_routed_to_target`, `not_staff`, `no_standing`, `illegal_transition`, `unsupported_command`, `mutation_failed`, `simulated_status_divergence`). | `LOCAL_EXISTING_VERIFIED` | `Stage6ObservabilityIT.java` lines 25–42, read fresh this round |
| **None of the five counters above carries a subject/user identifier, event id, or any business payload** — the class's own doc comment states this explicitly ("NOTHING here carries a userId, an event id, a raw UUID, an email, or any business payload"), consistent with `PLATFORM_ARCHITECTURE.md` §O11 (no `user_id` as a metric label). | `LOCAL_EXISTING_VERIFIED` (an absence, by design) | `Stage6CanaryTelemetry.java` lines 11–16 |
| A **separate**, durable, per-subject record does exist: `account_lifecycle.account_standing_transition` carries `user_id`, `previous_standing`, `new_standing`, `status_version`, `reason`, `occurred_at` for every **successful** transition (already verified in the writer-fencing preparation, §1.2). | `LOCAL_EXISTING_VERIFIED` | `V004__account_lifecycle_mutation_boundary.sql`, re-confirmed this round |
| The transition table records only the **successful** path — `apply_standing_transition` raises SQLSTATE `AS001` and inserts no row on a stale/rejected attempt (§M35 prep, §1.2). A rejected or failed attempt therefore leaves no row in this table; it is observable only through the aggregate counter or a structured log line, neither of which carries the subject id. | `LOCAL_EXISTING_VERIFIED` (an asymmetry) | Same migration; `PostgresAccountStandingRepository.java`, re-read this round |
| **No single existing local source jointly provides (a) per-subject identity and (b) all three outcome classes (success/rejected/failure).** The transition table has (a) but only for the success subset; the OTel counters and structured logs have (b) but not (a). | `LOCAL_ABSENT_VERIFIED` (a derived structural gap, not an external fact) | Cross-read of both sources this round |
| `Stage6AccountCommandService`'s command path is synchronous, in-process, single-transaction, with no queue/broker/async boundary anywhere in its call chain (re-confirmed fresh this round; consistent with the already-accepted `SYNCHRONOUS_ONLY` classification). | `LOCAL_EXISTING_VERIFIED` | `Stage6AccountCommandService.java`, `platform-account/pom.xml`, read fresh this round |
| No idempotency key or de-duplication token is attached to a command invocation; a retried `suspend`/`reactivate` call after a prior success is distinguished only by `apply_standing_transition`'s optimistic-version CAS raising a stale-version error — i.e., a naive retry manifests as a `rejected`/`failure`-class outcome, not as a silently-deduplicated `success`. | `LOCAL_EXISTING_VERIFIED` | `PostgresAccountStandingRepository.java` / `V004` (re-confirmed); cross-referenced against §7 below |
| Real observed production/staging command or event volume for Account Lifecycle Stage-6 | `EXTERNAL_FACT_REQUIRED` | No Stage-6 canary has ever run against real traffic (`Real Stage-6 production staff canary: NOT_AUTHORIZED`) |
| Real staff-cohort size or real active-member cadence | `EXTERNAL_FACT_REQUIRED` | Organizational fact gated by Item 6, not derivable from code (§1.2, §14) |

---

## 4. Counting unit model

**No unit below is selected as final.** Each is described only in terms of
what the repository's own semantics do or do not support.

| Candidate unit | What it measures | Duplicate risk | Retry sensitivity | Idempotency implications | Independence limitations | Usefulness for Item 4 |
|---|---|---|---|---|---|---|
| `COMMAND_ATTEMPT` | Every invocation of `Stage6AccountCommandService`'s `suspendAccount`/`reactivateAccount`, regardless of outcome | High — a client retry produces a second attempt indistinguishable from a first-time try without external correlation | Fully exposed — every retry adds one | None enforced at this unit — no idempotency key exists (§3) | Attempts by the same subject in quick succession are not independent observations of "does the system behave correctly under staff use," only of "did a client retry" | Captures raw system load, but risks the retry-inflation failure mode named in §16 if used alone |
| `COMMAND_OUTCOME` | A `(command, outcome, reason?)` tuple as already emitted by `Stage6CanaryTelemetry.commandOutcome(...)` | Same as `COMMAND_ATTEMPT` — one outcome per attempt, so duplicate risk is identical | Same as above | Same as above | Same as `COMMAND_ATTEMPT`, but additionally distinguishes success from rejection/failure, which `COMMAND_ATTEMPT` alone does not | The **currently instrumented** unit (§3) — directly usable without new code, but shares `COMMAND_ATTEMPT`'s retry-inflation exposure unless paired with normalization (§7) |
| `STATE_TRANSITION` | A row appended to `account_lifecycle.account_standing_transition` — i.e., a **successful** CAS-applied standing change | Low for the transition itself (the CAS makes a duplicate successful transition to the same target state from the same expected version structurally impossible), but excludes all non-success attempts by construction | Low — a stale retry does not produce a second row (§3) | Strongest of the four — the DB primitive itself is the idempotency boundary | Undercounts total system activity by construction (rejected/failed attempts are invisible to this unit) | Best unit for "how much real state change happened," but cannot alone answer "was the canary meaningfully exercised under failure/rejection paths too" (§8) |
| `DOMAIN_EVENT` | A published domain event (e.g. an outbox-style `account.status.changed` fact) | Not assessable for Stage-6 specifically — Account Lifecycle's `LEGACY_AUTHORITY` command path (§3) is synchronous and does not itself publish an outbox event as part of `apply_standing_transition`; event publication in this repository lives in unrelated contexts (`OutboxStore`, W2-D shadow ingestion) | Not assessable — no Stage-6 event-publication path exists to be retry-sensitive | Not assessable | Not assessable | `LOCAL_ABSENT_VERIFIED` for the Stage-6 command path itself — this unit is not currently populated for Item 4's purposes; using it would require a design change out of scope for this document |
| `RECEIPT` | An idempotency/consumption receipt (the pattern already used elsewhere in this repository, e.g. `AccountRegistrationShadowTelemetry`'s receipt-based dedup for the **inbound** shadow-ingestion path, §W2-D) | Low, by the receipt pattern's own design — but that pattern exists for a **different**, event-consuming direction (legacy→shadow), not for the Stage-6 command-issuing direction this policy item concerns | Low, by design, in its existing context | Strong, by design, in its existing context | Not applicable to Stage-6 commands without adapting the pattern to a new direction — an implementation change, not proposed here | `LOCAL_ABSENT_VERIFIED` for the Stage-6 command path specifically; cited only as an existing local pattern-precedent, analogous to the lease/generation citation in the writer-fencing preparation |
| `UNIQUE_SUBJECT` | The count of distinct `user_id` values represented in a window's activity | Not itself duplicate-prone, but its **source** data has the asymmetry noted in §3 (only successes are subject-attributable via the transition table) | Insensitive to retry count by definition (a subject retried 10 times is still one subject) | N/A — this is a cardinality measure, not an event-idempotency concern | The strongest complement to a raw count for the concentration risk in §6, but cannot be derived today for the rejected/failed subset (§3) | Directly relevant to §6's concentration model; currently derivable only for the success subset |

**No counting unit above is selected as the basis for Item 4.** A future
decision (§15, §18) may combine more than one — e.g. `COMMAND_OUTCOME` as
the raw denominator with `UNIQUE_SUBJECT` as a concentration check (§6).

---

## 5. Symbolic formula model

**Purely symbolic. No numeric value is assumed, implied, or defaulted
anywhere below.** This extends, and stays consistent with, the symbolic
model already recorded in `STAGE6_LOCAL_DECISION_EVIDENCE.md` §4 (re-derived
fresh this round against the current source, not copied unverified).

### 5.1 Base decomposition (counting-unit-neutral)

```
N_total_commands = N_success + N_rejected + N_failed
```

This decomposition is directly supported by the existing
`Stage6CommandOutcome` vocabulary (`success` / `rejected` / `failure`,
`LOCAL_EXISTING_VERIFIED`, §3) — it is not an invented category set.

If a future design ever attaches Stage-6 to a domain-event or receipt
mechanism (§4), the corresponding relation would be:

```
N_events != N_commands   (unless a 1:1 emission is separately proven)
```

No such 1:1 proof exists locally today (§4, `DOMAIN_EVENT` row) — this
inequality is recorded as a caution against assuming equality, not as a
claim that events currently exist for this path.

### 5.2 Cohort-scaled expectation (reproduced fresh from the canonical evidence-input formula, §1)

```
expected_window_commands(cohort, window) =
    cohort_size(cohort)
    × active_member_fraction(cohort, window)
    × expected_commands_per_active_member(window)
    × observation_window_factor(window)

is_window_meaningful(cohort, window) :=
    observed_commands(window) >= minimum_floor(cohort_size(cohort))
```

Re-verified this round against `DEFERRED_EXTERNAL_GATES.md` §5 row 4's own
"cohort size × expected command frequency" evidence-input description — the
formula shape is unchanged from the already-accepted local model, not
re-invented.

### 5.3 Composition ratios (symbolic only)

```
R_failure   = N_failed   / N_total
R_rejection = N_rejected / N_total
R_success   = N_success  / N_total
```

`R_failure + R_rejection + R_success = 1`, given the closed
`Stage6CommandOutcome` vocabulary (§3) — this identity is a structural
consequence of the enum being exhaustive and mutually exclusive per
outcome, not an assumption.

### 5.4 Retry-normalized volume (new this round — see §7 for full rationale)

```
N_raw_attempts        = every COMMAND_ATTEMPT observed, including retries
N_independent_attempts = N_raw_attempts, after removing attempts that a
                          normalization method (§7) classifies as a retry
                          of an already-counted attempt

meaningful_volume(window) := f(N_independent_attempts, ...)
```

`f` is deliberately left unspecified — which normalization method (if any)
is appropriate is a methodology choice for a future decision, not fixed
here.

### 5.5 Concentration indicators (symbolic only, see §6)

```
N_unique_subjects
N_commands_per_subject(subject) = count of commands attributed to `subject`
MAX_subject_share = max over subjects of
                     ( N_commands_per_subject(subject) / N_total_commands )
```

No threshold is placed on `MAX_subject_share` anywhere in this document.

---

## 6. Unique subject / concentration model

**Why raw volume alone can mislead:** a total count `N_total_commands` that
crosses some future floor could still be dominated by a single staff
member's repeated actions (or a single retried client), a single aggregate
(one `user_id` being suspended/reactivated repeatedly in a test-like
pattern), or a burst of structurally identical commands — none of which
demonstrates the canary was meaningfully exercised across the **cohort**,
only that one path was exercised repeatedly.

**Symbolic concentration indicators (no numeric threshold placed on any):**

```
N_unique_subjects
N_commands_per_subject(subject)
MAX_subject_share
```

**Local derivability today:** `N_unique_subjects` and
`N_commands_per_subject` are derivable **only from the successful-transition
subset** of activity, via `account_standing_transition.user_id` (§3) — they
are **not** derivable for the rejected/failed subset from the currently
instrumented OTel counters, because those counters carry no subject
dimension by design (§O11, §3). This is a concrete, source-grounded
methodology gap: a future concentration check that wants to include
rejected/failed attempts in `MAX_subject_share` would need a new,
deliberately bounded-cardinality way to attribute a **subject cohort
segment** (not necessarily the raw `user_id`) to a rejected/failed outcome
without violating the existing no-high-cardinality-label discipline
(§O11/§M38) that `Stage6CanaryTelemetry` was built to satisfy.

**No numeric floor, ratio cap, or "no more than N% from one subject" rule is
proposed here** — only the indicator definitions and the local-derivability
gap above.

---

## 7. Retry / duplicate normalization

**At-least-once delivery is not a Stage-6 concern today** — §3 already
establishes the command path is synchronous, in-process, single-transaction,
with no queue/broker (`SYNCHRONOUS_ONLY`, re-confirmed fresh this round).
The retry risk that remains is **client-side retry** (an operator's tool or
UI retries a suspend/reactivate call after a timeout or an ambiguous
response) and **operator-repeated action** (a human issues the same command
again believing it did not take effect).

**Separation required by the task:**

```
raw operations               := every COMMAND_ATTEMPT / COMMAND_OUTCOME observed
meaningful independent observations := raw operations, after excluding
                                        attempts that are retries of an
                                        already-counted attempt rather than
                                        new, independent exercises of the
                                        system
```

**What the repository already gives a future methodology to work with:**

- `apply_standing_transition`'s optimistic-version CAS (`p_expected_version`)
  means a retried call carrying the same expected version as an
  already-applied transition will raise the stale-version error (`AS001`,
  §3) rather than silently repeating the same successful mutation — this is
  a structural fact a future normalization method could use to identify
  *one* class of retry (a stale-version rejection immediately following a
  same-subject success), **without inventing a numeric time window** for
  "immediately."
- No such structural signal exists to distinguish a **rejected** attempt's
  retry from a **new, independent** rejected attempt by the same subject
  (e.g., two separate `not_staff` rejections for the same non-staff user) —
  these are locally indistinguishable today (`LOCAL_ABSENT_VERIFIED`) unless
  a future correlation id or idempotency key is added, which this document
  does not propose building.

**Methodology posture (not automated behavior):** a future evaluation
should not treat `N_raw_attempts` as equivalent to "meaningful independent
observations" without applying at least the stale-version-retry exclusion
described above, and should treat any remaining unresolvable-retry
ambiguity as a **known limitation to disclose**, not as evidence to discard
or double-count in either direction.

---

## 8. Success / failure / rejection mix

**Why composition, not only total count, may matter:** a window that
reaches a hypothetical future floor entirely through `success` outcomes
(e.g. only ever-successful suspend/reactivate calls against already-eligible
accounts) would never have exercised the fail-closed paths the Stage-6 test
suite itself is built around (cohort resolution failure, illegal
transition, non-staff routing denial, stale version) — meaning the window
could be "clean" by §4.3's zero-violation bullets for a trivial reason: it
never presented the system with a case that *could* have gone wrong.

**Methodology categories (symbolic, no numeric mix threshold):**

| Category | Definition basis | Local support |
|---|---|---|
| Successes | `Stage6CommandOutcome.SUCCESS` | `LOCAL_EXISTING_VERIFIED` (§3) |
| Expected rejections | A `rejected` outcome whose `reason` matches one of the closed, already-tested tokens (§3's bounded reason set) — i.e., the system behaved as designed given the input | `LOCAL_EXISTING_VERIFIED` for the vocabulary; "expected" vs. "unexpected" classification itself is `PROPOSED_SPECIFICATION` |
| Unexpected rejections | A `rejected` outcome whose reason does **not** match the known closed vocabulary, or whose occurrence pattern contradicts the fail-closed design (e.g. a `staff` member being denied for `not_staff`) | `PROPOSED_SPECIFICATION` — no such classification exists in code today; would need to be derived at analysis time from the existing reason taxonomy, not a new counter |
| Failures | `Stage6CommandOutcome.FAILURE` | `LOCAL_EXISTING_VERIFIED` (§3) |
| Indeterminate outcomes | Any outcome whose classification into the above is itself ambiguous (e.g. a stop-condition trigger mid-command, §3's `stop_triggered` counter, without a clear resulting `command_outcome` record) | `PROPOSED_SPECIFICATION` — would require correlating two separate counters, not currently done |

**Proposed methodology, not current behavior:** a future evaluation should
record, alongside any total-volume figure, the **shape** of that volume
across these categories, so that an all-success or single-outcome-type
window is visible as such to a reviewer — without this document proposing
any specific required proportion.

---

## 9. Coverage dimensions

Prepared only from dimensions the repository's own vocabulary already
supports (§3) — no category is invented beyond what exists in code or
canonical text.

| Coverage dimension | Basis | Local support |
|---|---|---|
| Distinct command types (`suspend`, `reactivate`) | `Stage6Command`, scoped to the two reachable methods (§3) | `LOCAL_EXISTING_VERIFIED` |
| Distinct standing transitions (e.g. `active → suspended`, `suspended → active`) | `account_standing_transition.previous_standing` / `new_standing`, both constrained to the canonical four-value vocabulary (W2-B/W2-A) | `LOCAL_EXISTING_VERIFIED` |
| Distinct routing paths (`target_test`, `legacy`, `deny`) | `RoutingDecision` (§3) | `LOCAL_EXISTING_VERIFIED` |
| Distinct rejection reasons | The bounded reason-token set exercised by `Stage6ObservabilityIT` (§3) | `LOCAL_EXISTING_VERIFIED` for the enumerated closed set; whether every token has actually been *observed* in a given window is a future evidence question, not a code fact |
| Distinct subjects/users | `account_standing_transition.user_id`, subject to the success-only asymmetry noted in §3/§6 | `LOCAL_EXISTING_VERIFIED` for the success subset only |
| Cohort-admission decisions (`staff`, `non_staff`, `indeterminate`) | `StaffMembershipDecision` (§3) | `LOCAL_EXISTING_VERIFIED` |
| Rollback-relevant paths (a command issued, then a disable/re-enable cycle, per `Stage6DisableRecoveryIT`) | Already-accepted local evidence in `STAGE6_LOCAL_DECISION_EVIDENCE.md` §9 | `LOCAL_EXISTING_VERIFIED`, cited not re-derived |

**No minimum coverage value (e.g. "at least one of each") is proposed
here** — only the dimensions themselves, for a future decision to apply a
requirement against, if it chooses to.

---

## 10. Temporal model

**Volume and time are different dimensions of the same §4.3 gate (§1.2,
§2).** No time threshold is selected here; `T_window` and `N_volume` are
used symbolically only.

```
high volume in short T_window   !=  broad temporal confidence
long T_window with tiny N_volume !=  meaningful command evidence
```

**Why this framing is supported by canonical semantics, not invented:**
§4.3 lists clean-window duration (item 1) and minimum volume (item 4) as
**two separate required bullets** of the same gate — neither canonical text
nor `STAGE6_LOCAL_DECISION_EVIDENCE.md` §4's `observation_window_factor`
term treats them as interchangeable. A window could satisfy a hypothetical
future duration requirement while carrying `N_volume ≈ 0` (satisfying §4.3's
zero-violation bullets vacuously, per the same document's own "why
zero/near-zero volume is invalid" argument, §1), or could satisfy a volume
floor while the elapsed `T_window` is so short that the confidence a
canonical "sustained clean window" is meant to convey (§M34) has not
actually accrued.

**`observation_window_factor(window)` (§5.2)** is the one place the two
dimensions connect symbolically — a rate-based floor model (`minimum_floor`
scaled by `T_window`) is one of several conceptual shapes `minimum_floor`
could take (§5, §15), but no specific shape is selected here.

No duration, rate, or window-length value is proposed anywhere in this
section.

---

## 11. Staff cohort dependency

**No real staff roster, cohort approval, or organizational decision is made
or assumed by this document.**

An eventual approved cohort definition (Item 6) would influence Item 4's
methodology in the following ways, all traced to the canonical formula
(§5.2) and the local evidence gaps already identified (§3, §6):

- **Who contributes to Item 4 evidence:** only commands attributable to a
  member of the *approved* cohort (as resolved by whatever staff-identity
  mechanism Item 6 and the separate staff-identity preparation eventually
  select) would count toward "Stage-6 canary volume" — a non-staff or
  indeterminate-membership command is routed away from the target path
  entirely today (`RoutingDecision.LEGACY`/`DENY`, §3) and would not
  represent Stage-6 activity regardless of any future Item 4 threshold.
- **Denominator definitions:** `cohort_size(cohort)` (§5.2) is directly the
  approved cohort's size — undefined until Item 6 resolves, and this
  document does not assume any placeholder value for it, symbolic or
  otherwise.
- **Unique-subject counts:** `N_unique_subjects` (§6) is only meaningful
  relative to a known cohort — "10 unique subjects out of an approved
  cohort of 10" reads very differently from "10 unique subjects out of an
  approved cohort of 10,000," and the second number is exactly
  `cohort_size(cohort)`.
- **Admission validity:** whether a given command's admission was even
  *eligible* to count depends on the staff-identity mechanism functioning
  as intended (`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`,
  `STAFF_IDENTITY_SELECTION: UNRESOLVED`) — an admission decision made under
  an unresolved or provisional identity mechanism would itself need
  disclosure as a caveat on any future Item 4 evidence package, not treated
  as unquestionable ground truth.

```
ITEM4_ITEM6_DEPENDENCY: PRESERVED
```

---

## 12. Clean-window relationship

**Policy Item 1 is not resolved by this document; no clean-window duration
is invented.**

Based on the accepted canonical text (§4.3, §1 above) and the already
accepted local symbolic model (`STAGE6_LOCAL_DECISION_EVIDENCE.md` §4), the
relationship between clean-window duration (Item 1) and minimum volume
(Item 4) is best described as **partially coupled, not independent and not
fully complementary**:

- **Not fully independent:** both are named as REQUIRED bullets of the
  *same* §4.3 evaluation, and `observation_window_factor(window)` (§5.2)
  gives volume methodology an explicit (currently unshaped) dependency on
  whatever window model Item 1 eventually adopts, if a rate-based floor
  model is ever chosen (§10).
- **Not fully complementary either:** the two items answer genuinely
  different questions — Item 1 asks "was the window long enough to trust a
  'nothing bad happened' read," Item 4 asks "did the window contain enough
  activity for 'nothing bad happened' to mean anything" (§1, §10). A
  decision on one does not resolve the other.
- **This document's posture:** Item 4's methodology (§4–§9) is built to
  stand on its own without requiring Item 1's duration value first — the
  counting-unit, formula, concentration, retry, composition, and coverage
  models above reference `T_window` only symbolically and do not require it
  to be resolved to state the methodology itself. A **future numeric
  decision**, if it chooses a rate-based `minimum_floor`, would need Item
  1's resolved duration as an input at that point — not before.

`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` is preserved, unchanged, as **Low**
(§24).

---

## 13. Local evidence sufficiency

**What can be established locally now** (this round, re-verified against
current source, not restated from memory):

- Count semantics: the closed `Stage6Command` / `Stage6CommandOutcome` /
  `RoutingDecision` / `StaffMembershipDecision` vocabularies (§3).
- Telemetry sources and their asymmetries: the OTel counters (aggregate,
  no-subject) vs. the transition table (subject-attributed, success-only)
  (§3, §6).
- Symbolic formulas: the base decomposition, cohort-scaled expectation,
  composition ratios, retry-normalized volume, and concentration indicators
  (§5).
- Counting-unit comparison across five candidate units (§4).
- Retry/duplicate normalization methodology and its structural limits (§7).
- Coverage dimensions the existing vocabulary supports (§9).
- Dependency mapping to Items 1, 2, 3, 6, 7, 8 (§2).
- A blank future decision-record template (§18).

**What cannot be established locally** (external, not attempted here):

- Actual production/staging Account Lifecycle Stage-6 traffic distribution.
- Actual canary throughput or command arrival rate.
- Real approved staff-cohort size (`cohort_size(cohort)`, gated by Item 6).
- Real active-member fraction / expected-commands-per-active-member
  (`active_member_fraction`, `expected_commands_per_active_member`, §5.2) —
  no analogous "admin action frequency" dataset exists anywhere in this
  repository for any other context (re-confirmed by a repository-wide
  search this round, consistent with the already-accepted finding in
  `STAGE6_LOCAL_DECISION_EVIDENCE.md` §4).
- Real event rate for any Stage-6 domain event (none exists, §4).
- Provider behavior of any kind.
- Production variance / burstiness patterns.

```
ITEM4_LOCAL_EVIDENCE_STATUS: methodology, formulas, counting-unit
comparison, retry/coverage/composition frameworks, and dependency mapping
are LOCAL_DERIVED_COMPLETE; every variable requiring a real number remains
APPROVAL_AUTHORITY_REQUIRED (via Item 6) or EXTERNAL_FACT_REQUIRED /
LIVE_STAGE6_REQUIRED_UNTOUCHED. No numeric value is assumed or implied.
```

---

## 14. Future external evidence

**All values below are `NOT COLLECTED`. External evidence collection
remains `NOT_AUTHORIZED`.** Recorded only as a specification of what a
future, separately-authorized evidence-collection effort would need to
gather:

- Actual observed command volume (`N_total_commands` and its `N_success` /
  `N_rejected` / `N_failed` decomposition) for a real canary window.
- Actual observed event volume, if a future design introduces Stage-6
  domain events (§4).
- Distribution of activity across subjects (`N_unique_subjects`,
  `N_commands_per_subject`, `MAX_subject_share`, §6), scoped to the approved
  cohort once Item 6 resolves.
- Retry counts and their resolution against the normalization method
  eventually chosen (§7).
- The realized success/rejection/failure mix (§8), including whether
  "expected" rejection reasons were actually exercised across the closed
  taxonomy (§9).
- Elapsed time for the observation window, to evaluate against whatever
  `T_window`/volume relationship a future decision adopts (§10, §12).
- Real staff-cohort participation (how many approved members were actually
  active during the window) (§11).

```
FUTURE_EVIDENCE_COLLECTED: NONE
EXTERNAL EVIDENCE COLLECTION: NOT_AUTHORIZED
```

---

## 15. Threshold selection options

**Conceptual policy decision models only. No option is selected, ranked, or
scored. No numeric value accompanies any option.**

| Option | Conceptual shape | What it would additionally require beyond a raw count |
|---|---|---|
| A. Fixed minimum total volume | `is_window_meaningful := N_total_commands >= minimum_floor` where `minimum_floor` is a flat constant | Nothing further — simplest model, but exposed to every risk in §16 unless paired with another option |
| B. Minimum volume plus unique-subject floor | Option A plus a separate condition on `N_unique_subjects` (§6) | A resolved cohort (Item 6) to make the subject floor meaningful relative to cohort size |
| C. Minimum volume plus coverage conditions | Option A plus a condition referencing the coverage dimensions in §9 (e.g., both reachable commands observed at least once, more than one routing/rejection-reason token observed) | A decision on which coverage dimensions are mandatory vs. advisory |
| D. Minimum volume plus composition constraints | Option A plus a condition on the composition ratios in §5.3/§8 (e.g., not 100% `success`) | A decision on which composition shapes count as adequately representative |
| E. Equivalent independently-reviewable model | Open by definition — any model whose "was this window meaningful" determination can be independently reproduced by a reviewer from the same raw telemetry | Would need its own specification before being comparable to A–D |

**No option above is marked selected.** A future decision could combine
elements of more than one (e.g., B+C), which this document does not
foreclose or presuppose.

---

## 16. False confidence risks

Analyzed as methodology risks — **not** claimed as currently occurring,
detected, or mitigated by any code in this repository:

- **Retry inflation:** counting `COMMAND_ATTEMPT`/`COMMAND_OUTCOME` without
  the normalization discussed in §7 could let a single client's retries
  masquerade as multiple independent observations.
- **Single-user concentration:** a volume floor met entirely by one staff
  member's repeated actions says little about cohort-wide behavior (§6).
- **Repeated identical command path:** volume composed entirely of one
  `(command, routing, outcome)** tuple (e.g. only `suspend` → `target_test`
  → `success`) never exercises the other reachable paths (§9).
- **Only-success traffic:** a window with `R_success = 1` (§5.3) never
  exercises the fail-closed paths the Stage-6 test suite is built to prove
  correct under real conditions (§8).
- **Only-one transition type:** e.g. only `active → suspended` observed,
  never `suspended → active`, leaving half the canonical transition space
  (§9) unobserved.
- **Short burst masking instability:** a high `N_volume` compressed into a
  very small `T_window` (§10) could satisfy a flat volume floor while never
  testing behavior under sustained, spread-out real usage.
- **Synthetic-only traffic:** any volume generated by test harnesses or
  drills (e.g. the local `Stage6*IT` suites, or a future `EV-H`/`EV-I`
  synthetic drill) must not be conflated with real staff-cohort volume —
  this repository's own synthetic tests are explicitly separate from real
  Stage-6 canary evidence (`Real Stage-6 production staff canary:
  NOT_AUTHORIZED`) and must never be counted toward a future Item 4
  evaluation as if they were.
- **Acceptance without representative rejection paths:** meeting a volume
  floor without ever exercising the "expected rejection" category (§8)
  leaves the rejection-threshold policy (Item 2) itself effectively
  unvalidated for that window.

---

## 17. Fail-closed decision posture

**Proposed methodology for a future governance process — not a claim about
current automated behavior, since no automated Item 4 evaluator exists in
this repository today.**

If future evidence presents any of the following, the process must **not**
claim Item 4 is satisfied for that window:

| Condition | Required posture |
|---|---|
| `UNKNOWN` count provenance (unclear which telemetry source or version produced a figure) | Do not treat the count as evidence. |
| `CONFLICTING` counts (e.g. the OTel counter total disagrees with a transition-table-derived total, per the asymmetry in §3) | Do not resolve the conflict by picking the more favorable number; treat as unresolved. |
| `UNMAPPED` retries (attempts that cannot be classified as retry-vs-independent under the chosen §7 method) | Do not silently include or exclude them; disclose the ambiguity. |
| `MISSING` cohort attribution (a command whose subject cannot be confirmed as an approved cohort member) | Do not count it toward cohort-scoped volume. |
| `INCOMPLETE` rejection taxonomy (an observed rejection reason outside the known closed set, §3/§9) | Do not assume it is benign; treat as an "unexpected rejection" per §8, not as ordinary volume. |
| `UNVERIFIED` event derivation (if a future domain-event unit, §4, is introduced without a proven 1:1 relationship to commands) | Do not substitute event counts for command counts without that proof. |

This mirrors the same "ambiguous ≠ success" discipline already canonical
for §M35/§DP17 and the accepted `EV-H` STOP condition, applied here to
volume evidence rather than fencing evidence.

---

## 18. Policy Item 4 decision record template

**Blank template. All fields `NOT YET AVAILABLE`. No decision is made by
populating this section — it is the shape a future, separately-authorized
decision would need to fill in.**

```
policy_item:                 4 — Minimum meaningful command/event volume
counting_unit:                NOT YET AVAILABLE
minimum_volume:                NOT YET AVAILABLE
coverage_requirements:         NOT YET AVAILABLE
unique_subject_requirement:    NOT YET AVAILABLE
composition_requirement:       NOT YET AVAILABLE
time_relationship:             NOT YET AVAILABLE
evidence_sources:              NOT YET AVAILABLE
authority_identity:            NOT YET AVAILABLE
authority_basis:               NOT YET AVAILABLE
independent_reviewer:          NOT YET AVAILABLE
decision_result:               NOT MADE
decision_timestamp:            NOT YET AVAILABLE
rationale:                     NOT YET AVAILABLE
revalidation_triggers:         NOT YET AVAILABLE
```

---

## 19. Readiness reassessment criteria

**Readiness is NOT changed by this document.** Prepared only as conditions
that would later justify reevaluating Item 4 from `NOT_READY`:

- Methodology is locally complete (this document's §3–§9 claim to satisfy
  this, subject to independent audit — this document does not certify
  itself).
- Dependencies are explicitly mapped (§2), including the Item 6
  `HARD_DEPENDENCY`.
- Item 6's governance state has progressed beyond
  `NEEDS_APPROVAL_AUTHORITY` — specifically, `cohort_size(cohort)` (§5.2)
  has a resolved definition, even if not yet a real roster.
- Evidence-source definitions are complete — i.e., the counting-unit
  ambiguity (§4) and the retry-normalization method (§7) have been narrowed
  by an authorized decision, not merely enumerated as options.
- `APPROVAL_AUTHORITY_ESTABLISHED` reflects a resolved
  `APPROVAL_OWNER` for this decision class (currently
  `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, §22).
- No unresolved local analytical blocker remains — e.g., the joint
  subject-plus-outcome gap identified in §3/§6 has either been closed by a
  design change or explicitly accepted as a permanent methodology
  limitation by the eventual decision-maker.

**None of the above is claimed satisfied by this document.** This section
prepares the criteria; it does not evaluate them as met.

---

## 20. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `abeb3de701b45bff25b9798a3b5ded8706cc83b0`):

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

## 21. Policy 7 / EV-H boundary

Unchanged by this document:

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_COLLECTION: NOT_AUTHORIZED
```

`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` (accepted at the parent
lineage head of this round) is not modified, referenced as authoritative
beyond citation, or reinterpreted by this document (§2 records Item 4↔Item
7 as `INDEPENDENT`).

---

## 22. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Volume-methodology preparation is a technical
specification exercise; it does not mutate approval-authority governance in
any way, and nothing in §1–§19 above proposes, implies, or depends on
`APPROVAL_AUTHORITY_ESTABLISHED` becoming true. **No threshold selection can
occur merely because methodology exists** — the methodology in this
document narrows the *shape* of a future decision; it does not make that
decision.

---

## 23. Staff identity boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
```

Unchanged by this document. Volume-methodology preparation references the
existing `StaffCohortPort`/`StaffMembershipDecision` contract as a
**technical fact about what exists today** (§3, §11) — it does not select,
propose, or bias toward any staff-identity mechanism
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` remains the sole document
addressing that separate open item).

---

## 24. Low ledger

Preserved exactly, unchanged by this document:

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low (directly related to this
  document's subject, per §1/§12, but **not** closed by it — this document
  is methodology preparation, not "real operational evidence [proving] the
  structure above is sufficient in practice," which is the explicit closure
  condition named in `DEFERRED_EXTERNAL_GATES.md` §2)

**CLOSED (unchanged, remain closed):**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

---

## 25. Safe local actions (what this document does)

- Canonical definition extraction (§1).
- Dependency graph and classification (§2).
- Local measurement inventory (§3).
- Counting-unit comparison, none selected (§4).
- Symbolic formula preparation, no numbers (§5).
- Concentration-model preparation (§6).
- Retry/duplicate normalization methodology (§7).
- Composition (success/rejection/failure) methodology (§8).
- Coverage-dimension preparation (§9).
- Temporal-model preparation, no duration (§10).
- Staff-cohort dependency explanation, no roster (§11).
- Clean-window relationship analysis, no duration invented (§12).
- Local evidence sufficiency mapping (§13).
- Future-evidence specification, nothing collected (§14).
- Threshold-option enumeration, none selected (§15).
- False-confidence risk analysis (§16).
- Fail-closed posture proposal (§17).
- Blank decision-record template (§18).
- Readiness-reassessment criteria preparation, not applied (§19).

---

## 26. Prohibited actions (explicitly NOT done by this document)

- No numeric minimum volume.
- No minimum users.
- No time duration.
- No confidence percentage.
- No policy approval.
- No policy resolution.
- No readiness mutation.
- No real cohort.
- No production evidence collection.
- No external calls.
- No canary (real or synthetic-executed-by-this-round).
- No `EXTERNAL_CERTIFIED`.
- No `TARGET_AUTHORITY`.
- No M8 advancement.
- No Policy Item 9 or 10 creation.
- No bypass of the Item 6 dependency.

---

## 27. Validation performed this round

- Fresh read of `DEFERRED_EXTERNAL_GATES.md` §4.1–§4.3, §5 (rows 1–8);
  `MIGRATION_ROADMAP.md` §M8/§M34–§M38; `PLATFORM_ARCHITECTURE.md` §O11;
  `architecture/README.md`; and all 8 `STAGE6_*` observability documents
  named in the task, including the newly accepted
  `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`.
- Fresh read of `Stage6CanaryTelemetry.java`, `Stage6Command.java`,
  `Stage6ObservabilityIT.java`, `Stage6AccountCommandService`'s call chain,
  `AccountStandingRepository`/`V004` (re-confirmed), and
  `platform-account/pom.xml`.
- Repository-wide search this round for any domain-event, receipt, or
  idempotency-key construct wired to the Stage-6 command path — none found
  beyond the unrelated W2-D shadow-ingestion direction (§4).
- No test suite was executed in this round (documentation-only preparation;
  the already-accepted `SYNCHRONOUS_ONLY` and observability test results
  are cited by name from `STAGE6_LOCAL_DECISION_EVIDENCE.md` rather than
  re-run).
- No lint/typecheck/build applicable — no source, config, migration, or
  test file was modified.

---

## 28. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md`). No
other file in the repository is modified by this round.

---

## 29. Graphify

Per this round's explicit instruction ("Documentation mutation round... No
Graphify query. No Graphify orientation. No Graphify before final
validation."), no `graphify query`/orientation call was made before or
during drafting. `graphify update .` is run exactly once, after this
document and all validation above are complete.

---

## 30. Governance (unchanged by this document)

```
Accepted lineage head:        abeb3de701b45bff25b9798a3b5ded8706cc83b0
Accepted dossier head:        85a98e6759f38779daa80fb5ba8123b4a906358c
POLICY4_READINESS:            NOT_READY
POLICY4_DECISION:             NOT MADE
POLICY4_APPROVED:             NO
POLICY4_RESOLVED:             NO
NUMERIC_THRESHOLD_SELECTED:   NO
POLICY7_MECHANISM_SELECTION:  UNRESOLVED
EV_H_COLLECTION:              NOT_AUTHORIZED
STAFF_IDENTITY_SELECTION:     UNRESOLVED
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER:                APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
Policies approved:             0 / 8
Policies resolved:             0 / 8
External evidence collection:  NOT_AUTHORIZED
Real Stage-6 production staff canary: NOT_AUTHORIZED
Account Lifecycle M8:          LEGACY_AUTHORITY
targetProvisioned:             false
EXTERNAL_CERTIFIED:            NO / DEFERRED
TARGET_AUTHORITY:              NOT_AUTHORIZED
Production Cutover:            NOT_AUTHORIZED
Merge:                         NOT_AUTHORIZED
Push:                          NOT_AUTHORIZED
```

---

## 31. Next step (not performed here)

If this methodology package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a)
resolving Item 6's governance model and an initial approved cohort
(unblocking `cohort_size(cohort)`, §5.2, §11); (b) a decision narrowing the
counting unit (§4) and retry-normalization method (§7); (c) a decision
selecting among (or combining) the threshold-selection options in §15,
still without this document's involvement; (d) only after Items 1, 2, 3,
and 6 are separately resolved and `APPROVAL_AUTHORITY_ESTABLISHED` becomes
true, populating the decision-record template (§18) for the first time.

---

## 32. Verdict

```
READY_FOR_STAGE6_ITEM4_VOLUME_PREP_AUDIT
```
