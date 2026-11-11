# @kpss/read-api — Read API & Operational Projections (W4-B substrate, W4-D/F/H source clients, W4-J bootstrap, W4-K runtime, W4-L Planner source, W4-M Assessment source, W4-N review-item and insight sources, W4-O read model, W4-T projection rebuild)

The Node capability **"Read API & Operational Projections"** (PLATFORM_ARCHITECTURE §R4) as a distinct
service, separate from `analytics-api` (the sealed Insights context), from Progress and from the BFF.

**Slice W4-B delivers only the source-agnostic _consumer-side reliability substrate_** that every real
operational projection needs before it may exist. It is **local, hermetic and non-authoritative**, proven
with a **test-only** projector. It is a library: there is **no HTTP server, no worker loop, no process
entrypoint and no production subscription** here.

**Slices W4-D, W4-F and W4-H add three outbound capabilities**: a stateless client of the Spring Preparation
owner's migrated-baseline resolution (W4-D), a stateless, **one-page-per-call** client of the Progress
owner's study-session snapshot (W4-F), and a stateless client of the Spring Account owner's
materialization-eligibility query (W4-H), all under `src/sources/` (below). They only _ask and classify_
and write no L4 state.

**Slice W4-J** composes them, through structural ports, into the per-learner historical bootstrap
(`src/bootstrap/`): preconditions → every snapshot page at one watermark → one all-or-nothing L4 attach.

**Slice W4-K adds the runtime** (`src/runtime/`, `src/runner-index.ts`, below): the first and only place the
real backbone, the L4 store, the `study.session.changed` v1 source and the three owner clients are wired
together, run as a dedicated worker process.

**Slice W4-L binds the second ordered source**: the Planner `planner.day.changed` v1 stream, its one-page snapshot
client, its L4 rows and its historical bootstrap, composed beside the study sessions in the same runtime (below).

**Slice W4-M binds the third ordered source**: the Assessment `assessment.exam.changed` v1 stream (practice exams), its
one-page snapshot client, its L4 rows and its historical bootstrap, composed beside the other two (below).

**Slice W4-N binds the fourth and fifth ordered sources**: the Progress `review.item.changed` v1 stream (spaced-repetition
review items, a second aggregate of the Progress owner) and the Analytics `insight.changed` v1 stream (the insight strip),
each with its one-page snapshot client, L4 rows and historical bootstrap, composed beside the other three (below).

**Slice W4-O adds the LearnerHome read model and the FIRST inbound HTTP surface** (`src/projection/learner-home-read-model.ts`,
`src/server/`, `src/server-index.ts`, below): the dashboard tiles composed from the five sources' L4 rows, served to the BFF
(caller `core`) by a separate read-server process.

**Slice W4-T adds the projection rebuild** (`src/rebuild/projection-rebuild.ts`, `src/projection/projection-pointer.ts`,
`src/projection/projection-versions.ts`, `src/rebuild-index.ts`, below): `RebuildProjection` builds `v_next` beside the served
version source by source, dual-applies the live tails, validates, cuts the read pointer over atomically and retires `v_old`
as a separate step.

## The runtime (W4-K)

```bash
npm run runner --workspace @kpss/read-api   # a dedicated worker process; SIGTERM / SIGINT stop it gracefully
```

- **Composition root** (`src/runtime/composition.ts`): the ONLY file outside `src/sources/` and the barrel that
  wires the owner clients; configured explicitly from the fail-closed resolvers in `config.ts`.
- **Source** (`src/projection/study-session-source.ts`): Progress `study.session.changed` v1, one ordered stream
  per learner, `SNAPSHOT_REQUIRED` — a learner's first event buffers (stream `WARMING`) until the baseline exists.
- **Runner** (`src/runtime/projection-runner.ts`): one bounded backbone pass at a time (apply in L4, ack after
  commit); at most every `bootstrapIntervalMs` a bootstrap sweep over a bounded batch of `WARMING` learners
  (`src/runtime/warming-learners.ts`) runs the W4-J orchestrator, after which the buffered tail drains in order.
  A learner whose bootstrap did not attach (ineligible, no baseline, owner unavailable) backs off exponentially
  with a cap, so it neither starves the others nor is hammered. Idle and failure waits are bounded and abort at once.
- The event-backbone schema is owned and migrated by its producer (Progress), never by this worker.
- Proven end to end in `src/__tests__/runtime-end-to-end.test.ts` (backbone event → `WARMING` → bootstrap over
  HTTP against stand-in owners → baseline attached, tail drained → live).

## The Planner source (W4-L)

Spec: `docs/architecture/W4L_PLANNER_SOURCE.md` §4. The Planner is the second `SNAPSHOT_REQUIRED` ordered source; it
follows the Progress precedent file for file.

- **Snapshot client** (`src/sources/planner-snapshot-client.ts`): `planner.getDaySnapshot` v1 over
  `GET /v1/internal/planner/days/snapshot?userId=&cursor=&limit=`, ONE page per call, through the shared helper
  (fixed caller `read-api`, the Planner pair credential). Typed outcomes like the Progress client: `PAGE`,
  `SNAPSHOT_STALE` (409 + `CONFLICT` + detail), `INVALID_CURSOR` (400 + `BAD_REQUEST` + detail), `AUTH_CONFIG_FAILURE`,
  `INVALID_RESPONSE` (malformed, not the contract's strict page — closed day / task objects —, another learner on the
  page or on any day, more days than the limit, days not strictly ascending by date, untyped 400 / 409 / 404, other
  status) and `UNAVAILABLE`. The cursor is opaque; `limit` (1–100 days) is forwarded only when given. The response bound
  is **8 MiB** (W4-L D7): the helper's wider hard ceiling, which only this client may select (every other client stays
  under the 1 MiB ceiling). The bootstrap fetcher asks for **10 days per page**; a contract-worst-case 10-day page
  (100 tasks a day, 200-code-point 4-byte titles, 128-character keys) is pinned well under the bound, and an over-bound
  page fails closed.
- **L4 rows** (`src/db/migrate.ts`, append-only section F): `learner_home_planner_days` (PK `projection_version`,
  `user_id`, `program_day_id`) and `learner_home_planner_tasks` (PK `projection_version`, `user_id`, `task_id`), with
  CHECKs mirroring the closed contract domain (title 1–200 code points, keys ≤ 128 — section H converges the interim
  64); both are registered in `L4_TABLE_INVENTORY` and purged by user id. The gap buffer / quarantine envelope bound is
  262 144 bytes (section G, W4-L D1 as amended).
