# `contracts/` — language-neutral cross-runtime contract pipeline

Roadmap item: **M9.1 — Language-neutral contracts** / **M11 Wave 1 deliverable 1**
(`docs/architecture/MIGRATION_ROADMAP.md`). Status: **resolved for Wave 1 local
implementation** (§M8.1 `DEV_READY`). No production authority moves here.

## Why this exists

`@kpss/contracts` is a TypeScript package. That is fine **for Node** but a
TypeScript import cannot be the cross-runtime source of truth once Spring (Java/
Kotlin) and Go contexts exist (`PLATFORM_ARCHITECTURE.md` §RTM20, §C9). This
directory holds the **canonical, language-neutral definition** of the contracts
that cross a runtime boundary, plus a deterministic generator that produces typed
targets for every runtime the roadmap names.

```
contracts/
  schema/                          CANONICAL SOURCE — JSON Schema, Draft 2020-12. Edit here.
    shared/ events/ commands/ queries/
    index.json                     aggregate root; every resource MUST be reachable from it
  codegen/
    registry.mjs                   discovery + $id ↔ path validation + coverage (M1)
    resolve.mjs                    standards-compliant Draft-2020-12 graph resolution (ajv 2020, no bundler)
    bundle.mjs                     hardened bundler → one local #/$defs/ document (fail-closed)
    ir.mjs                         bundle → language-agnostic intermediate representation
    emit.mjs                       IR → Java / Kotlin / Go (deterministic, dependency-free)
    generate.mjs                   orchestrator + `--check` (stale / missing / ORPHAN detection)
  generated/                       GENERATED — DO NOT EDIT. Committed for drift + orphan detection.
    java/dev/kpssos/contracts/generated/*.java   one public type per file (valid Java layout)
    kotlin/Contracts.kt   go/contracts.go   manifest.json
  conformance/                     language-neutral GOLDEN vectors read by BOTH the Java and TypeScript suites
  VERSIONING.md                    contract evolution + envelope-major rules
```

The **TypeScript** target is generated into `packages/contracts/src/generated/`
(via `json-schema-to-typescript`) and re-exported through `@kpss/contracts`
(namespace `generated`, or the `@kpss/contracts/generated` subpath).

## Resource identity (standards-resolvable)

Every schema resource has a canonical `$id`:

```
https://contracts.kpss-os.dev/schema/<path relative to contracts/schema/>
```

Cross-resource references use that **absolute canonical URI** plus a
`#/$defs/<Name>` fragment. This makes the whole graph resolvable by a plain
Draft 2020-12 resolver (`resolve.mjs` proves it with ajv 2020, offline, no
custom bundler). `registry.mjs` derives the expected `$id` from each file's path
and fails closed on any mismatch, so an unregistered or misplaced schema cannot
enter the pipeline, and the discovered set must exactly equal the set reachable
from `index.json` (no orphan schema, no dangling reference).

The bundler (`bundle.mjs`) is a mechanical convenience only — it fails closed on
a foreign/unregistered resource, an unknown resource, an unknown `$defs` name, a
duplicate `$defs` name, and it preserves Draft-2020-12 `$ref`-sibling
**conjunctive** semantics (a sibling never overrides its referenced target; an
inlined scalar may carry only annotation siblings).

## The neutral IDL: JSON Schema (Draft 2020-12)

Chosen from the roadmap's product-open candidate set (JSON Schema / Protobuf /
OpenAPI / AsyncAPI — M42):

- **Zero impedance with the current stack.** Every current service speaks
  JSON/HTTP and the `EventEnvelope` is already a plain JSON object.
- **Zero-cost, zero-lock, Windows-friendly toolchain.** `json-schema-to-typescript`
  for TS + a small in-repo IR-driven emitter for Java/Kotlin/Go — no `protoc`,
  no JVM, no `buf`, no schema registry, no SaaS. Deterministic given pinned
  versions.
- **Covers events *and* command/query** in one representation.
- **Tolerant-reader evolution** (§C12) is native.

Rejected: **Protobuf** (native toolchain, binary wire model, proto3 optionality
erases required/optional parity); **OpenAPI** (HTTP-endpoint shaped, awkward for
events); **AsyncAPI** (message-only, needs a second spec, weaker Java/Go models).
Full context: `docs/architecture/MIGRATION_ROADMAP.md` §M42.

## Commands

```
npm run contracts:generate   # clean + rebuild every target from contracts/schema/
npm run contracts:check      # fail on stale / missing / ORPHAN output; ZERO writes
```

## Parity + guarantees

- `packages/contracts/src/neutral-parity.ts` — compile-time lock: every generated
  TS type is structurally equivalent to (or compatible with) the legacy type it
  mirrors, plus fail-closed proofs. Enforced by `npm run typecheck`.
- `packages/contracts/src/__tests__/neutral-contracts.test.ts` — runtime harness:
  standards resolution, foreign-ref rejection, `$ref`-sibling conjunction,
  registry coverage, orphan/stale/missing detection, double-generation
  determinism, data-level field-loss / required-optional / enum-wire
  preservation, contract-major ↔ envelope-semver-major enforcement, real
  `study.session.completed` outbox-payload conformance,
  `study.session.completed` **v1 (historical Core) / v2 (authoritative Progress
  producer)** coexistence, and Java/Kotlin/Go semantic gates (with an
  opportunistic native compile that skips when the toolchain is absent).
- `src/db/__tests__/domain-outbox.integration.test.ts (28b)` — validates the
  ACTUAL persisted `domain_outbox` row against the canonical schema when a TEST
  DB is available.
- Shadow consumer: `services/progress-api/src/routes/reviews.ts`.

## Truthfulness note (Codex H2)

`progress.submitSrReview` does **NOT** claim retry/idempotency safety. The
current `progress-api` route re-applies on every call (no request key, no
`(sr_item_id, day)` uniqueness). `x-contract.retrySafety` says so explicitly. A
dedicated idempotency mechanism is future work and is not owned by M9.1.

## M9.2 — event envelope normalization

`shared/event-envelope.v1.json` is the canonical §C9 envelope. The M9.1 seven
fields stay as the **tolerant-reader base** (`EventEnvelope` — a legacy envelope
still validates); the M9.2 metadata is added **compatibly** as optional-additive
(§C12.1): `correlationId`, `causationId` (`string | null`), `aggregateType`,
`aggregateId`, `aggregateVersion` (= §C10 `stream_sequence` — the same
producer-assigned signal, present **only** for a genuinely ordered stream, never
fabricated), `traceparent`, `tracestate`. `EnrichedEventEnvelope` is the shape a
**new** producer emits (lineage + aggregate identity always present).

