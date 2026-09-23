```
DOCUMENT_TYPE: SAFE_NON_CANONICAL_PROJECT_OWNER_DECISION_PREPARATION
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL
POLICY_ITEM: 7
PURPOSE: LEGACY_WRITER_FENCING_MECHANISM_PROJECT_OWNER_DECISION_PREPARATION_ONLY
AI_DECISION_AUTHORITY: NONE
PROJECT_OWNER_DECISION: NOT_MADE
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EXTERNAL_FACT_FINDING_EXECUTED: NO
EV_H_COLLECTED: NO
SOURCE_ACCEPTED_HEAD: 17243e43eeb975c6f40169d0df97b1e784f57ceb
```

# Stage 6 — Policy Item 7 — Legacy Writer-Fencing Mechanism — Decision Preparation

## §0. Authority and scope

This document is **decision preparation only**. It does not select a
fencing mechanism, does not make a Project Owner decision, does not
execute external fact-finding, does not collect `EV-H` or any other
external evidence, and does not advance any M8 state. Its authority is
`SAFE_NON_CANONICAL` — it enters no canonical precedence chain and does
not modify `PLATFORM_ARCHITECTURE.md`, `MIGRATION_ROADMAP.md`, or any
approved dossier. It exists solely to give the `PROJECT_OWNER` role
(role-bound, not person-bound; exactly one; no co-approval; no default or
automatic delegation) the organized, source-grounded material needed to
eventually make the Policy Item 7 decision themselves.

This round's own governance boundary: **preparing this decision does not
itself authorize any M8 transition, any external fact-finding, any EV-H
collection, or any writer-fencing implementation.**

## §1. Accepted lineage and current Stage 6 state

```
SOURCE_ACCEPTED_HEAD:                      17243e43eeb975c6f40169d0df97b1e784f57ceb
MAIN (untouched):                          2922cadccd248176e8a39d4c8d8c642f8aedadb7
STATE_RECORDING:                           PASS / CLOSED
LOCAL_EMPTY_MECHANISM_IMPLEMENTATION:      PASS / CLOSED
LOCAL_IMPLEMENTATION_STATUS:               IMPLEMENTED_AND_CERTIFIED
PRODUCTION_WIRING:                         ABSENT
CURRENT_PRODUCTION_STAFF_IDENTITY_SOURCE:  ABSENT
REAL_STAFF_ENTRY / PROJECT_OWNER_ENTRY:    NOT_AUTHORIZED
REAL_STAFF_ROSTER:                         NOT_CREATED
APPROVED_STAFF_COHORT:                     NOT_SELECTED
ITEM6_POLICY_DECISION:                     MADE
ITEM6_APPROVED:                            YES
ITEM6_RESOLVED:                            YES
POLICIES_APPROVED:                         2 / 8
POLICIES_RESOLVED:                         2 / 8
ITEM4_STATUS:                              NOT_READY
EV_B / EV_J:                               NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:              NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:       NOT_AUTHORIZED
PRODUCTION_CUTOVER:                        NOT_AUTHORIZED
WRITER_SWITCH:                             NONE
ACCOUNT_LIFECYCLE_M8:                      LEGACY_AUTHORITY
EXTERNAL_CERTIFIED:                        NO / DEFERRED
```

This round does not alter any value above. It only adds Policy Item 7
decision-preparation material.

## §2. Policy Item 7 definition

