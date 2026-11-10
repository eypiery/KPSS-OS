# W4-L — Planner as an ordered projection source

Status: 2026-11-11, implementation spec for slice W4-L of `WAVE4_REMAINING_PLAN.md`. Follows the Progress precedent
(M9.3 outbox pilot, W4-A source contract, W4-F snapshot client, W4-I projector, W4-J bootstrap, W4-K runtime) and
`PLATFORM_ARCHITECTURE.md` §R8–§R10, §J16. It adds no new architectural rule.

## 1. Model

- **Stream:** one ordered stream per learner — `aggregateType = "learner_planner_days"`, `aggregateId = userId`,
  `aggregateVersion` = a gapless, commit-ordered per-learner sequence (`planner_stream.last_sequence`), exactly as
  `study_session_stream` in Progress.
- **Event granularity:** one event per **changed program day**, carrying that day's **complete state** (the day plus all
  of its tasks). Every planner write emits, in the SAME transaction as the write, one event per program day it changed.
- **Ordering:** strict (§R9). The event is NOT declared a self-contained replacement; a missing sequence is a gap.
- **Snapshot:** the learner's full planner state (every program day with its tasks) at watermark `W` =
  `planner_stream.last_sequence`, paginated by day.

## 2. Contracts (`contracts/schema`, `packages/contracts`)

### 2.1 Event `planner.day.changed` v1 — `contracts/schema/events/planner-day-changed.v1.json`

Envelope: the strict enriched envelope (`createEnrichedEventEnvelope`), `type = "planner.day.changed"`,
`version = "1.0.0"`, `producer = "kpss-planner-api"`, `aggregateType = "learner_planner_days"`, `aggregateId = userId`,
`aggregateVersion` (integer ≥ 1, required), lineage `correlationId` / `causationId` (+ optional `traceparent` / `tracestate`)
exactly like `study.session.changed` v1.

Payload `PlannerDayState` (no additional properties):

| Field | Type | Rule (mirrors the planner DDL) |
|---|---|---|
| `userId` | uuid | = `aggregateId` |
| `programDayId` | uuid | |
| `date` | `YYYY-MM-DD` | |
| `dayNumber` | integer | 1–82 |
| `phase` | enum | `temel` `gelisim` `deneme` `taper` `sinav` |
| `isBuffer`, `isRestDay`, `isExamDay`, `closed` | boolean | `closed` = `closed_at IS NOT NULL` |
| `tasks` | array, ≤ 100 | ordered by `sortOrder`, then `taskId` |

Task (`PlannerTaskState`, no additional properties):

| Field | Type | Rule |
|---|---|---|
| `taskId` | uuid | |
| `type` | enum | `konu_calisma` `soru_cozumu` `tekrar` `deneme` `deneme_analizi` `yanlis_analizi` |
| `status` | enum | `bekliyor` `tamamlandi` `devredildi` `iptal` |
| `title` | string | 1–200 chars (code points; D1) |
| `subjectKey` | string ≤ 64 or null | D1 |
| `topicKey` | string ≤ 64 or null | D1 |
| `targetQuestions` | integer 0–32767 or null | |
| `carried` | boolean | `carried_from_task_id IS NOT NULL` |
| `sortOrder` | integer −32768–32767 | |

No free text beyond `title` (no `note`, `edit_note`, `cancel_note`), no timestamps.

### 2.2 Query `planner.getDaySnapshot` v1 — `contracts/schema/queries/planner.get-day-snapshot.v1.json`

- Request: `{ userId: uuid, cursor?: string 1–512, limit?: integer 1–100 }`.
- Response: `{ userId, streamSequence: integer ≥ 0, days: PlannerDayState[], nextCursor: string | null }`; days ordered by
  `date` ascending; `streamSequence` is `W` for EVERY page of one snapshot.