**Two intentionally-distinct correlation domains (rolling migration):**

| Shape | `correlationId` domain | scalar |
|---|---|---|
| `EventEnvelope` (tolerant base) / `NormalizedEventEnvelope` | any non-empty (non-whitespace) string — exactly the pre-M9.2 `traceId` acceptance | `LegacyCompatibleCorrelationId` |
| `EnrichedEventEnvelope` (new producer) | strict bounded `LineageId` — `^[A-Za-z0-9_-]{1,64}$` (§O10) | `LineageId` |

This is why `upgradeLegacyEventEnvelope` can copy a historical `traceId` such as
`"legacy:trace:123"` **verbatim** into `correlationId` and the result still
validates, while a new producer's `correlationId` is held to the strict domain.

- Legacy-upgrade rule (`packages/contracts/src/events.ts` `upgradeLegacyEventEnvelope`):
  `correlationId = correlationId ?? traceId` **character-for-character** (never
  sanitized / truncated / hashed / normalized); `causationId = causationId ?? null`;
  aggregate / sequence / trace context are **never** invented. Output is
  re-validated against the tolerant contract.
- **`createEnrichedEventEnvelope`** — the STRICT new-producer factory:
  `aggregateType` + `aggregateId` are mandatory parameters, `correlationId` must
  resolve to a strict `LineageId` (no `traceId` fallback), `causationId` must be
  an explicit valid `LineageId` or `null` and never `== eventId` / `== correlationId`,
  `traceparent` / `aggregateVersion` are validated. Throws otherwise.
- `createEventEnvelope` is the TOLERANT / compatibility / test factory only —
  **not** strict new-producer enforcement.
- `EventPublisher.publish` / `publishBatch` accept **only** `EnrichedEventEnvelope`
  (compile-time). Consumer readers stay tolerant.
- W3C `traceparent`: `trace.ts` `parseTraceparent` and the `W3CTraceparent` JSON
  Schema enforce the **same** domain (parity-tested): lowercase hex only (not
  lower-cased into validity), no `ff` version, no all-zero trace-id / parent-id,
  no trailing fields on version `00`, trailing fields allowed on future versions.
- **Not** in M9.2: any event transport, the outbox relay (M9.3), a broker
  client, a consumer worker, or a `domain_outbox` schema change.

## Wave 2 W2-A — Account Lifecycle Stage-1 contracts

`MIGRATION_ROADMAP.md` §M12.4 Stage 1 ("Account Lifecycle contract + `account.*`
events defined + contract tests green"). This is the first Spring business
bounded context, but W2-A adds **only the neutral contract surface** — no Spring
context, no DB / Flyway, no Supabase Admin call, no producer / consumer, no
authority-state advance. Supabase Auth stays the identity authority (§FTA7);
`user_id` is the `sub` UUID; `profiles.ke_role` is **not** here (§FTA6).

| Module | Kind | Canonical basis |
|---|---|---|
| `shared/account-standing.v1.json` | shared | §FTA6 / §M12.1 — `AccountStanding` + the `active` / `suspended` / `pending_deletion` / `terminated` state enum (exact wire literals) |
| `events/account-registered.v1.json` | event | §M12.2 — identity-registration propagation for lazy `active` init; consumed idempotently; no producer wired in W2-A |
| `events/account-status-changed.v1.json` | event | §M12.1 / §FTA6 — backbone standing event; payload = `{ userId, standing, change }` with the §FTA6 discriminator (`suspended` / `reactivated` / `deletion_requested` / `terminated`); sufficient for a local security projection without a sync lookup. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41 "events idempotent by status version") so the contract **requires** the canonical `aggregateVersion` ordering primitive — the incrementing counter is Stage 2+ business work, the field requirement is not deferred |
| `events/account-deletion-requested.v1.json` | event | §M40.1 / §FTA35 — the accepted deletion **request** / tombstone transition; NOT a completed deletion. `aggregateVersion` stays optional in the contract; the V014 producer emits it (the version its request transition wrote) |
| `events/account-deletion-cancelled.v1.json` | event | W2-OWN-1 (decided 2026-11-11 by delegated owner authority) — the owner cancelled an accepted deletion request inside the grace window; payload = `{ userId, restoredStanding }` (the standing before the request). **Requires** `aggregateVersion`, which it shares (with its `correlationId`) with the paired `account.status.changed` of the same cancellation. Producer: V015 `cancel_account_deletion(uuid, bigint, text, integer)` |
| `events/account-restrictions-changed.v1.json` | event | W2-OWN-2 (decided 2026-11-11 by delegated owner authority) — a staff principal set / cleared one platform-global restriction (`global_lock` / `step_up_required`); payload = `{ userId, restriction, change, restrictions }` (the full set after the change). **Requires** `aggregateVersion` on the same per-account sequence as `account.status.changed`. Producer: V014 `change_account_restriction` |
| `commands/account.request-deletion.v1.json` | command | §FTA6 / §FTA35 / §M12.1 — user-facing self-service; **no request body** (subject = the authenticated principal) |
| `commands/account.suspend.v1.json` | command | §M12.3 / Phase-12 — admin `SuspendAccount`; request carries only the target `userId` |
| `commands/account.reactivate.v1.json` | command | §M12.4 Stage 6 / §FTA6 `reactivated` — admin `ReactivateAccount` |

All events reuse the M9.2 enriched `EventEnvelope` (no second envelope); each
concrete event pins its envelope MAJOR to `x-contract.version` (1). Contract
tests: `packages/contracts/src/__tests__/account-lifecycle-contracts.test.ts`
(+ the shared harness in `neutral-contracts.test.ts` and the compile-time locks
in `neutral-parity.ts`).

**Deferred (not canonically required at Stage 1):** a synchronous
`GetAccountStanding` query (§FTA6 — "no synchronous per-request call"), the
platform-global account-security-restriction vocabulary (§SEC15 — "may"), and any
`TerminateAccount` / `CancelAccountDeletion` command. **Open domain rules** (not
locked by W2-A): the exhaustive transition matrix, whether `pending_deletion` can
be cancelled, whether `terminated` can ever reactivate, and who may terminate
directly. *(Since resolved for Wave 2 by W2-OWN-1 / W2-OWN-2, decided 2026-11-11 by
delegated owner authority — see `docs/architecture/WAVE2_CLOSURE.md`: the matrix and
the restriction vocabulary are now fixed, and the two v1 event contracts above were
added; no command contract was added.)*

