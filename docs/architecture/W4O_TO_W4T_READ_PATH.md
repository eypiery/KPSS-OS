# W4-O … W4-T — From projection to dashboard: read model, comparison, rollout, RYW, cutover, rebuild

Status: 2026-11-11, implementation spec for the last Wave 4 slices of `WAVE4_REMAINING_PLAN.md`
(`MIGRATION_ROADMAP.md` §M14 steps 2–5 and §J15; `PLATFORM_ARCHITECTURE.md` §R5–§R7, §R10, §J15). It adds no rule.

After W4-N every dashboard input has an ordered source in read-api L4: study sessions, planner days, exams, review
items, insights. These slices turn that into the dashboard's read path, safely and reversibly.

## W4-O — LearnerHomeReadModel and its read route

- **Composition (read-api):** `projection/learner-home-read-model.ts` computes, for ONE learner and the learner's
  selected (today: migrated-baseline) preparation, exactly the values `src/app/(app)/dashboard-data.ts` produces today:
  `todayTasks`, `programStart` (first day date), `weekSummary` (tasks total / completed / carried and questions target
  from planner days of `today-7 .. today-1`; questions actual from study sessions in the same window),
  `atRiskTopics` (first 3 due review items, `next_review_date <= today` in Europe/Istanbul), `reviewQueueCount`
  (due items, counted once — fixes the double count), `examTrend` (latest and previous exam total net),
  `activeInsight` (first `aktif` insight by severity then recency), `disciplineScore` and `streak` (the same formulas as
  `src/domain/discipline.ts` and `src/domain/report.ts`, moved or shared — no second implementation that can drift).
- **Freshness (§R7):** every response carries `projectionVersion`, `asOf`, and per-source `{ watermark, streamState }`;
  a source whose stream is `WARMING` marks its tiles `warming` instead of guessing (§R5.1).
- **Route:** read-api gains its FIRST HTTP surface: `GET /v1/internal/learner-home?userId=` for caller `core` (the
  BFF) via service auth, a small server (health + this route only), its own worker-independent process
  (`npm run serve -w @kpss/read-api`). The scope fence is evolved by exact files (one server file, one route file).
- **BFF client:** `src/lib/api-edge/read-api-client.ts` (same pattern as the other edge clients; lineage headers).
- **preparation_id:** the read model is keyed by `(user_id, preparation_id)` (§R5.2); the preparation is resolved once
  per learner via the existing W4-D baseline client and cached in L4 (`learner_home_preparations`), refreshed on
  bootstrap.

### W4-O decisions

Recorded 2026-11-11 from the W4-O review (three confirmed findings, each fixed with a test that fails without the fix).

- **D1 — Preparation-scope repair is a runner duty, not a migration backfill.** The scope can only come from the
  Preparation owner (never derived), so a SQL backfill cannot fill it. The runtime adds a sixth bootstrap target,
  `learner_home.preparation_scope` (`PREPARATION_SCOPE_REPAIR_DUTY`). Its work list is `listLearnersMissingPreparationScope`
  (read model): learners of the projection version with at least one `baseline_attached` checkpoint, no
  `learner_home_preparations` row and no fence row, oldest first, bounded, with the same exclusion list as every other
  target. Each listed learner is re-resolved through the SAME precondition resolver as the bootstrap, so the scope is
  still written only by the composition root's baseline port. `ready` means the duty is done. `ineligible`,
  `no_baseline` and `failed` are backed off by the runner's capped exponential backoff (at most one owner call per learner
  every 30 minutes for a learner that stays unresolvable). This covers learners attached by the W4-I..W4-N runtime
  before the cache existed, and any later loss of the row. The runner's target type is widened to a structural
  `BootstrapDutyOutcome` (`status`, optional `code`); every W4-J orchestration result already satisfies it.