- **Projector** (`src/projection/planner-day-projector.ts`): each event carries the day's COMPLETE state, so it upserts
  the day row and replaces that day's tasks in the engine's transaction (a task id held by another day is re-homed).
  An invalid envelope, an owner / sequence / event-id mismatch or a duplicate task id is poison.
- **Snapshot attach** (`src/projection/planner-day-snapshot.ts`): replace-at-watermark of the learner's whole planner
  state through the generic `attachSnapshotAtWatermark` (same rows as the projector writes).
- **Binding** (`src/projection/planner-days-source.ts`): source `planner.days`, `planner.day.changed` major 1,
  `PRODUCER_SEQUENCE`, `SNAPSHOT_REQUIRED`, stream = `aggregateId`, owner = `payload.userId`.
- **Bootstrap**: the paged traversal is ONE core (`src/bootstrap/paged-snapshot-fetcher.ts`) with a Progress adapter
  (unchanged public surface) and a Planner adapter (`planner-snapshot-fetcher.ts`); the attacher core is generic with a
  study-session and a planner binding (`planner-snapshot-attacher.ts`); the orchestrator is one per-source component
  (`source-bootstrap-orchestrator.ts`) that the study-session orchestrator now delegates to. Both sources share the one
  precondition resolver (Account eligibility, then the Preparation baseline gate).
- **Runtime**: the composition root binds BOTH sources into the one backbone pass and exposes one bootstrap target per
  source (`runtime.bootstrapTargets`). The runner takes `bootstrapTargets: [{ source, listWarmingLearners,
  bootstrapLearner }]`; each sweep lists every source's `WARMING` learners, interleaves them (the leading source rotates
  per sweep, so a slow source cannot spend every budget), and backs off per **source + learner**. A source whose listing
  throws is skipped for that sweep only. `projectionStats()` adds `bySource` (keyed by the source name; counts only).
- The end-to-end test drives a `planner.day.changed` event and a stand-in Planner owner (the §2.2 route, paginated)
  through buffering, bootstrap and live application next to the study sessions, also through the runner loop.

## The Assessment source (W4-M)

Spec: `docs/architecture/W4M_ASSESSMENT_SOURCE.md` §4. The practice exams of `services/exams-api` are the third
`SNAPSHOT_REQUIRED` ordered source; they follow the Planner precedent file for file.

- **Snapshot client** (`src/sources/exams-snapshot-client.ts`): `assessment.getExamSnapshot` v1 over
  `GET /v1/internal/exams/snapshot?userId=&cursor=&limit=`, ONE page per call, through the shared helper (fixed caller
  `read-api`, the Exams pair credential). Typed outcomes like the Planner client: `PAGE`, `SNAPSHOT_STALE` (409 +
  `CONFLICT` + detail), `INVALID_CURSOR` (400 + `BAD_REQUEST` + detail), `AUTH_CONFIG_FAILURE`, `INVALID_RESPONSE`
  (malformed, not the contract's strict page — live exams only, closed exam / subject-result objects, ordered unique
  results, exact two-decimal `net` —, another learner on the page or on any exam, more exams than the limit, exams not
  strictly in snapshot order `date` DESC, `createdAt` DESC compared as an instant, `examId` ASC; untyped 400 / 409 /
  404, other status) and `UNAVAILABLE`. The cursor is opaque; `limit` (1–100 exams) is forwarded only when given. The
  response bound is the helper's wider **8 MiB** ceiling, which only this client and the Planner client may select. The
  bootstrap fetcher asks for **50 exams per page** (spec §4.1); a contract-worst-case 50-exam page (64 results each,
  128 four-byte code points per subject id, JSON-escaped, ≈ 5.2 MB) is pinned under the bound, and an over-bound page
  fails closed.
