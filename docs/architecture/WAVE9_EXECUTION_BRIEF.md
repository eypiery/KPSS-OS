# Wave 9 — execution brief: Assessment (tech-lead synthesis, 2026-11-18)

> Companion to roadmap §M22 (Wave 9 — Assessment), §M23 (Assessment deep dive) and the Assessment rows of §M33, §M34, §M35, §M37 and §M38. It was produced from a read-only review of the repo at **970f06c** and **re-verified at ce87bfd** (main). At ce87bfd Wave 6 R1 is committed (W6-C c07a3bc, W6-A 00cbf85, W6-K cb0a3aa, W6-R d5447f5, W6-Q 251ce71, docs ce87bfd). The working tree carries uncommitted W6 R2 files (content-api, `check-core-runtime-boundaries.ts`, `architecture-boundaries.test.ts`, `package-lock.json`), and none of them touches exams-api or Assessment code. §1 corrects the roadmap; where the two differ, this brief wins. Owner decisions are closed with the recommended defaults and recorded in §2.2 under delegated owner authority.
>
> **Revision 1 (2026-11-18, first critic pass at ce87bfd, 24 findings; all verified against the repo and accepted, 3 with corrected detail, §7 critic notes):** the Exam Catalog policy table leaves V021 for a W9-K-owned `V022` with narrow edits of `ExamCatalogSchemaIT`, `ExamCatalogPrivilegeIT` and `ExamCatalogRuntimePrivilegeGuard` (T2a, §3.2, W9-K). No Wave 9 slice rides W6 R2 or W8 R2 any more: W9-L takes the one free slot of the W6 R3 code phase, and C, B, A, D, K, S, E and H all run in R2, which shares its physical window with the W8-O tail, as W8 R1 does with W7-O (§3.4, cross-wave slot table). Other changes: T3 grants support set-replace, cursor advance and re-answering; the T12 seam list matches the real signatures; T4 gains a backbone-reader datasource; the completed-event payload is bounded under the 16 384-byte outbox cap (T6); the T7 encodings are explicit; L seeds through `PUT /v1/exams/import` with fixed ids and timestamps; E owns a frozen pinned-question fixture; B's user set is `exams ∪ exams_stream`; X seeds AccountStanding and the baseline Preparation, and R never reports CLEAN over zero users. There are still **2 dedicated windows (4×)**.
>
> **Binding working mode:** Claude-only agents; one shared checkout, no worktrees; agents never run git write commands (the lead commits per slice after a green window gate); strict per-slice file ownership; each shared registry file is edited by one slice at a time; everything new is off by default; external and paid gates are deferred, never faked; unknown = TBD, recorded.
>
> **Speed target (Owner):** at least 3× Wave 5, which needed 8 windows, so at most 2 dedicated Wave 9 windows. Up to 8 parallel agents per window.
>
> **Plan:** one pre-work slice (W9-L) on the single free slot of the W6 R3 code phase, then **2 dedicated windows** (R2, R3): **4×**. R2 starts after the W8-G real run, with W8-O as one of its 8 slots (§3.4).

Sources: `MIGRATION_ROADMAP.md` §M22 (L1506 at ce87bfd), §M23 (1568), §M7 (378–426), §M8.1 (483–575), §M33 (1905), §M42; the lead re-anchors these at each Gate 0. Also `PLATFORM_ARCHITECTURE.md` §AI17 (3975), `WAVE6_EXECUTION_BRIEF.md` (C10, D-W6-3, T3, T14–T16, §3.4 R2/R3, W6-T, W6-Q), `WAVE7_EXECUTION_BRIEF.md` (C8, T6, Revision 6, §3, W7-A/B/N), the parallel drafts `WAVE8/10/11_EXECUTION_BRIEF.md` (§3.2, §3.4), `WAVE5_KE_QB_PLAN.md` §4, `WAVE3_CLOSURE.md`. No repository file was edited and no tests were run.

---

## 0. Summary and what is real today

**What Wave 9 delivers, locally and off by default:**
1. A new Spring module `platform-assessment` with its own schema and roles.
2. A greenfield attempt engine: start, answer, submit and deterministic server-side MCQ grading. It reads only Assessment-owned **pinned copies** of the attempt-serving snapshot and the secure grading key. Those copies are materialized when a question is published, in-process, from the Wave 5 Question Bank deriver.
3. The KPSS net-scoring rule moved into Exam Catalog as an immutable scoring policy.
4. Historical denemeler migrated into `MIGRATION_BASELINE` results through a new read-only exams-api owner query, with §M33 count and per-record-hash parity.
5. Grading parity and net parity on frozen fixtures captured from **unmodified** exams-api.
6. A trend-input projection in shadow with parity.
7. The producer event `assessment.attempt.completed` v1 (relay off).
8. A local exams-api writer-fence drill.

**What Wave 9 does not do:** move authority, fence production, switch traffic, re-point the cron, retire exams-api, or fold results into Learning (D-W9-3).

| Area | Verified state at ce87bfd |
|---|---|
| exams-api domain | `services/exams-api/src/domain/net-calculator.ts` = `correct - wrong / 4.0` (8 lines). The server recomputes net, including on import (`postgres-exams-repository.ts` L509); the client `net` is optional (`validation.ts:146`). `type` ∈ `genel_deneme \| gy_brans \| gk_brans \| konu_denemesi`. |
| exams DB (`EX/db/migrate.ts`) | `exams`: PK `id UUID`, `UNIQUE(id,user_id)`, no natural key, no `preparation_id` / `exam_version_id`, no FK to `auth.users`; `name TEXT NOT NULL`; `publisher`, `duration_min SMALLINT`, `note` nullable; `created_at`/`updated_at TIMESTAMPTZ` (microseconds). `exam_subject_results`: `subject_id VARCHAR(128)` (a Core `subjects.id` UUID as text), `net NUMERIC(5,2)` written explicitly (not generated), `UNIQUE(exam_id,subject_id)`. `exam_topic_results`: `topic_id VARCHAR(128)`, counts only, **no net**, `UNIQUE(exam_id,topic_id)`. Plus `domain_outbox`, `exams_stream(user_id, last_sequence)`, which is never deleted when a user's exams are. |
| exams-api routes | `/v1/exams` CRUD, `/export`, `PUT /v1/exams/import` (honours ids, `createdAt`, `updatedAt`: `postgres-exams-repository.ts` L490–523); `/v1/internal/exams/trend-inputs` (cron R2/R3) and `/ai-context` (AI Coach), both `EXAMS_SERVICE_SECRET`; `/v1/internal/exams/snapshot` (read-api only); the W3-N1 learner-state evidence route, registered through the repository-capability probe `asLearnerStateEvidenceSource` (`routes/index.ts` L26–29, L48–51) backed by the delegating method `PostgresExamsRepository.listLearnerStateEvidence` (L59–62). `app.ts` L137 mounts `createAuthMiddleware(verifier, { optional: true })`, and user routes refuse a missing JWT with 401 through `requireAuthenticatedUser` (`routes/exams.ts` L33). No attempt, answer or grading code. **10 test files plus 2 helpers** (`test-pg-helper.ts`, `test-backbone-helper.ts`). |
| Trend rule | `postgres-exams-repository.ts:547–582` `getCronTrendInputs`: per `subject_id`, `genel_deneme` only, `ORDER BY date DESC, created_at DESC`, `rn ≤ 3`, emitted only with 3 rows. Called from Core `src/application/cron.ts:209`. |
| Spring | 8 modules (`pom.xml:36–43`); Flyway V001–V018 (V019 = W7-A, V020 = W8-A). `SpringFoundationBoundaryTest.no_business_context_package` forbids `..platform.assessment..` (L44–58), and 6 lane rules list it as a forbidden target. Module provisioning classes migrate the whole set (`classpath:db/migration`, e.g. `ExamCatalogProvisioning` L76), so every new foundation migration runs inside every module's ITs. `application.yml` declares no jdbc-url key of a conditional module; those keys are documented in comments only (L118–130 discipline). |
| QB secure plane | Records `AttemptServingQuestionSnapshot` (`questionVersionId, questionId, publishSequence, contentHash, subject: questionbank.domain.QuestionSubject, stem, options: List<DeliveryOption>, difficulty: questionbank.domain.Difficulty, conceptIds, rationaleReleasePolicy: questionbank.domain.RationaleReleasePolicy`; `toJson()` maps to wire values) and `SecureGradingArtifact` (`…correctOptionId, rubric, rationales`). `QuestionArtifactDeriver.derive(UUID) → Optional<DerivedQuestionArtifacts(learner, attemptSnapshot, grading)>`, bean `questionBankArtifactDeriver`, derive-on-read through the `questionBankAnswerKeyReader`: either the secure DS, which is conditional and unset by default, or the fail-closed `UnconfiguredSecureAnswerKeyReader`. No table, no route. W6-Q proves the path does not survive an outage. `question-delivery.v1` caps `conceptIds` at 50 per question. |
| Backbone readers | `RegistrationBackboneReader(DataSource)` and `KeBackboneReader(DataSource)` take a dedicated read-only backbone `DataSource` (role with `SELECT ON platform_event_backbone` only, granted by the operator; see `KeShadowHarness` L70–82). They are constructed only in tests; no runtime wiring or key exists. W6-R's `BackboneDataSourceIsNotTheRuntimePoolIT` keeps the backbone pool separate from the runtime pool. |
| Exam Catalog | `ExamVersion{id, examDefinitionId, publishedAt, sections[curriculumSubjectId, questionCount, categoryGroup, order]}`. Immutable, with deterministic ids. **No scoring field.** KPSS v1 section counts: 30+30+27+18+9+6 = **120** (`kpss_exam_sections_v1_0.json`). `ExamCatalogSchemaIT:33` asserts the exact table list, L116–129 forbid cross-schema FKs and any column containing `topic`/`concept`; `ExamCatalogRuntimePrivilegeGuard` (L23–39) checks four tables in both directions. |
| Seams | `BaselineTarget.KPSS_V1` (examVersionId `c82f749e-…`, curriculumVersionId `eca4be84-…`, deterministic `baselinePreparationId(userId)`); `MaterializationEligibilityQuery.execute(userId)`; `MigratedBaselinePreparationQuery.execute(userId)`; Curriculum `legacy_subject_id` / `legacy_topic_id` (V009) via `CurriculumRegistryRepository.findById → Optional<CurriculumVersion>`. |
| Contracts, governance, others | Present: `assessment-exam-changed.v1`, `assessment.get-exam-snapshot.v1` (no free-text column, no topic rows), `question-delivery.v1`. No `assessment.attempt.*`, result or scoring schema. The key-ban regex (`question-delivery.ts:74`) is scoped to learner schemas. Governance: `assessment` = `LEGACY_AUTHORITY` / `SEALED` (`check-core-runtime-boundaries.ts:126–134`); `contexts.ts:70–77` `targetProvisioned:false`. Core copy `src/domain/net.ts`. game-api grades game answers server-side (Game Core). Foundation `platform_outbox` CHECK `pg_column_size(envelope) <= 16384` (V001 L38). |

---

## 1. Corrections to the roadmap

