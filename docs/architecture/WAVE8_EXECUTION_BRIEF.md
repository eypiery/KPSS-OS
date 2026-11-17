# Wave 8 — execution brief (Planner; tech-lead synthesis, 2026-11-18)

> Companion to roadmap §M21 (Wave 8 — Planner), the Planner rows of §M6 / §M31 / §M33, and §M8.1. It comes from a read-only review (three scout reports plus the lead's own checks) of `main` at **970f06c**, with Wave 6 R1 uncommitted; Wave 6 R1 touches no Planner file.
>
> - §1 corrects the roadmap; where they differ, this brief wins.
> - Owner decisions are closed with the recommended defaults (§2, delegated authority).
> - **Binding mode:** Claude-only agents; one shared checkout, no worktrees; agents run no git write commands (the lead commits per slice after a green window gate); strict per-slice file ownership; shared registry files edited by one slice at a time; everything new is off by default; external/paid gates deferred, never faked; unknowns recorded as TBD.
> - **Speed (Owner): ≥ 3× Wave 5** (8 windows). Plan: 3 pre-work slices in spare Wave 6/7 capacity, then **2 Wave 8 windows**, ≤ 8 agents each.
>
> **Revision 2 (2026-11-18, critic pass of 18 findings, all verified against the repo; 0 rejected, 5 corrected in detail, §7 "critic notes"):** rest-day carry links redefined (C19, T11, D/N/K2); exact test-isolation edits with named owners (§3.5 B/P); W8-C holds the closed-object allow-list `it` (§3.5); K check 1 compares the applied cursor; N fences only the two business tables; the legacy-values test split into reachable/unreachable values; L golden normalization (`LEGACY_PLANNER_NORMALIZATION`); in-transaction fact order (T4/T7); **W8-H and W8-T move to R2** (R1 = 6, R2 = 8); W7-O's gates in W8 R1; contract-regeneration slot for W8-C; host-window agent counts; L-missing fallback is a serial step.
>
> Roadmap anchors are committed heading lines at 970f06c: §M2.4 (147), §M6 (322), §M8.1 (482), §M21 (1474), §M31 (1849), §M33 (1901). The working tree is about 4 lines later, so the lead re-anchors at Gate 0. Code anchors are at 970f06c.

---

## 0. Summary and what is real today

**Wave 8 delivers DEV_READY(8), not a cutover.** It builds a Spring `platform-planner` module, off by default:
- schema `planner` (Flyway **V020**);
- a lossless mirror of `program_days` and `tasks`, attributed in-process to the migrated baseline `preparation_id`;
- append-only sealed-day records;
- a backfill from a new combined baseline query;
- a shadow consumer of two new full-row-state Planner facts, relayed into `platform_event_backbone` by a second planner-api relay (off by default);
- bit-exact Java ports of the legacy decisions;
- the §M33 Planner reconciliation, run as a parity CLI;
- a local writer fence drill;
- one evidence run and a readiness gate.

Authority, the cron move, the production fence and retirement stay EXTERNAL (§6).

**Verified today:**
- **planner-api** (`services/planner-api/src`, `PLANNER_DATABASE_URL`). `db/migrate.ts` is inline DDL:
  - `program_days` L38–58: `day_number CHECK 1..82`, `note`, `edited_at`, `edit_note`, `closed_at`, `UNIQUE(user_id,date)`.
  - `tasks` L71–100: TEXT `subject_key`/`topic_key`, `title`, `carried_from_task_id`, `carry_count ≤ 2`, `cancel_note`, composite FKs `ON DELETE NO ACTION`, carry/initial unique indexes L119–128.
  - `domain_outbox` with an envelope CHECK of **262 144 B** (L161).
  - `planner_stream` L185–189.
  - No `preparation_id`, no `auth.users` FK.
- **Writers** in `adapters/postgres-planner-repository.ts`: `setTaskStatus` L311, `declareRestDay` L352, `ensureProvisioned` L449, `carryOverPendingTasks` L548, `sealDay` L667, `reconcileTasks` L704, `appendTask` L961, `importProgram` L1045. The in-memory twin has no outbox.
- **Pure domain code:** `domain/carryover.ts`, `day-task-capacity.ts` (100 tasks per day, D6 partial carry), `task-input-bounds.ts` (title 1–200 and keys ≤ 128, checked at HTTP entry only), `clock.ts` (Europe/Istanbul).
- **Events (W4-L):** `planner.day.changed` v1, relayed only to the Node backbone. `emitPlannerDayChanges` takes the `planner_stream` lock **after** all row writes (`events/planner-day-change-emitter.ts` L47–48). `SOURCE_CONTRACTS = [PLANNER_DAY_CHANGED_V1]` (`events/planner-source-contract.ts` L58).
- **`@kpss/planner-program`:** a fixed 82-day / 399-task dataset, 2026-07-15 → `EXAM_DATE` 2026-10-04. `getProgramSlice` returns `[]` after that date.
- **Core:**
  - cron `stepCarryOver` L93, `stepSrDebtBuffer` L156–175 (`systemAppendTask`), `stepSealDay` L324, pending closures L452–456 (`src/application/cron.ts`);
  - a synchronous reconcile seam: `src/actions/study-sessions.ts:43` → `src/lib/temporary-progress-planner-reconcile.ts`;
  - AI uses `systemGetToday`.
- **Spring:** 8 modules (`pom.xml` L35–44); Wave 7 adds `platform-learning` / V019. A foundation durable work queue exists (V001 L52–81, `foundation/worker/*`) but has no business user.
- **Governance:**
  - `migrationGovernance.planner` = `LEGACY_AUTHORITY` / `planner-api` / SEALED (`check-core-runtime-boundaries.ts` L117–125);
  - `domainDefinitions.planner` L282–294 (`serviceDbPrefix: "PLANNER"`);
  - `contexts.ts` L62–69 (`W8`, `targetProvisioned: false`);
  - the W3-F fence `it` "no learner service … accepts or stores a preparation key" (`selected-preparation-contract.test.ts`) forbids `/preparation[_-]?id/i` in planner-api `src`.

---

## 1. Corrections to the roadmap

| # | Roadmap | Reality |
|---|---|---|
| C1 | §M21/§M7 "cron reconciles Planner from Learning events" | False. Planner consumes no events. Reconcile is the synchronous BFF seam. The cron does carryover, seal, SR-debt append and insight reads over HTTP. |
| C2 | §M21: the shadow consumes `planner.*`/`learning.*` | No `learning.*` type exists, and Spring Learning has no own stream (WAVE7 C36). Wave 8 consumes only its own new Planner facts (T4). |
| C3 | `@kpss/planner-program` "generates" the program | It is a fixed dataset plus a date filter. The deterministic logic is in planner-api (carry, rest day, capacity, reconcile, seal). |
| C4 | (implied) a program exists now | The calendar has expired. `ensureProvisioned` returns `outside_exam_window` (L470–475). The 1..82 bound is hard-coded in the DDL, `planner-day-changed.v1.json` L112, read-api `migrate.ts` and `architecture-boundaries.test.ts` ≈L1027 → `W8-HUM-PROGRAM-CYCLE`. |
| C5 | §M2.4/§M6: `subject_id`/`topic_id`, "FK → auth.users cascade" | TEXT keys; own DB; no auth FK; internal FKs `NO ACTION`. No writer ever sets `edited_at`, `edit_note` or `updated_at`. The readers list is missing read-api, AI, export/import and the dashboard. |
| C6 | §M2.2: 2 tables | 4 tables (plus `domain_outbox`, `planner_stream`), plus the snapshot and evidence routes. |
| C7 | §M21: sealed days immutable | **Not enforced by legacy.** Only `sealDay` checks `closed_at`. Status, reconcile, rest-day and append writes still change a sealed day's tasks. `importProgram` can insert an already-sealed day (client `closedAt`) and never rewrites an existing one (`ON CONFLICT (id) DO NOTHING`, L1064/L1091). |
| C8 | §M21: "M14 / M18" vs "M13.4 / M18" | Neither defines Planner historical records; the target is defined in T2/T7. |
| C9 | §M31: "Planner reconciliation" cron slice | No such slice. The cross-context paths (reconcile seam, cron SR-debt append) are calls through planner-api, so planner-api is the single writer. |
| C10 | §M21 key `(preparation_id, date, task)` | No Node `preparation_id`, and the W3-F fence forbids one. Spring attributes in-process (T8). |
| C11 | §G14 `getPlannerAiContext` | Does not exist; AI calls `systemGetToday`. |
| C12 | (implied) `planner.day.changed` v1 suffices | It carries only `carried`/`closed` booleans, with no carry links, counts, timestamps or notes. |
| C13 | Planner outbox "same as Progress" | 262 144 B, not 8 192 B. `platform_event_backbone` has no bound (WAVE7 C35). |
| C14 | §M21 has no §M8.1 paragraph | DEV_READY(8) is derived here (T1, §5, §6). |
| C15 | §M2.1: 581 lines, 9 services | 1580 lines; read-api plus Spring are extra runtimes. |
| C16 | §M31: durable queue must exist | It exists (Wave 1) but is unused by Planner. |
| C17 | (missing) read-api projects planner days | A post-cutover producer must stay compatible (`W8-EXT-CUTOVER`). |
| C18 | (missing) | `carryOverPendingTasks` calls progress-api **inside** its write transaction (L597); `reconcileTasks` calls it outside (L730). Unchanged in Wave 8. |
| C19 | (implied) "carry_count counts moves; count 2 blocks" | Only carryover increments it (`carry_count + 1`, L639). `declareRestDay` moves **every** `bekliyor` task of the day (no `decideTaskCarry`, no progress read), copies `target_questions` unchanged and inserts the child with a literal `carry_count = 0` (INSERT L411–427, literal at L423). A rest day therefore resets the count, and a task at count 2 can move again, which bypasses `carry_blocked`. Wave 8 mirrors this exactly and never reports it as drift (T11); a policy change is `W8-EXT-CUTOVER`. |

---

## 2. Tech-lead decisions

- **T1 Scope = DEV_READY(8).**
  - Real and built locally: module, V020, mirrors, sealed records, baseline query, facts, platform relay, backfill, shadow, Java ports, reconciliation, fence drill, local rollback.
  - Not built: Spring authority, Spring provisioning (C4), a Spring day-close worker, AI changes, any W3-F fence edit, any planner-api schema change beyond two additive tables (T4/T5).
  - Planner is topic-keyed, so W7-OWN-1 / W3-OWN-2 do not block it.
- **T2 One Flyway file, `V020__provision_planner.sql` (W8-A).**
  - Schema `planner`; roles `kpss_planner_app` and `kpss_planner_backfill` (V016 pattern); no FK leaves the schema; enums are `text + CHECK`.
  - Legacy values are stored losslessly (WAVE7 T22): open strings, raw smallint, T22 date tokens plus a nullable typed column. There is **no** 1..82 CHECK.
  - Tables (exact list):
    1. `planner_program_day`: PK `legacy_day_id`; `user_id`, `preparation_id NULL`, `day_date_token`, `day_date NULL`, `day_number`, `phase`, 3 flags, `note`/`edit_note` (raw nullable + `_sha256`/`_length`, WAVE7 T19 form), `edited_at`/`closed_at`/`created_at`/`updated_at` tokens, `row_sha256`, `source_position`; `UNIQUE (preparation_id, day_date)` where both are non-null.
    2. `planner_task` (no FK to `planner_program_day`, because a transaction's task facts precede its day facts, T4): PK `legacy_task_id`; `user_id`, `preparation_id NULL`, `legacy_day_id`, `subject_key`, `topic_key` (raw ≤ 128 code points, else NULL + `topic_key_oversize_sha256`/`_length`), `curriculum_topic_id NULL`, `type`, `title` (T19 form), `target_questions`, `status`, `carried_from_task_id`, `carry_count`, `sort_order`, `completed_at`/`created_at`/`updated_at` tokens, `cancel_note` (T19 form), `row_sha256`, `source_position`.
    3. `planner_sealed_day`: append-only (trigger raises on UPDATE/DELETE; no such grants); `sealed_record_id` PK, `legacy_day_id UNIQUE`, `user_id`, `preparation_id`, `day_date_token`, `closed_at_token`, `seal_origin ∈ {MIGRATION_BASELINE, LIVE_TAIL, IMPORTED_SEALED}`, `day_row_sha256`, `task_set_sha256` (over the sorted task `row_sha256`s at the seal point), `task_count`, `source_position`, `recorded_at`.
    4. `planner_post_seal_change`: append-only; `legacy_day_id`, `legacy_task_id NULL`, `source_position`, `cause`, `row_sha256_before NULL`, `row_sha256_after`.
    5. `planner_unmapped`: `run_key`, `user_id`, `legacy_task_id`, `topic_key_sha256`, `outcome`.
    6. `planner_backfill_run`, `planner_backfill_checkpoint`: `watermark = {plannerStream, plannerFactStream}`; rejection reason CHECK `∈ {NO_BASELINE, ELIGIBILITY_NOT_ESTABLISHED, INELIGIBLE, INTEGRITY_VIOLATION}`.
    7. `planner_apply_cursor`, `planner_shadow_receipt`, `planner_parity_incident`, `planner_parity_report`: written only via SECURITY DEFINER functions (`planner_shadow_{open,claim}_cursor`, `_record_applied`, `_record_hold`, `_record_incident`, `planner_record_parity_report`; V018 pattern).
  - §M32: tables 1–4 carry `origin ∈ {MIGRATION_BASELINE, LIVE_TAIL}` and `migrated_at` with `CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)`.
  - No `planner.platform_outbox`.
  - V020 stays editable until W8-G pins it.
- **T3 Ports and stores are fixed by W8-A in R1** (package `dev.kpssos.platform.planner`).
  - `port/`:
    - `PlannerBaselinePort` (`PlannerBaselinePage(afterUserId, learners, nextAfterUserId)`; `LearnerPlannerBaseline(userId, days, tasks, plannerStreamPosition, plannerFactStreamPosition)`);
    - `PlannerPreparationPort` (sealed `Attributed(preparationId, curriculumVersionId, examVersionId) | NoBaseline | IntegrityViolation(reasonClass)`, the WAVE7 T3 shape copied, because planner may not import `platform.learning`);
    - `PlannerTopicResolutionPort` (`RESOLVED | UNKNOWN_KEY | NOT_IN_VERSION | AMBIGUOUS` + id);
    - `PlannerEligibilityPort` (`ELIGIBLE | INELIGIBLE | NOT_ESTABLISHED`).
  - `store/`: `PlannerMirrorStore`, `SealedDayStore`, `PlannerBackfillStore`, `PlannerShadowCursorStore`, `PlannerParityStore`.
  - Records are immutable. Every time-dependent operation takes an explicit `LocalDate asOf` (no wall clock).
- **T4 Facts ride one new per-learner stream.**
  - `planner_fact_stream(user_id PK, last_sequence)` (DDL by W8-B), `aggregateType "learner_planner_facts"`, gapless `aggregateVersion`.
  - Types: `planner.program-day.state.changed` v1 and `planner.task.state.changed` v1, each with full row state, `cause ∈ {provisioned, task_status_set, rest_day, carryover, sealed, reconciled, appended, imported}`, free text as `TextDigest {sha256, length}` (title, cancel_note, note, edit_note), and `rowSha256` (T6).
  - **Recorded inputs:**
    - the source-task fact of a carry carries `carryInput {completedQuestions (the value legacy really used), carryCountBefore, targetQuestionsBefore}`;
    - a reconcile fact carries `reconcileInput {progressTotal}`;
    - every other fact has `carryInput = null` and `reconcileInput = null`, **including `rest_day` facts**: the rest-day path reads no progress total and decides nothing per task (C19), so its replay needs only the pre-state.

    With these, replay is exact inside the Planner stream alone.
  - Exactly **one fact per row a statement really wrote** (`RETURNING`); `ON CONFLICT DO NOTHING` emits nothing.
  - **Order inside one transaction (binding for P, F, K):** all task facts first, ascending by (the task's day `date` token, `sort_order`, `id`), then all day facts, ascending by (`date` token, `id`). A row written twice in one transaction (e.g. a carry source that is also re-marked) yields one fact with its final state, at its first position. Consequence for `importProgram` (days are inserted before tasks, L1058–1101): the day fact of an imported sealed day comes after its imported tasks, so its T7 record sees all of them.
  - `emitPlannerFacts(tx, …)` is called **after** `emitPlannerDayChanges` in every writer and takes the fact-stream lock by upsert-then-lock. The lock order is therefore always `planner_stream` → `planner_fact_stream`.
  - `planner.day.changed` output stays byte-unchanged (W8-L golden).
  - Each envelope is ≤ 8 192 B (max-size goldens).
- **T5 Transport = second planner-api relay target, off by default** (WAVE7 T5 analog).
  - `platform-relay-config.ts` is the only reader of `PLATFORM_EVENT_BACKBONE_DATABASE_URL` / `PLANNER_PLATFORM_RELAY_ENABLED`.
  - Anti-join over `domain_outbox` for the two T4 types only, with delivery table `domain_outbox_platform_delivery(event_id PK, delivered_at)` (DDL by W8-B).
  - `ON CONFLICT DO NOTHING` plus canonical-envelope read-back; a mismatch fails closed.
  - ≤ 500 envelopes per backbone transaction.
  - The narrow `pruneProcessedOutbox` anti-join keeps platform-undelivered rows.
  - The Node relay also carries the two types (allow-list, the W7-P precedent); read-api ignores them.
- **T6 Baseline = `planner.get-planner-baseline` v1.**
  - `GET /v1/internal/planner/planner-baseline?afterUserId=&limit=`, limit 1..10.
  - Ceiling `PLANNER_BASELINE_ONLY_CALLER_IDS = ["platform-planner"]`, authorized before parsing, the same 403 for every other caller.
  - One `REPEATABLE READ READ ONLY` transaction per page; ascending uuid keyset.
  - Per learner: all rows raw (free text raw plus digest) and both stream positions (0 when absent).
  - Served from a separate adapter; the repository is untouched.
  - One projection file, `PL/domain/planner-legacy-values.ts` (B), defines the T22 mapping and the row-state object; P imports it read-only.
  - Row digest = sha256 of the canonical JSON (`events/canonical-json.ts` rules), with a shared golden `planner.row-digest.v1` (C) for TS and Java.
- **T7 Sealed-day history.**
  - A record is written once, the first time a legacy day is seen with `closed_at` non-null: `MIGRATION_BASELINE` from the backfill, `LIVE_TAIL` from a `sealed` fact, `IMPORTED_SEALED` from an `imported` fact.
  - **Seal point** = the mirror state right after that day row is applied: the baseline page for the backfill, or the state after the day fact for the shadow. Because task facts precede day facts in a transaction (T4), an `IMPORTED_SEALED` record has the same `task_count` and `task_set_sha256` that a backfill of the same legacy state records.
  - Post-seal legacy changes (C7) are mirrored exactly and each appends a `planner_post_seal_change` row; the record is never updated.
  - Post-cutover enforcement → `W8-HUM-SEALED-DAY-POLICY`.
- **T8 Attribution in-process** (WAVE7 T8 copied). H binds `PlannerPreparationPort` to `MigratedBaselinePreparationQuery.execute(userId)` plus the `BaselineTarget` bean:
  - `NO_MIGRATED_BASELINE_PREPARATION` → `NoBaseline`;
  - `MIGRATION_BASELINE_INTEGRITY_VIOLATION` → `IntegrityViolation`;
  - any other exception propagates.

  `PreparationTransportFenceTest` and the W3-F fence stay unedited.
- **T9 Topic resolution:** the C12 chain at the attributed curriculum pin, via W7-H's committed `LearningMapAssembly.legacyTopicReferenceResolver` (read-only). An unresolved key → NULL `curriculum_topic_id` plus a `planner_unmapped` row; the mirror row is still written.
- **T10 Bit-exact legacy ports (W8-D).**
  - `LegacyCarryDecision` (`decideTaskCarry`), `LegacyDayCapacity` (100; the remainder stays `bekliyor`).
  - `LegacyRestDayMove` (`declareRestDay` L352–444): every `bekliyor` task of the day in (`sort_order`, `id`) order, capacity-limited (D6, already-carried tasks re-marked without a new child); child = same subject/topic/type/title, **unchanged** `target_questions`, `carried_from_task_id` = source, **`carry_count = 0`** (C19); the source becomes `devredildi`; the day becomes `is_rest_day`. No progress input.
  - `LegacyReconcileDecision` (inline at L744–768: `soru_cozumu` with target and `total ≥ target` → `tamamlandi`; not reached and `tamamlandi` → `bekliyor`).
  - `LegacySealTransition`, `ProgramSliceV1` (over the generated JSON), `CarryLedger`, `PlannerRowDigest`.
- **T11 Carryover ledger.**
  - Per learner: `carriedOut` = `devredildi` tasks; `links` = `(carried_from_task_id → id, kind)` triples; `blocked` = past-day `bekliyor` tasks with `carry_count = 2`.
  - Link kinds (C19): **`CARRYOVER`** when child `carry_count` = parent `carry_count` + 1; **`REST_DAY`** when child `carry_count` = 0 and the parent's day has `is_rest_day = true` (no writer ever resets that flag). Carryover children always have count ≥ 1, so the two kinds never overlap.
  - Invariants: every `devredildi` task has ≥ 1 child; every link is `CARRYOVER` or `REST_DAY`; `|carriedOut|` = number of distinct parents.
  - Informational, never drift or anomaly: `restDayResets` = `REST_DAY` links whose parent count is > 0 (the C19 bypass).
  - Spring and legacy ledgers must be set-equal (kind included) at the watermark and after the tail.
  - A legacy violation (possible via import: a `devredildi` task without a child, or a link of neither kind) → `LEGACY_LEDGER_ANOMALY`, counted, never reported as drift.
- **T12 Composition.**
  - The shadow is **never wired** in `platform-app` main.
  - The backfill is an `ApplicationRunner` behind jdbc-url + `backfill.enabled` + non-production + a privilege guard.
  - Parity is a CLI (`app.planner.parity.PlannerParityCli`) with a local-only URL guard; the reconciler sees ports only.
- **T13** Contracts first, in one slice (W8-C). **T14–T16** as WAVE6/7: attribution, filtered Maven runs (`tests > 0, skipped = 0`), one evidence run.
- **T17 Live PG.** Only `W8_LIVE_PG_REQUIRED` and `W8_PLANNER_LIVE_PG_URL`, read through B's `PL/__tests__/support/w8-live-pg-lane.ts`. It fails, never skips. PGlite is never evidence for snapshot, late-commit, cursor or lock claims; `test-pg-helper.ts` falls back to PGlite, so it is not used for them.

**Owner decisions (closed, recommended default):**
- **D-W8-1** Scope = T1 (§M8.1 forbids authority, production fence and retirement under DEV_READY).
- **D-W8-2** Fact shape = T4 (new stream plus recorded inputs).
  - Rejected: `planner.day.changed` v2 (forces a read-api migration, the D-W7-2 reasoning).
  - Rejected: consuming `study.session.state.changed` for totals (two-stream ordering, plus a dependence on a producer that changes at the Learning cutover).
- **D-W8-3** In-process attribution; W3-F unchanged; BFF forwarding → `W8-EXT-CUTOVER`.
- **D-W8-4** The program dataset is a generated JSON resource (W8-Q, `--check`), not a hand port.
- **D-W8-5** Sealed days = T7.
- **D-W8-6** Expired calendar → `W8-HUM-PROGRAM-CYCLE`. Fixtures use a fixed `asOf` in 2026-07-15..10-04.
- **D-W8-7** The cron and the BFF seam are callers, not writers; they are re-pointed at cutover.
- **D-W8-8** No Spring day-close worker in Wave 8 (it would be a second writer before authority) → `W8-EXT-CRON-MOVE`, on the existing foundation `WorkQueue`.
- **D-W8-9** Post-cutover per-task question totals need a Spring Learning query → `W8-OWN-1`.
- **D-W8-10** Provisioning and settings-api are not ported → `W8-EXT-CUTOVER`.
- **D-W8-11** Planner has no erasure path; the backfill excludes `INELIGIBLE` → `W8-EXT-CUTOVER`.
- **D-W8-12** V020, re-checked at Gate 0 (WAVE5 C1 rule; KE mirror-reset).
- **D-W8-13** `PreparationConceptPriority` stays `CARVED_OUT` → `W8-OWN-2` (topic-keyed Planner; unsealed mapping).
- **D-W8-14** Window plan §3.4. R2 compresses WAVE7 R2+R3: X codes against T/H/F/K working-tree files, and the gate binds.

---

## 3. Order, dependencies, parallelism, file ownership

### 3.1 Gate 0 (before Wave 8 R1)
1. **Wave 7 in its tail:** all W7 code committed; the W7 EV and the W7-G real run done; only W7-O open (it runs as an R1 agent and commits first).
2. **Pre-work committed and green at its host gate:** W8-L (W6 R2), W8-Q (W7 R1), W8-C (W7 R2), recorded in the host §7 and here. If one is missing:
   - **W8-L missing:** L runs as a **serial Gate 0 step**, alone (no other agent, no Maven build), on unmodified planner-api, and is committed before any R1 agent starts. It never shares a window with W8-P: the golden must be captured before any write-path edit (W6-A / W7-B lesson, WAVE7 §3.4 R1 row).
   - **W8-Q or W8-C missing:** it runs in R1 as an extra agent (R1 = 6 + at most 2 ≤ 8) and is committed first in R1; W8-D (Q's corpus and resource), W8-B/P/D (C's types) code against its working tree with T14 attribution until then. W8-C follows the parking rule (§3.4) and the regeneration slot (§3.2).
3. **Numbering:** next free Flyway = V020, or the next free one, recorded. Core journal untouched.
4. **Read-only re-checks on committed Wave 7** (recorded in §7):
   - (a) W7-T's check-2 carve-out is generic (`isDbAccessAllowed(relPath, "platform-event-backbone")`); if it is not, W8-T stops for a lead decision.
   - (b) Whether W7-T's mirror `it` asserts the exact `allowedPathPrefixes` array; if it does, W8-T holds that assertion.
   - (c) `LearningMapAssembly` and the T8 binding signatures.
   - (d) `w4-dev-ready-e2e.test.ts` `relayAll()` after W7-P.
   - (e) Every lane rule lists `..platform.planner..` as forbidden.
   - (f) Re-anchor every 970f06c line this brief quotes.
5. **Base HEAD recorded;** this brief committed (docs only).
6. **Environment:** Docker and the PG17 lane up. Helpers updated for the 10th module:
   - `mvn-fast.mjs`: `platform-planner` upstream = foundation; app upstream = the other nine; global 2-slot semaphore.
   - `gates2.sh`: TS half, then Spring (9 non-app modules ≤ 2 parallel, then app), plus `generate-planner-differential-corpus.mjs --check`.

**Overlap with W7-O** (WAVE7 §3.1 precedent for W6-O):
- **No Wave 8 R1 slice touches a W7-O file.** W8-T, the only Wave 8 slice that edits the Node governance registry, runs in **R2**, after W7-O is committed (§3.4).
- The lead commits W7-O first in R1, before any Wave 8 commit.
- W7-O's doc-only check runs on committed history (`git diff --name-only <W7 evidenceCommit> <W7-O commit>`: only `docs/**`, `*.md` and its three whitelisted rows).
- **W7-O's Spring gate** (`node scripts/spring.mjs test`, WAVE7 §4 W7-O) is satisfied by the W7 EV, because its committed diff holds no `.java`, `.sql`, `.yml` or `pom.xml` (checked with the same `git diff --name-only`). It is **not** run in W8 R1, where A/D/E Maven builds and A's half-registered 10th module are in the working tree (§3.4a: ≤ 2 concurrent Maven builds, no Maven during a gate).
- **W7-O's TS gates** (`typecheck`, `lint`, `contracts:check`, `test:boundaries`, `curriculum:check`, `test:unit`, `test:migration`, the `--docs-only` readiness check) run on the combined tree with T14 attribution: a failure whose evidence sits in a Wave 8 in-progress file is attributed, not W7-O's. The W8 R1 window gate re-runs everything on the combined tree. The lead records this in WAVE7 §7.

### 3.2 Shared registry files (mutex)
- **Spring registry** (`services/spring-platform/pom.xml`, `platform-app/pom.xml`, `PlatformApplication.java`, `application.yml`, `SpringFoundationBoundaryTest`, `NoForbiddenSourceTokensTest`, `MigrationHistoryImmutabilityTest`, read-api `scope-fence.test.ts`):
  - **W8-A (R1)** holds all of them except the pin; its pom lines land first, so D/E can compile (H codes in R2 against committed A);
  - **W8-G (R2)** holds the V020 pin row only.
- **Contract registry** (WAVE7 list): **W8-C only** (pre-work). Plus one narrow non-registry row (§3.5): the closed-object allow-list `it` of `selected-preparation-contract.test.ts` (W6-C precedent, WAVE6 §7 R1-4).
  - **Regeneration slot (W8-C runs inside W7 R2):** `contracts/generated/java` is an extra source root of `platform-foundation` (`services/spring-platform/pom.xml` L58 property, `platform-foundation/pom.xml` build-helper ≈L114), the upstream of every module, so every regeneration changes the input of every W7 R2 Spring build. Rules:
    1. W8-C starts only after the lead has recorded in WAVE7 §7 that every W7 contract follow-up (a W7-C description fix or regeneration, the WAVE6 §7 R1-2/R1-5 pattern) has landed, or that none is needed.
    2. W8-C edits schemas and TS sources freely, but runs the generator only in a **lead-granted slot**: the lead starts no new Maven build, waits for running ones, W8-C regenerates once, and the lead immediately runs `mvn-fast platform-foundation` install (one of the 2 Maven slots). Whether `mvn-fast`'s install stamp notices a change under `contracts/generated/java` is TBD, so this install is forced, never left to the stamp. At most 2 slots in the window; the binding proof is the W7 R2 window gate (all modules).
    3. **Park on conflict:** if a W7 R2 slice needs a contract change, or a W8-C generation breaks the foundation compile and is not fixed inside its slot, W8-C parks (§3.4 parking rule) and re-runs first in W8 R1.
- **Core migration registry:** untouched.
- **Node governance registry** (`check-core-runtime-boundaries.ts`, `architecture-boundaries.test.ts`, `contexts.ts`, compose, `migrate-service-db.ts`, root `package.json`/lock), in this order:
  1. **W7-O** (R1, first commit of R1);
  2. **W8-T** (R2, its first R2 working-tree change and first R2 commit): `platform-event-backbone` `allowedPathPrefixes` plus exactly `services/planner-api/src/events/platform-relay-config.ts` (plus the mirror assertion per 4b); no second carve-out;
  3. **W8-O** (R2 tail): `planner` `currentAuthority`/`notes`, the closure-coupling `it` (title still matching `^keeps the Wave .* governance notes truthful`), the `contexts.ts` comment.
- **Docs registry:** `MIGRATION_ROADMAP.md`, `DEFERRED_EXTERNAL_GATES.md` → W8-O (R2 tail). §7 is lead only.
- **planner-api registry (new):**
  - **W8-B (R1):** `PL/db/migrate.ts` (`planner_fact_stream` + `domain_outbox_platform_delivery` DDL only), `PL/routes/index.ts` (one registration), `PL/app.ts` (one wiring line), `packages/service-core/src/{service-auth,index}.ts` (ceiling).
  - **W8-P (R1):** `PL/events/planner-source-contract.ts` (two entries).
  - **W8-T (R2):** `PL/relay-index.ts`, `PL/events/planner-outbox-store.ts` (prune only).
- **Hot files:** `postgres-planner-repository.ts`, `in-memory-planner-repository.ts` → **W8-P only**.

### 3.3 Dependency graph
```
pre-work: W8-L (∥ W6 R2)   W8-Q (∥ W7 R1)   W8-C (∥ W7 R2)
G0 ─┬─ (W8-L serial step only if L is missing) ── W7-O (first)
R1: A ── D ── E   (wt chain: D needs A's pom/ports; E needs A's stores/V020 and D's PlannerRowDigest)
    B ── P        (wt: DDL, legacy-values)    P ← C, L    D ← C, Q
R2: T ← C, B, W7-O commit   H ← A, E (committed), C   F ← A,C,D,E   K ← A,D,E,(H, F wt)   N ← B,P
    X ← all R1, (T, H, F, K wt)   G   → commits → EV → G real → O
```
- **R1 serial chain:** A → D → E is a working-tree chain on one Maven module (`platform-planner`; per-module lock exclusive on its `target/`) plus A's `platform-app`/foundation builds, under the 2-slot cap. Seams: A lands the compiling pom lines and port/store skeletons first; D lands `PlannerRowDigest` (needs only C's golden) before its other ports; E codes against both. Until then E's sealed-record tests are attributed (T14). Commit order follows the chain (§3.4).
- **E → H** is a cross-window edge: H's `Wave8CompositionAppIT` runs E's real `PlannerBackfill` and JDBC stores on A's V020, all committed at the R1 gate.

### 3.4 Run windows

**Concurrency with Wave 6 / Wave 7 (binding):**

| Host window (host agents) | Wave 8 | Agents in window | Condition |
|---|---|---|---|
| W6 R2: D,E,F,M,S,T,X0,X1 as **6 agents** (W6-ST, W6-XH; WAVE6 §3.4a item 6) | **W8-L** | 6 + 1 = 7 | New files only; no W6 file, no registry; committed at the W6 R2 gate, before the W6 EV. |
| W6 R3 (P,X,G,O) | none | — | W6 EV porcelain rule. |
| W7 R1: W6-O,A,C,B,D1,D2 (6) | **W8-Q** | 6 + 1 = 7 | New files only (generator, resources in a not-yet-registered `platform-planner/` dir with no `pom.xml` and no `.java`, one vitest file); committed last. |
| W7 R2: P,T,E,F,H,K (6) | **W8-C** | 6 + 1 = 7 | Contract registry free after W7-C and after any W7 contract follow-up; additions only; regeneration slot (§3.2); committed last. |
| W7 R3 up to the end of its EV + G real run | none | — | EV porcelain rule; W7-G's V019 pin. |
| W7 R3 tail (W7-O) | **W8 R1** | 6 | W7-O first (§3.1). |

**Host agent count (binding):** a host window that carries a Wave 8 pre-work slice runs **at most 7 host agents**, so the pre-work slice never becomes the 9th agent. The host windows keep the agent counts their own briefs fixed (6); the lead may not use the cap of 8 to split host slices further in those windows.

**Q's directory:** Maven's reactor counts the `<module>` entries of the parent pom, not directories, so Q's unregistered `platform-planner/` resources affect no W7 build or the W7 EV module count. At Q's commit the lead checks that the directory holds no `pom.xml` and no `.java` file. (The Revision 1 reason "module count under W7-T16" for excluding W7 R3 was moot and is dropped.)

**Parking rule** for a pre-work slice that is not green at its host gate:
- L or Q: the lead moves its untracked files to `scratchpad/w8-parked/<slice>/` (no git operation) and restores them after the host EV.
- W8-C: the lead saves `git diff` to `scratchpad/w8-parked/W8-C.patch`, restores the registry paths to HEAD (a lead-only action, recorded in both §7s), and W8-C re-runs first in R1.

| Window | Slices | Why not earlier |
|---|---|---|
| **R1** | **W7-O ∥ W8-A ∥ B ∥ P ∥ D ∥ E** (6; up to 8 only with a missing Q/C, §3.1) | The Spring registry and the planner-api changes must wait until the W7 EV is done. L's golden is already committed, so P may edit the write paths. **Commit order:** W7-O → B → A → D → P → E. |
| **R2** | **W8-T ∥ H ∥ F ∥ K ∥ N ∥ X ∥ G ∥ O** (8 = cap; O starts only in the tail, so at most 7 code concurrently and a fix agent takes a freed slot) | T needs the Node governance registry, which W7-O holds until its R1 commit, and its config file may exist only with its allowance (WAVE7 §3.4: W7-T in R2 for this reason). H needs A's ports and V020 and E's backfill committed (WAVE7 precedent: H in R2). F/K need committed ports, stores and domain; N needs B and P; X needs all of R1 and binds T/H/F/K at the gate. Seams: T's registration change is its first R2 working-tree change; H lands `PlannerCompositionConfiguration` and the assembly factories first (K's CLI is built through them, WAVE7 T12 precedent); F/K land their harness and CLI skeletons first. **Commit order:** T registration → H → F → K (incl. `Wave8CompositionPackagesNotEmptyTest`, §3.4a) → T final → N → X. **Tail:** G code + V020 pin → porcelain clean outside `docs/**` → EV → G real run → O → final gates + independent QA → commit/push. |

**Result:** 2 Wave 8 windows (≥ 4× faster than Wave 5). There is no reserve window. A red EV is fixed in the R2 tail by a fix agent and then re-run; otherwise the result is PARTIAL (§7), never faked.

### 3.4a Execution adaptation
WAVE7 §3.4a items 1–5 and 7 apply unchanged, with Wave 8 names: no agent git writes; intra-window seams with a binding gate; `mvn-fast` with ≤ 2 concurrent verifies; `gates2.sh` with the TS and Spring halves never overlapping and a load failure re-run alone once; the lead-run tail. Item 6: **cap 8 agents**.

Commit-shape checks:
- **L's golden** re-runs unmodified at both gates. At the R1 gate, `git status --porcelain -- services/planner-api/src/adapters/` may list only P's two repository files and `?? …/planner-baseline-source.ts`.
- **T's config file** exists only together with its governance allowance (both appear in one R2 working-tree change, after W7-O's R1 commit).
- **`Wave8CompositionPackagesNotEmptyTest`** (H authors it) asserts ≥ 1 main class in `app.planner` and `app.planner.parity` at the R2 gate. Only K creates `app.planner.parity`, so the lead commits this test file in **K's** commit, not H's (W6-ST / `PreparationTransportStructureTest` precedent, WAVE6 §3.4a item 7); nothing red is committed.
- **The V020 pin** is committed before the EV.