## Wave 5 W5-C — Knowledge Engine contracts, `content_hash` and JCS

`docs/architecture/WAVE5_EXECUTION_BRIEF.md` §4 "W5-C" (plan `WAVE5_KE_QB_PLAN.md`
§2.2 / §2.3, roadmap §M15). Contract surface only: no Core fact producer, no relay, no
Spring KE runtime is wired by these files. Core stays the KE authority (§M15.1 SHADOW).

| Module | Kind | What it pins |
|---|---|---|
| `shared/knowledge-engine.v1.json` | shared | scalars `KeLowerUuid` / `KeSha256Hex` / `KeSemver`; the KE enums, each EXACTLY the Core single source (`src/domain/knowledge-engine/shared/{enums,roles}.ts`); the closed 28-value `KeAuthoringOp` (brief C6); `KeAuthoringTable` (31 Core KE tables + the role mirror, in FK / snapshot order); the four CLOSED published bodies and their `oneOf` on `kind` |
| `events/knowledge-engine-legacy-mutation-recorded.v1.json` | event | the Core KE fact: one per committed op, one global stream (`aggregateType` `knowledge_engine_authoring`, `aggregateId` `global`, gapless `aggregateVersion`); payload `op, actor, input, generated, effects[], publication?, validationResults?`; producer `kpss-core` |
| `events/knowledge-engine-content-version-published.v1.json` | event | the Spring ContentVersion event: identity + `contentHash` + kind + sequence + publish time, never the body (brief C12); aggregate = the artifact, `aggregateVersion` = `publishSequence` |
| `queries/knowledge-engine.get-authoring-snapshot.v1.json` | query | the snapshot page format at watermark W: FK-ordered table pages, the row encoding, `SNAPSHOT_STALE` / `INVALID_CURSOR`; transport **NOT BOUND** (operator files) |
| `queries/knowledge-engine.get-concept-usability.v1.json` | query | bounded `uniqueItems` ids → per-id lifecycle status, redirect target, `USABLE` / `NOT_USABLE` / `UNKNOWN`; transport **NOT BOUND** |

**`content_hash` (tech-lead decision T4).** `content_hash = lowercase hex sha256 of the
UTF-8 bytes of the RFC 8785 (JCS) canonical JSON of the KePublishedArtifactBody`. Member
names sort by UTF-16 code units; strings use the `JSON.stringify` escaping (U+2028 /
U+2029 literal); numbers are the ECMAScript form of the IEEE 754 double (full RFC 8785
numbers, not integer-only). Fail closed on a non-finite number, a lone surrogate, U+0000,
a duplicate member name and `undefined`. TypeScript: `keCanonicalJson()` in
`packages/contracts/src/knowledge-engine-canonical-json.ts` (no `node:` import) and the
sha256 / deterministic ContentVersion id in `src/lib/knowledge-engine/content-hash.ts`.
The Spring `KeCanonicalJson` is a hand-written serializer held to the same goldens.

**Producer size check.** The legacy fact producer checks the **UTF-8 byte length of
`JSON.stringify(envelope)` ≤ 262 144** before it inserts the fact, and fails closed with
`ENVELOPE_OVERSIZE` (the op rolls back; a fact is never truncated). The database CHECK is
only a backstop. An envelope with no RFC 8785 form fails with `NON_CANONICAL_JSON`.

**Golden vectors** (`contracts/conformance/knowledge-engine.*.golden.json`, synthetic ids):
`content-hash` (canonicalization incl. UTF-16 vs code-point member order, control
characters, U+2028, the number forms 0.1 / 1.5 / `100.0` / `1.50` / 1e21 / 1e-7 / 5e-324 /
−0 / 2^53 / 2^53+1, `rejected[]` with codes, all four body kinds with their hashes, and
the `ContentVersionIdentity` vectors, cross-checked against Java
`UUID.nameUUIDFromBytes` / `MessageDigest`), plus one golden per contract. Contract
tests: `packages/contracts/src/__tests__/knowledge-engine-{contracts,canonical-json}.test.ts`,
`src/lib/knowledge-engine/__tests__/content-hash.test.ts` (+ `neutral-contracts.test.ts`
and the compile-time locks in `neutral-parity.ts`). The Java `KnowledgeEngineContractTest`
and `KeCanonicalJsonGoldenTest` follow once the Spring KE module exists.

## Wave 5 W5-L — Question Bank authoring commands and the published event