- Failure codes: `SNAPSHOT_STALE` (409 — the learner's stream moved since the cursor was issued), `INVALID_CURSOR` (400).
- Transport: `GET /v1/internal/planner/days/snapshot?userId=&cursor=&limit=`, service-to-service only (caller `read-api`
  registered in `PLANNER_SERVICE_AUTH_CALLERS_JSON`), never a browser / BFF route.

### 2.3 `packages/contracts`

`packages/contracts/src/planner-day-changed-events.ts`: constants (`PLANNER_DAY_CHANGED_EVENT_TYPE`,
`PLANNER_DAY_CHANGED_V1_CONTRACT_MAJOR = 1`, `PLANNER_DAY_CHANGED_V1_EVENT_VERSION = "1.0.0"`,
`PLANNER_DAY_CHANGED_AGGREGATE_TYPE`, `PLANNER_DAY_SNAPSHOT_MIN_LIMIT = 1`, `PLANNER_DAY_SNAPSHOT_MAX_LIMIT = 100`,
failure codes), types, strict predicates (`isPlannerDayState`, `validatePlannerDayChangedEvent`,
`isPlannerDaySnapshotRequest`, `isPlannerDaySnapshotResponse`), barrel export, codegen registration (`bundle.mjs`
`MODULE_ORDER`), regenerated TS / Java / Kotlin / Go, `neutral-parity.ts` assertions, contract tests.

## 3. Producer — `services/planner-api`

- DDL: `domain_outbox` (same shape and checks as Progress) and `planner_stream(user_id uuid PK, last_sequence bigint ≥ 0)`.
- `events/planner-stream.ts`: `allocatePlannerStreamSequences(tx, userId, count)` (one upsert, gapless) and
  `readPlannerStreamSequence(sql, userId)`.
- `events/materialize-planner-day-changed.ts`: reads the day + its tasks inside `tx`, builds and validates the event
  (throws → rollback).
- Every write path becomes transactional and, in the same transaction, allocates `n` sequences for the `n` distinct
  changed program days (ascending by date) and inserts one outbox row per day: `setTaskStatus`, `declareRestDay`,
  `ensureProvisioned`, `carryOverPendingTasks`, `sealDay`, `reconcileTasks`, `appendTask`, `importProgram`. A write
  that changes nothing emits nothing.
- Relay: `events/` outbox store / relay / runner / config / backbone adapter mirroring Progress, publishing to the
  shared `EVENT_BACKBONE_DATABASE_URL` (distinct logical DB, no fallback); a dedicated `src/relay-index.ts` worker
  (`npm run relay -w <planner package>`); allow-list = exactly `planner.day.changed` v1.
- Snapshot route (§2.2): REPEATABLE READ read of `planner_stream` + days + tasks; opaque versioned cursor bound to the
  learner and `W`; stale when the stream moved; bounded response.
- The in-memory repository (tests) stays behaviourally equivalent where tests need it; it need not emit events.

## 4. Consumer — `services/read-api`

- `sources/planner-snapshot-client.ts`: one page per call, same discipline as the W4-F Progress client (owner route
  only via the shared helper, typed outcomes, cursor opaque, no loop). Config: `PLANNER_API_BASE_URL` +
  `READ_API_PLANNER_SERVICE_SECRET` (pair credential, distinct from the others), in `config.ts` only.
- L4 tables (`db/migrate.ts`, append-only migration): `learner_home_planner_days` and `learner_home_planner_tasks`,
  keyed by `projection_version` + `user_id` + id; registered in `subject-fence.ts` as purged by user id.
- `projection/planner-day-projector.ts`: replaces the day row and that day's task rows in the engine's transaction.
- `projection/planner-day-snapshot.ts`: replace-at-watermark attach of the learner's whole planner state
  (via the generic `attachSnapshotAtWatermark`).
- `projection/planner-days-source.ts`: binding `planner.day.changed` v1, `SNAPSHOT_REQUIRED`, source `planner.days`.
- Bootstrap: the paged snapshot fetcher is generalised (one core, a Progress and a Planner adapter); a planner attacher;
  the W4-J orchestrator composes per source.
- Runtime: the composition root binds both sources; the sweep covers every source's WARMING learners (backoff keyed by
  source + learner).
- The scope fence is evolved by exact files only.

## 5. Done when

Contract + producer + consumer tests green; an end-to-end test proves planner write → outbox → relay → backbone →
read-api L4, and historical bootstrap of a learner's planner state; full repo gates green; independent review passed.

## 6. Decisions taken during implementation (2026-11-11)

