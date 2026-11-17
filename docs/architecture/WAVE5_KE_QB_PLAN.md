# Wave 5 — Knowledge Engine / Question Bank authoring: sliced plan to `DEV_READY(5)`

Status: 2026-11-11, implementation plan; executed — Wave 5 `DEV_READY` — PASS, CLOSED on 2026-11-13, a local
qualification only, not `EXTERNAL_CERTIFIED(5)` (record: `WAVE5_CLOSURE.md`; corrections in `WAVE5_EXECUTION_BRIEF.md`). Implements `MIGRATION_ROADMAP.md` §M15 under §M8 / §M8.1, respecting the
§M7 graph (W3 → W5; the W6 serving-readiness gate blocks only the W5 **authority cutover**, §M16). It adds no
architectural rule; where the repo contradicts the roadmap the repo fact is stated and flagged (§1.6). Everything here
is **local, zero-cost, non-authoritative** (§M8.1): Docker PostgreSQL 17 / Testcontainers, PGlite, local Node and
Spring processes, the local `event_backbone` DB. Nothing here moves authority, fences a writer or touches a provider.

Prerequisite (§M8.1 progression rule): W5 depends on W3, not W4. `DEV_READY(3)` is not recorded in
`docs/architecture/DEFERRED_EXTERNAL_GATES.md` as of this writing — record it (or confirm it) before W5-A starts.

---

## 1. Current state (repo-verified)

### 1.1 Tables — Core Drizzle, schema **`public`** (not a `knowledge_engine` schema)

Defined in `src/db/schema/knowledge-engine/*.ts`, created by `src/db/migrations/0009_knowledge_engine_schema.sql`
(+ 0010–0013, 0023 RLS-enable-no-policy, 0034 `profiles.ke_role`, 0035 `block_version.created_by`, 0036/0037
`governance_event`). 31 tables:

| Group | Tables (file) | Mutability |
|---|---|---|
| Concept registry | `concept`, `concept_alias`, `concept_redirect` (`concept.ts`); `concept_lifecycle_event` | header CAS-mutable; event append-only |
| Facts | `fact_node` (`latest_published_version` pointer), `fact_node_version` (`fact-node.ts`) | version rows immutable (FK `restrict`) |
| Blocks | `block` (type `text`+check, 28 ratified types; `status`; `latest_published_version`), `block_version` (`body jsonb`, `created_by`), `block_learning_objective`, `block_concept`, `block_fact_ref` (`block.ts`) | version rows immutable |
| Pages | `page` (`status`, no version table), `page_learning_objective`, `page_block` (pinned `block_version` + `resolution_mode`), `quiz_assessment` (`page.ts`) | composition rows |
| Other graph | `learning_objective`, `edge`, `derived_source`, `glossary_entry` | |
| Review / validation | `review_record` (append-only), `validation_rule` (seeded `VAL-####`), `validation_result` (`review.ts`, `validation.ts`) | append-only |
| Governance | `rfc`, `adr`, `exception_record`, `override_record`, `audit_log`, `governance_event` (`governance.ts`) | append-only except `rfc.stage` |
| Operational | `stale_dependency_queue`, `duplicate_check`, `content_health_metric` (`operational.ts`) | derived / queue |
| Identity | `profiles.ke_role` (single nullable enum, `src/db/schema/profiles.ts`; set only by manual SQL, migration 0034) | |

Enums are single-sourced from `src/domain/knowledge-engine/shared/enums.ts` (`ke_status` = draft, review, approved,
published, deprecated, archived; `review_outcome`; `concept_lifecycle_op`; `rfc_stage`; …); roles from `shared/roles.ts`.

### 1.2 Mutation entry points

