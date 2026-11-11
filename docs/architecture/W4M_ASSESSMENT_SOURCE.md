# W4-M — Assessment (practice exams) as an ordered projection source

Status: 2026-11-11, implementation spec for slice W4-M of `WAVE4_REMAINING_PLAN.md`. It repeats the W4-L pattern
(`W4L_PLANNER_SOURCE.md`, including its §6 decisions) for `services/exams-api`, which today has no outbox and no events.
It adds no new architectural rule.

## 1. Model

- **Stream:** one ordered stream per learner — `aggregateType = "learner_exams"`, `aggregateId = userId`,
  `aggregateVersion` = gapless, commit-ordered per-learner sequence (`exams_stream.last_sequence`).
- **Event granularity:** one event per **changed exam**, carrying the exam's **complete state after the change**
  (or a tombstone on delete). Every exams write emits, in the SAME transaction, one event per exam it changed.
- **Ordering:** strict (§R9); a missing sequence is a gap.
- **Snapshot:** every live exam of the learner with its results at watermark `W`, paginated by exam
  (`date DESC, createdAt DESC, examId`).

## 2. Contracts

### 2.1 Event `assessment.exam.changed` v1 — `contracts/schema/events/assessment-exam-changed.v1.json`

Strict enriched envelope, `type = "assessment.exam.changed"`, `version = "1.0.0"`, `producer = "kpss-exams-api"`,
`aggregateType = "learner_exams"`, `aggregateId = userId`, `aggregateVersion` ≥ 1 (required), lineage like
`planner.day.changed`.

Payload `ExamState` (closed object):

| Field | Type | Rule |
|---|---|---|
| `userId` | uuid | = `aggregateId` |
| `examId` | uuid | |
| `deleted` | boolean | `true` = tombstone: then only `userId`, `examId`, `deleted` are present |
| `date` | `YYYY-MM-DD` | (live only) |
| `createdAt` | RFC 3339 UTC timestamp | (live only) tie-breaker for ordering |
| `type` | enum | `genel_deneme` `gy_brans` `gk_brans` `konu_denemesi` |
| `totalQuestions` | integer 1–32767 | |
| `subjectResults` | array ≤ 64 of `{ subjectId: string 1–128 (the owner's VARCHAR(128)), correct, wrong, blank: integer 0–32767, net: number (at most 2 decimals, −999.99..999.99 = the owner's NUMERIC(5,2)) }`, ordered by `subjectId` | |

No `name`, `publisher`, `note` (free text stays with the owner), no topic results (not needed by any read model yet;
a later v2 may add them).

### 2.2 Query `assessment.getExamSnapshot` v1 — `contracts/schema/queries/assessment.get-exam-snapshot.v1.json`

Request `{ userId, cursor?, limit? (1–100) }`; response `{ userId, streamSequence, exams: ExamState[] (live only),
nextCursor }`; failure codes `SNAPSHOT_STALE` (409 CONFLICT), `INVALID_CURSOR` (400 BAD_REQUEST); transport
`GET /v1/internal/exams/snapshot?userId=&cursor=&limit=`, service caller `read-api` only
(`EXAMS_SERVICE_AUTH_CALLERS_JSON`).

### 2.3 `packages/contracts/src/assessment-exam-changed-events.ts`

Constants, types, strict predicates, barrel export, codegen registration, regenerated TS / Java / Kotlin / Go,
neutral-parity assertions, golden vectors (`contracts/conformance/assessment.exam-changed.v1.golden.json`),
contract tests — exactly as W4-L did.

## 3. Producer — `services/exams-api`

`domain_outbox` (cap 262 144 like the planner outbox, W4-L D1) + `exams_stream`; `events/exams-stream.ts`,
`events/materialize-exam-changed.ts`; `createExam`, `updateExam`, `deleteExam`, `importBackup` emit in their
transaction (import replaces the learner's exams: a tombstone for every exam the replacing DELETE removed and not re-inserted, then one live state per imported exam — see §6); relay + its
backbone migrator converging on the shared 262 144 cap (same constraint name and DROP/ADD statement); `src/relay-index.ts` + `relay` script; snapshot route.
Request lineage threaded from the routes.

## 4. Consumer — `services/read-api`

Exams snapshot client (`EXAMS_API_BASE_URL`, `READ_API_EXAMS_SERVICE_SECRET`), L4 tables
`learner_home_exams` + `learner_home_exam_subject_results` (subject-fence purge), projector (upsert / delete on
tombstone), snapshot attach, source binding `assessment.exams` (`SNAPSHOT_REQUIRED`), bootstrap adapters on the
generalised paged fetcher / attacher / orchestrator, runtime binding (three sources), fence by exact files, README.

## 4.1 Lessons carried over from W4-L (binding)

- Any row the exams database can hold today must produce a valid event — a write must never fail at event time. The
  contract limits therefore follow the owner's column widths (`subjectId` ≤ 128, counts are SMALLINT ≥ 0, `net` is
  NUMERIC(5,2)); `net` is emitted as a JSON number with at most two decimals. A value outside them would be a
  corruption and fails loudly in tests.