- **D2 — One task order for a program day: `sort_order, id`.** A carried task keeps its source task's `sort_order`, and
  the uniqueness index exempts carried rows, so ties are normal after a daily close. The Planner owner's day reads
  (`getProgramDay`, `getProgramDayByDate`, which feeds `getToday` and so the fan-out's `todayTasks`) now order by
  `sort_order ASC, id ASC`. That is the read model's tie-break and the order the planner producer already uses for carry
  selection. The in-memory repository matches it. No `sort_order` renumbering: carried rows keep their source's
  position by design. The equivalence fixture now carries day 10's pending tasks onto today and asserts at least one tie.
- **D3 — The read server never migrates.** `server-index.ts` no longer runs `runReadApiMigrations`. The worker (which
  migrates at its own start) or `npm run db:migrate` owns the L4 schema. `/health/ready` adds a read-only catalog check
  (`missingReadServerSchemaTables` over `READ_SERVER_SCHEMA_TABLES`) and answers 503 `read-api schema not migrated` until
  the read model's tables exist. A passing check is remembered, and a failing one is re-checked. So the server can still
  start before or after the worker, and it never takes a DDL or advisory lock that competes with the worker. The scope
  fence pins this: the server entry imports no migration module, and the entry and both server files spell no migration
  runner and no DDL. A bite test checks that the guard catches the former `await runReadApiMigrations(sql);` line.
- **D4 — Re-bounded CHECK constraints are replaced only when they differ.** Sections G and H (W4-L D1/D5) used to run
  `DROP CONSTRAINT IF EXISTS … ADD CONSTRAINT …` on every run. That took ACCESS EXCLUSIVE on worker-written tables and
  re-validated every row. `CONVERGED_CHECKS` now records each constraint with its catalog rendering
  (`pg_get_constraintdef`), and the replacement runs only when the constraint is absent or its definition differs (an
  older bound, or `NOT VALID`). A converged re-run issues no `ALTER TABLE`. Residual, accepted: the runner's own
  start-up migration still runs `CREATE INDEX IF NOT EXISTS`, which briefly takes a SHARE lock on the indexed tables. It
  runs once, in the only writer, before its loop.

## W4-P — Comparison mode (§M14 step 2)

For every dashboard load the BFF computes the fan-out value (as today) AND, in the background (never delaying the
page), fetches the read model; it compares tile by tile and emits structured mismatch logs with tile name, field and
mismatch class only — never a user id, task title or other business value. A per-tile mismatch counter is exposed for
the rollout decision. Controlled by `LEARNER_HOME_COMPARE` (off | sample:N% | on); default `on` in development.

## W4-Q — Per-tile routing flags (§M14 step 3)

`LEARNER_HOME_TILES` (comma list of tiles served from the read model; default none). A tile served from the read
model falls back to its fan-out value when the read model is unavailable or the tile is `warming`. Rollback = remove
the tile from the list. Tests prove both paths for every tile.

## W4-R — Causal read-your-writes (§R6)

The command routes that change dashboard inputs (task status, rest day, study session create/update/delete, exam
create/update/delete, review recorded, insight read/archive) return `{ stream, streamSequence }` of the event they
committed. The BFF keeps a per-session causal high-water (signed, httpOnly cookie, bounded size) and passes it to the
read route; read-api reports, per source, whether its applied watermark covers the high-water. When it does not, the
BFF serves that tile from the command's mini-view or one selective authoritative fallback (never a full fan-out), and
never blocks the command or the page.

## W4-S — Cutover (§M14 step 5)

All tiles default to the read model; fan-out remains only as the selective authoritative fallback of W4-Q/W4-R. The
default flip is a configuration change with the same rollback. Cutover in a real environment stays behind
`EXTERNAL_CERTIFIED(4)` (`DEFERRED_EXTERNAL_GATES.md`); locally it is exercised end to end.

## W4-T — Projection rebuild workflow (§R10, §J15)

`RebuildProjection` owned by read-api: create `v_next` (projection version + 1) tables; per source, snapshot every
known learner (the learner roster = union of the sources' learners known to L4 plus an owner roster query where one
exists) and record that source's watermark; attach each source's tail from its own watermark; validate `v_next`
against `v_current` (counts + sampled comparison); atomically switch the read pointer (`projection_pointer` row);
retire `v_current` only after the switch is confirmed. Resumable, cancellable before the switch, step-level
retryable, status visible; a rebuild never writes to a source domain.

## Wave 4 DEV_READY

Every gate green with counts; an end-to-end local proof (all owners + relays + read-api worker + read route + BFF with
all tiles served from the read model, compare mode showing zero mismatches on a deterministic fixture learner); the
closure record like Wave 1's (`535f7a3`), explicitly not `EXTERNAL_CERTIFIED`.
