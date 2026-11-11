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
- **Event:** one per changed insight (state after the change; insights are never hard-deleted except by account
  deletion, which the read-api purge covers). Payload (closed): `userId`, `insightId`, `type` (the 8-value enum),
  `severity` (`bilgi` `uyari` `kritik`), `status` (`aktif` `okundu` `cozuldu` `arsiv`), `title` (1–200), `body`
  (1–2000), `subjectId` / `topicId` (≤ 128 or null), `createdAt` (RFC 3339 UTC). Display text is needed by the strip,
  so title and body travel; a stored value longer than the bound is truncated on the wire, an empty one becomes a
  placeholder, an over-long key becomes null (lesson a).
- **Write sites:** `reconcileInsights` (upserts and resolves — emit only for rows whose state actually changed),
  `markRead`, `archive`, `importBackup`. Analytics gets its own outbox + relay + backbone migrator converging on the
  shared 262 144 cap.
- **Snapshot:** `GET /v1/internal/insights/snapshot` (caller `read-api`), every insight of the learner (all statuses),
  ordered by `createdAt DESC`, id.

## 3. read-api

Two more sources (`progress.review_items`, `analytics.insights`), each with client, L4 table
(`learner_home_review_items`, `learner_home_insights`), projector (upsert / tombstone), attach, binding
(`SNAPSHOT_REQUIRED`), bootstrap adapters, runtime binding (five sources), purge registration, fence by exact files.

## 4. Known dashboard bugs fixed in the read path (W4-P / W4-Q will consume them)

The W4-O read model computes the review queue correctly: due = `next_review_date <= today (Europe/Istanbul)` and the
count is not doubled (today the BFF passes no TRT date to Progress and `getReviewQueueCount` adds overdue items twice).

## 5. Done when

As W4-L: contracts, producers, consumer, two cross-service end-to-end tests, full gates, independent review + verify.