| # | Roadmap text | Correction (verified) |
|---|---|---|
| C1 | §M2.4 / §M6 (L344): `exams` keyed `(user_id,date,name,publisher,type)`, FK cascade to `auth.users` | The exams DB has PK `id UUID` and `UNIQUE(id,user_id)` only, with no natural key and no `auth.users` FK; the FK exists only in the dead Core drizzle schema. Natural key for migration = legacy `exams.id` (D-W9-5). |
| C2 | §M22.2 "`net-calculator.ts`" as the single scoring site | There are **two** copies (`EX/domain/net-calculator.ts` and Core `src/domain/net.ts`). `exam_topic_results` has no net. `exam_subject_results.net` is `NUMERIC(5,2)` and written by the app, not generated. |
| C3 | §M22.2 / §M23 "no grading path / secure grading does not exist" | game-api grades server-side today (Game Core). The §M22.3 "interim quiz flow on exams-api" still does not exist, so grandfathering is N/A (D-W9-9). |
| C4 | §M22.2 / §M22.4 "scoring config → Exam Catalog `ExamVersion`" | `ExamVersion` has no slot and is immutable, and adding a field would mutate published versions. → separate immutable `ExamScoringPolicy` keyed by `exam_version_id` (D-W9-1), in its own Exam Catalog migration (T2a). |
| C5 | §M22.1 / §M23 "Wave 5 builds … the attempt-serving snapshot + secure grading artifact plane" | Only record types derived on read exist. Materialization and transport are Wave 9 work (`WAVE5_KE_QB_PLAN` §4 L256; WAVE6 C10 / D-W6-3; FTA17 "mechanism open") → D-W9-2. |
| C6 | §M22.1 "Wave 3 `preparation_id` + version pinning" | exams rows carry neither. Historical results attach to the deterministic baseline Preparation (`BaselineTarget.KPSS_V1`), and Wave 7 does not re-key exams. Subject/topic ids map through the Curriculum v1 `legacy_*_id` columns, not topic→concept (D-W9-4). |
| C7 | §M22.1 bullet 3 + §M7 dotted W7→W9 | The fold (`assessment.attempt.completed` → Learning) is a post-cutover step in §M22.4 and **not in the exit gate**. The W7 brief C8 excludes assessment outcomes. The edge stays soft, and the fold is out of DEV_READY(9) (D-W9-3). |
| C8 | §M6 consumers "Core, cron, analytics" | Also: denemeler pages and actions (create calls `plannerServiceClient.appendTask`), dashboard, `analiz/rapor`, export/import, AI Coach `/ai-context`, the read-api projection + `/snapshot`, the W3-N1 evidence route, progress-api `wrong_answers.exam_id`, and the Core `wrong_answers` FK. Wave 9 changes none of them. |
| C9 | §M22.2 "trend inputs exams-api → cron" (no function named) | The function is `getCronTrendInputs` (exams-api) ← `systemGetTrendInputs` (`src/application/cron.ts:209`). Tie order beyond `created_at` is undefined (TBD; R reports ties as AMBIGUOUS, never CLEAN). |
| C10 | §M30 (≈L1845) "Answer-key protection: N/A (no keys today)" | Stale: keys exist in study-content, KE `assessment` blocks, `game_sessions.items` and QB `question_version_secret`. |
| C11 | §M7 hard row (L418) and `PLATFORM_ARCHITECTURE` §MIG "no Spring exists" | Stale: 8 modules (9 after W7-A, 10 after W8-A, 11 after W9-A). |
| C12 | §M38 critical journey "start / submit Assessment · grading" | No learner UI or journey exists, so there is no parity baseline. Wave 9 proves it at API level locally; the browser journey is TBD (product) and external (`W9-EXT-CRITICAL-JOURNEY`). |
| C13 | §M42 row (L2216) lists prerequisites "Wave 5 + Wave 3" | It conflicts with §M22.1. The real local prerequisites for this brief are in §3.1. |
| C14 | §M22 / §M23 have no "Local vs external" paragraph | DEV_READY(9) is defined in §5 of this brief. |
| C15 | §M16 step 5 "Assessment secure-artifact path where required" | It is `NOT_REQUIRED_IN_W6` (D-W6-3). Wave 9 waits on Wave 6 only for W6-R relays, the W6-Q proof and the W6-T controller list, not for W6 R3 content work. |

---

## 2. Tech-lead decisions

### 2.1 Technical decisions (binding for every slice)

- **T1 Module.** `services/spring-platform/platform-assessment`, root package `dev.kpssos.platform.assessment` (subpackages `port`, `store`, `domain/{attempt,grading,scoring,history,trend}`, `pinning`, `persistence`, `application`, `backfill`, `trend`, `parity`; owners in §3.5).
  - `AssessmentModule` is `@ConditionalOnProperty("kpss.platform.assessment.datasource.jdbc-url")`, off by default, following the V016/W5-A and W7-A discipline.
  - The module depends only on foundation, generated contracts and libraries. Cross-context access happens only in `platform-app` `app.assessment.**` (composition), through the seams listed in T12.
- **T2 Migration `V021__provision_assessment.sql` (W9-A; schema `assessment` only).** Expected number V021, the next free after W7-A's V019 and W8-A's V020; re-checked at G0-R2 (WAVE5 C1 rule). Tables:
  - `pinned_question(question_version_id PK, question_id, publish_sequence, content_hash, subject, snapshot JSONB, pinned_at)`.
  - `grading_key(question_version_id PK REFERENCES pinned_question, content_hash, correct_option_id UUID, pinned_at)`. Only grading needs are stored; no rubric and no rationale.
  - `pin_cursor(consumer_key PK, last_backbone_sequence, updated_at)` (one row per consumer, advanced by UPDATE), `pin_incident(id PK, question_version_id, event_id, code, detail, raised_at)` (insert-only).
  - `attempt(id PK, user_id, preparation_id, exam_version_id, scoring_policy_id, scoring_policy_hash, status CHECK IN ('STARTED','SUBMITTED'), question_count, started_at, submitted_at)`.
  - `attempt_question(attempt_id, position, question_version_id, content_hash; PK(attempt_id,position), UNIQUE(attempt_id,question_version_id))`.
  - `attempt_answer(attempt_id, question_version_id, selected_option_id NULL = blank, answered_at; PK(attempt_id,question_version_id))`. Re-answering before submit replaces the row (upsert); any INSERT/UPDATE/DELETE once the attempt is `SUBMITTED` raises (trigger).
  - `assessment_result(id PK, origin CHECK IN ('SPRING_ATTEMPT','MIGRATION_BASELINE'), attempt_id UNIQUE NULL, user_id, preparation_id, exam_version_id, result_date DATE, name, publisher NULL, legacy_type NULL, duration_min NULL, total_questions, note NULL, scoring_policy_id NULL, legacy_created_at NULL, legacy_updated_at NULL, source_watermark NULL, migrated_at NULL)`, with:
    - CHECK `origin='MIGRATION_BASELINE' ⇔ attempt_id IS NULL ∧ migrated_at IS NOT NULL` (no fabricated attempts, §M4.9/§M32);
    - CHECK `origin='SPRING_ATTEMPT' ⇔ attempt_id IS NOT NULL ∧ scoring_policy_id IS NOT NULL`;
    - a trigger that rejects UPDATE and DELETE of `SPRING_ATTEMPT` rows (and of their section rows): an attempt result is immutable for every role.
  - `result_section(result_id REFERENCES assessment_result ON DELETE CASCADE, section_key, curriculum_subject_id NULL, mapping_status CHECK IN ('MAPPED','UNMAPPED','NOT_APPLICABLE'), correct, wrong, blank, net NUMERIC(5,2))`.
  - `result_topic(result_id REFERENCES assessment_result ON DELETE CASCADE, legacy_topic_id, curriculum_topic_id NULL, mapping_status, correct, wrong, blank)`. Baseline only.
  - `backfill_checkpoint(run_key PK, after_user_id, pages, imported, skipped_ineligible, updated_at)`, `backfill_user_watermark(user_id PK, source_watermark, imported_at)`.
  - `platform_outbox` (foundation shape and 16 384-byte CHECK).
  - Immutability triggers on `pinned_question` and `grading_key`.
  - V021 creates nothing outside schema `assessment` and must not contain the `scope-fence` regex words or the `PreparationProgress` / `GlobalLearnerKnowledge` tokens.
- **T2a Migration `V022__exam_catalog_scoring_policy.sql` (W9-K; schema `exam_catalog` only).** `exam_catalog.exam_scoring_policy(id PK, exam_version_id UNIQUE REFERENCES exam_catalog.exam_version(id), rule_kind CHECK IN ('NET_WRONG_PENALTY'), wrong_answers_per_deduction SMALLINT CHECK > 0, net_scale SMALLINT CHECK = 2, policy_hash, provenance TEXT, registered_at)`; an immutability trigger; `kpss_exam_catalog_app` granted SELECT and INSERT only, in V010's grant pattern. Its FK stays inside `exam_catalog`, and no column contains `topic` or `concept`, so `ExamCatalogSchemaIT` L116–129 hold unedited. The number is re-checked at G0-R2 together with V021. W9-K edits only these existing files, narrowly (recorded in §7 like the W6-ST precedent): `ExamCatalogSchemaIT.java:33` (the table list gains `exam_scoring_policy`), `ExamCatalogPrivilegeIT.java` (the new table: SELECT/INSERT allowed, UPDATE/DELETE denied), and `ExamCatalogRuntimePrivilegeGuard.java` (`VERIFY_SQL` gains the four clauses for the new table, both directions).
- **T3 Roles (V017 pattern).**
  - `kpss_assessment_app`:
    - SELECT/INSERT on `pinned_question`, `attempt`, `attempt_question`, `attempt_answer`, `assessment_result`, `result_section`, `result_topic`, `pin_incident`, `platform_outbox`;
    - **INSERT-only with no readable column on `grading_key`**;
    - SELECT/INSERT/UPDATE on `pin_cursor`;
    - UPDATE only on `attempt(status, submitted_at)`, `attempt_answer(selected_option_id, answered_at)` (the re-answer upsert; the T2 trigger refuses it after submit) and the outbox delivery columns;
    - no DELETE anywhere; no USAGE on any other schema, `question_bank` included.
  - `kpss_assessment_grader`: SELECT on `grading_key` only.
  - `kpss_assessment_backfill`: SELECT/INSERT/UPDATE/DELETE on `assessment_result`, `result_section`, `result_topic`, `backfill_checkpoint` and `backfill_user_watermark` only. SELECT is required: a `DELETE … WHERE user_id = ? AND origin = 'MIGRATION_BASELINE'` reads its WHERE columns, and the no-op re-run check and the checkpoint restart read the watermark and checkpoint tables. The T2 trigger keeps `SPRING_ATTEMPT` rows out of its reach.
  - Three `ContextBoundDataSource`s: `assessment`, `assessment-grader`, `assessment-backfill`. Each has a runtime privilege guard (fail closed in both directions, the `ExamCatalogRuntimePrivilegeGuard` form).
- **T4 Keys (declared once by W9-A in R2, final).** `kpss.platform.assessment.{datasource.*, grading-datasource.*, backfill-datasource.*, pinning.enabled=false, pinning.backbone-reader-datasource.{jdbc-url,username,password}, backfill.enabled=false, backfill.run-key, baseline-client.base-url, baseline-client.page-size=20, baseline-client.caller-id=platform-assessment, baseline-client.credential=${KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL:}, attempt-routes.enabled=false, results-route.enabled=false}`.
  - The jdbc-url keys (`datasource`, `grading-datasource`, `backfill-datasource`, `pinning.backbone-reader-datasource`) are documented as comments in `application.yml`, never declared with an empty default (L118–130 discipline). The flags and client settings are declared.
  - An empty credential means the client refuses to start (W7-A precedent). `pinning.enabled=true` without a backbone-reader jdbc-url means the consumer refuses to start.
- **T5 Pinning (= the D-W9-2 transport).** An Assessment backbone consumer reads `question_bank.question_version.published` v1 from `platform_event_backbone`, which W6-R relays. Its reader copies the pattern of `platform-account/.../shadow/RegistrationBackboneReader` and never imports it.
  - The reader uses only the dedicated read-only pool `pinning.backbone-reader-datasource` (role with `SELECT ON platform_event_backbone`, provisioned by the operator; the test harness grants it as `KeShadowHarness` does). It never uses the runtime pool or an assessment pool (W6-R rule). W9-S builds that pool in `app.assessment.snapshot`.
  - For each event, the app-layer `QuestionArtifactSupplier` calls `questionBankArtifactDeriver.derive(id)` (bean by qualifier, secure DS).
  - The supplier verifies the derived `contentHash` equals the event's, maps to Assessment-owned records (subject as `QuestionSubject.wire()`, the snapshot as `toJson()`), and writes `pinned_question` + `grading_key` in one transaction. In the same transaction it advances `pin_cursor` by UPDATE.
  - Dedupe is by `questionVersionId`, never `eventId` (WAVE6 C25).
  - A mismatch or an unconfigured secure reader raises an incident and halts; nothing is pinned.
  - Attempt-time code never reaches any `questionbank` class or DB.