- **L4 rows** (`src/db/migrate.ts`, append-only section I): `learner_home_exams` (PK `projection_version`, `user_id`,
  `exam_id`; `exam_date`, `exam_created_at` = the owner's `createdAt`, `exam_type`, `total_questions`) and
  `learner_home_exam_subject_results` (PK `projection_version`, `user_id`, `exam_id`, `subject_id`; `subject_id` in the
  `"C"` collation so the key order is the contract's code-point order; counts, `net` NUMERIC(5,2)). The CHECKs mirror
  the closed live state (4 exam types, `totalQuestions` 1–32767, subject id 1–128 code points, counts 0–32767, `net`
  −999.99..999.99). No free text (name / publisher / note stay with the owner) and no topic results. Both tables are in
  `L4_TABLE_INVENTORY` and purged by user id.
- **Projector** (`src/projection/assessment-exam-projector.ts`): a live state upserts the exam row and replaces its
  subject results (`net` written from the number's decimal text); a tombstone deletes the exam and its results (a
  no-op for an exam the store does not hold). An invalid envelope, an owner / sequence / event-id mismatch, or a year-0000
  date / createdAt (valid wire text with no SQL value; no owner can produce one) is poison.
- **Snapshot attach** (`src/projection/assessment-exam-snapshot.ts`): replace-at-watermark of the learner's whole exam
  state (live exams only — a deleted exam is simply absent) through the generic `attachSnapshotAtWatermark`.
- **Binding** (`src/projection/assessment-exams-source.ts`): source `assessment.exams`, `assessment.exam.changed`
  major 1, `PRODUCER_SEQUENCE`, `SNAPSHOT_REQUIRED`, stream = `aggregateId`, owner = `payload.userId`.
- **Bootstrap**: an Exams adapter (`exams-snapshot-fetcher.ts`) on the one paged-snapshot core, an exams binding of the
  generic attacher (`exams-snapshot-attacher.ts`) and the per-source orchestrator, sharing the one precondition resolver.
- **Runtime**: the composition root binds all THREE sources into the one backbone pass and exposes three bootstrap
  targets (`runtime.examsOrchestrator` for the exams bootstrap); `projectionStats().bySource` has three entries.
- The end-to-end test drives `assessment.exam.changed` events (a tombstone included) and a stand-in Exams owner (the
  §2.2 route, paginated, snapshot order) through buffering, bootstrap and live application next to the other two
  sources, also through the runner loop with all three targets.

## The review-item and insight sources (W4-N)

Spec: `docs/architecture/W4N_REMAINING_TILE_SOURCES.md` §3. Both are `SNAPSHOT_REQUIRED` ordered sources that follow the
W4-M precedent file for file.

- **Snapshot clients**:
  - `src/sources/review-item-snapshot-client.ts`: `progress.getReviewItemSnapshot` v1 over
    `GET /v1/internal/progress/review-items/snapshot?userId=&cursor=&limit=` — a **second route of the SAME Progress
    destination**, so it is configured from the Progress settings (`PROGRESS_API_BASE_URL`, `READ_API_PROGRESS_SERVICE_SECRET`)
    and adds no variable; it is still its own client, never composed with the study-session one. Live items only, page
    order `nextReviewDate` ASC then `reviewItemId` ASC, `limit` 1–200. Response bound: the helper's **default 1 MiB**
    ceiling (a contract-worst-case 200-item page with escaped astral strings, ≈ 0.5 MB, is pinned under it).
  - `src/sources/insights-snapshot-client.ts`: `analytics.getInsightSnapshot` v1 over
    `GET /v1/internal/insights/snapshot?userId=&cursor=&limit=` (the Analytics pair credential). Every insight (all
    statuses), page order `createdAt` DESC (compared as an instant) then `insightId` ASC, `limit` 1–100. The pages carry the
    strip's display text (title ≤ 200, body ≤ 2 000 code points), so the response bound is the helper's wider **8 MiB**
    ceiling — now selectable by exactly three clients (Planner, Exams, insights); a contract-worst-case 100-insight page
    (≈ 3 MB escaped) is pinned between 1 MiB and the bound.
  - Typed outcomes as the other snapshot clients: `PAGE`, `SNAPSHOT_STALE` (409 + `CONFLICT` + detail), `INVALID_CURSOR`
    (400 + `BAD_REQUEST` + detail), `AUTH_CONFIG_FAILURE`, `INVALID_RESPONSE` (malformed, not the contract's strict page,
    another learner on the page or on any item, more items than the limit, not strictly in snapshot order, untyped 400 /
    409 / 404, other status) and `UNAVAILABLE`. Cursors are opaque.
- **L4 rows** (`src/db/migrate.ts`, append-only sections J and K):
  - `learner_home_review_items` (PK `projection_version`, `user_id`, `review_item_id`; `ref_type`, `topic_id`,
    `wrong_answer_id`, `current_step`, `next_review_date`, `status`, `lapse_count`; index on
    `(projection_version, user_id, next_review_date, review_item_id)` for the due queue). CHECKs = the contract:
    `ref_type` / `status` bounded strings of 1–24 code points (NOT closed enums — an owner value the dashboard does not
    know is kept), `topic_id` NULL or ≤ 128 (empty allowed), step ∈ {1, 3, 7, 14, 30}, lapses 0–32767.
  - `learner_home_insights` (PK `projection_version`, `user_id`, `insight_id`; `insight_type`, `severity`, `status`,
    `title`, `body`, `subject_id`, `topic_id`, `insight_created_at` = the owner's `createdAt`; index on
    `(projection_version, user_id, insight_created_at DESC, insight_id)`). CHECKs = the contract: the three closed enums,
    title 1–200, body 1–2 000, keys NULL or ≤ 128.
  - Both are in `L4_TABLE_INVENTORY` and purged by user id (`fenceAndPurgeUser`).
- **Projectors**: `progress-review-item-projector.ts` (a live state upserts the item; a tombstone deletes it, a no-op for
  an item the store does not hold) and `analytics-insight-projector.ts` (a live state upserts the insight; a tombstone —
  W4-N §6, an insights import removed it — deletes it, a no-op for an insight the store does not hold; account deletion
  is the purge). An invalid envelope, an owner / sequence / event-id mismatch, or a contract-valid value
  with no SQL form (a year-0000 date / timestamp, a string holding U+0000 — no owner column can hold either) is poison.
- **Snapshot attach**: `progress-review-item-snapshot.ts` / `analytics-insight-snapshot.ts` — replace-at-watermark of the
  learner's whole state through the generic `attachSnapshotAtWatermark`, written by the projectors' own upserts.
- **Bindings**: `progress-review-items-source.ts` (source `progress.review_items`, `review.item.changed` major 1) and
  `analytics-insights-source.ts` (source `analytics.insights`, `insight.changed` major 1); both `PRODUCER_SEQUENCE`,
  `SNAPSHOT_REQUIRED`, stream = `aggregateId`, owner = `payload.userId`. The review-item stream of a learner is separate from
  the same learner's study-session stream (its own checkpoint key).
- **Bootstrap**: adapters on the one paged-snapshot core (`review-item-snapshot-fetcher.ts`, **200** items per page — the
  contract maximum; `insights-snapshot-fetcher.ts`, **50** insights per page), bindings of the generic attacher
  (`review-item-snapshot-attacher.ts`, `insights-snapshot-attacher.ts`) and the per-source orchestrator, sharing the one
  precondition resolver.
- **Runtime**: the composition root binds all FIVE sources into the one backbone pass and exposes five bootstrap targets
  (`runtime.reviewItemsOrchestrator`, `runtime.insightsOrchestrator`); `projectionStats().bySource` has five entries.
- The end-to-end test drives both event types (a review-item tombstone included) against the Progress stand-in's second
  route and an Analytics stand-in, through buffering, bootstrap and live application next to the other three sources, also
  through the runner loop with all five targets.

## What it is

| Piece | Where | Responsibility |
|---|---|---|
| Own L4 store | `src/db/migrate.ts` | Four tables of separate responsibility in the capability's **own** PostgreSQL database (`READ_API_DATABASE_URL`, zero fallback), the LearnerHome rows (W4-I … W4-O) and the three W4-T rebuild tables. A durable operational store — not a cache. |
| Checkpoints | `projection_checkpoints` | One row per `(projection_name, projection_version, source_name, source_stream)`: applied watermark, highest seen, `WARMING / LIVE / GAP / QUARANTINED`, `last_applied_at`, `as_of`. |
| Gap buffer | `projection_gap_buffer` | Durable buffer of ordered events that arrived ahead of the next expected sequence (or before a baseline). Keyed by sequence. |
| Quarantine | `projection_quarantine` | Consumer-owned poison isolation + re-drive state. Unroutable poison keeps sanitized metadata only. |
| Fence | `projection_subject_fence` | **Local** anti-resurrection fence (_not_ the Account Lifecycle tombstone). |
| Apply engine | `src/projection/apply-engine.ts` | `applyOrderedEvent`, `attachSnapshotAtWatermark`, `quarantineUnroutableEvent`, `redriveQuarantinedEvent`. |
| Source binding | `src/projection/ordered-source.ts` | Declares an **ordered** source (producer-owned monotonic sequence). Anything else is `UNSUPPORTED_ORDERING_MODEL`. |
| Purge | `src/projection/subject-fence.ts` | `fenceAndPurgeUser` + the structural `L4_TABLE_INVENTORY`. |
| Read pointer (W4-T) | `src/projection/projection-pointer.ts` | `projection_pointer`: the version the read model and the runtime serve; one compare-and-set switch. |
| Version operations (W4-T) | `src/projection/projection-versions.ts` | The registry of version-keyed tables, the purge of one whole version, the per-source row-count comparison. |
| Rebuild (W4-T) | `src/rebuild/projection-rebuild.ts` | `createProjectionRebuild`: start / run / switch / cancel / retire / status / stats; `readLiveProjectionVersions` (the consume pass's targets). |
| Freshness | `src/projection/observability.ts` | `getProjectionStats` (low-cardinality) and `getStreamFreshness` (keyed). |
| Backbone adapter | `src/backbone/*` | `BackboneReader` (explicit subscription, receipts = transport acks only) and `consumeBatchOnce` (**ack strictly after the L4 commit**). |
| Source HTTP helper | `src/sources/http-source-client.ts` | The **only** place an owner is called from (the package's single `fetch`). Stage-1 workload headers via `@kpss/service-core`, per-attempt `AbortSignal.timeout`, bounded retry of transient failures only, byte-capped JSON read, lineage propagation, no redirect following. |
| Preparation client | `src/sources/preparation-baseline-client.ts` | `resolveMigratedBaseline(userId)` → one of six distinct results (below). Consumes `preparation.getMigratedBaselinePreparation` v1 through the strict runtime guard in `@kpss/contracts`. |
| Progress snapshot client | `src/sources/progress-snapshot-client.ts` | `fetchStudySessionSnapshotPage({ userId, cursor?, limit?, context? })` → **one** page outcome per call (below). Consumes `progress.getStudySessionSnapshot` v1 through the W4-A runtime guards in `@kpss/contracts`. |
| Account materialization client | `src/sources/account-materialization-client.ts` | `createMaterializationEligibilityClient(options)` returning `resolveMaterializationEligibility(userId, trace?)` → one of six distinct results (below). Consumes `account.getMaterializationEligibility` v1 through the strict runtime guard in `@kpss/contracts`. |

## The rules it enforces

- **Ordered streams only.** A source must carry a producer-owned monotonic sequence. There is **no
  generic consumer inbox**: `seq <= last_applied_sequence` is a duplicate, `seq == last + 1` is applied
  once, `seq > last + 1` is durably buffered and **never applied across the gap** (only that stream
  pauses). Correctness never comes from `published_at`, `event_id`, arrival or scan order.
- **One L4 transaction.** Fence check → checkpoint row lock → classification → projector effect (same
  transaction handle, in a savepoint with a bounded retry) → checkpoint/watermark advance → buffer drain
  commit or roll back together.
- **Ack after commit.** The backbone receipt is written only after the L4 transaction has committed.
  A crash before the commit redelivers; after the commit but before the ack it redelivers into a
  `DUPLICATE`; after a quarantine commit it redelivers into `ALREADY_QUARANTINED`.
- **Poison isolation.** A poisoned event blocks only its own stream (`QUARANTINED`, later events are
  buffered). An unroutable one is quarantined by event id without stream, user or payload and blocks
  nothing. No numeric retry bound is hard-coded: the caller passes a `RetryPolicy`.
- **Projection version from day one.** `(projection_name, projection_version)` is part of every
  identity, so `v_old` and `v_next` coexist.
- **Snapshot + tail.** `attachSnapshotAtWatermark` applies a caller-supplied baseline callback in the
  same transaction, sets `last_applied_sequence = W`, drops buffered events `<= W` and drains the tail.
  No snapshot is ever fetched here.
- **Purge.** `fenceAndPurgeUser` takes an exclusive per-user advisory guard (applies take the shared
  one), persists the fence, deletes the user's checkpoints / buffer / quarantine / registered
  projection data, and no late event can recreate any of it.

## The Preparation source client (W4-D)

`resolveMigratedBaseline(userId)` asks the Preparation owner (`GET /v1/internal/preparation/migrated-baseline?userId=`)
for the persisted migrated-baseline Preparation and returns **one of six results, never merged**:

| Result | When |
|---|---|
| `SUCCESS` | `200` whose body is the contract's response, whose `userId` echoes the request and whose `origin` is exactly `migration_baseline`. |
| `NO_BASELINE` | `404` carrying the owner's **typed** `NO_MIGRATED_BASELINE_PREPARATION` (category `NOT_FOUND`). Terminal. |
| `INTEGRITY_VIOLATION` | `409` carrying the **typed** `MIGRATION_BASELINE_INTEGRITY_VIOLATION` (category `CONFLICT`). Terminal; never "no baseline", never another Preparation. |
| `AUTH_CONFIG_FAILURE` | `401` / `403` — a credential or allowlist problem. Not retried. |
| `INVALID_RESPONSE` | Anything untrustworthy: malformed / oversized body, a payload that is not the contract, a wrong echo, **a `404` without the typed code (wrong URL / absent route — never "no baseline")**, any other status. Not retried, never repaired. |
| `UNAVAILABLE` | A network error, a timeout or a transient 5xx (`500/502/503/504`) on every configured attempt. |

It never asks for a selected / newest / oldest Preparation, never derives or caches the id, and never touches
the L4 store: the id exists only in the owner's answer and in the returned value. Outcomes are returned, not
thrown (only a non-UUID `userId` — a caller bug — throws). An optional observer receives bounded labels only
(`owner`, `operation`, `outcome`, `attempts`); never a learner id, Preparation id, query or credential.

Retry pacing is injected (`delay`); the default waits for nothing, because backoff policy belongs to whoever
composes a runner and this package ships no timer.

## The Progress snapshot source client (W4-F)

`fetchStudySessionSnapshotPage(...)` asks the Progress owner (`GET /v1/internal/progress/study-sessions/snapshot`,
authorized by Progress for caller `read-api` only) for **one page** of a learner's authoritative study sessions and
returns **one of six results, never merged**:

| Result | When |
|---|---|
| `PAGE` | `200` whose body is the contract's page (accepted runtime guard), echoes the requested learner, holds no more items than the page limit and lists them strictly ascending by `studySessionId`. `streamSequence` (the watermark W) is returned unchanged. An empty learner is a normal page (`items = []`, `nextCursor = null`) — there is no "no snapshot" state. |
| `SNAPSHOT_STALE` | Exactly Progress's typed combination: `409` + `CONFLICT` + detail code `SNAPSHOT_STALE`. **Returned to the caller; never retried, never restarted here.** |
| `INVALID_CURSOR` | Exactly `400` + `BAD_REQUEST` + detail code `INVALID_CURSOR`. Never retried; the cursor is never discarded or regenerated. |
| `AUTH_CONFIG_FAILURE` | `401` / `403` — a credential or allowlist configuration problem. Not retried. |
| `INVALID_RESPONSE` | Anything untrustworthy: a malformed or oversized body, a payload that is not the contract, a wrong echo, an order or page-size violation, **a `409` or `400` that is not the exact typed combination** (Progress's own validation `400`s carry no detail code), a `404` (route absent — not "no snapshot"), any other status. Not retried, never repaired. |
| `UNAVAILABLE` | A network error, a timeout or a transient 5xx (`500/502/503/504`) on every configured attempt. |

It is **stateless and one page per call**: no loop over pages, no stale restart, no cross-page watermark comparison
(that belongs to the orchestrator that will compose it — Progress owns cursor and snapshot consistency), no
Preparation involvement, no L4 access. The **cursor is opaque**: validated for the contract's string/length rule and
forwarded byte-for-byte, never decoded. `limit` is the contract's optional 1–200, forwarded only when supplied
(Progress applies its default of 200 otherwise). **The client never checks the learner's deletion fence** — that
belongs to the future orchestration / attach boundary (the L4 engine re-checks its local fence inside the attach
transaction; canon requires every backfill batch to also check the Account Lifecycle tombstone).

A default page can be larger than the shared 64 KiB response default (a worst-case contract-valid 200-item page is
about 88 KiB), so this client passes its **own** bound — `PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES` (128 KiB), derived from the
contract's maximum and pinned by a test — through the helper's `maxResponseBytes` option. The helper's default stays
64 KiB (the Preparation client keeps it) and every per-client bound stays under a hard 1 MiB ceiling in code; there is
no environment-driven cap.

## The Account materialization-eligibility source client (W4-H)

`createMaterializationEligibilityClient(options)` creates a stateless client whose
`resolveMaterializationEligibility(userId, trace?)` asks the Account owner
(`GET /v1/internal/account-lifecycle/materialization-eligibility?userId=`, authorized by the platform
for caller `read-api` only) whether a learner may currently be materialized into a derived or read-model
store and returns **one of six results, never merged**:

| Result | When |
|---|---|
| `ELIGIBLE` | `200` whose body is the contract's response (`{ userId, eligible: true }`), validated through the `@kpss/contracts` runtime guard, echoing the requested `userId`. Authoritative and terminal: the learner is in good standing (`active` or `suspended`) and may currently be materialized into derived stores. |
| `NOT_ELIGIBLE` | `409` carrying the owner's **typed** `MATERIALIZATION_NOT_ELIGIBLE` (category `CONFLICT`). Terminal; the learner is `pending_deletion` or `terminated` and must never be materialized (the no-resurrection invariant §M40.1 / §M32). Never treated as eligible, never retried. |
| `NOT_ESTABLISHED` | `404` carrying the owner's **typed** `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED` (category `NOT_FOUND`). Terminal; the owner holds no standing for this learner (never treated as active/eligible, never created, never repaired). |
| `AUTH_CONFIG_FAILURE` | `401` / `403` — a credential or allowlist configuration problem (e.g. caller `read-api` not allowed). Not retried. |
| `INVALID_RESPONSE` | Anything untrustworthy: a malformed or oversized body, a payload failing contract validation, a wrong echo, **a `404` or `409` without the exact typed combination (e.g. absent route `404` — never "not established")**, any other status. Not retried, never repaired. |
| `UNAVAILABLE` | A network error, a timeout or a transient 5xx (`500/502/503/504`) on every configured attempt. |

The client requires **exact typed matching**: `MATERIALIZATION_NOT_ELIGIBLE` on `409` and `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED`
on `404`. Any untyped `404` (such as a route-absent or reverse-proxy `404`) or untyped `409` is classified strictly as
`INVALID_RESPONSE` — never mistaken for "not established" or "not eligible".

It is completely stateless and read-only: it writes no L4 state, performs **no caching**, assumes **no default eligibility**,
and derives nothing from other contexts (Preparation, Progress, local fences, Supabase Auth state, or absence of data). The
learner's eligibility exists only in the owner's authoritative answer.

The client reuses the Spring platform destination configuration and pair credential:
`KPSS_PLATFORM_API_BASE_URL` and `KPSS_PLATFORM_SERVICE_SECRET`, alongside the shared `READ_API_SOURCE_TIMEOUT_MS`
and `READ_API_SOURCE_MAX_ATTEMPTS`. It adds **no new environment variable, configuration key or secret**.

## What it deliberately does NOT contain (later, separately authorized slices)

There is still no `LearnerHomeReadModel` aggregate, no Assessment source, no `preparation_id` in any
checkpoint or L4 table, no HTTP server or BFF route, no dashboard serving, no routing flag / comparison mode /
RYW overlay, no owner user-roster query (a learner enters the projection with its first event; the W4-T rebuild's roster
is the learners already known to L4), no new neutral contract and no Spring migration (see `docs/architecture/WAVE4_REMAINING_PLAN.md`).
`src/__tests__/scope-fence.test.ts` fails if any of that appears: outbound HTTP only under `src/sources/`,
`fetch` only in the shared helper, each owner's vocabulary only in its own approved client (and each owner's
configuration names only in `config.ts`), exactly seven owner routes (W4-N), client composition only in the W4-J
bootstrap and the W4-K composition root, signal handling / process exit only in the runner entry, and no L4
coupling or state in the sources layer.

## Configuration

| Variable | Use |
|---|---|
| `READ_API_DATABASE_URL` | The L4 store. **Required, no fallback.** Must be a distinct logical database. |
| `EVENT_BACKBONE_DATABASE_URL` | The event-backbone **transport** database (consumption only). **Required to consume, no fallback.** |
| `TEST_READ_API_DATABASE_URL` | Local disposable PostgreSQL for the live test lane. |

The Preparation source client has its own server-only settings. **All four are required to build the client, with
no default and no fallback** (a missing or invalid one fails closed):

| Variable | Use |
|---|---|
| `KPSS_PLATFORM_API_BASE_URL` | The platform's internal API (http/https, no embedded credentials, query or fragment). |
| `KPSS_PLATFORM_SERVICE_SECRET` | The Stage-1 **pair** credential of caller `read-api` for **this destination only** — never the platform's Stage-0 universal secret, never another owner's credential. |
| `READ_API_SOURCE_TIMEOUT_MS` | Per-attempt deadline, a positive integer. **Shared by every owner.** |
| `READ_API_SOURCE_MAX_ATTEMPTS` | Total attempts per call including the first (`1` = no retry); a safety ceiling rejects absurd values. **Shared by every owner.** |

The Progress snapshot client adds two more server-only settings, **required with no default and no fallback**:

| Variable | Use |
|---|---|
| `PROGRESS_API_BASE_URL` | The Progress API (http/https, no embedded credentials, query or fragment; a base path prefix is kept). The repository's established name for this location. |
| `READ_API_PROGRESS_SERVICE_SECRET` | The Stage-1 **pair** credential of caller `read-api` for **Progress only**. Deliberately **not** `PROGRESS_SERVICE_SECRET`: that name means Progress's own Stage-0 universal secret in Progress's process. It must **differ** from `KPSS_PLATFORM_SERVICE_SECRET` (one distinct pair credential per destination); a deployment registers `read-api → <this credential>` in Progress's `PROGRESS_SERVICE_AUTH_CALLERS_JSON`. |

The Planner snapshot client (W4-L) adds two more server-only settings, **required with no default and no fallback**:

| Variable | Use |
|---|---|
| `PLANNER_API_BASE_URL` | The Planner API (http/https, no embedded credentials, query or fragment; a base path prefix is kept). |
| `READ_API_PLANNER_SERVICE_SECRET` | The Stage-1 **pair** credential of caller `read-api` for **Planner only** — never Planner's own Stage-0 secret. It must **differ** from both `KPSS_PLATFORM_SERVICE_SECRET` and `READ_API_PROGRESS_SERVICE_SECRET` (checked from every resolver); a deployment registers `read-api → <this credential>` in Planner's `PLANNER_SERVICE_AUTH_CALLERS_JSON`. |

The Exams snapshot client (W4-M) adds two more server-only settings, **required with no default and no fallback**:

| Variable | Use |
|---|---|
| `EXAMS_API_BASE_URL` | The Exams API (http/https, no embedded credentials, query or fragment; a base path prefix is kept). |
| `READ_API_EXAMS_SERVICE_SECRET` | The Stage-1 **pair** credential of caller `read-api` for **Exams only** — never the Exams owner's own Stage-0 secret. It must **differ** from `KPSS_PLATFORM_SERVICE_SECRET`, `READ_API_PROGRESS_SERVICE_SECRET` and `READ_API_PLANNER_SERVICE_SECRET` (checked from every resolver); a deployment registers `read-api → <this credential>` in the Exams owner's `EXAMS_SERVICE_AUTH_CALLERS_JSON`. |

The insight snapshot client (W4-N) adds two more server-only settings, **required with no default and no fallback**:

| Variable | Use |
|---|---|
| `ANALYTICS_API_BASE_URL` | The Analytics API (http/https, no embedded credentials, query or fragment; a base path prefix is kept). |
| `READ_API_ANALYTICS_SERVICE_SECRET` | The Stage-1 **pair** credential of caller `read-api` for **Analytics only** — never the Analytics owner's own Stage-0 secret. It must **differ** from every other destination credential (checked from every resolver); a deployment registers `read-api → <this credential>` in the Analytics owner's `ANALYTICS_SERVICE_AUTH_CALLERS_JSON`. |

The review-item snapshot client (W4-N) is a second route of the **Progress** destination: it reuses
`PROGRESS_API_BASE_URL` and `READ_API_PROGRESS_SERVICE_SECRET` (Progress's `PROGRESS_SERVICE_AUTH_CALLERS_JSON` entry for
`read-api` must authorize both snapshot routes) and adds no variable.

The Account materialization-eligibility client (W4-H) calls the platform internal API destination and reuses
`KPSS_PLATFORM_API_BASE_URL` and `KPSS_PLATFORM_SERVICE_SECRET` along with the shared timeout and retry variables;
it adds no new environment variable, configuration key or secret.

```bash
npm run db:migrate --workspace @kpss/read-api   # idempotent, forward-only, Node migration
```

## Tests

```bash
# hermetic (embedded PGlite) — the live concurrency lane is reported SKIPPED
npx vitest run services/read-api

# live lane — a LOCAL DISPOSABLE PostgreSQL only (two distinct logical databases)
TEST_READ_API_DATABASE_URL=postgres://…/read_api_test \
EVENT_BACKBONE_DATABASE_URL=postgres://…/backbone_test \
npx vitest run services/read-api --no-file-parallelism
```

The embedded engine is a single connection and cannot prove concurrency; the A–J matrix in
`live-concurrency.test.ts` forces its interleavings on real PostgreSQL by holding transactions open.

## The LearnerHome read model and the read server (W4-O)

Spec: `docs/architecture/W4O_TO_W4T_READ_PATH.md` "W4-O"; contract `readApi.getLearnerHome` v1
(`contracts/schema/queries/read-api.get-learner-home.v1.json`, `@kpss/contracts` `learner-home-read-model.ts`).

```bash
npm run serve --workspace @kpss/read-api   # its own process, independent of the projection worker
```

- **Read model** (`src/projection/learner-home-read-model.ts`): for ONE learner, in one read-only REPEATABLE READ
  transaction, the nine dashboard tiles of `src/app/(app)/dashboard-data.ts` from the L4 rows, with every formula taken from
  the ONE shared implementation in `@kpss/contracts` (`learner-home-metrics.ts`). `today` is the Europe/Istanbul date; the week
  is `today-7 .. today-1`; the review queue counts each due item once. Per source it reports the checkpoint watermark and
  stream state (no checkpoint = `WARMING` at 0); a WARMING source warms exactly its tiles (§R5.1). The response is checked with
  the contract predicate before it is served.
- **Preparation scope** (§R5.2): `learner_home_preparations` (migration section L) caches the Preparation the Preparation owner
  stated; it is written ONLY by the composition root's baseline port on every bootstrap (`recordLearnerHomePreparation`; a
  proven absence clears it; a fenced learner is never re-created). Without a resolved scope every tile is `warming`. A sixth
  runner duty, the **Preparation-scope repair** (`learner_home.preparation_scope`), lists attached learners without a scope
  (`listLearnersMissingPreparationScope` — e.g. learners attached before the cache existed) and re-resolves them through the
  same precondition resolver, with the runner's usual backoff, so no learner stays `warming` forever.
- **Server** (`src/server/read-api-server.ts`, `src/server/learner-home-route.ts`): the accepted `@kpss/service-core`
  `HttpServer` with `GET /health/live`, `GET /health/ready` (L4 ping + read-only schema check) and `GET /v1/internal/learner-home?userId=` only.
  Strict Stage-1 service auth over `READ_API_SERVICE_AUTH_CALLERS_JSON` (must register `core`; no legacy secret), then an exact
  allowlist of caller `core`; the projection-read-only `read-api` workload and every other caller get the same 403. Exactly one
  UUID `userId` (else 400); a fenced learner is 404; an unknown learner is a valid all-warming 200.
- **Configuration** (zero fallback, `config.ts`): `READ_API_DATABASE_URL`, `READ_API_PORT`,
  `READ_API_SERVICE_AUTH_CALLERS_JSON` (`resolveReadApiServerConfig`; the inbound registry may not reuse an outbound
  destination credential). The server applies **no** migration (no DDL, no catalog lock that could contend with the
  worker): run `npm run db:migrate` or the runner (which migrates at start) first; until the read model's tables exist,
  `/health/ready` answers 503 `read-api schema not migrated`. So the server can start before or after the worker.

## The projection rebuild (W4-T)

Spec: `docs/architecture/W4O_TO_W4T_READ_PATH.md` "W4-T"; `PLATFORM_ARCHITECTURE.md` §R10 / §J15. `RebuildProjection` is owned by
read-api and never writes to a source domain: its only owner contact is the existing per-source snapshot bootstrap (the same
read-only snapshot queries, preconditions included), and its only writes are `v_next` L4 rows, its workflow record, its resume
rows and — at the cutover — the read pointer.

```bash
npm run rebuild --workspace @kpss/read-api -- start    # init v_next and run it to the switch, a pause or a failed source
npm run rebuild --workspace @kpss/read-api -- resume   # continue; re-validates a rebuild PAUSED by a validation failure
npm run rebuild --workspace @kpss/read-api -- accept-failures  # accept the learners whose bootstrap is FAILED (never retried), continue
npm run rebuild --workspace @kpss/read-api -- status   # state, per-source progress (counts, watermark extremes, error code), validation
npm run rebuild --workspace @kpss/read-api -- stats    # aggregate stream stats of the active and the building version
npm run rebuild --workspace @kpss/read-api -- cancel   # before the switch only: purge v_next, close the record
npm run rebuild --workspace @kpss/read-api -- retire   # after a confirmed switch: purge v_old (no write to it can commit any more)
```

The CLI uses the worker's configuration (no new variable) and NEVER migrates: it runs beside the live worker, so like the read
server it only checks read-only that the schema exists (`missingRebuildSchemaRelations`) and refuses otherwise — run the worker
or `db:migrate` first. It prints one JSON line of states, versions and counts (exit 0 nothing left to do, 2 refused, 3 paused
for the operator, 4 a source failed — `resume` retries it, 5 stopped before the switch — SIGINT / SIGTERM; `resume` continues,
6 another process is already running this rebuild — `runRefused: "RUN_IN_PROGRESS"`, nothing done).
Decisions: `docs/architecture/W4O_TO_W4T_READ_PATH.md` "W4-T decisions" (T1 … T14).

- **State (migration section M)**: `projection_pointer` (projection → `active_version`, previous version, switching rebuild;
  no row = version 1), `projection_rebuilds` (the workflow record: from / to version — always `to = from + 1` —, state
  `SNAPSHOTTING → VALIDATING → (PAUSED) → SWITCHED → RETIRED`, or `CANCELLED`; per-source progress and the validation summary
  as counts and upper-snake error codes only; at most ONE open rebuild per projection) and `projection_rebuild_learners`
  (per learner and source: the outcome and the watermark it was attached at — the resume point; a FAILED learner's code,
  attempt count and next attempt; purged by user id). Every state transition is a compare-and-set on the expected state, so a
  cancel committed mid-run is never overwritten back to an open state.
- **Every L4 projection table was already keyed by `projection_version`** (verified structurally: every version-keyed table
  is in `PROJECTION_VERSION_TABLES` or the checkpoint substrate, so a retired version can leave no row behind).
- **1. init** (`start`): `from` = the pointer's active version, `to` = from + 1; leftover `v_next` rows of a cancelled attempt
  and rows of every version below the active one are purged first, in bounded batches, then once more in the init
  transaction — defence in depth only: no guarded writer can leave such rows behind (see the version write guard below).
  Idempotent: while a rebuild is open, `start` returns it (`RETIRE_PENDING` while a switched one awaits its retire).
- **2. snapshot**: per source (in order), for every learner of the ROSTER, the source's own W4-J bootstrap — wired by the
  composition root to `v_next` (its precondition resolver records `v_next`'s Preparation scope) — attaches the owner snapshot
  into `v_next` at that source's own watermark. **Roster** = the distinct learners holding a checkpoint of `v_current` or
  `v_next` (any source), never a fenced one. **Learners never seen by any source are out of scope until an owner roster query
  exists**: they enter the projection with their first event, exactly as without a rebuild. Each outcome is recorded, so a
  crashed run resumes at the next learner and no learner is fetched twice for a source; each source pass walks the roster with
  a keyset cursor off `idx_projection_checkpoints_roster`. A failing learner — or one whose attach left the stream QUARANTINED
  (`ATTACHED_QUARANTINED`) — is recorded `FAILED` with its code and a capped exponential backoff, and the walk continues;
  a source with FAILED learners ends `FAILED`, the other sources carry on, and `resume` retries only the learners that are
  due. A learner that never recovers needs the operator's explicit `accept-failures` (`SKIPPED_ACCEPTED`: never retried,
  excluded from the validation's missing / blocked counts); without it a FAILED learner attached in `v_current` counts as missing.
- **3. tails — dual-apply** (chosen over attach-then-catch-up, because the backbone is transient and its receipts are
  transport acks, not history to replay): while a rebuild is building (`SNAPSHOTTING` / `VALIDATING` / `PAUSED`) the runtime's
  consume pass applies every message to the active version AND to `v_next` (`resolveTargets`, resolved AFTER each fetch from
  one statement reading the pointer and the open rebuild; the message is acked only after every target committed). `v_next`
  streams are `SNAPSHOT_REQUIRED`, so the existing apply engine buffers an event that arrives before the learner's snapshot
  (`WARMING`) and the attach at W drops the buffered events ≤ W and drains the tail > W in order — the engine's own snapshot +
  tail + idempotent-overlap rule. Why nothing is lost: a message fetched before the rebuild's init was published (so committed
  by its owner) before any of the rebuild's snapshots, which therefore cover it; every pass whose fetch follows the init sees
  the rebuild and applies to `v_next` too.
- **4. validate**: a catch-up pass over the roster (learners that appeared meanwhile), then per source the row counts of the
  learners whose streams are attached, `LIVE` and at the same applied watermark in both versions (others are `inFlight`, never a
  mismatch), the learners attached in `v_current` but missing from `v_next` without a recorded owner skip or operator
  acceptance, the `v_next` streams attached in both versions that are not provably caught up (`blockedInNext`: QUARANTINED at
  once; GAP or behind `v_current`'s position after ONE bounded settle and re-check — only `v_current` WARMING or `v_next` LIVE
  at or past `v_current` is benign; `NEXT_STREAM_BLOCKED`), and a deterministic sample (default 50) compared through the
  LearnerHome read model at both versions (`compareLearnerHomeVersions`: Preparation scope + tiles; a learner whose positions
  differ is in flight). Any mismatch → `PAUSED` / `VALIDATION_FAILED`, no cutover; a plain `run` never passes a pause — the
  operator's `resume` re-validates, `cancel` abandons.
- **5. switch**: ONE transaction takes the projection's version lock exclusively, locks the record, compare-and-sets the
  pointer `from → to` and records `SWITCHED` — never
  partial; a retry is `ALREADY_SWITCHED`; a pointer moved by someone else is `POINTER_CONFLICT` (paused). The read model
  resolves the pointer INSIDE its own REPEATABLE READ snapshot, so the read route serves the active version throughout and a
  cutover is a clean switch; the runtime's bootstrap sweep, scope repair and stats follow the pointer as well.
- **6. retire**: a separate, idempotent step, allowed only when the record is `SWITCHED` and the pointer really names `to`
  (`retireGraceMs` is only an OPTIONAL extra delay, default 0 — safety does not depend on time); under the exclusive version
  lock it records `RETIRED`, then purges every `v_old` row (checkpoints, buffer, quarantine, read-model rows, Preparation
  scope) and the resume rows in bounded batches (a repeat finishes an interrupted purge). A new rebuild can start only after
  the retire (one open rebuild per projection).
- **Cancel**: any step before the switch; under the exclusive version lock it closes the record first (from then on no write
  to `v_next` can commit; the consume pass stops targeting it), then purges `v_next` and the resume rows in bounded batches; a
  running step stops at the next learner and writes nothing more. After the switch it is `TOO_LATE` (a cutover is never undone
  by cancel).
- **The version write guard — retire and cancel are proof-based, not time-based** (`projection-pointer.ts`): every L4 write
  of a projection version — the consume pass and its dual-apply, every snapshot attach (runner bootstrap and rebuild alike),
  the quarantine and re-drive, the Preparation-scope record and its repair — first checks INSIDE its own transaction, under
  the projection's SHARED version lock, that the target is still writable (the active version, or the `to_version` of a
  rebuild still building it) and aborts otherwise (`ProjectionVersionNotWritableError`). The switch, a cancel and a retire
  take that lock EXCLUSIVELY first, so they wait for every writer already past the check and every later writer sees their
  commit: after the switch no write to `v_old` can commit and after a cancel none to `v_next`, whatever the timing of a stalled
  pass, bootstrap or repair — so the purge is final. A consume pass whose target was refused does not ack the message
  (`VERSION_NOT_WRITABLE`); the next pass redelivers it to the versions writable then (idempotent by producer sequence).
- **Single runner**: `run` holds a session-level advisory lock per rebuild id on one reserved connection for its whole
  duration (freed at its end, or by the server when the process dies); a second concurrent `run` returns at once, changing
  nothing, with `runRefused: "RUN_IN_PROGRESS"` (CLI exit 6).
- **Purges** count rows in SQL without returning them and run in batches of `purgeBatchSize` rows per table (default 5 000),
  each a short transaction that re-checks the version is neither served nor referenced by an open rebuild.
- Proven in `src/__tests__/projection-rebuild.test.ts` over PGlite with HTTP stand-in owners: the happy path (read route on the
  active version at every phase), resume after a crash mid-source, one source failing, validation failures (row count and
  read model) blocking the switch, a pointer conflict, cancel, switch atomicity / idempotency, retire only after a confirmed
  switch, and events before / after / across the snapshot and a brand-new learner all landing in `v_next`; and the review
  fixes: QUARANTINED / GAP / behind `v_next` streams blocking (benign lag settling), a persistently failing learner (backoff,
  operator acceptance), cancels mid-validation and mid-bootstrap staying cancelled, guarded resume rows, bounded purges after
  the closing state, raw late rows after a cancel / retire swept by the next start, the missing-in-next guard and the catch-up,
  the CLI exit codes and its read-only schema check; and the proof-based retire / cancel: a consume pass, a bootstrap and a
  scope repair stalled across the switch + retire (or across a cancel, the rebuild's own in-flight bootstrap included) write
  nothing to the dead version, the refused message is redelivered, the purge stays complete; the single runner (a concurrent
  `run` is refused, the lock is freed at the end and after a crash); on the live lane, the switch waiting for an in-flight
  write of the old version.