`"use server"` actions `src/actions/knowledge-engine/{concepts,facts,blocks,pages,edges,review,governance,validation}.ts`
→ `*.core.ts` → `wiring.ts` (`keServices`) → `src/services/knowledge-engine/drizzle/*.service.ts` →
`src/repositories/knowledge-engine/drizzle/*.repository.ts`. Authorization: `auth.ts` `requireKeRoleAmong` reads
`profiles.ke_role`. Operations (≈30): concept create / alias / rename / merge / split / deprecate / redirect; fact
create / createVersion / approveVersion / promoteVersion; block create / createVersion / submitForReview /
promoteUpdateVersion; page compose / appendBlock; edge propose; review submitOutcome / openSourceDefectEscalation;
lifecycle `transition` (`drizzle/lifecycle.service.ts`; `approved→published` on a block also sets
`latest_published_version` in the same UPDATE via `publishLatestVersionIfCurrent`); validation `runValidation`;
governance proposeRfc / advanceRfcStage / recordAdr / grantException / grantOverride / transferOwnership /
recordAuditLog. Plus the AI authoring pipeline `src/services/knowledge-engine/ai/*`.
**Transactionality is uneven:** `KeTransaction = unknown` (`repositories/knowledge-engine/transaction.ts`);
`drizzle/executor.ts` falls back to the shared service-role `db`; only some service methods open `db.transaction`
(`concept.service.ts`, `governance.service.ts`).

### 1.3 Lifecycle and publication

Content state machine `src/domain/knowledge-engine/lifecycle-invariants.ts`: draft→review→{approved|draft},
approved→published→deprecated→archived. "Published" means: block/page/concept `status = published`; block and
fact_node additionally carry `latest_published_version` (semver, `versioning.ts` decision table). **No publish
history or publish timestamp is stored** — only the current pointer. `fact_node` and `learning_objective` have no
status column (`LifecycleService` throws IMPLEMENTATION BLOCKED for them). Review: entry EN-1..7 / exit EX-1..7,
four-eyes via `block_version.created_by` (`review.service.ts`).

### 1.4 Readers

**None outside KE.** No `src/app` route, component or other service imports `@/actions|services|repositories/
knowledge-engine`. `services/content-api` serves `@kpss/study-content` (`packages/study-content/src/data/
lessons-data.ts`, a committed static catalog + question pool with `correct` / `correctIndex`); its
`internal-game.ts` route returns answer material to `game-api` service-to-service. The only `concept_id` consumer is
Curriculum's `ConceptCatalogView` port (W3-E), which has **no production adapter** by design.

### 1.5 Outbox / backbone today

