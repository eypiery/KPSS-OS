# Wave 5 — execution brief (tech-lead synthesis, 2026-11-12)

> Companion to `WAVE5_KE_QB_PLAN.md`. Produced by a read-only multi-agent scout of the repo at efad0a8. §1 corrects the plan; where they differ, this brief wins. Owner decisions D1–D6 are taken with the plan's defaults (delegated owner authority, 2026-11-12).


Sources: `docs/architecture/WAVE5_KE_QB_PLAN.md` (the plan), roadmap §M15, the four scout briefs, plus my own read-only checks:
- Flyway folder: V013, V014 and V015 exist. V014 and V015 are staged.
- Core: the last migration is 0053.
- The parent pom has 5 business modules.
- `git status` shows the Wave 2 changes staged on the contract and registry files.
- The KE repositories run UPDATE, DELETE and upsert statements (correction C7).

This review edited no files and ran no tests.

---

## 1. Corrections to the plan

| # | Plan text | Correction |
|---|---|---|
| C1 | §3: "assume V013 is next free"; W5-A=V013, W5-H=V014, W5-K=V015 | V013–V015 belong to Account Lifecycle (V014 and V015 are staged, not committed). Wave 5 starts at **V016**. A slice takes its number when it commits, in commit order, with no gaps. Planned: **V016 = W5-A, V017 = W5-K, V018 = W5-H**. If H commits before K, they swap. The test `anyMigrationNotPinnedMustLandAboveTheClosedHistory` forbids landing a lower number after a higher one is pinned. All files go in `platform-foundation/src/main/resources/db/migration/`. |
| C2 | Common gate "no edits to V001–V012" | Change to **V001–V015**, plus every Wave 5 migration already pinned. |
| C3 | W5-D1 `0053_ke_authoring_fact.sql` | 0053 is taken (`0053_account_registered_outbox.sql`, ed6ee53; the journal has 54 entries). Use **`0054_ke_authoring_fact.sql`**, and re-check the next free number when the slice starts, because the Account agent may add a Core migration. |
| C4 | Prerequisite: "`DEV_READY(3)` not recorded" | Out of date. `DEFERRED_EXTERNAL_GATES.md` line 680 already records it as satisfied locally. |
| C5 | §1.2: transactions only in concept and governance services | Also `page.service.ts appendBlock` (SERIALIZABLE + retry). Within concept and governance, only rename, merge, deprecate, redirect, grantException, grantOverride and transferOwnership are transactional. **No service interface accepts `tx`.** Only the repositories take `tx?`. |
| C6 | §1.2 operation list (about 30) | There are **28 write paths**. No `submitForReview` method exists: the action calls `lifecycleService.transition(draft→review)`. Block publish (`publishLatestVersionIfCurrent`) has **no action entry point**. `openSourceDefectEscalation` writes nothing (log only). `assertReviewExit` **does write** `validation_result`. The AI pipeline writes nothing and is not wired. The closed operation enum is in §3, W5-C. |
| C7 | §2.1 "append-only tables get BEFORE UPDATE/DELETE triggers + no UPDATE/DELETE grant; CAS columns = status, lifecycle_status, latest_published_version, canonical_name, unit_owner_id, domain_owner_id, updated_at, rfc.stage" | That column list is incomplete. The Core merge op **UPDATEs and DELETEs composition rows**: `block_concept` (DELETE on collision, then UPDATE `concept_id`), `edge` (DELETE on collision, then UPDATE `from_id` / `to_id`), `fact_node.concept_id`, `glossary_entry.concept_ref`, `learning_objective.concept_id`. `concept_redirect` is an upsert (UPDATE `to_concept_id`). `stale_dependency_queue` deletes rows. Build the Spring grant and trigger matrix from a scan of every `.update(`, `.delete(` and `onConflictDoUpdate` call in `src/repositories/knowledge-engine/drizzle/*.ts`. Do not build it from the plan's list. Only true version, history and evidence tables get immutability triggers. |
| C8 | §1.1 "Mutability" column | This is an app convention. Core enforces it with no database triggers (0009–0037). Spring will be **stricter** than Core. The backfill must fail closed and report rows it cannot import. It must not relax the triggers. |
| C9 | §1.5 "no relay to event_backbone"; enum = social + study.session.completed | Out of date. 0053 added `account.registered`, and `src/lib/account-lifecycle/registration-relay.ts` relays Core outbox rows to the platform backbone (a library; nothing runs it yet). Use it as the precedent for W5-E. |
| C10 | §2.3 relay target `event_backbone.messages` | That is the Node-services backbone. The Spring consumer precedent (`RegistrationBackboneReader`) reads **`platform_event_backbone`** in DB `kpss_platform_backbone`, using the `(append_xid, event_id)` keyset and the `pg_snapshot_xmin` horizon. **W5-E and W5-H target `platform_event_backbone`.** (Tech-lead decision T1.) |
| C11 | §2.1 table `ke_role_grant` | `NoForbiddenSourceTokensTest` bans `ke_role` and `keRole` in every scanned `src/main`, migration SQL included. Name the table **`knowledge_engine_role_grant`** and the class `KnowledgeEngineRoleGrant`. Never write either literal in Spring sources or SQL comments (T2). Mirror KE enums as `text` + `CHECK`, not pg enum types. |
| C12 | §2.2 `content_version.published` outbox payload | The Spring `platform_outbox` has `CHECK (pg_column_size(envelope) <= 16384)`. The event carries identity, `contentHash`, kind, sequence and timestamps only, never the body. The 262 144-byte limit applies only to the Core fact on the backbone. |
| C13 | §1.4 `/notlar` source "never merged" (stale comments in `lessons-data.ts` and `content-drift.test.ts`) | `src/app/(app)/notlar/lesson/registry.ts` and 64 content files are committed (35a88df) and are the authored origin of `challenge` and `whyWrong`. Nothing syncs them to `lessons-data.ts`. Log this as a finding; do not fix it in Wave 5. |
| C14 | §2.4 `question_exam_mapping` "section key" | No section key exists. Use `(question_version_id, exam_version_id, curriculum_subject_id)`, validated against `ExamVersion.sections[].curriculumSubjectId`. That query's request field is `id`. |
| C15 | W5-L "concept validation via KE query" | Pool items have no concept ids and no curriculum UUIDs. Allow empty `concept_ids` for `MIGRATION_BASELINE`. W5-L depends on W5-J, or on a stub port. The plan's parallelism note leaves this dependency out. |
| C16 | §2.4 leak list as a global ban | `correct` is a legitimate count in `assessment-exam-changed.v1` and `progress.get-study-session-snapshot.v1`. Apply the ban only to the learner question schemas and the QB published event. |
| C17 | §2.1 four-eyes and entry/exit gates as "pure domain" | They live in the IO-bound service `src/services/knowledge-engine/drizzle/review.service.ts` (`assertEntry`, `validationDerivedFailures`, `reviewer_is_author`) and in `EXIT_CRITERIA`. W5-B builds the corpus by running that service with in-memory fake repositories and the real `ValidationRegistry`. Core stays unchanged (T5). |
| C18 | Tests that W5-A breaks but the plan does not list | (a) `SpringFoundationBoundaryTest` bans `..platform.knowledgeengine..` (line 40). (b) `NoForbiddenSourceTokensTest`: module list plus the token problem in C11. (c) `CurriculumRegistrySchemaIT` lines 212–214, 167, 238 and 233: any `knowledge_engine` schema counts as a violation, and its `CREATE SCHEMA knowledge_engine` fixture would fail with "already exists". (d) `services/read-api/src/__tests__/scope-fence.test.ts` lines 744–768 pins exactly V1..V15 (this file is dirty from the other agent). W5-K and W5-H must update (a), (b) and (d) again. |
| C19 | W5-D1 "wrap each op in one `db.transaction` passing `tx`, repo signatures unchanged" | That alone is not enough. Cross-service calls (review, validation and graph services) take no `tx`. The swallowed errors in `promoteVersion` (fan-out) and `proposeEdge` (check violation) would abort a PostgreSQL transaction. The merge and appendBlock retries re-run the callback. Fix in T3. |
| C20 | `block_concept`, `block_learning_objective`, `block_fact_ref` | No live write path exists (`BlockRepository.linkConcept` has no caller). The snapshot and backfill carry these tables. No fact operation exists for them. |
| C21 | Existing `platform-curriculum/src/test/java/dev/kpssos/platform/knowledgeengine/KeFixtureMarker.java` | It is test-only. Do not create a main class with that name. |