- No free text in the event (so no truncation rule is needed).
- Expected test values are written independently of the production mapper; the transaction proof uses a commit-time
  failure; the snapshot route tests pin the exact error bodies the read-api client depends on.
- Page size: the read-api exams fetcher asks for at most 50 exams per page.

## 5. Done when

As W4-L: contract + producer + consumer tests, a cross-service end-to-end test (real exams write → outbox → relay →
backbone → read-api L4, plus historical bootstrap), full gates, independent review.

## 6. Decisions taken during implementation (2026-11-11)

Taken after the independent review of the slice, in the spirit of `W4L_PLANNER_SOURCE.md` §6 (no write fails at event
time; the owner's rows are never modified; the stream and the snapshot always agree).

- **D1 — the restore's tombstone set is what its delete removed.** `importBackup` takes the replaced exam ids from
  `DELETE FROM exams WHERE user_id = … RETURNING id`, not from an earlier `SELECT`. The import runs under READ COMMITTED,
  where every statement takes a fresh snapshot: an exam that a concurrent `createExam` committed (and emitted live) after
  such a `SELECT` would be deleted by the import without a tombstone, and with no gap on the stream the read model would
  keep it forever. The learner's stream lock stays LAST (the lock-order invariant of `exams-stream.ts`); locking the
  stream at the start of the import would invert the row-lock → stream-lock order of every other writer. A concurrent
  `deleteExam` in the same window can at most add a duplicate tombstone, which is harmless. Proven by a deterministic
  PGlite test (a statement trigger inserts the "concurrent" exam inside the import's window) and a live-PostgreSQL test
  (a real second connection commits during the import).
- **D2 — an unrepresentable exam leaves the wire as a tombstone.** When a write creates or replaces an exam the contract
  cannot carry (the legacy rule of `exam-state.ts`: unknown `type`, a `date` / `created_at` outside 0001–9999 or
  infinite), the emitter emits that exam's TOMBSTONE instead of skipping it, with one sequence per tombstone (gapless).
  Unlike a planner day, whose identity is its date (W4-L §6.2), an exam keeps its `examId` while a restore may change its
  `createdAt`, so a live exam can turn unrepresentable under the same id; skipping it would leave the consumer's earlier
  live state in place while the snapshot omits it (snapshot at W ≠ replay(1..W)). "Absent from the snapshot" therefore
  always means "deleted on the stream"; for a consumer that never held the exam the tombstone is a no-op. Tombstones
  (deleted and unrepresentable alike) come first in ascending `examId`, then the live states.
- **D3 — the import route refuses what the source could not carry.** As W4-L D8 did for planner dates,
  `PUT /v1/exams/import` answers 400 for an exam `date` that is not a real calendar date with a year in 0001–9999 (e.g.
  `2025-02-30`, `0000-01-01`), and for a `createdAt` that is not an RFC 3339 timestamp (`T` or space separator, `Z` or a
  numeric offset up to ±15:59, at most six fraction digits) whose UTC instant lies within
  `0001-01-01T00:00:00Z .. 9999-12-31T23:59:59.999999Z` (so `infinity`, BC, five-digit years and an offset that pushes
  the instant past 9999 are refused). Exports (`toISOString()`) always pass. New input can therefore no longer create an
  unrepresentable exam; D2 remains the guarantee for rows that already hold one.
- **D4 — timestamps the contract orders by are bound as text.** Found while running the review tests against a real
  PostgreSQL (`TEST_EXAMS_DATABASE_URL`; PGlite does not reproduce it): postgres.js sends every parameter the server types
  as `timestamptz` / `date` through `new Date(x).toISOString()`, which cuts microseconds to milliseconds (and throws on
  `infinity` / BC values). The snapshot cursor's `createdAt` therefore lost its microseconds, and a page boundary inside
  exams created within the same millisecond (or with an identical `created_at`) silently dropped exams. The cursor
  comparison and the restored exam `createdAt` now bind the value as text and cast in SQL (`${…}::text::timestamptz`), so
  the microsecond keyset is exact on a real server too. Proven by the existing same-`createdAt` paging test, which fails
  on a live PostgreSQL without this change.
