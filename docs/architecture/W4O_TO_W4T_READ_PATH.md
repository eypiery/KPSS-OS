# W4-O … W4-T — From projection to dashboard: read model, comparison, rollout, RYW, cutover, rebuild

Status: 2026-11-11, implementation spec for the last Wave 4 slices of `WAVE4_REMAINING_PLAN.md`
(`MIGRATION_ROADMAP.md` §M14 steps 2–5 and §J15; `PLATFORM_ARCHITECTURE.md` §R5–§R7, §R10, §J15). It adds no rule.
W4-O … W4-S are implemented locally (W4-P … W4-S not yet committed); each slice records its decisions below. W4-T is
open.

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

## W4-P — Comparison mode (§M14 step 2) — done

For every dashboard load the BFF computes the fan-out value (as today) AND, in the background (never delaying the
page), fetches the read model; it compares tile by tile and emits structured mismatch logs with tile name, field and
mismatch class only — never a user id, task title or other business value. A per-tile mismatch counter is exposed for
the rollout decision. Controlled by `LEARNER_HOME_COMPARE` (off | sample:N% | on); default `on` in development.

### W4-P decisions

- **P1 — Flag grammar.** `off`, `on`, `sample:N` (0–100, optional `%`; `sample:0` = off, `sample:100` = on). Unset or
  empty: `on` only when `NODE_ENV=development` (production builds and tests: `off`). An unparseable value is `off`
  (a typo never switches comparison on) and is reported once per process by flag name only, never by value.
- **P2 — Started from `getDashboardCore`, never awaited.** The comparison is its own promise, started once per load
  during render (the read-api client reads request headers, which are not available inside `after()`); Next's
  `after()` only keeps it alive past the response. A test proves a read model that never answers does not delay the
  page.
- **P3 — Compared in the dashboard's shape, with a bounded allowlist.** The four documented W4-O differences are
  classed `allowed`, never `mismatch`, and only within strict bounds: review queue (read model < fan-out ≤ 2 × read
  model), exam net (fan-out rounded to 2 decimals equals the read model), streak (fan-out `null`, read model a number),
  at-risk label (rendered from `topicId` by the same `renderAtRiskLabel` the fan-out uses, then it must match exactly).
  Mismatch classes: `presence`, `length`, `membership`, `order`, `value`. A read model computed for another day than
  the fan-out skips the load (`skippedDayBoundary`); a tile behind the session's causal highwater (W4-R) counts as
  `warming`, never as a mismatch. A tile whose FAN-OUT owner read failed is `fanOutUnavailable`, never a mismatch (P5).
- **P4 — Counters in process.** Per tile: samples, matches, allowed, mismatches, warming, unavailable, fanOutUnavailable (P5); per run:
  started, completed, skippedDayBoundary, failed (`getLearnerHomeCompareCounters()`). Log lines carry only tile,
  field path (`todayTasks[].status`) and class; tests assert that no digit and no fixture id, title or date appears.
- **P5 — Fan-out outages are not read-model defects (review finding, 2026-11-11).** The fan-out reports which tiles it
  could not read (`LearnerHomeFanOutTiles.unavailable`): the whole core bundle on its catch path or without a token,
  `atRiskTopics` and `reviewQueueCount` when Progress's due read answers `null`, `examTrend` when the exams read answers
  `null`, `programStart` when the overview read throws. Those tiles get the outcome `fanOutUnavailable` (own counter, own
  log event `learner_home.compare.fan_out_unavailable` with the tile name only) instead of `mismatch` or the streak
  allowance; the read model's own `unavailable` / `warming` still wins. The page values are unchanged. Residual:
  `listActiveInsights` and `getDailyActivity` turn a failure into `[]` inside the edge client, so an insight or
  week-activity outage still looks like empty data.

## W4-Q — Per-tile routing flags (§M14 step 3) — done

`LEARNER_HOME_TILES` (comma list of tiles served from the read model; default none until W4-S made the default every
tile). A tile served from the read model falls back to its fan-out value when the read model is unavailable or the
tile is `warming`. Rollback = remove the tile from the list. Tests prove both paths for every tile.

### W4-Q decisions

- **Q1 — Grammar.** Comma list, trimmed, case-insensitive, de-duplicated, kept in schema order. Unknown names are
  ignored and counted, and reported once by flag name only.
- **Q2 — Read model first, fan-out only when needed.** For a group with at least one routed tile the read model is
  fetched once per request; the group's fan-out runs only when some tile of the group is not served from it (unlisted,
  unavailable, throwing client, warming). The core bundle (`todayTasks`, `atRiskTopics`, `weekSummary`,
  `disciplineScore`, `streak`) is one group: its owner reads are skipped only when all five come from the read model.
  Cost accepted: when read-api is slow a routed load can wait up to the client's 3-second timeout before it falls
  back.
