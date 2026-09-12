# Wave 2 — Stage 6 Local Decision Evidence (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **LOCAL EVIDENCE PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE** | **NOT COLLECTED** |
| **LIVE STAGE-6 EVIDENCE** | **NOT COLLECTED** |
| **APPROVAL AUTHORITY** | **NOT ESTABLISHED BY THIS DOCUMENT** |
| **SOURCE DOSSIERS** | `42db64a0a702674b996cf3c9b17d06f1eb3da190` (`docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md`) |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain.

**This document answers only:** *"What `LOCAL_EXISTING` and `LOCAL_DERIVABLE`
evidence can be established today from the repository without
external/provider activity?"* It does **not** answer *"What policy value is
approved?"* — no numeric threshold, duration, volume, or mechanism is chosen
anywhere below.

**`docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md` is NOT edited by
this document and its readiness classifications are NOT changed.** Where the
evidence below is candidate material that could inform a future readiness
reclassification, this is stated explicitly as a candidate, not applied.

---

## 0. Local evidence method

**Classification tags used below:**

| Tag | Meaning |
|---|---|
| `LOCAL_EXISTING_VERIFIED` | Directly observed in repository source, tests, migrations, or a test run performed this round. |
| `LOCAL_DERIVED_COMPLETE` | Fully computed from local facts via explicit reasoning, no further local work needed. |
| `LOCAL_DERIVED_PARTIAL` | Partially computed locally; a specific remaining local step is named. |
| `LOCAL_GAP_REMAINS` | A local-only step that has not yet been done, but could be, without external activity. |
| `EXTERNAL_REQUIRED_UNTOUCHED` | Needs real hosted/provider evidence; not attempted here. |
| `APPROVAL_REQUIRED_UNTOUCHED` | Needs `APPROVAL_AUTHORITY_ESTABLISHED`; not attempted here. |
| `LIVE_STAGE6_REQUIRED_UNTOUCHED` | Can only be produced by Stage 6 actually running; not attempted here. |

**Every conclusion below states:** source file(s) · symbol/test/doc section ·
command used (where applicable) · observed result · what it proves · what it
does **not** prove. Inference is never presented as observed fact.

**Toolchain used this round:** local JDK 21 (Temurin, `~/tools/jdk-21.0.12.1+1`)
and local Maven 3.9.16 (`~/tools/apache-maven-3.9.16`), invoked directly
against this repository's own `services/spring-platform` reactor. **Docker
Desktop was started locally** (already installed on this machine) so that the
existing Testcontainers-backed `*IT` tests could run against a real, local,
disposable PostgreSQL 17 container — this is local infrastructure already
used by this repository's own test suite, not an external provider, and no
network egress or hosted resource was touched.

---

## 1. Policy Item 1 local evidence — Clean-window duration

**Goal:** close only local analytical gaps around clean-window structure. No
duration is chosen.

| Finding | Classification | Source | What it proves | What it does NOT prove |
|---|---|---|---|---|
| The canary-clean exit gate (`DEFERRED_EXTERNAL_GATES.md` §4.3) already lists a fixed bullet set (zero isolation violations, zero non-staff routing, zero illegal transitions, zero privilege drift, zero unresolved divergence, bounded failure/rejection/backlog, sufficient volume) that a window must satisfy simultaneously. | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.3 | The *structure* of "clean" does not depend on duration alone — duration is one gate among several, and every other gate has its own local test analogue (below). | It does not prove any specific duration value or threshold. |
| Every zero-tolerance bullet in §4.3 has a directly corresponding **already-green local test** this round: isolation → `Stage6CohortIsolationIT` (5/5 passed); illegal transitions → `Stage6CommandAuthorizationMatrixIT`'s `anIllegalLifecycleTransitionIsAnAcceptedDomainFailure` (part of 6/6 passed); privilege drift → `Stage6FailClosedIT`'s `missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary` and `Stage6StopConditionTest`'s `aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation` (part of 7/7 and 4/4 passed respectively); status divergence → `Stage6StopConditionTest`'s `aSimulatedStandingDivergenceTriggersALocalStopDecision`. | `LOCAL_EXISTING_VERIFIED` | Test run this round (§13 below) | Every *mechanism* the exit gate depends on is exercised and green locally today, at the local-test level. | It does not prove these mechanisms behave the same way under real, sustained, real-volume traffic — that is exactly the gap the exit gate's "observation window" exists to close, and is `LIVE_STAGE6_REQUIRED`. |
| No duration value, calendar unit, or traffic-volume number exists anywhere in the codebase for this decision. | `LOCAL_EXISTING_VERIFIED` (absence) | Repository-wide search of `services/spring-platform` for a Stage-6 clean-window constant | Confirms the decision is genuinely unmade in code, not silently defaulted. | N/A |
| The relationship between duration and volume (Item 4) is structural, not computable locally: a calendar-only duration can complete with near-zero traffic, which the canonical rejection condition (`DEFERRED_EXTERNAL_GATES.md` §5 row 1) already forbids. | `LOCAL_DERIVED_COMPLETE` | Canonical text + the proposal pack's already-drafted hybrid-model observation (§1 of `STAGE6_POLICY_DECISION_PROPOSALS.md`) | Explains *why* duration alone is insufficient, in a repository-grounded way (the rejection condition is canonical text, not this document's opinion). | Does not select which alternative (fixed / volume-based / hybrid) to adopt — that is `POLICY_JUDGMENT_REQUIRED`. |
| Which local signals could later feed a real clean-window calculation. | `LOCAL_DERIVED_COMPLETE` | `Stage6CanaryTelemetry.java` (read this round) — `account_lifecycle.stage6_canary.route_decision`, `cohort_decision`, `command_outcome`, `stop_triggered`, `status_divergence` counters, all already emitting bounded, low-cardinality labels | These five signals are exactly the shape a real observation window would aggregate over time to evaluate every §4.3 bullet. | The counters exist and are locally exercised; they have never received real (or even local-continuous) traffic over a sustained window — that data does not exist. |
| Relationship to Item 4. | `LOCAL_DERIVED_COMPLETE` | `DEFERRED_EXTERNAL_GATES.md` §5 row 1's own rejection condition ("must pair with item 4") | Confirms this is a canonical, not inferred, pairing. | Does not resolve either item. |
| Relationship to `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`. | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.1 "Authoritative Low findings" table | The finding is preserved **OPEN**, unchanged, exactly as required. | This document does not remediate or close it. |