---

## 2. Tech-lead decisions

Owner decisions D1–D6 are in §4. The decisions below are mine; owner escalation is needed only if one is disputed.

- **T1** Backbone: `platform_event_backbone` (see C10).
- **T2** Names: `knowledge_engine_role_grant`; enums as `text` + `CHECK` (see C11).
- **T3** Core transaction propagation:
  - Add an AsyncLocalStorage ambient KE transaction to `src/repositories/knowledge-engine/drizzle/executor.ts`. `resolveExecutor(tx)` returns the explicit `tx` if given, else the ambient tx, else `db`.
  - A new `runKeOp(op, fn)` helper opens one `db.transaction`, binds it to the ambient store, and runs the fact insert last.
  - The swallowed paths (`promoteVersion` fan-out, `proposeEdge` check violation) run inside a savepoint (Drizzle nested `tx.transaction`).
  - Allocate the sequence inside each retry attempt (merge, appendBlock).
  - Repository and service signatures stay unchanged.
- **T4** content_hash: full RFC 8785 (JCS) numbers. Reject non-finite numbers, lone surrogates, U+0000, duplicate keys and `undefined`. Check against snapshot data in W5-E. Switching to integer-only is a later tightening, not a blocker.
- **T5** Review gates in the corpus: driven through the service with fakes; no Core extraction (see C17).
- **T6** QB secret isolation is enforced by the database:
  - `kpss_question_bank_app` gets INSERT but no SELECT on `question_version_secret`.
  - A new role `kpss_question_bank_secure` gets SELECT only and has its own optional DataSource, not wired by default (the transport is Wave 9).
  - ArchUnit forbids `delivery ↛ secret` as well.
- **T7** Post-answer feedback (the pool's `explanation`, and an author's "after answer" rationale) is stored in the secret table. `LearnerQuestionArtifact.releasedRationale` is filled only when the release policy is `ALWAYS`.
- **T8** Baseline options: the correct answer plus **all** of the item's distractors (3–10), in a deterministic shuffle seeded by the legacy id. Delivery-time sampling is Wave 6. `sectionTitle` is never carried.
- **T9** `concept_ids` may be empty only when `origin = MIGRATION_BASELINE`.

---

## 3. Order, dependencies, parallelism, file ownership

### 3.1 Gate 0 (before any Wave 5 code)

1. The Wave 2 Account Lifecycle commit lands. The contract registry, `scope-fence.test.ts`, `check-core-runtime-boundaries.ts`, `DEFERRED_EXTERNAL_GATES.md` and V014/V015 are dirty or staged today.
2. A lead docs patch applies C1–C21 to the plan (`WAVE5_KE_QB_PLAN.md` only).

### 3.2 Shared registry files (mutex: one slice at a time, edited only in that slice's final rebased "registration commit")

- **Spring registry:** `services/spring-platform/pom.xml`, `platform-app/pom.xml`, `PlatformApplication.java`, `platform-app/src/main/resources/application.yml`, `SpringFoundationBoundaryTest.java`, `NoForbiddenSourceTokensTest.java`, `MigrationHistoryImmutabilityTest.java`, `services/read-api/src/__tests__/scope-fence.test.ts`.
- **Contract registry:** `contracts/codegen/bundle.mjs`, `contracts/schema/index.json`, `contracts/generated/**`, `packages/contracts/src/generated/**`, `packages/contracts/src/index.ts`, `packages/contracts/src/neutral-parity.ts`, `packages/contracts/src/__tests__/{selected-preparation-contract,neutral-contracts}.test.ts`, `contracts/README.md`, `contracts/VERSIONING.md`.
- **Core migration registry:** `src/db/migrations/meta/_journal.json`, `src/db/schema/knowledge-engine/index` (if a barrel exists).

Slices that touch them: A, K and H (Spring registry); C, L and M (contract registry); D1 (Core migration registry).

### 3.3 Dependency graph

```
G0 ─┬─ A ──┬─ B ───────────┐
    │      ├─ K(reg) ─ L ─ M ─ N
    │      └─ J (needs C)  │
    ├─ C(TS) ─ C(Java, needs A)
    ├─ D1a (ambient tx, no contract)
    │      └─ D1 (needs C) ─ D2 ─ E
    └─ F (needs A, C) ─ G1 (needs B) ─ G2 ─ H ─ I (needs E, D2) ─ O
```