- **T6 Grading.**
  - Per question: `CORRECT` iff `selected_option_id = grading_key.correct_option_id`, `BLANK` iff null, else `WRONG`.
  - Per section (QB `subject` wire value): counts, then `net = correct − wrong / wrong_answers_per_deduction`, `BigDecimal` scale 2, exact (multiples of 0.25).
  - Grading happens in `submit`: the keys are read with the grader DS (immutable rows), and the result, sections and outbox row are written in one app-DS transaction.
  - Submit is idempotent by `attemptId` (second call → same result, no second outbox row). Deterministic only, no LLM (§AI17).
  - **Completed-event payload bound.** Per question the event carries only `{questionVersionId, outcome}`. The content hash and the concept ids are read by a consumer from the immutable `pinned_question` row of that `questionVersionId`. Carrying them would cost up to 50 concept ids × 120 questions (≈ 230 KB), far above the foundation CHECK `pg_column_size(envelope) <= 16384`. The bounded worst case (n = 120, 6 sections, longest values) is ≈ 9–11 KB of uncompressed JSON, so it fits without relying on TOAST compression. W9-E proves it by a real insert (§4).
- **T7 Historical identity and hash.** `assessment_result.id = legacy exams.id`. The per-record canonical hash is `sha256(JCS(record))` (RFC 8785, UTF-8, lowercase hex) over exactly these members with these encodings, computed independently in TS (from the baseline pages, W9-L's oracle and W9-R) and in Java (from the Assessment store, W9-D):

  | Member | Encoding |
  |---|---|
  | `id`, `userId` | lowercase canonical UUID string |
  | `date` | `YYYY-MM-DD` string |
  | `name` | JSON string, verbatim (no trim, no Unicode normalization) |
  | `publisher`, `note` | JSON string verbatim, or JSON `null` when the column is NULL; `""` stays `""` (≠ `null`) |
  | `type` | the legacy string verbatim |
  | `durationMin` | JSON integer, or `null` |
  | `totalQuestions` | JSON integer |
  | `createdAt`, `updatedAt` | RFC 3339 UTC, always exactly 6 fraction digits and `Z` (`2026-09-07T12:00:00.000000Z`). The baseline route formats them **in SQL** (`to_char(ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`), never through a JS `Date` (milliseconds only). Java formats the stored `timestamptz` with a fixed 6-digit pattern. |
  | `subjects[]` | sorted by `subjectId` in ordinal UTF-16 code-unit order (JS default `sort()` = Java `String.compareTo`); each `{subjectId: string, correct, wrong, blank: integer, net: string}`, where `net` has exactly two fraction digits (`"7.50"`, `"-1.25"`, `"0.00"`): TS `Number(net).toFixed(2)` from the wire number, Java `setScale(2).toPlainString()` |
  | `topics[]` | sorted by `topicId` as above; each `{topicId: string, correctCount, wrongCount, blankCount: integer}`; `[]` when none |

  Any absent value is a defect, never defaulted. The baseline wire contract (W9-C) carries the same values. Its timestamps are the 6-digit strings, and `net` is a JSON number as in `assessment.get-exam-snapshot.v1`.
- **T8 Backfill.**
  - Keyset by `afterUserId` with no OFFSET (§M4.8/§M32), restartable from `backfill_checkpoint`.
  - The baseline user set is **`exams.user_id ∪ exams_stream.user_id`**. A user whose exams were all deleted keeps the `exams_stream` row, appears with `exams: []`, and is set-replaced to an empty result set.
  - Per user: `MaterializationEligibilityQuery` decides; ineligible or not established → skipped and counted. If the Account context is unwired, the backfill refuses to start (§M40).
  - The user's whole `MIGRATION_BASELINE` set is replaced in one transaction at the page's `watermark` (exams deleted in legacy disappear).
  - Re-running at an unchanged watermark writes nothing.
- **T9 Caller ids.**
  - exams-api route `assessment.get-historical-results-baseline` v1: caller `platform-assessment` only, behind a new central ceiling `ASSESSMENT_BASELINE_ONLY_CALLER_IDS = ["platform-assessment"]` next to `LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS` (`service-auth.ts:266`). The caller is authorized before parsing, and every other service caller gets the same 403.
  - Spring attempt/result routes: BFF caller `core` + the delegated user's JWT via foundation `JwksUserVerifier` (the `SelectedPreparationController` pattern). The subject is the token `sub` only; no client user or preparation selector exists.
  - Deployed registration is `W9-EXT-SERVICE-IDENTITY`.
- **T10 Learner schemas obey the existing key-ban verbatim.** Learner payloads use `rightCount / wrongCount / blankCount / net`, never `correct*` / `scoring*` keys, and never carry `correctOptionId`, a rubric or a rationale, even after submit (D-W9-8). Server-only records (event, baseline query) are outside the scoped ban.
- **T11 Reused machinery:**
  - WAVE6 T14 (attribution), T15 (filtered Maven), T16 (one evidence run, one index; Wave 9 copy in §5);
  - WAVE7 §3.4a items 1–5, 7 (lead commits, intra-window seams, `mvn-fast` 2-slot semaphore, `gates2.sh`, R3 tail);
  - the "no skip is evidence" rule;
  - live-PG17 lanes (`W9_LIVE_PG_REQUIRED=1`, `W9_EXAMS_LIVE_PG_URL`) for every snapshot-consistency, concurrency or late-commit claim.
- **T12 Composition seams.** `app.assessment.**` may reach other contexts only as follows (classes matched by FQCN, nested `$` classes of a listed class included):
  - from **`app.assessment.snapshot..` only**: `questionbank.derivation.{QuestionArtifactDeriver, DerivedQuestionArtifacts, SecureGradingArtifact}`, `questionbank.delivery.{AttemptServingQuestionSnapshot, DeliveryOption, LearnerQuestionArtifact}` (the last only because `DerivedQuestionArtifacts` exposes it) and `questionbank.domain.{QuestionSubject, Difficulty, RationaleReleasePolicy}`;
  - `examcatalog.scoring.{ExamScoringPolicyQuery, ExamScoringPolicy}` (W9-K's public API);
  - `preparation.{MigratedBaselinePreparationQuery, BaselineTarget}`;
  - `account.MaterializationEligibilityQuery`;
  - `curriculum.{CurriculumRegistryRepository, CurriculumVersion, CurriculumSubject, CurriculumTopic}`;
  - generated contract types (foundation) are always allowed;
  - nothing in `knowledgeengine..`, `learning..` or `planner..`;
  - no `app` class outside `app.assessment..`.

  W9-A writes this as one ArchRule with a plain-JUnit bite test (W7-A precedent). Because A, K, S, E and H share R2, the rule is bound at the R2 gate on the combined tree, never on A alone.

### 2.2 Owner decisions (closed with the recommended default; approval id `W9-OWN-1`)

| Id | Decision (default taken) | Rejected alternative (why) |
|---|---|---|
| D-W9-1 | **Scoring policy = Exam Catalog `exam_scoring_policy`** (T2a), 1:1 with `exam_version_id`, insert-only. Contract `shared/exam-scoring-policy.v1.json`; `exam-catalog.v1` stays unchanged. KPSS v1 rule: `NET_WRONG_PENALTY`, `wrongAnswersPerDeduction = 4`, blank 0, scale 2, provenance `legacy:services/exams-api/src/domain/net-calculator.ts + src/domain/net.ts`. It is registered for `BaselineTarget.KPSS_V1.examVersionId` from a bundled resource by an idempotent operator registration (off by default). | New ExamVersion (moves every Preparation pin); mutating it (immutability); policy in Assessment (contradicts §M22.2). |
| D-W9-2 | **Secure transport (FTA17) = in-process materialize-on-publish into Assessment-owned pinned copies (T5).** Secure material never crosses a network, and attempts survive a QB outage. | HTTP secure route (key on the wire); derive at grading time (C10 outage, isolation rule). |
| D-W9-3 | **The Learning fold is out of DEV_READY(9).** Wave 9 produces `assessment.attempt.completed` v1 (outbox, relay off). The Learning consumer and the rule for how an assessment outcome changes PreparationProgress / GLK / SR are a later owner decision, after Wave 7 closes. No rule exists, and W7 C8 excludes it. | Invented fold rule; hard Wave 7 dependency. |
| D-W9-4 | **Historical subject/topic ids** resolve through Curriculum v1 `legacy_subject_id` / `legacy_topic_id`. Unresolved ids are kept verbatim as `UNMAPPED`. Historical results are not folded to concepts (W3-OWN-2). | Inventing a mapping. |
| D-W9-5 | **Historical result id = legacy `exams.id`**, which keeps progress-api `wrong_answers.exam_id` and the Core FK stable. Set-replace per user at the source watermark (T8). | New ids (breaks references). |
| D-W9-6 | **Attempt assembly v1** = an explicit ordered list of pinned `questionVersionId`s supplied by the BFF (1 ≤ n ≤ Σ `questionCount` of the pinned ExamVersion = 120 for KPSS v1). No blueprint or exam form and no timer (TBD, product). The completed event stays under the outbox cap at n = 120 (T6). | Invented blueprint or timer. |
| D-W9-7 | **Attempt Preparation** = the caller's baseline Preparation (`BaselineTarget.KPSS_V1.baselinePreparationId(sub)`), verified by `MigratedBaselinePreparationQuery`; none → 404 `PREPARATION_NOT_ESTABLISHED`. Multi-Preparation support is TBD. `PreparationTransportFenceTest` stays unchanged (its `SelectedPreparationQuery` rule forbids other readers). | Editing the W3-F fence. |
| D-W9-8 | **No key, rubric or rationale in any learner payload in Wave 9**, even post-submit. The §AI17 review projection is TBD. | Review without a release policy. |
| D-W9-9 | **game-api grading stays Game Core** (§M25 / Wave 11). It is not an exams-api interim flow, so the §M22.3 grandfather rule does not apply. | Game Core in Wave 9. |
| D-W9-10 | **Trend inputs:** a Spring `TrendInputProjection` in shadow plus parity. **`src/application/cron.ts` is not edited** (the re-point is cutover, `W9-EXT-CUTOVER`), which also avoids a collision with the Wave 8 Planner cron. | Local cron re-point. |
| D-W9-11 | **Historical reads** stay on exams-api. The Spring results route exists off by default. "exams-api read-only adapter" is a cutover step. | Local read switch. |
| D-W9-12 | AI Coach `/ai-context` and the read-api `assessment.exam.changed` projection are unchanged (Wave 10 / cutover). | — |
| D-W9-13 | Thresholds (shadow window, lag, rollback window, max exams per baseline page) are **TBD runbook values**. N's census records the observed local maxima only. | Invented numbers. |

---

## 3. Order, dependencies, parallelism, file ownership

### 3.1 Gate 0 (per window)

**Sequencing assumption (binding unless §7 records otherwise):** Wave 8 runs as in its parallel draft `WAVE8_EXECUTION_BRIEF.md`:
- W8-L rides W6 R2, W8-Q rides W7 R1, W8-C rides W7 R2;
- W8 R1 (W7-O + 7 slices, full) starts after the W7 evidence run, and W8-A takes **V020** and the 10th module;
- W8 R2 has 6 slices; its tail is the W8 EV, the W8-G real run and W8-O.

By roadmap order, Wave 8 has priority on every shared slot, number and registry. Wave 9 therefore takes **V021** (A), **V022** (K) and the **11th module**, and no Wave 9 slice runs in any Wave 8 window before the W8-G real run.

**Fallback (Wave 8 not run before Wave 9):** Wave 9 R2 runs standalone after the W7-G real run and W7-O's commit (W7 R3 tail capacity is already claimed by W8 R1 and W11 R3, so it does not co-host). It takes V020 (A), V021 (K) and the 10th module. Its slot count is 6 Wave 9 agents (CB, A, DK, S, E, H) + 2 fix-agent slots, or 7 + 1 with a displaced W9-L; seams and ownership are unchanged. The lead records the choice in §7 and in WAVE8 §7 (W8-A then takes the next free number).

- **G0-R1** (W9-L inside the W6 R3 code phase):
  1. W6 R2 committed (with whatever WAVE8/WAVE11 placed there), recorded with HEAD.
  2. This brief committed by the lead (docs only); Wave 9 base HEAD recorded in §7.
  3. The W6 R3 head count recorded: W6-P, X, G + W10-A, CP, T, E + W9-L = 8. If W6-O is still in W6 R3, or any other rider is there, W9-L is **displaced** (§3.4 overflow).
  4. `git status --porcelain -- services/exams-api` is empty (L captures **unmodified** exams-api).
  5. Docker up and the PG17 lane (54371) reachable.
- **G0-R2** (dedicated, first slot of the W8-O tail):
  1. The W8 evidence run and the W8-G real run are done (only W8-O remains). The lead commits **W8-O first**, before any Wave 9 commit, so W8-O's doc-only check (`git diff --name-only <W8 evidenceCommit> <W8-O commit>`) sees no Wave 9 file (WAVE7 §3.1 / WAVE8 §3.1 precedent).
  2. W9-L committed (or displaced into this window, §3.4).
  3. Next free Flyway re-checked: expected V021 (A) and V022 (K), otherwise the next two numbers, recorded.
  4. Lead helpers updated for the **11th module** (`mvn-fast.mjs`: `platform-assessment` upstream = `platform-foundation`, `platform-app` upstream = the other ten; `gates2.sh`: 10 non-app modules ≤ 2 parallel, then app).
  5. Re-verify at HEAD: beans `questionBankArtifactDeriver`, `questionBankSecureDataSource` and `JwksUserVerifier`, the W6-R QB relay type list, the T12 seam signatures, and `ExamCatalogSchemaIT:33` / the guard's `VERIFY_SQL`.
  6. Re-anchor every ce87bfd line number quoted here in files that Waves 6–8 edited (notably `service-auth.ts`, after W7-B and W8-B).
  7. No Wave 9 file dirty; contract, exams-api and Spring registries free (W8-C, W8-A and W8-G committed).
- **G0-R3:**
  1. R2 committed after a green gate.
  2. Read W7-N's committed fence mechanism (for W9-N).
  3. Read the committed Preparation baseline path that W7-X uses for seeding (for W9-X), and record it.

### 3.2 Shared registry files (mutex: one holder at a time)

- **Spring registry** (`SP/pom.xml`, `platform-app/pom.xml`, `PlatformApplication.java`, `application.yml`, `SpringFoundationBoundaryTest.java`, `NoForbiddenSourceTokensTest.java`, `MigrationHistoryImmutabilityTest.java`, `services/read-api/src/__tests__/scope-fence.test.ts`):
  - **W9-A (R2)** holds all except the immutability pins. It adds the `scope-fence` rows for V021 **and** V022 (K's file name is fixed in T2a). Its pom lines land first so D, S, E and H compile (W7-A / W8-A precedent).
  - **W9-P (R3)** edits `PreparationTransportStructureTest.java` narrowly: two FQCNs.
  - **W9-G (R3)** holds the V021 and V022 pin rows, after P.
- **Contract registry** (`contracts/codegen/bundle.mjs`, `contracts/schema/index.json`, `contracts/generated/**`, `packages/contracts/src/generated/**`, `CON/index.ts`, `CON/neutral-parity.ts`, `CON/__tests__/{neutral-contracts,answer-key-leak}.test.ts`, `contracts/{README,VERSIONING}.md`). Holders in time order: W6-C (W6 R1), W11-C (W6 R2), W10-C (W6 R3), W7-C (W7 R1), W8-C (W7 R2), then **W9-C (Wave 9 R2) only**, single commit. W9-C's registry commit is the **first Wave 9 commit of R2**, after W8-O's. Its generated Java (an extra source root of `platform-foundation`, `pom.xml` L113–130) is then frozen for the window. A later regeneration is a lead decision recorded in §7, with the foundation reinstall attributed under T14.
- **exams-api registry (new):** `EX/routes/index.ts` (one capability probe + one registration), `EX/domain/types.ts`, `EX/adapters/postgres-exams-repository.ts` (**narrow:** one import and one delegating read method `listHistoricalResultsBaseline(afterUserId, limit)`, the `listLearnerStateEvidence` L59–62 form; no write method touched), `packages/service-core/src/{service-auth,index}.ts`. Holder: **W9-B (R2) only**. `EX/app.ts` and the `registerRoutes` signature are not edited. service-auth holders in time order: W7-B (W7 R1), W8-B (W8 R1), W9-B (Wave 9 R2), W10-H (W10 R3). **No Wave 9 slice changes an exams-api write path or outbox event type**, so the W7-P relay-count isolation edits (`w4-dev-ready-e2e`, `w4m-exams-source-e2e`) stay valid.
- **Node governance registry** (`scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, `src/lib/migration/contexts.ts`, `docker-compose.services.yml`, `scripts/migrate-service-db.ts`, root `package.json`, `package-lock.json`): **W9-O (R3 tail) only**, after W8-O. No earlier slice needs it: there is no new `process.env` DB-URL reader, and scripts take URLs by argument.
- **Exam Catalog module:** **W9-K (R2) only**: new files, V022, and the narrow edits of `ExamCatalogModule.java`, `ExamCatalogSchemaIT.java:33`, `ExamCatalogPrivilegeIT.java` and `ExamCatalogRuntimePrivilegeGuard.java` (T2a).
- **Docs registry:** `MIGRATION_ROADMAP.md` and `DEFERRED_EXTERNAL_GATES.md` (**§4G**; 4F = Wave 8) belong to **W9-O**. This brief's §7 is lead only.

### 3.3 Dependency graph

```
R1 (in W6 R3 code phase): W9-L (golden + frozen fixtures from unmodified exams-api) → committed before the W6 EV
R2 (dedicated; first slot = W8-O tail, committed first):
    C (contracts, committed first) ; B ← C (same agent CB) ;
    A (module, V021, Spring registry; pom + ports first) ;
    D ← A wt ; K (ECAT, V022; same agent DK) ;
    S ← A wt, W6-R ; E ← A, D wt, C, (K, S faked until the gate) ; H ← A, D wt, C, (B via C's page goldens)
R3 (dedicated): R ← D, L, B, E, H ; P ← A, C, E, W6-T ; N ← B, W7-N ; X ← all R2, (R, P wt) ; G ; O
                → code committed → EV (§5) → G real run → O rows/docs
```

Seams: in R2, `wt` = codes against a sibling's working-tree files; the binding run is the R2 gate on the combined tree (WAVE7 §3.4a item 2). E fakes K's query and S's store port until the gate, and grades against E's own frozen pinned fixture (§4 W9-E), not against S's output. H's IT serves C's multi-page golden from a stub; the real B route is first exercised by X. In R3, R, P and N consume committed R2 code; X binds R and P at the R3 gate (W8 R2 precedent).

### 3.4 Run windows and concurrency

**Cross-wave slot table** (all parallel drafts as written on 2026-11-18; cap 8 agents per window; the lead resolves every over-cap row before that window starts and records it in the host §7 and here):

| Host window | Host agents | W8 | W9 | W10 | W11 | Total | Contract-registry holder | Status |
|---|---|---|---|---|---|---|---|---|
| W6 R2 | 6 (D, E, F, M, ST, XH) | L | — | — | C, G | 9 | W11-C | **Over by 1.** Wave 9 claims nothing here (W9-L moved out); W8 or W11 must yield. |
| W6 R3 code phase | 3 (P, X, G) | — | **L** | A, CP, T, E | — | 8 | W10-C | Full. If W6-O stays here (4), W9-L is displaced. |
| W7 R1 | 6 (W6-O, A, C, B, D1, D2) | Q | — | B, D | N, SP | 11 | W7-C | **Over by 3**; outside Wave 9. |
| W7 R2 | 6 (P, T, E, F, H, K) | C | — | (R2 fallback) | (reserve) | 7 | W8-C | 1 spare, already claimed twice as a fallback; Wave 9 does not use it. |
| W7 R3 up to its EV | 3 (X, N, G) | — | — | (R1 fallback) | — | 3 | — | Evidence window; Wave 9 does not use it. |
| W7 R3 tail = W8 R1 | W7-O | A, B, P, T, D, E, H | — | — | R, I, CD, X, V, O | 14 | — | **Over by 6** (W8 R1 and W11 R3 both claim it); outside Wave 9. |
| W8 R2 up to its EV | — | F, K, N, X, G | — | — | — | 5 | — | Evidence window; **no Wave 9 rider** (the module count under W8 T16, the W8-G pin, the EV porcelain rule, WAVE8 §3.7 risk 2). |
| W8 R2 tail = **Wave 9 R2** | — | O | CB, A, DK, S, E, H | — | — | **7** | W9-C | 1 slot reserved for a displaced W9-L (overflow), otherwise for an in-window fix agent. |
| **Wave 9 R3** | — | — | R, P, N, X, G, O | — | — | **6** | — | 2 slots reserved for in-window fix agents. They are not offered to Wave 10/11: W10 R3 needs DEV_READY(9) and W11 R3 rides the W7 R3 tail. |

| Wave 9 window | Host window | Agents | Total / 8 | Why here |
|---|---|---|---|---|
| **R1** | W6 R3 code phase | **W9-L** | 8 | The only free slot before Wave 9 R2 that is not an over-cap or evidence-only window. L must capture exams-api before any exams-api edit (B in R2). New files only, Node only, no registry, no Maven. Commit **at the W6 R3 gate, after the W6 and W10 slices and before the W6 evidence run** (porcelain rule). |
| — | W6 R2, W7 R1–R3, W8 R1, W8 R2 up to the W8-G real run | — | — | **No Wave 9 slice.** Over-cap or evidence windows, registries held, V020 and the 10th module belong to Wave 8. |
| **R2** | dedicated; shares its physical window with the W8-O tail | **W8-O** + **CB** (one agent: W9-C then W9-B, the W10-CP precedent; the contract follows B's findings) + **A** + **DK** (one agent: W9-D and W9-K, the W6-ST/XH precedent; sub-slice ids, specs, ownership rows and per-sub-slice commits unchanged) + **S** + **E** + **H** | 7 (+1 reserve) | A, C, B and D land the foundations and the rest code against them in the same window, which is the W8 R1 shape (A ∥ D, E, H wt). WAVE8 counts W8-O in its R2 tail; this brief counts the same agent as one slot of this physical window, just as WAVE8 R1 counts W7-O (recorded in both §7s). **Commit order:** W8-O → C → A (pom + V021 + ports/stores + registry) → K → D → B → S → H → E (A's final commit, if any, before E). |
| **R3** | dedicated | **W9-R, W9-P, W9-N, W9-X, W9-G, W9-O** | 6 | R, P and N need E, H and B committed. X needs everything and binds R and P at the gate. The evidence needs everything committed. Tail = §5. **Commit order:** N → R → P → X → G code + V021/V022 pins → EV → G real run → O. |

**Overflow (W9-L displaced from W6 R3):** L takes R2's reserve slot; nothing else moves.
- **Slots:** R2 = W8-O, L, CB, A, DK, S, E, H = 8 (no fix-agent slot; a red R2 slice is then fixed by its own agent, or the lead parks it (WAVE8 §3.4 parking rule, recorded in §7) and it re-runs first in R3 on one of R3's reserve slots); R3 unchanged (6 + 2 reserve).
- **Seams:** L's golden and fixtures are committed by the lead **before** CB starts any exams-api edit: CB does C first, and the porcelain check before B's first edit lists only L's `??` files under `services/exams-api/src`. D's and R's hash checks read L's committed files. E's frozen pinned fixture needs only L's grading fixtures, so E starts after L's commit.
- **Ownership:** unchanged.

**Can run concurrently with (explicit):**
- **W6 R2:** no.
- **W6 R3:** code phase only (L), committed before the W6 evidence run.
- **W7 R1, W7 R2, W7 R3, W8 R1:** no Wave 9 work; no Wave 9 file may be dirty.
- **W8 R2:** only from the end of the W8-G real run (W8-O tail), with W8-O committed first.
- Wave 9 never edits Planner files or `src/application/cron.ts`, so the W8 call-inventory test stays exact.

**Speed:** 2 dedicated windows, so 8 / 2 = **4×** Wave 5. No reserve window. A red evidence run is fixed in the R3 tail by a fix agent and a fresh evidence run; otherwise the closure is PARTIAL (recorded).

**Re-anchors the lead records in the other briefs' §7:**
1. WAVE6/WAVE10 §7: W6 R3 = 8 including W9-L; W9-L holds no registry.
2. WAVE8 §7: W8-O is one slot of Wave 9 R2; no Wave 9 file is dirty before the W8-G real run; W8 T16 counts 10 modules, unchanged by Wave 9.
3. W9-C shifts the exact schema counts that W7-C, W8-C, W10-C and W11-C quote.
4. W9-B's ceiling sits next to W7-B's and W8-B's in `service-auth.ts`, before W10-H's.
5. `scope-fence` gains V021 and V022. Unpinned V021/V022 above W8-G's V020 pin are accepted (`anyMigrationNotPinnedMustLandAboveTheClosedHistory`) until W9-G pins them.

### 3.4a Execution adaptation

WAVE7 §3.4a items 1–5 and 7 apply verbatim ("Wave 7" read as "Wave 9"), with the cap at **8** and these deltas:
- In R1, the binding run is the W6 R3 gate.
- If W9-L is red at the W6 R3 gate and a lead fix agent does not fix it there, it is **parked** so the W6 evidence run is never blocked: its untracked files move to `scratchpad/w9-parked/W9-L/` (no git operation), and it re-runs first in R2 under the §3.4 overflow rule (recorded in both §7s).
- **R2 Maven load (5 Spring agents on two module locks).** `mvn-fast` takes an exclusive lock per `<module>/target`, every `platform-assessment` change forces an app upstream reinstall, and the global cap is 2 builds. Mitigation, binding:
  1. A lands the compiling pom, V021 and the port/store skeletons first. The lead then installs foundation + assessment **once**. After that, no agent reinstalls foundation unless C's or A's committed files change (T14 attribution).
  2. Every in-window run is T15-filtered (`-Dtest=<own classes>`).
  3. D, K and the pure parts of S, E and H keep their tests in their own module (ASM or ECAT, upstream foundation only).
  4. In-window `platform-app` runs are limited to one filtered run per agent after its module tests are green: A's `AssessmentDefaultBootIT`/`AssessmentAppIT`, S's pinning ITs, E's `Wave9AttemptEngineAppIT` + fixture check, H's `Wave9BackfillAppIT`.
  5. The binding run is the R2 gate's `gates2.sh`.
  6. CB is Node-only after C's commit and never queues Maven.

**Commit-shape guarantees, restated as gate checks:**
- *L captured from unmodified exams-api:* at the W6 R3 gate, `git status --porcelain -- services/exams-api/src` lists only `??` lines under `__tests__/{w9-*,fixtures/w9-*,support/w9-*}`. Later gates re-run L's golden unmodified.
- *No Wave 9 file dirty in W6 R2, W7 R1–R3, W8 R1 or W8 R2 before the W8-G real run:* the lead runs the porcelain check on §3.5's paths at each of those windows' start and end.
- *B read-only:* at the R2 gate, B's diff on `services/exams-api/src` is limited to its new files, `routes/index.ts`, `domain/types.ts` and the one delegating method in `postgres-exams-repository.ts`; the diff touches no repository write method, `EX/events/**` or `EX/db/migrate.ts`.
- *C frozen:* no change under `contracts/generated/**` after C's commit in R2 (unless a §7 lead decision says otherwise).

### 3.5 File ownership (outside the registry files)

Abbreviations: `EX = services/exams-api/src`, `SP = services/spring-platform`, `ASM = SP/platform-assessment/src`, `ECAT = SP/platform-exam-catalog/src`, `APP = SP/platform-app/src`, `FND = SP/platform-foundation/src`, `pkg = dev/kpssos/platform`, `CON = packages/contracts/src`.

| Slice | Owns exclusively |
|---|---|
| W9-L | `EX/__tests__/w9-legacy-output-golden.test.ts`; `EX/__tests__/fixtures/w9-legacy-output-golden.json`; `EX/__tests__/fixtures/w9-legacy-seed.v1.json` (the import bodies: fixed ids, `createdAt`, `updatedAt`, plus the deletion script); `EX/__tests__/fixtures/w9-historical-record-hashes.v1.json` (T7 hash per seed record, from L's own oracle); `EX/__tests__/fixtures/w9-net-fixtures.v1.json`; `EX/__tests__/fixtures/w9-grading-fixtures.v1.json` + `EX/__tests__/fixtures/W9_FIXTURES_README.md` (provenance); `EX/__tests__/support/w9-legacy-capture.ts`; `scripts/assessment/generate-w9-fixtures.ts` (`--check` drift guard); `src/test/w9-net-formula-copies.test.ts` |
| W9-C | `contracts/schema/shared/{assessment,exam-scoring-policy}.v1.json`; `contracts/schema/events/assessment-attempt-completed.v1.json`; `contracts/schema/queries/assessment.get-historical-results-baseline.v1.json`; `contracts/conformance/{assessment.learner-attempt-view,assessment.learner-result-view,assessment.historical-result-view,exam-catalog.scoring-policy,assessment.attempt-completed,assessment.attempt-completed.max-size,assessment.get-historical-results-baseline,assessment.get-historical-results-baseline.pages,assessment.get-historical-results-baseline.max-size}.v1.golden.json`; `CON/{assessment-attempt,assessment-attempt-completed-events,assessment-historical-baseline,exam-scoring-policy}.ts` + `CON/__tests__/` tests of each; + contract registry |
| W9-B | `EX/routes/historical-results-baseline.ts`; `EX/routes/historical-results-baseline-caller-policy.ts`; `EX/adapters/historical-results-baseline-source.ts`; `EX/__tests__/{historical-results-baseline-route,historical-results-baseline-ceiling}.test.ts`; `EX/__tests__/historical-results-baseline.live-pg.test.ts`; `EX/__tests__/support/w9-live-pg-lane.ts`; `packages/service-core/src/__tests__/assessment-baseline-caller-ceiling.test.ts`; + exams-api registry (incl. the narrow `postgres-exams-repository.ts` method) |
| W9-A | `SP/platform-assessment/pom.xml`; `ASM/main/java/pkg/assessment/*.java` (root: `AssessmentModule`, `AssessmentProperties`, `AssessmentSchema`, `AssessmentReadinessCheck`, `AssessmentRuntimePrivilegeGuard`, `AssessmentPersistenceProbe`); `ASM/main/java/pkg/assessment/{port,store}/**`; `FND/main/resources/db/migration/V021__provision_assessment.sql` (frozen by W9-G); `ASM/test/java/pkg/assessment/{AssessmentProvisioning,AssessmentSchemaIT,AssessmentPrivilegeIT,AssessmentArchTest}.java`; `APP/test/java/pkg/app/it/{AssessmentDefaultBootIT,AssessmentAppIT}.java`; `APP/test/java/pkg/AssessmentCompositionSeamBiteTest.java` + `APP/test/java/pkg/app/assessment/bite/**`; + Spring registry (all but the pins). In R2, S, E and H request changes to these files through the lead, and A makes them. **R3 hand-off owner of these files: W9-P** (changes requested by R/X through the lead, recorded in §7). |
| W9-D | `ASM/main/java/pkg/assessment/domain/{attempt,grading,scoring,history,trend}/**` (`trend` = the `TrendRuleV1` interface and its pure v1 rule); `ASM/test/java/pkg/assessment/domain/**`; `ASM/test/resources/w9d/**` |
| W9-K | `ECAT/main/java/pkg/examcatalog/scoring/**` (`ExamScoringPolicy`, `ExamScoringPolicyQuery` + its nested result record, `ExamScoringPolicyRegistration`, `PostgresExamScoringPolicyRepository`); `ECAT/main/resources/examcatalog/kpss_scoring_policy_v1.json`; `FND/main/resources/db/migration/V022__exam_catalog_scoring_policy.sql` (frozen by W9-G); `ECAT/test/java/pkg/examcatalog/scoring/**`; narrow edits of `ExamCatalogModule.java` (policy beans only), `ExamCatalogSchemaIT.java:33`, `ExamCatalogPrivilegeIT.java`, `ExamCatalogRuntimePrivilegeGuard.java` (T2a); `APP/main/java/pkg/app/examcatalog/ScoringPolicyRegistrationRunner.java` + `ScoringPolicyRegistrationEnabledCondition.java` (new files) |
| W9-S | `ASM/main/java/pkg/assessment/pinning/**`; `ASM/test/java/pkg/assessment/pinning/**`; `APP/main/java/pkg/app/assessment/snapshot/**` (incl. the backbone-reader pool); `APP/test/java/pkg/app/assessment/snapshot/**` **except** `snapshot/fixture/**` (E) |
| W9-E | `ASM/main/java/pkg/assessment/{persistence,application}/**`; `ASM/test/java/pkg/assessment/{persistence,application}/**`; `ASM/test/resources/w9e/**` (incl. `pinned-baseline-questions.v1.json`); `APP/test/java/pkg/app/assessment/snapshot/fixture/**` (`PinnedBaselineFixtureTest`, the generator and provenance check); `APP/main/java/pkg/app/assessment/AssessmentCompositionConfiguration.java`; `APP/test/java/pkg/app/it/Wave9AttemptEngineAppIT.java` |
| W9-H | `ASM/main/java/pkg/assessment/backfill/**`; `ASM/test/java/pkg/assessment/backfill/**`; `APP/main/java/pkg/app/assessment/backfill/**` (HTTP baseline client, `LegacyCurriculumIdMap`, runner + enabled condition); `APP/test/java/pkg/app/assessment/backfill/**`; `APP/test/java/pkg/app/it/Wave9BackfillAppIT.java` |
| W9-R | `ASM/main/java/pkg/assessment/{trend,parity}/**` (`TrendInputProjection` applies D's `TrendRuleV1` over stored results; the reconciler); `ASM/test/java/pkg/assessment/{trend,parity}/**`; `APP/main/java/pkg/app/assessment/parity/**` (`AssessmentParityCli`); `APP/test/java/pkg/app/assessment/parity/**`; `scripts/assessment/run-parity.ts`; `src/lib/migration/assessment/{expected-historical-results,expected-trend-inputs}.ts` (pure); `src/test/w9-assessment-reconciliation-independent.test.ts` |
| W9-P | `APP/main/java/pkg/app/assessment/transport/**` (`AttemptController`, `AssessmentResultsController`, `AssessmentCallerPolicy`, route configurations); `APP/test/java/pkg/app/assessment/transport/**`; `APP/test/java/pkg/app/it/Wave9AssessmentRoutesAppIT.java`; + the `PreparationTransportStructureTest` list (registry row); R3 hand-off owner of A's files |
| W9-N | `scripts/assessment/{fence-exams-writer,verify-exams-fence,exams-census}.ts`; `scripts/assessment/lib/{exams-fence-sql,exams-census-sql}.ts`; `src/lib/migration/assessment/{exams-fence,exams-census}.ts` (pure); `src/test/{w9-exams-fence,w9-exams-census}.test.ts` |
| W9-X | `src/test/w9-assessment-e2e.test.ts`; `src/test/__tests__/cross-runtime/w9-assessment-driver.ts`; `APP/test/java/pkg/app/it/support/AssessmentE2EDriver.java`; `APP/test/java/pkg/app/it/Wave9AssessmentOutageIT.java` |
| W9-G | `scripts/w9/{assessment-readiness-gate,collect-evidence}.ts`; `src/test/w9-assessment-readiness-gate.test.ts`; + V021 and V022 pin rows |
| W9-O | `docs/architecture/WAVE9_CLOSURE.md` (new); `DEFERRED_EXTERNAL_GATES.md` (new Wave 9 section only); `MIGRATION_ROADMAP.md` (§M7, §M22, §M23, §M30, §M42 notes + C1–C15); + Node governance rows (§5) |

**Files no Wave 9 slice may touch:**
- `src/application/cron.ts`, `src/application/ai/context.ts`, `src/actions/exams.ts`, `src/app/(app)/denemeler/**`, `src/domain/net.ts` (read-only), game-api;
- every exams-api file not listed above (read-only), including `EX/app.ts`; and `services/read-api/**` except `scope-fence.test.ts` (W9-A);
- every `platform-exam-catalog` file not listed for W9-K, `CanonicalKpssExamSourceTest` included;
- `QuestionBankModule`, `QuestionBankProperties`, `QuestionBankCompositionConfiguration`, every `platform-question-bank` file, `PreparationTransportFenceTest`;
- `RegistrationBackboneReader`, `KeBackboneReader` (pattern copied, never edited or imported);
- every Wave 6/7/8 owned file (WAVE6/WAVE7/WAVE8 §3.5).

Never stash or revert another agent's files.

### 3.6 Rollback (local)

- Flags off (the defaults): no `kpss.platform.assessment.datasource.jdbc-url` → no bean; `pinning.enabled`, `backfill.enabled`, `attempt-routes.enabled`, `results-route.enabled` and the scoring-policy registration are false.
- B's route is inert without a registered `platform-assessment` credential.
- V021, V022 and their tables stay inert (Flyway is forward-only), as do any `exam_scoring_policy` rows.
- No exams-api write path changed, so nothing in legacy needs undoing.
- W9-N `--unfence` is valid only for the pre-authority local drill. After any authoritative Spring write, rollback is the §M22.4 traffic fallback (`W9-EXT-CUTOVER`).

---

## 4. Slice specs

**Common gates (every slice):** targeted tests green with names visible; `npm run typecheck`, `lint` on touched files, `test:boundaries` for any `.ts` change (T14); `node mvn-fast.mjs <module> -Dtest=…` (Docker, §3.4a), plus `platform-app` when an app class or a Spring registry file changes; live-PG17 lanes for consistency or concurrency claims. Gate **evidence** comes only from the R3 evidence run (§5).

### W9-L — legacy golden + frozen fixtures (R1, in the W6 R3 code phase)
- **Scope:**
  - **Seed (`w9-legacy-seed.v1.json`)**, applied only through real routes:
    - `PUT /v1/exams/import` per user, with fixed exam, subject-result and topic-result ids and fixed `createdAt`/`updatedAt` values (the import honours them, `postgres-exams-repository.ts` L490–523). At least one timestamp has non-zero microseconds.
    - Then a scripted `DELETE /v1/exams/:id` of **all** of one user's exams, so that user keeps an `exams_stream` row with no exams.
    - Content: ≥ 3 users, every `type`, one user with ≥ 4 `genel_deneme` per subject and a same-`date` **and** same-`createdAt` pair (the tie, set deterministically), nullable fields null, `""` and set, the all-deleted user, and one user who never had exams.
    - No `POST /v1/exams` is used, so no `gen_random_uuid()` id or `NOW()` timestamp reaches an output.
  - **Golden** from **unmodified** exams-api (PGlite, the seed above). Routes: `/v1/exams` (list, by id), `/export`, `/trend-inputs`, `/snapshot`, `/ai-context`. Normalization: `requestId` / `timestamp` only (WAVE6 C11 rule 3). Every id, `createdAt`, `updatedAt`, `examId`, `latestExamId` and stream sequence in the outputs is fixed by the seed. If a run still shows a run-dependent value, the slice stops: the lead decides on an explicit named normalization, recorded in §7, never a silent one.
  - **Record hashes:** `w9-historical-record-hashes.v1.json` = the T7 hash of every live seed record, computed by L's own TS oracle from the seed (not from route output), in exactly the T7 encodings.
  - **Net fixtures:** `(correct, wrong, blank) → net` (zero, wrong-only, quarter steps, NUMERIC(5,2) upper range). Expected values come from **both** formula copies.
  - **Grading fixtures:** ≥ 20 attempts over the QB baseline pool (`rev-c46701e1`). Items are `{legacyItemId, selectedPosition|null}`. The expected per-subject `{correct, wrong, blank, net}` comes from an independent TS oracle (pool `correct` index + legacy `calculateNet`). The 0-question subject is a recorded gap.
- **Tests:**
  - the golden is byte-equal across two consecutive runs and against the committed file;
  - `generate-w9-fixtures.ts --check` reports no drift (golden, hashes, net and grading fixtures);
  - `w9-net-formula-copies`: both copies agree on every fixture, and a planted `wrong/3` fails.
- **Exit:** fixtures plus a provenance README (source, revision, seed, the import-based seeding); committed at the W6 R3 gate, before the W6 evidence run.

### W9-C — contracts, single registry commit (R2, agent CB, first Wave 9 commit)
- **Scope** (closed objects, VERSIONING closed list):
  - **`assessment.v1`:**
    - `LearnerAttemptView{attemptId, status, questions[{position, snapshot: $ref AttemptServingQuestionSnapshot}], answers[{questionVersionId, selectedOptionId|null}]}`;
    - `LearnerResultView{attemptId, submittedAt, sections[{subject, rightCount, wrongCount, blankCount, net}]}`;
    - `HistoricalResultView{id, origin, resultDate, name, publisher|null, type|null, totalQuestions, sections}`;
    - request bodies.
  - **`exam-scoring-policy.v1`:** `{id, examVersionId, ruleKind:"NET_WRONG_PENALTY", wrongAnswersPerDeduction ≥ 1, netScale:2, policyHash, provenance}`.
  - **Event `assessment.attempt.completed` v1:** envelope as `assessment-exam-changed` v1, producer `kpss-platform-assessment`, aggregate `assessment_attempt`. Payload `{attemptId, userId, preparationId, examVersionId, scoringPolicyId, completedAt, sections[{subject, correct, wrong, blank, net}] (one per QB subject present; maxItems = the number of `QuestionSubject` wire values, read at G0-R2), questions[{questionVersionId, outcome}] (maxItems 120)}` (T6 bound). No selected option, no key, no content hash, no concept ids.
  - **Query `assessment.get-historical-results-baseline` v1:** `GET /v1/internal/exams/historical-results-baseline?afterUserId=&limit=1..20` → `{users[{userId, watermark, exams[T7 fields]}], nextAfterUserId|null}`. The user set and the `exams: []` case follow T8. Nullability follows the exams DDL. Encodings follow T7: 6-digit timestamp strings, and `net` as a JSON number with at most two decimals. Failures follow the W7-B T6 form.
  - **Goldens:** the max-size event golden is built at n = 120 with the longest legal values. `assessment.get-historical-results-baseline.pages.v1.golden.json` is a 3-page keyset sequence (≥ 4 users, including an `exams: []` user and a user with topics) ending in `nextAfterUserId: null`, for W9-H's stub.
  - **`answer-key-leak.test.ts`:** one new describe applies the scoped ban to the three learner views. Bite: schema copies with `correctOptionId` and with `scoringPolicyId` both trip it.
- **Tests:** goldens (incl. max-size and pages) validate in TS (Ajv); the max-size event golden is < 16 384 bytes as UTF-8 JSON; generated Java compiles (`mvn-fast platform-foundation`); `contracts:check` clean; the W5-M leak tests pass unedited.
- **Exit:** committed first in R2 (after W8-O); generated output frozen for the window (§3.2).

### W9-B — exams-api baseline route + ceiling (R2, agent CB, after C's commit)
- **Scope:**
  - Route registered only when the repository has the capability, using the `asLearnerStateEvidenceSource` pattern: `routes/index.ts` gains a probe `asHistoricalResultsBaselineSource` and one registration, and `PostgresExamsRepository` gains one delegating read method (the L59–62 form) that calls `EX/adapters/historical-results-baseline-source.ts`. `EX/app.ts` and the `registerRoutes` signature are unchanged.
  - One `REPEATABLE READ READ ONLY` transaction per page. Users ascending over `exams.user_id ∪ exams_stream.user_id` (T8). Each user's full exam set (possibly `[]`). `watermark = exams_stream.last_sequence` (0 if no row). Timestamps are formatted in SQL (T7).
  - Ceiling per T9. Read-only, no outbox event. Codes against C's committed generated TS.
- **Tests:**
  - shape validates against C; keyset has no skip or duplicate and ends with `nextAfterUserId=null`; limit 0 or 21 → 400;
  - ceiling: `read-api`, `core` and an unknown service caller get the same 403 before parsing. `platform-assessment` gets the same 403 on the internal routes `/trend-inputs`, `/ai-context`, `/snapshot` and the evidence route (the `projection-caller-ceiling.test.ts` form). On the user-JWT route `/v1/exams` a service call without a Bearer token gets **401** (`requireAuthenticatedUser`) and no data;
  - live-PG: a write between two reads never yields a mixed page; the watermark matches the rows; a user whose exams were **all deleted** appears with `exams: []` and their stream watermark; microsecond timestamps survive (`.US` present and equal to the row);
  - L's golden passes unmodified.
- **Exit:** committed at the R2 gate.

### W9-A — module, V021, ports, all Spring registrations (R2)
- **Scope:** T1–T4 and V021 (T2); ports and stores. Registration:
  - pom module (before `platform-app`), app pom dependency, `@Import(AssessmentModule.class)`, `application.yml` (T4: flags declared, jdbc-url keys as comments);
  - `SpringFoundationBoundaryTest`:
    - remove `..platform.assessment..` from `no_business_context_package` only;
    - add `assessment_stays_in_its_lane` (deny-list of every other context + `..platform.app..`), `assessment_has_no_http_controller`, and `assessment_composition_reaches_other_contexts_only_through_their_seams` (exactly T12);
    - add assessment to `foundation_does_not_depend_on_a_business_context`;
    - empty packages use `.allowEmptyShould(true)`;
  - `NoForbiddenSourceTokensTest`: scan `platform-assessment`, no exemption;
  - `scope-fence.test.ts`: list through 22 plus V021 and V022 rows.
- **Tests:**
  - `AssessmentSchemaIT` (fresh `postgres:17-alpine`): the full set through V022 applies and re-migrate is a no-op; every T2 CHECK bites (baseline with `attempt_id`, attempt result without policy, both `migrated_at` directions); immutability triggers raise; an answer insert or update after `SUBMITTED` raises, and a re-answer before submit replaces the row; UPDATE/DELETE of a `SPRING_ATTEMPT` result or its sections raises; deleting a `MIGRATION_BASELINE` result cascades to its sections and topics; no FK leaves `assessment`.
  - `AssessmentPrivilegeIT`:
    - app role: denied `SELECT grading_key` but allowed `INSERT`; allowed `UPDATE pin_cursor` and `UPDATE attempt_answer(selected_option_id, answered_at)`; denied UPDATE on other columns and DELETE everywhere; `SELECT question_bank.question_version` → `permission denied for schema question_bank`;
    - grader role: can only `SELECT grading_key`;
    - backfill role: `DELETE FROM assessment_result WHERE user_id = ? AND origin = 'MIGRATION_BASELINE'` succeeds; SELECT on checkpoint/watermark succeeds; no access to attempt tables, `grading_key` or `pinned_question`;
    - no role has DDL.
  - `AssessmentArchTest`, `AssessmentDefaultBootIT` (no bean without the jdbc-url), `AssessmentAppIT` (readiness UP, three guards pass; an over-privileged role fails a guard).
  - `AssessmentCompositionSeamBiteTest` (plain JUnit, test classes included): fixtures naming `PostgresQuestionVersionSecretReader`, `SelectedPreparationQuery`, `PostgresQuestionBankRepository`, or `QuestionArtifactDeriver` from outside `app.assessment.snapshot` are reported. Fixtures that are **not** reported: from `app.assessment.snapshot`, `derived.attemptSnapshot()` and `snapshot.subject().wire()`; and `ExamScoringPolicyQuery.find(...).policy()` from `app.assessment`.
- **Exit:** green at the R2 gate together with K, S, E and H code (the seam rule binds on the combined tree); `MigrationHistoryImmutabilityTest` green with V021/V022 unpinned above W8-G's V020 pin.

### W9-D — pure domain (R2, agent DK)
- **Scope:**
  - `ScoringRule` (T6);
  - `Grader`;
  - `Attempt` state machine (`ATTEMPT_ALREADY_SUBMITTED`, `DUPLICATE_QUESTION`, `ATTEMPT_SIZE_OUT_OF_RANGE`; re-answer before submit allowed);
  - `HistoricalResultCanonical` (T7, the exact encodings);
  - `domain/trend`: the `TrendRuleV1` interface and its pure v1 rule (`genel_deneme` only, per subject, `date DESC, createdAt DESC`, 3 rows or nothing, equal `(date, createdAt)` → `AMBIGUOUS`). Codes against A's working-tree pom.
- **Tests (pure):**
  - `ScoringRuleV1Test` reads L's net fixtures repo-relative: every value equals as a scale-2 string, and divisor 3 fails;
  - `GraderTest`: blank ≠ wrong; the key position does not change the tally;
  - `HistoricalResultCanonicalTest`: over L's seed (`w9-legacy-seed.v1.json`) every Java hash equals `w9-historical-record-hashes.v1.json`; the hash is stable under row order and changes on any field (incl. `note` null → `""`, a microsecond change in `updatedAt`, `net` 7.5 → 7.25);
  - `TrendRuleV1Test`: the tie case → `AMBIGUOUS`.

### W9-K — Exam Catalog scoring policy (R2, agent DK)
- **Scope:**
  - V022 (T2a) and the narrow edits of `ExamCatalogSchemaIT:33`, `ExamCatalogPrivilegeIT` and `ExamCatalogRuntimePrivilegeGuard`;
  - `ExamScoringPolicy` (`policyHash = sha256(JCS(policy without id/hash))`, deterministic id);
  - `ExamScoringPolicyQuery.find(examVersionId) → Optional<Result{policy, totalQuestionCount = Σ section questionCount}>`;
  - idempotent registration from `kpss_scoring_policy_v1.json` (refused if the ExamVersion is absent);
  - app runner gated by `kpss.platform.examcatalog.scoring-policy-registration.enabled` (default false, read with a default; `application.yml` untouched).
- **Tests:** `ExamScoringPolicyIT`: register twice → one row; UPDATE raises; hash = C golden; unknown version → empty; `totalQuestionCount = 120` for KPSS v1. `ExamCatalogSchemaIT` (with the new table), `ExamCatalogPrivilegeIT` and the guard (an over-privileged UPDATE on `exam_scoring_policy` fails startup) are green. `CanonicalKpssExamSourceTest`, `ExamCatalogArchTest` and `ExamCatalogAppIT` are unchanged and green.

### W9-S — question pinning (R2)
- **Scope:** T5 consumer (`pinning.enabled`), cursor, incidents; the backbone-reader pool from `pinning.backbone-reader-datasource` (built in `app.assessment.snapshot`); app-layer `QuestionArtifactSupplier`.
- **Tests:**
  - `AssessmentPinningIT`, from the 487-version baseline + synthetic backbone rows of the W6-R type (reader role granted as in `KeShadowHarness`):
    - 487/487 pinned; `content_hash` = event hash; `correct_option_id` = Java `derive()`; the cursor advances;
    - redelivery under a new `eventId` → 0 rows;
    - hash mismatch → incident, 0 rows, halt;
    - unconfigured secure reader → `SECURE_READER_UNAVAILABLE`, 0 rows;
  - `PinningConfigurationTest`: `pinning.enabled=true` without a backbone-reader jdbc-url → startup refused; the reader pool is never the runtime pool or an assessment pool;
  - `PinningArchTest`: only `app.assessment.snapshot` reaches `questionbank..`;
  - `PinnedReadUnderQbOutageIT`: `ALTER ROLE kpss_question_bank_secure NOLOGIN` + QB pools terminated → pinned rows still readable.
- `QuestionBankArchTest`, `AnswerKeyLeakContractTest` and `SecurePlaneOutageIT` stay unchanged and green.

### W9-E — attempt engine (R2)
- **Scope:**
  - JDBC stores; `AttemptService.start/recordAnswer/submit/get` (D-W9-6/7, T6). `recordAnswer` is an upsert before submit and is refused after it;
  - an un-pinned question → `QUESTION_NOT_PINNED` (never a QB fallback);
  - pins `KPSS_V1.examVersionId` and K's policy id + hash;
  - outbox row in the submit transaction (relay off), payload per T6/C;
  - `AssessmentCompositionConfiguration`;
  - **frozen pinned fixture** `ASM/test/resources/w9e/pinned-baseline-questions.v1.json`. For every pool item that L's grading fixtures use, it holds `legacyItemId → questionVersionId`, the snapshot JSON (`toJson()`, option order and option ids), `contentHash` and `correctOptionId`, all deterministic from QB identity. Its header records the provenance: pool `rev-c46701e1`, QB importer, generator class, and the HEAD it was generated at. `APP/test/.../assessment/snapshot/fixture/PinnedBaselineFixtureTest` regenerates the file from a fresh QB baseline import + `derive()` and asserts byte-equality with the committed file (the drift check). It lives in `app.assessment.snapshot..`, so T12 allows its QB access.
- **Tests:**
  - `AttemptServiceIT` (ASM, PG17): inserts the frozen fixture as pinned rows through the test provisioning owner connection. Every L grading fixture (position → optionId via the fixture's option order) equals the expected result;
  - double and concurrent submit → exactly one result and one outbox row;
  - a re-answer before submit leaves one `attempt_answer` row with the new option; an answer after submit is refused; another user's attempt → `NOT_FOUND`;
  - the envelope validates against C;
  - **worst case:** an attempt of n = 120 pinned questions, every one answered, is submitted. The outbox **INSERT succeeds** against the real `platform_outbox` CHECK, and the stored `pg_column_size(envelope)` is recorded in the log;
  - `PinnedBaselineFixtureTest` (APP) green; `Wave9AttemptEngineAppIT`: flags off → no bean.

### W9-H — historical backfill (R2)
- **Scope:**
  - T8 importer, HTTP baseline client, `LegacyCurriculumIdMap` (from `findById(KPSS_V1.curriculumVersionId)`);
  - `preparationId = baselinePreparationId(userId)`, `examVersionId = KPSS_V1.examVersionId`;
  - sections keyed by legacy `subject_id` (`MAPPED` / `UNMAPPED`); legacy nets stored as recorded; timestamps stored at microsecond precision;
  - runner gated by `backfill.enabled`.
- **Tests:**
  - `HistoricalBackfillIT` (stub server serving C's 3-page golden):
    - ids = legacy ids; `attempt_id` null and `migrated_at` set;
    - re-run → 0 writes; a kill after page 1 resumes from the checkpoint with no duplicates;
    - an ineligible user is skipped and counted;
    - a legacy deletion at a higher watermark disappears;
    - **a user whose exams were all deleted (`exams: []`) ends with zero `MIGRATION_BASELINE` rows**, including rows imported at an earlier watermark;
    - an unknown subject is `UNMAPPED`; topics are imported;
  - fails closed on an empty credential, unwired Account, or unwired Curriculum;
  - `Wave9BackfillAppIT`.

### W9-R — parity: historical, grading, trend (R3)
- **Scope:**
  - `TrendInputProjection` (applies D's `TrendRuleV1` over stored results; exact `getCronTrendInputs` semantics);
  - `AssessmentParityCli --historical --grading --trend`;
  - independent TS recomputation (pure; no SQL, no DB client);
  - `run-parity.ts` (URLs by argument).
  - **Compared set:** the users H imported. The CLI reports `sourceUsers` (baseline pages), `comparedUsers`, `skippedIneligibleUsers` (H's checkpoint) and the skipped users' exam count.
  - **Verdicts:** `CLEAN` requires all of the following:
    - `comparedUsers ≥ 1`;
    - `comparedUsers + skippedIneligibleUsers = sourceUsers`, so no user is unaccounted;
    - equal counts per compared user and per type;
    - equal per-record hashes;
    - grading = fixtures.
  
    Zero compared users → `NO_COMPARABLE_LEARNERS` (W7 Revision 6 form), which is never success. Skipped users are reported as `SKIPPED_INELIGIBLE`, never as matched and never as DRIFT. `DRIFT` / `AMBIGUOUS` is never success.
- **Tests:**
  - reconciler with fakes: one planted change → one finding; a missing record → count finding; a tie → `AMBIGUOUS`; zero compared → `NO_COMPARABLE_LEARNERS`; an unaccounted user → finding;
  - TS hashes over L's seed = L's frozen `w9-historical-record-hashes.v1.json`;
  - projection = L's `/trend-inputs` golden for every seed user.

### W9-P — attempt and results transport, off by default (R3)
- **Scope:**
  - `POST /v1/internal/assessment/attempts`, `PUT …/attempts/{id}/answers/{questionVersionId}` (replace before submit, 409 after), `POST …/attempts/{id}/submit`, `GET …/attempts/{id}`, `GET /v1/internal/assessment/results`;
  - caller policy T9 (authorize → JWT → parse), `noStore`, gated by `attempt-routes.enabled` / `results-route.enabled`;
  - learner views only;
  - `PreparationTransportStructureTest` gains exactly `…app.assessment.transport.AttemptController` and `…AssessmentResultsController`.
- **Tests:**
  - `Wave9AssessmentRoutesAppIT`:
    - disabled → 404; non-`core` → 403; no JWT → 401; no baseline Preparation → 404 `PREPARATION_NOT_ESTABLISHED`;
    - responses validate against C; recursive key scan is empty;
    - **sentinel:** no `correct_option_id` bytes appear in any response body;
    - cross-user → 404; results return only `sub`'s rows;
  - `PreparationTransportFenceTest` unchanged and green.

### W9-N — exams-api writer fence drill + census (R3)
- **Scope:**
  - fence/verify CLIs reusing W7-N's committed mechanism (recorded at G0-R3; nothing new invented): fenced writes fail and reads still answer; `--unfence` pre-authority only;
  - census: exams per `type`, subject/topic ids by mapping status, max exams per user, users without an `exams_stream` row, users with a stream row and no exams;
  - URLs by argument; all SQL in `scripts/assessment/lib/`.
- **Tests:** fence (refused write, reads OK, unfence, idempotent re-fence); census golden on L's seed.

### W9-X — cross-runtime Assessment proof (R3)
- `w9-assessment-e2e` + `AssessmentE2EDriver` (`CrossRuntimeNode`; fails, never skips), steps:
  0. **Seed the Spring state the slices require:**
     - an active `AccountStanding` for every seed learner except **one deliberately ineligible learner** (proves the skip);
     - the baseline Preparation for every eligible learner, through the committed Preparation baseline path recorded at G0-R3, never by direct INSERT.
  1. seed L's dataset through real exams-api (PG17), with `PUT /v1/exams/import` and the deletion script as in L;
  2. H backfill against the real B route;
  3. `run-parity --historical --trend` is CLEAN with `comparedUsers ≥ 1`, `skippedIneligibleUsers = 1` and every user accounted for, and trend = a live `/trend-inputs` call as Core;
  4. QB import → W6-R relay → S pinning (487) through the backbone-reader pool;
  5. P routes over every grading fixture = expected, for an eligible learner with a baseline Preparation, and the outbox event validates; the ineligible learner's attempt start → 404 `PREPARATION_NOT_ESTABLISHED`;
  6. `Wave9AssessmentOutageIT`: secure role NOLOGIN + QB pools down → pinned questions still grade, an un-pinned start is refused;
  7. assessment pools are denied on schema `question_bank`.
- **Exit:** `numPendingTests = 0`.

---

## 5. Evidence and DEV_READY(9) closure

**W9-G (R3):**
- `collect-evidence.ts` follows WAVE6 T16 and WAVE7 T16:
  - it refuses to start unless porcelain is clean outside `docs/**` and records `evidenceCommit`;
  - it runs, as one job: `node scripts/spring.mjs test` (11 modules, 12 reactor projects; 10 / 11 in the §3.1 fallback), every Wave 9 targeted vitest file with `--reporter=json`, the W9 live-PG lanes (`--live-pg-url` argument, env set only in that child), W9-X, and `generate-w9-fixtures.ts --check`;
  - it writes a log per command, re-checks porcelain at the end, and writes `evidence-index.json`.
- `assessment-readiness-gate.ts` reads only the index. It fails on `skipped > 0`, `numPendingTests > 0`, a missing log, stale or unindexed evidence, or a parity verdict other than CLEAN (`NO_COMPARABLE_LEARNERS` included).
- The V021 and V022 pin rows are committed before the evidence run.

**DEV_READY(9) items (each a gate-JSON item citing indexed evidence):**

| # | Item | Evidence | Status target |
|---|---|---|---|
| 1 | Own schema + roles, off by default (§M28) | `AssessmentSchemaIT`, `AssessmentPrivilegeIT`, `AssessmentDefaultBootIT` | DONE_LOCAL |
| 2 | Greenfield attempt engine, deterministic server-side grading (§AI17) | `AttemptServiceIT`, routes AppIT, X step 5 | DONE_LOCAL |
| 3 | Grading parity on the frozen fixture set (§M22.4, §M33 L1915) | L fixtures + E's frozen pinned fixture (`PinnedBaselineFixtureTest`) + `AttemptServiceIT` + X step 5 | DONE_LOCAL |
| 4 | Net (result) parity vs the legacy calculator, both copies (§M10 L798) | `ScoringRuleV1Test`, `w9-net-formula-copies` | DONE_LOCAL |
| 5 | Historical denemeler → `MIGRATION_BASELINE` with provenance, count + per-record hash, idempotent and restartable, deletion-excluded including all-deleted users (§M32/§M33/§M40) | `HistoricalBackfillIT`, B live-PG, `HistoricalResultCanonicalTest`, X step 3 CLEAN | DONE_LOCAL (local data only) |
| 6 | No Assessment → live QB DB path (§M22.4, §M44) | `PrivilegeIT`, `PinningArchTest`, bite test, `Wave9AssessmentOutageIT` | DONE_LOCAL |
| 7 | Keys never reach a learner payload (R7, §M23) | C leak describe, P sentinel, X | DONE_LOCAL |
| 8 | Scoring config in Exam Catalog (§M22.2) | `ExamScoringPolicyIT`, `ExamCatalogSchemaIT`, `ExamCatalogPrivilegeIT` | DONE_LOCAL |
| 9 | Trend inputs: Spring projection in shadow with parity ("cron moved") | `TrendRuleV1Test`, `TrendInputProjectionTest`, X step 3 | DONE_LOCAL_SHADOW (re-point deferred) |
| 10 | `assessment.attempt.completed` v1 produced (relay off), within the outbox cap | `AttemptServiceIT` envelope check + n = 120 real insert | DONE_LOCAL |
| 11 | Writer-fence drill (§M35, local) | `w9-exams-fence` | DONE_LOCAL |
| — | Learning fold; authority; production fence; traffic; retirement | — | NOT IN DEV_READY(9) (D-W9-3, §6) |

**DEV_READY(9) never authorizes:** `TARGET_AUTHORITY`, production fencing of exams-api, a traffic switch, legacy retirement, or local artifacts presented as external evidence (§M8.1). All contexts stay `LEGACY_AUTHORITY`, and the zero-`TARGET_AUTHORITY` assertion stays green.

**W9-O (R3 tail, after the G real run):**
- `WAVE9_CLOSURE.md`: the §M22.4 exit table (each row DONE_LOCAL / DONE_LOCAL_SHADOW / DEFERRED, citing gate-JSON items), `W9-OWN-1` (D-W9-1…13), the evidence commit plus the index sha256, carried-forward TBDs, and the post-evidence diff list.
- Governance rows (only after the evidence run):
  - the `assessment` `notes` (local Spring Assessment exists; authority unchanged);
  - the `exam-catalog` `currentAuthority`/`notes` (scoring policy exists locally; exams-api still authoritative);
  - the closure-coupling `it` block gains `assessment → 9` (W6-O/W7-O generalised form);
  - the `contexts.ts` comment, with `targetProvisioned:false` kept.
- Roadmap §M7/§M22/§M23/§M30/§M42 status notes and fixes C1–C15; `DEFERRED_EXTERNAL_GATES.md` §4G (§6).
- The doc-only check runs on committed history (`git diff --name-only <evidenceCommit> <O commit>`: `docs/**` plus the whitelisted rows only).
- Final gates and independent QA by a separate agent, then commit/push (finish mode).

---

## 6. Deferred external gates (`DEFERRED_EXTERNAL_GATES.md` §4G, added by W9-O; never faked)

| Id | What it needs | Why it is not local |
|---|---|---|
| `W9-EXT-HOSTED-CI` | Wave 9 gates, the W9-X e2e and the live-PG lanes in hosted CI | GitHub Actions billing |
| `W9-EXT-PROD-HISTORICAL-BACKFILL` | Real denemeler counts and per-record hash parity on production data (read-only, governance-approved), plus deletion-status census | Production data |
| `W9-EXT-SERVICE-IDENTITY` | Deployed registration of caller `platform-assessment` on exams-api (`EXAMS_SERVICE_AUTH_CALLERS_JSON`) and of BFF `core` on the Spring routes | Deployed identity |
| `W9-EXT-DEPLOYED-PIPELINE` | Deployed QB relay → pinning consumer (with its provisioned backbone-reader role) → assessment outbox relay, with lag and incident telemetry | Staging |
| `W9-EXT-CUTOVER` | `TARGET_AUTHORITY(assessment)`, the production exams-api writer fence with independent verification (§M35), BFF traffic to Spring, the exams-api historical read-only adapter, the cron re-point to the Spring trend worker, and a rollback drill. Thresholds are TBD (D-W9-13). | Production |
| `W9-EXT-CRITICAL-JOURNEY` | The §M38 "start · submit · grading" browser journey in hosted CI. It needs a learner UI, which is product TBD (C12). | Hosted CI + product |
| `W9-EXT-RETIRE-EXAMS-API` | Retirement after the historical-read window (§M4.12: entry/exit conditions + retirement owner TBD) | Production |
| `W9-EXT-PROVIDER-BACKUP-RESTORE` | Provider backups and scratch restore of the `assessment` schema | Paid provider |

**Open owner items (not external; carried in `W9-OWN-1`):**
- the Learning fold rule and consumer (D-W9-3), including whether it needs per-question concept ids beyond the pinned rows (T6);
- the §AI17 post-submission review projection (D-W9-8);
- attempt blueprint / exam form and timer (D-W9-6);
- multi-Preparation attempts (D-W9-7);
- topic→concept mapping for historical results (W3-OWN-2);
- the trend tie-break (C9);
- coverage of the 0-question pool subject;
- stale `MIGRATION_BASELINE` rows of a user who later becomes ineligible (T8 skips them; §M40 handling TBD).

---

## 7. Window decisions (tech lead, recorded during execution)

*(The lead records the base HEAD, Gate 0 results per window, the Flyway numbers actually taken, re-anchors in WAVE6/WAVE7/WAVE8/WAVE10/WAVE11 §7, attributions (T14), load re-runs, fix agents, and any deviation here.)*

**Critic notes — Revision 1 (2026-11-18, verified at ce87bfd; no finding rejected):**

| # | Finding | Verdict | Fix |
|---|---|---|---|
| 1, 17 | V021's `exam_scoring_policy` breaks `ExamCatalogSchemaIT:33` (exact table list; `ExamCatalogProvisioning` L76 migrates all); guard and PrivilegeIT unowned | Accepted (verified) | Table moved to K-owned `V022` (T2a). K holds narrow edits of `ExamCatalogSchemaIT:33`, `ExamCatalogPrivilegeIT` and `ExamCatalogRuntimePrivilegeGuard`, recorded like W6-ST. K no longer depends on a V021 hand-off. |
| 2 | Role grants cannot run set-replace, checkpoint reads, cursor advance or re-answer | Accepted | T3 rewritten (backfill SELECT; app UPDATE on `pin_cursor` and `attempt_answer(selected_option_id, answered_at)`); a T2 trigger protects `SPRING_ATTEMPT` rows; A's PrivilegeIT/SchemaIT and E/P tests cover re-answer. |
| 3 | The T12 seam list misses `questionbank.domain.*` and `examcatalog.scoring.ExamScoringPolicy` | Accepted (verified record types) | T12 lists the real types and nested classes; bite test has non-reported fixtures; rule bound on the combined R2 tree. |
| 4 | E's IT cannot reach QB inputs from `ASM/test` | Accepted | E owns a frozen pinned fixture with a regeneration/provenance check in `app.assessment.snapshot.fixture` (APP); S's row excludes `snapshot/fixture/**`. |
| 5 | B's pattern needs `postgres-exams-repository.ts` | Accepted | Capability pattern chosen; B owns one narrow delegating method; `app.ts` / `registerRoutes` untouched. |
| 6 | `/v1/exams` gives 401, not 403 | Accepted, detail corrected | `createAuthMiddleware` is mounted `optional: true` (`app.ts` L137); the 401 comes from `requireAuthenticatedUser` (`routes/exams.ts` L33). The test expects 401 there, and 403 only on internal routes. |
| 7 | Golden seeded by POST is not byte-stable | Accepted (import L490–523 verified) | L seeds through `PUT /v1/exams/import` with fixed ids/timestamps plus a deletion script; a run-dependent value stops the slice for a named normalization. |
| 8 | No backbone datasource for the consumer | Accepted (readers built only in tests) | T4 key `pinning.backbone-reader-datasource.*`; S builds the pool; refusal test. |
| 9 | All-deleted users keep stale Spring rows | Accepted | User set `exams ∪ exams_stream` (T8); cases in B live-PG, C pages golden, H IT, N census. |
| 10 | X seeds no AccountStanding / baseline Preparation; R's counts undefined | Accepted | X step 0; R's compared-set rules and `NO_COMPARABLE_LEARNERS`. |
| 11 | Completed event can exceed the 16 384-byte outbox cap | Accepted, worse than stated | `question-delivery.v1` allows 50 concept ids per question (≈ 230 KB at n = 120). Payload reduced to `{questionVersionId, outcome}` (T6); C max-size golden at n = 120; E real insert. |
| 12 | T7 encodings undefined | Accepted (snapshot contract has no free text) | Explicit encoding table in T7 (6-digit SQL-formatted timestamps, null vs `""`, `net` as 2-decimal string, ordinal sort). |
| 13, 21 | `TrendRuleV1` unowned; frozen hash list unproduced; `parity` missing in T1; H needs several pages | Accepted | D owns `domain/trend/**`; L produces `w9-historical-record-hashes.v1.json` (D and R check it); T1 lists `trend`, `parity`; C ships a 3-page golden. |
| 14 | Stale facts: test count, base HEAD, W8-O double count | Accepted | 10 test files + 2 helpers; base ce87bfd with W6 R1 committed; Gate 0 rewritten. W8-O is one slot of the shared W8-R2-tail / Wave-9-R2 physical window (the WAVE8 R1 / W7-O precedent), recorded in both §7s. |
| 15 | Two contract-registry holders and 9 agents in W6 R3 | Accepted | W9-C and W9-B leave W6 R3 for R2; W10-C is the sole W6 R3 holder; W6 R3 = 8 with W9-L. |
| 16 | W6 R2 oversubscribed; W11-C missing from the holder list | Accepted | W9-L leaves W6 R2; the full holder chain is in §3.2; the cross-wave slot table is in §3.4. W6 R2, W7 R1 and the W7 R3 tail stay over cap through other waves' claims; the lead resolves them before those windows. |
| 18, 19 | V021 inside W8's evidence window; R1c not agreed by WAVE8 | Accepted | No Wave 9 slice before the W8-G real run; A and D run in R2; W8 T16 module count unchanged. |
| 20 | Fallback/overflow slot math broken | Accepted | §3.1 fallback = standalone R2 (6 + 2, or 7 + 1 with L); §3.4 overflow (L displaced) uses R2's reserve slot, with its own slot count and seams, and unchanged ownership. The old overflow (A and D joining R2) is gone with R1c. |
| 22 | R2 Maven serialization | Accepted | §3.4a binding mitigation (one foundation install, T15 filters, module-local tests, one filtered app run per agent, gate binding). |
| 23 | C's regeneration churns foundation for W6-X | Accepted in substance | Moot for W6 R3 (C moved). In R2 C commits first and its generated output is frozen (§3.2, §3.4a). |
| 24 | Missed window merges | Partly adopted | (1) L leaves W6 R2, but for the W6 R3 free slot, not B's window (B moved to R2). (2) K paired with D (agent DK) and C with B (agent CB). X stays in R3 because it needs P and R, and R2's eighth slot is the reserve for a displaced L. (3) R3 spare slots are now fix-agent reserve, not offered to Wave 10/11. |

### Early rider W9-L (ran in SW2a, 2026-11-18)
- **L-1 (clock pin, accepted):** `W9_GOLDEN_CLOCK = 2026-11-18T00:00:00.000Z` pins argument-less `new Date()` during the capture; it reaches only `GET /v1/exams/export $.exportedAt` (proved by a second capture under another clock). Accepted instead of a normalization rule, because it keeps the golden byte-exact. G0-R1 item 1 (W6 R2 committed) was waived for L: it needs no W6 code (CROSS_WAVE_SCHEDULE early-rider deviation).
- **L-2 (D-XW-4, 2026-11-20):** Wave 9 R2 (A, DK, S, E, H) coded beside Wave 7 R3 / Wave 8 R1. W9-A worked in patch mode (W8-A held the Spring registry); the lead applied `w9a-registration.patch` to the working tree after W8-A finished so the shared `platform-app` compiles again (compile check BUILD SUCCESS). Commit order stays Wave 8 → Wave 9: the W8-A commit uses the W8-A-only versions of the registry files (saved before the patch); W9-A's commit then carries the W9 registry hunks. `platform-assessment/pom.xml` ships with W9-A's registration (D-A1). The W9-K wired condition test (`ScoringPolicyRegistrationEnabledConditionTest.java`, absent by default / switch only / URL only, present with both) was applied from its patch and is owned by W9-K.
- **L-3 (W9-N census filename, accepted):** The W9-N historical census CLI entrypoint is `scripts/assessment/exams-census.ts` (aligned with `scripts/assessment/lib/exams-census-sql.ts`, `src/lib/migration/assessment/exams-census.ts`, `src/test/w9-exams-census.test.ts`, `scripts/w9/collect-evidence.ts`, and `scripts/w9/assessment-readiness-gate.ts` item `exams-historical-census-local` / vitest `"w9-exams-census"`), reconciling the `exams-historical-census.ts` name previously listed in §3.5.