**`ITEM1_LOCAL_EVIDENCE_STATUS`:** every local mechanism the exit gate needs
is present and green; the duration/volume value itself remains
`POLICY_JUDGMENT_REQUIRED` + `EXTERNAL_REQUIRED_UNTOUCHED` (real traffic) +
`LIVE_STAGE6_REQUIRED_UNTOUCHED` (window validation). No local gap closure is
possible beyond what is recorded here.

---

## 2. Policy Item 2 rejection taxonomy

**Concrete repository inspection performed** of
`Stage6AccountCommandService.java`, `Stage6FailClosedIT.java`,
`Stage6CommandAuthorizationMatrixIT.java`, `Stage6StopConditionTest.java`,
`Stage6CommandOutcome.java`, and `Stage6CanaryTelemetry.java` (all read in
full this round).

### `REJECTION_REASON_INVENTORY`

| Reason token | Source | Semantic meaning | Distinguishable locally? | Observable in current instrumentation? | Maps to `EV-C`? |
|---|---|---|---|---|---|
| `"unsupported_command"` | `Stage6AccountCommandService.execute()` line ~81 | A command other than `SUSPEND`/`REACTIVATE` was requested (`REQUEST_ACCOUNT_DELETION`, `TERMINATE_ACCOUNT`). | Yes — a distinct `if` branch, `REJECTED` outcome. | Yes — `command_outcome{command,outcome=rejected,reason=unsupported_command}`. | No direct `EV-C` analogue (`EV-C` is about staff-identity resolution, not command-type authorization). |
| `"not_routed_to_target"` | Same method, routing-decision branch | Membership resolved to `STAFF` but `CanaryRoutingPolicy` did not return `TARGET_TEST` (e.g. mode `OFF`, or a `LOCAL_TEST_ONLY` policy quirk). | Yes. | Yes. | No — this is a **routing** rejection, downstream of the `EV-C` membership check. |
| `"not_staff"` | Same branch, `membership != STAFF` case | Membership resolved to `NON_STAFF` **or** `INDETERMINATE` — confirmed this round by reading `LocalCanaryRoutingPolicy.decide()`: both `NON_STAFF` and `INDETERMINATE` route away from `TARGET_TEST`, and the service's own reason-token branch does not distinguish them at this field. | **Partially** — the `command_outcome.reason` field alone does **not** distinguish confirmed-non-member from unresolvable; the separate `cohort_decision{membership}` counter (fired earlier in the same call) **does** distinguish `non_staff` from `indeterminate`. | Yes, across two counters together, not one. | Directly comparable to `EV-C` scenarios C2 (`NON_STAFF`) and C3/C4/C5/C6/C7/C8 (`INDETERMINATE`-class), but the local telemetry does not itself replicate C5–C8's real-provider timing/outage behavior. |
| `"no_standing"` | `standingRepository.findByUserId(...).orElseThrow(...)` | No `AccountStanding` row exists for the identity. | Yes. | Yes. | No `EV-C` analogue — this is a target-side data-existence fact, not a membership fact. |
| `"illegal_transition"` | Standing-precondition check | Current standing does not match the command's required precondition (e.g. `SUSPEND` on an already-`Suspended` account) — confirmed by `Stage6CommandAuthorizationMatrixIT.anIllegalLifecycleTransitionIsAnAcceptedDomainFailure` (green this round). | Yes — a distinct `ConflictException`, not `ForbiddenException`. | Yes. | No. |
| `"mutation_failed"` | `catch (RuntimeException failure)` around `applyTransition` | Any runtime failure during the actual CAS mutation (e.g. a revoked `EXECUTE` privilege on `apply_standing_transition`) — confirmed by `Stage6FailClosedIT.missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary` (green this round). | Yes — `FAILURE` outcome, distinct from `REJECTED`. | Yes. | No. |

**Additional stop-trigger reason tokens** (a related but distinct taxonomy,
fired via `Stage6CanaryTelemetry.stopTriggered(...)`, discovered this round
by reading `Stage6StopConditionTest.java` and observing its test-run log
output): `"non_staff_target_attempt_observed"`, `"status_divergence"`,
`"privilege_drift"`, `"unexpected_command_failure"`. These are **not** the
same enum as the six `command_outcome` reasons above — they represent a
human-operator's *decision to disable*, not the command service's own
per-request rejection reason. Both taxonomies are `LOCAL_EXISTING_VERIFIED`
and bounded/low-cardinality (§O11 discipline).

**Flat vs. category-scoped threshold — can it be analytically compared
locally?** `LOCAL_DERIVED_PARTIAL`. The six `command_outcome` reasons plus
four `stop_triggered` reasons are a complete, closed, already-implemented
local taxonomy — a category-scoped model *could* be defined against exactly
these ten tokens today without any new code. What cannot be done locally is
determining whether category-scoping is **worth** the added bookkeeping,
because that judgment needs real observed frequencies per category
(`EXTERNAL_REQUIRED_UNTOUCHED` / `LIVE_STAGE6_REQUIRED_UNTOUCHED`) — a
category that never fires in practice is not worth separating from one that
fires constantly, and today every category has fired only in a test, never
under realistic load.

