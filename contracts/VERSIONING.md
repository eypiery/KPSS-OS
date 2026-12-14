# Neutral contract versioning

Aligned with `PLATFORM_ARCHITECTURE.md` §C12 (contract versioning) and §M9.1–§M9.2
(compatibility during migration). This document defines only the **minimum
evolution convention** the JSON Schema representation needs for Wave 1. It does
**not** introduce global exactly-once semantics or any idempotency mechanism.

## M9.2 — expand-compatible envelope evolution (worked example)

M9.2 added `correlationId`, `causationId`, `aggregateType`, `aggregateId`,
`aggregateVersion`, `traceparent`, `tracestate` to `EventEnvelope` **without a
major bump** — every new field is optional in the tolerant base (§C12.1), so a
legacy 7-field envelope still validates. `EnrichedEventEnvelope` (a separate
`$def`) restates the subset a new producer must always emit as `required`; it is
NOT a new contract version. This is the canonical pattern for the next envelope
step (M9.3+): add fields optional-additive, tighten the "new producer" `$def`,
promote to `required` in a future major only once every producer emits them and
legacy events have aged out.

## Identity

| Concept | Where it lives |
|---|---|
| Contract identity | the module file + its canonical `$id`, `https://contracts.kpss-os.dev/schema/<relative path>` |
| Contract kind | `x-contract.kind` — `event-envelope` \| `event` \| `command` \| `query` \| `shared` |
| Contract version | `x-contract.version` (integer major) |
| Event semantic type | `x-contract.eventType` — the past-tense `<domain>.<aggregate>.<fact>` string; **does not change when the payload schema changes** (§C12.1) |
| Envelope major pin | `x-contract.envelopeMajor` + a mechanically-derived `pattern` on the event's `version` def (see below) |

`contracts/generated/manifest.json` is the machine-readable index of all of the
above and is regenerated with the types.

## Contract major ↔ envelope semver major (mechanically enforced)

The generic `EventEnvelope.version` is `MAJOR.MINOR.PATCH` and accepts any major.
A **concrete event contract** pins its envelope MAJOR to its own
`x-contract.version`:

- `study-session-completed.v1.json` has `x-contract.version: 1` and
  `x-contract.envelopeMajor: 1`, and its `StudySessionCompletedEnvelopeVersion`
  def carries `pattern: "^1\\.\\d+\\.\\d+$"`.
- The harness asserts `pattern === "^" + x-contract.version + "\\.\\d+\\.\\d+$"`
  and that the event validator accepts `1.0.0` / `1.7.3` and rejects `2.0.0` /
  `999.0.0`.

MINOR / PATCH may still evolve within the same contract major. A v2 contract
lives in `*.v2.json` with `envelopeMajor: 2` and `pattern: "^2\\..."`.

**Worked example — `study.session.completed` v1 → v2.** `v1.json`
(`producer: kpss-core`, `source: migration 0043 :: trg_study_sessions_outbox_insert`)
models the historical pre-`0051` Core `domain_outbox` trigger: payload
`subjectId` / `topicId` are UUIDs and `topicId` is nullable. The current
authoritative producer is the extracted Progress service, whose `study_sessions`
subject/topic ids are canonical `@kpss/curriculum` string keys
(`CURRICULUM-IDENTITY-NORMALIZE-A`) with `topic_id` `NOT NULL` — a breaking
field-type + nullability + producer-authority change, so
`study-session-completed.v2.json` was added (`producer: kpss-progress-api`,
`envelopeMajor: 2`, all `$defs` names globally unique, e.g.
`StudySessionCompletedV2Payload`). **The semantic `eventType` is unchanged**
(`study.session.completed`) — a payload MAJOR does not rename the event
(§C12.1). `v1.json` stays byte-for-byte as historical / compatibility evidence
(migration 0043 tests, `src/db/__tests__/domain-outbox.integration.test.ts`).
The generated manifest legitimately carries **two** entries for the one
`eventType`, keyed by module + contract major.

