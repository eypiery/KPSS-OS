# W9-L fixtures: provenance

Wave 9 slice **W9-L** (WAVE9_EXECUTION_BRIEF §4 "W9-L", §3.5 ownership row). These files freeze the behaviour of the
**unmodified** legacy exams-api and the inputs Wave 9's parity checks are held to. Later slices read them and never
regenerate them: D (`ScoringRuleV1Test`, `HistoricalResultCanonicalTest`), E (pinned fixture + `AttemptServiceIT`),
R (TS hashes, `/trend-inputs` parity), N (census), X (seeding) and B (the golden must still pass after B's route lands).

## Capture facts

| Item | Value |
|---|---|
| Source | `services/exams-api` at `ce87bfd` (main); `git status --porcelain -- services/exams-api` was empty apart from these W9-L files |
| Engine | PGlite 0.5.8 (embedded PostgreSQL 16) through `test-pg-helper.ts` (live-PG variables hidden for the capture) |
| Runtime | Node v24.19.0, captured in-process over loopback HTTP |
| Seeding | only real routes: one `PUT /v1/exams/import` per user, then the deletion script (`DELETE /v1/exams/:id`, in order). No `POST /v1/exams`, so no `gen_random_uuid()` id and no `NOW()` timestamp reaches any output |
| Clock | `W9_GOLDEN_CLOCK = 2026-11-18T00:00:00.000Z`: argument-less `new Date()` is pinned for the capture. It reaches only `GET /v1/exams/export $.exportedAt` (proved by a second capture under another clock). **Accepted** by the lead (WAVE9 §7 L-1, 2026-11-18) |
| Normalization | non-2xx `$.error.requestId` and `$.error.timestamp` only (WAVE6 C11 rule 3) |
| QB pool | `services/spring-platform/platform-question-bank/src/main/resources/baseline/study-content-pool.rev-c46701e1.json` (revision `rev-c46701e1`; 487 items, 487 imported, `vatandaslik` 0 items) |

## Files

| File | What it is | Produced by |
|---|---|---|
| `w9-legacy-seed.v1.json` | The **input**: per user the import body (fixed exam, subject-result and topic-result ids, fixed `createdAt` / `updatedAt`) plus the deletion script. Hand-authored; never rewritten by the generator | authored |
| `w9-legacy-output-golden.json` | Status and normalized body of `/v1/exams` (list, a page, by id), `/v1/exams/export`, `/v1/internal/exams/trend-inputs` and `/ai-context` (as `core`), and `/v1/internal/exams/snapshot` (as `read-api`, full and paged by 2) for every seed user, plus a foreign-exam probe | `captureW9LegacyGolden` |
| `w9-historical-record-hashes.v1.json` | The T7 hash `sha256(JCS(record))` of every **live** seed record (deleted exams excluded), with the canonical JSON it hashes. Computed from the seed, never from route output | `buildW9HistoricalRecordHashes` |
| `w9-net-fixtures.v1.json` | `(correct, wrong, blank) → net` (2-digit string) from **both** formula copies (`services/exams-api/src/domain/net-calculator.ts`, `src/domain/net.ts`), which must agree | `buildW9NetFixtures` |
| `w9-grading-fixtures.v1.json` | 24 attempts of items `{legacyItemId, selectedPosition}` (`null` = blank) over the pool, with the expected per-subject `{correct, wrong, blank, net}` | `buildW9GradingFixtures` |

All producers live in `../support/w9-legacy-capture.ts`; the CLI is `scripts/assessment/generate-w9-fixtures.ts`.

## Seed content

| User | Label | Content |
|---|---|---|
| `9a000000-…-000000000001` | trend-and-tie | 5 `genel_deneme` with all 5 subjects (≥ 4 per subject), one `konu_denemesi` with topics, one `gy_brans` dated after the last `genel_deneme`. Exams `…0001-…03` and `…0001-…04` share `date` 2026-07-05 **and** `createdAt` `2026-07-05T09:30:00.250125Z` (the tie) |
| `9a000000-…-000000000002` | nullable-unicode-and-short-trend | `publisher` / `note` as `null`, `""` and set; `durationMin` null and set; a note with `"`, `\n` and `\t`; a name with a decomposed `Ö` (U+004F U+0308, kept verbatim); a negative net; `createdAt` `2026-06-15T20:15:30.123456Z`; only two `genel_deneme` per subject, so no trend row |
| `9a000000-…-000000000003` | all-exams-deleted | two exams imported, then both deleted: the user keeps an `exams_stream` row (watermark 4) and has no exam |
| `9a000000-…-000000000004` | never-had-exams | no request at all (no `exams_stream` row) |

**Synthetic ids.** Every id is synthetic, including the subject ids (`9b000000-…`) and topic ids (`9c000000-…`). No
committed source holds real Core `subjects.id` / `topics.id` values, so a slice that needs `MAPPED` sections (H, X)
seeds its Curriculum with matching `legacy_subject_id` / `legacy_topic_id` values; against the KPSS v1 curriculum
these ids are `UNMAPPED`.

**Timestamps.** Exam `createdAt` may carry microseconds: the import binds it as TEXT (`::text::timestamptz`), so it
survives on every driver. Every other timestamp (exam `updatedAt`, subject- and topic-result timestamps) is
millisecond-representable on purpose: the import binds it as a plain parameter, which postgres.js serializes through a
JS `Date` on a live server. The strict reader refuses a seed that breaks either rule, or a `name` / `publisher` the
import would trim.

## Encodings

- **T7 hash** (WAVE9 T7): members `id, userId, date, name, publisher, note, type, durationMin, totalQuestions,
  createdAt, updatedAt, subjects, topics`; timestamps RFC 3339 UTC with exactly 6 fraction digits and `Z`; `subjects`
  sorted by `subjectId`, `topics` by `topicId` (ordinal UTF-16); `net` = legacy `calculateNet(correct, wrong)` as a
  2-fraction-digit string (the import recomputes it server-side); `null` and `""` are distinct.
- **Grading positions**: `selectedPosition` is the 0-based position in the QB stored option order:
  `[correct, ...distractors]` Fisher–Yates-shuffled by `java.util.Random`, seeded with the first 8 bytes (big-endian) of
  `SHA-256("kpss-os:question-bank:v1:baseline-option-order:" + legacyId)` (`BaselineQuestionMapper`, T8). The TS oracle
  re-states that shuffle (`W9JavaRandom`). On 2026-11-18 it was checked against JDK 21 (Temurin 21.0.12) for all 487
  pool items with no mismatch, and five of those vectors are pinned in the golden test. Outcome per pattern letter:
  C = the correct position; W = `(correct + 1 + (i mod (n − 1))) mod n`; B = `null`. The oracle grades by comparing
  the selected option **text** with the pool's `correct` text. Sections: one per subject present, sorted ordinally.

## Known properties (recorded, not normalized)

- **Tie order.** `/v1/exams` orders by `date DESC, created_at DESC` and `/export` by `created_at ASC`, with no
  further tie-break (C9). The relative order of the tie pair there is the engine's physical order. On PGlite with this
  seed it is stable: two captures are byte-equal, and the test checks this. `/ai-context` uses the same order, but the
  tie pair has equal name, date, duration and total net, so its rows are identical either way. `/snapshot` breaks ties
  by `examId`. The seed keeps `/trend-inputs` independent of the tie: the pair sits at ranks 2 and 3 with
  equal per-subject nets, and `latestExamId` is the unique rank-1 exam. A `(date, createdAt)`-aware rule (W9-D
  `TrendRuleV1`) still classifies this user as `AMBIGUOUS`.
- **Millisecond routes.** `/v1/exams/:id` and `/export` format timestamps through JS `Date` (milliseconds only), and
  `/snapshot` formats them in SQL (microseconds). The golden pins both forms.
- **`""` vs `null`.** The routes print an empty `publisher` / `note` as `null`; the database (and so the T7 hash and
  W9-B's baseline route) keeps `""`.
- **Gap.** The pool has no `vatandaslik` item, so no attempt covers that subject (carried in `W9-OWN-1`).

## Commands

```
npx vitest run services/exams-api/src/__tests__/w9-legacy-output-golden.test.ts src/test/w9-net-formula-copies.test.ts
npx tsx scripts/assessment/generate-w9-fixtures.ts --check        # exit 1 on any drift
W9_REGENERATE_FIXTURES=1 npx tsx scripts/assessment/generate-w9-fixtures.ts --write
```

`--write` refuses without the flag. It also refuses (read-only git) when:

1. `services/exams-api/src` carries any uncommitted change other than W9-L's own untracked files;
2. HEAD differs from the capture commit `W9_CAPTURE_SOURCE_COMMIT` (`ce87bfd37e121c99c31306a4962c9d2a10e45406`, also
   recorded in the golden as `source.commit`) anywhere under `services/exams-api/src`, `packages/service-core/src` or
   `packages/contracts/src`, apart from W9-L's own files and package `__tests__/` files. A **committed** exams-api,
   service-core or contracts change (W9-B's route and ceiling included) therefore refuses as well;
3. those two packages carry an uncommitted change outside `__tests__/` that is not named, file by file, in
   `W9_ACCEPT_UNCOMMITTED_PACKAGE_PATHS`. There is no such escape for exams-api or for committed changes.

Moving `W9_CAPTURE_SOURCE_COMMIT` is an explicit lead decision recorded in WAVE9 §7, never part of a regeneration.

## Regeneration log

| When | Why | Source | Accepted uncommitted package files |
|---|---|---|---|
| 2026-11-18 | First capture | `ce87bfd`, exams-api unmodified | (none recorded; the guard then checked exams-api only) |
| 2026-11-18 | The seed had been saved double-encoded (UTF-8 read as CP1252 and written back; every Turkish string was mojibake and the decomposed `Ö` probe was missing). The seed was repaired byte-exactly (reverse mapping, strict UTF-8 decode) and the derived files regenerated | `ce87bfd`, exams-api unmodified | 11 in-progress sibling files under `packages/contracts/src` (`content.ts`, `index.ts`, `neutral-parity.ts`, `generated/contracts.ts`, `generated/manifest.ts`, and six new `game-*`, `learning-*`, `notification-*` modules) and `packages/service-core/src/service-auth.ts` (12 in all). All are pure additions (0 deleted lines); the service-auth one only refuses caller `platform-learning`, and the golden uses `core` and `read-api`. After the old strings were repaired, the new golden and hash file were identical to the first capture except for `source` and the hash values |

The strict seed reader now refuses any seed string that is double-encoded, contains a C1 control character or contains
U+FFFD. The golden test asserts that a name carries U+004F U+0308, that NFC changes it, and that the T7 hash of the
NFC form differs.