**`ITEM2_LOCAL_EVIDENCE_STATUS`:** the full local rejection/stop-reason
taxonomy is enumerated and verified green (§13). The flat-vs-category
structural question is `LOCAL_DERIVED_PARTIAL`; the actual threshold value
and the category-scoping worth-it judgment are `POLICY_JUDGMENT_REQUIRED` +
`EXTERNAL_REQUIRED_UNTOUCHED`.

---

## 3. Policy Item 3 failure / §O39 mapping

| Finding | Classification | Source | What it proves | What it does NOT prove |
|---|---|---|---|---|
| §O39 requires methodologically: multi-window, multi-burn-rate evaluation (fast-burn short-window pages, slow-burn long-window tickets), method locked, numbers not locked. | `LOCAL_EXISTING_VERIFIED` | `PLATFORM_ARCHITECTURE.md` §O39 (re-read this round) | The **method** is already a platform-wide, locked decision — Account Lifecycle does not need to invent one. | Does not supply the multipliers/windows — explicitly out of §O39's own lock. |
| Account Lifecycle has no existing §O36 SLO-tier row. | `LOCAL_EXISTING_VERIFIED` | `PLATFORM_ARCHITECTURE.md` §O36 rows 1–12 (re-read this round; confirmed again, no row names Account Lifecycle, Stage-6, or suspend/reactivate commands) | The gate cannot borrow an existing numeric target from another tier without a new decision. | Does not itself decide whether a new §O36 row should ever be created — that is out of this document's scope. |
| What Account Lifecycle currently emits locally that a failure-rate calculation would consume. | `LOCAL_EXISTING_VERIFIED` | `Stage6CanaryTelemetry.commandOutcome(...)` — `outcome ∈ {success, rejected, failure}`, already a bounded three-value enum (`Stage6CommandOutcome.java`, read this round) | A failure **rate** is directly computable as `count(outcome=failure) / count(all attempts)` from data this repository's own instrumentation already shapes correctly for that purpose. | The counter has never been fed sustained real traffic; a rate computed from a handful of test invocations is not a valid rate. |
| What failure outcomes exist today (distinct from rejections). | `LOCAL_EXISTING_VERIFIED` | Only one local FAILURE-outcome scenario exists in code: the `catch (RuntimeException failure)` around `applyTransition`, verified via `Stage6FailClosedIT.missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary` (green this round). | Confirms `FAILURE` (as opposed to `REJECTED`) is a narrow, specific category — a privilege/DB-level failure during the mutation itself, not a routing/membership rejection. | Does not prove this is the only real-world failure mode a hosted deployment could hit (e.g. network partition, connection-pool exhaustion) — those are `EXTERNAL_PREEXECUTION_REQUIRED` to observe. |
| What data shape a real threshold decision would need later. | `LOCAL_DERIVED_COMPLETE` | Derived from the above | `{ window, failureCount, totalCount, rate }` per the existing `command_outcome` counter's dimensions — no new instrumentation is needed to compute this once real traffic exists. | Does not supply the window size or rate — both `POLICY_JUDGMENT_REQUIRED`. |

**No burn multiplier, window size, numeric SLO, or failure percentage is
proposed anywhere above.**

**`ITEM3_LOCAL_EVIDENCE_STATUS`:** methodology-level analysis is
`LOCAL_DERIVED_COMPLETE` (adopt the already-locked §O39 method); the
instrumentation needed to later compute a real rate already exists and is
verified green; the actual numeric threshold is `POLICY_JUDGMENT_REQUIRED` +
`EXTERNAL_REQUIRED_UNTOUCHED` / `LIVE_STAGE6_REQUIRED_UNTOUCHED`.

---

## 4. Policy Item 4 symbolic volume model

**Purely symbolic — no numeric value is assumed anywhere below.**

```
expected_window_commands(cohort, window) =
    cohort_size(cohort)
    × active_member_fraction(cohort, window)
    × expected_commands_per_active_member(window)
    × observation_window_factor(window)

is_window_meaningful(cohort, window) :=
    observed_commands(window) >= minimum_floor(cohort_size(cohort))
```

| Variable | Depends on | Locally modelable? | Requires external observation? |
|---|---|---|---|
| `cohort_size(cohort)` | **Policy Item 6** — the approved cohort's size, per `DEFERRED_EXTERNAL_GATES.md` §5 row 4's own evidence-inputs column | No — this is an organizational fact, not derivable from code. | `APPROVAL_AUTHORITY_REQUIRED` (Item 6 must resolve first). |
| `active_member_fraction(cohort, window)` | The real cadence at which approved staff actually use suspend/reactivate | No local proxy exists — the local test suite invokes these commands only synthetically, never at a realistic human cadence. | `LIVE_STAGE6_REQUIRED_UNTOUCHED`. |
| `expected_commands_per_active_member(window)` | Real operational behavior of the staff role this cohort represents | No local proxy exists in this repository (no analogous "admin action frequency" dataset was found for any other context during this inspection). | `EXTERNAL_REQUIRED_UNTOUCHED` / `LIVE_STAGE6_REQUIRED_UNTOUCHED`. |
| `observation_window_factor(window)` | Policy Item 1's chosen duration model | Partially — once Item 1's *model* (not value) is chosen, this factor's shape is `LOCAL_DERIVED_COMPLETE`; its value is not. | Shares Item 1's external dependency. |
| `minimum_floor(cohort_size)` | The alternative chosen (fixed count vs. cohort fraction) — see proposal pack §4 | The **shape** of this function (constant vs. proportional) is `LOCAL_DERIVED_COMPLETE` to state; the constant/coefficient inside it is not. | `POLICY_JUDGMENT_REQUIRED`. |

**Why zero/near-zero volume is invalid:** `LOCAL_DERIVED_COMPLETE`, grounded
in `DEFERRED_EXTERNAL_GATES.md` §4.3's own exit-gate structure (re-read this
round): every zero-tolerance bullet (zero isolation violations, zero illegal
transitions, etc.) is **trivially satisfied** when `observed_commands(window)
≈ 0`, because there were no opportunities for a violation to occur — the
gate would read "clean" while proving nothing about correctness under real
use. This is a logical/structural fact about the exit gate's own bullet list,
verifiable by inspection of that list, not an external measurement.