- **Lane CORE** (agent 1): D1a → D1 → D2 → E, then I jointly.
- **Lane KE-SPRING** (agent 2): A → B → F → G1 → G2 → H → J.
- **Lane CONTRACTS** (agent 3): C, then the contract parts of L and M (registry mutex).
- **Lane QB** (agent 4): K module code (in parallel with A; its registration commit lands after A's) → L → M → N.
- **Lead:** I (integration), O.

**Run windows:**
- W1: A ∥ C(TS) ∥ D1a ∥ K(module code).
- W2: B ∥ C(Java) ∥ D1 ∥ K(registration).
- W3: F ∥ D2 ∥ L ∥ J.
- W4: G1 → G2 ∥ E ∥ M.
- W5: H ∥ N.
- W6: I.
- W7: O.

### 3.4 File ownership (outside the shared registry files)

Abbreviations: `SP = services/spring-platform`, `KE = SP/platform-knowledge-engine/src`, `QB = SP/platform-question-bank/src`, `pkg = dev/kpssos/platform/...`.

| Slice | Owns exclusively |
|---|---|
| A | `KE/main/java/.../knowledgeengine/*.java` (root package only); `KE/test/java/.../knowledgeengine/{KnowledgeEngineProvisioning,KnowledgeEngineArchTest,KnowledgeEngineSchemaIT,KnowledgeEnginePrivilegeIT,KnowledgeEngineOutboxIT}.java`; `KE/test/resources/w5a/**`; `SP/platform-knowledge-engine/pom.xml`; `V016__provision_knowledge_engine.sql`; `SP/scripts/generate-ke-schema-manifest.ts` (+ its freshness test `src/db/schema/knowledge-engine/__tests__/ke-schema-manifest.test.ts`); `platform-app/src/test/.../it/KnowledgeEngineAppIT.java`; `platform-curriculum/src/test/.../CurriculumRegistrySchemaIT.java` |
| B | `KE/main/java/.../knowledgeengine/domain/**` (incl. `domain/ecma/{EcmaWhitespace,EcmaNumberFormat}`); `KE/test/java/.../knowledgeengine/domain/**`; `KE/test/resources/w5b/**`; `SP/scripts/generate-ke-differential-corpus.mjs`; `src/domain/knowledge-engine/__tests__/ke-differential-corpus.test.ts` |
| C | the 5 `contracts/schema/**/knowledge-engine*` files; `contracts/conformance/knowledge-engine.*.golden.json`; `packages/contracts/src/knowledge-engine-{contracts,canonical-json}.ts`; `packages/contracts/src/__tests__/knowledge-engine-*.test.ts`; `src/lib/knowledge-engine/content-hash.ts`; `KE/main/java/.../knowledgeengine/canonical/**`; `KE/test/java/.../knowledgeengine/{canonical/**,KnowledgeEngineContractTest.java}` |
| D1a + D1 | `src/repositories/knowledge-engine/drizzle/executor.ts`; new `src/repositories/knowledge-engine/drizzle/ke-op.ts`; `src/db/migrations/0054_ke_authoring_fact.sql`; `src/db/schema/knowledge-engine/authoring-fact.ts`; `src/application/ke-authoring-facts.ts`; `src/services/knowledge-engine/drizzle/{concept,fact-node,block,page,graph,lifecycle}.service.ts`; tests `src/services/knowledge-engine/drizzle/__tests__/ke-fact-emission.graph.*` |
| D2 | `src/services/knowledge-engine/drizzle/{review,validation,governance}.service.ts`; `src/test/ke-write-path-scan.test.ts`; `__tests__/ke-fact-emission.governance.*` |
| E | `src/application/ke-authoring-relay.ts`; `scripts/ke/run-authoring-relay.ts`; `scripts/ke/export-authoring-snapshot.ts`; `src/lib/knowledge-engine/authoring-snapshot.ts`; their tests (never edit `registration-relay.ts`) |
| F | `KE/main/java/.../knowledgeengine/{backfill,identity,publication}/**` + tests |
| G1, G2 | `KE/main/java/.../knowledgeengine/application/**` + tests (G1: `application/graph/**`; G2: `application/{review,governance}/**`) |
| H | `KE/main/java/.../knowledgeengine/shadow/**` + tests; `V018__knowledge_engine_shadow_consumer.sql` |
| I | `KE/main/java/.../knowledgeengine/parity/**`; `src/test/w5-ke-shadow-e2e.test.ts`; `scripts/ke/run-parity.ts` |
| J | `KE/main/java/.../knowledgeengine/query/**`; `platform-curriculum/src/main/java/.../curriculum/conceptcatalog/SpringKeShadowConceptCatalog*.java` + test |
| K | all of `QB/**` except `delivery/`, `application/`, `baseline/`; `SP/platform-question-bank/pom.xml`; `V017__provision_question_bank.sql`; `platform-app/src/test/.../it/QuestionBankAppIT.java` |
| L | `QB/main/java/.../questionbank/{domain,application}/**` + tests; `contracts/schema/{commands/question-bank.*,events/question-bank-question-version-published.v1.json}`; `packages/contracts/src/question-bank-contracts.ts` (+ test) |
| M | `QB/main/java/.../questionbank/delivery/**` + tests; `contracts/schema/shared/question-delivery.v1.json`; `packages/contracts/src/question-delivery.ts`; `packages/contracts/src/__tests__/answer-key-leak.test.ts`; `KE/main/java/.../knowledgeengine/projection/**` + test; `services/content-api/src/__tests__/content-api.test.ts`; `packages/study-content/src/__tests__/content-drift.test.ts`; `src/lib/migration/audit/redaction.ts` (optional) |
| N | `QB/main/java/.../questionbank/baseline/**` + tests; `QB/main/resources/baseline/**`; `scripts/qb/export-study-content-pool.ts` + test |
| O | `docs/architecture/{DEFERRED_EXTERNAL_GATES.md,WAVE5_CLOSURE.md,MIGRATION_ROADMAP.md}` notes; `scripts/check-core-runtime-boundaries.ts`; `src/lib/migration/contexts.ts` (notes only) |

---

## 4. Slice specs

Common gates for every slice:
- targeted tests green;
- `npm run typecheck`;
- the affected vitest suites;
- `SP/mvnw -pl <module> -am verify` with Docker running;
- `mvnw -pl platform-app -am verify` whenever the Spring registry changes;
- independent review before commit, never self-approved;
- a migration pin added to `MigrationHistoryImmutabilityTest` at slice close.

### W5-A: KE module and schema (V016)

**Create:**
- `platform-knowledge-engine/pom.xml`: a copy of `platform-preparation/pom.xml`.
- `KnowledgeEngineModule`:
  - `@ConditionalOnProperty(prefix="kpss.platform.knowledgeengine.datasource", name="jdbc-url")`;
  - DataSource `ContextBoundDataSource` with context `"knowledge-engine"`;
  - beans: guard, `OutboxStore`, repository, probe, readiness, and `OutboxRelay` (`@ConditionalOnBean(EventBackbone)`).
- `KnowledgeEngineProperties` (schema default `knowledge_engine`, pool 4/10/30).
- `KnowledgeEngineSchema`.
- `KnowledgeEnginePersistenceProbe`: counter `knowledge_engine.persistence.probe`, attribute `outcome`.
- `KnowledgeEngineReadinessCheck` (`name()` = `"knowledge_engine"`).
- `KnowledgeEngineRuntimePrivilegeGuard`.
- `KnowledgeEngineRepository` + `PostgresKnowledgeEngineRepository` (thin seam).

**V016:**
- `knowledge_engine` schema.
- 31 mirror tables with Core primary keys, FKs and checks; enums as `text` + `CHECK`.
- `content_version`, `legacy_ke_artifact_map`, `knowledge_engine_role_grant`, `backfill_checkpoint`, `platform_outbox` (V011 shape, 16384 cap, constraints `chk_knowledge_engine_outbox_*`).
- Triggers `knowledge_engine.reject_mutation()`, only on version, history and evidence tables:
  - `fact_node_version`, `block_version`, `concept_lifecycle_event`, `review_record`, `validation_result`, `audit_log`, `governance_event`, `adr`, `exception_record`, `override_record`;
  - `content_version`, `legacy_ke_artifact_map`, `knowledge_engine_role_grant`.
- Column-scoped UPDATE and table DELETE grants derived from the C7 scan.
- Conditional `DO $$` grants for `kpss_knowledge_engine_app` and `kpss_knowledge_engine_backfill`.
- No `ke_role` literal anywhere.

**Manifest:**
- `generate-ke-schema-manifest.ts` (tsx) reads Drizzle `src/db/schema/knowledge-engine/*` and writes `KE/test/resources/w5a/ke-schema-manifest.json`.
- `--check` mode, plus a vitest freshness test.

**Modify:**
- Parent pom `<module>` goes after `platform-preparation`.
- `platform-app/pom.xml` dependency; `PlatformApplication @Import`; `application.yml` comments.
- `SpringFoundationBoundaryTest`:
  - remove `..knowledgeengine..` from the ban;
  - add `knowledge_engine_stays_in_its_lane` and `knowledge_engine_has_no_http_controller`;
  - add the package to `foundation_does_not_depend_on_a_business_context`.
- `NoForbiddenSourceTokensTest`: add the module.
- `CurriculumRegistrySchemaIT`: narrow the violation to "no curriculum_registry FK into knowledge_engine, and `kpss_curriculum_registry_app` has no USAGE on it". Replace the leak fixture with a GRANT or cross-schema-FK leak.
- `scope-fence.test.ts`: versions [1..16] and the V016 name pin.

**Tests:**
- SchemaIT: exact table set; manifest parity; no cross-schema FK either way; every trigger rejects UPDATE and DELETE; dropping the schema leaves the others intact; migrating without the runtime role is a no-op.
- PrivilegeIT: per-category matrix for both roles; TRUNCATE and DDL denied; no reach into sibling schemas; the guard rejects both under- and over-privilege.
- ArchTest, OutboxIT, AppIT (readiness key `knowledge_engine`, no secrets in health output, 503 → recover).

**Exit:** all of the above green, plus `mvnw -pl platform-curriculum verify` and the scope-fence vitest.

### W5-B: KE domain parity

**Create** (in `knowledgeengine.domain`):
- `ContentLifecycle`, `ConceptLifecycleInvariants`, `SemverDecision` (`nextVersion` trims, `classifyVersionBump` does not; huge numbers through `EcmaNumberFormat`);
- `EdgeRules`, `Atomicity`, `BloomVerb`, `Density`, `CognitiveLoad`, `TextSegmentation`, `ReviewGates`, `FourEyes`;
- `ecma/EcmaWhitespace` (the explicit ES `\s` set, `trim`, `split(…, -1)`) and `ecma/EcmaNumberFormat`.

Java enum orders match `shared/enums.ts` and `roles.ts`.

**Generator** `SP/scripts/generate-ke-differential-corpus.mjs` (run with `npx tsx`):
- exports `buildCorpus()`; has a CLI write mode and `--check`;
- seeded mulberry32;
- header `{generatedBy, node, icu, unicode, seed, count}`;
- cases `{group, fn, args, expected:{ok}|{throws:true}}`;
- output `JSON.stringify(…, null, 0)` with no trailing newline.

Required case groups:
- ES whitespace padding on every rule;
- Turkish casing (İ / I / ı / i, İ + U+0307, final sigma, ß, ﬁ, U+212A, NFD);
- `META_LEARNING_PROMISE` `\b` cases;
- semver leading zeros, padding, values above 2^53, `1e+23`;
- generated redirect and edge graphs;
- review gates through the service with fakes (T5).

**Tests:**
- `KeDomainDifferentialParityTest`: closed `fn` list, a minimum count per `fn`, zero crashes, zero mismatches, codepoint-safe diff output.
- vitest `ke-differential-corpus.test.ts`: byte equality with the committed file, and determinism (built twice).
- ArchUnit: no `java.sql`, Spring, Jackson or `java.io` in `..domain..`.

**Exit:** 100% agreement; `--check` clean; the 7 existing KE domain test files green.

### W5-C: KE contracts, content_hash and JCS

**Create:**
- `shared/knowledge-engine.v1.json`:
  - scalars `KeLowerUuid`, `KeSha256Hex`, `KeSemver`;
  - enums KeStatus, KeSubject, KeVolatilityTier, KeResolutionMode, KeReviewOutcome, KeConceptLifecycleOp, KeRfcStage, KeRole, KeArtifactKind, KeContentVersionOrigin, KePublishedAtSource;
  - **`KeAuthoringOp`, closed, 28 values:** `concept.{create,add_alias,rename,merge,split,deprecate,redirect}`, `fact_node.{create,create_version,approve_version,promote_version}`, `block.{create,create_version,promote_update_version}`, `lifecycle.transition`, `page.{compose,append_block}`, `edge.propose`, `review.{submit_outcome,assert_exit}`, `validation.run`, `governance.{propose_rfc,advance_rfc_stage,record_adr,grant_exception,grant_override,transfer_ownership,record_audit_log}`;
  - `KePublished{Concept,FactNode,Block,Page}Body` and the `oneOf` on kind. Every field is required; empty values are `null`; id lists sorted by lowercase UUID text; aliases sorted by UTF-16; `page_block` and `quiz_assessment` keep their order; `block.body` is the open slot; no timestamps.
- `events/knowledge-engine-legacy-mutation-recorded.v1.json`:
  - aggregateType `knowledge_engine_authoring`, aggregateId const `"global"`, `aggregateVersion` ≥ 1;
  - payload `op, actor, input, generated, effects[], publication?, validationResults?`;
  - `KeLegacyFactFailureCode` includes `ENVELOPE_OVERSIZE`.
- `events/knowledge-engine-content-version-published.v1.json`: identity plus hash, no body.
- `queries/knowledge-engine.get-authoring-snapshot.v1.json`: paged by watermark; FK-ordered table pages; `SNAPSHOT_STALE` / `INVALID_CURSOR`; transport `NOT BOUND`.
- `queries/knowledge-engine.get-concept-usability.v1.json`: bounded `uniqueItems` ids; per-id status, redirect target and usable/unknown; transport `NOT BOUND`.
- Goldens:
  - `contracts/conformance/knowledge-engine.content-hash.v1.golden.json`: all 4 body kinds; UTF-16 vs code-point key ordering; control characters; U+2028; numbers 0.1, 1.5, 100.0 / 1.50 given as input text, 1e21, 1e-7, 5e-324, −0, 2^53, 2^53+1; `rejected[]`; plus `ContentVersionIdentity` vectors.
  - Four per-contract goldens.
- TS:
  - `keCanonicalJson()` in `packages/contracts/src/knowledge-engine-canonical-json.ts` (no `node:` imports);
  - sha256 in `src/lib/knowledge-engine/content-hash.ts`;
  - `knowledge-engine-contracts.ts` predicates.
- Java: `knowledgeengine.canonical.KeCanonicalJson`, a handwritten serializer. Parse with `USE_BIG_DECIMAL_FOR_FLOATS` + `STRICT_DUPLICATE_DETECTION`; reuse B's `EcmaNumberFormat`. The foundation `CanonicalJson` stays untouched.

**Modify:**
- `bundle.mjs` `MODULE_ORDER` and `index.json`;
- `additionalProperties:false` pin list and `VERSIONING.md` exceptions;
- the `neutral-parity.ts` W5-C section;
- the "Wave 5 W5-C" section in `contracts/README.md`: producer check = UTF-8 bytes of `JSON.stringify(envelope)` ≤ 262 144, else `ENVELOPE_OVERSIZE`; the DB CHECK is a backstop.

**Tests:** TS contract and content-hash suites; Java `KnowledgeEngineContractTest`; `KeCanonicalJsonGoldenTest` (string equality, hash equality, idempotent re-canonicalization).

**Exit:** `npm run contracts:check` clean; typecheck; vitest; `mvnw -pl platform-knowledge-engine -am verify`.

### W5-D1a: Core ambient transaction (no behaviour change)

- `executor.ts`: AsyncLocalStorage store; `resolveExecutor(tx?)` resolves explicit `tx`, then ambient, then `db`.
- New `ke-op.ts`: `runKeOp(fn, {isolation?, retry?})`.
- Savepoint wrappers for the `promoteVersion` fan-out and the `proposeEdge` check violation.

**Tests:**
- all 58 KE test files green;
- new tests: nested service calls see the ambient tx; a swallowed fan-out failure does not roll back the pointer; no ALS leak across concurrent calls.

### W5-D1: Core fact emission, graph ops

**Create:**
- `0054_ke_authoring_fact.sql`:
  - `ke_authoring_fact`: the `domain_outbox` shape plus `sequence bigint UNIQUE`, `event_id uuid UNIQUE`, `envelope jsonb` with the 262 144 CHECK;
  - `ke_authoring_stream(stream text PK, last_sequence bigint)` seeded with `'global', 0`;
  - RLS enabled with no policy, as in 0023;
  - Drizzle schema `authoring-fact.ts` and a journal entry.
- `src/application/ke-authoring-facts.ts`: builds the payload from C's types, validates it with Ajv, checks size, then `UPDATE ke_authoring_stream … RETURNING` as the **last** statement in the tx (the row lock serializes commit order with sequence order), then inserts the fact.

**Modify:** the concept, fact-node, block, page, graph and lifecycle services, for each op:
- wrap it in `runKeOp`;
- collect `generated` (ids, timestamps, CAS prior state) and `effects[]` (table, key, post-state canonical hash; excluding `stale_dependency_queue`);
- add `publication` on block publish, `promoteUpdateVersion` and `promoteFactNodeVersion`.

Rules:
- An op that writes nothing (CAS lost, edge rejected) emits no fact.
- Also move the reads that ran outside the tx (rename, deprecate, redirect cycle check) inside it.

**Tests** (real PG17 lane, not PGlite):
- each op emits exactly one valid fact;
- a failure after the writes rolls back both;
- 50 concurrent mixed ops give gapless sequences;
- a merge serialization retry leaves no gaps;
- the 58 files stay green.

**Exit:** no graph op commits without its fact.

### W5-D2: Core fact emission, review, validation and governance

**Modify:** the review service (`submitOutcome`, `approveFactNodeVersion`, `assertExit`), the validation service (`runForPhase` → `validation.run`, rows in `validationResults`) and the governance service (7 ops). `openSourceDefectEscalation` and the AI pipeline are excluded and documented.

**Create** `src/test/ke-write-path-scan.test.ts`: it fails if any `.insert(`, `.update(`, `.delete(` or `onConflictDo*` in `src/repositories/knowledge-engine/drizzle` is reachable from a service method that is not in the closed `KeAuthoringOp` → method map.

**Exit:** all 28 ops covered; the scan is green and fails when an uncovered path is injected.

### W5-E: Core relay and snapshot exporter

**Relay** `src/application/ke-authoring-relay.ts`:
- copies the `registration-relay.ts` pattern;
- allow-list = exactly `knowledge_engine.legacy.mutation_recorded` v1;
- `FOR UPDATE SKIP LOCKED`, in sequence order;
- target `platform_event_backbone` with `ON CONFLICT (event_id) DO NOTHING`; an envelope-hash mismatch on conflict fails closed.

**Worker** `scripts/ke/run-authoring-relay.ts`: a one-shot drain, no scheduler.

**Exporter** `scripts/ke/export-authoring-snapshot.ts` with `src/lib/knowledge-engine/authoring-snapshot.ts`:
- REPEATABLE READ;
- W = `ke_authoring_stream.last_sequence`;
- paged canonical JSON per the snapshot query v1, tables in FK order;
- reports the body float census (T4 check).

**Tests:**
- relay IT against a local backbone: dedup, conflict, order;
- snapshot under concurrent writes: W fixed, stale cursor rejected;
- byte-reproducible for a fixed DB.

### W5-F: Spring backfill and baseline

**Create:**
- `backfill/LegacyAuthoringSnapshotSource` (port) and `FileLegacyAuthoringSnapshotSource` (operator path);
- `backfill/AuthoringBackfillService`: FK order, checkpoint, restartable, idempotent by preserved ids, backfill DataSource `"knowledge-engine-backfill"`, rows that conflict with triggers are reported fail-closed;
- `identity/ContentVersionIdentity` (`nameUUIDFromBytes("kpss-os:knowledge-engine:v1:content-version:<kind>:<id>:<seq>")`);
- `publication/PublishedBodyBuilder` (C's body rules);
- `publication/BaselinePublicationService`: published → sequence 1, `MIGRATION_TIME`; draft/review/approved → no content version; deprecated/archived → `NO_CONTENT_VERSION` map row (D1); each insert writes an outbox row;
- the role mirror into `knowledge_engine_role_grant`.

**Tests:** BackfillIT (crash at each page then restart; a re-run is a no-op); identity vectors equal C's golden; reconciliation of row hashes against a fixture snapshot.

**Exit:** every published artifact has one baseline content version, and every artifact has a map row.

### W5-G1 / G2: Spring apply services

- **G1** `application/graph/**`: one apply service per graph op.
  - Inputs are the fact's ids, clocks and CAS prior state.
  - Authorization is re-checked against the role grant table; a denial is a parity incident.
  - Publish mints `publish_sequence = last + 1` with `LEGACY_SHADOW` and `published_at` = the fact's commit time.
  - Merge reproduces the DELETE/UPDATE repoints.
  - D5: a block promote does not mint a page version.
- **G2** `application/{review,governance}/**`: four-eyes; gates evaluated over recorded `validationResults`; RFC stage CAS; exception, override, ownership transfer, audit.
- **Tests:** a unit test and an IT per op, including stale CAS, denial and minting.
- **Exit:** the fixture op corpus reproduces Core effect hashes.

### W5-H: shadow consumer (V018)

**V018:**
- `knowledge_engine_shadow_receipt` (append-only);
- `knowledge_engine_apply_cursor`;
- `parity_incident`, `parity_report`;
- SECURITY DEFINER consume function with `REVOKE ALL FROM PUBLIC` (V006 precedent).

**Create** `shadow/{KeBackboneReader,KeShadowConsumer,KeShadowRuntimeGuard,ShadowConsumerName…}`:
- `(append_xid, event_id)` keyset, MAX_BATCH 500;
- strict sequence check (a gap halts);
- one tx covering apply, receipt and inline parity (effect hashes and `bodyHash` vs `content_hash`);
- a mismatch writes an incident and halts;
- not wired in the module; tests assemble it the way `ShadowBackboneHarness` does.

**Modify:** the Spring registry (pin, scope-fence [1..18]).

**Tests:** mirror the Account suite (`ConsumerIT`, `CrashRetryIT`, `CursorLateCommitIT`, `SameXidBatchIT`, `IncidentContainmentIT`, `PrivilegeIT`, `ArchTest`, `SourceScanTest`), plus gap-halt and resume after re-backfill.

### W5-I: parity harness and cross-runtime e2e

- `parity/KeParityReconciler` with a CLI, at watermark W: per-table row hashes, every content version hash, governance state, ordered review transitions. Writes to `parity_report` and a JSON artifact.
- `src/test/w5-ke-shadow-e2e.test.ts`: Core op → fact → relay → backbone → Spring → parity, using `CrossRuntimeNode`. The scenario corpus covers all 28 ops, including merge/split/redirect, promote, rework, and RFC to release.
- **Tests:** an injected-drift test (Core row, Spring row and body each) is always detected.
- **Exit:** a clean report over the full corpus.

### W5-J: concept usability

- KE `query/ConceptUsabilityQueryService` (contract types; redirect resolution through `ConceptLifecycleInvariants`).
- Curriculum `SpringKeShadowConceptCatalog` implementing `ConceptCatalogView`, with `catalogLabel = "spring-ke-shadow"`. It uses contract types only; `NO_KNOWLEDGE_ENGINE_DEPENDENCY` stays green.
- **Tests:** contract golden; mapping validation against a fixture shadow catalog.

### W5-K: QB module and schema (V017)

**Create** the Exam Catalog-style module set:
- `QuestionBankModule` (off by default), `…Properties`, `…Schema`, `…PersistenceProbe`, `…ReadinessCheck` (`question_bank`), `…RuntimePrivilegeGuard`, `Postgres…Repository`, `QuestionBankIdentity`.

**V017:**
- tables: `question` (status CAS), `question_draft_revision` (append-only), `question_review` (append-only), `question_version` (immutable), `question_version_secret` (immutable), `question_exam_mapping` (C14), `question_bank_role_grant` (D4), `legacy_item_map` (append-only, for W5-N), `platform_outbox`;
- conditional grants for `kpss_question_bank_app` and `kpss_question_bank_secure` (T6).

**Modify:** the Spring registry (registration commit after A; scope-fence [1..17]).

**Tests:**
- SchemaIT, AppIT;
- PrivilegeIT: secret table SELECT only for the secure role; app role INSERT only; immutability for both;
- ArchTest: `delivery ↛ secret`, no sibling packages.

### W5-L: QB authoring workflow

**Domain:**
- KE status vocabulary: draft → review → {approved | draft | reject}, approved → published.
- Four-eyes: reviewer ≠ the revision's `created_by`.
- Publish uses a CAS on `question.status` plus a unique `(question_id, publish_sequence)`. It writes the version id `nameUUID("kpss-os:question-bank:v1:question-version:<qid>:<seq>")`, option ids `nameUUID(versionId, position)`, the secret row and the outbox row, all in one tx.

**Ports:**
- `ExamVersionLookup` (exam-catalog query v1);
- `ConceptUsabilityPort` (stub until W5-J; empty `concept_ids` allowed only for baseline, T9).

**Contracts:** 5 commands and the `question-version-published` v1 event (identity plus learner-safe fields, `additionalProperties:false`). Contract-registry mutex after C.

**Tests:** domain tests; ITs for publish concurrency (gapless), four-eyes rejection, trigger immutability and outbox atomicity.

### W5-M: derived artifacts and leak contract

**Create:**
- `question-delivery.v1.json` with `LearnerQuestionArtifact` and `AttemptServingQuestionSnapshot` (both closed at every level) and `SecureGradingArtifact`.
- `delivery/QuestionArtifactDeriver`: the only reader of the secret repository; reads through the secure DataSource.
- KE `projection/AssessmentLearnerProjection`: an allow-list of stem, option texts, `measured_lo` and difficulty. It strips `correct_answer`, `answer_rationale` and solution refs, and drops `misconception` edges (D3).

**Leak suite**, TS and Java:
- (a) a key ban scoped to the learner schemas and the QB event (C16);
- (b) a synthetic sentinel canary across all three artifacts and the event; the correctness mapping is not encoded; the correct position is not constant;
- (c) the ArchUnit rule;
- (d) the KE projection;
- (e) `content-api.test.ts`: recursive key and value scan of the 6 public routes; `internal-game` classified as a secure route;
- `content-drift.test.ts`: `getPlayableLessons()` is never returned publicly;
- optional: `redaction.ts` gains `correctindex` and `correctoptionid`.

**Exit:** M15.4 "contract test proves no answer-key leakage", green in TS and Java.

### W5-N: QB baseline from `@kpss/study-content` (D2)

- `scripts/qb/export-study-content-pool.ts` writes `QB/main/resources/baseline/study-content-pool.<revision>.json` from `getQuestionPool()`, pinned to `getContentVersion().revision`.
- Spring: `baseline/StudyContentPoolSource` (port + file adapter) and `BaselineQuestionImporter`:
  - `question_id = nameUUID("kpss-os:question-bank:v1:legacy-item:"+legacyId)`, sequence 1, `MIGRATION_BASELINE`;
  - options per T8, feedback per T7;
  - map rows with dispositions for the 142 non-pool challenges and the 7 duplicate texts.
- **Tests:**
  - idempotent re-run;
  - counts 487 = 116/157/105/109/0;
  - every id mapped;
  - the M positional check passes;
  - a re-import at a new revision only appends.

### W5-O: DEV_READY(5) closure

- Evidence entry in `DEFERRED_EXTERNAL_GATES.md` (local evidence, plus the deferred external items from plan §4).
- Boundary notes: states stay `LEGACY_AUTHORITY`, `targetProvisioned: false`.
- Roadmap fixes from plan §1.6.
- Findings log: the `sectionTitle` leak; cog01 `correctIndex` with every answer at index 0; weak leak tests; the stale `lessons-data.ts` header.
- Full repo gates, full Spring verify, independent QA PASS.

---

## 5. Owner decisions D1–D6 (resolved to the plan's defaults)

- **D1:** deprecated or archived artifacts get no content version; the map row records disposition `NO_CONTENT_VERSION` and the reason.
- **D2:** yes, baseline the `@kpss/study-content` pool into QB, local only.
- **D3:** `correct_answer` stays in KE `assessment` blocks, with an allow-list learner projection (W5-M). No move to QB in Wave 5.
- **D4:** QB has its own `question_bank_role_grant`; no reuse of KE grants.
- **D5:** a page content version captures the resolved pinned block versions; a block promote does not mint a page version (same as Core).
- **D6:** snapshot transport is a CLI file export; no internal service route.

---

## 6. Risks

1. **Contention with the concurrent Wave 2 agent.** The contract registry, `scope-fence.test.ts`, `check-core-runtime-boundaries.ts` and Flyway numbering are dirty or staged. Gate 0 plus the registry mutex. Never revert or stash the other agent's files.
2. **Flyway ordering.** Parallel K and H could invert numbers. Take the number at commit time, pin on close; the immutability test catches inversions.
3. **The global stream lock serializes every KE write.** It can deadlock or abort SERIALIZABLE merge and appendBlock. Mitigation: take the lock last and retry on serialization failure. Acceptable at authoring volume; measure in the D1 concurrency IT.
4. **The AsyncLocalStorage and savepoint retrofit** touches frozen KE code (58 test files). Risks: an ALS leak, or changed error semantics. Mitigation: D1a ships first as a no-behaviour-change commit.
5. **Spring is stricter than Core.** Spring triggers and grants that Core never enforced could reject legitimate Core mutations (merge DELETEs and UPDATEs, see C7) or historically mutated rows. Mitigation: the repository-scan-derived matrix, plus fail-closed backfill reporting.
6. **JCS and differential divergence:** ES vs Java whitespace, Turkish casing (ICU vs JDK Unicode versions), numbers above 2^53, the `\b` boundary, Jackson number and escape output. Mitigation: corpus groups, goldens, and recorded ICU/Unicode versions.
7. **Envelope size.** Large `block_version.body` values hit the 262 144-byte fact limit, and Spring outbox rows are capped at 16 384. Mitigation: `ENVELOPE_OVERSIZE` fails closed; published events carry hashes only.
8. **No live KE traffic and no publish history.** Parity is proven only on synthetic corpora. Baselines start at sequence 1 with migration-time `published_at`. A real-snapshot dry run is an `EXTERNAL_CERTIFIED(5)` item.
9. **Validation trust.** The shadow mirrors Core verdicts; a Java port of validation is a cutover prerequisite.
10. **Answer-material leaks outside QB** (pre-existing, logged, not fixed in Wave 5):
    - `sectionTitle` leaks the answer for 19 or more items;
    - cog01 has `correctIndex` likely in the RSC payload, with every answer at index 0;
    - `internal-game` lets a credentialed caller enumerate the pool;
    - `game_sessions.items` stores answer keys at rest.
11. **Pool ids are not edit-stable** (step renumbering, sibling-dependent membership). Re-importing at a new revision appends; historical `game_answers.item_id` values resolve only through `legacy_item_map`.
12. **The `ke_role` model gap.** Core is single-valued and Spring is multi-row; the Wave 5 mirror is 1:1. Widening it needs a Governance RFC.
13. **Docker dependency.** Every `*IT` and failsafe gate needs Docker Desktop running. PGlite must not be used for concurrency or gapless tests (use the PG17 lane).
---

## 7. Window decisions (tech lead, recorded during execution)

### After W1 (A, C-ts, D1a)
- **W1-1:** run the curriculum gate as `mvnw -pl platform-curriculum -am verify` (`-am` is required; without it a stale `platform-foundation` from `~/.m2` is used).
- **W1-2:** the Supabase TEST project named in `.env.test.local` no longer exists, so Core integration tests skip by default. The KE real-PG17 lane runs against a local throwaway PG17 (migrated + `validation-registry` seeded). The two Supabase-Auth suites (`authz.integration`, governance RLS describe) stay environment-blocked until a TEST project is restored (`DEFERRED_EXTERNAL_GATES` item for W5-O).
- **W1-3:** `services/spring-platform/scripts/generate-ke-schema-manifest.ts` is added to the Core owner's `allowedPathPrefixes` in `check-core-runtime-boundaries.ts` (it imports Drizzle table definitions only and never opens a connection), not to the tiny cross-DB exception list.
- **W1-4 (hand-off to F/H):** `legacy_ke_artifact_map` allows one row per `legacy_ref` for life, and `knowledge_engine_role_grant` is a snapshot-per-`recorded_at` log with no revocation/empty-set marker and no runtime INSERT. Either need is a forward migration in the slice that needs it.

### After W2 (B, C-java, D1, K)
- **W2-1 (D1, fact size):** the exact 262 144-byte limit is a CHECK on `envelope_bytes`; the `envelope` jsonb carries a looser 524 288 backstop, and the W5-E relay re-checks the byte length before publishing. Accepted.
- **W2-2 (D1, runtime validation):** fact admission uses the committed strict W5-C predicate (`packages/contracts/src/knowledge-engine-contracts.ts`), which is tested against the JSON Schema goldens, instead of a runtime Ajv call. Accepted; Ajv stays a test/contract-tool dependency for this path.
- **W2-3 (D1, block bodies in facts):** `block.create_version` facts keep the full block body (quiz answer data included). The authoring stream is internal Core→Spring transport, never learner-facing; oversize bodies fail closed with `ENVELOPE_OVERSIZE`. Published events (W5-C) carry hashes only.
- **W2-4 (D1, rejected promotes):** a rejected `block.promote_update_version` still emits a fact under that op name with only `validation_result` effects; consumers (G1/H) read success from `publication`.
- **W2-5 (actor attribution, before E/H):** every KE mutation Server Action in `src/actions/knowledge-engine/*.ts` must wrap its `*Core(...)` call in `withKeActor({ userId, role }, …)` using the actor `requireKeRole()` resolved, so no fact carries the sentinel actor with `actorSource='unresolved'`. Assigned to slice **W5-D1b** in W3.
- **W2-6 (T6 vs W5-M):** option (a). The secret-reading deriver does NOT live in `delivery/`. W5-M puts `QuestionArtifactDeriver` in a new `questionbank/derivation/**` package (owned by M) that is the only reader of the secret repository and writes derived artifacts; `delivery/` reads only derived artifacts. K's `QuestionBankArchTest.delivery_never_depends_on_the_secret_plane` stays as is, and M adds `derivation` to the allowed sibling list only through K's ArchTest in M's registration step.
- **W2-7 (V017 pinned choices, binding for L/M/N):** extra `secret` sub-package; 0-based option positions; `legacy_item_map` dispositions `QUESTION_VERSION` / `DUPLICATE` / `NOT_IMPORTED` (any other needs a reason); `question_bank_role_grant` is an append-only GRANT/REVOKE event log; owner columns fixed at INSERT; origin composite FK; gapless publishing via `previous_publish_sequence`; `is_learner_option_list` option shape.
- **W2-8 (D4):** `kpss_question_bank_runtime` has SELECT only on `question_bank_role_grant` (V016 precedent). A governance command that writes grants needs a dedicated writer role in a forward migration.
- **W2-9 (L):** four-eyes before publish (a published AUTHORED version must reference an approving review of its `source_revision`) is a W5-L application invariant proven by W5-L ITs, not a database constraint.
- **W2-10:** `canonical/KeEcmaNumberToString` (C) and `domain/ecma/EcmaNumberFormat` (B) are two ES Number-to-String implementations; W5-I adds a cross-test that they agree on the B corpus number cases.

### After W3 (F, D2, D1b, L, J)
- **W3-1 (D2):** nested publications are not lifted into a fact's `publication`; `carryValidationResults` is allowed across a savepoint because `validation_result` rows are declared by id; the review and governance services emit facts only when wired to the Drizzle validation service / governance repository, so the in-memory-fake paths (W5-B corpus, governance unit tests) stay database-free. An injected runner may replace the `instanceof` check later.
- **W3-2 (D2):** `KeAuthoringOpRecorder` gained `recordValidationResultWrites`; fake recorders must implement it.
- **W3-3 (D1b):** W2-5 is closed: every KE mutation Server Action binds its actor through `withKeActor`, enforced by `ke-actor-attribution.test.ts`.
- **W3-4 (residual, accepted):** `runValidation`, `assertReviewExit` and `recordAuditLog` stay role-ungated by design (no authorization change in Wave 5). A caller without a KE role produces a fact with `actorSource = "unresolved"`; H and I must accept it and count it, never drop it.
- **W3-5 (F):** a fact node is "published" iff `latest_published_version` is non-null (Core has no fact-node status column). Confirmed.
- **W3-6 (F hand-off to E):** the snapshot export layout is one `KeGetAuthoringSnapshotResponse` page per `*.json` file, read in ascending zero-padded file-name order (`page-000001.json` …), one watermark for all pages, `nextCursor = null` only on the last page, every table emitted at least once. Exporter cursors are opaque to Spring.
- **W3-7 (F hand-off to G1):** G1 reuses `identity/LegacyArtifactRef.forContentVersion` for map rows (one ref per publish sequence) and `publication/ContentVersionPublishedEvent.envelope(...)` for outbox rows.
- **W3-8 (J hand-off to H):** `PostgresConceptUsabilityReadModel` currently derives readiness from the completed backfill watermark; H switches it to the shadow consumer's own apply cursor. A crashed `in_progress` backfill checkpoint keeps the shadow `SHADOW_NOT_READY` (fail closed, intended).
- **W3-9 (wiring, new slice W5-W, runs after M):** the Spring composition is not wired yet. Slice **W5-W** (owns `KnowledgeEngineModule`, `KnowledgeEngineProperties`, `QuestionBankModule`, `QuestionBankProperties`, the Spring registry, and a new in-process exam-catalog `ExamVersionLookup` adapter in `platform-app`) registers: the KE backfill (backfill DataSource property, operator entry point, off by default), `ConceptUsabilityQueryService` + `PostgresConceptUsabilityReadModel` beans, the QB `QuestionBankAuthoringService` with the exam-catalog adapter and a KE-backed `ConceptUsabilityPort` replacing `StubConceptUsabilityPort` (mapping `ConceptUsabilityUnavailableException` to the port's not-ready failure), all behind the modules' off-by-default flags, with AppITs.
- **W3-10 (L):** the event payload carries option ids and metadata ids, never stem/option text or answer keys; the shared QB vocabulary lives in `commands/question-bank.create-question.v1.json`; `MIGRATION_BASELINE` questions are refused by every authoring command.
- **W3-11 (revised run windows):** W4: G1 ∥ E ∥ M. W5: G2 ∥ N ∥ W. W6: H. W7: I. W8: O. (G1 → G2 → H stays one lane; W wires everything that exists after M.)

### After W4 (G1, E, M)

- **W4-1 (E, lead):** `scripts/ke/export-authoring-snapshot.ts` and `scripts/ke/run-authoring-relay.ts` join the Core owner's `allowedPathPrefixes` (both refuse a non-local `DATABASE_URL`). A new owner `platform-event-backbone` owns `PLATFORM_EVENT_BACKBONE_DATABASE_URL`, allowed only in the relay entry point. The pinned identifier list in `architecture-boundaries.test.ts` grows by that one name.
- **W4-2 (E, residual for H/I):** the snapshot watermark only moves on fact-emitting writes. A `profiles.ke_role` change or a `validation_rule` seed changes snapshot content without moving it, and a role change after an export is never carried by the stream. H and I treat the role mirror as re-snapshot-only; I counts drift there as a known difference, not a parity failure. Relay exit code 2 = stalled (`HEAD_NOT_CLAIMABLE`).
- **W4-3 (G1 → H):** G1 ships the apply services only. H owns receipts, redelivery idempotency, sequence/gap handling, `parity_incident` persistence and wiring `GraphApplyService` into the module. `GraphApplyService.apply` returns typed incidents for `ApplyRejected`, invalid facts, canonical-JSON and data-access errors; any other `RuntimeException` still escapes (the transaction rolls back). H must catch it at the consumer boundary and record it as an incident, never drop the fact.
- **W4-4 (G1, residual):** `knowledge_engine_role_grant` cannot express "no roles left" (W1-4), so a full role removal keeps the last non-empty snapshot. Accepted for Wave 5; a forward migration is a later-wave item. `stale_dependency_queue` rows are never fact effects and are not mirrored; I counts them as a known difference.
- **W4-5 (G1, test gap for G2/I):** these implemented domain re-checks have no IT yet: merge into a terminal concept, loser↔winner direct edge (`graph_conflict` / `contradicts_conflict`), merge `redirect_conflict`, the AP-26 disallowed transition, and M-03 contradicts on `page.append_block`. G2 or I adds them.
- **W4-6 (G1 corpus):** the op corpus is committed data recorded from real Core runs (Core's random ids and clocks), guarded by `--check` and a contract re-validation vitest. Re-recording needs a fresh `core_ke_test*` database.
- **W4-7 (M):** the KE projection ships as `projection/AssessmentDeliveryProjection`, not `AssessmentLearnerProjection`, because `KnowledgeEngineArchTest.owns_no_learner_or_question_state` bans "Learner" in KE class names. Accepted; the ArchTest stays unchanged.
- **W4-8 (M):** derived question artifacts are built on read by `QuestionArtifactDeriver`, not stored, because V017 has no table for them (no migration in Wave 5). Delivery still reads only through `LearnerQuestionArtifactSource`; ArchUnit and ITs enforce the secure/runtime split.
- **W4-9 (M → W):** W5-W also registers `QuestionArtifactDeriver` with `PostgresPublishedQuestionVersionReader` bound to `questionBankDataSource`, `PostgresQuestionVersionSecretReader` bound to the optional `questionBankSecureDataSource`, and `LearnerQuestionDelivery`, behind the module's off-by-default flags.
- **W4-10 (M, pre-existing leaks for O):** `sectionTitle` in the internal-game payload, cog01 `correctIndex`, and `internal-game` pool enumeration for a credentialed caller are recorded for W5-O (risk 10), not fixed in Wave 5.

### After W5 (G2, N, W)

- **W5-1 (G2 → H):** all 28 ops now go through G1's single dispatcher; `application/apply/KnowledgeEngineApplyService` is H's per-fact entry point (not `GraphApplyService` alone). G2 added the final catch (closes W4-3): any `RuntimeException` becomes `ParityIncidentKind.UNEXPECTED_FAILURE` with rollback. H persists that kind like the others (any V018 CHECK/enum on `parity_incident.kind` includes it) and counts `GraphApplyOutcome.Applied.actorUnresolved()` (W3-4).
- **W5-2 (G2, residual for H):** H adds an IT that applies a rejected `block.promote_update_version` (W2-4) through `KnowledgeEngineApplyService` over a mirror seeded with `validation_rule`, asserting Applied with only `validation_result` effects and no mint. H may make two precision fixes in `application/governance/**`: wrap `KeAuthoringTable.fromWire` failures as `InvalidLegacyFactException`, and compare owners null-safely so a NULL owner is `STALE_PRIOR_STATE`, not `UNEXPECTED_FAILURE`.
- **W5-3 (G2, accepted):** Spring is stricter than Core in one place: for submit_outcome, propose_rfc, grant_exception/override, record_audit_log and transfer_ownership the server-derived identity must equal the fact's actor. This always holds for Server Actions (D1b); a direct service caller binding a different actor surfaces as a parity incident, which is the intended signal. `review.assert_exit` gate verdicts are not recorded by Core, so Spring checks only consistency of the recorded run.
- **W5-4 (G2 operations):** review gates and exception/override checks read `knowledge_engine.validation_rule` from the mirror; the production backfill must carry the registry rows (the snapshot already includes the table).
- **W5-5 (N, spec amended to measured data):** the real pool (rev-c46701e1) has 487 = 116/157/105/109/0 and 142 non-pool challenges as specified, but **0 true duplicates** (same stem + same answer) and **4 shared-stem pairs** with different answers, not "7 duplicate texts". The 4 pairs are imported as separate questions with a reason on their map rows; the DUPLICATE rule is implemented and proven synthetically. O records this.
- **W5-6 (N, known gap for O):** a re-import at a new revision cannot detect an explanation-only change (the explanation lives in the secret table the runtime role cannot read). Accepted for Wave 5. The import emits 487 `question_bank.question_version.published` events into the outbox; no consumer exists in Wave 5.
- **W5-7 (W):** with KE off, the QB `ConceptUsabilityPort` fails closed (`UnconfiguredKnowledgeEngineConceptUsabilityPort` answers not-ready: create/revise work, submit/publish are refused). `StubConceptUsabilityPort` is test-only and an ArchUnit rule forbids the app from referencing it. Without Exam Catalog wiring every exam mapping is refused (`EXAM_MAPPING_INVALID`). The KE backfill runs once at startup only when `backfill.enabled=true`, and fails closed.
- **W5-8 (follow-up slice W5-W2, runs with I):** (a) register `BaselineQuestionImporter` with an off-by-default operator entry point; (b) add a backfill-role exact-boundary privilege guard (new KE root class) and run it before the backfill runner; (c) log/metric the `ConceptUsabilityIntegrityException` case before mapping it to not-ready; (d) optional app-level adapter wiring Curriculum's `SpringKeShadowConceptCatalog` to the KE query service (Curriculum still must not depend on KE).
- **W5-9 (revised run windows):** W6: H. W7: I ∥ W2. W8: O.

### After W6 (H, E-iso)
- **W6-1 (lead fixup):** `KnowledgeEngineModule` javadoc updated: concept-usability readiness now follows the W5-H shadow consumer's apply cursor (W3-8 closed), not the backfill watermark. Documentation only.
- **W6-2 (recovery after a halt at an update fact — decided, option 1):** the insert-only W5-F backfill refuses an in-place re-backfill over a mirror whose halted fact updates an existing row (`CONFLICTING_EXISTING_ROW`, checkpoint stays `in_progress`, stream and readiness stay NOT READY = the operator signal). For Wave 5 the **only supported recovery is a fresh-mirror rebuild** (new datastore + real backfill at watermark W + backbone replay), proven by `KeShadowGapHaltAndResumeIT`; the old datastore keeps the incident evidence. In-place recovery is supported only for halts at insert-only facts. An operator "abandon backfill run" / mirror-reset path (V019+) and a reconciling backfill mode are deferred to the cutover wave and recorded by O as follow-ups.
- **W6-3 (operator rules, documented in `KeShadowConsumer` javadoc, no code gate):** stop the consumer before any re-backfill; re-backfill only a fresh or reset mirror (insert-only backfill never removes rows Core deleted); a completed run whose watermark equals the applied sequence clears a halt without importing anything (the acknowledged-unreadable-row path). I (W7) may expose its parity report as an optional operator pre-rebase check; making it a hard precondition is deferred with W6-2.
- **W6-4 (H, accepted):** `shadow_require_backfill_settled` cannot see an uncommitted backfill checkpoint; the remaining overlap window is caught fail-closed by the backfill's row-hash read-back. `KeShadowSnapshot` exports `validation_rule` and `stale_dependency_queue` from the Spring reference, not a real Core export. The consumer stays unwired in the module (brief design); tests assemble it via `KeShadowHarness`.
- **W6-5 (E-iso):** both W5-E integration files now run on their own throwaway Core databases (`ke-private-core-db.ts`); the xmin-horizon wait is bounded at 30 s and fails loudly listing blocking sessions. Databases from a killed run (`w5e_relay_core_*`, `w5e_snapshot_core_*`, `w5e_relay_bb_*`) are not auto-cleaned; harmless leftovers on the local test server.
- **W6-6 (lead fixup, gate flake):** `architecture-boundaries.test.ts` "L. current real repo remains green" is a whole-repo AST scan (~12 s alone) that exceeded the 30 s default timeout under the full parallel vitest run; it now has an explicit 120 s timeout. Assertions unchanged. W6 gate run: typecheck/lint/contracts/boundaries/curriculum/manifest/corpora green; vitest 4593/4594 (only that timeout); KE integration 340 passed with only the two Supabase-Auth suites failing (E-iso fixed the relay/snapshot flake); Spring 9 modules BUILD SUCCESS.

### After W7 (I, W2)
- **W7-1 (I, accepted deviations):** the W5-I e2e (`src/test/w5-ke-shadow-e2e.test.ts`) reverses the CrossRuntimeNode direction: vitest drives the Java `KeShadowE2EDriver` (borrowing `CrossRuntimeNode.postgresUrl` and the XRT protocol), and its Core database `core_ke_test_i_*` lives in the driver's Testcontainers PG17 rather than on 127.0.0.1:54371. Accepted: the proof (Core op → fact → relay → backbone → Spring consumer → CLEAN parity over the 28-op corpus, 70 real Core facts; drift detected with the drifted key named) is unchanged by the direction. The file stays a plain `.test.ts` in the default suite: it skips with a printed reason when Docker or the recorded KE classpath (`target/w5i-e2e/classpath.txt`, written by the KE Maven verify) is missing. **A skipped run is never gate evidence** (Wave 6 brief C18): `DEV_READY(5)` cites an unskipped run.
- **W7-2 (I, deferred):** packaging `KeParityCli` as an operator artifact (exec configuration or runnable classifier jar) is deferred to the cutover runbook; `scripts/ke/run-parity.ts` runs it from the recorded classpath and refuses (code 2) when an entry is missing. No freshness check against sources: re-run the KE verify before using it. The "ever published" orphan `LEGACY_SHADOW` check is not possible without a Core signal; recorded for O.
- **W7-3 (I):** both local-only guards (Java `KeLocalJdbcUrl`, TS `assertLocalJdbcUrl`) allow-list the JDBC query parameters (host/PGHOST/service overrides refused); the reconciler reads Spring in one READ ONLY REPEATABLE READ transaction; a duplicate snapshot key is a `DUPLICATE_SNAPSHOT_KEY` drift.
- **W7-4 (W2):** `BaselineQuestionImporter` behind `kpss.platform.questionbank.baseline-import.enabled` (default false, only with the QB datasource), runs once at startup, refuses malformed pools, idempotent; `KnowledgeEngineBackfillPrivilegeGuard` checks the backfill role's exact V016 grants (V018 adds none) and runs before the backfill runner (16 over- and 7 under-privilege cases in its IT); the concept-usability integrity case increments the OpenTelemetry counter `question_bank.concept_usability.integrity_failures` and logs `question_bank.concept_usability.integrity_failure` (count only) before mapping to not-ready (Micrometer is not on the classpath; no dependency added); Curriculum's KE concept catalog adapter wired in platform-app (Curriculum still does not depend on KE). No registry file needed a change. The shadow consumer stays unwired (W6-2/W6-3).
- **W7-5 (gate run, lead):** after Docker Desktop was restarted (stale AF_UNIX socket files under `%LOCALAPPDATA%\Docker\run` and `docker-secrets-engine` blocked startup; the folders were renamed, no data lost), the W7 window gate ran: typecheck, lint, contracts, boundaries, curriculum, manifest and both corpora green; KE integration 340 passed with only the two Supabase-Auth suites failing; Spring: all 8 modules green except one `AccountInitializationCheckpointIT` case (Hikari connection timeout under load), green 9/9 when re-run alone; vitest 4594/4604 with 10 failures from load (9 × 30 s timeouts, 1 read-api-client assertion), all 7 affected files green 307/307 when re-run alone. **The W5-I e2e ran unskipped in that gate (5/5, incl. "the operator parity report over the full corpus is CLEAN") and again alone (5/5)** — this is the `DEV_READY(5)` gate evidence (Wave 6 Gate 0 step 1). The experimental parallel gate (TS and 4 Maven modules at once) took 88 min instead of ~35 and caused those load failures; the full gate is sequential again and agent Maven verifies are capped at 2 concurrent.