- **Q3 — Unlisted tiles are untouched.** No read-model fetch for them; `dashboard-data.ts` keeps its exported names
  and types, and its consumers (dashboard page, app shell, `tekrarlar/data.ts`, `gunluk/data.ts`, the exam analysis
  page) are unchanged. Routing counters per tile: `readModel`, `fallbackUnavailable`, `fallbackWarming`,
  `fallbackBehind` (W4-R) (`getLearnerHomeRoutingCounters()`).
- **Q4 — Local wiring.** `docker-compose.services.yml` gains `read-api-db`, `read-api-server` (port 3010) and an
  opt-in `read-api-worker` profile; the core-runtime boundary script blocks the read-api client, its URL and its secret
  from client components. `.env.example` documents the read-path variables; it matches the `.env*` ignore rule, so it
  needs `git add -f` or a `!.env.example` rule to be committed.

## W4-R — Causal read-your-writes (§R6) — done

The command routes that change dashboard inputs (task status, rest day, task append, study session
create/update/delete, exam create/update/delete, review recorded, wrong-answer create/delete, topic completion, insight
read/archive) return `{ stream, streamSequence }` of the event they committed. The BFF keeps a per-session causal
high-water (one signed, httpOnly, bounded cookie per source) and passes it to the
read route; read-api reports, per source, whether its applied watermark covers the high-water. When it does not, the
BFF serves that tile from the command's mini-view or one selective authoritative fallback (never a full fan-out), and
never blocks the command or the page.

### W4-R decisions

- **R1 — Token = `{ stream, streamSequence }`, additive.** `stream` is the read-api source name (`planner.days`,
  `progress.study_sessions`, `progress.review_items`, `assessment.exams`, `analytics.insights`); the per-learner stream
  is the acting learner; `streamSequence` is the `aggregateVersion` of the last event the transaction committed. A
  command that emits nothing (status unchanged, insight already read, refused write) returns no token. Owners record
  through a per-request recorder passed in the existing mutation options; the emitters are unchanged. The
  parity-locked neutral types and the JSON schemas are not changed: the field is an extension not yet in the neutral
  schema.
- **R2 — Selective authoritative fallback, no mini-view.** A ready tile whose source is not covered is a new gap reason
  `behind` and uses its group's fallback, read at most once per request; no full fan-out, no retry, no waiting. A
  behind core tile still runs the whole core bundle once, as in W4-Q; splitting it per tile would need a
  `dashboard-data.ts` refactor and was not taken.
- **R3 — Coverage on the read route.** Optional strict `causal` query (`planner.days:12,progress.review_items:4`); the
  response adds `causalCoverage` (`covered = watermark >= highwater`) from the same snapshot. Malformed input is a 400
  that echoes nothing; auth runs first; the tiles never change and the route never waits. The BFF treats a missing or
  malformed coverage report as behind (fail safe).
- **R4 — The highwater cookies.** One httpOnly cookie PER SOURCE (`kpss_causal_hw_<source>`, a fixed name for each of
  the five known sources, so at most five cookies; an unknown source name is never written or read), `SameSite=Lax`,
  `Secure` in production, each value at most 160 characters and holding exactly one `source:sequence` entry, 1-hour
  TTL, HMAC-SHA256 signed and bound to the learner (whose id is never written into it) AND to the cookie's source;
  tampered, foreign, swapped (another source's value under this name), expired or oversized values read as no entry
  for that source only, and nothing throws. Reading merges the per-source cookies (per source the max); recording
  rewrites only the cookie of the command's source. The earlier single cookie (`kpss_causal_hw`, all sources in one
  value, at most 512 characters) is still read and merged, folded into each source as it is written, and expired once
  every one of its entries is covered by a per-source cookie (immediately when it is invalid); otherwise it ends at its
  TTL. Key `CAUSAL_HIGHWATER_SECRET` (at least 32 characters); a fixed local placeholder outside production; missing in
  production turns the mechanism off (one warning naming the variable). All 14 BFF actions record the validated token
  after the command commits (createExam records two: the exam and its follow-up task append); results sent to the
  browser are unchanged.