- **D1 — event size.** The planner day event can legitimately exceed the 8 KiB envelope cap that the backbone, the
  read-api gap buffer / quarantine and a domain outbox carried. The cap becomes **65 536 bytes** (`pg_column_size`) for:
  the shared `event_backbone.messages` (both migrators — Progress and Planner — converge on it idempotently with
  `DROP CONSTRAINT IF EXISTS … ADD CONSTRAINT …`), the planner `domain_outbox`, and the read-api `projection_gap_buffer`
  and `projection_quarantine`. Progress's own `domain_outbox` stays at 8 KiB (its events are small). The contract
  tightens `title` to **1–200** and `subjectKey` / `topicKey` to **≤ 64**; a worst-case day (100 tasks, every field at
  its maximum) must fit the new cap — proven by a test. The planner domain rejects an over-long title with a 400 at
  every entry point (append, import) instead of a server error at event time.
  *Implementation note:* the worst-case proof (`src/test/w4l-planner-source-e2e.test.ts`) holds for single-byte
  titles (≈ 57.6 KB). The cap is a BYTE bound while the title bound counts code points: a day of 100 tasks whose
  200-code-point titles are all 2-byte characters (Turkish `ğ`) is ≈ 77.6 KB, 4-byte characters ≈ 117.6 KB — still
  contract-valid but refused by the outbox CHECK (the write rolls back). That limit is pinned by a test and left open
  for an owner decision (a larger cap, a byte bound on `title`, or a per-day byte guard). The append / import guard
  also rejects `subjectKey` / `topicKey` over 64 and an import day without a `tasks` array.
- **D2 — closed day / task objects.** Accepted: `PlannerDayState` and `PlannerTaskState` are closed
  (`additionalProperties: false`); a new field needs a v2 file (`contracts/VERSIONING.md`). The envelope and the query
  request / response stay open.
- **D3 — no day deletion.** The planner has no day-delete path, so the contract carries none; if one is ever added it
  needs a v2 event or a tombstone field.
- **D4 — deployment wiring.** Local compose (`docker-compose.services.yml`) gains the read-api planner destination and
  the planner caller registration for `read-api`; the planner relay is a separate worker like the Progress relay.
  *Implementation note:* `docker-compose.services.yml` has no `read-api` service and no Progress relay service, so
  only the planner side is wired there (`PLANNER_SERVICE_AUTH_CALLERS_JSON` registering `read-api` with the
  local-dev placeholder `READ_API_PLANNER_SERVICE_SECRET`); running the read-api worker and the planner relay locally
  is documented in a comment next to it.

### 6.1 Amendments after the first verification (2026-11-11)

- **D1 amended — cap = 262 144 bytes.** A day of 100 tasks with 200-character multi-byte titles exceeds 64 KiB
  (`pg_column_size` counts bytes, the contract counts characters). The shared cap (backbone, planner outbox, read-api gap
  buffer / quarantine) becomes **262 144**; the worst case with 4-byte characters (~118 KiB) fits with margin. Progress's
  own outbox stays at 8 KiB.
- **D5 — existing data never blocks a learner.** Rows written before the contract existed may hold longer titles. The
  event **truncates** a title to its first 200 code points (the owner's row is unchanged; the read model only displays
  it), and `subjectKey` / `topicKey` go back to **≤ 128** (the owner's own identifier width); a key that still violates
  the contract would be a corruption and fails loudly. New input is still validated (title 1–200) at the routes.
- **D6 — 100 tasks per day is a domain rule.** `appendTask` refuses a 101st task (409 CONFLICT, typed detail),
  `importProgram` refuses a day with more than 100 tasks (400), and carry-over moves only as many tasks as fit into the
  target day; the rest stay `bekliyor` in their own day (not marked `devredildi`). No write ever fails at event time.
- **D7 — snapshot paging.** The read-api planner fetcher asks for **10 days per page** and the planner client accepts a
  page up to **8 MiB**; the comment stating the old 500-character title is corrected.

### 6.2 Legacy data degrades, never blocks (D8, 2026-11-11)

Rows written before W4-L may hold values the contract cannot carry. The shared row mapping (event and snapshot alike)
degrades them instead of failing the write or the snapshot: an empty stored title becomes `"(adsız görev)"`, a catalog
key wider than 128 code points becomes `null`, and a legacy day with more than 100 tasks carries its first 100 tasks in
contract order. The owner's rows are never modified. The import route also refuses a malformed day date (400) so no
write can fail at event time. (This supersedes the "empty title fails loudly" note of D5 and the 64 KiB "known limit"
test mentioned under D1, both of which no longer exist.)

Dates (D8, continued): the import route validates every day date with the contract's calendar-exact
`isPlannerIsoDate` and refuses year 0000 (not storable), so `2025-02-30`, `0000-01-01` and five-digit years are a 400.
A legacy stored day whose date has no `YYYY-MM-DD` form (a year above 9999, or BC) is left out of the stream and of the
snapshot: the emitter takes the learner's stream lock first, reads the changed days, keeps the representable ones and
allocates exactly that many sequences (the stream stays gapless); the snapshot query filters to
`0001-01-01 .. 9999-12-31`.