`docs/architecture/WAVE5_EXECUTION_BRIEF.md` §4 "W5-L" (plan `WAVE5_KE_QB_PLAN.md` §2.4,
roadmap §M15.3 / FTA16; corrections C14 / C15 / C16, decisions T7 / T9 / D4, window decisions
W2-7 / W2-9). The producer and the command handler are the Spring Question Bank module
(`platform-question-bank`, application service `QuestionBankAuthoringService`); every
command transport is **NOT BOUND** (in-process port; the actor is the authenticated principal
supplied by the caller's transport, never a payload field).

| Module | Kind | What it pins |
|---|---|---|
| `commands/question-bank.create-question.v1.json` | command | create an AUTHORED question (status `draft`, revision 1); also the shared authoring vocabulary: `QuestionBankLowerUuid`, subject / status / difficulty / rationale-release vocabularies (each EXACTLY the V017 CHECK list), the draft (authoring plane: it holds `correctOptionPosition`, `rubric`, `rationale`), the closed exam mapping (brief C14) and the 11 typed failure codes |
| `commands/question-bank.revise-question.v1.json` | command | append revision latest + 1 (`basedOnRevision` optimistic check); `published → draft` starts a new draft cycle |
| `commands/question-bank.submit-question-for-review.v1.json` | command | `draft → review` for the latest revision |
| `commands/question-bank.review-question.v1.json` | command | append-only review, four-eyes (reviewer ≠ revision author); approve / rework / reject → approved / draft / rejected |
| `commands/question-bank.publish-question.v1.json` | command | `approved → published`; mints the immutable QuestionVersion (gapless sequence, deterministic version / option ids), its secret row, its exam mappings and the event in ONE transaction; four-eyes-before-publish (W2-9) |
| `events/question-bank-question-version-published.v1.json` | event | aggregate = the question (`question_bank_question`, `aggregateVersion` = `publishSequence`); CLOSED payload of identity + learner-safe ids only (no answer key, rubric, rationale, stem or option text); plus the closed content-hash input `QuestionBankPublishedQuestionBody` |

**`contentHash`.** sha256 (lowercase hex) of the UTF-8 bytes of the RFC 8785 canonical JSON
of the version's `QuestionBankPublishedQuestionBody` — exactly its learner-safe stored content
(question id, subject, stem, options {id, text} in stored order, difficulty, ascending concept
ids, release policy, released rationale). The answer key is deliberately excluded: with at most
11 options a hash over the key would reveal it. TypeScript uses the W5-C `keCanonicalJson`;
the Spring domain has its own canonical writer held to the same goldens.

**Golden vectors** (`contracts/conformance/question-bank.*.golden.json`, synthetic ids):
`question-version-published` (identity vectors, three draft → body / canonical / hash /
payload / secret scenarios, valid and rejected events, rejected bodies, the lifecycle and the
command roles) and `commands` (valid / rejected requests and responses of all five commands).
Contract tests: `packages/contracts/src/__tests__/question-bank-contracts.test.ts` (+
`neutral-contracts.test.ts` and the compile-time locks in `neutral-parity.ts`) and the Java
`QuestionBankContractTest` in `platform-question-bank`.

## Wave 5 W5-M — derived question artifacts and the answer-key leak contract

`docs/architecture/WAVE5_EXECUTION_BRIEF.md` §4 "W5-M" (plan `WAVE5_KE_QB_PLAN.md` §2.4,
roadmap M15.4 exit item "contract test proves no answer-key leakage"; correction C16,
decisions T6 / T7 / D3, window decision W2-6). One shared module, no transport bound:

| Module | Kind | What it pins |
|---|---|---|
| `shared/question-delivery.v1.json` | shared | `LearnerQuestionArtifact` (Content Delivery) and `AttemptServingQuestionSnapshot` (Assessment attempt serving): the two LEARNER-FACING artifacts derived from one QuestionVersion, closed at every level; `SecureGradingArtifact` + `SecureGradingAnswerKey` (secure plane: answer key, rubric, both rationales); `KeAssessmentLearnerProjection` (+ option / edge / edge-type) — the allow-list learner projection of a KE `assessment` block (D3) |

The Spring producer is `questionbank.derivation.QuestionArtifactDeriver` — the only reader of
`question_version_secret`, through the secure DataSource (T6); `questionbank.delivery` reads
derived artifacts only (W2-6). V017 has no derived-artifact table, so artifacts are derived on
read. The KE projection is `knowledgeengine.projection.AssessmentDeliveryProjection`.

**The learner key ban** (C16 — scoped to the learner artifacts and the QB published event,
never global): no property name matching `answer*`, `correct*`, `is_correct`, `rubric*`,
`unreleased*`, `answer_rationale`, `solution*`, `grading*`, `explanation*`, `why_wrong`,
`distractor(s)`, `misconception*`, `scoring*` (case-insensitive) at any depth.

**Golden vectors** (`contracts/conformance/question-delivery.*.golden.json`, synthetic):
`artifacts` (canary scenarios: published rows, secret rows, event payloads, the three derived
artifacts, secret sentinels, the every-correct-position permutation set and rejected pairs) and
`ke-assessment-projection` (blocks + edges with sentinels in stripped material, projections and
rejected blocks). Leak suite: `packages/contracts/src/__tests__/answer-key-leak.test.ts`,
`services/content-api/src/__tests__/content-api.test.ts` (public route scan),
`packages/study-content/src/__tests__/content-drift.test.ts` (test 6) and the Java
`AnswerKeyLeakContractTest` / `LearnerSafetyTest` / `QuestionArtifactDerivationIT` /
`QuestionBankArchTest` (`platform-question-bank`) and `AssessmentDeliveryProjectionTest`
(`platform-knowledge-engine`).

## Wave 6 W6-C — content delivery generation store and owner-fetch publication reads

`docs/architecture/WAVE6_EXECUTION_BRIEF.md` §4 "W6-C" (corrections C3 / C6 / C7 / C8 / C9 / C20,
decisions T1 / T2 / T3 / T5 / T9, owner decisions D-W6-2 / D-W6-6 / D-W6-13). Four modules, one
registration commit (the only contract-registry holder in Wave 6):

| Module | Kind | What it pins |
|---|---|---|
| `shared/knowledge-engine-delivery.v1.json` | shared | `KeDeliveryBody` (concept / fact_node verbatim, block `{type, body}`, page `{blocks}`), `KeDeliveryBlockBody`, `KeDeliveryPageBody`, `KeDeliveryResolvedBlock`, `KeDeliveryProjectionVersion` = `ke-delivery-v1` (T9, produced in Spring by W6-K) |
| `shared/content-delivery.v1.json` | shared | the file generation store (T1): `DeliveryManifest` (+ entry, sources, backbone cursor), the Class-B pointer `DeliveryPointer` (`CURRENT.json`), and the artifact bodies `DeliveryCatalogArtifact`, `DeliveryTopicArtifact`, `DeliverySecureGamePoolArtifact` (server-only), `KeContentVersionDeliveryArtifact` (= the KE query response), `LearnerQuestionDeliveryArtifact` (= the QB query response, server-only in Wave 6) |
| `queries/knowledge-engine.get-content-version-delivery.v1.json` | query | owner-fetch body read for one published KE ContentVersion: `{contentVersionId}` → `{contentVersionId, artifactKind, artifactId, publishSequence, contentHash, deliveryProjectionVersion, deliveryBody, deliveryHash, resolvedBlocks}`; failures `NOT_FOUND` / `NOT_DELIVERABLE` / `INTEGRITY_FAILURE` / `FORBIDDEN`. Transport: internal GET (W6-S), caller `content-api` only, off by default |
| `queries/question-bank.get-learner-question-artifact.v1.json` | query | owner-fetch body read for one published QuestionVersion: `{questionVersionId}` → `{questionVersionId, questionId, publishSequence, rationaleReleasePolicy, contentHash, artifact: LearnerQuestionArtifact}`; failures `NOT_FOUND` / `FORBIDDEN`. Transport: internal GET (W6-T), caller `content-api` only, off by default |

**Identity (T2, C8).** `artifactKey` = lowercase hex sha256 of the RFC 8785 (JCS) bytes of the
artifact body; `manifestKey` = sha256(JCS(manifest)); `deliveryHash` = sha256(JCS(deliveryBody)).
Source ids and content hashes are provenance fields of a manifest entry, never cache keys.

**Schema-level rules (D-W6-13).** A manifest entry of kind `secure_game_pool` or `learner_question`
is always `visibility: "secure"`, every other kind always `"public"`; per kind the logical key and
provenance are fixed (`catalog` → `"catalog"`, `secure_game_pool` → `"secure_game_pool"`, `topic` →
the slug, `ke_content_version` / `learner_question` → the owner version id with its publish
sequence and source hash, `ke_content_version` → `projectionVersion: "ke-delivery-v1"`); `READY`
entries carry an artifact key and no reason, `HELD` entries a reason and a key or `null` (an owner
answer `NOT_DELIVERABLE` has no deliverable body). The runtime predicates
(`packages/contracts/src/content-delivery-contracts.ts`) add the `logicalKey === sourceVersionId`
equality and the sorted / unique entry order.

**Answer-key ban (C16 scoping, extended).** `DeliveryCatalogArtifact`, `DeliveryTopicArtifact`,
`knowledge-engine-delivery.v1`, `KeContentVersionDeliveryArtifact` and
`LearnerQuestionDeliveryArtifact` carry no learner-banned property name at any depth (the open
block `body` is guarded by the value-level scan in Spring, the materializer and the route tests);
`DeliverySecureGamePoolArtifact` is exempt and marked `x-visibility: server-only`.

**C20.** The `x-contract.source` text of six produced events (`account.status.changed`,
`curriculum.curriculumVersionPublished`, `examCatalog.examVersionPublished`,
`preparation.preparationCreated`, `knowledge_engine.content_version.published`,
`knowledge_engine.legacy.mutation_recorded`) no longer says "NOT YET IMPLEMENTED"; payload shapes
are byte-unchanged (pinned digests in the contract test).

**Golden vectors** (synthetic): `contracts/conformance/content-delivery.manifest.v1.golden.json`
(g0 / g1 manifests, pointers incl. a pinned rollback, rejected entries / manifests / pointers),
`content-delivery.artifacts.v1.golden.json` (one artifact per kind with its key, rejected bodies),
`knowledge-engine.get-content-version-delivery.v1.golden.json` (published bodies → responses,
assessment projection with `edges: []`, secret sentinels, failures, rejections) and
`question-bank.get-learner-question-artifact.v1.golden.json` (W5-M scenarios → responses whose
rebuilt published body hashes to `contentHash`). Tests:
`packages/contracts/src/__tests__/{content-delivery-contracts,publication-read-contracts,answer-key-leak,neutral-contracts}.test.ts`
and the compile-time locks in `neutral-parity.ts`.

## Wave 11 W11-C — FinalizeGameSession, game.session.completed, notification.created

`docs/architecture/WAVE11_EXECUTION_BRIEF.md` §4 "W11-C" (D-W11-2, D-W11-12, D-W11-13, D-W11-14).
Three modules, one registration commit (the contract-registry holder of the W6 R2 window). All three
are CONTRACT ONLY here: producers, relays and the consumer are W11-G / W11-S / W11-R and are off by
default.

| Module | Kind | What it pins |
|---|---|---|
| `commands/game-core.finalize-session.v1.json` | command | `gameCore.finalizeSession`: request `{sessionId, finalizationVersion >= 1, source: user-finish | realtime-game, evidence: {answers: [{itemId, selectedIndex, elapsedMs}] (<= 200, ORDERED, unique itemId)}, requestedAt}` → response `{sessionId, finalizationVersion, status: COMMITTED | ALREADY_COMMITTED, evidenceDigest, result}` (`result` = the hand-written `GameResultDto`); failure `{code, message, storedVersion?}` with codes `FINALIZATION_CONFLICT` (carries `storedVersion: int | null`) / `SESSION_NOT_FOUND` / `SESSION_NOT_FINALIZABLE` / `EVIDENCE_INVALID`. Transport: internal POST (W11-G), `GAME_SERVICE_AUTH_CALLERS_JSON` callers, registered only with `GAME_FINALIZE_COMMAND_ENABLED=1` |
| `events/game-session-completed.v1.json` | event | `game.session.completed` v1 (= `EVENT_TYPES.GAME_SESSION_COMPLETED`), aggregate `game-session` / session id; closed payload `{sessionId, userId, mode, finalizationVersion, totalScore, correctCount, wrongCount, isPerfect, durationMs, completedAt}` |
| `events/notification-created.v1.json` | event | `notification.created` v1, aggregate `notification-source` / `sourceKey`; closed payload `{sourceContext: social, sourceKey (<= 128), recipientUserId, kind: social.follow | social.comment | social.like, params (<= 8 entries, identifier key <= 32, value <= 128), occurredAt}` |

**Evidence digest (D-W11-13).** `evidenceDigest` = lower-case hex sha256 of the canonical JSON of
the evidence (keys sorted recursively, ARRAY ORDER PRESERVED — combo scoring depends on the order).
The golden carries digest vectors, including the same answers reordered (a different digest).

**Unique itemId.** JSON Schema cannot express uniqueness of one property across array items:
`uniqueItems` rejects an exact duplicate answer, and the runtime predicate
`isGameCoreFinalizeSessionRequest` (and the owner) reject any repeated `itemId`. The golden marks
that single vector `predicateOnly`.

**Size bounds.** Both events are written to outboxes with `CHECK (pg_column_size(envelope) <= 8192)`.
Every free envelope string is bounded in these two contracts (`traceId` / `correlationId` /
`causationId` LineageId <= 64, `producer` <= 64, `version` <= 16, `tracestate` <= 512); each event
has a `*.max-size.golden.json` with every bounded string at its maximum (3-byte UTF-8 characters
where the pattern allows) whose serialized size must stay <= 6 144 bytes. `platform_event_backbone`
itself has no bound.

**Answer-key ban.** None of the three schemas or their goldens contains `correctIndex`,
`correctAnswer` or `explanation`; an evidence answer carries the choice only.

**Golden vectors** (synthetic): `contracts/conformance/game-core.finalize-session.v1.golden.json`,
`game-core.session-completed.v1.golden.json` (+ `.max-size`),
`notifications.notification-created.v1.golden.json` (+ `.max-size`). TS mirrors:
`packages/contracts/src/{game-finalize-session,game-session-completed-events,notification-created-events}.ts`.
Tests: `packages/contracts/src/__tests__/{game-finalize-session-contract,game-session-completed-contract,notification-created-contract,answer-key-leak,neutral-contracts}.test.ts`
and the compile-time locks in `neutral-parity.ts`.

## Wave 7 W7-C — the Learning facts, the digests and the combined baseline

`docs/architecture/WAVE7_EXECUTION_BRIEF.md` §4 "W7-C" (T4, T6, T19, T22, C4, C20, C29, C31, C32;
D-W7-2, D-W7-6, D-W7-20, D-W7-26, D-W7-27). Seven modules, one registration commit (the contract
registry holder of Wave 7 R1). CONTRACT ONLY here: the producer is W7-P (R2), the platform relay
W7-T (off by default), the baseline route W7-B and the Spring shadow W7-F (never wired in main).

| Module | Kind | What it pins |
|---|---|---|
| `shared/learning-legacy-values.v1.json` | shared | `TextDigest {sha256, length}` / `TextDigestOrNull` / `TagsDigest {sha256, count}` (T19) and the T22 value domains `LegacyCode24` (0-24 code points, open), `LegacyKey128` (0-128), `LegacySmallint` (-32768..32767), `LegacyDate` / `LegacyTimestamp` (fixed width, microseconds, or `UNREPRESENTABLE`), `LegacyTagsElement`, `LearnerLearningFactsAggregateType` |
| `events/topic-progress-changed.v1.json` | event | `topic.progress.changed` v1: `{userId, topicKey, deleted, cause: topic_completed / mastery_updated / cron_mastery / import_backup, state: {isCompleted, masteryScore, masteryComponents: digest of mastery_components::text or null, masteryCalculatedAt, createdAt, updatedAt} or null}` |
| `events/wrong-answer-changed.v1.json` | event | `wrong.answer.changed` v1: `{userId, wrongAnswerId, deleted, state: {subjectId, topicId, source: digest or null, difficulty, mistakeReason (inline, <= 128), correctReasoning: digest, tags: tags digest, status, consecutiveCorrect, examId, hasPhoto, createdAt, updatedAt} or null}` |
| `events/sr-review-recorded.v1.json` | event | `sr.review.recorded` v1: `{userId, srReviewId, reviewItemId, change: recorded / removed, review: {result, stepBefore, stepAfter, reviewedAt} or null}` |
| `events/study-session-state-changed.v1.json` | event | `study.session.state.changed` v1: the full `study_sessions` row (`taskId`, `source` digest and `createdAt` included, C4) or null |
| `events/sr-item-state-changed.v1.json` | event | `sr.item.state.changed` v1: the full `sr_items` row (raw codes, `createdAt` / `updatedAt`, C4) or null |
| `queries/progress.get-learning-baseline.v1.json` | query | `progress.getLearningBaseline` v1: request `{afterUserId?, limit 1..20}` → `{learners: [{userId, watermark: {studySessionStream, reviewItemStream, learningFactStream}, studySessions, wrongAnswers, srItems, srReviews, topicProgress}], nextAfterUserId}`; rows RAW (free text, `masteryComponentsText`, `masteryInputVersion` as BIGINT text), `hasPhoto` instead of `photo_path`; internal GET, caller `platform-learning` only |

**One stream.** All five facts ride `aggregateType` `learner_learning_facts`, `aggregateId` = the
learner, `aggregateVersion` = the gapless `learning_fact_stream.last_sequence` (required). The two
existing streams and their facts stay untouched for read-api.

**Lossless legacy values (T22).** Every value a legacy column can hold yields a contract-valid fact
and baseline row: empty / unknown codes, negative or off-ladder SMALLINTs and `UNREPRESENTABLE` dates
are valid, never clamped or placeholdered. The baseline route and the facts share one SQL projection
(`services/progress-api/src/domain/learning-legacy-values.ts`), and the contract test proves every
column shared by a baseline row and a fact state has the identical schema domain.

**Digests (T19).** `sha256` = lowercase hex SHA-256 of the UTF-8 bytes, `length` = the UTF-8 byte
count; the tags digest hashes the JCS (= `JSON.stringify`) array as `to_jsonb(tags)` renders it and
counts `cardinality(tags)`. `packages/contracts/src/learning-text-digest.ts` is a dependency-free
reference implementation, proven equal to Node `crypto`.

**Size bounds.** Every free envelope string is bounded (`traceId` / `correlationId` / `causationId`
LineageId <= 64, `producer` <= 64, `version` <= 16, `tracestate` <= 512); each fact has a
`*.max-size.golden.json` with every bounded code / key at its maximum width in 4-byte UTF-8 code
points, every digest present and every SMALLINT at -32768, whose serialized size stays <= 6 144
bytes under the 8 192-byte `domain_outbox` CHECK (measured at W7-C: 1 583 to 3 665 bytes).

**Bundler.** The five T22 scalar leaves are on the bundler's inline list, so every runtime renders
the plain primitive; the row-state `$defs` are `type: ["object", "null"]` so the generated Java
payload classes stay typed (W7-F validates with Jackson strict deserialization).

**C20.** `events/study-session-completed.v2.json` `x-contract.source` now names the real M9.3
outbox path instead of the stale "does NOT exist yet" claim (text only; shape unchanged).

**Golden vectors** (synthetic): `contracts/conformance/progress.{topic-progress-changed,wrong-answer-changed,sr-review-recorded,study-session-state-changed,sr-item-state-changed}.v1.golden.json`
(+ `.max-size`), `progress.get-learning-baseline.v1.golden.json`. TS mirrors:
`packages/contracts/src/{learning-text-digest,topic-progress-changed-events,wrong-answer-changed-events,sr-review-recorded-events,study-session-state-changed-events,sr-item-state-changed-events,learning-baseline-snapshot}.ts`.
Tests: `packages/contracts/src/__tests__/{learning-text-digest,learning-baseline-snapshot,topic-progress-changed-contract,wrong-answer-changed-contract,sr-review-recorded-contract,study-session-state-changed-contract,sr-item-state-changed-contract,neutral-contracts}.test.ts`
(shared harness `learning-fact-contract-harness.ts`) and the compile-time locks in `neutral-parity.ts`.

## Wave 8 W8-C — the Planner facts, the row digest and the combined Planner baseline

`docs/architecture/WAVE8_EXECUTION_BRIEF.md` §4 "W8-C" (T4, T6, T19, T22, C19; D-W8-2). Three
modules and one shared golden, one registration commit (the contract registry holder, pre-work
inside Wave 7 R2). CONTRACT ONLY here: the producer is W8-P, the platform relay W8-T (off by
default), the baseline route W8-B and the Spring shadow W8-F (never wired in main).

| Module | Kind | What it pins |
|---|---|---|
| `events/planner-program-day-state-changed.v1.json` | event | `planner.program-day.state.changed` v1: `{userId, programDayId, cause, dayDate, dayNumber (full SMALLINT, no 1..82), phase (open 0-32), isBuffer, isExamDay, isRestDay, note / editNote (digest or null), editedAt / closedAt (token or null), createdAt, updatedAt, rowSha256}`; also owns the shared `PlannerFactCause` (`provisioned` / `task_status_set` / `rest_day` / `carryover` / `sealed` / `reconciled` / `appended` / `imported`) and `LearnerPlannerFactsAggregateType` |
| `events/planner-task-state-changed.v1.json` | event | `planner.task.state.changed` v1: the full `tasks` row (`subjectKey`, `topicKey` <= 128 or `topicKeyOversize` digest, open `type` / `status`, `title` digest, `cancelNote` digest or null, carry link and count, tokens) + `rowSha256` + the RECORDED inputs `carryInput {completedQuestions, carryCountBefore, targetQuestionsBefore}` (carry source only) and `reconcileInput {progressTotal}` (reconcile only) |
| `queries/planner.get-planner-baseline.v1.json` | query | `planner.getPlannerBaseline` v1: request `{afterUserId?, limit 1..10}` -> `{learners: [{userId, plannerStreamPosition, plannerFactStreamPosition, days, tasks}], nextAfterUserId}`; rows RAW with free text raw PLUS its digest and each row's `rowSha256`; internal GET, caller `platform-planner` only |

**One stream.** Both facts ride `aggregateType` `learner_planner_facts`, `aggregateId` = the learner,
`aggregateVersion` = the gapless `planner_fact_stream.last_sequence`. `planner.day.changed` v1 and
its `learner_planner_days` stream stay byte-unchanged for read-api. In one transaction all task facts
precede all day facts (T4), so a sealed-day record sees every task of its transaction (T7).

**Recorded inputs (T4, C19).** Schema-level couplings (`dependentSchemas`, every field required):
`topicKey` non-null => `topicKeyOversize` null; `cause` other than `carryover` => `carryInput` null;
`cause` `reconciled` <=> `reconcileInput` non-null. A `rest_day` fact carries no input at all (the
rest-day move reads no progress total and resets the child's `carry_count` to 0).

**Row digest (T6).** `rowSha256` = SHA-256 of the UTF-8 canonical JSON (planner-api
`events/canonical-json.ts`: keys sorted recursively, `JSON.stringify`) of the row state = the fact
payload minus `cause`, `rowSha256` and the inputs, free text as digests. A baseline row and a fact
of the same legacy row carry the same digest. Shared golden: `contracts/conformance/planner.row-digest.v1.golden.json`
(canonical JSON byte for byte, escapes and non-BMP text included, plus the T2 topic-key forms) for the
TS reference `packages/contracts/src/planner-row-digest.ts`, planner-api (B, P) and Java (`PlannerRowDigest`, W8-D).

**Lossless legacy values (T22) and digests (T19)** reuse `shared/learning-legacy-values.v1.json`
(`LegacySmallint`, `LegacyDate` / `LegacyTimestamp` with `UNREPRESENTABLE`, `TextDigest`,
`TextDigestOrNull`); the open Planner codes are 0-32 code points (`VARCHAR(32)`).

**Size bounds.** Each fact has a `*.max-size.golden.json` with every bounded field at its widest
in 4-byte UTF-8 code points; its serialized size stays <= 8 192 bytes (T4; measured at W8-C:
2 055 bytes for the day fact, 3 433 for the task fact). The planner-api `domain_outbox` bound
(262 144 B) is unchanged.

**Golden vectors** (synthetic): `contracts/conformance/planner.{program-day-state-changed,task-state-changed}.v1.golden.json`
(+ `.max-size`), `planner.get-planner-baseline.v1.golden.json`, `planner.row-digest.v1.golden.json`. TS mirrors:
`packages/contracts/src/{planner-row-digest,planner-program-day-state-changed-events,planner-task-state-changed-events,planner-baseline-snapshot}.ts`.
Tests: `packages/contracts/src/__tests__/{planner-program-day-state-changed-contract,planner-task-state-changed-contract,planner-row-digest,planner-baseline-snapshot,neutral-contracts}.test.ts`
(shared harness `planner-fact-contract-harness.ts`) and the compile-time locks in `neutral-parity.ts`.

## Wave 10 W10-C — the AI Learner-Context read model, the tool invocation and the coach-ask transport

`docs/architecture/WAVE10_EXECUTION_BRIEF.md` §4 "W10-C" (D-W10-2, D-W10-5, D-W10-8, D-W10-10, D-W10-13,
D-W10-15, D-W10-19). Two modules and two goldens, one registration commit (the contract registry holder, agent CT,
before W10-T). CONTRACT ONLY here: the read model and its route are W10-P (off by default), the projection source
W10-A2, the tool gateway W10-T, the coach route W10-A2 and the Core forwarding W10-B (off by default).

| Module | Kind | What it pins |
|---|---|---|
| `queries/read-api.get-ai-learner-context.v1.json` | query | `readApi.getAiLearnerContext` v1: request `{userId}` -> `{status: ready / warming, preparationId, projectionVersion, today, sources[4]: {source, watermark, freshness}, todayActivity?, studySummary? (periodDays const 14, all-time sums), dueReviewsCount, todayProgram: {dayNumber, isRestDay, tasks: [{title, subjectKey, status}]}, recentExams: [{examDate, examType, totalNet}] (<= 5)}`; every property names its L4 table/columns in `x-field-source`; internal GET `/v1/internal/ai-learner-context`, caller `ai-api` only |
| `shared/ai-tool-invocation.v1.json` | shared | `ai.toolInvocation` v1: `{toolName, toolVersion >= 1, operationId (uuid), scope: {userId, preparationId or null}, args (open object), confirmation: {mode: confirm_required / suggest_only, confirmedAt or null}}`; "scope is server-derived; model-supplied scope keys are rejected (§AI19)"; no transport bound |

**Ready / warming.** `warming` exactly when the Preparation is unresolved or a source is `WARMING`; then no data
field is present (never a guess). `ready` requires a resolved Preparation, no warming source, and
`dueReviewsCount` / `todayProgram` / `recentExams`; `todayActivity` / `studySummary` may be left out of v1
by W10-P (WAVE10 §3.7 risk 4). Freshness maps `projection_checkpoints.stream_state`: LIVE -> fresh, GAP /
QUARANTINED -> stale, WARMING -> warming.

**Legacy parity (D-W10-13, D-W10-19).** `studySummary` mirrors the progress `ai-context` sums, which are all-time;
`periodDays: 14` is only Core's label. The exam line carries type, date and net (L4 has no exam name or duration,
D-W10-15). The task status and exam type sets equal `PlannerTaskStatus` / `AssessmentExamType`.

**Coach-ask transport (TS only).** `packages/contracts/src/ai-coach-orchestration.ts`: `POST /v1/internal/ai/coach/ask`,
caller `core`, closed body `{userId, threadId?, message (1..1000), image?}`, NDJSON `token`* then exactly one
`done {threadId, message, usage?}` or `error {message}` (the browser stream's shapes).

**Golden vectors** (synthetic): `contracts/conformance/read-api.get-ai-learner-context.v1.golden.json`,
`contracts/conformance/ai-tool-invocation.v1.golden.json`. TS mirrors:
`packages/contracts/src/{ai-learner-context,ai-tool-invocation,ai-coach-orchestration}.ts`.
Tests: `packages/contracts/src/__tests__/{ai-learner-context-contract,ai-tool-invocation-contract,ai-coach-orchestration-contract,answer-key-leak,neutral-contracts}.test.ts`
and the compile-time locks in `neutral-parity.ts`.

## Wave 9 W9-C — the Assessment contracts: scoring policy, learner views, attempt-completed fact, historical baseline

`docs/architecture/WAVE9_EXECUTION_BRIEF.md` §4 "W9-C" (T2a, T6, T7, T8, T9, T10, D-W9-1, D-W9-3 … D-W9-8). Four
modules and nine goldens, one registration commit (the contract registry holder, agent CB, before W9-B). CONTRACT ONLY
here: the scoring policy is stored and registered by W9-K, the attempt engine and the outbox producer are W9-E, the
learner routes W9-P (off by default), the baseline route W9-B, the backfill W9-H and the parity W9-R.

| Module | Kind | What it pins |
|---|---|---|
| `shared/exam-scoring-policy.v1.json` | shared | `examCatalog.scoringPolicy` v1: `{id, examVersionId, ruleKind: NET_WRONG_PENALTY, wrongAnswersPerDeduction 1..32767, netScale 2, policyHash, provenance (1..500)}`; `policyHash = sha256(JCS({examVersionId, netScale, provenance, ruleKind, wrongAnswersPerDeduction}))`, `id` = UUID v3 of `kpss-os:exam-catalog:v1:scoring-policy:<examVersionId>:<policyHash>`; KPSS v1 = 4 wrong answers per deduction, scale 2 |
| `shared/assessment.v1.json` | shared | `assessment.learnerViews` v1: `LearnerAttemptView {attemptId, status, questions[{position, snapshot: AttemptServingQuestionSnapshot}], responses[{questionVersionId, selectedOptionId or null}]}`, `LearnerResultView {attemptId, submittedAt, sections[{subject, rightCount, wrongCount, blankCount, net}]}`, `HistoricalResultView {id, origin, resultDate, name, publisher, type, totalQuestions, sections[{sectionKey, curriculumSubjectId, mappingStatus, counts, net}]}`, `StartAttemptRequest {questionVersionIds 1..120 unique}`, `RecordAnswerRequest {selectedOptionId or null}` |
| `events/assessment-attempt-completed.v1.json` | event | `assessment.attempt.completed` v1, producer `kpss-platform-assessment`, aggregate `assessment_attempt` (= `attemptId`, `aggregateVersion` 1); payload `{attemptId, userId, preparationId, examVersionId, scoringPolicyId, completedAt, sections[{subject, correct, wrong, blank, net}] (<= 5), questions[{questionVersionId, outcome}] (<= 120)}` |
| `queries/assessment.get-historical-results-baseline.v1.json` | query | `assessment.getHistoricalResultsBaseline` v1: `GET /v1/internal/exams/historical-results-baseline?afterUserId=&limit=1..20` -> `{users[{userId, watermark, exams[T7 record]}], nextAfterUserId}`; caller `platform-assessment` only (central ceiling `ASSESSMENT_BASELINE_ONLY_CALLER_IDS`) |

**Learner key ban (T10, D-W9-8).** The learner views obey `QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY` verbatim: counts
are `rightCount` / `wrongCount` / `blankCount` / `net`, and the learner's own selections are `responses` (an `answers`
key would trip the ban). No view carries the answer key, a rubric, a rationale, a per-question outcome or a
scoring-policy field, even after submit. The event and the baseline query are server-only (outside the scoped ban)
and still carry no key, selected option, rubric or rationale (`answer-key-leak.test.ts` "W9-C").

**Payload bound (T6).** Per question the event carries ONLY `{questionVersionId, outcome}`; the content hash and the
concept ids are read from the immutable Assessment `pinned_question` row. The max-size golden (n = 120, every bounded
envelope string at its maximum) serializes to 11 434 bytes, under the 12 288-byte headroom and the foundation
`platform_outbox` CHECK `pg_column_size(envelope) <= 16384` (W9-E proves the real jsonb insert).

**T7 record hash.** Every baseline exam carries exactly the T7 members: 6-digit `Z` timestamps formatted in SQL,
verbatim free text (`""` is not `null`), the RECORDED `NUMERIC(5,2)` net as a JSON number; in the hash `net` is a
2-fraction-digit string and subjects / topics are sorted in ordinal UTF-16 order. The TS helper
(`computeAssessmentHistoricalRecordHash`) reproduces W9-L's frozen `w9-historical-record-hashes.v1.json` byte for byte.
Value domains follow the exams DDL (a legal legacy row never fails the query).

**Golden vectors:** `contracts/conformance/{exam-catalog.scoring-policy,assessment.learner-attempt-view,assessment.learner-result-view,assessment.historical-result-view,assessment.attempt-completed,assessment.attempt-completed.max-size,assessment.get-historical-results-baseline,assessment.get-historical-results-baseline.pages,assessment.get-historical-results-baseline.max-size}.v1.golden.json`.
The pages golden (W9-H's stub, W9-B's live lane) is a 3-page keyset sequence at limit 2: W9-L's three seed users
(including the all-deleted user, `exams: []`) plus two synthetic users. The baseline max-size golden is a sizing
reference for one maximal record, not a bound (D-W9-13). TS mirrors:
`packages/contracts/src/{exam-scoring-policy,assessment-attempt,assessment-attempt-completed-events,assessment-historical-baseline}.ts`.
Tests: `packages/contracts/src/__tests__/{exam-scoring-policy,assessment-attempt,assessment-attempt-completed-events,assessment-historical-baseline,answer-key-leak,neutral-contracts}.test.ts`
and the compile-time locks in `neutral-parity.ts`.

## What is NOT in scope here

The outbox relay (M9.3), the work queue (M9.4), workload identity (M9.5), and any
Spring/Go runtime.