## Compatible change — NO version bump

Per the tolerant-reader rule (§C12.1):

- add an **optional** field (not in `required`);
- relax a constraint;
- add or clarify `description` / `$comment`.

Consumers **must** ignore unknown fields and tolerate absent optional fields. The
canonical schemas are deliberately open (`additionalProperties` unset) so a v1
validator still accepts a v1.1 document.

### Explicit exception — a closed (exact-empty) authenticated-context request

The open-schema default above is a compatibility policy for **evolvable** contracts.
A request contract whose security invariant forbids any client-controlled selector —
its subject is the authenticated principal, so it deliberately carries no field
(today only `preparation.getSelectedPreparation`'s request) — may **explicitly** set
`additionalProperties: false` on that one object:

- the object is **exact-empty**: `{}` is valid and ANY property is invalid (rejected,
  not ignored) — a banned-name list is not the guarantee;
- the generated TypeScript type is `Record<string, never>` (a plain `interface X {}`
  would accept any object); Java / Kotlin / Go need no equivalent — a fieldless
  class / struct already has no field to set;
- a field added to such a request later is a **deliberate contract change**
  (new versioned file + governance), never an additive compatible one.

The exception is per-object and explicit. It does **not** change the tolerant-reader
rule for any other contract: a conformance test asserts this request is the only
schema in the tree that sets `additionalProperties`, besides the closed
projection-state objects below.

### Explicit exception — closed projection-state objects (W4-L)

`docs/architecture/W4L_PLANNER_SOURCE.md` §2.1 requires the `planner.day.changed` v1
day (`PlannerDayState`) and task (`PlannerTaskState`) objects to carry **no
additional properties**: they are a data-minimised copy of planner rows (no free
text beyond the task title, no timestamps, no carry-chain ids), and closing them
guarantees no such column can ride along unnoticed. Exactly these two `$defs` of
`events/planner-day-changed.v1.json` set `additionalProperties: false`:

- any undeclared key in a day or task is **rejected**, not ignored (the
  hand-written predicates in `packages/contracts/src/planner-day-changed-events.ts`
  are parity-locked to the Ajv validators);
- the event envelope and the `planner.getDaySnapshot` request / response objects
  stay open (tolerant reader);
- a field added to a day or a task later is a **deliberate contract change** (new
  versioned file, `planner-day-changed.v2.json`), never an additive one.

The same exception covers the W4-M `assessment.exam.changed` v1 payload
(`docs/architecture/W4M_ASSESSMENT_SOURCE.md` §2.1): exactly the live exam state
(`AssessmentExamLiveState`), the tombstone (`AssessmentExamTombstone`) and the subject
result (`AssessmentExamSubjectResult`) of `events/assessment-exam-changed.v1.json` set
`additionalProperties: false` (no exam name, publisher, note, duration, `updated_at`
or topic results can ride along). The payload `AssessmentExamState` is `oneOf` the
live state and the tombstone, so it is closed through its branches; a new field is a
new versioned file (`assessment-exam-changed.v2.json`). The hand-written predicates in
`packages/contracts/src/assessment-exam-changed-events.ts` are parity-locked to the
Ajv validators and additionally check the producer guarantees JSON Schema cannot
express (subject results in code point order, unique, `net` exactly two decimals).

The same exception covers the two W4-N payloads
(`docs/architecture/W4N_REMAINING_TILE_SOURCES.md` §1/§2):

- `review.item.changed` v1 (`events/review-item-changed.v1.json`): exactly the live
  review-item state (`ReviewItemLiveState`) and the tombstone (`ReviewItemTombstone`)
  set `additionalProperties: false` (no `created_at`, `updated_at`, review history or
  wrong-answer content can ride along). The payload `ReviewItemState` is `oneOf` the
  two, so it is closed through its branches; a new field is a new versioned file
  (`review-item-changed.v2.json`).
- `insight.changed` v1 (`events/insight-changed.v1.json`): exactly the live insight
  state (`InsightLiveState`) and the tombstone (`InsightTombstone`) set
  `additionalProperties: false` (no `rule_key`, `dedupe_key` or `updated_at`). The
  payload `InsightState` is `oneOf` the two, so it is closed through its branches
  (the W4-M exams pattern; W4-N §6). A new field is a new versioned file
  (`insight-changed.v2.json`).

Their hand-written predicates (`packages/contracts/src/review-item-changed-events.ts`,
`packages/contracts/src/insight-changed-events.ts`) are parity-locked to the Ajv
validators with no documented difference.

### Explicit exception — closed content-hashed bodies and the identity-only ContentVersion payload (W5-C)

`docs/architecture/WAVE5_EXECUTION_BRIEF.md` §4 "W5-C" defines the Knowledge Engine
`content_hash` as the sha256 of the RFC 8785 canonical JSON of a published artifact
body. An undeclared key in a body would silently change that hash and break
Core ↔ Spring publication parity, so exactly these `$defs` of
`shared/knowledge-engine.v1.json` set `additionalProperties: false`:

- the four published bodies `KePublishedConceptBody`, `KePublishedFactNodeBody`,
  `KePublishedBlockBody`, `KePublishedPageBody` (every declared field required, SQL
  NULL as `null`), and their composition rows `KePublishedBlockFactRef` and
  `KePublishedPageBlock`. The union `KePublishedArtifactBody` is `oneOf` the four,
  so it is closed through its branches. The one open slot is `block.body` (the Core
  `block_version.body` jsonb, carried verbatim).

The same exception covers `KeContentVersionPublishedPayload` of
`events/knowledge-engine-content-version-published.v1.json`: the event is
identity + hash only (brief C12, the Spring `platform_outbox` 16 KiB CHECK), and
closing it guarantees the body can never ride along.

A field added to any of these later is a **deliberate contract change** (new versioned
file and, for a body, a new hash generation), never an additive one. The legacy
mutation fact, both query contracts and every envelope stay open (tolerant reader).
The hand-written predicates in `packages/contracts/src/knowledge-engine-contracts.ts`
are parity-locked to the Ajv validators and additionally check the producer guarantees
JSON Schema cannot express (sorted id sets, UTF-16-sorted aliases, the quiz list rule,
effect order and canonical row keys, the origin ↔ publish-time rules).

### Explicit exception — the closed Question Bank event, its content-hash body and the exam mapping (W5-L)

`docs/architecture/WAVE5_EXECUTION_BRIEF.md` §4 "W5-L" requires the
`question_bank.question_version.published` v1 event to carry identity plus learner-safe
fields only, with `additionalProperties: false` (brief C16: the answer-key ban applies to the
QB event). Exactly these `$defs` are closed:

- `QuestionBankQuestionVersionPublishedPayload` of
  `events/question-bank-question-version-published.v1.json` — no answer key, rubric,
  rationale, stem or option text can ever ride along;
- `QuestionBankPublishedQuestionBody` and `QuestionBankPublishedOption` of the same module —
  the content-hash input (an extra member would silently change `contentHash`);
- `QuestionBankExamMapping` of `commands/question-bank.create-question.v1.json` — it is a
  field of the closed payload.

A field added to any of these later is a **deliberate contract change** (a new versioned file
and, for the body, a new hash generation), never an additive one. The five command request /
response objects and the draft stay open (tolerant reader). The hand-written predicates in
`packages/contracts/src/question-bank-contracts.ts` are parity-locked to the Ajv validators and
additionally check what JSON Schema cannot express (`correctOptionPosition` below the option
count, distinct option texts, canonical ascending concept ids and exam mappings, T9 / baseline
sequence 1, T7 released rationale only under ALWAYS, `aggregateId` / `aggregateVersion` equal
to the payload identity, the review response status rule).

### Explicit exception — the closed question-delivery artifacts (W5-M)

`docs/architecture/WAVE5_EXECUTION_BRIEF.md` §4 "W5-M" requires the learner-facing question
artifacts to be closed at EVERY level (brief C16: the answer-key ban applies to them). Exactly
these `$defs` of `shared/question-delivery.v1.json` are closed:

- `LearnerQuestionArtifact`, `AttemptServingQuestionSnapshot` — learner-facing; their options
  are the closed `QuestionBankPublishedOption`;
- `KeAssessmentLearnerProjection`, `KeAssessmentLearnerOption`, `KeAssessmentLearnerEdge` —
  the KE assessment learner projection (D3);
- `SecureGradingArtifact`, `SecureGradingAnswerKey` — the secure plane (only the `rubric` slot
  is open).

A field added to any of these later is a **deliberate contract change** (a new versioned file),
never an additive one: a new learner field must pass the key ban and the canary suite first.

The conformance test (`selected-preparation-contract.test.ts`) pins the complete
list of explicit `additionalProperties` by exact module + `$def`.

### Explicit exception — the closed content-delivery store and the owner-fetch responses (W6-C)

`docs/architecture/WAVE6_EXECUTION_BRIEF.md` §4 "W6-C" fixes these shapes CLOSED
(`additionalProperties: false` everywhere) so that A, K, M, S, T and F code against one exact
shape and an extra key changes an artifact's content address:

- every object `$def` of `shared/content-delivery.v1.json` (manifest, entry, sources, cursor,
  pointer, content version, catalog / subject / topic, topic artifact / section, secure game pool /
  item / explanation) — the only open map is `DeliveryBackboneCursors`, whose keys are restricted to
  the two subscribed event types; the two artifact wrappers delegate (`allOf`) to the closed query
  responses;
- every object `$def` of `shared/knowledge-engine-delivery.v1.json` (the block `body` slot is
  open by design: ratified block bodies are open, their learner safety is the value-level scan);
- the requests and responses of `queries/knowledge-engine.get-content-version-delivery.v1.json`
  and `queries/question-bank.get-learner-question-artifact.v1.json`.

A field added to any of these later is a **deliberate contract change** (a new versioned file;
for the store, a new `manifestVersion` / `pointerVersion` literal), never an additive one. A new
artifact kind or a visibility change of a kind is likewise a new version (D-W6-13 is
schema-enforced).

### Explicit exception — the closed Wave 11 command and event payloads (W11-C)

`docs/architecture/WAVE11_EXECUTION_BRIEF.md` §4 "W11-C" fixes these shapes CLOSED
(`additionalProperties: false`) so that no client-claimed score, correctness flag or answer key can
ride along and so that the outbox envelope size stays bounded:

- every object `$def` of `commands/game-core.finalize-session.v1.json` (request, evidence, answer,
  response, result, scope, failure);
- `GameSessionCompletedPayload` (`events/game-session-completed.v1.json`) and
  `NotificationCreatedPayload` (`events/notification-created.v1.json`); the only open map is
  `NotificationParams` (identifier keys, string values, <= 8 entries). The two envelopes stay open
  (tolerant reader) on top of `EventEnvelope`.

A field added to any of these later is a **deliberate contract change** (a new versioned file), never
an additive one. A new notification `kind` or `sourceContext` is likewise a new version (the v1
vocabulary is closed, D-W11-14).

### Explicit exception — the closed Wave 7 Learning facts and baseline (W7-C)

`docs/architecture/WAVE7_EXECUTION_BRIEF.md` §4 "W7-C" (T4, T19, T22, D-W7-20, D-W7-26, D-W7-27)
fixes these shapes CLOSED (`additionalProperties: false`), so that no raw free text, no raw
`mastery_components` JSON and no extra legacy column can ride the Progress outbox (an unbounded
value would exceed the 8 192-byte `domain_outbox` CHECK and roll back a `LEGACY_AUTHORITY` write),
and so that the baseline page carries exactly the legacy columns and no Preparation key:

- `TextDigest`, `TextDigestOrNull`, `TagsDigest` (`shared/learning-legacy-values.v1.json`);
- the five fact payloads and their row states — `TopicProgressChangedPayload` /
  `TopicProgressFactState`, `WrongAnswerChangedPayload` / `WrongAnswerFactState`,
  `SrReviewRecordedPayload` / `SrReviewFactReview`, `StudySessionStateChangedPayload` /
  `StudySessionFactState`, `SrItemStateChangedPayload` / `SrItemFactState`; the row state is `null`
  exactly when the payload says `deleted: true` (`change: removed` for a review), an if/then/else on
  the payload. The five envelopes stay open (tolerant reader) on top of `EventEnvelope`;
- every object `$def` of `queries/progress.get-learning-baseline.v1.json` (request, response,
  learner, watermark and the five row shapes).

A field added to any of these later is a **deliberate contract change** (a new versioned file), never
an additive one. The OPPOSITE holds for the legacy VALUE domains (T22): enum-like `VARCHAR(24)`
columns are OPEN 0-24 code-point strings, SMALLINT columns the full -32768..32767 range and dates
fixed-width text or `UNREPRESENTABLE`, so a new legacy value is never a contract change and never
fails a legacy write. Closing one of them (an enum, a CHECK range, a placeholder) would be a breaking
change and is rejected (D-W7-26). `cause` (`topic.progress.changed`) and `change`
(`sr.review.recorded`) are producer-defined and closed; a new value is a new version.

### Explicit exception — the closed Wave 8 Planner facts and baseline (W8-C)

`docs/architecture/WAVE8_EXECUTION_BRIEF.md` §4 "W8-C" (T4, T6, T19, T22, D-W8-2) fixes these shapes
CLOSED (`additionalProperties: false`), so that no raw free text (`title`, `cancel_note`, `note`,
`edit_note`), no raw oversize topic key and no extra legacy column can ride the Planner outbox (every
fact stays <= 8 192 bytes), and so that the baseline page carries exactly the legacy columns and no
Preparation key:

- the two fact payloads `PlannerProgramDayStateChangedPayload`, `PlannerTaskStateChangedPayload` and
  the recorded inputs `PlannerTaskCarryInput`, `PlannerTaskReconcileInput` (each `null` when not
  recorded; the couplings are `dependentSchemas` on the task payload). The two envelopes stay open
  (tolerant reader) on top of `EventEnvelope`;
- every object `$def` of `queries/planner.get-planner-baseline.v1.json` (request, response,
  learner, day row, task row).

A field added to any of these later is a **deliberate contract change** (a new versioned file), never
an additive one; so is a change of the row-state field set or the canonical JSON rules behind
`rowSha256` (`planner.row-digest.v1`). The OPPOSITE holds for the legacy VALUE domains (T22): `phase` /
`type` / `status` are OPEN 0-32 code-point strings, SMALLINT columns the full -32768..32767 range (no
1..82 day-number range) and dates fixed-width text or `UNREPRESENTABLE`, so a new legacy value is never
a contract change and never fails a legacy write. `cause` (`PlannerFactCause`) is producer-defined and
closed; a new value is a new version.

### Explicit exception — the closed Wave 10 AI contracts (W10-C)

`docs/architecture/WAVE10_EXECUTION_BRIEF.md` §4 "W10-C" (D-W10-2, D-W10-8, D-W10-10, D-W10-19) fixes these
shapes CLOSED (`additionalProperties: false`), so that no free text beyond task titles, no answer-key field, no
Preparation key in the request and no model-supplied scope can ride them:

- every object `$def` of `queries/read-api.get-ai-learner-context.v1.json` (request, response, source freshness,
  today activity, study summary, today program, task, exam). The `ready` / `warming` coupling is part of the
  schema (`if` / `then` / `else` on the response); the source ORDER is a predicate-level rule
  (`isGetAiLearnerContextResponse`);
- `AiToolInvocation`, `AiToolInvocationScope` and `AiToolInvocationConfirmation` of
  `shared/ai-tool-invocation.v1.json`. Its `args` slot stays an OPEN JSON object (its shape is the owner
  Command's, validated by the tool's versioned schema in the ai-api gateway registry).

A field added to any of these later is a **deliberate contract change** (a new versioned file), never an additive
one; so is a field a v1 producer starts to default instead of leaving out (a field L4 cannot support exactly is left
out of v1, never defaulted). `studySummary.periodDays` is the `const` legacy label 14 (its sums are all-time); a
real date window is a new version. Leaving `todayActivity` / `studySummary` out of a `ready` response is allowed
in v1 (both are optional). The TS-only coach-ask transport (`packages/contracts/src/ai-coach-orchestration.ts`) is
not a neutral schema and is versioned with its two consumers (W10-A2, W10-B).

### Explicit exception — the closed Wave 9 Assessment contracts (W9-C)

`docs/architecture/WAVE9_EXECUTION_BRIEF.md` §4 "W9-C" (T2a, T6, T7, T10, D-W9-1, D-W9-8) fixes these shapes CLOSED
(`additionalProperties: false`), so that no answer key, rubric, rationale or scoring field can reach a learner, no
selected option, content hash or concept id can ride the bounded outbox fact, an extra key can never change a
policy hash, and the historical baseline carries exactly the T7 members and no Preparation key:

- `ExamScoringPolicy` of `shared/exam-scoring-policy.v1.json` (`ruleKind` is a closed enum; `netScale` is pinned to 2);
- every object `$def` of `shared/assessment.v1.json` (attempt question / response / view, result section / view,
  historical result section / view, the two request bodies), closed at every level under the verbatim learner key ban;
- the payload, section and question objects of `events/assessment-attempt-completed.v1.json` (the envelope stays open,
  tolerant reader, on top of `EventEnvelope`);
- every object `$def` of `queries/assessment.get-historical-results-baseline.v1.json` (request, response, user, exam,
  subject result, topic result).

A field added to any of these later is a **deliberate contract change** (a new versioned file), never an additive
one; so is a change of the T7 encodings or member set behind the per-record hash, of the policy hash input or of the
policy id derivation. `outcome` and `ruleKind` are closed vocabularies; a new value is a new version. The OPPOSITE
holds for the legacy VALUE domains of the baseline query: `type` and the legacy subject / topic ids are OPEN strings
within their DDL bounds (VARCHAR(32) / VARCHAR(128)), so a new legacy value is never a contract change and never fails
the query.

## Breaking change — NEW versioned file

- remove or rename a field, or make an optional field required;
- narrow or change a field type; remove an enum member;
- change an event's `eventType` string; bump the pinned envelope major.

Procedure:

1. copy the module to `*.v2.json`; bump `x-contract.version` / `envelopeMajor` /
   the `$id` suffix / the version `pattern`;
2. keep `*.v1.json` until every consumer has migrated;
3. add the v2 file (discovery + coverage are automatic; the aggregate
   `index.json` must reference it);
4. run `npm run contracts:generate`, update `neutral-parity.ts`, migrate
   consumers, then retire v1 in a later change.

Producers are **not** required to emit v1 and v2 forever — a deprecation window
plus producer-side adaptation is sufficient (§C12.1).

## Generated-target versioning

Generated files are never hand-edited and never versioned independently of the
schema — they are a pure function of `contracts/schema/` at a given commit.
`npm run contracts:check` fails on drift **or an orphan generated file**. The
`@kpss/contracts` package version is unaffected by contract evolution during
Wave 1.

## Migration-window compatibility

During the transition (roadmap §M9.1): a Node consumer may hold **both** the
hand-written `@kpss/contracts` type and the generated neutral type. The
compile-time lock (`packages/contracts/src/neutral-parity.ts`) and the runtime
harness assert they stay structurally equivalent. The hand-written type remains
authoritative until a contract is explicitly cut over.

## NOT versioned here

Retry / idempotency semantics for commands. `progress.submitSrReview` explicitly
records (`x-contract.retrySafety`) that retry-safety is **not guaranteed** by
this contract; adding a real mechanism is future work outside M9.1.