Core `domain_outbox` (0043; pg enum of social + `study.session.completed`; `src/application/outbox.ts` claim/mark) has
**no relay to `event_backbone`**. Node services (progress/planner/exams/analytics) each own outbox + relay +
`EVENT_BACKBONE_DATABASE_URL` (`services/*/src/events/`). Spring: per-context `platform_outbox` + foundation
`OutboxRelay` / `CanonicalJson`; the only Spring consumer is Account's shadow (`platform-account/.../shadow/
RegistrationBackboneReader.java`, receipt table + SECURITY DEFINER consume function, V006).

### 1.6 Repo facts that differ from the roadmap (fix the docs separately; not edited here)

1. KE lives in `public`, not a `knowledge_engine` schema (§M15.1 diagram).
2. `content-api` has **no** live Core-KE dependency (`check-core-runtime-boundaries.ts` "content-delivery" note and
   §M16 diagram say it does). Learner content is `@kpss/study-content`, not KE output.
3. Practice questions **with answer keys already exist** in `@kpss/study-content` (§M15.3 says "if any").

---

## 2. Target design

### 2.1 Spring module `platform-knowledge-engine` (package `dev.kpssos.platform.knowledgeengine`)

Template = W3 modules (c4c71c1 / 24f1e3c / 75c39ae): `KnowledgeEngineModule` (`@Configuration`, imported by
`PlatformApplication`, disabled by default), `…Properties`, `…Schema`, `…PersistenceProbe`, `…ReadinessCheck`,
`…RuntimePrivilegeGuard`, `Postgres…Repository`; tests `…ArchTest`, `…SchemaIT`, `…PrivilegeIT`, `…OutboxIT`,
`…Provisioning`, `platform-app/.../it/KnowledgeEngineAppIT`; register in `SpringFoundationBoundaryTest`,
`NoForbiddenSourceTokensTest`, `MigrationHistoryImmutabilityTest`, parent `pom.xml` `<module>`.

- **Schema `knowledge_engine`**, roles `kpss_knowledge_engine_app` (runtime / shadow consumer) and
  `kpss_knowledge_engine_backfill` (import only; precedent `kpss_account_lifecycle_backfill`). Conditional GRANTs as in
  V009/V011; no grant on any other schema; `ContextBoundDataSource`.
- **Authoring graph mirror:** the 31 tables of §1.1 with the **same primary keys as Core** (ids preserved, never
  re-keyed — `concept_id` is the FTA10 stable identity Curriculum and Learning key on) and the same internal FKs /
  checks / enums. Append-only tables get BEFORE UPDATE/DELETE triggers + no UPDATE/DELETE grant; CAS-mutable columns
  get column-scoped UPDATE grants only (`status`, `lifecycle_status`, `latest_published_version`, `canonical_name`,
  `unit_owner_id`, `domain_owner_id`, `updated_at`, `rfc.stage`). `stale_dependency_queue` / `content_health_metric`
  are recomputed in Spring and excluded from parity.
- **`ke_role_grant(user_id, role, source, recorded_at)`** — multi-row (Governance §4 allows several roles); in W5 a
  read-only mirror of `profiles.ke_role` from the snapshot. Authority stays Core.
- **Domain parity (pure Java, no IO):** `ContentLifecycle` (§1.3 machine), `SemverDecision` (`versioning.ts`),
  `ConceptLifecycleInvariants` (redirect single-hop/acyclic, alias ≠ canonical), `EdgeRules` (`edges.ts`),
  `Atomicity` / `Density` / `CognitiveLoad` / `BloomVerb`, four-eyes, review entry/exit gate evaluation **over
  recorded validation verdicts**. Proven by a TS→Java **differential corpus** (pattern:
  `services/spring-platform/scripts/generate-datetime-differential-corpus.mjs`): a script runs the TS functions over
  generated inputs, commits JSON; a Java test asserts identical outputs.
- **Validation engine** (`src/domain/knowledge-engine/validation/**`, 9 levels, rule registry) is **not ported in
  W5**: the shadow stores Core's `validation_result` rows as evidence. Porting is a cutover prerequisite (§4).

### 2.2 Immutable `ContentVersion` (§M15.2)

`knowledge_engine.content_version` (append-only):
`id uuid PK, artifact_kind ('concept'|'fact_node'|'block'|'page'), artifact_id uuid, publish_sequence int ≥ 1,
legacy_semver text NULL, body jsonb, content_hash text, origin ('MIGRATION_BASELINE'|'LEGACY_SHADOW'), published_at,
published_at_source ('LEGACY_FACT'|'MIGRATION_TIME'), UNIQUE(artifact_kind, artifact_id, publish_sequence)`.

- **Deterministic id:** `UUID.nameUUIDFromBytes("kpss-os:knowledge-engine:v1:content-version:" + kind + ":" +
  artifactId + ":" + publishSequence)` — same algorithm and documentation style as `CurriculumIdentity`.
- **Body = publication output**, defined once in the shared contract (`PublishedArtifactBody`): block = header +
  `version` + `body` + sorted LO / concept ids + sorted fact refs (+ ordered `quiz_assessment` ids for `quiz`);
  fact_node = concept id + volatility + `version` + `canonical_value`; concept = name + definition + subject + sorted
  aliases + redirect; page = scope + LO ids + ordered `page_block` (block id, block_version, resolution_mode).
  `content_hash = sha256(CanonicalJson(body))`, computed identically in TS and Java (golden vectors).
- **Baseline:** for every artifact `published` at the snapshot watermark: `publish_sequence = 1`, `legacy_semver` =
  current pointer, `published_at` = migration time with `published_at_source = MIGRATION_TIME` (Core has no publish
  time; `block_version.created_at` is NOT a publish time — nothing is fabricated). Older versions below the pointer
  are not presumed published. Status mapping: draft/review/approved → draft (no ContentVersion);
  published → ContentVersion; deprecated/archived → **no ContentVersion**, recorded in the map as
  `NO_CONTENT_VERSION` with the reason (decision D1).
- **`legacy_ke_artifact_map(legacy_ref text UNIQUE, artifact_kind, artifact_id, legacy_semver, legacy_status,
  content_version_id NULL FK, disposition, recorded_at)`** — append-only; `legacy_ref` = Core entity ref
  (`block:<uuid>@<semver>` style, `drizzle/entity-ref.ts`). Every Core artifact gets exactly one row per observed
  published state; nothing is renamed in place.
- Shadow publishes (Core `approved→published`, `promoteUpdateVersion`, `promoteFactNodeVersion`) mint
  `publish_sequence = last + 1`, `origin = LEGACY_SHADOW`, `published_at` = the fact's commit time.
- Each ContentVersion insert writes a `knowledge_engine.content_version.published` v1 outbox row in the same
  transaction (FTA17). **No consumer is bound in W5** (delivery materialization is W6).

### 2.3 Shadow mechanism (§M8 pattern, §M15.1)

```
Core KE service op ─ one db.transaction ─► KE tables + ke_authoring_fact (gapless seq from ke_authoring_stream)
   → Core relay worker → event_backbone.messages (type knowledge_engine.legacy.mutation_recorded v1)
   → Spring KeShadowConsumer: receipt(consumer, event_id) + strict sequence check (gap ⇒ halt)
   → apply the equivalent Spring domain op inside one Spring tx (same ids / timestamps as Core)
   → compare per-effect post-state hashes with the fact ⇒ mismatch ⇒ parity_incident + halt
```

- **Core producer:** new Core table `ke_authoring_fact` (outbox shape of `domain_outbox` + `sequence bigint`) and
  `ke_authoring_stream(stream text PK, last_sequence)` — one **global** ordered stream (`aggregateType =
  "knowledge_engine_authoring"`, `aggregateId = "global"`): authoring volume is low and cross-aggregate FK order
  (concept before block before page) must hold. A dedicated table avoids altering the `domain_outbox` pg enum.
- **Fact payload v1:** `op` (closed enum of §1.2 ops), `actor {userId, role}` (Core-resolved), `input` (op-specific,
  strict), `generated` (every Core-generated id, `created_at` / `updated_at`, CAS-observed prior state), `effects[]
  {table, key, postStateHash}`, optional `publication {kind, artifactId, semver, bodyHash}`, optional
  `validationResults[]` (rows of a `runValidation`). Spring never generates ids or clocks in shadow mode.
- **Spring apply:** application services per op re-check authorization against `ke_role_grant` and the domain rules
  of §2.1; a Spring denial of a Core-accepted op is itself a parity incident (authorization parity).
- **Parity (three layers):** (1) inline per fact — effect hashes + `publication.bodyHash` vs Spring
  `content_hash`; (2) watermark reconciliation — Core snapshot at W vs Spring at W: per-table canonical row hashes,
  publication output (every ContentVersion hash), governance state (RFC stages, exceptions, overrides, ownership),
  review transitions (ordered `review_record` per content ref + resulting status); (3) report persisted in
  `knowledge_engine.parity_report` and emitted as a JSON artifact. Recovery = §M8: fix → re-backfill the slice →
  resume from the receipt cursor.
- **Snapshot / backfill:** Core CLI exporter (REPEATABLE READ; W = `ke_authoring_stream.last_sequence`) writes paged
  canonical JSON per `knowledge-engine.get-authoring-snapshot.v1`. Spring reads it through a provider-neutral port
  `LegacyAuthoringSnapshotSource` (precedent `LegacyCurriculumSource` / `LegacyLearnerSource`): `src/main` file
  adapter reading an operator-supplied path; tests use synthetic fixtures. No Spring connection to the Core DB.

### 2.4 Spring module `platform-question-bank` (greenfield, §M15.3, FTA16)

Schema `question_bank`, role `kpss_question_bank_app`.

| Table | Content | Mutability |
|---|---|---|
| `question` | id, subject, lifecycle status (KE vocabulary), owner ids | CAS on status |
| `question_draft_revision` | question id, revision, draft body (stem, options, answer key, rubric, rationale, difficulty, concept ids), created_by | append-only |
| `question_review` | question id, revision, reviewer, outcome approve/rework/reject, created_at; four-eyes reviewer ≠ author | append-only |
| `question_version` | id = nameUUID(`kpss-os:question-bank:v1:question-version:<question_id>:<seq>`), question id, publish_sequence, stem, options (option ids = nameUUID(version id, position) — never derived from correctness), difficulty, concept_ids `uuid[]`, released rationale, content_hash, published_at/by | immutable |
| `question_version_secret` | question_version_id PK, answer key, rubric, unreleased rationale | immutable; separate table so learner-safe code has no read path |
| `question_exam_mapping` | question_version_id, exam_version_id, section key | immutable; ID-only refs |
| `question_bank_role_grant` | user, role ∈ author/reviewer/domain_owner/release_manager | (decision D4) |
| `platform_outbox` | `question_bank.question_version.published` v1 — identity + learner-safe fields only | |

Cross-context references are plain UUIDs validated through published queries only: concept ids via
`knowledge-engine.get-concept-usability.v1` (W5-J); exam ids via existing `exam-catalog.get-exam-version.v1`.

**Three derived artifacts** (FTA16 / FTA19), as contracts + a pure Spring `QuestionArtifactDeriver`:

| Artifact (shared schema `question-delivery.v1.json`) | Allowed fields | Forbidden at any depth |
|---|---|---|
| `LearnerQuestionArtifact` (Content Delivery, Node) | version id, stem, options {id, text}, difficulty, concept ids, released rationale | answer key, rubric, unreleased rationale, solution metadata |
| `AttemptServingQuestionSnapshot` (Assessment, Spring) | version id + content_hash, stem, options, attempt metadata | any answer-key / rubric field |
| `SecureGradingArtifact` (Assessment secure plane) | version id, answer key, rubric, released rationale | — (server-only, never public) |

**Answer-key leak contract test** (TS `packages/contracts` + Java QB module): (a) schema level — the two learner-facing
schemas are `additionalProperties: false` and contain none of `answerKey, correct, correctIndex, correctOptionId,
rubric, rationaleUnreleased, solution*, grading*`; (b) value level — canary fixtures whose answer key / rubric /
unreleased rationale hold unique sentinel strings; derive all three artifacts and the published event; assert no
sentinel substring and no forbidden key anywhere in the serialized learner artifact, attempt snapshot or event;
(c) ArchUnit — `..questionbank.delivery..` cannot depend on `QuestionVersionSecret`. The same test also covers the
KE learner-safe projection of `assessment`-family block bodies (`correct_answer`, `answer_rationale`, Block Types
§assessment) and the public `content-api` routes (decision D3).

---

## 3. Slices (each one implementation run; contracts → producer → consumer, as W4)

Common gates per slice: targeted tests green; `npm run typecheck`; affected vitest suites; `mvnw -pl <module> -am
verify` (Docker running); no edits to V001–V012 or applied Core migrations; independent review before commit.
Flyway numbers below assume V013 is the next free version at the time of the slice.

| Slice | Scope | Files / modules | Contracts | Tests | Exit |
|---|---|---|---|---|---|
| **W5-A** KE module + schema | §2.1 provisioning, no business rows | new `platform-knowledge-engine`; `V013__provision_knowledge_engine.sql` (graph mirror, `content_version`, `legacy_ke_artifact_map`, `ke_role_grant`, `platform_outbox`, backfill checkpoint); app wiring off by default | — | SchemaIT (every FK/check/trigger vs Core DDL list), PrivilegeIT (no sibling-schema reach, append-only enforced for both roles), ArchTest, OutboxIT, AppIT | table/column/constraint parity with `src/db/schema/knowledge-engine/*` asserted by a generated manifest |
| **W5-B** KE domain parity | §2.1 pure domain | `knowledgeengine.domain.*`; `scripts/generate-ke-differential-corpus.mjs`; committed corpus JSON | — | differential test (TS vs Java), unit tests | 100% corpus agreement; corpus regeneration is deterministic |
| **W5-C** KE contracts | shared state + fact + snapshot + published + concept-usability | `contracts/schema/shared/knowledge-engine.v1.json`; `events/knowledge-engine-legacy-mutation-recorded.v1.json`; `events/knowledge-engine-content-version-published.v1.json`; `queries/knowledge-engine.get-authoring-snapshot.v1.json`; `queries/knowledge-engine.get-concept-usability.v1.json`; `bundle.mjs`, regenerated TS/Java/Kotlin/Go; `packages/contracts/src/knowledge-engine-*.ts` | as listed (producer `kpss-core` for the legacy fact) | contract + golden conformance tests, `neutral-parity.ts`, `content_hash` golden vectors in TS and Java | codegen clean; goldens stable; envelope ≤ 262 144 bytes rule documented with a fail-closed oversize code |
| **W5-D1** Core fact emission (graph ops) | transactional fact per op for concept / fact / block / page / edge / lifecycle | Core migration `0053_ke_authoring_fact.sql` (+ Drizzle schema); `src/services/knowledge-engine/drizzle/*` wrap each op in one `db.transaction` passing `tx` (repository `tx?` signatures unchanged); `src/application/ke-authoring-facts.ts` (materialize + validate fact) | legacy mutation fact v1 | integration (local PG): each op emits exactly one valid fact atomically; failure rolls back both; sequence gapless under concurrency; existing 58 KE test files stay green | no graph op commits without its fact |
| **W5-D2** Core fact emission (review / validation / governance / AI) | same for review, validation runs, governance, AI pipeline writes | review / validation / governance / ai services | same | same | every §1.2 op covered; a source scan test fails on a new uncovered KE write path |
| **W5-E** Core relay + snapshot exporter | relay `ke_authoring_fact` → backbone; CLI snapshot at W | `src/application/ke-authoring-relay.ts` + worker script (allow-list = exactly the legacy fact v1); `scripts/ke/export-authoring-snapshot.ts` | snapshot query v1 page format | relay IT against local backbone (dedup by event id, envelope-hash conflict fails closed); snapshot consistency under concurrent writes (W fixed, stale detection) | fact reaches `event_backbone.messages`; snapshot reproducible byte-for-byte for a fixed DB |
| **W5-F** Spring backfill + baseline identity | import snapshot at W; ContentVersion baseline; map; role mirror | `LegacyAuthoringSnapshotSource` + file adapter; `AuthoringBackfillService` (FK order, checkpoint, restartable, idempotent by preserved ids); `ContentVersionIdentity`; `BaselinePublicationService` | — | BackfillIT (crash/restart, re-run no-op), identity tests, reconciliation test vs fixture snapshot | every published artifact has one `MIGRATION_BASELINE` version; every artifact has a map row; row hashes equal the snapshot |
| **W5-G1** Spring apply services (graph) | equivalent ops for concept / fact / block / page / edge / lifecycle, shadow mode (ids & clocks from the fact) | `knowledgeengine.application.*` | — | per-op unit + IT incl. CAS stale-state paths and publish → ContentVersion minting | each op reproduces Core effects on the fixture corpus |
| **W5-G2** Spring apply services (review / governance / validation evidence) | four-eyes, gates over recorded verdicts, RFC stages, exceptions, overrides, ownership transfer, audit | same package | — | as G1 | governance + review transitions reproduced |
| **W5-H** Shadow consumer | backbone reader, receipt, strict order, inline parity, halt + resume | `V014__knowledge_engine_shadow_consumer.sql` (receipt, apply cursor, `parity_incident`, `parity_report`); `KeShadowConsumer`, `KeBackboneReader` (Account precedent) | — | crash/retry IT, redelivery no-op, gap halts, mismatch halts + incident, resume after re-backfill | at-least-once + idempotent apply proven on real PG 17 |
| **W5-I** Parity harness + cross-runtime e2e | watermark reconciliation (§2.3 layer 2/3); scenario corpus covering every op incl. merge/split/redirect, promote, rework, RFC to release | Spring `KeParityReconciler` + CLI; `src/test/w5-ke-shadow-e2e.test.ts` (Core op → fact → relay → backbone → Spring → parity) | — | e2e + reconciliation tests; injected-drift test proves detection | clean parity report over the full corpus; drift is always detected |
| **W5-J** Concept usability query + Curriculum adapter | KE answers `get-concept-usability`; Curriculum `ConceptCatalogView` adapter with `catalogLabel = "spring-ke-shadow"` | KE query service; `platform-curriculum` adapter (contract types only) | concept-usability v1 | contract test; ArchUnit: Curriculum imports no KE package | mapping validation runs against the shadow catalog locally; seals remain local evidence only |
| **W5-K** QB module + schema | §2.4 provisioning | new `platform-question-bank`; `V015__provision_question_bank.sql` | — | SchemaIT, PrivilegeIT (secret table grants), ArchTest (delivery ↛ secret), AppIT | as W5-A |
| **W5-L** QB authoring workflow | draft revisions, four-eyes review, lifecycle, publish → immutable QuestionVersion (deterministic id), exam mapping + concept validation via queries, published outbox event | `questionbank.domain/application`; command contracts `question-bank.*.v1` | `events/question-bank-question-version-published.v1.json`; commands create / revise / submit / review / publish | domain + IT (concurrency on publish sequence, four-eyes, immutability) | a question can be authored, reviewed and published locally end-to-end |
| **W5-M** Derived artifacts + leak contract | §2.4 artifacts, deriver, leak tests (a)(b)(c), KE assessment-block projection, content-api route check | `contracts/schema/shared/question-delivery.v1.json`; `QuestionArtifactDeriver`; TS + Java leak tests | as listed | the leak suite | **M15.4 exit item: contract test proves no answer-key leakage** |
| **W5-N** (decision D2) QB baseline from `@kpss/study-content` | `MIGRATION_BASELINE` QuestionVersions from `getQuestionPool()`; `legacy_item_id → question_version_id` map | QB baseline importer + checked-in export | — | idempotent import; counts equal `content-drift.test.ts` | every pool item mapped; no id renamed |
| **W5-O** `DEV_READY(5)` closure | evidence record; boundary notes | `DEFERRED_EXTERNAL_GATES.md` (W5 local evidence + deferred external items); notes in `scripts/check-core-runtime-boundaries.ts` / `src/lib/migration/contexts.ts` (states stay `LEGACY_AUTHORITY`, `targetProvisioned: false` — W2 precedent: local Testcontainers is not target provisioning) | — | full repo gates + full Spring verify | §5 criteria met; independent QA PASS |

Parallelism: after W5-C, the Core track (D1→D2→E), the Spring KE track (A→B→F→G1→G2→H) and the QB track
(K→L→M) are independent; W5-I needs E + H; W5-J needs A + C; W5-O needs all.

---

## 4. Explicitly deferred

**Authority cutover (blocked by the W6 serving-readiness gate, §M15.4 / §M16):** routing authoring mutations to
Spring (command API / BFF wiring, new KE UI if any); Core KE writer fencing (§M35) and the read-only adapter;
`profiles.ke_role` → Spring grant authority; retiring the `public` KE tables and credentials (§M39); full Java port
of the 9-level validation engine with a TS↔Java differential gate (Spring cannot be authoring authority without it);
the AI authoring pipeline's target home; `TARGET_AUTHORITY` for KE and QB.
**Wave 6:** consuming `content_version.published` / `question_version.published`; delivery-ready materialization,
manifest pointer, `content-api` serving by `content_version_id`, outage test; materializing the
`LearnerQuestionArtifact`; publication output parity declared as part of the W6 gate.
**Wave 9:** Assessment attempt-serving snapshot + secure grading artifact materialization and the transport that
delivers secure grading material to Assessment (FTA17 "mechanism open"; never Assessment → QB DB).
**`EXTERNAL_CERTIFIED(5)`:** a real Core snapshot / provider read adapter (needs governance approval), hosted CI,
provider backups and scratch restore, staging telemetry for the relay / consumer, production-readonly observation.

---

## 5. `DEV_READY(5)` exit (from §M15.4 bootstrap exit, local evidence only)

1. Spring KE backfilled from a snapshot and shadowing the live tail with a clean parity report (publication output,
   governance state, review transitions) over the full scenario corpus; injected drift detected.
2. `ContentVersion` baseline + `legacy_ke_artifact_map` recorded, deterministic, re-run-stable.
3. Question Bank authoring modules built (W5-K/L), published versions immutable.
4. Answer-key leak contract test green in TS and Java (W5-M).
5. No authority moved: Core KE remains the only writer; no learner path reads Spring.

## 6. Owner decisions needed (defaults in brackets)

- **D1** deprecated / archived artifacts: [no ContentVersion; map row with disposition] vs a historical version.
- **D2** baseline the `@kpss/study-content` pool into QB (W5-N): [yes, local only].
- **D3** KE `assessment` blocks keep `correct_answer` in KE with a stripped learner projection [default] vs move to QB.
- **D4** QB grants: [own `question_bank_role_grant`] vs KE grant reuse.
- **D5** page `tracking`-mode refs: [page ContentVersion captures resolved pinned versions; a block promote does not
  mint a page version — same as Core today].
- **D6** snapshot transport: [CLI file export] vs an internal service route.

## 7. Risks

1. **No live KE traffic.** No UI or reader uses KE (§1.4), and Core KE production row counts are unknown, so parity is
   proven on synthetic corpora. Mitigation: exhaustive op corpus + property-style sequences; a real-snapshot dry run
   is an `EXTERNAL_CERTIFIED` item.
2. **Retrofitting atomic facts** onto uneven KE transactions (§1.2) can regress frozen sprint code. Mitigation: wrap
   at the service layer with the existing `tx?` parameter; keep all 58 KE test files green; source-scan guard (W5-D2).
3. **Roadmap inaccuracies** (§1.6) change what the W6 gate means: the learner path already reads no Core KE, but also
   no KE output. Fix the roadmap / boundary notes before W6 planning.
4. **Answer material outside QB:** `study-content` (`correct`, `correctIndex`, `internal-game` route) and KE
   `assessment` blocks. W5-M covers them; D2 / D3 settle ownership.
5. **No publish history in Core:** baselines start at sequence 1 with migration-time `published_at`; older published
   versions cannot be reconstructed, so references to them stay unresolvable (recorded, not invented).
6. **Single global stream:** a poison fact halts all shadowing. Acceptable for authoring volume; halt is visible
   (incident + readiness), recovery = re-backfill.
7. **Envelope size:** large `block_version.body` may exceed 262 144 bytes; the fact carries hashes plus bounded
   bodies with a fail-closed oversize code (W5-C) rather than silent truncation.
8. **Validation trust:** the shadow trusts Core's validation verdicts; any Core validation bug is mirrored. The port +
   differential gate is a hard cutover prerequisite (§4).
9. **Flyway / migration number collisions** with parallel work: claim numbers at slice start; history-immutability
   tests catch reuse.
10. **`ke_role` model gap:** Core is single-valued; Spring is multi-row. The W5 mirror is 1:1; widening needs a
    Governance RFC, not migration code.