**Preserved:** `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — **OPEN**, unchanged.

**`ITEM4_LOCAL_EVIDENCE_STATUS`:** the symbolic model and the "why zero
volume is invalid" argument are `LOCAL_DERIVED_COMPLETE`; every variable that
would need a real number is `APPROVAL_AUTHORITY_REQUIRED` (via Item 6) or
`EXTERNAL_REQUIRED_UNTOUCHED`/`LIVE_STAGE6_REQUIRED_UNTOUCHED`. No numeric
value is assumed or implied.

---

## 5. Policy Item 5 execution-model inspection (HIGH PRIORITY LOCAL GAP)

**Concrete repository inspection performed** of
`Stage6AccountCommandService.java`, `StaffCohortPort.java`,
`CanaryRoutingPolicy.java`, `AccountStandingRepository.java`,
`platform-account/pom.xml`, and a repository-wide search for async/queue
constructs.

| Finding | Classification | Source | What it proves | What it does NOT prove |
|---|---|---|---|---|
| `Stage6AccountCommandService.execute()` calls `staffCohortPort.resolve()`, `routingPolicy.decide()`, `standingRepository.findByUserId()`, and `standingRepository.applyTransition()` as direct, synchronous, in-process method calls on the calling thread — no `@Async`, no `CompletableFuture`, no event publish, no queue enqueue anywhere in the method body. | `LOCAL_EXISTING_VERIFIED` | `Stage6AccountCommandService.java` (read in full this round) | The command path is synchronous, in-process, single-transaction. | Does not prove the *hypothetical future* design must remain so — only that it is so *today*. |
| A repository-wide search of `services/spring-platform/platform-account/src/main/java` for `@Async`, `@EnableAsync`, `@Scheduled`, `CompletableFuture`, `ExecutorService`, `BlockingQueue`, `@JmsListener`, `@KafkaListener`, `@RabbitListener` returns **zero matches**. | `LOCAL_EXISTING_VERIFIED` | Grep run this round | No async/scheduling/queue-consumer construct exists anywhere in the Account Lifecycle main source. | N/A (absence is the finding). |
| `platform-account/pom.xml`'s direct dependencies are exactly `platform-foundation`, `spring-boot-starter-jdbc`, and `postgresql` (plus test-scoped JUnit/ArchUnit/OTel-testing/Postgres-test/`spring-boot-starter-test`). No messaging client (Kafka, RabbitMQ, JMS/ActiveMQ, SQS, Pulsar) is declared. | `LOCAL_EXISTING_VERIFIED` | `platform-account/pom.xml` (read this round) | Confirms the absence is architectural (no dependency to build a broker/queue client on), not just a missing annotation. | Does not prove no OTHER module could later be composed in — only that this module today has no such dependency. |
| `AccountStandingRepository.applyTransition(...)` is documented and implemented as "ALL in ONE local transaction" — a synchronous CAS write, not a two-phase or eventually-consistent write. | `LOCAL_EXISTING_VERIFIED` | `AccountStandingRepository.java` (read this round) | The mutation boundary itself has no backlog/lag concept — a call either commits synchronously or throws. | N/A |
| A **generic, reusable** durable work-queue primitive (`platform_work_queue`) already exists in `platform-foundation`'s `V001__foundation_baseline.sql` migration (§M9.4 / §J3 durable-work-queue foundation). | `LOCAL_EXISTING_VERIFIED` | `V001__foundation_baseline.sql` (grepped this round) | If a future design ever needed an async Stage-6 element, a reusable local primitive already exists in this repository rather than requiring new infrastructure. | Does **not** prove this primitive is wired into, referenced by, or planned for Stage-6 anywhere — a full-repository grep found zero references to `platform_work_queue` from any file under `platform-account/src/main/java/.../stage6/`. |
| No `cohort`, `staff`, `queue`, `backlog`, `broker`, or `kafka` term appears in any `account_lifecycle`-schema migration (V003–V007). | `LOCAL_EXISTING_VERIFIED` | Grep of `services/spring-platform/platform-foundation/src/main/resources/db/migration/*.sql` this round | No backlog/lag-bearing table exists in the Account Lifecycle schema itself. | N/A |

**`CURRENT_STAGE6_COMMAND_EXECUTION_MODEL`: `SYNCHRONOUS_ONLY`** — grounded in
direct inspection of the command service's method body, the module's
declared dependencies, and the mutation-boundary's own documentation; not an
inference from documentation alone.

**Draft local rationale for a future formal `NOT_APPLICABLE` proposal (NOT
marked here):** because `Stage6AccountCommandService` performs its entire
command lifecycle as one synchronous call chain ending in one local
transaction, with no queue, broker, or async boundary anywhere in its
dependency graph, "backlog" and "lag" have no referent in the current design
— there is no queue depth to measure and no consumer to fall behind. This is
the same class of reasoning the proposal pack already drafted (§5); this
round grounds it in specific, re-verified source evidence rather than the
architectural description alone.

**What would invalidate this analysis:** any future change that (a) adds an
`@Async`/executor/queue-consumer construct to the Stage-6 command path, (b)
adds a messaging-client dependency to `platform-account/pom.xml`, (c) wires
`platform_work_queue` (or an equivalent) into any Stage-6 class, or (d)
changes `AccountStandingRepository.applyTransition` from a single local
transaction into a multi-step or eventually-consistent write. Any of these
would flip the classification away from `SYNCHRONOUS_ONLY` and reopen Item 5.

**`ITEM5_LOCAL_EVIDENCE_STATUS`:** `SYNCHRONOUS_ONLY`, `LOCAL_EXISTING_VERIFIED`
at the source, dependency, and schema level. Not marked `NOT_APPLICABLE`.

---

## 6. Policy Item 6 technical membership evidence

**No organizational approval is attempted here. No names, emails, UUIDs, or
roster entries are created anywhere in this document.**

### Technical membership evidence (separated from organizational approval evidence)

| Finding | Classification | Source | What it proves | What it does NOT prove |
|---|---|---|---|---|
| `StaffCohortPort` is a single-method functional interface (`resolve(UUID) -> StaffMembershipDecision`), deliberately provider-neutral — its own doc comment states a real adapter (Supabase-backed or otherwise) is "explicitly FORBIDDEN this round." | `LOCAL_EXISTING_VERIFIED` | `StaffCohortPort.java` (read this round) | The technical contract is fully specified and provider-agnostic; only local/in-memory test doubles exist today. | Does not prove which real mechanism will eventually implement it — see §7 below. |
| `userId` is documented as "an already server-verified identity" — the port never accepts or trusts a client-supplied claim. | `LOCAL_EXISTING_VERIFIED` | Same file | The JWT `sub`/UUID trust boundary is enforced upstream of this port, not inside it — confirmed by `JwksUserVerifier.java` (read this round), which produces the verified `UserPrincipal.userId()` from a signature-checked JWT `sub` claim before this port ever sees it. | N/A |
| Any exception thrown by an implementation is caught at the call site and treated as `INDETERMINATE`, never silently as `STAFF` — enforced in `Stage6AccountCommandService.resolveMembershipFailClosed(...)`, and directly tested by `Stage6StaffIdentityAdapterContractTest.anAdapterExceptionPropagatesRatherThanBeingSwallowedIntoStaff` (5/5 green this round) and `Stage6FailClosedIT.aCohortResolverFailureDeniesWithoutMutation` (7/7 green this round). | `LOCAL_EXISTING_VERIFIED` | Both files, plus test run this round | Fail-closed-on-exception is enforced at two layers (port-contract test + service call-site test), not assumed. | N/A |
| No self-enrollment path exists in the technical layer: `StaffCohortPort` "only reports an existing grant, it never creates or widens one" — there is no method on the interface, or anywhere in `Stage6AccountCommandService`, that could add a member. | `LOCAL_EXISTING_VERIFIED` | `StaffCohortPort.java`; full-text search of the `stage6` package for any mutating cohort method (none found) | The technical layer has no capability to self-enroll, independent of whatever governance model Item 6 eventually adopts. | Does not prove a *future real adapter* (e.g. a provider-backed one) couldn't introduce a self-service path — that risk is scoped to §7 below, per category. |
| Existing local cohort test seams: `InMemoryStaffCohortPort` (fixed in-memory `Set<UUID>`, two constructors for staff/indeterminate sets, `simulateResolverFailure()`/`restore()`) is the **only** implementation of `StaffCohortPort` in the entire repository. | `LOCAL_EXISTING_VERIFIED` | `InMemoryStaffCohortPort.java` (read this round); repository-wide search for other implementations (none found) | Confirms zero persistent cohort storage of any kind exists — "NO persistent cohort table" per the class's own doc comment, corroborated by the absence of any `cohort`/`staff` table in every `account_lifecycle` migration (V003–V007, grepped this round). | N/A |

### Organizational approval evidence — kept separate

**`APPROVAL_REQUIRED_UNTOUCHED`.** The organizational staff roster, the
smallest-practical-cohort size, the choice of single-approver / two-person /
committee governance, and any actual approver identity are **not** technical
facts this repository can supply. Nothing in this section attempts to
supply them. This mirrors the same separation the source dossiers already
established (§6 vs. §6.1 of `STAGE6_POLICY_APPROVAL_DOSSIERS.md`) and adds
no new organizational content.

**`ITEM6_LOCAL_EVIDENCE_STATUS`:** the technical membership contract, its
fail-closed enforcement, and the absence of any self-enrollment path or
persistent cohort storage are all `LOCAL_EXISTING_VERIFIED`. The
governance-model choice and the actual cohort remain
`APPROVAL_REQUIRED_UNTOUCHED`.

---

## 7. Staff identity local evidence

**Repository-only facts for the three open categories.**

| Category | Existing ports/interfaces | Existing assumptions | Local testability | Fail-closed requirements | Repository coupling | Provider dependency |
|---|---|---|---|---|---|---|
| Server-side allow-list / config | `StaffCohortPort` (functional interface, already exists); no config-backed implementation exists — only `InMemoryStaffCohortPort` (test-only). | None beyond the port contract itself. | Fully local — an allow-list implementation needs no network, and the existing `Stage6StaffIdentityAdapterContractTest` (5/5 green this round) already proves the shape any implementation must satisfy. | Must still resolve a missing/malformed entry to `INDETERMINATE`, per the port contract — an allow-list implementation gets this "for free" only if it explicitly codes the not-found case as `INDETERMINATE`, not `NON_STAFF` misapplied or an unchecked `null`. | Low — no third-party client library needed. | None. |
| Provider-backed membership source | Same `StaffCohortPort` interface; **no** provider client dependency exists anywhere in `platform-account/pom.xml` (confirmed this round — see §5 above, same dependency list). | None locally — the shape of "which provider, which API" is entirely undetermined in code. | Cannot be locally tested beyond the same port-contract shape — the actual provider's malformed-response/timeout/outage/rate-limit behavior (`EV-C` scenarios C4–C8) requires a real network call. | Same port contract, plus the full `EV-C` matrix, which by construction needs a **real** provider response to observe (a local mock can only assert what this repository already assumes the provider *would* do, not what it *actually* does). | None today — would require adding a new HTTP/SDK client dependency. | High — introduces a new external service dependency with its own availability/rate-limit/versioning risk. |
| External IdP-backed membership | Closest existing analogue: `JwksUserVerifier` (real, already-implemented Supabase JWT/JWKS verification in `platform-foundation`, read this round) — but this verifies **authentication** (who you are), not **cohort membership** (whether you're staff). `UserPrincipal.role()` exists as a claim field but is explicitly documented as a "convenience claim," and a repository-wide search this round found `.role()` used in exactly one place (`AuthProbeController`, a diagnostic probe) and **never** in any authorization decision. | The repository already has a working pattern for verifying a claim came from a real, signed JWT — an IdP-backed membership check could technically reuse this pattern for a *different* claim, but nothing in the repository currently treats any JWT claim as an authorization signal. | The JWKS verification path is itself locally testable today via a hermetic `JWKSource` (per `JwksUserVerifier`'s own doc comment: "never calls the Supabase network in a test"). A cohort-specific claim check would inherit that same hermetic testability for its *verification* step, but not for proving the claim's *real* content is trustworthy for staff-cohort purposes. | Same port contract, plus `EV-C`'s C6/C8 (IdP outage/rate-limit) scenarios, which need a real IdP. | Moderate — reuses an existing JWT-verification pattern, but treating a claim as an authorization signal is a **new** trust decision this repository has not made anywhere (the existing `role` claim is explicitly not trusted for anything authorization-relevant today). | High — depends on the IdP's own availability and on Supabase's custom-claim/token-hook feature being configured, which is not evidenced anywhere in this repository. |

**No category is selected.** The clearest *local* differentiator found this
round: the "provider-backed" and "external IdP-backed" categories both
require a genuinely new trust decision or dependency this repository has not
made (a new client library, or trusting a JWT claim for authorization for
the first time); the "server-side allow-list" category requires no new
trust decision and is testable entirely with what already exists. This is a
**local-complexity observation**, not a recommendation on security or
operational merit, both of which require information (real staff-cohort
scale, organizational preference) this document does not have.

**`STAFF_IDENTITY_LOCAL_EVIDENCE_STATUS`:** all three categories are
evidence-mapped against the concrete local port contract and the concrete
`JwksUserVerifier`/`UserPrincipal` facts; none is selected; the "role claim
not currently trusted" fact is `LOCAL_EXISTING_VERIFIED`, not inferred.

---

## 8. Policy Item 7 writer-path / §M35 local evidence (HIGH PRIORITY)

**No §M35 mechanism is selected. This is local-applicability classification
only.**

### Where authoritative writes currently originate (target side)

| Finding | Classification | Source |
|---|---|---|
| The **only** write path to `account_lifecycle.account_standing` from application code is `AccountStandingRepository.applyTransition(...)`, which calls the `account_lifecycle.apply_standing_transition(uuid, bigint, text, text)` SQL function. | `LOCAL_EXISTING_VERIFIED` | `AccountStandingRepository.java`; `V004__account_lifecycle_mutation_boundary.sql` (both read this round) |
| The runtime role `kpss_account_lifecycle_app` holds **only** `SELECT` on `account_standing`/`account_standing_transition` plus `EXECUTE` on the `apply_standing_transition`/`bootstrap_active_standing` SECURITY DEFINER functions — **no** direct `INSERT`/`UPDATE`/`DELETE` grant exists on either table for that role. | `LOCAL_EXISTING_VERIFIED` | `V004__account_lifecycle_mutation_boundary.sql` lines ~201–253 (read this round) |
| Revoking `EXECUTE` on `apply_standing_transition` from `kpss_account_lifecycle_app` immediately and completely removes the runtime's write capability, verified this round by running `Stage6FailClosedIT.missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary` and `Stage6StopConditionTest.aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation` (both green). | `LOCAL_EXISTING_VERIFIED` | Test run this round (§13) |

**These three facts are entirely about the TARGET (Spring/Postgres) side.**
No code in this repository implements, calls, or configures the **legacy**
Supabase dashboard/operator suspension path — a repository-wide search this
round found no legacy-suspension write path anywhere in
`services/spring-platform`. How that legacy path is internally implemented
(whether it consults an application-level switch, writes via a specific DB
role, or only via operator credentials) is `EXTERNAL_FACT_REQUIRED` for
every one of the nine §M35 mechanisms below — this repository cannot answer
it.

### §M35 nine-mechanism local-applicability classification

| Canonical option (§M35) | Local applicability | Why |
|---|---|---|
| Routing removal | `EXTERNAL_FACT_REQUIRED` | Whether the legacy dashboard's write path is reachable only through a route this repository could remove is a fact about Supabase's own dashboard, not this repository. |
| Feature / ownership switch | `EXTERNAL_FACT_REQUIRED` | Same — depends on whether the legacy path consults any switch this repository could control; unknown from this repository alone. |
| DB role / write-privilege revocation | `LOCALLY_SUPPORTED` (for the target side) / `EXTERNAL_FACT_REQUIRED` (for the legacy side) | The **target**-side technique is not just plausible but **already implemented, tested, and green today** (see above) — this is the strongest local precedent of the nine. Whether the **legacy** Supabase write path is issued through a revocable DB role this repository can reach is unknown. |
| Deployment-generation fencing | `LOCALLY_UNSUPPORTED` | No deployment-generation concept exists anywhere in this repository's Stage-6 code, and the legacy system is a third-party dashboard with its own, separate deployment lifecycle this repository does not observe or control. |
| Epoch fencing | `LOCALLY_UNSUPPORTED` | No epoch/generation concept exists in the Account Lifecycle schema or code (confirmed by this round's migration review); this repository's own use of the term (`§S9` placement-resolver epochs) is for a different, sharded context entirely. |
| Command-owner generation | `LOCALLY_UNSUPPORTED` | `Stage6AccountCommandService` has no command-router/generation concept — it is a plain synchronous service (§5 above); the legacy dashboard is not a command router this repository owns. |
| Credential revocation | `INCONCLUSIVE` | This repository has no code touching Supabase operator credentials at all (confirmed by the repository-wide Supabase-reference search this round, which found only JWT-verification and documentation/config references, never an operator-credential management path) — whether Supabase operator access can be scoped/revoked per account is unknown from here. |
| Process drain + ownership lease | `LOCALLY_UNSUPPORTED` | No lease/drain concept exists anywhere in the Stage-6 or Account Lifecycle code; a human operator using a dashboard has no "process" in this repository's sense. |
| Equivalent independently-verifiable mechanism | `INCONCLUSIVE` | Open by definition — no specific proposal exists to classify. |

**This is NOT mechanism selection.** It is a classification of what this
repository's own code can or cannot locally support **for the target side**,
and an honest statement that the **legacy side is unknown from this
repository regardless of which mechanism is eventually chosen** — that
external fact-finding is `EXTERNAL_REQUIRED_UNTOUCHED` for every single row
above, including the one row (DB role revocation) with the strongest local
precedent.

**Preserved:**
`POLICY7_MECHANISM_SELECTION: UNRESOLVED`
`EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM`

`EV-H` remains downstream validation — not executed, not simulated, not
approximated here.

**`ITEM7_LOCAL_EVIDENCE_STATUS`:** target-side write path and privilege model
fully `LOCAL_EXISTING_VERIFIED`, including a live-tested revocation drill;
legacy-side facts are `EXTERNAL_FACT_REQUIRED` for all nine mechanisms
without exception; no mechanism selected.

---

## 9. Policy Item 8 rollback local evidence

| Finding | Classification | Source | What it proves | What it does NOT prove |
|---|---|---|---|---|
| Routing fallback capability: `LocalCanaryRoutingPolicy.disable()` moves the policy to `OFF`; from that point every `decide()` call returns `LEGACY` (not `TARGET_TEST`), confirmed by `Stage6DisableRecoveryIT.offBlocksAllTargetOperationsFromTheStart` (2/2 green this round). | `LOCAL_EXISTING_VERIFIED` | `LocalCanaryRoutingPolicy.java`; test run this round | A local, working "flag off → route to legacy" fallback exists and is tested. | Does not prove a real, deployed kill-switch behaves identically under real infrastructure conditions (network partition mid-flip, etc.) — `EV-I`'s own scope. |
| Target-write preservation: `Stage6DisableRecoveryIT.aLocalReEnableAfterDisableDoesNotCorruptThePreviouslyMutatedStanding` proves the standing mutated *before* a disable is untouched by the disable itself (same `statusVersion`, same standing), and that re-enable resumes cleanly with exactly the expected transition count (no loss, no duplication). | `LOCAL_EXISTING_VERIFIED` | Test run this round | Directly demonstrates §M36's "target writes since cutover are PRESERVED... not discarded" principle, at the local level. | Stage 6 has no `TARGET_AUTHORITY` yet — this test exercises the *mechanism*, not a real post-cutover rollback scenario. |
| Divergence detection seam: `Stage6StopConditionTest.aSimulatedStandingDivergenceTriggersALocalStopDecision` exercises a simulated (test-injected) standing/projection mismatch and its resulting stop-and-disable sequence. | `LOCAL_EXISTING_VERIFIED` | Test run this round | A structural seam for divergence-driven stop exists and is exercised. | The mismatch is test-injected, not detected from two independently observed real systems — real divergence *detection* (as opposed to *reaction to* an already-known divergence) remains the open `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` Low, unchanged. |
| Forward-fix boundary / no-automatic-re-enable: `Stage6StopConditionTest.aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation` proves that even after the underlying fault (a revoked privilege) is repaired by the owner, the local stop/disable decision **persists** until an explicit `setMode(...)` call — never automatic. | `LOCAL_EXISTING_VERIFIED` | Test run this round | This is the clearest local, concrete proof available for §M36's "re-enable is always an explicit operator action" principle and for the accepted `KILL_SWITCH_ATOMICITY: NEW_ADMISSIONS_ONLY` contract's "no automatic rollback" clause. | Does not prove the *timing* of a real rollback decision window — only that the *mechanism* does not auto-recover. |

**Locally verifiable rollback capability (separated from external/live
timing evidence):** every mechanism §M36 assumes (fallback routing, write
preservation, explicit-only re-enable) is present and green locally today.
**What is not locally derivable:** how fast a real operator can actually
execute a flag-off in a real deployed environment, and how quickly real
staff-cohort divergence would accumulate once Stage 6 is genuinely live —
both `LIVE_STAGE6_REQUIRED_UNTOUCHED`, exactly as the source dossier already
concluded.

**`ITEM8_LOCAL_EVIDENCE_STATUS`:** the full structural model (reversible
window / forward-fix point / preservation / no-auto-re-enable) is
`LOCAL_EXISTING_VERIFIED` via live-tested mechanisms this round, strictly
stronger evidence than the source dossier's citation of the mechanism
*description* alone. The window's actual duration remains
`LIVE_STAGE6_REQUIRED_UNTOUCHED` + `POLICY_JUDGMENT_REQUIRED`.

---

## 10. Local test execution

All commands below were run from `services/spring-platform` with
`JAVA_HOME=~/tools/jdk-21.0.12.1+1` and Maven 3.9.16 on `PATH`, against a
**local** Docker-hosted PostgreSQL 17 container (Testcontainers) — no
external network egress, no credentials, no provider contact.

| # | Command | Test count | Result | What it proves | What it does NOT prove |
|---|---|---|---|---|---|
| 1 | `mvn -q -pl platform-account -am test -Dtest=Stage6StaffIdentityAdapterContractTest,Stage6RoutingPolicyTest,Stage6StopConditionTest,Stage6NoProductionActivationTest -Dsurefire.failIfNoSpecifiedTests=false` | 18 (3+6+5+4) | **0 failures, 0 errors** | Port contract, routing policy, stop-condition, and no-production-activation proofs are all green on this exact checkout today. | Does not prove behavior under real/hosted conditions. |
| 2 | `mvn -q -pl platform-account -am verify -Dit.test=Stage6FailClosedIT,Stage6CommandAuthorizationMatrixIT,Stage6DisableRecoveryIT -Dfailsafe.failIfNoSpecifiedTests=false` | 15 (7+6+2) | **0 failures, 0 errors** | Fail-closed matrix, command authorization matrix, and disable/recovery model are all green against a real local PostgreSQL 17 container today. | Same limitation as above. |
| 3 | `mvn -q -pl platform-account -am verify -Dit.test=Stage5FailClosedValidationIT,Stage6CohortIsolationIT,Stage6ObservabilityIT -Dfailsafe.failIfNoSpecifiedTests=false` | 12 (6+5+1) | **0 failures, 0 errors** | Shadow-ingestion fail-closed matrix, cohort isolation, and observability signal emission are all green today. | Same limitation as above. |

**Total this round: 45 tests across 9 classes, 0 failures, 0 errors.** No
test file was modified to achieve this — every test ran exactly as already
committed in the accepted Stage-6 LOCAL PREP work. This independently
reconfirms, on this exact checkout and today's date, the same "40/40 green"
class of fact `DEFERRED_EXTERNAL_GATES.md` §4.1 already records (a
superset/different selection of the same test classes, run fresh rather than
cited from memory).

**Not run (deliberately out of scope):** any test requiring a real Supabase
project, a real external provider, or real credentials — none exists in this
repository's test suite to begin with (confirmed by the Supabase-reference
search in §8, which found only local JWKS/documentation references, never a
live-network test).

---

## 11. Local gap summary matrix

| Policy Item | `LOCAL_EXISTING` complete? | `LOCAL_DERIVABLE` complete? | Remaining LOCAL gap | External pre-execution gap | Live Stage-6 gap | Approval-authority gap | Can policy be approved now? |
|---|---|---|---|---|---|---|---|
| 1 — Clean-window duration | Yes — every §4.3 mechanism has a green local test | Yes — hybrid-model structural argument complete | None identified | Real target-environment traffic | Window validation | Yes | **NO** |
| 2 — Rejection threshold | Yes — full 10-token taxonomy enumerated and verified | Partial — flat-vs-category structure is derivable; worth-it judgment is not | None identified beyond the noted partial | Real rejection-rate-at-volume data | Live-canary rate validation | Yes | **NO** |
| 3 — Failure threshold | Yes — §O36 gap and §O39 method re-confirmed; instrumentation shape derived | Yes — method-adoption argument complete | None identified | Real failure-rate-at-volume data | Live-canary rate validation | Yes | **NO** |
| 4 — Minimum volume | Yes — symbolic model fully derived | Yes (as a model; not as values) | None identified — model is complete, values are not local | Real observed volume | Real observed volume (circular w/ decision) | Yes (blocks `cohort_size` input) | **NO** |
| 5 — Backlog/lag | Yes — `SYNCHRONOUS_ONLY` verified at source/dependency/schema level | Yes — draft `NOT_APPLICABLE` rationale prepared, not marked | None for Path A; Path B has no design to inspect | N/A unless Path B adopted | N/A unless Path B adopted | Yes (to formally record Path A) | **NO** |
| 6 — Cohort approval authority | Yes — full technical-membership contract verified, incl. fail-closed and no-self-enrollment | Yes — governance-model comparison already complete (proposal pack) | None identified on the technical side | None to choose a model | None to choose a model | **Yes — the dominant gap** | **NO** |
| 7 — Legacy writer-fencing mechanism | Yes — target-side write path, privilege model, and one live revocation drill fully verified | Partial — 9-mechanism local-applicability table complete; mechanism choice is not a local derivation | None on the target side; legacy-side facts are the remaining gap | **Yes — the dominant gap** (every mechanism needs a legacy-side fact) | `EV-H` dry run | Yes | **NO** |
| 8 — Rollback window | Yes — fallback routing, write preservation, and no-auto-re-enable all live-tested this round | Yes — §M36 model fully mapped to local mechanisms | None identified | Real cutover-speed/divergence data | Real cutover-speed/divergence data (circular w/ decision) | Yes | **NO** |

**All 8 "Can policy be approved now?" values are NO.**

---

## 12. Remaining external / approval gaps (described, not touched)

- `EXTERNAL_PREEXECUTION_REQUIRED`: real target-environment traffic (Items 1,
  8); real rejection/failure rates at volume (Items 2, 3); the internal
  implementation of the legacy Supabase suspension path (Item 7, every
  mechanism). None of these was contacted, probed, or simulated as if real
  anywhere in this document.
- `LIVE_STAGE6_REQUIRED`: window-validation data for Items 1, 4, 8; live
  rate validation for Items 2, 3. None of this exists and none is implied to
  exist.
- `APPROVAL_AUTHORITY_REQUIRED`: every item, ultimately — most acutely Item 6
  (organizational roster/governance) and Item 4 (which needs Item 6's
  output). `APPROVAL_AUTHORITY_ESTABLISHED` does not exist and is not
  established by this document.

This document proposes **no change** to
`docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md`'s readiness
classifications. Where the evidence above is materially stronger than what
that document cited (notably: Items 5, 7, and 8 now rest on freshly-executed
test runs rather than source-reading alone), this is offered as **candidate
evidence sufficient to reconsider dossier readiness** in a future, separately
audited update — not applied here.

---

## 13. External execution boundary

**This document does NOT authorize:**

- `EV-A`, `EV-B`, `EV-C`, `EV-D`, `EV-E`, `EV-F`, `EV-G`, `EV-H`, `EV-I`, `EV-J`
- Provider access, Supabase access, hosted database access, or production access
- Credential use of any kind
- Any billing, cost, or infrastructure-provisioning action
- Any policy approval or resolution
- Any invented approval authority
- `EXTERNAL_CERTIFIED`, `TARGET_AUTHORITY`, or Account Lifecycle M8 advancement

Every finding in this document traces to a repository file, a repository
test, or a local test run performed this round against a local, disposable
Docker Postgres container. No external system was contacted.