### 3.5 File ownership
Abbreviations: `PL = services/planner-api/src`, `SP = services/spring-platform`, `PLN = SP/platform-planner/src`, `APP = SP/platform-app/src`, `FND = SP/platform-foundation/src`, `pkg = dev/kpssos/platform`, `CON = packages/contracts/src`.

| Slice | Owns exclusively |
|---|---|
| W8-L | `PL/__tests__/{w8-planner-legacy-golden.test.ts, support/legacy-planner-capture.ts, fixtures/w8-planner-legacy-golden.json}`; `src/test/w8-planner-call-inventory.test.ts` |
| W8-Q | `SP/scripts/generate-planner-differential-corpus.mjs`; `PLN/main/resources/planner/canonical-program-v1.json`; `PLN/test/resources/w8q/**`; `PL/__tests__/planner-differential-corpus.test.ts` |
| W8-C | `contracts/schema/events/{planner-program-day-state-changed,planner-task-state-changed}.v1.json`; `contracts/schema/queries/planner.get-planner-baseline.v1.json`; `contracts/conformance/planner.{program-day-state-changed.v1,task-state-changed.v1,get-planner-baseline.v1,row-digest.v1}.golden.json` + one max-size golden per event type; `CON/{planner-program-day-state-changed-events,planner-task-state-changed-events,planner-row-digest,planner-baseline-snapshot}.ts` + tests; + contract registry; **plus one narrow row in `CON/__tests__/selected-preparation-contract.test.ts`:** only the `it` "the closure is the ONLY explicit `additionalProperties` in the whole neutral schema tree …" (L264 at HEAD; inside describe "W3-F — the request is an EXACT-EMPTY request", L136): its expected sorted list gains exactly one `<module>/$defs/<Def>=false` entry per closed object of the three new schemas, under one comment line naming W8-C (W6-C form, WAVE6 §7 R1-4); its title, its walker and every other `it` stay unchanged, above all the W3-F fence `it` "no learner service … accepts or stores a preparation key" (L691) |
| W8-A | `SP/platform-planner/pom.xml`; `PLN/main/java/pkg/planner/*.java` (Module, Properties, Schema, ReadinessCheck, RuntimePrivilegeGuard, PersistenceProbe); `PLN/main/java/pkg/planner/{port,store}/**`; `FND/main/resources/db/migration/V020__provision_planner.sql`; `PLN/test/java/pkg/planner/{PlannerProvisioning,PlannerSchemaIT,PlannerPrivilegeIT,PlannerArchTest}.java`; `APP/test/java/pkg/app/it/{PlannerDefaultBootIT,PlannerAppIT}.java`; `APP/test/java/pkg/PlannerCompositionSeamBiteTest.java` + `APP/test/java/pkg/app/planner/bite/**`; + Spring registry (all but the pin). R2 hand-off of port/store/root/pom/V020 → W8-F |
| W8-B | `PL/routes/{planner-baseline,planner-baseline-caller-policy}.ts`; `PL/adapters/planner-baseline-source.ts`; `PL/domain/planner-legacy-values.ts`; `PL/__tests__/{planner-legacy-values,planner-baseline-route,planner-baseline-ceiling}.test.ts`; `PL/__tests__/planner-baseline.live-pg.test.ts`; `PL/__tests__/support/w8-live-pg-lane.ts`; `services/read-api/src/__tests__/w8-learner-home-unaffected.test.ts`; `packages/service-core/src/__tests__/planner-baseline-caller-ceiling.test.ts`; + planner-api registry rows; **plus two table-list edits** (B's DDL adds two tables, so both exact lists break at B's commit): `PL/__tests__/planner-day-source-producer.test.ts` L208 and `src/test/planner-cutover.test.ts` L139, each `toEqual([...])` becomes `["domain_outbox", "domain_outbox_platform_delivery", "planner_fact_stream", "planner_stream", "program_days", "tasks"]`, and each `it` title is reworded to name the two W8 tables; nothing else in either file (P's edits to the producer file are separate lines) |
| W8-P | the two repository files (write paths only; in-memory: interface parity only); new `PL/events/{planner-fact-stream,planner-fact-emitter,materialize-planner-program-day-state-changed,materialize-planner-task-state-changed}.ts`; `PL/__tests__/{planner-fact-producer,planner-fact-legacy-values,planner-fact-write-path-scan}.test.ts` + `planner-fact-producer.live-pg.test.ts`; + `planner-source-contract.ts`; **the narrow isolation edits listed under this table** |
| W8-T | new `PL/events/{platform-relay-config,platform-backbone-publisher,platform-outbox-relay}.ts`; `PL/__tests__/{platform-outbox-relay,platform-relay-config}.test.ts` + `platform-outbox-relay.live-pg.test.ts`; + `relay-index.ts`, `planner-outbox-store.ts` (prune), governance rows |
| W8-D | `PLN/main/java/pkg/planner/domain/{legacy,ledger,program,digest}/**`; `PLN/test/java/pkg/planner/domain/**`; `PLN/test/resources/w8d/**` |
| W8-E | `PLN/main/java/pkg/planner/{persistence,backfill}/**` + tests + `PLN/test/resources/w8e/**` |
| W8-H | `APP/main/java/pkg/app/planner/**`, `APP/test/java/pkg/app/planner/**` except `parity/**` (K) and `bite/**` (A); `APP/test/java/pkg/app/it/{Wave8CompositionAppIT,Wave8DefaultBootIT}.java`; `APP/test/resources/w8h/**` |
| W8-F | `PLN/main/java/pkg/planner/{application,shadow}/**` + tests (incl. `PlannerShadowHarness`) + `PLN/test/resources/w8f/**`; R2 hand-off owner of A's files |
| W8-K | `PLN/main/java/pkg/planner/parity/**` + tests; `APP/{main,test}/java/pkg/app/planner/parity/**`; `scripts/planner/run-parity.ts`; `src/lib/migration/planner/expected-planner-state.ts` (pure, no SQL); `src/test/w8-planner-reconciliation-independent.test.ts` |
| W8-N | `scripts/planner/{fence-planner-writer,verify-planner-fence,planner-carry-ledger-census}.ts`; `scripts/planner/lib/{planner-fence-sql,carry-ledger-census-sql}.ts` (all Planner-DB SQL); `src/lib/migration/planner/{planner-fence,carry-ledger-census}.ts` (pure); `src/test/{w8-planner-fence,w8-carry-ledger-census}.test.ts` |
| W8-X | `src/test/w8-planner-shadow-e2e.test.ts`, `src/test/w8-planner-shadow-e2e/**`; `src/test/__tests__/cross-runtime/w8-planner-driver.ts`; `APP/test/java/pkg/app/it/support/PlannerShadowE2EDriver.java` |
| W8-G | `scripts/w8/{planner-readiness-gate,collect-evidence}.ts`; `src/test/w8-planner-readiness-gate.test.ts`; + V020 pin row |
| W8-O | `docs/architecture/WAVE8_CLOSURE.md`; `DEFERRED_EXTERNAL_GATES.md` §4F; `MIGRATION_ROADMAP.md` (§M2.1/§M2.2/§M2.4/§M6 Planner rows, §M21, §M31, §M33); + governance rows |

**W8-P isolation edits (exact; W7-P precedent, WAVE7 §3.2).** Needed because every fact has `aggregate_id = userId` like `planner.day.changed`, and the Node relay carries the two types. Two forms, each with a comment naming W8-P; every expected number, every title (except the registry `it`) and every other assertion stay unchanged:
- **Filter form** — append `AND aggregate_type = 'learner_planner_days'` to the `WHERE` of exactly these queries: (a) `planner-day-source-producer.test.ts` `eventsOf` (L65–68) and `outboxCount` (L673); (b) `planner-day-task-capacity.test.ts` `footprint` outbox count (L83) and `eventsAfter` (L89); (c) `planner-task-input-bounds.test.ts` `footprint` outbox count (L68) and the `[row]` size query (L207); (d) `planner-day-snapshot.test.ts` replay query (L198); (e) `w4r-causal-response.test.ts` `lastOutboxSequence` (L37); (f) `planner-day-source-relay.test.ts` source reads L113, L132, L147, L170, L187.
- **Delete form** — one statement `DELETE FROM domain_outbox WHERE aggregate_type = 'learner_planner_facts'` on the planner source, placed first inside: `planner-day-source-relay.test.ts` `drainAll` (L54–66); `src/test/w4l-planner-source-e2e.test.ts` `relayAll` (L135–145; exact counts L259/L293/L306); `src/test/w4-dev-ready-e2e.test.ts` `relayAll` (L320–327, before the planner drain; exact count L654).
- **Registry `it`:** `planner-day-source-relay.test.ts` "the registry holds exactly planner.day.changed v1" (L192–194): the expected list gains exactly the two T4 entries in registration order, and its title names them.
- **No edit:** `src/test/w4o-learner-home-equivalence.test.ts` (relay assertions are lower bounds, L463/L510/L661; read-api reads only subscribed types, `backbone-reader.ts` L55–94); the other planner suites read no outbox row.
- P re-runs both greps (`domain_outbox` and `relayAll\(\)\)\.toBe\(|published\)\.toBe\(|claimed: ` over `PL/__tests__`, `src/test`, `services/read-api/src/__tests__`) at its start; any further hit is recorded in §7 by the lead before P edits it.

**Off limits to every Wave 8 slice:**
- W7-O files until W7-O is committed;
- `selected-preparation-contract.test.ts`, except W8-C's one allow-list `it` row above (the W3-F fence `it` itself is never edited);
- `PL/events/{outbox-relay,relay-runner,planner-stream,planner-day-change-emitter,materialize-planner-day-changed}.ts`;
- `packages/planner-program/**`, `src/application/{cron.ts,ai/**}`, `src/lib/api-edge/planner-client.ts`;
- every `platform-learning`, KE/QB and `src/test/w5-*`/`w6-*`/`w7-*` file.

Never stash or revert another agent's files.

### 3.6 Local rollback
1. **Flags off:** `PLANNER_PLATFORM_RELAY_ENABLED` unset; `kpss.platform.planner.backfill.enabled=false`. Without the jdbc-url, no planner bean exists. The shadow is never wired. Proven by T (disabled → no connection, no delivery row), `PlannerDefaultBootIT` and `Wave8DefaultBootIT`.
2. **Facts stay on.** They are inert without the relay; removing them is a code revert of P, not a flag.
3. **Leftover data:** V020, schema `planner` and backbone rows stay inert. Dropping them is a `W8-EXT-CUTOVER` operator step.
4. **Fence:** N's `--unfence` is valid only for the pre-authority drill.

### 3.7 Risks
1. **R1 compile contention** (A → D → E on one module, §3.3). A lands a compiling pom and the port/store skeletons first, D lands `PlannerRowDigest` first; Maven cap 2; T14 attribution.
2. **R2 compression** (8 slices, X binds T/H/F/K at the gate). X failures caused by T/H/F/K need in-window fix agents in freed slots (O starts only in the tail). T's registration change, H's composition skeleton and F/K's harness and CLI skeletons land first.
3. **Carryover reads progress inside its transaction (C18).** Replay stays exact because the input is recorded; the latency risk is out of scope.
4. **Pre-work can turn a host gate red.** Mitigated by new-files-only slices, registry-free timing and the parking rule.
5. **Post-seal edits and import anomalies** must classify, never drift. X seeds both.
6. **The 10th module** lengthens every later Spring gate.
7. **Baseline volume** is TBD (`W8-EXT-SNAPSHOT-VOLUME`).

---

## 4. Slice specs

**Common gates:**
- targeted tests under a `vitest.config.ts` include root (no tests under `scripts/`);
- `typecheck`; `lint` on touched files; `test:boundaries` for `.ts` changes;
- `mvn-fast` per §3.4a, with `platform-app` on any app class or registry change;
- live lanes per T17;
- W8-G's evidence only from the EV.

### W8-L: legacy characterization golden (pre-work ∥ W6 R2)
- **Scope.** A scripted scenario on **unmodified** planner-api: the real repository and app, the existing test DB helper, `MockPlannerClock` with `asOf` 2026-07-15..20, and a stub progress provider with fixed totals. Steps:
  1. provision;
  2. `setTaskStatus` (`tamamlandi`; `iptal` with note; the same status again);
  3. reconcile (≥ target; then < target on a `tamamlandi` task);
  4. `appendTask`;
  5. `declareRestDay`;
  6. carryover (`soru_cozumu` remainder; `carry_blocked` at count 2; a 100-task next day → partial carry; an already-carried re-run);
  7. `sealDay` twice;
  8. **post-seal `setTaskStatus`** (C7);
  9. `importProgram` (with a `closedAt` day; re-import is a no-op);
  10. export.

  After each step it captures canonical rows of both tables, the outbox rows **filtered to `planner.day.changed`**, and the GET responses of `/program`, `/today`, `/day-states`, `/range-summary`, `/carry-blocked-tasks` and `/days/snapshot`.
- **Normalization (`LEGACY_PLANNER_NORMALIZATION`, one exported constant in `support/legacy-planner-capture.ts`, applied at capture and at comparison; WAVE6 C11 / `LEGACY_NORMALIZATION` precedent).** The learner id is a fixed synthetic constant, so it is not normalized. Exactly these rules, each at listed column names / JSON paths:
  1. **Ids:** `program_days.id`, `tasks.id`, `tasks.program_day_id`, `tasks.carried_from_task_id`, and every id they carry in envelopes and GET bodies (`programDayId`, `taskId`, …) → stable aliases `day:<date>` and `task:<day date>:<sort_order>:<carry depth>`; a collision fails the capture.
  2. **DB-stamped timestamps** (`NOW()` in `setTaskStatus`, `sealDay`, `reconcileTasks`, plus column defaults): `created_at`, `updated_at`, `completed_at`, `closed_at`, `edited_at` and the outbox `created_at`/`processed_at`, plus their JSON fields in GET bodies (`completedAt`, `closedAt`, `createdAt`, …) → `"<ts>"` when non-null; null stays null (presence is compared).
  3. **Envelope identity and time:** `eventId` (`randomUUID()`) and outbox `event_id` → `"<event:N>"`, N = `aggregateVersion`; `occurredAt` (`new Date().toISOString()`, `planner-day-change-emitter.ts` L46/L69) → `"<ts>"`.
  4. **Order:** rows by alias, outbox rows by `aggregateVersion`.

  Every other byte is compared. The exact list of masked columns and JSON paths is pinned by a unit test; L completes it from one full capture before committing and records it in WAVE6 §7 (no path is added later without a new L commit).
- **Call inventory:** `w8-planner-call-inventory` pins the `plannerServiceClient.system*` call sites in `cron.ts` and the importers of `planner-client.ts` (static scan).
- **Tests:**
  - the normalized golden matches byte for byte; L alone regenerates it, and gates have no update flag;
  - determinism: two full captures in one run normalize to identical bytes; a changed status or count does not normalize away; a field outside the pinned path list is not masked;
  - bite: one perturbed fixture byte fails;
  - the inventory is an exact set plus a lower bound.
- **Exit:** green at the W6 R2 gate; committed before the W6 EV.

### W8-Q: differential corpus + canonical program resource (pre-work ∥ W7 R1)
- **Scope.** A deterministic generator with a `--check` mode writes:
  - (a) `canonical-program-v1.json` = canonical `getMasterProgram()`, its sha256 in a README;
  - (b) corpus cases through the real TS functions:
    - `decideTaskCarry`: status (4) × type (6) × `carryCount` 0..3 × target {null, 0, 5, 40} × completed {0, 4, 5, 41};
    - `shouldMoveForRestDay`;
    - capacity functions over 0..101;
    - `getProgramSlice` for every start date 2026-07-01..10-10 (ids + count).
- **Tests:** `--check` exits 0; a regeneration is byte-identical; the case count equals the product; `getProgramSlice("2026-10-05")` = `[]`; the resource sha256 matches the README.

### W8-C: contract registry, single commit (pre-work ∥ W7 R2)
- **Shapes:**
  - `planner.program-day.state.changed` v1: `userId`, `programDayId`, `cause`, `dayDate` (token), `dayNumber` (smallint range), `phase` (open 0..32), 3 flags, `note`/`editNote` (`TextDigest|null`), `editedAt`/`closedAt`/`createdAt`/`updatedAt` (token|null), `rowSha256`.
  - `planner.task.state.changed` v1: `userId`, `taskId`, `programDayId`, `cause`, `subjectKey` and `topicKey` (≤ 128 | null) + `topicKeyOversize` (exactly one of the two non-null when the column is non-null), `type`/`status` (open 0..32), `title` (`TextDigest`), `targetQuestions`, `carriedFromTaskId`, `carryCount`, `sortOrder`, `completedAt`, `cancelNote`, `createdAt`, `updatedAt`, `rowSha256`, `carryInput|null`, `reconcileInput|null`.
  - All objects are closed. The `selected-preparation-contract` closed-object allow-list `it` therefore **must** gain one entry per closed object; C holds exactly that `it` (§3.5 row) and §7 records the entries.
  - `carryInput` is non-null only on a `carryover` source-task fact; `reconcileInput` only on a `reconciled` fact; both null otherwise (incl. `rest_day`, T4).
  - Baseline query: request `afterUserId?`, `limit 1..10`; response `learners[]` (raw rows, free text raw plus digest, the two positions), `nextAfterUserId|null`.
  - Golden `planner.row-digest.v1`.
- **Tests:**
  - Ajv accepts every golden;
  - every max-size golden envelope is ≤ 8 192 B;
  - unknown properties are rejected; T22 tokens (`infinity`, BC, 5-digit year) are accepted;
  - `contracts:check` green; generated Java types exist and compile (the forced `mvn-fast platform-foundation` install inside the regeneration slot, §3.2);
  - no existing generated type changes;
  - the `selected-preparation-contract` file green with only C's allow-list entries added.

### W8-A: module, V020, ports/stores, Spring registrations (R1)
- **Scope:**
  - T2 and T3;
  - `PlannerModule` `@ConditionalOnProperty("kpss.platform.planner.datasource.jdbc-url")` with a `ContextBoundDataSource` `planner`;
  - a privilege guard;
  - registrations: parent-pom module (before app), app pom dependency, `@Import`, and the final keys `kpss.platform.planner.{datasource.jdbc-url, backfill.enabled=false, backfill.run-key, baseline-client.base-url, baseline-client.page-size=10, baseline-client.caller-id=platform-planner, baseline-client.credential=${KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL:}, shadow.max-hold-passes=20}`;
  - `SpringFoundationBoundaryTest`: drop `..platform.planner..` from `no_business_context_package` only; add `planner_stays_in_its_lane` (deny-list over app, account, curriculum, examcatalog, preparation, knowledgeengine, questionbank, catalog, knowledge, learning, assessment); add `planner_has_no_http_controller` and `the_composition_never_wires_the_planner_shadow_consumer`; add `app.planner..` rules with `.allowEmptyShould(true)`, with allowed targets taken from W7-H's committed binding classes (§7); the foundation rule gains `platform.planner`;
  - the token-test module list and the scope-fence V020 row.
- **Tests:**
  - `PlannerSchemaIT` (PG17): V001–V020 apply; a re-migrate is a no-op; every T2 object exists; sealed and post-seal UPDATE/DELETE raise; a duplicate sealed record is rejected; `UNIQUE (preparation_id, day_date)` bites; no FK leaves the schema; the `migrated_at` and rejection CHECKs bite; `day_number = 83` is accepted.
  - `PlannerPrivilegeIT`: the app role has function EXECUTE only on cursor/receipt/incident/report; the backfill role has import grants only; no USAGE on other schemas.
  - `PlannerArchTest`; `PlannerDefaultBootIT`; `PlannerAppIT`; `PlannerCompositionSeamBiteTest` (violations non-empty).
- **Exit:** those plus the boundary, token, immutability (V020 unpinned above V019) and scope-fence tests green.

### W8-B: baseline route, DDL, ceiling, legacy-values projection (R1)
- **Scope:** T6; the T4/T5 DDL; the ceiling.
- **Tests:**
  - `read-api`, `platform-learning`, `platform-preparation` and unknown callers → 403 before parsing (an invalid `limit` still gives 403);
  - `limit` 0 or 11 → 400;
  - keyset pages cover each learner exactly once; positions are 0 when no stream row exists;
  - schema-valid; `rowSha256` equals the C golden.
  - **Live lane:** a write committed between two page reads is never half-visible; `plannerStreamPosition` equals `last_sequence` in the same snapshot.
  - `w8-learner-home-unaffected`: backbone rows of both new types leave learner-home byte-identical.
  - The ceiling test.
  - The two table-list edits (§3.5): `planner-day-source-producer` and `planner-cutover` green with the new exact lists.
- **Exit:** L unmodified and green; `planner-db-postgres` green.

### W8-P: producer facts (R1)
- **Scope:**
  - T4 in all 8 writers: written rows collected from `RETURNING` (incl. the `devredildi` UPDATE and inserted children);
  - `emitPlannerFacts` after `emitPlannerDayChanges`;
  - the inputs actually used are captured (`questionCounts.get(id) ?? 0`, `counts.get(r.id) ?? 0`); `rest_day` facts carry no input;
  - the T4 in-transaction order (task facts, then day facts);
  - two allow-list entries;
  - no behaviour, response or `planner.day.changed` change.
- **Tests:**
  - **`planner-fact-producer`:**
    - one fact per written row in the same transaction;
    - a rollback leaves no fact and no sequence;
    - re-import and a second seal emit nothing;
    - provisioning from 07-15 emits 82 + 399 facts at versions 1..481, gapless;
    - `carryInput.completedQuestions` equals the stub total and the child target equals the remainder;
    - a reconcile fact carries `progressTotal`;
    - a post-seal status change emits;
    - a rest day emits the source facts (`devredildi`, `carryInput` null), the children (`carry_count` 0) and the day fact, in T4 order;
    - an import with a sealed day emits its task facts before its day fact;
    - fact `rowSha256` equals B's baseline.
  - **`planner-fact-legacy-values`** (its own disposable DB from `createTestPlannerDatabase()`, plus the same file under the live lane; facts are produced only by real repository writers called directly, never by SQL alone). Two groups, because `planner.day.changed` v1 validates every written day (dayNumber 1..82, `phase` enum, `IsoDate`, task `type`/`status` enums; `materialize-planner-day-changed.ts` L106–110 throws → rollback):
    - **Reachable legacy values → valid facts (≤ 8 192 B).** (i) Task: the test drops exactly `tasks_type_check` on its DB, SQL-inserts into a contract-valid day a task with `type` `'legacy_type'`, status `iptal`, a 300-code-point `topic_key`, a 64 KiB `cancel_note`, a 250-code-point title and `created_at = 'infinity'`; then `setTaskStatus(…, {status: 'iptal', cancelNote: <the same note>})`. The status is unchanged, so no `planner.day.changed` is emitted (L345) and the write commits; the task fact carries `type` raw, `topicKeyOversize` set, both digests and the `infinity` token. (ii) Day: a SQL-inserted contract-valid day (date, number, phase) with `created_at = 'infinity'`, `edited_at` in BC and a 64 KiB `note`; then `sealDay` on its date → a valid program-day fact with the tokens and digest. No CHECK is dropped for (ii).
    - **Unreachable legacy values → atomic rollback, as in legacy.** The test drops exactly `program_days_day_number_check` and `program_days_phase_check`, SQL-inserts days with `day_number = 83`, with `phase = 'legacy'` and (no drop needed) with `date = 'infinity'`, and calls `sealDay` on each: each call throws, and no row, outbox row, fact, `planner_stream` or `planner_fact_stream` sequence changes. Losslessness for these values is proven by B's baseline route (`planner-legacy-values`) and A's V020 (`day_number = 83` accepted), not by facts.
  - **`planner-fact-write-path-scan`:** the writer set is exactly 8; the call order holds; there is a lower bound; a bite fixture fails.
  - **Live lane:** gapless under 8 concurrent writers; 200 mixed concurrent writes without deadlock.
- **Exit:** L **unmodified** and green; the existing planner suites green with only the isolation edits listed in §3.5 (P) and B's two table-list edits.

### W8-T: platform relay, off by default (R2)
- **Scope:** T5. The registration change is T's first R2 working-tree change and first R2 commit (W7-O is committed in R1); it holds the config file plus the `allowedPathPrefixes` entry (plus the 4b assertion). `relay-index.ts` starts the relay only when enabled.
- **Tests:**
  - **Unit:** only the two types (never `planner.day.changed`); disabled → no connection and no delivery row.
  - **Live lane:**
    - a late commit is delivered;
    - a re-run is idempotent;
    - a conflicting envelope fails closed;
    - a 1 200-fact import is published in ≤ 500 per `append_xid`, all present;
    - prune keeps undelivered rows of the two types, prunes delivered ones, and leaves other types as before.
  - `test:boundaries` exits 0.
  - **Bite fixtures:** (1) the config file alone → clean; (2) another planner-api file naming the variable → `ENV_FALLBACK` + `CROSS_CONTEXT_DB_ENV`; (3) the config file naming `ANALYTICS_DATABASE_URL` → `ENV_FALLBACK`.
  - `planner-day-source-relay` green.

### W8-D: Java legacy ports (R1)
- **Scope:** T10 and T11, plus the T6 digest. `ProgramSliceV1` checks the resource sha256 at load and fails closed.
- **Tests:**
  - carry, capacity and rest-day: every Q case exact;
  - `LegacyRestDayMove`: L's step 5 reproduced exactly (children at `carry_count` 0, targets unchanged, capacity remainder `bekliyor`);
  - `ProgramSliceV1`: every start date exact, empty after 10-04;
  - `LegacyReconcileDecision`: the rule table plus every reconcile step of L's golden;
  - `CarryLedger`: L's final state is clean (its step-5 links classified `REST_DAY`, its step-6 links `CARRYOVER`); a synthetic rest-day child of a count-2 parent → clean, `restDayResets = 1`; a synthetic `devredildi` without a child, a child at +2, and a count-0 child whose parent day is not a rest day → `LEGACY_LEDGER_ANOMALY` with exact counts; permutation determinism;
  - `PlannerRowDigest`: the C golden exact, incl. non-ASCII and nulls.

### W8-E: JDBC stores + backfill (R1)
- **Scope:**
  - stores, using the SECURITY DEFINER functions where T2 says so;
  - `PlannerBackfill`: keyset pages (no OFFSET) → eligibility (`INELIGIBLE` / `NOT_ESTABLISHED` → rejected) → T8 → T9 → mirrors (`MIGRATION_BASELINE`, `migrated_at`) + sealed records (`task_set_sha256` via D's `PlannerRowDigest`, T7 seal point) → checkpoint watermark;
  - depends on A (stores, V020) and D (`PlannerRowDigest`) in the R1 working tree (§3.3 seam); committed after both;
  - one transaction per learner; idempotent per run key.
- **Tests** (port fakes + PG17):
  - a re-run writes nothing;
  - `NoBaseline` / `IntegrityViolation` / `INELIGIBLE` → rejected with the right reason and no mirror row;
  - an unresolved key → NULL id + `planner_unmapped`;
  - every sealed legacy day → one record with the recomputed `task_set_sha256`;
  - a mid-page failure keeps earlier learners committed and the failing learner `in_progress`; a re-run completes it.

### W8-H: platform-app composition (R2)
- **Why R2:** `Wave8CompositionAppIT` runs E's real `PlannerBackfill` and JDBC stores on A's V020; all are committed at the R1 gate (WAVE7 precedent: W7-H in R2). H lands `PlannerCompositionConfiguration` and the assembly factories first, because K's CLI is built through them.
- **Scope:**
  - `PlannerCompositionConfiguration`;
  - `HttpPlannerBaselineClient` (refuses an empty credential; validates against C's types);
  - `MigratedPreparationPlannerAdapter` (T8);
  - `CurriculumTopicResolutionAdapter` (T9);
  - `AccountEligibilityPlannerAdapter` (`MaterializationEligibilityQuery`);
  - `PlannerBackfillRunner` (T12).
- **Tests:**
  - `Wave8DefaultBootIT`: no bean and no runner without the flags;
  - `Wave8CompositionAppIT`: the real backfill against a stub server serving C's baseline golden; mirror counts equal the golden; an empty credential fails startup;
  - adapter mapping tests;
  - `Wave8CompositionPackagesNotEmptyTest` (authored by H, green only once K's `app.planner.parity` exists; committed in K's commit, §3.4a).

### W8-F: shadow consumer (R2)
- **Scope:**
  - reads the two types from the backbone and validates them with the WAVE6/7 Jackson-strict method against C's Java types;
  - a per-learner cursor opened at the backfill watermark; full-state upserts for sequence > watermark;
  - T7 records and post-seal rows;
  - a gap → `HOLDING`; more than `max-hold-passes` → `HALTED` + incident; duplicates idempotent by receipt;
  - the producer identity is not checked beyond the registered type;
  - never wired in main.
- **Tests** (`PlannerShadowHarness`, PG17):
  - an in-order apply equals the final baseline mirror (`row_sha256` per id);
  - a shuffled delivery with a gap holds, then resumes;
  - a duplicate → one receipt;
  - a fact ≤ the watermark is skipped and counted;
  - a malformed envelope → incident, cursor not advanced;
  - a seal then a post-seal edit → one unchanged record + one post-seal row;
  - an import with a sealed day → `IMPORTED_SEALED`;
  - 1 200 facts applied in bounded batches.

### W8-K: reconciliation + parity CLI (R2)
- **Scope:** checks per learner:
  1. **active state:** id-set equality and `row_sha256` per row against a fresh baseline page. A learner is compared only when its applied position equals the page's `plannerFactStreamPosition`; applied position = the `planner_apply_cursor` applied sequence (the backfill watermark when no tail fact was applied since). Applied < page → `NOT_COMPARED` / `LAGGING`; applied > page → `DRIFT` (Spring ahead of the source); no cursor → `NOT_COMPARED` with the backfill rejection reason. Per-row `source_position` is never used for this decision (it is the last fact that touched that row, so most rows of a caught-up learner are older);
  2. **T11 ledger** (link kinds included; `restDayResets` reported, never drift);
  3. **sealed history:** one record per legacy sealed day with an equal `closed_at_token`, none for an unsealed day, post-seal count reported; for a day with zero post-seal rows, `task_count` and `task_set_sha256` also equal the legacy day's current task set (T7 seal point);
  4. **program output:** `ProgramSliceV1` equals the Q corpus exactly, plus a per-learner informational count (`MATCHES_CANONICAL | APPENDED | CARRIED | IMPORTED_OR_OTHER`, never drift);
  5. **decision replay:** every `carryInput`/`reconcileInput` re-decided by D equals the legacy post-state.

  Verdicts: `CLEAN | DRIFT | NOT_COMPARED | NO_COMPARABLE_LEARNERS`; CLEAN needs `compared ≥ 1`. Reports go through `planner_record_parity_report`. The CLI has a local-only guard. `expected-planner-state.ts` recomputes checks 1–3 in TS.
- **Tests:**
  - fakes: each check CLEAN; a caught-up learner whose rows carry older `source_position`s is compared (not `LAGGING`); a cursor one below the page → `LAGGING`; one changed mirror byte → DRIFT naming the row; a removed link → ledger DRIFT; a missing record → DRIFT; an import anomaly → CLEAN with the count; zero learners → `NO_COMPARABLE_LEARNERS`;
  - `PlannerParityCliIT`;
  - the TS and Java verdicts are equal on 3 fixtures.

### W8-N: writer fence drill + ledger census (R2)
- **Scope:**
  - `fence-planner-writer --fence|--unfence` uses the W7-N mechanism (re-read at start: `BEFORE INSERT/UPDATE/DELETE` triggers raising `PLANNER_AUTHORITY_MOVED`, firing for the owner too) on the **two business tables only, `program_days` and `tasks`** (W7-N fences only the business tables). `domain_outbox`, `planner_stream`, `planner_fact_stream` and `domain_outbox_platform_delivery` stay writable, so the Node relay's `markOutboxProcessed`/`markOutboxFailed` (UPDATE `domain_outbox`, `planner-outbox-store.ts` L113–151) and the platform relay's delivery inserts keep draining every fact committed before the fence. That catch-up is what the fence is for. Every planner writer writes `program_days` or `tasks` before `emitPlannerDayChanges`/`emitPlannerFacts`, so a fenced write aborts before any outbox or stream row and rolls back;
  - plus `verify-planner-fence` (real negative mutation through every public write route + a direct DB write probe; `FENCED` only when both fail; ambiguous/timeout → `NOT_FENCED`);
  - no planner-api route or error mapping changes (no slice may edit them); a fenced route fails with whatever status the existing error handling gives;
  - `planner-carry-ledger-census` (DB by argument) reports the T11 anomaly counts and, separately, `restDayResets`.
- **Tests** (PG17):
  - fenced: each of the 8 writers, given input that really writes, fails (route: a non-2xx status; repository: a rejection whose message contains `PLANNER_AUTHORITY_MOVED`) with no row, outbox or stream change; GET, snapshot and baseline answer identically; cron carryover and seal fail closed;
  - fenced catch-up: facts and `planner.day.changed` rows committed before the fence are drained by the Node relay (rows marked processed) and by the platform relay (delivery rows written) while fenced;
  - unfenced: the writes succeed;
  - `--unfence` refuses after a Spring-write marker;
  - census: exact counts on a seeded anomaly DB; on L's final state 0 anomalies, with its step-5 rest-day links counted as `REST_DAY` (and `restDayResets` as measured, never an anomaly).

### W8-X: cross-runtime e2e (R2)
- **Scope:**
  - real planner-api (PG17) with `MockPlannerClock` and a stub progress provider;
  - learners: 3 attributed, 1 `NoBaseline`, 1 `INELIGIBLE`;
  - L's scenario split at a mid-point: backfill (H runner) first, then the tail;
  - Node relay + platform relay → backbone → shadow (F) → parity CLI (K).
- **Assertions:**
  - CLEAN on all 5 checks, with `compared` = the 3 attributed learners and the 2 parked as `NOT_COMPARED` with their reasons;
  - read-api learner-home byte-identical to a control run without the platform relay;
  - the post-seal edit and an import anomaly are classified, not drift; the rest-day step's links are `REST_DAY` in both ledgers;
  - all relays drained before the parity run, so each attributed learner's applied cursor equals its page position (no `LAGGING`);
  - a superuser-corrupted mirror row → DRIFT (bite);
  - relay disabled → zero platform deliveries and identical legacy outputs.
- **Gate:** the e2e file fails, never skips, without Docker or the classpath.

---

## 5. Evidence and DEV_READY(8) closure

### W8-G: readiness gate, evidence collector, V020 pin (R2)
- **Evidence collection.**
  - Preconditions: T/H/F/K/N/X committed and the pin committed, with porcelain clean outside `docs/**`.
  - The lead records `evidenceCommit` and runs `collect-evidence.ts` once.
  - It runs `node scripts/spring.mjs test` (10 modules), every W8 targeted vitest (`--reporter=json`), the live lanes (`W8_LIVE_PG_REQUIRED=1`), X, L and the Q `--check`.
  - It writes `evidence-index.json` (per-file sha256, porcelain at start and end).
- **The gate fails on:**
  - `skipped > 0` or a missing log;
  - stale evidence (W7-G identity rule; masks on the `planner` governance entry, the closure-coupling `it` and `contexts.ts` comments);
  - a K verdict ≠ CLEAN, or `compared = 0`;
  - X's compared set ≠ its attributed set;
  - `planner` ≠ `LEGACY_AUTHORITY`, or any `TARGET_AUTHORITY`;
  - W3-F red (the whole `selected-preparation-contract` file; its only Wave 8 edit is W8-C's allow-list entries);
  - L's files changed since L's commit;
  - a doc line claiming authority, cron moved, retirement, or a `W8-HUM-*` item decided.
- **Tests:** one synthetic index per failure (non-zero exit) plus one clean index; W7-G identity cases; the real run exits 0.

| §M21 / §M33 item | After Wave 8 | Evidence |
|---|---|---|
| Module + schema/role split | PASS (local) | A |
| Active state migrated, `(preparation_id, date, task)` | DONE_LOCAL | E, K1, X |
| Carryover parity in = out, before and after | PASS (local) | D, K2, X |
| Sealed-day history intact | PASS (local); enforcement NEEDS_HUMAN | T7, F, K3, X |
| Deterministic program output | PASS (function-level) | Q, D, K4 |
| Shadow from `planner.*` facts | PASS (local) | P, T, F, X |
| Fence drill / rollback | PASS / DONE_LOCAL | N; §3.6 |
| Authoritative, commands routed | EXTERNAL | `W8-EXT-CUTOVER` |
| Cron slice moved | EXTERNAL | `W8-EXT-CRON-MOVE` |
| planner-api retired | EXTERNAL | `W8-EXT-RETIRE` |
| `PreparationConceptPriority` | CARVED_OUT | `W8-OWN-2` |

### W8-O: closure (R2 tail)
- **`WAVE8_CLOSURE.md`:**
  - the table above, each row citing a gate item;
  - the gate JSON (`evidenceCommit`, index sha256);
  - `W8-OWN-1`/`-2`;
  - the statement that DEV_READY(8) is local, non-authoritative and authorizes only what §M8.1 lists.
- §4F of the deferred-gates ledger.
- Roadmap notes plus C1–C18.
- Registry rows after the EV: `planner` notes (no EXTERNAL_CERTIFIED wording), the closure-coupling `it`, the `contexts.ts` comment.
- **Gates:**
  - `typecheck`, `lint`, `contracts:check`, `test:boundaries`, `curriculum:check`, `test:unit`, `test:migration`;
  - `spring.mjs test`;
  - `planner-readiness-gate --docs-only`;
  - the committed-diff check (only docs plus the 3 rows after `evidenceCommit`);
  - independent QA PASS.
- Then the lead commits and pushes.

---

## 6. Deferred external gates (`DEFERRED_EXTERNAL_GATES.md` §4F)
- **`W8-EXT-HOSTED-CI`:** gates plus X in hosted CI (billing).
- **`W8-EXT-DEPLOYED-SHADOW`:** deployed relay, backbone and shadow; sustained clean window; lag threshold TBD.
- **`W8-EXT-PROD-BACKFILL`:** real learners, K CLEAN, parked learners dispositioned.
- **`W8-EXT-LEDGER-CENSUS`:** N's census on real data (counts TBD).
- **`W8-EXT-SNAPSHOT-VOLUME`:** baseline page size and latency at production volume (TBD).
- **`W8-EXT-WRITER-FENCE`:** §M35 on the real DB plus independent verification.
- **`W8-EXT-RESTORE`:** backup and restore incl. schema `planner` and `planner_fact_stream`.
- **`W8-EXT-SERVICE-IDENTITY`:** `platform-planner` caller, `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL`, and `PLANNER_PLATFORM_RELAY_ENABLED` as a deployed workload (next to the existing `PLANNER_DATABASE_URL` / relay / `READ_API_PLANNER_SERVICE_SECRET` rows).
- **`W8-EXT-CRON-MOVE`:** the Spring day-close worker on the foundation `WorkQueue` plus the dispatcher. `systemCarryover`/`systemSeal`/`systemGetPendingClosures`/SR-debt `systemAppendTask` are re-pointed to Planner commands. Cron-concurrency and planner-cutover tests run on the real topology (R23).
- **`W8-EXT-CUTOVER`** (`TARGET_AUTHORITY` → `LEGACY_RETIRED`):
  - commands routed to Spring; BFF/AI/export clients re-pointed;
  - read-api producer compatibility (C17);
  - `W8-OWN-1` (after the Learning cutover);
  - provisioning plus settings (D-W8-10);
  - erasure (D-W8-11);
  - a final fenced re-baseline for raw text;
  - BFF `preparation_id` (D-W8-3);
  - the sealed-day policy applied;
  - §M36 traffic fallback and its window;
  - an inert-schema runbook (§3.6).
- **`W8-EXT-RETIRE`:** read-only adapter → retired after stabilization; no table, schema or credential deletion (§M27).
- **NEEDS_HUMAN:**
  - `W8-HUM-PROGRAM-CYCLE`: the plan after 2026-10-04 (C4).
  - `W8-HUM-SEALED-DAY-POLICY`: whether Spring rejects post-seal edits after cutover (C7, T7).

---

## 7. Window decisions (tech lead, recorded during execution)

*(no window decision yet)*

### Critic notes (Revision 2, 2026-11-18; read-only verification)

Repo state at verification: HEAD `ce87bfd` (W6 R1 commits plus the W6/W7 docs commit are on `main`; 7 commits after 970f06c). Since 970f06c no file under `services/planner-api`, `src/test/planner-cutover.test.ts` or the two Spring poms changed; `selected-preparation-contract.test.ts` gained W6-C's 27 allow-list lines (committed). Gate 0 step 4(f) re-anchors the rest.

All 18 findings were verified; **none rejected**. Accepted as stated: 1, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17. Accepted with a correction:
- **#2 (incomplete isolation list):** confirmed (L208, L139, no drain helper in the producer test, L65–68, L673, L83/L89, L68/L207, L198, L37). The repo shows more: `planner-day-source-relay.test.ts` source reads L113/L132/L147/L170/L187 and the exact `SOURCE_CONTRACTS` `it` (L192–194) also break once P registers the two types. These are added (§3.5). `w4o-learner-home-equivalence` needs no edit (lower-bound relay counts; subscription-filtered consumer).
- **#3 / #13 (closed-object allow-list):** confirmed, merged into one W8-C row. Two details differ from the critic: the `it` (L264) sits **inside** a W3-F describe ("W3-F — the request is an EXACT-EMPTY request", L136), so the boundary is "that one `it`, not the preparation-key fence `it` (L691)", not "outside the W3-F describe"; and the working tree does not show the file modified: W6-C's edit is already committed at HEAD.
- **#6 (legacy-values test):** confirmed (`program_days_day_number_check` L55, plus the phase/type/status/subject CHECKs), and the problem is deeper. `planner.day.changed` v1 validates every written day (dayNumber 1..82, phase enum, `IsoDate`), so no legacy writer can commit a write to a day with `day_number` 83, an out-of-set phase or an `infinity` date, even with the CHECK dropped. The test now proves facts for reachable legacy values (one writer per row named, the dropped CHECK named) and atomic rollback for unreachable ones (§4 W8-P).
- **#18 (Q's directory):** the "module count under W7-T16" rationale was moot (the reactor counts parent-pom `<module>` entries) and is removed; Q's directory gets a no-`pom.xml`/no-`.java` check at its commit (§3.4).
- **#9 / #10 / #12 / #17** are resolved together by moving W8-H and W8-T to R2 (R1 = 6, R2 = 8). This removes R1's A → E → H dependency and H's R1 red commit (#12 is also fixed independently: the test is committed in K's commit). It also puts T after W7-O's commit, as WAVE7 §3.4 did for W7-T. R1 keeps the A → D → E chain, which is stated with seams (§3.3).
