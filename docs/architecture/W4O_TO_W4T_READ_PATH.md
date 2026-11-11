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