Per `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §8 (DOCUMENTED_CANONICAL_FACT):

- **Policy subject:** "Legacy staff-account writer-fencing mechanism."
- **Canonical decision question:** "Which §M35 mechanism (or equivalent)
  fences the legacy Supabase/dashboard/operator suspension path for
  staff-cohort accounts specifically, before the first real Stage-6
  authoritative write?"
- **Current canonical dossier state:** `DRAFTED / NOT APPROVED / NOT
  RESOLVED`; `POLICY7_MECHANISM_SELECTION: UNRESOLVED`.
- **Current round's task:** produce a fresh, source-grounded decision
  packet using a stricter, more granular evidence taxonomy than the
  existing dossier's comparison table, incorporating repository evidence
  the existing dossier did not gather (the dossier's own research was
  scoped to `services/spring-platform`; this round also searched the
  Next.js/Node application and the polyglot `services/*` tree).

**Explicit warning carried forward unchanged:** the real legacy writer
topology / authority path is not yet sufficiently proven. Parts of the
legacy writer model remain `INFERENCE_ONLY`. Inference is not upgraded
into fact anywhere in this document.

## §3. Canonical §M35 mechanism menu (verbatim, exact order, no renaming/merging)

Per `MIGRATION_ROADMAP.md` §M35 (DOCUMENTED_CANONICAL_FACT), read fresh
this round:

1. Routing removal
2. Feature / ownership switch
3. DB role / write-privilege revocation
4. Deployment-generation fencing
5. Epoch fencing
6. Command-owner generation
7. Credential revocation
8. Process drain + ownership lease
9. Equivalent independently-verifiable mechanism

```
ALL_SELECTED: NO
```

## §4. Writer-fencing invariants (verbatim, per §M35 / §M34 / §M36)

- One authoritative writer at a time.
- No 2PC. No global exactly-once.
- No simultaneous legacy + target authority.
- No production authority transfer based only on local engineering
  readiness. `DEV_READY != EXTERNAL_CERTIFIED`.
- Writer fencing must be independently verifiable.
- A fencing mechanism must prevent the legacy writer from successfully
  producing authoritative writes after target authority transfer.
- A mere application convention, UI disable, documentation statement, or
  routing preference is insufficient unless independently verifiable
  against the actual legacy writer path.
- An ambiguous fencing outcome is **never** treated as success (§M35
  point 4; `STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` `EV-H` STOP condition).

## §5. Repository evidence methodology

Evidence classes used in this document (a new, more granular taxonomy
than the older `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`'s
vocabulary — the two are not drop-in synonyms and are not merged):

| Class | Meaning |
|---|---|
| `OBSERVED_REPOSITORY_FACT` | Directly read from source code, config, or migration files in this repository during this round. |
| `DOCUMENTED_CANONICAL_FACT` | Stated in a canonical document (`PLATFORM_ARCHITECTURE.md`, `MIGRATION_ROADMAP.md`, `DEFERRED_EXTERNAL_GATES.md`) or an accepted governance artifact in the accepted lineage. |
| `DOCUMENTED_NONCANONICAL_FACT` | Stated in a `SAFE_NON_CANONICAL` artifact (e.g. the existing writer-fencing prep doc, the policy dossiers) — informative, not canonical. |
| `INFERENCE_ONLY` | A reasonable conclusion drawn from the above, not itself directly observed or documented. |
| `UNKNOWN_EXTERNAL` | A fact about a hosted third-party system (Supabase's own dashboard/operator internals) that this repository cannot observe at all. |

Search performed fresh this round (`grep`/`glob` across the full
polyglot tree — Next.js app, `services/spring-platform`, all `services/
*-api` Node microservices, `scripts/`, migrations): service-role /
`SERVICE_ROLE` usages, `.rpc(...)` calls, `src/app/api/**` routes,
`scripts/**`, `services/*` microservices, Supabase Admin API usage,
`.from(...).insert/update/delete/upsert` patterns, cron/background jobs,
`suspend`/`account_standing`/`staff_account`/`banUser`/`deactivate`
keywords (case-insensitive). No writer was assumed to exist merely
because a dependency exists.

**Classification taxonomy used in §10–§18 (per-option evaluation):**
`VIABLE_NOW` / `POTENTIALLY_VIABLE_PENDING_FACTS` / `NOT_VIABLE` /
`NOT_APPLICABLE` / `INSUFFICIENT_EVIDENCE`.

**`NOT_APPLICABLE` semantics (strict — remediates `C-MED-01`):**
`NOT_APPLICABLE` is permitted **only** when a mechanism structurally
cannot apply to the relevant actual writer topology even after any
currently-missing external facts are known. Because
`LEGACY_WRITER_TOPOLOGY_STATUS: PARTIALLY_PROVEN`,
`EXTERNAL_UNINSPECTED_WRITER_PATHS_POSSIBLE: YES`, and
`DASHBOARD_PATH_EXCLUSIVITY: NOT_PROVEN_EXCLUSIVE` (§ topology fields,
below), the true production writer topology — including whether any
independently deployed service, serverless function, background worker,
or scheduled job also participates as a Policy Item 7-relevant writer
alongside or instead of the Supabase Dashboard UI — is not fully known.
`NOT_APPLICABLE` must **not** be inferred merely from:

- current repository absence;
- lack of current implementation;
- need for new infrastructure;
- documented manual dashboard usage;
- inconvenience;
- lack of preference; or
- current unknown production topology.

Where a mechanism's applicability turns on a fact about that unresolved
topology, the correct classification is `POTENTIALLY_VIABLE_PENDING_FACTS`,
not `NOT_APPLICABLE`. An earlier version of this document (the failed
candidate `17a865947d1484ca952126617267d7dc2576661e`) classified Options
4, 5, 6, and 8 as `NOT_APPLICABLE` using exactly the reasoning this
paragraph now excludes; §13–§17 below apply the corrected rule.

## §6. Legacy writer inventory

| WRITER_ID | COMPONENT | TECHNOLOGY | RESOURCE_MUTATED | WRITE_OPERATION | AUTHORITY_SOURCE | CREDENTIAL/ROLE TYPE | ENTRYPOINT | DEPLOYMENT LOCATION | CURRENT_STATUS | EVIDENCE_CLASS | EVIDENCE_REFERENCE |
|---|---|---|---|---|---|---|---|---|---|---|---|
| W-LEGACY-1 | Supabase Dashboard / operator suspension action | Supabase-hosted product UI (third-party, not in this repository) | `auth.users` standing / account-suspension state (as operated via the hosted dashboard) | Manual operator-driven suspend/reactivate action | Human operator via Supabase's own authenticated dashboard session | Unknown — Supabase's own internal operator-authorization model (not this repo's DB roles) | Supabase dashboard UI (external) | Supabase-hosted infrastructure (external) | Presumed GOVERNANCE_AUTHORITATIVE_WRITER per M8 (`LEGACY_AUTHORITY`) | `UNKNOWN_EXTERNAL` (internals) / `DOCUMENTED_CANONICAL_FACT` (its designation as the legacy authority) | `PLATFORM_ARCHITECTURE.md` §SEC64 (quoted in `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §1.1); `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §8 "EVIDENCE THAT DOES NOT YET EXIST" row |
| W-2 | `services/spring-platform` account-suspension application code | Java / Spring | N/A — searched, not found | N/A | N/A | N/A | N/A | N/A | Confirmed ABSENT — no code implementing a legacy suspension write path | `DOCUMENTED_NONCANONICAL_FACT` | `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §1.1 (full repo-wide read of `services/spring-platform`) |
| W-3 | Next.js/Node application-level account-standing writer | TypeScript / Next.js Server Actions, Route Handlers, `services/*-api` | N/A — searched, not found | N/A | N/A | N/A | N/A | N/A | Confirmed ABSENT — no `suspend`/`account_standing`/`staff_account`/`banUser`/`deactivate` writer found anywhere in `src/`, `services/*-api/`, or `scripts/` | `OBSERVED_REPOSITORY_FACT` (new to this round; independent of, and consistent with, W-2) | This round's fresh case-insensitive keyword search of `src/` and `services/*-api` (see §5); zero application-code matches |
| W-4 | Migration-journey test documentation | TypeScript test fixture (`journey-registry.ts`) | Documentation-only, no runtime mutation | N/A | N/A | N/A | Test fixture, not runtime code | `src/test/migration/e2e/` | Independently corroborates W-2/W-3's absence finding | `OBSERVED_REPOSITORY_FACT` | `src/test/migration/e2e/journey-registry.ts` lines ~399–418: "Account standing state machine (active, suspended, pending_deletion, terminated) does not exist in legacy." |
| W-5 | Supabase Auth Admin API self-service account deletion | TypeScript, `@supabase/supabase-js` service-role client | `auth.users` row deletion (cascades via `ON DELETE CASCADE`) | `DELETE` (via `auth.admin.deleteUser`) | Caller's own authenticated session only — resolved server-side from the session cookie | `SUPABASE_SERVICE_ROLE` (Supabase Auth Admin API key, distinct from the Postgres `DATABASE_URL` role in W-6) | `deleteAccount()` Server Action, `src/actions/account.ts`, zero parameters, structurally cannot target another user | Vercel/Next.js server runtime | ACTIVE in application code; scoped to self-service deletion only; **not** a suspension/standing writer; a distinct concern from Policy Item 7's subject | `OBSERVED_REPOSITORY_FACT` | `src/lib/supabase/admin.ts`; `src/application/account.ts`; `src/actions/account.ts` (read in full this round) |
| W-6 | Application Postgres pooled connection (`db/client.ts`) | Drizzle ORM over `postgres-js`, Supabase pooled Postgres | Various application tables (cron close/refresh, Knowledge Engine writes, governance events) — **not** `auth.users` standing/suspension | `INSERT`/`UPDATE` (RLS-bypassing role) | Server-side only (`server-only` import); used by cron (`/api/cron/nightly`) and migration/seed scripts | `DATABASE_URL`-bound Postgres role, described in-repo as "service-role" but a **distinct credential concept** from W-5's Supabase Auth Admin API key | `src/db/client.ts`; consumers: `src/application/cron.ts`, Knowledge Engine repositories, governance event append | Server runtime / CI migration scripts | ACTIVE; no account-standing/suspension mutation found anywhere in its call sites | `OBSERVED_REPOSITORY_FACT` | `src/db/client.ts`; migrations `0002`, `0022`, `0023`, `0027`, `0031`, `0037` (service_role RLS-bypass comments) |
| W-7 | `profiles.ke_role` (Knowledge Engine governance role column) | Drizzle schema, Postgres trigger | `profiles.ke_role` | Row created by `handle_new_user()` DB trigger only; no application "use server" action updates it (RLS deliberately has no UPDATE policy for `authenticated`) | DB trigger (bootstrap) only | N/A (no application-layer writer exists) | N/A | Postgres trigger, DB-side only | Effectively no application writer exists beyond bootstrap; a distinct concern (KE governance role, not account standing) from Policy Item 7's subject | `OBSERVED_REPOSITORY_FACT` | `src/db/schema/profiles.ts` (read in full this round) |
| W-8 (target, not legacy) | Spring Account Lifecycle `PostgresAccountStandingRepository` | Java, SECURITY DEFINER Postgres functions | `account_lifecycle` schema tables | `bootstrap_active_standing` / `apply_standing_transition` (via SECURITY DEFINER functions only, no raw DML) | `kpss_account_lifecycle_app` role — SELECT + EXECUTE on exactly 3 functions, no raw DML | Dedicated least-privilege Postgres role | Spring `platform-account` module | Implemented, local-only, `PRODUCTION_WIRING: ABSENT`, `targetProvisioned: false` | `OBSERVED_REPOSITORY_FACT` / `DOCUMENTED_NONCANONICAL_FACT` | `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §1.2–§1.3; V004/V008 migrations |

**Explicit non-writers checked and ruled out this round:** `src/app/api/
ai-coach/ask/route.ts` (AI coaching stream, no account-mutation);
`src/app/api/cron/nightly/route.ts` (writes only via W-6, no standing
mutation); all eight `services/*-api` Node microservices (`planner`,
`progress`, `analytics`, `exams`, `settings`, `social`, `ai`, `game`) —
each migrates its own isolated DB via `scripts/migrate-service-db.ts`
and none references `suspend`/`account_standing`/`staff_account`/
`banUser`/`deactivate`; `scripts/backfill-curriculum-identity.ts` and
`scripts/sync-storage-photos.mjs` (curriculum/storage concerns only, no
account-mutation).

## §7. Proven topology

`OBSERVED_REPOSITORY_FACT` + `DOCUMENTED_NONCANONICAL_FACT` (independently
corroborated by two separate parts of the repository — the Spring-side
prep doc's exhaustive search, and this round's independent Next.js/Node
search plus the `journey-registry.ts` test documentation):

- **No application-code account-standing/suspension writer exists
  anywhere in this repository** — not in `services/spring-platform`, not
  in the Next.js application, not in any `services/*-api` Node
  microservice, not in `scripts/`.
- The only privileged writers that do exist in-repository (W-5 self-
  service account deletion, W-6 the pooled Postgres cron/KE connection,
  W-7 the KE role bootstrap trigger) are **all distinct concerns** from
  account standing/suspension and must not be conflated with Policy Item
  7's subject.
- The Spring target-side Account Lifecycle write path (W-8) exists,
  is local-only, and has **no production wiring or activation** —
  `targetProvisioned: false`.

## §8. Inference-only / unknown topology

`INFERENCE_ONLY` / `UNKNOWN_EXTERNAL`:

- **How** the Supabase Dashboard's own suspension action is internally
  implemented (which internal Postgres role it executes as, whether it
  consults any internal switch, whether operator access is scoped
  per-account or only per-project) is **not observable from this
  repository** and is not established by any canonical or non-canonical
  document read this round. This is explicitly flagged
  `EXTERNAL_PREEXECUTION_REQUIRED` in `STAGE6_POLICY_APPROVAL_DOSSIERS.md`
  §8's "EVIDENCE THAT DOES NOT YET EXIST" row — a fact about the real
  hosted system, not derivable from source.
- It is `INFERENCE_ONLY` (not proven) that the Supabase Dashboard's
  suspension path is the *sole* legacy authoritative writer — this is
  the canonically-assumed model (per M8's `LEGACY_AUTHORITY` designation
  and `PLATFORM_ARCHITECTURE.md` §SEC64's characterization of account
  lifecycle as "a manual Supabase-dashboard purge"), but no repository
  artifact independently proves there is no *other*, undiscovered
  operator-side path (e.g. a direct SQL console action, a support-ticket
  process) that could also mutate standing outside the dashboard UI.
  This document does not assert such a path exists — it flags the
  absence of proof that it doesn't.

## §9. Target writer state

```
TARGET_WRITER_IMPLEMENTATION:      LOCAL_ONLY (Spring Account Lifecycle, W-8; V004/V008)
PRODUCTION_ACTIVATION:             ABSENT
AUTHORITY:                         NOT_AUTHORIZED
targetProvisioned:                 false
```

`targetProvisioned: true` (if ever declared) is explicitly compatible
with `TARGET_AUTHORITY: NOT AUTHORIZED` per
`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` §`EV-A` row — deployment/health is
not the same claim as writer authority.

## GOVERNANCE_AUTHORITATIVE_WRITER vs TECHNICALLY_OBSERVED_AUTHORITATIVE_WRITER

```
GOVERNANCE_AUTHORITATIVE_WRITER (per M8, LEGACY):        Supabase Dashboard / operator suspension mechanism (W-LEGACY-1)
TECHNICALLY_OBSERVED_AUTHORITATIVE_WRITER (from source):  NONE FOUND IN-REPOSITORY — the only technically observable
                                                            candidate for "current authoritative account-standing writer"
                                                            is the external, unobservable Supabase Dashboard action itself
                                                            (W-LEGACY-1); no in-repository code independently confirms or
                                                            contradicts this
LEGACY_WRITER_TOPOLOGY_STATUS:                            PARTIALLY_PROVEN
EXTERNAL_UNINSPECTED_WRITER_PATHS_POSSIBLE:                YES
DASHBOARD_PATH_EXCLUSIVITY:                                NOT_PROVEN_EXCLUSIVE
```

Rationale for `PARTIALLY_PROVEN` (not `PROVEN`, not `INFERENCE_ONLY`, not
`UNKNOWN`): it is **proven** (repository-observed, doubly corroborated)
that no in-repository code writes account standing/suspension. It is
**not proven** (only canonically documented / inferred) exactly how the
one real external writer that does exist — the Supabase Dashboard —
performs its writes internally, because that system's internals are
outside repository observability (`UNKNOWN_EXTERNAL`).

Additional topology fields:

```
WRITER_COUNT (in-repository, account-standing-specific):  0
WRITER_COUNT (external, presumed):                          1 (Supabase Dashboard/operator path)
RUNTIME_LOCATIONS:                                          Supabase-hosted (external); no in-repo runtime location applies
CREDENTIAL_MODEL:                                           UNKNOWN_EXTERNAL for the legacy path; W-5/W-6/W-7 credential
                                                              models are OBSERVED_REPOSITORY_FACT (see §6) but are distinct
                                                              concerns, not the legacy account-standing writer
DB_PRIVILEGE_MODEL:                                          UNKNOWN_EXTERNAL for the legacy path
ROUTING_MODEL:                                               UNKNOWN_EXTERNAL for the legacy path (no in-repo route reaches it)
DEPLOYMENT_MODEL:                                            Supabase-hosted, third-party, not deployed or operated by this
                                                              repository's CI/CD
```

## §10. Option 1 — Routing removal

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`.**

Rationale: routing removal requires that clients reach the writer
exclusively through an edge/BFF this repository (or the Project Owner's
organization) controls. It is `UNKNOWN_EXTERNAL` whether the Supabase
Dashboard's own suspend action is reachable through any such routed
edge at all, or whether it goes directly to Supabase's own backend with
no interposable route. Per `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §8.1:
"Weak unless the legacy dashboard's write path is *exclusively* reachable
through that routed edge — likely not true for a direct admin-dashboard
action." Not ruled out; not confirmed viable. Missing fact: "Is the
dashboard's suspend action routed through anything this repository
controls?" (`EXTERNAL_PREEXECUTION_REQUIRED`).

## §11. Option 2 — Feature / ownership switch

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`.**

Rationale: requires every legacy mutation path, including the dashboard,
to consult a switch. It is `UNKNOWN_EXTERNAL` whether Supabase's
dashboard UI consults any application-level switch at all — Supabase's
dashboard is a vendor product surface, not code this repository can
instrument by default. Missing fact: "Can a switch check be added to a
third-party dashboard's write path, or only to paths this repository
owns?" (`EXTERNAL_PREEXECUTION_REQUIRED`).

## §12. Option 3 — DB role / write-privilege revocation

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`.**

Rationale: this mechanism is enforced at the database layer, independent
of which UI issues the write — architecturally the strongest fit *if* the
Supabase Dashboard's writes execute through a revocable, sufficiently
scoped DB role. This repository has a directly analogous, already-
accepted local verification technique (`Stage5PrivilegeMatrixIT`/
`Stage6FailClosedIT`'s catalog-based privilege-check pattern — a real
local precedent, `OBSERVED_REPOSITORY_FACT`), which is the strongest
existing local evidence of verification-method maturity for this option.
However, it is `UNKNOWN_EXTERNAL` which DB role Supabase's dashboard
writes actually execute as, and whether that role is shared with
non-staff-cohort accounts (a shared, table-scoped role revocation could
be far broader than the staff cohort alone — a scope-leakage risk, not a
selection). Missing fact: "Which DB role do the Supabase dashboard's
writes use, and is that role shared across non-staff accounts?"
(`EXTERNAL_PREEXECUTION_REQUIRED`).

## §13. Option 4 — Deployment-generation fencing

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`** *(corrected from
`NOT_APPLICABLE` — `C-MED-01` remediation; see §5's strict
`NOT_APPLICABLE` rule).*

Rationale: no generation-fenced legacy writer is currently proven to
exist. The prior classification inferred structural inapplicability
solely from the Supabase Dashboard's documented manual-UI nature and
this repository's own lack of a deployment-generation primitive for that
path — under the corrected `NOT_APPLICABLE` semantics (§5), that
inference is invalid, because repository absence does not establish
structural impossibility. `LEGACY_WRITER_TOPOLOGY_STATUS:
PARTIALLY_PROVEN` and `EXTERNAL_UNINSPECTED_WRITER_PATHS_POSSIBLE: YES`
mean the real production topology may include an independently deployed
worker, serverless function, or scheduled job outside this repository's
visibility that also participates as a Policy Item 7-relevant writer;
such a component could in principle possess, expose, or be made to carry
a deployment-generation identity checkable at an authoritative write
boundary. Applicability therefore depends on external topology facts
(F8, F9 — §21) not yet known. No preference or implementation
recommendation is stated; this classification does not suggest the
mechanism should be adopted.

## §14. Option 5 — Epoch fencing

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`** *(corrected from
`NOT_APPLICABLE` — `C-MED-01` remediation; see §5's strict
`NOT_APPLICABLE` rule).*

Rationale: the prior classification overstated the mechanism as
inherently requiring a sharded/placement-style consensus system this
repository owns. That overstates the canonical mechanism's actual
precondition: a durable authoritative-write guard could theoretically
enforce an epoch or version-validity check at any shared verification
point a write is forced through, not only in a sharded-placement design.
Whether every Policy Item 7-relevant legacy write (dashboard-issued or
otherwise, per `DASHBOARD_PATH_EXCLUSIVITY: NOT_PROVEN_EXCLUSIVE`) can be
forced through such a guard is unknown — it depends on external topology
and provider/control-plane facts (F6, F8, F11 — §21) not yet
established. No recommendation is stated.

## §15. Option 6 — Command-owner generation

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`** *(corrected from
`NOT_APPLICABLE` — `C-MED-01` remediation; see §5's strict
`NOT_APPLICABLE` rule).*

Rationale: no existing command-owner-generation layer is proven to exist
for this context. Its absence from the repository does not make the
mechanism structurally impossible — the corrected `NOT_APPLICABLE` rule
(§5) excludes exactly this inference. Viability depends on whether all
authoritative legacy writes — including any writer outside repository
visibility (F8) — can later be mediated through an enforceable
owner-generation verification point, and whether the Supabase
Dashboard's own writes could bypass such a point (F11). Neither fact is
established. No recommendation is stated.

## §16. Option 7 — Credential revocation

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`.**

Rationale: plausible if Supabase operator access can itself be scoped or
revoked per account or per operator. This is `UNKNOWN_EXTERNAL` —
Supabase's own operator/dashboard access model (project-level roles vs.
per-record scoping) is not established by any repository or canonical
artifact. If operator credentials are the only path to legacy mutation,
this mechanism is strong; if operator access can only be revoked wholesale
(not scoped to exclude specific accounts), it risks broader blast radius
than the staff cohort alone. Missing fact: "Can Supabase operator access
be scoped to exclude specific accounts, or only revoked wholesale?"
(`EXTERNAL_PREEXECUTION_REQUIRED`).

## §17. Option 8 — Process drain + ownership lease

**Classification: `POTENTIALLY_VIABLE_PENDING_FACTS`** *(corrected from
`NOT_APPLICABLE` — `C-MED-01` remediation; see §5's strict
`NOT_APPLICABLE` rule).*

Rationale: no in-repository long-running Policy Item 7-relevant writer
was found (§6–§7), and `PostgresWorkQueue.java`'s lease+generation
pattern remains an unrelated-context precedent (work-queue processing,
not Account Lifecycle or the legacy suspension path). However, external
production workers, cron jobs, or queue consumers relevant to Policy
Item 7 have not been ruled out (`EXTERNAL_UNINSPECTED_WRITER_PATHS_
POSSIBLE: YES`; F8, F10 — §21) — the topology does not yet justify
`NOT_APPLICABLE`. Whether any such component, or the Supabase
Dashboard's own operator-session model, holds long-lived writer
authority, in-flight work, or lease-like ownership semantics requiring
an explicit drain/handoff step is unknown. No recommendation is stated.

## §18. Option 9 — Equivalent independently-verifiable mechanism

**Classification: `INSUFFICIENT_EVIDENCE` — `NO_EQUIVALENT_MECHANISM_IDENTIFIED`.**

Rationale: this option is open by definition and depends entirely on a
specific proposed mechanism. No repository artifact — canonical or
non-canonical — proposes a concrete candidate for this catch-all. Per
this round's explicit instruction, none is invented here. If a specific
mechanism is ever proposed, it would need its own dry-run design before
`EV-H` could exercise it, per the existing dossier's own note.

## §19. Neutral option matrix (no ranking, no winner, no preference)

| # | Mechanism | Classification | Local verification precedent exists? | External fact required? |
|---|---|---|---|---|
| 1 | Routing removal | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 2 | Feature / ownership switch | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 3 | DB role / write-privilege revocation | POTENTIALLY_VIABLE_PENDING_FACTS | Yes (`Stage5PrivilegeMatrixIT`/`Stage6FailClosedIT` pattern) | Yes |
| 4 | Deployment-generation fencing | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 5 | Epoch fencing | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 6 | Command-owner generation | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 7 | Credential revocation | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 8 | Process drain + ownership lease | POTENTIALLY_VIABLE_PENDING_FACTS | No | Yes |
| 9 | Equivalent independently-verifiable mechanism | INSUFFICIENT_EVIDENCE (no candidate identified) | N/A | N/A |

**No score, ranking, winner, recommendation, or preferred option is
stated anywhere in this document.** Eight of the nine mechanisms (1, 2,
3, 4, 5, 6, 7, 8) remain simultaneously viable pending external facts
about the real production writer topology and the Supabase Dashboard's
write path (§21) — per this round's instruction, this document stays
neutral among them. *(Corrected this round — `C-MED-01`: Options 4, 5,
6, and 8 were previously misclassified `NOT_APPLICABLE` based on
repository absence and documented manual-dashboard usage rather than
proven structural impossibility; see §5's corrected `NOT_APPLICABLE`
rule and §13–§17.)*

## §20. Decision-grade requirements (verbatim, A–K)

Any eventual selection must satisfy:

A. Legacy writer cannot successfully commit authoritative writes after
   fencing.
B. Target writer can later become sole writer only after separate
   authorization.
C. Fence state is independently observable/verifiable.
D. Restarting an old legacy process cannot restore writer authority.
E. Stale deployment cannot bypass fence.
F. Credential reuse cannot bypass fence.
G. No dual-authority interval.
H. Failure is fail-closed.
I. Rollback/reversal semantics are explicit.
J. Fence can be tested synthetically before production use where
   possible.
K. EV-H can collect independently verifiable evidence.

## §21. External fact-gap inventory

| FACT_ID | QUESTION | WHY_REQUIRED | WHICH_OPTIONS_DEPEND_ON_IT | SOURCE_SYSTEM_EXPECTED | RISK_IF_UNKNOWN | CAN_REPOSITORY_ANSWER |
|---|---|---|---|---|---|---|
| F1 | Is the Supabase Dashboard's suspend/reactivate action routed through any edge/path this repository's organization controls? | Determines Option 1 viability | 1 | Supabase project configuration / dashboard architecture | Selecting Option 1 without this could produce an unverifiable, non-fenced "fence" | NO |
| F2 | Does the Supabase Dashboard UI consult any application-level feature switch before writing? | Determines Option 2 viability | 2 | Supabase dashboard internals (vendor) | Same as F1 for Option 2 | NO |
| F3 | Which Postgres DB role does the Supabase Dashboard's suspend/reactivate write execute as? | Determines whether Option 3 can be scoped without collateral impact | 3 | Supabase-hosted Postgres instance | Revoking too broad a role could break unrelated (non-staff) legacy functionality | NO |
| F4 | Is that role (F3) shared with non-staff-cohort accounts' legitimate legacy writes? | Determines Option 3's scope-leakage risk | 3 | Same as F3 | A shared-role revocation could unintentionally fence non-staff accounts, violating the requirement that non-staff accounts remain mutable via legacy | NO |
| F5 | Can Supabase operator access be scoped per-account, or only revoked/granted at the project/operator level? | Determines Option 7 viability and blast radius | 7 | Supabase's own operator-access/IAM model | An operator-level-only revocation could remove legitimate operator access to non-staff accounts too | NO |
| F6 | Does the Supabase Dashboard's suspend/reactivate write path, or any other Policy Item 7-relevant legacy writer (per F8), pass through any shared database function, API endpoint, or command-handling layer capable of enforcing an epoch, version, or command-owner-generation check before the write commits? | Determines Option 5 and Option 6 viability (`C-MED-01` remediation — previously mis-scoped as an inapplicability check only) | 5, 6 | Supabase product internals (vendor) / production application architecture | An epoch or command-owner-generation fence built on a non-existent or bypassable verification point would be an ambiguous, non-independently-verifiable fence | NO |
| F7 | Does any direct SQL/operator/provider-console path exist to mutate account standing outside the Supabase Dashboard UI itself, or outside any single proposed application-level fence point (routing, switch, DB role, generation/epoch check, or lease)? | Confirms whether W-LEGACY-1 is the sole legacy writer, or whether an undiscovered second writer or bypass path exists | All (1–8) — affects whether "the" legacy writer is singular and whether any single-point fence is complete | Supabase project operational practice / organizational process | If a second path exists, any fence scoped only to one proposed enforcement point would be incomplete, violating requirement A | NO |
| F8 | Does any production Policy Item 7-relevant writer exist as an independently deployed service, serverless function, scheduled job, or background worker outside this repository's visibility (i.e., besides the Supabase Dashboard UI itself)? | Establishes the base production topology fact that Options 4, 5, 6, and 8 each depend on — `EXTERNAL_UNINSPECTED_WRITER_PATHS_POSSIBLE: YES` means this is not yet ruled out | 4, 5, 6, 8 | Cloud/provider deployment inventory (Vercel, Supabase Edge Functions, any connected serverless/cron platform) | Selecting or ruling out Options 4/5/6/8 without this fact risks either a false `NOT_APPLICABLE` or a fence that misses a real writer | NO |
| F9 | If such a writer (F8) exists, does it possess, expose, or could it be made to carry a deployment-generation identity (e.g. a build/version/instance tag) that could be checked and enforced at an authoritative write boundary? | Determines Option 4 viability | 4 | Deployment manifests / runtime metadata of any discovered writer | Selecting Option 4 without this could produce an unverifiable, non-fenced "fence" | NO |
| F10 | Does any external background process, worker, or the Supabase Dashboard's own operator-session model hold long-lived writer authority, in-flight work, queue ownership, or lease-like ownership semantics that would require an explicit drain/handoff step? | Determines Option 8 viability | 8 | Background-worker/queue-consumer configuration and operational documentation | Selecting Option 8 without this could assume a "process" to drain that does not actually exist, or miss one that does | NO |
| F11 | If a generation/epoch/owner-verification enforcement point were introduced (per Options 4, 5, or 6), could the Supabase Dashboard's own manual/provider-managed writes bypass it entirely (i.e., write through a path that never reaches the new enforcement point)? | Determines whether Options 4, 5, 6, or 8 could be silently bypassed by the dashboard itself | 4, 5, 6, 8 | Supabase product architecture / production application architecture | An enforcement point the dashboard can bypass would produce exactly the ambiguous/non-independently-verifiable fence outcome the writer-fencing invariants (§4) forbid | NO |

```
EXTERNAL_FACT_GAP_COUNT: 11
MINIMUM_DECISION_FACT_SET: F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11
```

Every fact gap currently identified (F1–F11) is load-bearing to at least
one of the eight still-viable canonical options (§10–§17); none in this
inventory is secondary or context-only, so the minimum decision fact set
equals the full current fact inventory. `C-MED-02` remediation: the
failed candidate's claim that F1–F5 alone were the sufficient minimum
decision fact set is withdrawn — that claim was too narrow because it
rested on the since-corrected premature exclusion of Options 4, 5, 6,
and 8 (`C-MED-01`).

No answer to any F1–F11 is fabricated or guessed anywhere in this
document.

## §22. Future read-only external fact-finding execution plan (NOT executed)

This plan is prepared for a **future**, separately authorized round. It
is **not executed** by this document. It contains no mutation,
revocation, rotation, or destructive operations.

| Step | Read-only source | Required permission | Expected evidence | Redaction rules | STOP conditions | VERIFIED vs INCONCLUSIVE |
|---|---|---|---|---|---|---|
| 1 | Supabase project dashboard configuration / access-control settings (read-only inspection) | Read-only project-viewer access, explicitly authorized by Project Owner | Whether operator roles exist, and whether they can be scoped per-record (answers F5) | No real staff/user identifiers captured in any output | Any ambiguous permission-model reading; any indication real account state would be touched | VERIFIED only if the access-control model is unambiguously documented/observed; otherwise INCONCLUSIVE |
| 2 | Supabase project's Postgres role catalog (`pg_roles`, `pg_default_acl`, `information_schema` — read-only `SELECT`) | Read-only DB credential, explicitly authorized | Which role the dashboard's writes execute as; whether that role is shared with other legacy write paths (answers F3, F4) | No row-level user data selected — only role/grant metadata | Any query touching real `auth.users` row content; any ambiguous role-attribution result | VERIFIED only if the executing role is unambiguously attributable; otherwise INCONCLUSIVE |
| 3 | Supabase support/documentation channel inquiry (read-only, informational) | None beyond existing support access | Whether Supabase exposes any routing chokepoint, switch-consultation hook, or generation/epoch/lease primitive (answers F1, F2, F6) | N/A — vendor-facing, no internal data shared | A vendor response that itself requires mutating a real account to test | VERIFIED only on an unambiguous vendor confirmation; otherwise INCONCLUSIVE |
| 4 | Internal operational-process review (read-only interview/documentation review, no system access) | Access to existing internal runbooks/process docs, if any exist | Whether any non-dashboard operator path to mutate standing exists (answers F7) | No real staff names recorded beyond role titles | Discovery of an undocumented, unreviewed mutation path | VERIFIED only if all operator-side mutation paths are enumerated and confirmed exhaustive; otherwise INCONCLUSIVE |
| 5 | Deployment / serverless / background-job inventory across all connected providers (read-only listing — e.g. Vercel project dashboard, Supabase Edge Functions list, any connected cron/queue platform) | Read-only inventory-viewer access, explicitly authorized | Whether any independently deployed writer exists outside repository visibility (answers F8) | No real user/account data — inventory metadata (service names, triggers) only | Discovery of a writer whose access would require anything beyond read-only listing to enumerate | VERIFIED only if the full inventory is enumerable and confirmed exhaustive; otherwise INCONCLUSIVE |
| 6 | Runtime/deployment metadata inspection of any writer discovered in step 5 (read-only — build tags, version manifests, instance identifiers) | Read-only deployment-metadata access | Whether a discovered writer carries, or could carry, a checkable deployment-generation identity (answers F9) | No real user/account data | Any indication that testing this would require a real deployment change | VERIFIED only if the metadata model is unambiguous; otherwise INCONCLUSIVE |
| 7 | Background-worker / queue-consumer ownership and lease-model documentation review (read-only — configuration and existing runbooks only) | Read-only access to existing configuration/documentation | Whether any external process holds long-lived writer authority, in-flight work, or lease-like ownership semantics (answers F10) | No real user/account data | Discovery that answering this would require observing a real in-flight production mutation | VERIFIED only if the ownership/lease model (or its absence) is unambiguously documented; otherwise INCONCLUSIVE |
| 8 | Architectural bypass review — read-only comparison of the Supabase Dashboard's write path against any hypothetical enforcement point identified in steps 1–3 | None beyond existing architecture-review access | Whether the dashboard's writes could bypass a proposed generation/epoch/owner-verification enforcement point (answers F11) | No real user/account data | Any finding that would require actually installing and testing a real enforcement point against a real account | VERIFIED only on an unambiguous architectural conclusion; otherwise INCONCLUSIVE |

Every step above is read-only. None grants, revokes, rotates, or tests
any real credential; none touches any real account's standing.

## §23. EV-H dependency

```
EV_H_STATUS:   BLOCKED
EV_H_BLOCKER:  POLICY7_MECHANISM_UNRESOLVED
```

Per `STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`, `EV-H`'s prerequisite is
`EV-A`, `EV-B`, `EV-E` PASS **and** Policy Decision item 7 resolved — "the
mechanism itself is not chosen by this runbook." Policy Item 7 mechanism
selection precedes `EV-H` by construction. This document's own repository
analysis, and the future external fact-finding plan in §22, are both
explicitly **not** `EV-H` — `EV-H` is the controlled, synthetic-account
dry run of a *chosen* mechanism, which cannot occur before a mechanism is
selected by the Project Owner.

## §24. Project Owner decision form (verbatim template, nothing pre-checked)

```
STAGE 6 — POLICY ITEM 7 — PROJECT OWNER DECISION FORM

Select exactly one mechanism (or record "multiple, scoped per sub-context"
if applicable), OR record that a decision is deferred pending external
fact-finding:

[ ] 1. Routing removal
[ ] 2. Feature / ownership switch
[ ] 3. DB role / write-privilege revocation
[ ] 4. Deployment-generation fencing
[ ] 5. Epoch fencing
[ ] 6. Command-owner generation
[ ] 7. Credential revocation
[ ] 8. Process drain + ownership lease
[ ] 9. Equivalent independently-verifiable mechanism — describe: ____________________

PROJECT_OWNER_APPROVAL: NOT_YET_MADE
MECHANISM_SELECTION: UNRESOLVED
```

No box above is pre-checked. No mechanism is pre-selected.

## §25. Decision readiness determination

```
POLICY7_DECISION_READINESS: BLOCKED_BY_EXTERNAL_FACTS
```

Rationale: eight of the nine canonical options (1, 2, 3, 4, 5, 6, 7, 8)
remain genuinely and simultaneously viable, but discriminating among
them — or confirming any one of them actually satisfies decision-grade
requirements A–K — depends on external facts (§21, F1–F11) about the
real production writer topology and the Supabase Dashboard's internal
write path that this repository cannot supply. *(Corrected this round,
`C-MED-02`: the failed candidate's claim that F1–F5 alone formed the
sufficient minimum decision fact set is withdrawn as too narrow — it
rested on the since-corrected premature exclusion of Options 4, 5, 6,
and 8, `C-MED-01`.)* The `MINIMUM_DECISION_FACT_SET` (§21) needed before
a fully decision-grade selection is possible is now F1 through F11 —
every fact gap currently identified is load-bearing to at least one
still-viable option. Project Owner selection remains blocked until this
expanded, load-bearing external fact set is resolved sufficiently to
evaluate the canonical menu without premature exclusion. This packet
remains neutral among all eight still-viable options even under
`BLOCKED_BY_EXTERNAL_FACTS` — it does not pre-narrow toward any one of
them.

## §26. What selecting a mechanism would NOT authorize

Choosing an option on the form in §24, by itself, would **not**
authorize:

- Implementation of the chosen mechanism.
- Production credential revocation.
- Production DB privilege revocation.
- Production routing change.
- A writer switch.
- `TARGET_AUTHORITY`.
- `EV-H` execution.
- A Stage 6 canary.
- Production cutover.
- Legacy retirement.
- Any M8 transition.

Those require their own subsequent gates.

## §27. Candidate-specific implementation Low separation

`STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT` (recorded in
`STAGE6_STAFF_IDENTITY_LOCAL_EMPTY_MECHANISM_IMPLEMENTATION_STATE_RECORD.md`
§6) is preserved here **unchanged and separately**:

```
STATUS: OPEN_NON_BLOCKING
```

This is the **V008 staff-identity local reconciler** finding — a fact
about the runtime role's ability to self-restore one of two revoked
`EXECUTE` grants (`grant_staff_allowlist_standing` /
`revoke_staff_allowlist_standing`) via
`reconcile_staff_allowlist_privileges()`, unless the reconciler `EXECUTE`
grant or the runtime role's login itself is also revoked. **This is a
different mechanism and a different governance concern from Policy Item
7's legacy production writer fencing.** Item 7 concerns fencing the
*external Supabase Dashboard's* legacy suspension path; the reconciler
constraint concerns the *target-side, local-only* staff allow-list
implementation's own privilege-reconciliation behavior. Neither
supersedes, resolves, or is resolved by the other.

## §28. Historical Low ledger (exact, unchanged, count 5)

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

**OPEN (3):**
1. `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`
2. `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`
3. `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`

**CLOSED (2):**
4. `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
5. `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

The candidate-specific supplemental Low (§27) is tracked separately and
is never summed into this historical count of 5.

## §29. Non-ledger observations (exact, unchanged, count 6)

```
NON_LEDGER_COUNT: 6
```

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

No observation above is closed, narrowed, or reclassified by this round.

## §30. Production / external boundaries

```
PRODUCTION_WIRING:                    ABSENT (unchanged)
CURRENT_PRODUCTION_STAFF_IDENTITY_SOURCE: ABSENT (unchanged)
EXTERNAL_EVIDENCE_COLLECTION:         NOT_AUTHORIZED (unchanged)
SUPABASE_PRODUCTION_ACCESS_THIS_ROUND: NONE — no production system was
                                        accessed, queried, or modified;
                                        all evidence in this document is
                                        static repository/documentation
                                        analysis
CREDENTIAL_REVOCATION_THIS_ROUND:     NONE
DB_PRIVILEGE_REVOCATION_THIS_ROUND:   NONE
WRITER_DISABLED_THIS_ROUND:           NONE
ROUTING_CHANGED_THIS_ROUND:           NONE
DEPLOYMENT_CHANGED_THIS_ROUND:        NONE
EPOCH/LEASE/GENERATION_CREATED_THIS_ROUND: NONE
```

## §31. Next safe action

```
POLICY7_DECISION_READINESS: BLOCKED_BY_EXTERNAL_FACTS
```

Per this document's own next-safe-action logic: likely next category is
**`STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_PREPARATION`**
(or an exact source-consistent equivalent name chosen in a future round).
This document does **not** authorize execution of that category — it
only identifies it as the next source-backed governance step.