- **R5 — Review findings (2026-11-11).** (a) Wrong-answer delete removes the wrong answer's review items, which feed
  `atRiskTopics` and `reviewQueueCount`: `DELETE /v1/wrong-answers/:id` now reports the caller's OWN last
  `review.item.changed` tombstone (`progress.review_items`; never a foreign owner's tombstone, nothing when no item was
  removed) and the action records it. (b) createExam's follow-up
  `POST /v1/planner/tasks/append` inserts today's `deneme_analizi` task: the route now reports its `planner.days`
  position (a dedupe hit emits and reports nothing) and createExam records it after the exam's token. (c) A LISTED
  `reviewQueueCount` that falls back (unavailable, warming, behind) uses the read model's meaning: each due item once
  (Progress `dueTodayCount` for the Istanbul day), never the fan-out's double count, so the count no longer rises right
  after the learner's own review. The double-counting fan-out stays for the unlisted rollback path and the comparison
  side. (d) The edge clients that hand the position through a callback (exams update/delete, insight read/archive,
  wrong-answer delete) are tested with a stub fetch: only a validated token of a successful command calls back.
- **R6 — Follow-up (2026-11-11).** (a) Wrong-answer create and topic completion create a review item due on the UTC
  date + 1, which between 00:00 and 03:00 Istanbul is already Istanbul's today: `POST /v1/wrong-answers` and
  `POST /v1/progress/topics/:topicId/complete` now report the caller's `review.item.changed` of the created item
  (`progress.review_items`; a completion whose item was already active emits and reports nothing). The edge clients
  validate it and hand it over through a callback (the returned body never carries it) and the two actions record it.
  (b) The highwater moved from one cookie to one cookie per source (R4), so two tabs writing DIFFERENT sources at the
  same moment no longer overwrite each other.
- **Known limits.** The study-session action's follow-up planner reconcile emits `planner.days` events without
  reporting a position, so a task completed through that path can show stale until the projection catches up. Covered
  entries leave the cookie only at TTL expiry (until then each load still asks read-api for coverage). Whether Next 15
  shows a cookie set in a server action to the re-render of the same request is not verified; if it does not,
  read-your-writes starts with the next load. Concurrent SAME-source writes from two tabs (accepted, pinned by a
  test): recording is read-merge-write on that source's cookie as the request came with it and the browser keeps the
  last `Set-Cookie` of that name, so when two tabs write the same source at the same moment the higher sequence can be
  lost and that tile can show the projection until it catches up. Writes on different sources touch different cookies
  and are not affected; one tab is safe because Next queues its server actions. Cookies allow no server-side merge
  across in-flight responses.

## W4-S — Cutover (§M14 step 5) — done locally

All tiles default to the read model; fan-out remains only as the selective authoritative fallback of W4-Q/W4-R. The
default flip is a configuration change with the same rollback. Cutover in a real environment stays behind
`EXTERNAL_CERTIFIED(4)` (`DEFERRED_EXTERNAL_GATES.md`); locally it is exercised end to end.

### W4-S decisions

- **S1 — Unset vs set.** `LEARNER_HOME_TILES` UNSET = all nine tiles (`LEARNER_HOME_TILES_DEFAULT` in
  `src/lib/learner-home/flags.ts`). SET (to anything, the empty string included) = exactly the listed known tiles. So
  the rollback is a configuration change with no code change: `LEARNER_HOME_TILES=` (empty) restores the full
  pre-cutover fan-out (the read model is not even fetched); `LEARNER_HOME_TILES=todayTasks,streak` keeps only those two
  on the read model. The flag is read per request, so a changed environment takes effect on the next load.
- **S2 — Fail safe towards the fan-out.** A list of only unknown names (`all`, `*`, a typo) serves no tile, never the
  all-tiles default, and is reported once by flag name only. There is deliberately no `all` keyword: "all" is the
  absence of the variable.
- **S3 — Fallbacks unchanged.** Under the default every tile still falls back per W4-Q (unavailable, throwing client,
  warming) and W4-R (behind); one warming source brings back only its own group's fan-out (for example
  `assessment.exams` warming: only `listExams` runs).
- **S4 — Compare stays available.** `LEARNER_HOME_COMPARE` is independent of the cutover (still `on` in development,
  `off` elsewhere unless set); under the default it computes the fan-out in the background while the page serves the
  read model.
- **S5 — The W4-O proof stays a fan-out proof.** `src/test/w4o-learner-home-equivalence.test.ts` pins
  `LEARNER_HOME_TILES=` for its fan-out side, then unsets it and proves the same dashboard getters serve every tile from
  the real read route through the real BFF client (the review-queue double-count fix makes the switch observable), and
  that `LEARNER_HOME_TILES=` switches back. The W4-P/W4-Q dashboard cases likewise start from the explicit empty value,
  so each still proves its pre-cutover behaviour.
- **S6 — Configuration surfaces.** `.env.example` keeps the line commented out (copying `LEARNER_HOME_TILES=` would be
  the rollback); compose sets no BFF flag.
- **Open (Wave 4 DEV_READY, not W4-S):** a run on the live local stack (owners + relays + read-api worker + read
  server + `next dev`) with compare showing zero mismatches on a deterministic fixture learner.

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
