# KPSS-OS Overnight Handoff

## Timestamp

2026-08-24 (updated after P2-E.1 — concept authority + graph edge audit closure, immediately
following P2-E — Concept Merge closure, immediately following P2-D.2 — migration 0035 applied
to PRODUCTION, immediately following P2-D.1 — pre-production authorship/authority closure,
immediately following P2-D — Review Authorship + Four-Eyes Foundation, all after the overnight
V1/V2 session below)

## Current HEAD

368e38d — docs(security): record P2-E.1 concept authority + graph edge audit closure

This is the SOLE authoritative HEAD line in this file. `8b2713e` (below, under "Completed
Tonight") is a historical checkpoint from the overnight session, superseded by sixteen
P2-D/P2-D.1/P2-D.2/P2-E/P2-E.1 commits on top of it — do not treat it as current. `0c7b591`,
`6947912`, `c6752ce`, and `78a9886` (P2-D's, P2-D.1's, P2-D.2's, and P2-E's own final commits)
are also superseded — do not treat any of them as current.

P2-D commits (in order): `47e1558` (feat — schema/migration/domain/repository/service/action),
`85dff93` (test — authorship + four-eyes integration coverage), `0c7b591` (docs — security
invariants closure), `346ee64` (docs — this handoff, first update).

P2-D.1 commits (in order, on top of P2-D): `4a5a23c` (fix — null-author create-path guard +
Blocks requireKeRole migration), `14b3501` (test — coverage for both fixes), `6947912`
(docs — security invariants closure), `2a88b4a` (docs — this handoff, second update).

P2-D.2 commits (in order, on top of P2-D.1): `c6752ce` (docs — production migration 0035
applied + fingerprint verification), `3d903fd` (docs — this handoff, third update).

P2-E commits (in order, on top of P2-D.2): `7cb7aeb` (feat — Concept Merge implementation,
repoint methods, new LearningObjectiveRepository, mergeConcepts requireKeRole migration),
`17fe61f` (test — unit + real-DB + authz coverage), `78a9886` (docs — security invariants
closure), `0184b44` (docs — this handoff, fourth update).

P2-E.1 commits (in order, on top of P2-E): `ca8defb` (fix — requireKeRole migration for the
remaining five concepts.* operations), `30b5f0a` (test — authz coverage), `368e38d`
(docs — security invariants closure, including the graph edge audit). This handoff's own
update to `368e38d` is not yet a commit hash reference to itself (see next commit after this
file is saved).

**Migration 0035 is still the only production migration** — P2-E required NO schema change
(repository methods alone were sufficient). It remains applied to BOTH TEST and PRODUCTION,
globally immutable —
never edit it again. Any future schema change starts at `0036_*`.

## Git Status

Clean except pre-existing, unrelated frontend WIP (not touched, not mine):
`.claude/settings.local.json`, `README.md`, `docs/architecture/KPSS_OS_Architecture_Final_v1.0.md`,
`docs/planning/KPSS_OS_Implementation_Plan_v1_0.md`, `package-lock.json`,
`src/app/globals.css`, `src/components/shell/app-shell.tsx`, `src/components/shell/nav-items.ts`.
Plus a large set of untracked frontend/design-lab files (screenshots, `.browser-*`, `design-lab/`,
`docs/content/`, `src/app/(app)/ders/`, `src/features/`, etc.) — all pre-existing, none created or
touched this session.

## Completed Tonight

### P2-D — Review Authorship + Four-Eyes Foundation (resolves Decision Packet 2 below)

Explicit product/data-model decision handed down by the user: **per-version authorship**
(`block_version.created_by`), chosen over the block-level `author_id` alternative from
Decision Packet 2. Concept Merge (Decision Packet 1) was explicitly NOT touched this task.

- **files:** `src/db/schema/knowledge-engine/block.ts`, `src/db/migrations/0035_block_version_
  author.sql` (+ meta), `src/domain/knowledge-engine/shared/entities.ts`,
  `src/repositories/knowledge-engine/drizzle/block.repository.ts`,
  `src/services/knowledge-engine/review.service.ts` (+ drizzle impl),
  `src/actions/knowledge-engine/blocks.core.ts`, `blocks.ts`, `review.ts`, plus 5 integration
  test files, plus this handoff and the security invariants doc.
- **behavior:** `block_version.created_by uuid` (nullable, no FK — matches the existing
  KE actor-reference convention, e.g. `review_record.reviewer_id`/`audit_log.actor_id`, not
  `profiles.userId`'s FK-to-`auth.users` pattern). Legacy rows stay `NULL` permanently, never
  backfilled/guessed. New version writes always get a server-derived `UserId` from
  `requireAuthenticatedUser()` — client input cannot supply or spoof it (proven via a real-DB
  spoof-resistance test with independent read-back). `DrizzleReviewService.submitOutcome` now
  performs a REAL four-eyes check against the exact version under review (`contentRef` +
  `contentVersion` → `block_version`'s composite unique key), before the exit gate (exit gate
  is unconditionally fail-closed this sprint, so checking it first would make "four-eyes PASS"
  unreachable). Three proven outcomes: different author → four-eyes PASSES (blocked only by
  the still-fail-closed exit gate); same author → `reviewer_is_author` REJECT; NULL/unknown
  author → new, honestly-distinct `author_unknown` FAIL CLOSED (never conflated with
  `reviewer_is_author`, never a raw DB error).
- **tests:** 4 focused integration files, 30/30 PASS against real TEST DB (project
  `phdjqdsylbouexulzbjj`). Full suite: unit 533/533, integration 50 files/349 tests, 0 skip,
  0 fail, two consecutive full runs. tsc/eslint/build all PASS.
- **migration:** 0035 applied to **TEST project only**. Production 0035 = **PENDING** — do
  NOT apply without explicit user instruction (this was an explicit stop condition in the
  task spec, independent of the overnight mode's stop conditions).
- **commits:** `47e1558` (feat), `85dff93` (test), `0c7b591` (docs).

### P2-D.1 — Pre-production authorship/authority closure (immediately after P2-D)

Narrow pre-production verification pass on P2-D, requested before applying migration 0035 to
production. Found and closed two concrete boundary gaps; migration 0035 itself required NO
change (byte-inspected read-only, confirmed still a single nullable-column ADD).

- **files:** `src/services/knowledge-engine/block.service.ts` (+ drizzle impl),
  `src/actions/knowledge-engine/blocks.core.ts`, `blocks.schema.ts`, `blocks.ts`, plus 5 test
  files (`block-page.service.integration.test.ts`, `blocks.integration.test.ts`,
  `review.integration.test.ts`, `authz.integration.test.ts`, `authz-contract.test.ts`), plus
  the security invariants doc and this handoff.
- **finding 1 — null-author create path still possible:** `BlockService.createVersion`'s input
  type derived from `Omit<BlockVersion, "createdAt">`, inheriting the read model's nullable
  `createdBy` into the CREATE contract. The real production path (`blocks.ts` →
  `blocks.core.ts`) always supplied a real UUID, but the *service contract itself* type-checked
  a `createdBy: null` call, and one test fixture actually did this. Fixed: `CreateBlockVersionInput`
  is now a separate type requiring `createdBy: UserId` (non-null); `BlockVersion.createdBy`
  stays nullable for reads. Added a runtime guard in `DrizzleBlockService.createVersion`
  (throws if `!input.createdBy`) since TS alone can't stop an untyped/bypassed caller.
  `BlockRepository.insertVersion` deliberately left unchanged (repository stays a thin
  persistence primitive; the invariant belongs at the service layer).
- **finding 2 — Blocks action surface had no `requireKeRole()` gate:** unlike
  `governance.ts`/`review.ts` (closed under P2-A), `blocks.ts` only called
  `requireAuthenticatedUser()` and accepted `actingAs` as raw client input
  (`z.enum(ROLE_VALUES)`) with zero cross-check against `profiles.ke_role`. Audited every
  service/repository call in the reachable path — `actingAs`'s *value* was never used to gate
  or branch anything (only logged), so this wasn't a role-escalation hole. But it *was* a
  role-membership hole: an authenticated user with `ke_role IS NULL` (an ordinary student)
  could mutate Blocks by simply claiming any `actingAs` value, since nothing ever checked
  whether they held a real KE role at all. Classified: **Client-derived actingAs authority =
  SPOOFABLE**. Fixed: migrated all three Blocks mutations (`createBlock`, `createBlockVersion`,
  `submitBlockForReview`) to `requireKeRole()`, identical to governance/review. Split
  `blocks.schema.ts` into `*CoreSchema` (identity fields, `blocks.core.ts`'s internal contract)
  vs `*ActionSchema` (client-facing, no `actingAs`/`createdBy`) — P2-A's established two-tier
  pattern. `createBlockVersionCore` now takes one merged input object (`createdBy` + `actingAs`,
  both server-derived) instead of a positional `createdBy` param.
- **tests:** unit 538/538 (533 + 5 new — 3 new Blocks `*ActionSchema` cases via the existing
  shape-check loop in `authz-contract.test.ts` + 2 explicit spoofed-payload tests). Focused
  integration (5 files, real TEST DB): 43/43 PASS, including a new authz-integration test (G)
  proving a real DB-resolved role/identity flows correctly through `blocks.core.ts` — mirrors
  the existing governance test (F) without re-proving `requireKeRole()`'s already-covered
  fail-closed behavior (that stays in tests A/B/D/E, untouched). Full suite: integration 50
  files/351 tests (349→351, +2), 0 skip, 0 fail, two consecutive runs. tsc/eslint/build PASS.
- **migration 0035 pre-flight:** re-inspected bytes read-only — still exactly
  `ALTER TABLE "block_version" ADD COLUMN "created_by" uuid;`, no FK/default/backfill/other
  statement. No schema change required by either finding.
- **TEST cleanup:** re-verified — `block`/`block_version`/`review_record`/`concept`/
  `auth.users`/`profiles` = 0, canonical `validation_rule` = 91 (unchanged).
- **production:** writes = ZERO this task (TEST project only touched). Migration 0035 =
  **STILL PENDING** — do not apply without explicit user instruction.
- **commits:** `4a5a23c` (fix), `14b3501` (test), `6947912` (docs).

### P2-D.2 — Migration 0035 applied to PRODUCTION (immediately after P2-D.1, explicit user go-ahead)

User explicitly authorized exactly one production write: applying migration 0035. No other
production mutation was in scope or performed.

- **production target verification:** `list_projects` (not env-alias trust) — confirmed
  `kqovzwfxnwrjhzqddpoc` ("kpss-os", created 2026-07-05) as production, distinct from
  `phdjqdsylbouexulzbjj` ("kpss-os-test", created 2026-08-20).
- **pre-flight (read-only):** migration history through 0034 only (0035 absent, as expected).
  `block_version`: 4 columns, no `created_by`, 0 rows. Fingerprint captured: `profiles`=1,
  `auth.users`=1, `block`=0, `rfc`=0, `validation_rule`=91, table owner=`postgres`. Migration
  file bytes re-read immediately before apply — unchanged, still the single statement.
- **apply:** `apply_migration`, exactly once, the file's exact statement, no manual extra ALTER.
- **post-apply verification (read-only):** migration history now 0034+0035. `block_version.
  created_by`: `uuid`, `nullable=YES`, `default=NONE`, FK=NONE (0 constraint rows). Column
  count 4→5 (only the expected column added). Fingerprint re-measured, **identical**:
  `profiles`=1, `auth.users`=1, `block`=0, `rfc`=0, `validation_rule`=91, owner=`postgres`.
  `block_version` row count: 0 before → 0 after (table was empty in production both before and
  after — the "historical rows stay NULL" invariant had no real rows to test against here, but
  was already proven on real data in TEST during P2-D's Outcome C). Zero production test users,
  zero bootstrap, zero role/owner mutation.
- **migration 0035 is now globally applied + immutable** (TEST and production both). Never
  edit it again — any future schema change starts at `0036_*`.
- **commit:** `c6752ce` (docs — this checkpoint + handoff).

### P2-E — Concept Merge closure (resolves Decision Packet 1 below)

Explicit product decision handed down: merge is ONE atomic operation, partial merge FORBIDDEN.
Contradicts conflicts fail closed (no governance-resolution primitive invented — that stays a
future subsystem, same as before). Migration = NONE (repository methods alone sufficed).

- **files:** `src/services/knowledge-engine/concept.service.ts` (+ drizzle impl — full `merge()`
  implementation), `src/repositories/knowledge-engine/{fact-node,block,glossary}.repository.ts`
  (+ drizzle impls — new `repointConcept`), new `learning-objective.repository.ts` (+ drizzle
  impl, minimal — `findByConceptId` + `repointConcept` only), `src/actions/knowledge-engine/
  wiring.ts` + test wiring (new repo instantiation), `src/actions/knowledge-engine/concepts.
  {core,schema,ts}` (mergeConcepts requireKeRole migration), plus unit + integration + authz
  test files, plus the security invariants doc and this handoff.
- **behavior:** `merge(losing, winning, actor, reason)` — one `db.transaction()` (SERIALIZABLE
  isolation + `withSerializationRetry`, reusing `DrizzlePageService.appendBlock`'s already-
  proven M-03 mechanism verbatim): validate (not_found ×2, same_concept, invalid_lifecycle ×2
  — only a terminal/archived loser or winner, matching `deprecate()`'s existing leniency,
  contradicts_conflict — a direct contradicts edge between loser and winner in either direction,
  redirect_conflict — loser already redirects elsewhere) → CAS-deprecate loser → repoint all
  four reference tables (fact_node.concept_id, block_concept.concept_id, glossary_entry.
  concept_ref, learning_objective.concept_id — re-verified from actual current schema, matches
  the P2-C inventory exactly) → upsert redirect → append one `merge` lifecycle event. Only
  `block_concept` needed dedup (composite PK `(block_id, concept_id)` — a block already linked
  to both loser and winner would collide; the loser's row is deleted, the winner's is
  untouched); the other three tables have no such constraint.
- **frozen signature change:** `merge` now returns `Promise<Result<void, MergeRejected>>`
  instead of `Promise<void>` — six independently-distinguishable rejection reasons couldn't be
  expressed via a single thrown Error the way `LifecycleService.transition` already solves this
  exact problem with `Result`. The other five concept lifecycle operations are unchanged.
- **tests:** unit 550/550 (538 + 12 — 10 pure merge unit cases + 2 authz-contract cases).
  Focused integration (3 files, real TEST DB): 38/38 PASS; the merge-heavy file was ALSO run 3x
  in isolation to rule out flakiness in the concurrency case — all green. Full suite:
  integration 50 files/356 tests (351→356, +5), 0 skip, 0 fail, two consecutive runs.
  tsc/eslint/build all PASS.
- **migration:** NONE — no schema change was needed; 0035 remains the only production migration.
- **TEST cleanup:** verified — `concept`/`concept_alias`/`concept_redirect`/
  `concept_lifecycle_event`/`fact_node`/`block`/`block_concept`/`glossary_entry`/
  `learning_objective`/`edge`/`auth.users`/`profiles` = 0, canonical `validation_rule` = 91.
- **production:** writes = ZERO this task (TEST project only touched).
- **commits:** `7cb7aeb` (feat), `17fe61f` (test), `78a9886` (docs).

### P2-E.1 — Concept authority + graph edge audit closure (immediately after P2-E)

Narrow pre-frontend closure sprint on two concrete questions the P2-E report exposed.

- **files:** `src/actions/knowledge-engine/concepts.{core,schema,ts}`, plus authz test files,
  plus the security invariants doc and this handoff.
- **Part A — concepts.* authority gap, CLOSED:** P2-E had migrated only `mergeConcepts` to
  `requireKeRole()`; the other five operations (create/alias/rename/split/deprecate/redirect)
  still used `requireAuthenticatedUser()` + raw client `actor`/`actingAs`. Re-verified
  (grep, zero matches) that `actingAs`/`actor` are never used for authorization branching
  anywhere in `ConceptService`/`ConceptLifecycleService` — this was a role-membership spoof
  (a KE-role-less authenticated user could mutate concepts), not role-escalation, same class
  as the P2-D.1 Blocks finding. Fixed: `concepts.schema.ts` fully migrated to the
  `*CoreSchema`/`*ActionSchema` two-tier pattern for all six remaining operations; `concepts.ts`
  now uses `requireKeRole()` for all seven functions. `reason` deliberately stays client-facing
  everywhere (governance context, not identity).
- **Part B — graph edge / merge semantics, AUDITED, Classification D (spec ambiguous), NO
  code change:** Re-read Content Spec §6.1 (confirms Concept is a real graph node type — edges
  CAN reference Concept IDs, not inferable from FKs alone) and §7.5 (merge's "kaybedene bağlı
  tüm referanslar" language doesn't explicitly include or exclude graph edges). Tested
  Classification C (redirect resolution makes repoint unnecessary) against the actual
  `DrizzleGraphService` code — **disproven**: `learningPath`/`prerequisitesOf` call
  `edgeRepo.outgoing`/`incoming` directly, `ConceptRepository.resolveRedirect` is never called
  anywhere in `GraphService`. Classification A (must repoint) has no explicit textual support
  either. Classification B (edges stay with the historical/deprecated node, like
  `concept_alias`/`concept_lifecycle_event`) is a plausible analogy but not textually proven,
  and edges are functionally different from those two tables (actively used for pedagogical
  sequencing, not passive audit trail) — the consequence of guessing wrong is real. **Result:
  Classification D.** No semantics invented, merge code unchanged (no edge repoint added, no
  contradicts-check change), the exact missing product decision recorded in the security doc.
- **tests:** unit 558/558 (550 + 8 — 6 new concepts `*ActionSchema` shape-check cases + 2
  explicit spoofed-payload tests). Focused integration (4 files, real TEST DB): 45/45 PASS,
  including a new authz-integration test (H) mirroring test (G)'s Blocks proof for concepts.
  Full suite: integration 50 files/357 tests (356→357, +1), 0 skip, 0 fail, two consecutive
  runs. tsc/eslint/build all PASS.
- **migration:** NONE.
- **TEST cleanup:** verified — `concept`/`concept_alias`/`concept_redirect`/
  `concept_lifecycle_event`/`edge`/`block`/`auth.users`/`profiles` = 0, canonical
  `validation_rule` = 91.
- **production:** writes = ZERO this task (TEST project only touched).
- **commits:** `ca8defb` (fix), `30b5f0a` (test), `368e38d` (docs).

### V1 — KE merge re-audit (doc-only)

Re-verified (from actual code/spec, not from the prior report) `ConceptLifecycleService.merge` and
confirmed the block is correct on **two independent grounds**:

- **files:** `src/services/knowledge-engine/drizzle/concept.service.ts` (doc/message only, no
  behavior change)
- **behavior:** Re-read `block.repository.ts`/`glossary.repository.ts` fresh — neither has a
  `concept_id` repoint method (not just `learning_objective`, which has no repository at all).
  Re-read Content Specification §7.5's Merge row from source and found a second clause never
  fully weighted before: *"`contradicts` çakışması varsa önce Governance çözer"* — undefined
  operationally anywhere. Independent Category D reason on top of the Category B one.
- **commit:** `cfae557`

### V2 — repo-wide flaky test fix (real bug found and closed)

- **capability:** Root-caused and fixed a real flake in the P1-G refresh-scheduler soft-deadline
  test (Category C — test infrastructure reliability, not a product bug).
- **files:** `src/actions/__tests__/refresh-scheduler.integration.test.ts`
- **behavior:** `stepMastery()` skips its `afterReads` hook (early return) for any user with no
  dirty topics. The test's "R" case made only ONE of its 3 fixtures mastery-dirty and silently
  assumed `getRefreshCandidates()` — a global, unscoped, cross-test-file query that tie-breaks
  equal-priority users by raw UUID — would always place that one first. It doesn't reliably;
  confirmed as the exact root cause of the previously-observed `attempted=2` flake. Fixed by making
  all 3 fixtures mastery-dirty, so whichever is processed first is guaranteed to hit the 3s
  artificial delay regardless of order. Product code (`stepMastery`, `processRefreshUserIds`)
  unchanged.
- **tests:** fixed test run 6x isolated (all green) + full file 15/15 (green) + full suite
  regression below.
- **commit:** `8b2713e`

### V2 — two "known candidate" performance debts checked and found ALREADY RESOLVED

Both turned out to be stale information — re-verified from current code, not assumed:

1. **"stepMastery writes all catalog topics per user"** — checked `src/application/cron.ts`'s
   `stepMastery`/`getDirtyTopicIds`. This was already fixed by prior P1-G work ("dirty-first"
   filtering): only topics with a genuinely stale `user_topic_progress` row, or with new
   study_sessions/sr_items activity, are ever touched. No catalog-wide iteration exists. No code
   change made — nothing to fix.
2. **"AppLayout provisioning recovery path adds ~400ms per render"** (this was in my own prior
   memory) — checked `src/app/(app)/layout.tsx` and `src/application/program-provisioning.ts`.
   P1-Eb already added `isProvisioningComplete()`, a lock-free read-only fast-path that
   `ensureProgramProvisionedIfNeeded()` calls first; the expensive lock+check path
   (`ensureProgramProvisioned`, ~310ms) only runs on the rare not-yet-provisioned path. Already
   measured and documented in-code ("final rapor 'Recovery Performance Result'"). My own stale
   memory file (`project_p1f-recovery-latency-debt.md`) has been corrected to reflect this closure.

### V2 — repo-wide backend sweep (no further concrete issues found)

Manually read in full (myself): `daily-metrics.ts` (`resnapshotDay`, including its bounded
recursive streak-propagation — max ~82 iterations, naturally bounded by program length, no
runaway risk), `settings.ts`, `tasks.ts`, `topics.ts` — all clean, correctly user-scoped,
already-idempotent where needed.

Delegated a research-only fork to read the rest: `account.ts`, `data-export.ts`, `sr.ts`,
`wrong-answer-photo.ts` (+ action adapter), `program-provisioning.ts`'s `generateProgramSlice`,
`study-sessions.ts`'s delete/reconcile path, `insights.ts`, `exams.ts`, `workbook.ts` exports.
**Result: no concrete issues.** Two bounded per-user loops in `cron.ts`'s `stepCarryOver`
(lines ~154, ~667) were manually inspected by me and are NOT real N+1 (bounded to one user's
small pending-task set, not a global/cross-user set) — deliberately not "fixed" since there is
nothing to fix. One non-finding worth recording: `wrong-answer-photo.ts`'s
`deleteWrongAnswerPhoto` removes Storage before the DB ownership check, unlike upload's
check-then-act order — not exploitable (path is namespaced by the authenticated caller's own ID
either way), no data-loss consequence, not touched.

Not read line-by-line (would need a fresh session's time budget if ever revisited, but nothing
found so far suggests they're worth prioritizing): deeper `cron.ts` beyond what's covered above,
deeper `data-import.ts` beyond the sequential-resnapshot loop (already justified — see file
comment on why it must be sequential/ascending for streak-chain correctness).

## Current In-Progress Work

NONE. Fully committed, fully validated as of `368e38d`. Migration 0035 fully applied
(TEST + production). Concept Merge fully implemented; concepts.* authority fully closed.

## Validation Baseline (re-run after P2-E.1, as a checkpoint — supersedes the rows below)

- unit = 558/558
- integration files = 50
- integration tests = 357 (was 356 after P2-E, 351 after P2-D.1, 349 after P2-D, 345 before
  that; +1 net from P2-E.1's new authz-integration test (H))
- skip = 0, fail = 0
- two consecutive full integration runs: PASS, PASS
- tsc = PASS
- eslint = PASS
- build = PASS

Prior checkpoints (for history, now superseded): P2-E — unit 550/550, integration 50
files/356 tests. P2-D.1 — unit 538/538, integration 50 files/351 tests. P2-D — unit 533/533,
integration 50 files/349 tests. Overnight session — unit 533/533, integration 50 files/345
tests. All 0 skip/0 fail.

## TEST Project State

- cleanup = PASS — re-verified after P2-E.1: `concept`/`concept_alias`/`concept_redirect`/
  `concept_lifecycle_event`/`fact_node`/`block`/`block_concept`/`glossary_entry`/
  `learning_objective`/`edge`/`block_version`/`review_record` disposable rows = 0, canonical
  `validation_rule` = 91 (unchanged), `auth.users`/`profiles` disposable rows = 0
- leftovers = 0
- migrations applied to TEST = through **0035** (`block_version_author`) — matches production;
  P2-E.1 required NO new migration.

## Production State

**Migration 0035 is now APPLIED to production** (P2-D.2, explicit user go-ahead). Production
project: `kqovzwfxnwrjhzqddpoc` ("kpss-os"), confirmed via `list_projects` (not env-alias
trust), distinct from TEST (`phdjqdsylbouexulzbjj`, "kpss-os-test").

- writes this task (P2-D.2) = exactly one authorized schema mutation (migration 0035), zero
  other writes — no test users, no bootstrap, no role/owner change, no data mutation.
- pre-flight: migration history through 0034 only; `block_version` 4 columns (no `created_by`),
  0 rows; fingerprint `profiles`=1, `auth.users`=1, `block`=0, `rfc`=0, `validation_rule`=91,
  owner=`postgres`.
- post-apply: migration history 0034+0035; `block_version.created_by` = `uuid`, nullable=YES,
  default=NONE, FK=NONE; column count 4→5; fingerprint re-measured **identical** to pre-flight;
  `block_version` row count 0→0 (table was empty in production both before and after).
- migrations applied to production = through **0035**, matching TEST exactly.
- **0035 is now globally applied + immutable on both TEST and production.** Never edit it.
  Any future schema change starts at `0036_*`.
- prior pending-migration state (P2-D/P2-D.1, now historical): 0035 was TEST-only,
  code-complete, awaiting go-ahead — that gap is now closed.

## Deferred — Future Subsystem

- `NoopDuplicateChecker`, `ai/grounding.ts`, `ai/derivation.ts` — AI/similarity-algorithm
  dependent. Unchanged.
- `ValidationService.runForPhase("learning_objective:...")` — no `LearningObjectiveRepository` in
  the frozen Sprint-0 set, AND no canonical VAL code exists for the §5.5 orphan/unverifiable LO
  checks either (checked `Validation_Rules.md` directly) — two independent reasons.
- `LifecycleService.transition("fact_node:...")` / `("learning_objective:...")` — neither entity
  is specified (Content Spec §4.5/§5) to carry a lifecycle status at all; not a schema oversight.

## Deferred — Design Decision (full decision packets below)

1. ~~`ConceptLifecycleService.merge`~~ — **RESOLVED by P2-E**, see "Completed Tonight" above
   and Decision Packet 1's resolution note below. No longer an open decision.
2. ~~`review.ts` / `DrizzleReviewService`'s `reviewer_is_author` four-eyes check~~ — **RESOLVED
   by P2-D**, see "Completed Tonight" above and Decision Packet 2's resolution note below. No
   longer an open decision.
3. `GovernanceService.transferOwnership` — NOT a live decision packet, just a durable
   out-of-scope item repeated across P2-A through P2-E.1 by explicit user instruction every
   time. Not re-audited during P2-E.1; no new information would change it.
4. **`GraphService`/`edge` repointing under Concept Merge** — NEW, opened by P2-E.1's audit
   (Classification D, spec ambiguous). See Decision Packet 3 below. The only currently-open
   live decision packet.

---

### Decision Packet 1 — Concept Merge (reference migration + governance precondition) — RESOLVED (P2-E)

**Resolution:** User chose a variant of **Option B** (build the repoint methods, including a
new minimal `LearningObjectiveRepository`) combined with a fail-closed answer to Option C's
`contradicts` question (rather than deferring it separately): merge fails closed
(`contradicts_conflict`) on a direct contradicts edge between loser and winner, without
defining what "Governance resolves it" means — that stays open, deliberately, as a future
subsystem. See "Completed Tonight" (P2-E) above for the full implementation. The rest of this
packet is kept verbatim below for historical record only.

**Why blocked (historical):** Two independent, either-sufficient reasons.

**Exact spec ambiguity:**
- Content Spec §7.5's Merge row requires "kaybedene bağlı tüm referanslar kazanan ID'ye taşınır"
  (all references bound to the loser move to the winner). The four tables with a `concept_id` FK
  (`fact_node`, `block_concept`, `glossary_entry`, `learning_objective`) have **no** repository
  method to repoint that column. `learning_objective` additionally has no repository at all (not
  one of Sprint 0's frozen 10).
- The same spec row also says: *"`contradicts` çakışması varsa önce Governance çözer"* — no
  document or code defines which entities are compared for a `contradicts` conflict, what
  "Governance resolves it" means as an operation, or how that resolution would be recorded so
  `merge()` could check "already resolved."

**Option A — Defer indefinitely, keep the interim workaround.** Callers needing partial merge
behavior use `deprecate(loser)` + `redirect(loser, winner)` separately (both already atomic,
tested, working). Cost: zero. Benefit: zero risk, no new code. Downside: references never move —
callers must know to check `resolveRedirect` themselves.

**Option B — Build the four repoint methods now, without wiring them into `merge()`.** Gets the
Category B half done as its own tested capability (e.g.
`FactNodeRepository.repointConcept(oldId, newId, tx)`, similar small methods on
`BlockRepository`/`GlossaryRepository`, and — this is the real decision point — either build a
minimal new `LearningObjectiveRepository` or explicitly leave that one out and document merge as
"3-of-4 repointable, 4th still blocked." Building a repository outside Sprint 0's frozen 10 is a
real precedent question, not mechanical — needs sign-off.

**Option C — Get the `contradicts` semantics defined as a separate, smaller decision first**
(what counts as a conflict, what "Governance resolves it" means as a stored fact), then revisit
whether the reference-migration work in Option B is worth doing at all.

**Tradeoff:** B produces real, testable progress but risks getting "close but not done" — merge
itself still can't ship until Option C is also resolved, so B's value is speculative unless the
user actually wants a partial capability sitting unused. C is a pure product-thinking question,
no code risk, but doesn't unblock anything by itself either.

**Recommended if technically obvious:** Not obvious — this is a genuine product call. Weak
recommendation: Option C first (cheap, clarifies whether B is even worth building), then
B only if the answer to C doesn't eliminate the need for merge soon anyway.

**Files affected (if B is chosen):** `src/repositories/knowledge-engine/fact-node.repository.ts`
(+drizzle impl), `src/repositories/knowledge-engine/block.repository.ts` (+drizzle impl),
`src/repositories/knowledge-engine/glossary.repository.ts` (+drizzle impl), and — only with
explicit sign-off — a new `src/repositories/knowledge-engine/learning-objective.repository.ts`.

---

### Decision Packet 2 — Review "reviewer_is_author" (four-eyes) data model — RESOLVED (P2-D)

**Resolution:** User chose **Option A** (per-version `created_by` on `block_version`) exactly
as weakly recommended below. Migration 0035, implemented and TEST-validated — see "Completed
Tonight" above. Backfill question answered: `NULL` for legacy rows, permanently, never guessed.
AI-authorship question answered: explicitly out of scope for P2-D, no sentinel user invented.
The rest of this packet is kept verbatim for historical record only.

**Why blocked (historical):** `DrizzleReviewService` cannot check "is the reviewer the same person as the
author" because no table stores "author" as a concept distinct from `unitOwnerId`/`domainOwnerId`
(which are ownership roles, not authorship of a specific version/edit).

**Exact spec ambiguity:** Review_Workflow.md §6.1/§19.1.1 and Content Spec §17.3 all assert the
four-eyes rule ("Author kendi içeriğini onaylayamaz") repeatedly and treat "Author" as an obvious
given, but none of them specify the data model: which table/column records it, whether it's
per-Block (one author, ever) or per-version (each `block_version` edit potentially by a different
person), or whether an AI-authored Block's "author" is the invoking human or a system sentinel.

**Option A — Add `created_by` to `block_version`.** Matches "every edit has an author" naturally
(a version is the unit of change). Requires migration 0035. Would need a decision on backfill for
existing rows (NULL vs a system default) and on whether renames/other lifecycle ops without a new
version should also record an actor for this purpose.

**Option B — Add `author_id` to `block` (one canonical author, set at creation, never changes).**
Simpler migration, matches "who originally wrote this" more than "who touched it last," but
doesn't capture the case where a different person's *edit* is being reviewed, only the original
author — arguably the wrong granularity for a four-eyes check on a specific version.

**Option C — Derive "author" from an existing signal instead of a new column** (e.g., the actor
on the earliest `concept_lifecycle_event`-style row for that Block, if such an audit trail existed
for Blocks the way it does for Concepts). No such per-Block audit table currently exists, so this
would require inventing one anyway — not actually cheaper than A/B.

**Tradeoff:** A is more correct (per-version) but touches a hotter table and needs a backfill
decision; B is cheaper but conflates "created it" with "authored the version under review."

**Recommended if technically obvious:** Leans toward A (per-version is what "which edit is being
reviewed" actually needs), but the backfill/AI-authorship questions are genuine product decisions,
not technical ones — do not implement without the user picking.

**Files affected:** new migration 0035+ (TEST-only until decided), schema in
`src/db/schema/knowledge-engine/block.ts`, `BlockRepository`/`DrizzleBlockRepository` (new column
+ read/write support), `DrizzleReviewService`'s `assertEntry`/`assertExit` (wire the real check).

---

### Decision Packet 3 — GraphService/edge repointing under Concept Merge — OPEN (raised by P2-E.1)

**Why open:** Content Spec §7.5's Merge row ("kaybedene bağlı tüm referanslar kazanan ID'ye
taşınır") doesn't explicitly say whether graph `edge` rows (`edge.from_id`/`to_id` = the losing
concept) count as "references" that must move to the winner. §6.1 confirms Concept genuinely
is one of the graph's three node types, so this isn't a hypothetical — an edge really can point
at a concept.

**What's been ruled out (code-verified, not guessed):** Classification C ("redirect resolution
makes graph repoint unnecessary") is **disproven** — `DrizzleGraphService.learningPath`/
`prerequisitesOf` call `edgeRepo.outgoing`/`incoming` directly; `ConceptRepository.
resolveRedirect` is never called anywhere in `GraphService`. If a merge leaves an edge pointing
at the now-deprecated loser, learning-path generation anchored at the winner will NOT discover
that edge — the relationship is effectively lost from the winner's perspective, not silently
resolved through the redirect.

**Option A — Repoint graph edges too, inside the same merge transaction.** Add an
`EdgeRepository.repointConcept`-style method (or two, for from/to) that rewrites `edge.from_id`/
`to_id` from loser to winner. Must handle: self-edges created by repoint (an edge that already
went loser→winner would become winner→winner), duplicate logical edges (the unique constraint
is `(from_id, to_id, edge_type)`), and must not silently create a new invalid `contradicts`
relationship. Real completeness gain, but touches a table the current merge implementation
deliberately doesn't (edges are polymorphic, shared with Fact Node and Block as endpoints too —
repointing them for concepts only needs care not to accidentally imply the same is safe/implied
for other node types).

**Option B — Make `GraphService` redirect-aware instead of repointing rows.**
`learningPath`/`prerequisitesOf` (and any future traversal) resolve `concept_redirect` when
they encounter a node ID, so edges can stay physically on the loser and traversal still finds
them via the winner. Preserves the historical edge-authorship pattern (matches how
`concept_alias`/`concept_lifecycle_event` are treated — left on the loser). Avoids the
dedup/self-edge complexity of Option A, but adds a redirect-resolution cost to every graph
query, forever, not just at merge time.

**Option C — Leave it as documented spec ambiguity, do nothing.** Accept that a merged
concept's pre-merge graph relationships are not automatically inherited by the winner; anyone
doing a Concept Merge must manually re-propose the relevant `requires`/`contradicts`/etc. edges
against the winner if they still apply. Zero code risk, but silently loses information unless
this is communicated to whoever performs merges.

**Tradeoff:** A is the most "complete" but is real new transactional complexity on top of
already-working merge code (task explicitly warned against rewriting/simplifying working merge
code without proof it's needed). B is architecturally cleaner long-term (redirect-aware
traversal probably should exist regardless of merge) but is a bigger, more foundational change
than "just merge." C is honest but a real content-authoring gap if concept merges are common.

**Recommended if technically obvious:** Not obvious — this is a genuine product call, same
category as Decision Packets 1 and 2 before their resolution. Weak recommendation: B, since
redirect-unaware graph traversal is arguably already a latent gap independent of merge (any
`redirect`-only operation, not just `merge`, has this same blind spot today) — but this is a
judgment call, not a technical inevitability.

**Files affected (if A or B is chosen):** `src/repositories/knowledge-engine/edge.repository.ts`
(+ drizzle impl) for A; `src/services/knowledge-engine/drizzle/graph.service.ts` (+ the frozen
`GraphService` port if a new dependency is needed) for B; either way,
`src/services/knowledge-engine/drizzle/concept.service.ts`'s `merge()` only if A is chosen.

---

## Known Flakes / Non-blockers

- `refresh-scheduler.integration.test.ts`'s "R" test — **FIXED tonight**, see above. No longer a
  known flake; reproduced the root cause with certainty (not "observed but not reproduced") and
  closed it narrowly (test-only change).

## Overnight Backend Backlog

| Area | Status |
|---|---|
| KE governance/authz/atomicity (P2-A/B/B.1/B.2) | [COMPLETE] — prior sessions |
| KE concept lifecycle: rename/deprecate/redirect/split/fan-out/transition (P2-C) | [COMPLETE] — prior session |
| KE concept merge (atomic, four reference types repointed, contradicts fail-closed) | [COMPLETE] — P2-E (`7cb7aeb`+`17fe61f`+`78a9886`); no migration needed |
| KE learning_objective validation/repository | [DEFERRED-FUTURE] |
| KE fact_node/learning_objective lifecycle status | [NOT-A-GAP] — spec doesn't model it |
| KE review reviewer_is_author (per-version authorship + four-eyes) | [COMPLETE] — P2-D (`47e1558`+`85dff93`+`0c7b591`) + P2-D.1 (`4a5a23c`+`14b3501`+`6947912`) + P2-D.2 (`c6752ce`); migration 0035 APPLIED to both TEST and production |
| KE concepts.* authority (all 7 mutations requireKeRole) | [COMPLETE] — P2-E.1 (`ca8defb`+`30b5f0a`+`368e38d`) |
| KE graph edge / concept merge semantics | [DEFERRED-DESIGN] — P2-E.1 audit, Classification D (spec ambiguous), see Decision Packet 3 below |
| KE transferOwnership | [DEFERRED-DESIGN] — durable out-of-scope, not a live decision |
| KE AI grounding/derivation/duplicate-checker | [DEFERRED-FUTURE] |
| cron.ts stepMastery dirty-topic filtering | [NOT-A-GAP] — already optimized (P1-G), confirmed tonight |
| cron.ts stepCarryOver per-task SUM query loops | [NOT-A-GAP] — bounded per-user, negligible, not worth refactoring |
| AppLayout provisioning recovery latency | [NOT-A-GAP] — already optimized (P1-Eb), confirmed tonight, stale memory corrected |
| refresh-scheduler soft-deadline test flake | [COMPLETE] — fixed tonight, commit `8b2713e` |
| account/data-export/sr/wrong-answer-photo/study-sessions/insights/exams/workbook | [NOT-A-GAP] — read in full (fork), nothing concrete |
| daily-metrics.ts / settings.ts / tasks.ts / topics.ts | [NOT-A-GAP] — read in full (me), nothing concrete |
| data-import.ts sequential resnapshot loop | [NOT-A-GAP] — must be sequential/ascending for streak-chain correctness, already documented |
| Entire backend TODO/FIXME/stub/placeholder sweep | [NOT-A-GAP] — zero matches outside KE |
| `.skip`/`xit`/`xdescribe` sweep | [NOT-A-GAP] — zero matches repo-wide |

## Next Highest-Priority Backend Gap

**None ready-to-go without a decision.** Concepts.* authority is now fully closed (P2-E.1) —
every KE Server Action mutation surface (governance/review/blocks/concepts) uses
`requireKeRole()`. Migration 0035 is fully applied (TEST and production, P2-D.2). No Category A
(safe, spec-defined, no-decision-needed) backend work remains. One NEW open item was raised by
P2-E.1's own audit: **Decision Packet 3 (GraphService/edge repointing under Concept Merge)** —
genuinely spec-ambiguous, not a technical gap, do not resolve without an explicit product
decision.

This satisfies stop condition B: "repo genelinde güvenli teknik backend işi gerçekten kalmadı."
The genuinely open items are all explicitly out-of-scope/decision-gated, documented below:
`GovernanceService.transferOwnership`, the `contradicts`-conflict Governance-resolution
primitive (still a future subsystem, unrelated to Packet 3), and **Decision Packet 3**
(graph edge repointing). None of these are actionable without a new explicit product decision
— do not start any of them without one.

## Exact Next Action

1. Read this file in full, including Decision Packet 3 (the only currently-open packet;
   Packets 1 and 2 are resolved, kept for historical record).
2. Run `git log --oneline -16` and confirm HEAD is `368e38d` (or later, if the user or another
   session did something since).
3. If the user gives new direction: implement exactly that.
4. If this is another autonomous continuation with no new direction: re-run the repo-wide
   TODO/FIXME/stub/placeholder grep first (in case new code landed) before trusting "no Category A
   work remains" — this file is a point-in-time snapshot, not a live guarantee. If the grep is
   still empty, do not re-scan the same files again; present Decision Packet 3, or the other
   out-of-scope items (transferOwnership, contradicts-governance-resolution) if directly asked
   about them — none are actionable without an explicit product decision each. Do not
   manufacture busywork (renames, formatting, comment cleanup, speculative abstractions) to
   keep appearing productive.

## Do Not Touch

- production writes without explicit instruction (writes forbidden by default; the one
  authorized write this session — migration 0035 — is complete, not a standing permission for
  any future write)
- Git remote/push (no remote exists — do not `git remote add`)
- frontend (`src/app/**` page/UI work, `src/components/**` styling/nav, CSS)
- applied migrations 0000–0035 (byte-immutable on BOTH TEST and production now — corrections
  only via a new forward migration starting at `0036_*`, never an edit)
- unrelated WIP listed under Git Status above
- secrets (never print/cat/dump `.env*` contents)
- the `contradicts`-conflict Governance-resolution primitive — deliberately left undefined
  (merge fails closed instead); do not invent one without an explicit product decision
- graph `edge` repointing under merge (`ConceptLifecycleService.merge`, `GraphService`,
  `EdgeRepository`) — Decision Packet 3, genuinely spec-ambiguous (Classification D, code-
  verified that redirect resolution does NOT currently make this unnecessary); do not repoint
  edges, do not add redirect-awareness to `GraphService`, without the user picking an option
- the two bounded per-user loops in `cron.ts`'s `stepCarryOver` (~line 154, ~line 667) — inspected
  twice now (V1 general KE sweep context, V2 explicit perf check) and confirmed not worth touching

## Resume Prompt

```
Continue KPSS-OS backend work from docs/handoff/CLAUDE_OVERNIGHT_HANDOFF.md.
Read that file in full first, including Decision Packet 3 (GraphService/edge
repointing under Concept Merge — the only currently-open packet; Packets 1 and 2
are resolved, kept for historical record). HEAD should be 368e38d (verify with
git log). P2-D, P2-D.1, P2-D.2, P2-E, and P2-E.1 are all COMPLETE: per-version
block authorship + real four-eyes review check, migration 0035 applied to both
TEST and production (immutable — any future schema change starts at 0036_*),
Concept Merge as one atomic operation, and concepts.*'s entire mutation surface
(all 7 operations) now uses requireKeRole() — no client-supplied actor/actingAs
remains anywhere in the KE action layer. A full repo-wide sweep found zero
remaining Category-A backend gaps as of this handoff. The only live open items:
Decision Packet 3 (graph edge semantics under merge — genuinely spec-ambiguous,
code-verified), plus the durable out-of-scope items (GovernanceService.
transferOwnership, the contradicts-conflict Governance-resolution primitive).
Do not re-implement anything already committed. Do not touch production without
explicit instruction. Do not add a git remote. If the user hasn't given new
direction, present Decision Packet 3 and ask which option to pursue, rather than
guessing or re-scanning files that were already read previously.
```
