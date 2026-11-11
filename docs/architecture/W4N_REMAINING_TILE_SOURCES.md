# W4-N — Remaining dashboard tile sources: Progress review items and Analytics insights

Status: 2026-11-11, implementation spec for slice W4-N of `WAVE4_REMAINING_PLAN.md`. Same pattern and binding lessons as
W4-L / W4-M (`W4L_PLANNER_SOURCE.md` §6–§6.2, `W4M_ASSESSMENT_SOURCE.md` §4.1). Adds no architectural rule.

After W4-L/W4-M the dashboard tiles still served only by fan-out are: the review queue and risk area (Progress
`sr_items`), the insight strip (Analytics `insights`), and the derived discipline score / streak. The derived values need
no new source: they are computed from planner days (W4-L) and study sessions (W4-I) in the W4-O read model.

## 1. Progress — `review.item.changed` v1

- **Stream:** a NEW per-learner stream in the Progress database — `aggregateType = "learner_review_items"`,
  `aggregateId = userId`, gapless `review_item_stream.last_sequence` (separate from `study_session_stream`; a learner has
  one stream per aggregate type).
- **Event:** one per changed SR item, state after the change, or a tombstone (`deleted: true`) when the item disappears.
  Payload (closed): `userId`, `reviewItemId`, `deleted`, and when live: `refType` (string 1–24, the owner's column width),
  `topicId` (string ≤ 128 or null), `wrongAnswerId` (uuid or null), `currentStep` (1, 3, 7, 14, 30),
  `nextReviewDate` (`YYYY-MM-DD`), `status` (string 1–24), `lapseCount` (integer 0–32767).
- **Write sites (all in the same transaction):** `createSrItem` (and its callers `setTopicCompleted`,
  `createWrongAnswer`), `recordReview`, `deleteWrongAnswer` — which removes SR items through `ON DELETE CASCADE`, so it
  must read the affected item ids first and emit tombstones — and `importBackup`.
- **Relay:** the existing Progress relay allow-list gains exactly `review.item.changed` v1 (its own source contract
  entry); Progress's own outbox cap (8 KiB) is ample.
- **Snapshot:** `GET /v1/internal/progress/review-items/snapshot` (caller `read-api`; same cursor / staleness / error
  shape as the study-session snapshot), live items only, ordered by `nextReviewDate`, then id.
- **Legacy data:** values outside the contract degrade (never block): an unknown `current_step` cannot exist (CHECK);
  over-long strings are impossible (column widths); a `next_review_date` without a `YYYY-MM-DD` form leaves the item out
  (lesson g).

## 2. Analytics — `insight.changed` v1

- **Stream:** per learner in the Analytics database — `aggregateType = "learner_insights"`, `aggregateId = userId`,
  `insight_stream`.
- **Event:** one per changed insight, state after the change, or a tombstone (`deleted: true`) when a backup import
  removes the insight (§6 D7 — exactly the W4-M exams pattern; account deletion is still covered by the read-api purge).
  Payload (closed): `userId`, `insightId`, `deleted`, and when live: `type` (the 8-value enum), `severity` (`bilgi`
  `uyari` `kritik`), `status` (`aktif` `okundu` `cozuldu` `arsiv`), `title` (1–200), `body` (1–2000), `subjectId` /
  `topicId` (≤ 128 or null), `createdAt` (RFC 3339 UTC). Display text is needed by the strip, so title and body travel;
  a stored value longer than the bound is truncated on the wire, an empty one becomes a placeholder, an over-long key
  becomes null (lesson a; §6 D5–D6).
- **Write sites:** `reconcileInsights` (upserts and resolves — emit only for rows whose state actually changed),
  `markRead`, `archive`, `importBackup` (tombstones for exactly the rows its `DELETE … RETURNING` removed and did not
  write back). Analytics gets its own outbox + relay + backbone migrator converging on the shared 262 144 cap.
- **Snapshot:** `GET /v1/internal/insights/snapshot` (caller `read-api`), every live insight of the learner (all
  statuses; never a tombstone), ordered by `createdAt DESC`, id.

## 3. read-api

Two more sources (`progress.review_items`, `analytics.insights`), each with client, L4 table
(`learner_home_review_items`, `learner_home_insights`), projectors (upsert on a live state / delete on a tombstone, both
sources), attach, binding
(`SNAPSHOT_REQUIRED`), bootstrap adapters, runtime binding (five sources), purge registration, fence by exact files.

## 4. Known dashboard bugs fixed in the read path (W4-P / W4-Q will consume them)

The W4-O read model computes the review queue correctly: due = `next_review_date <= today (Europe/Istanbul)` and the
count is not doubled (today the BFF passes no TRT date to Progress and `getReviewQueueCount` adds overdue items twice).

## 5. Done when

As W4-L: contracts, producers, consumer, two cross-service end-to-end tests, full gates, independent review + verify.

## 6. Decisions taken during implementation (2026-11-11)

- **D1 — wrong answers are owner-immutable on import too.** The import's `wrong_answers` upsert used to run
  `ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id`: carrying learner A's backup to learner C moved A's wrong
  answers to C while A's SR items kept pointing at them — a cross-learner link created by an ordinary import. A later
  `DELETE /v1/wrong-answers/:id` or import by C then cascaded through that link and tombstoned A's review queue. Same
  rule as study sessions (W4-A) and SR items (this slice): the upsert never changes an existing row's owner
  (`WHERE wrong_answers.user_id = EXCLUDED.user_id RETURNING id`), and a wrong-answer id of another learner rejects the
  WHOLE import with **409 CONFLICT** and the typed detail code **`WRONG_ANSWER_OWNERSHIP_CONFLICT`**
  (`domain/review-item-import.ts`; nothing changes, no sequence, no outbox row). An imported SR item that links to a
  wrong answer of another learner is refused the same way; that check runs after the inserts, while each insert's FK
  check still holds the linked wrong-answer row. A backup carried to another learner therefore needs fresh wrong-answer
  ids and remapped `srItems.wrongAnswerId` (the db round-trip test does this). With D1, no runtime path can create a
  cross-learner link. The foreign-tombstone path stays for legacy and out-of-band rows only. `sr_reviews` still moves
  owners on import (`user_id = EXCLUDED.user_id`). It carries no event, so it is left open as a follow-up.
- **D2 — one lock order for writes that touch several streams.** `deleteWrongAnswer` and `importBackup` can remove
  another learner's items. They used to lock that learner's review-item stream last, after the `sr_items` rows. That
  breaks the "stream row before any `sr_items` row" rule, and it deadlocked (40P01) against that learner's own
  `recordReview`, which takes the stream first and the item second. Both paths now work in four steps. (1) They learn
  the linked owners with a plain read, which takes no lock. (2) They lock every involved stream row, the caller's and
  each foreign owner's, distinct and in **ascending user id**, before any `wrong_answers` or `sr_items` row lock
  (`lockReviewItemStreams`). (3) They read the owners again under the wrong-answer row lock. (4) If an owner turns up
  whose stream was not locked, the attempt rolls back (`ReviewItemOwnerSetChangedError`) and the whole transaction is
  retried with the larger owner set, up to **3 attempts** (`withReviewItemOwnerRetry`). Every multi-stream writer locks
  in the same order, so no cycle can form. The import still takes its study-session stream first. A live-PostgreSQL
  test reproduces the old deadlock and proves it is gone, and a second one exercises the retry. A static guard with a
  bite test pins the order.
- **D3 — SR items and insights are owner-immutable on import as well.** Same rule as D1, one typed code per table:
  - Progress `sr_items`: the upsert updates only `WHERE sr_items.user_id = EXCLUDED.user_id`; an SR-item id of another
    learner rejects the WHOLE import with **409 CONFLICT** + **`REVIEW_ITEM_OWNERSHIP_CONFLICT`**
    (`services/progress-api/src/domain/review-item-import.ts`). It used to move the item to the importer silently, with
    no event on the losing learner's stream.
  - Analytics `insights`: the upsert updates only `WHERE insights.user_id = EXCLUDED.user_id`; an insight id of another
    learner rejects the WHOLE import with **409 CONFLICT** + **`INSIGHT_OWNERSHIP_CONFLICT`**
    (`services/analytics-api/src/domain/insight-import.ts`; the in-memory repository applies the same check before it
    changes anything). It used to take the insight over (`user_id = EXCLUDED.user_id`) and publish the loser's last
    state as `arsiv` on the loser's stream. That path and its two-step "insert, else lock the holder and overwrite"
    code are gone. The importer's own rows are deleted first, so an id repeated inside one import is the importer's row
    and the last copy wins.
  In every case the transaction rolls back: nothing changes, no sequence is consumed and no outbox row is committed. The
  error carries no other learner's data and echoes no identifier. A backup carried to another learner needs fresh ids
  (the db round-trip tests do this).
- **D4 — foreign-learner tombstones for legacy cross-learner links.** `deleteWrongAnswer` and the Progress
  `importBackup` delete wrong answers; `ON DELETE CASCADE` also removes every SR item that links to them, including an
  item of ANOTHER learner (a cross-learner link only legacy or out-of-band rows can hold, since D1). Such an item is
  read with its owner before the delete, and its owner's review-item stream receives one tombstone per removed item
  (`emitForeignReviewItemTombstones`, under the D2 lock order). The caller's own stream carries only the caller's
  items.
- **D5 — unrepresentable review items travel as tombstones.** An `sr_items` row whose `next_review_date` has no
  `YYYY-MM-DD` form, or whose `current_step` is not a ladder step (only a table older than the CHECK could hold one),
  cannot be a live state. It is absent from the snapshot, and every write that touches it emits a TOMBSTONE for it
  (`review-item-state.ts`, `reviewItemStateFromRow`) — W4-M §6 D2: "absent from the snapshot" always means "deleted on
  the stream", so snapshot @ W == replay(1..W). Other legacy values degrade without leaving the stream: an over-long
  `topic_id` becomes `null`, a non-UUID `wrong_answer_id` becomes `null`, `lapse_count` is clamped into 0–32767, an
  over-long `ref_type` / `status` keeps its first 24 code points.
- **D6 — display placeholders.** An EMPTY stored text travels as a fixed placeholder, never as an invalid empty
  string: review-item `ref_type` / `status` → **`"bilinmiyor"`** (`REVIEW_ITEM_TEXT_PLACEHOLDER`); insight `title` →
  **`"(başlıksız içgörü)"`** (`INSIGHT_UNTITLED_WIRE_TITLE`); insight `body` → **`"(açıklama yok)"`**
  (`INSIGHT_EMPTY_WIRE_BODY`). An over-long insight `title` / `body` keeps its first 200 / 2000 code points (a surrogate
  pair is never split); an insight key longer than 128 code points travels as `null`, a shorter one (the empty string
  included) unchanged. The owner's rows are never modified.
- **D7 — insight tombstones.** `insight.changed` v1 now carries a tombstone exactly like `assessment.exam.changed`: the
  payload `InsightState` is `oneOf` a closed `InsightLiveState` (`deleted: false` + every live field) and a closed
  `InsightTombstone` (`deleted: true` + `userId`, `insightId` only). The snapshot carries live states only. The only
  runtime path that removes insight rows is `importBackup` (it replaces the learner's insights). It emits one tombstone
  for exactly every row its own `DELETE … RETURNING` removed and the import did not write back, whatever that row's
  last status was; a row written back unchanged emits nothing, a row written back changed emits its new live state.
  Tombstones go first (ascending `insightId`), then live states (ascending `createdAt`, `insightId`). The read-api
  insight projector deletes the row on a tombstone (a no-op when it is absent), so source and projection match exactly
  (`src/test/w4n-insights-source-e2e.test.ts` step 7). This replaces the interim rule that published a removed
  insight's last state as `arsiv` and left it in the projection.
- **D8 — Analytics `createdAt` clamp.** `insights.created_at` is a `TIMESTAMPTZ`, which accepts `±infinity`, BC years
  and five-digit years; the contract's `createdAt` cannot hold them. The wire value and the snapshot keyset both use
  the SAME SQL expression, which clamps `created_at` into `0001-01-01T00:00:00Z .. 9999-12-31T23:59:59.999999Z`
  (`INSIGHT_WIRE_CREATED_AT_SQL` / `INSIGHT_ORDER_CREATED_AT_SQL` in `insight-state.ts`). The clamp is monotone, so page
  order, payload and cursor agree; such a row never blocks a write, and the stored value is untouched.
- **D9 — local compose wiring.** `docker-compose.services.yml` registers the read-api caller for Progress
  (`PROGRESS_SERVICE_AUTH_CALLERS_JSON`, one `read-api` entry with `READ_API_PROGRESS_SERVICE_SECRET` covering both
  snapshot routes) and for Analytics (`ANALYTICS_SERVICE_AUTH_CALLERS_JSON` with `read-api` →
  `READ_API_ANALYTICS_SERVICE_SECRET`, and `core` → `ANALYTICS_SERVICE_SECRET` so the BFF's internal calls keep working
  under Stage 1). Both use local-dev placeholders, as the Planner entry does. The read-api runner and the relay workers
  (`npm run relay -w @kpss/progress-api`, `npm run relay -w @kpss/analytics-api`) are documented in comments, not added
  as services. The Exams entry still has no caller registry (W4-M open item).
- **D10 — projection callers are snapshot-only, enforced centrally.** `read-api` holds a pair credential in the
  Progress, Planner, Exams and Analytics `*_SERVICE_AUTH_CALLERS_JSON` registries only so it can call those owners'
  snapshot routes. Before D10 that credential also authenticated it for every other internal route of the same owner
  (e.g. `POST /v1/internal/insights/reconcile`, the Exams trend-inputs / ai-context reads, Planner pending-closures and
  the `resolveActor` service path, the Progress `resolveActor` / cron routes) — a §SEC10 permission-ceiling and §SEC12
  confused-deputy gap. Now `@kpss/service-core` (`service-auth.ts`) keeps one frozen, exact-match set of
  projection-read-only caller ids (`PROJECTION_READ_ONLY_CALLER_IDS = ["read-api"]`, code, not configuration), and
  `authenticateServiceCaller` — hence `requireServiceAuth` and `hasValidServiceAuth` — treats such a principal as NOT
  authenticated unless the call site passes `{ allowProjectionReadCaller: true }` (only the literal `true` opts in).
  `requireServiceAuth` therefore refuses it with the SAME 403 "Invalid service authentication credential." as a wrong
  credential, and mixed user-or-service routes fall through to end-user auth exactly as for a wrong credential. The
  ONLY call sites that opt in are the four owners' `routes/snapshot-caller-policy.ts` (which still allowlist exactly
  `read-api` on top), so every snapshot route keeps working and every other internal route, present or future, refuses
  `read-api` by default. The decision uses the authenticated principal, never the raw caller header; other callers, the
  Stage-0 legacy principal (`stage0-legacy`) and the unconfigured "not configured" denial are unchanged. Proven by
  `packages/service-core/src/__tests__/projection-read-caller-ceiling.test.ts` and one DB-free HTTP test per owner
  (`services/{progress,planner,exams,analytics}-api/src/__tests__/projection-caller-ceiling.test.ts`); the Progress
  structural policy guard now also requires the opt-in. The Spring side is out of scope.
