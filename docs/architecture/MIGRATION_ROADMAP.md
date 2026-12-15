# KPSS-OS Current → Target Migration Roadmap

| Field | Value |
|---|---|
| **Document** | `docs/architecture/MIGRATION_ROADMAP.md` |
| **Status** | **CANONICAL MIGRATION PLAN** — execution detail for Phase 15 (§MIG1–§MIG16 in `PLATFORM_ARCHITECTURE.md`) |
| **Target** | The Final Target Architecture is **CLOSED** — Phases 1–14 of `PLATFORM_ARCHITECTURE.md`. This document does **not** change the target. Where the current implementation disagrees with the target, **the current implementation migrates.** |
| **Scope** | How to move the current Node-heavy, single-user, KPSS-only KPSS-OS implementation to the closed target **incrementally, without a big-bang rewrite**, preserving every canonical invariant (§FTA42) and keeping the product usable throughout. |
| **Safety** | Documentation / analysis only. No application code, schema, migration, RLS, Supabase, dependency, Docker, Vercel, CI, or infrastructure change is made by this document. It contains **no calendar dates** and **no invented numeric thresholds**. |
| **Companion** | `PLATFORM_ARCHITECTURE.md` §MIG1–§MIG16 locks the migration invariants; this file carries the execution detail, waves, matrices, and diagrams. `docs/architecture/DEFERRED_EXTERNAL_GATES.md` is the execution-governance companion — the canonical ledger of deferred external certification gates for the zero-cost `DEV_READY` progression defined in §M8.1. It is subordinate to this roadmap and to `PLATFORM_ARCHITECTURE.md`. |

---

## M1. Executive Migration Strategy

**One question:** how do we safely migrate the current KPSS-OS implementation to
the Final Target Architecture?

**Answer:** a **dependency-ordered, wave-based strangler migration** that reuses
the extraction pattern the codebase already runs, adds the two missing runtimes
(Spring, Go) as **contract-first, shadow-then-cutover** introductions, and
generalises the single-user KPSS model to the multi-exam Preparation model
**backend-first** while the UI stays single-Preparation for as long as it needs
to.

**Five load-bearing facts about the current repository:**

1. **The Node→Node strangler is already in motion.** Seven domains
   (Planner, Settings, Insights/Analytics, Social, Exams, Progress, AI
   persistence) are already extracted to standalone Node services, each with its
   own database, its own migration runner, and a typed edge client. A
   machine-readable governance script — `scripts/check-core-runtime-boundaries.ts`
   — already tracks per-domain cutover status (`SEALED` /
   `PARTIAL_RESIDUAL_GAP` / `ACTIVE_CORE_RESIDENT`) and a residual-table
   inventory. **The migration extends this proven mechanism; it does not invent
   a new one.**
2. **There is no Spring and no Go — anywhere, ever.** No `.java` / `.kt` / `.go`
   / `pom.xml` / `build.gradle` / `go.mod` in the working tree or in any Git
   commit. Both target runtimes are **greenfield**.
3. **The product is single-user, KPSS-only.** No `preparation_id`, no
   Preparation aggregate, no `ExamVersion` / `CurriculumVersion`, no version
   pinning. Learner state keys on `user_id + topic_id` (or `user_id + date`).
   `OWNER_USER_ID` is still required by `env.ts` for seed scripts, though the
   nightly cron is already multi-user / bounded / fair.
4. **There is no event pipeline yet.** The Core `domain_outbox` table still
   exists physically (`ACTIVE_RESIDUAL`) with a claim query (`FOR UPDATE SKIP
   LOCKED`, `processed_at`), but migration `0051` dropped every one of its
   trigger source tables when Social and Progress sealed into their own service
   DBs, so **it has no live producer**, and there is **no relay and no
   consumer** anywhere. The canonical `EventEnvelope` lacked `correlation_id`,
   `causation_id`, and `aggregate_version` — **added compatibly in M9.2**
   (`EnrichedEventEnvelope`). The M9.3 first real pipeline is built on the
   **Progress service DB** around `study.session.completed` (§M9.3), not on the
   producerless Core table.
5. **Cross-runtime security is a shared secret.** Service-to-service auth is
   `x-service-auth` (a shared static secret) plus forwarded `Authorization:
   Bearer` (blind bearer forwarding) and, on internal routes, plain `userId`
   parameters. Every learner table carries an `onDelete: cascade` foreign key to
   `auth.users`.

**Strategic consequences:**

- **Account Lifecycle is the Spring pilot.** Small, greenfield, high leverage —
  it establishes every Spring convention (project baseline, contract generation,
  workload identity, DB ownership, outbox, worker, OTel) on a low-risk context
  with no legacy authority to wrestle from.
- **The Preparation / multi-exam model is a wave, not a flag.** Exam Catalog +
  Curriculum Registry + Preparation must land (backend-authoritative for many
  simultaneous Preparations) before Learning, Planner, or Assessment can move —
  because their target keys depend on it.
- **Learning is the pivot and the highest risk.** It moves as **one** Spring
  §C5 context. It requires the concept model, an evidence stream with
  provenance, a `GlobalLearnerKnowledge` / `GlobalSRState` baseline built from
  topic-scoped state, and a long shadow-comparison window before authority
  cutover.
- **Assessment is largely greenfield.** `exams-api` today stores *user-entered
  practice-exam results* (denemeler), not an attempt/grading engine. The target
  Assessment (attempts, answers, submission, deterministic grading, secure
  artifacts) is mostly new; the migration is data preservation of historical
  denemeler + a greenfield attempt engine.
- **AI and the Node peripheral contexts are hardened in place, not rewritten.**
- **Go Realtime Game is greenfield and last**, gated on a stable Game Core
  `FinalizeGameSession` contract.

**Migration completion (M44)** = every canonical bounded context has its correct
primary runtime owner, the two missing runtimes exist and are authoritative for
their contexts, the outbox relay is operational, `x-service-auth` and blind
bearer forwarding are gone, no cross-context DB access exists, and all
compatibility adapters and migration credentials are retired.

---

## M2. Current Repository Reality

### M2.1 Runtime and topology

| Element | Current reality |
|---|---|
| Backend runtimes present | **Node.js / TypeScript only.** Node 25, Vitest 4, Playwright 1.61. **Zero** `.java` / `.kt` / `.go` / `pom.xml` / `build.gradle` / `go.mod` in the tree **and in all Git history**. |
| Frontend / Core | Next.js app (**Core**) — a Node modular monolith on Vercel, region `fra1`, one Vercel Cron (`/api/cron/nightly`, `maxDuration = 60`, `CRON_SECRET` bearer). |
| Standalone services | 10 Node/TS services under `services/`, each with a dedicated `*_DATABASE_URL` (**zero fallback** to Core or siblings), its own `src/db/migrate.ts` runner, and a typed edge client in `src/lib/api-edge/`: `progress-api`, `planner-api`, `exams-api`, `settings-api`, `analytics-api`, `social-api`, `ai-api`, `content-api`, `game-api`, `read-api` (per-service ports are config, not architecture). Exceptions: `content-api` has no database, no `*_DATABASE_URL` and no `migrate.ts` (it serves the compiled `@kpss/study-content`; fact corrected 2026-11-13, W5-O); `read-api` (Wave 4 read model, `READ_API_DATABASE_URL`) has no Dockerfile of its own — `docker-compose.services.yml` builds it from an inline Dockerfile (service count and `read-api` fact corrected 2026-11-18, W6-O). `docker-compose.services.yml` for local composition. |

```mermaid
flowchart TB
    C["Browser"] --> CORE["Next.js Core (Vercel · fra1) — modular monolith: BFF · Server Actions · KE authoring · AI orchestration (partial) · /api/cron/nightly"]
    CORE -->|"typed edge clients (x-service-auth + forwarded bearer)"| SVC
    subgraph SVC["10 standalone Node/TS services (each except content-api: own DB, own migrate.ts, zero fallback)"]
      P["progress-api — SEALED"]; PL["planner-api — SEALED"]; EX["exams-api — SEALED"]
      SE["settings-api — SEALED"]; AN["analytics-api — SEALED"]; SO["social-api — SEALED"]
      AI["ai-api — SEALED"]; CT["content-api"]; GM["game-api"]; RA["read-api"]
    end
    CORE --- CDB[("Core DB — ACTIVE_RESIDUAL: profiles(+ke_role) · subjects · topics · Knowledge Engine tables (schema public) · domain_outbox (producerless after 0051; M9.3 pilot is progress-api) · write_rate_limits")]
    SVC --- SDBS[("9 isolated service DBs (content-api has none)")]
    AUTH["Supabase Auth (JWKS)"] -. "verified sub" .-> CORE & SVC
    NOTE["ALL Node/TS · NO Java/Kotlin/Go anywhere · single-user KPSS (OWNER_USER_ID, no preparation_id) · learner state keyed user_id+topic_id · FK cascade → auth.users"]
```
| Workspace packages | `packages/`: `contracts` (`@kpss/contracts`), `service-core` (`@kpss/service-core`), `curriculum` (`@kpss/curriculum` — `CANONICAL_TOPICS`), `planner-program` (`@kpss/planner-program`), `study-content`. |
| Migration governance | `scripts/check-core-runtime-boundaries.ts` (581 lines) — machine-readable `DOMAIN_DEFINITIONS` with `DomainCutoverStatus`, `residualCoreTables` classification, `allowedLegacyFiles` allowlist. Enforced by `architecture-boundaries.test.ts`. |

### M2.2 Domain extraction status (from `check-core-runtime-boundaries.ts`)

| Domain | Status | Service | Own DB prefix | Notes |
|---|---|---|---|---|
| **Planner** | `SEALED` | `planner-api` | `PLANNER` | `program_days`, `tasks`, carryover, day sealing; **Wave 8 Spring `platform-planner` local `DEV_READY(8)` built (`V020`, off by default, non-authoritative; `planner-api` remains authoritative, `LEGACY_AUTHORITY`)** |
| **Settings** | `SEALED` | `settings-api` | `SETTINGS` | user preferences |
| **Insights** | `SEALED` | `analytics-api` | `ANALYTICS` | derived metrics / reporting |
| **Social** | `SEALED` | `social-api` | `SOCIAL` | profiles-as-social, posts, comments, messages, moderation |
| **Exams** | `SEALED` | `exams-api` | `EXAMS` | *practice-exam results (denemeler)* (`exams.id` UUID PK, no natural key), `exam_subject_results`, `exam_topic_results` (no net), net calculator (`EX/domain/net-calculator.ts` + `src/domain/net.ts` copy); **Wave 9 Spring `platform-assessment` local `DEV_READY(9)` built (`V021`/`V022`, off by default, non-authoritative; `exams-api` stays `LEGACY_AUTHORITY`)** |
| **Progress** | `SEALED` | `progress-api` | `PROGRESS` | `user_topic_progress` (progress + mastery), `sr_items` / `sr_reviews` (step-ladder SR), `study_sessions`, `wrong_answers` |
| **AI persistence** | `SEALED` | `ai-api` | `AI` | conversation / message / usage / rate-limit; **orchestration still partly in Core `src/application/ai/`** |
| **Content** | *(service exists; not in the SEALED domain list)* | `content-api` | — | lesson-content delivery + an `internal-game` route; no DB and no Core KE read: every route serves the compiled `@kpss/study-content` catalog + question pool baked into the image *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)* |
| **Game** | *(service exists)* | `game-api` | — | game sessions |

### M2.3 Core `ACTIVE_RESIDUAL` state (still authoritative inside Next.js Core)

| Table / schema | Classification | Current role | Target owner (Phase 14) |
|---|---|---|---|
| `profiles` (`user_id` PK, **FK cascade → `auth.users`**, `ke_role`) | `ACTIVE_RESIDUAL` | the closest thing to account state — a KE role + timestamps | **Account Lifecycle** (Spring) — *rebuild, not migrate; `profiles.ke_role` becomes a Knowledge Engine grant (§FTA6)* |
| `subjects` (`name`, `category`, **`exam_question_count`**, `color`, `sort_order`) | `ACTIVE_RESIDUAL` | KPSS subject taxonomy — exam-specific counts on the row | **Curriculum Registry** subject tree **+** Exam Catalog (`ExamVersion` carries per-section counts) |
| `topics` (`subject_id`, `name`, `sort_order`) | `ACTIVE_RESIDUAL` | KPSS topic taxonomy | **Curriculum Registry** topic tree (version-scoped) |
| Knowledge Engine tables in Core schema `public` (`concept`, `block`, `page`, `edge`, `fact_node`, `glossary`, `governance`, `review`, `validation`, `learning_objective`, `derived`, `operational`; there is no Core `knowledge_engine` schema *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)*) | `ACTIVE_RESIDUAL` | full Knowledge Engine authoring graph + governance + review workflow | **Knowledge Engine / Authoring** (Spring) |
| `domain_outbox` (`event_type` enum, `aggregate_type`, `aggregate_id`, `actor_user_id`, `payload` jsonb, `processed_at`, `attempt_count`, `last_error`) | `ACTIVE_RESIDUAL` (physical) — **active `account.registered` producer (`0053`)** *(fact corrected by Wave 13 `C1`)* | table physically present with a `FOR UPDATE SKIP LOCKED` claim query; while `0051` dropped older trigger source tables, `0053_account_registered_outbox.sql` writes `account.registered` rows from an `auth.users` trigger and `src/lib/account-lifecycle/registration-relay.ts` reads them (`WAVE13_EXECUTION_BRIEF.md` C1). Still not the M9.3 pilot source; must not be re-fed from extracted domain writes (§M9.3). | outbox **pattern** stays; first real pilot = **Progress-service** (Wave 1, §M9.3). Retire Core `domain_outbox` only after Account Lifecycle owns production registration (`W2-EXT-STAGE6-CANARY`, `W13-EXT-CORE-RESIDUAL-RETIRE`, `R-15`), **not** a W13 local item. |
| `write_rate_limits` (migration 0052) | `ACTIVE_RESIDUAL` | durable per-identity write rate limiter | Security / rate-limit capability (`W13-HUM-RATE-LIMIT-OWNER` open, `R-18`) |
| `workbook_cards` | `FUTURE_EXTRACTION_CANDIDATE` | live workbook flashcards (`src/application/workbook.ts`, `src/actions/workbook.ts`; C3) | Content Delivery / Knowledge Engine (extraction target open under `W13-HUM-WORKBOOK-TARGET`, `R-12`) |
| `daily_metrics` | `LEGACY_PHYSICAL_COMPATIBILITY` (dropped in 0051, `removable: true`) | physical table already dropped in `0051`; Drizzle export `src/db/schema/daily-metrics.ts` (`legacy.ts`) & registry row remain (`C3`) | retire (`R-12` / `R-21`; `W13-HUM-DEAD-CODE`) |

> **Wave 13 factual note (`C1`, `C3`, `WAVE13_EXECUTION_BRIEF.md`):** `domain_outbox` is **not** producerless (`0053` `account.registered` trigger + `registration-relay.ts`) and stays `ACTIVE_RESIDUAL` (`w13-retirement-invariants.test.ts`); `daily_metrics` stays `removable: true`; `workbook_cards` is live and awaits an extraction target (`W13-HUM-WORKBOOK-TARGET`).

### M2.4 Learner-state schema shape (the migration's hardest data)

`user_topic_progress` / `study_sessions` / `wrong_answers` / `sr_items` /
`sr_reviews` are authoritatively owned by **`progress-api`** (its own DB,
`PROGRESS_DATABASE_URL`) — the Core copies were physically dropped in migration
`0051`. `program_days` / `tasks` are owned by `planner-api`. All
**user-scoped, topic-scoped, no Preparation**:

| Table | Key | Columns of note | Nature | FK to `auth.users`? |
|---|---|---|---|---|
| `user_topic_progress` | `(user_id, topic_id)` | `is_completed`, `mastery_score`, `mastery_components` (jsonb), `mastery_calculated_at`, `mastery_input_version` | current aggregate (**Progress + Mastery**) | **yes, `onDelete: cascade`** |
| `study_sessions` | `(user_id, date, subject_id, topic_id[, task_id])` | `question_count`, `correct`, `wrong`, `blank`, `source`, `note` | append-ish **evidence** (but not a canonical evidence stream) | **yes, cascade** |
| `wrong_answers` | `(user_id, subject_id, topic_id)` | `photo_path`, `difficulty`, `mistake_reason`, `correct_reasoning`, `tags[]`, `status`, `consecutive_correct`, `exam_id` | learner-authored mistake records | **yes, cascade** |
| `sr_items` | `(user_id, ref_type, topic_id \| wrong_answer_id)` | `current_step` (**ladder**), `next_review_date`, `status` (`aktif`), `lapse_count` | current **SR** state — step-ladder, **topic-scoped**, not concept, not global | **yes, cascade** |
| `sr_reviews` | `(sr_item_id, reviewed_at)` | `result`, `step_before`, `step_after` | SR review history (append) | via `sr_item` |
| `program_days` | `(user_id, date)` | `day_number`, `phase`, `is_buffer/is_exam_day/is_rest_day`, `closed_at` | Planner day state (day sealing exists) | **yes, cascade** |
| `tasks` | `(user_id, program_day_id, subject_id, topic_id)` | `type`, `status`, `carried_from_task_id`, `carry_count`, `sort_order`, `completed_at` | Planner tasks + carryover | **yes, cascade** |
| `exams` | `id` UUID PK (`UNIQUE(id, user_id)`, no composite natural key; C1) | `date`, `name`, `publisher`, `type`, `total_questions` + `exam_subject_results` / `exam_topic_results` | **user-entered practice-exam results** — not attempts | **no** (`exams-api` own DB; UUID identity; C1) |

### M2.5 Cross-runtime contracts and security

| Concern | Current | Target (Phase 12–14) |
|---|---|---|
| Contract representation | `@kpss/contracts` **TypeScript package** — DTOs + `EVENT_TYPES` + `EventEnvelope` `{ eventId, type, version, occurredAt, traceId, producer, payload }` (single `traceId`; **no** `correlation_id` / `causation_id` / `aggregate_version` / `schema_version`) | language-neutral IDL / schema (JSON Schema / Protobuf / OpenAPI / AsyncAPI); canonical §C9 envelope |
| Shared Node lib | `@kpss/service-core` — `auth-middleware`, `auth-verifier` (JWKS), `http-server`, `logging` (`JsonLogger`), `resilience` (`withTimeout`, `InMemoryCircuitBreaker`), `service-auth` (`x-service-auth` shared secret, constant-time compare, fail-closed) | Node keeps its lib; Spring / Go implement their **own** equivalents against the same conventions — no shared business-logic library (§RTM21) |
| Service→service auth | **`x-service-auth` shared static secret** (`requireServiceAuth`) | cryptographically verifiable workload identity (mTLS / signed service tokens) (§SEC11) |
| User delegation | forwarded `Authorization: Bearer <supabase JWT>` (**blind bearer forwarding**) + plain `userId` params on internal routes | bounded signed delegated-user assertion, or direct end-user token verification by the resource owner (§SEC12) |
| Identity | Supabase Auth (JWKS-verified via `@kpss/service-core/auth-verifier`) | **unchanged** — Supabase Auth stays the identity authority |
| `auth.users` coupling | every learner table `FK ... references(auth.users) onDelete cascade`; `service_role` used to bypass RLS in Core (migrations, cron) | `user_id` = plain `sub` UUID, **no FK, no cascade**; `service_role` **absent from normal application / runtime paths**, restricted to explicitly authorized privileged server-side administrative / migration / recovery / maintenance capabilities (§SEC42) |
| RLS | Core has `authenticated` / `anon` RLS (migrations 0002, 0022, 0023, 0027, 0031); standalone services connect with their own URL (RLS = storage defense-in-depth) | preserved; RLS is defence-in-depth, not primary authz (§SEC42) |

### M2.6 Background work, reads, realtime, observability, DR

| Area | Current | Target |
|---|---|---|
| Background work | **one** Vercel cron `/api/cron/nightly` → `processWorkItems` (close-backlog) then `processRefreshCandidates` (refresh) — bounded / fair, per-user catch-up caps, rotation on `settings.last_refresh_attempt_at`. Calls `progress-api` / `planner-api` / `exams-api` via `x-service-auth`. **This one Node cron runs what becomes Spring-owned Learning + Planner + Assessment business logic.** | per-context Spring / Node worker deployables; single-logical dispatcher; per-schedule misfire policy (§J12, §RTM16) |
| Outbox relay | Core `domain_outbox` table + claim query only — **producerless after `0051`, no relay, no backbone, no consumers**; no service has its own outbox yet | deployed relay per outbox-bearing logical DB in that DB's runtime; event backbone (product open) (§J16). **Wave 1 first pipeline = the Progress-service pilot** (`study.session.completed`, §M9.3). |
| Read models | dashboard composed by Core via a fan-out of edge-client calls; `analytics-api` (Insights) is the closest to a read model | Operational Read API & Projections (Node capability), event-fed, `LearnerHomeReadModel` (§R5) |
| Realtime | no dedicated realtime tier; `router.refresh()` model; `game-api` sessions are request/response | General Realtime Delivery (Node capability) + Realtime Game (Go) (§RT4 / §RT6) |
| Observability | `x-request-id` propagation; `traceparent` / `x-correlation-id` **declared in `contracts` but unused**; `JsonLogger` (redaction-aware); **no metrics, no tracing, no error-reporting platform, no SLOs** | one OTel-compatible model across Node / Spring / Go (§O3 / §O4) |
| DR / backup | **Repository-visible DR evidence:** `.github/workflows/nightly-backup.yml` = `pg_dump --schema=public` (excludes `auth` / `storage`), 30-day artifact + keep-alive ping. **No repository-visible PITR configuration or restore-test evidence was found** (external Supabase provider backup / PITR configuration is not visible in the repo and is not asserted here either way). | geo-independent encrypted validated RPO-compatible recoverable path + restore testing (§DP22 / §DP23) |
| Tests | Vitest (unit + integration against a real Supabase **TEST** project) + Playwright E2E; `check-core-runtime-boundaries.ts` + `architecture-boundaries.test.ts` enforce boundaries; integration suites for cron concurrency, planner cutover, import ownership, account, export/import | migration test strategy (M37) layers on top |

---

## M3. Current → Target Gap

**Ranked by architectural leverage × correctness risk (highest first):**

| # | Gap | Current | Target | Migration difficulty |
|---|---|---|---|---|
| G1 | **Two missing runtimes** | Node only | Spring (9–10 contexts) + Go (1) | **XL** — greenfield runtimes, conventions, deployment, contracts |
| G2 | **Single-user KPSS → multi-exam Preparation model** | `user_id + topic_id` keys; no Preparation; no version pinning | `preparation_id`, `ExamVersion` / `CurriculumVersion` pinning, many simultaneous Preparations | **XL** — touches every learner-state table + every learner API |
| G3 | **Learning §FTA11 model** | user+topic Progress/Mastery, topic step-ladder SR | one Spring context: Evidence + `GlobalLearnerKnowledge(user_id, concept_id)` + `GlobalSRState(user_id, concept_id)` + `PreparationProgress(preparation_id, concept/curriculum)` + optional `PreparationConceptPriority` | **XL** — data re-keying (topic→concept), SR merge, evidence provenance, GLK baseline, Spring runtime, §C5 transaction |
| G4 | **Account Lifecycle context** | `profiles` = KE role + timestamps; suspension / deletion = manual Supabase dashboard | distinct Spring context; `active` / `suspended` / `pending_deletion` / `terminated`; owner-by-owner deletion workflow | **M** — small, greenfield, but security-sensitive |
| G5 | **Concept identity + Topic↔Concept mapping** | `topic_id` used everywhere as the learner-state key; `concept` entities in KE separate | stable Knowledge-owned `concept_id`; versioned `topic → concept` mapping; global knowledge keys on `concept_id` | **L** — mapping generation + validation + governance |
| G6 | **Authoring / Delivery / Assessment split** | KE authoring in Core; no distinct Question Bank; `exams-api` = practice-result store, not an attempt engine; `content-api` serves content | Spring KE + Spring Question Bank authoring; Node Content Delivery; Spring Assessment (attempts / grading / secure artifacts) | **L–XL** — Question Bank + Assessment attempt engine are largely greenfield |
| G7 | **Event backbone** | Core `domain_outbox` table (producerless after `0051`), no relay, no consumers, no service outbox; `EventEnvelope` `correlation_id` / `causation_id` / `aggregate_version` **added in M9.2** (`EnrichedEventEnvelope`) | deployed relay per outbox-bearing logical DB + event backbone; canonical §C9 envelope; consumers. First real pipeline = the Progress-service pilot (§M9.3). | **L** — relay is a well-known pattern; backbone product open |
| G8 | **Cross-runtime contracts** | `@kpss/contracts` TS package | language-neutral IDL / schema; codegen for Node / Spring / Go | **M** — new pipeline, incremental adoption |
| G9 | **Workload identity + delegation** | `x-service-auth` shared secret; blind bearer forwarding; plain `userId` params | verifiable workload identity; bounded signed delegation; no plain `x-user-id` | **L** — staged (M30) |
| G10 | **`auth.users` FK cascade** | every learner table cascades on user delete | plain `user_id` UUID, no FK, application-managed deletion | **M** — schema change + deletion workflow (M40) |
| G11 | **Background work runtime placement** | one Node cron runs Learning + Planner + Assessment logic | per-context Spring / Node workers; single-logical dispatcher | **L** — follows the domain cutovers (M31) |
| G12 | **Operational read models** | dashboard = Core edge-client fan-out | event-fed projections; `LearnerHomeReadModel` | **M** — Wave 4, decouples later cutovers |
| G13 | **Realtime tiers** | none | General Realtime Delivery (Node) + Realtime Game (Go) | **L** (Node capability) / **XL** (Go greenfield) |
| G14 | **AI foreign-context reads** | AI reads domain state via `getProgressAiContext` / `getPlannerAiContext`-style edge endpoints; orchestration split Core ↔ `ai-api` | AI Learner-Context projection; mutations via owner Commands; retrieval from published planes | **M** — hardening, not rewrite |
| G15 | **DR posture** | repository-visible DR evidence = `pg_dump --schema=public` nightly artifact; no repo-visible PITR / restore-test evidence (external provider config not visible in repo) | geo-independent recoverable + PITR-where-supported + restore testing | **M** — infrastructure, Wave 0/1 |
| G16 | **Observability** | request IDs only; no metrics / traces / SLOs | one OTel model across runtimes | **M** — Wave 0 baseline, then per-runtime |

**Final target topology (the destination — `PLATFORM_ARCHITECTURE.md` §FTA5 /
§FTA46; unchanged by this document):**

```mermaid
flowchart TB
    C["Clients (Web · Mobile future)"] --> BFF["Next.js BFF (Node capability)"]
    C -. "realtime signals" .-> GRT["General Realtime Delivery (Node capability)"]
    C -. "direct game session" .-> GO["Realtime Game (Go)"]
    AUTH["Supabase Auth — identity authority (unchanged)"] -. "verified sub" .-> BFF & SPRING & NODE & GO
    BFF ==> READ["Operational Read API & Projections (Node capability)"]
    BFF ==> SPRING & NODE
    subgraph SPRING["Spring — transactional education/exam core (modular monolith initially)"]
      ACC["Account Lifecycle"]; PREP["Preparation"]; EC["Exam Catalog"]; CR["Curriculum Registry"]
      KE["Knowledge Engine"]; QB["Question Bank"]
      LRN["Learning (ONE §C5 context): Evidence · GlobalLearnerKnowledge · GlobalSRState · PreparationProgress · PreparationConceptPriority"]
      PLAN["Planner"]; ASSESS["Assessment"]
    end
    subgraph NODE["Node — BFF / delivery / orchestration / integration"]
      CD["Content Delivery"]; AI["AI Platform"]; SOC["Social"]; NOT["Notifications"]
      GC["Game Core"]; PREF["Preferences"]; EXT["External Integrations"]
    end
    GO ==>|"authenticated idempotent FinalizeGameSession"| GC
    SPRING & NODE ==>|"state + outbox (one local tx)"| OB["outbox (per logical DB, owning runtime)"]
    OB -->|"relay"| BUS{{"event backbone · work queue — products open"}}
    BUS -.-> READ
```

---

## M4. Migration Principles (LOCK)

These are the operating rules for **every** wave. They restate `PLATFORM_ARCHITECTURE.md`
§MIG and are non-negotiable.

1. **NO BIG BANG.** The existing application stays usable while the target is
   introduced incrementally.
2. **ONE AUTHORITATIVE WRITER AT A TIME.** Two implementations may *execute* for
   comparison; they must **never** both be authoritative writers for the same
   business truth.
3. **SHADOW ≠ AUTHORITY.** A shadow may receive events, reconstruct state, run
   domain calculations, and compare outputs. Its state is **non-authoritative
   until cutover.**
4. **CUTOVER TRANSFERS AUTHORITY** at one explicit moment: the old owner stops
   accepting authoritative mutation; the new owner becomes the authoritative
   writer. **Writer fencing (M35) is mandatory.**
5. **NO CROSS-DOMAIN DB ACCESS AS A SHORTCUT.** No `Node → Spring DB`, `Spring →
   Node DB`, `Go → Game Core DB`, `BFF → domain DB` — not even temporarily.
6. **NO DISTRIBUTED DUAL-WRITE TRANSACTION.** Never write old DB + new DB inside
   one fake application transaction. Use: authoritative write → outbox / event /
   change feed → shadow target.
7. **BACKFILL + LIVE TAIL:** source snapshot at a watermark → target backfill →
   consume source changes after the watermark → catch up → validate → cut over.
   CDC technology stays open.
8. **IDEMPOTENT MIGRATION.** Every step, batch, and replay is restartable.
9. **DATA PROVENANCE IS NEVER FABRICATED.** If current data cannot prove a
   historical event, use an explicit `MIGRATION_BASELINE` state with provenance
   — **never** invented event history.
10. **HISTORICAL TRUTH IS PRESERVED.** A completed Preparation's report is never
    retroactively rewritten to match current global state.
11. **ROLLBACK IS DESIGNED BEFORE CUTOVER**, and rollback never creates two
    active writers (M36).
12. **COMPATIBILITY WINDOWS ARE TEMPORARY** — every adapter, dual-read path, and
    legacy event has a purpose, an entry condition, an exit condition, and a
    retirement owner.
13. **MIGRATION CODE IS NOT PERMANENT ARCHITECTURE.**
14. **BUSINESS CORRECTNESS > MIGRATION SPEED.**
15. **THE PHASE 14 TARGET DOES NOT BEND.** If the current implementation
    disagrees, the current implementation migrates.

---

## M5. Current Component Inventory

`Action` legend: **KEEP** (stays as-is, boundary refactor only) · **HARDEN**
(stays Node, remove foreign authority / add contracts) · **MOVE** (authority
moves to another runtime) · **REBUILD** (target is greenfield; preserve data
only) · **SPLIT** (one current module → several target contexts) · **ADAPTER**
(temporary compatibility shim) · **RETIRE**.

| Current component / module | Current runtime | Current location | Current data | Current responsibilities | Current callers | Current deps | Current auth pattern | Current background work | Target bounded context | Migration action | Risk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Next.js Core app | Node | `src/app`, `src/actions` | — | pages, RSC, Server Actions, middleware, BFF composition, cron route, KE authoring, AI orchestration (partial) | browsers | all packages + all services | Supabase session cookie; `@kpss/service-core` verifier | hosts the Vercel cron | **BFF capability** (Node) | **KEEP** + strip KE/AI/cron responsibilities out over waves | M |
| `@kpss/contracts` | Node | `packages/contracts` | — | DTOs, `EVENT_TYPES`, `EventEnvelope`, trace header constants | Core + all services + edge clients | — | — | — | cross-runtime contract layer | **ADAPTER** → generate from neutral IDL (M9); keep TS as a generated Node target | M |
| `@kpss/service-core` | Node | `packages/service-core` | — | HTTP server, JWKS verify, logging, resilience, `x-service-auth` | all services | — | `x-service-auth` | — | Node shared lib | **KEEP** (Node); replace `service-auth` with workload identity (M30) | M |
| `@kpss/curriculum` | Node | `packages/curriculum` | `CANONICAL_TOPICS` static data | KPSS subject/topic canonical data + lookups | Core, `progress-api`, seed | — | — | — | Curriculum Registry seed | **REBUILD** into `CurriculumVersion` (Wave 3); keep as import source | M |
| `@kpss/planner-program` | Node | `packages/planner-program` | program templates | KPSS study-program generation | `planner-api` | `@kpss/curriculum` | — | — | Planner domain logic | **MOVE** to Spring Planner (Wave 8) | L |
| Core KE (`src/services/knowledge-engine`, `src/repositories/knowledge-engine`) | Node | Core | KE tables in Core schema `public` (concept / block / page / edge / fact-node / glossary / governance / review / validation) *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)* | full authoring graph + RACI governance + review workflow + validation gates + publication | Core Server Actions only (no reader outside KE; `content-api` does not read it) *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)* | `profiles.ke_role` | Supabase session + `ke_role` DB check | — | **Knowledge Engine / Authoring** (Spring) | **MOVE** (Wave 5) via strangler; **REBUILD** publication to emit immutable `ContentVersion` | XL |
| Core AI (`src/application/ai/`) | Node | Core | — | AI orchestration, model routing (NVIDIA NIM), prompts, context assembly, `getAiContext` fan-out | Core `AskTutor` route | `ai-api` (persistence), `progress-api` / `planner-api` (context) | forwarded bearer | — | **AI Platform** (Node) | **HARDEN** — consolidate into `ai-api`; replace context fan-out with AI Learner-Context projection; retrieval from published planes (Wave 10) | M |
| `progress-api` | Node | `services/progress-api` | `user_topic_progress`, `sr_items`, `sr_reviews`, `study_sessions`, `wrong_answers` (own DB) | topic progress, mastery calc, step-ladder SR, study sessions, wrong answers, AI context slices, cron mastery/SR/insight inputs | Core edge client, cron | `@kpss/contracts`, `@kpss/service-core` | `x-service-auth` + forwarded bearer + `userId` param on internal | cron-driven mastery / SR maintenance | **Learning** (Spring, one §C5 context) | **MOVE** authority to Spring (Wave 7); `progress-api` → read-only adapter → RETIRE | **XL** |
| `planner-api` | Node | `services/planner-api` | `program_days`, `tasks` (own DB) | study plans, program days, tasks, carryover, day sealing | Core edge client, cron | `@kpss/planner-program`, `@kpss/curriculum` | `x-service-auth` + bearer + `userId` | cron day-close, reconcile | **Planner** (Spring) | **MOVE** authority to Spring (Wave 8) → RETIRE | L |
| `exams-api` | Node | `services/exams-api` | `exams` (`id` UUID PK, no `auth.users` FK), `exam_subject_results`, `exam_topic_results`, `exams_stream` (own DB) | user-entered practice-exam results, net calculator, per-subject/topic breakdown, internal baseline/trend/ai-context/snapshot/export routes (`C8`) | Core (`denemeler`, dashboard, import/export, account deletion), `analytics-api`, `read-api`, AI, cron (`systemGetTrendInputs` -> `getCronTrendInputs`) | `@kpss/contracts` | `x-service-auth` + bearer | cron trend inputs | **Assessment / Exams** (Spring) — *historical data*; **Exam Catalog** — *net/scoring config* | **REBUILD** Assessment attempt engine (Wave 9, local `DEV_READY(9)` off by default, non-authoritative); **MIGRATE** historical denemeler as `MIGRATION_BASELINE`; **MOVE** scoring config to Exam Catalog (`V022`, local) | XL |
| `settings-api` | Node | `services/settings-api` | preferences + `public.settings_refresh_schedule` (`DEV_READY(11)` local only, own DB) | user / product settings; scheduler markers split out (`W11-P`), `D5` dispatcher open, `W11-HUM-C7` open | Core edge client, cron | `@kpss/contracts` | `x-service-auth` + bearer | cron rotation source | **Preferences / Settings** (Node) | **KEEP** + **HARDEN** (`DEV_READY(11)` local only; `D5` dispatcher / `W11-HUM-C7` open) | S |
| `analytics-api` | Node | `services/analytics-api` | Insights / derived metrics (own DB) | derived reporting, insight computation | Core edge client, cron | `@kpss/contracts` | `x-service-auth` + bearer | cron insight computation | **Analytics / Read API & Operational Projections** (Node capability) + **Analytical Data Platform** (engine open) | **SPLIT** — operational projections (Wave 4) vs analytical platform (later); **HARDEN** to event-fed | M |
| `social-api` | Node | `services/social-api` | profiles-as-social, posts, comments, `social_moderators`, `social_reports`, `social_moderation_actions`, `social_outbox` (`DEV_READY(11)` local only, own DB) | social graph, feed, Social-owned moderation + `notification.created` outbox/relay (off by default); bearer-only inbound | Core edge client | `@kpss/contracts` | bearer-only inbound (C1) | fan-out / moderation | **Social** (Node) | **KEEP** + **HARDEN** — Social builds/owns its own moderation authz (no central authz table; `DEV_READY(11)` local only) | S |
| `ai-api` | Node | `services/ai-api` | conversation / message / usage / rate-limit (own DB) | AI persistence, provider rate-limit state | Core AI orchestration | `@kpss/contracts` | `x-service-auth` + bearer | — | **AI Platform** (Node) | **KEEP** + absorb orchestration from Core (Wave 10) | M |
| `content-api` | Node | `services/content-api` | *(no DB, no DB-URL env: serves immutable generations baked from `@kpss/study-content` + one-shot materializer; published-plane contract formalized in `W11-CD`, `/notlar` filesystem path fenced [`W11-OWN-6`])* *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2; `WAVE11_CLOSURE.md`)* | public catalog / subjects / topic-outline routes; service-authenticated `POST /v1/internal/game/question-sets` returning answer material to `game-api` | Next BFF (`src/app/(app)/oyun/catalog.ts`), `game-api` (server-side only) | `@kpss/study-content`, `@kpss/contracts`, `@kpss/service-core` | public routes unauthenticated; `x-service-auth` on the `internal-game` route only | — | **Content Delivery** (Node) | **KEEP** + **HARDEN** — published-plane contract (`DEV_READY(11)` local only); `/notlar` Core path fenced (`W11-OWN-6`) | M |
| `game-api` | Node | `services/game-api` | `game_sessions`, `game_answers`, `game_results`, `game_session_finalizations`, `game_outbox` (`DEV_READY(11)` local only, own DB) | `hizli-tur` single-player quiz rounds (C3), transactional versioned finish, idempotent `FinalizeGameSession` command + `game.session.completed` relay (off by default); bearer inbound, service-auth outbound only to `content-api` (C1) | Core / clients, `content-api` | `@kpss/contracts` | bearer inbound; outbound service-auth to `content-api` (C1); `x-service-auth` on off-by-default internal finalize command | — | **Game Core** (Node) | **KEEP** + **HARDEN** — `FinalizeGameSession` contract & outbox built locally (`DEV_READY(11)` off by default) | M |
| `notifications-api` *(Wave 11 local greenfield)* | Node | `services/notifications-api` | `notification_records`, `notification_deliveries`, `notification_dead_letters`, `backbone_consumer_cursor`, `backbone_consumer_incidents` (`DEV_READY(11)` local only, off by default, own DB) | durable notification record, per-channel mock-push/mock-email workers, `platform_event_backbone` consumer (`notification.created`); `social_notifications` inbox stays in `social-api` (`W11-OWN-1`) | `platform_event_backbone` consumer + worker only (no user HTTP route) | `@kpss/contracts`, `@kpss/service-core` | internal consumer / worker only (all flags off by default) | DLQ + bounded retry | **Notifications** (Node) | **BUILD** locally in Wave 11 (`DEV_READY(11)` local only, off by default); real providers deferred (§4H) | S |
| `profiles` table + `ke_role` | Node | Core | `profiles` (`user_id` PK, cascade FK, `ke_role`) | KE role assignment, profile timestamps | Core KE governance | `auth.users` FK | RLS + `ke_role` check | — | **Account Lifecycle** (Spring) — *account standing*; **Knowledge Engine** — *`ke_role` grant* | **REBUILD** — Account Lifecycle greenfield; `ke_role` → KE-owned reviewer/publisher grant (Wave 2 + Wave 5) | M |
| `subjects` / `topics` | Node | Core | KPSS taxonomy | curriculum reference data; `exam_question_count` on subject | everything learner-facing | — | RLS read | — | **Curriculum Registry** (subject/topic tree) + **Exam Catalog** (`exam_question_count` → `ExamVersion`) | **REBUILD** into versioned `CurriculumVersion` / `ExamVersion` (Wave 3); keep as import source | L |
| `domain_outbox` (Core) + claim query | Node | Core | `domain_outbox` | transactional-outbox **table** — **producerless after `0051`** (its trigger source tables were dropped), no relay | *(no live writer)* | *(triggers dropped with their source tables in `0051`)* | — | claim query (`FOR UPDATE SKIP LOCKED`), no publish | outbox **pattern** (per logical DB) | **KEEP** the pattern; **BUILD** the first real relay + backbone on the **Progress service DB** (`study.session.completed`, Wave 1, §M9.3). Retire the producerless Core table under M27. | L |
| Vercel cron `/api/cron/nightly` | Node | Core | reads/writes via services | close-backlog + refresh, bounded/fair, per-user caps, rotation | Vercel Cron scheduler | `progress-api`, `planner-api`, `exams-api`, `settings-api` | `CRON_SECRET` bearer + `x-service-auth` downstream | **is** the background-work tier | single-logical dispatcher + per-context Spring / Node workers | **SPLIT** by target owner (M31); one Node cron never permanently runs Spring business logic | L |
| `src/lib/api-edge/*-client.ts` | Node | Core | — | typed HTTP clients to the 9 services, timeout + trace + auth forwarding | Core Server Actions | `@kpss/contracts` | `x-service-auth` + forwarded bearer + `x-user-id` (some) | — | BFF → domain contract calls | **HARDEN** — replace `x-service-auth` + blind forwarding with workload identity + bounded delegation (M30); keep as the BFF's contract-call layer | M |
| `check-core-runtime-boundaries.ts` + `architecture-boundaries.test.ts` | Node | `scripts/`, `src/test/` | `DOMAIN_DEFINITIONS`, residual inventory | machine-readable cutover governance | CI | — | — | — | migration-governance tooling | **KEEP + EXTEND** — add Spring / Go domains, `MigrationState` per context (M8); **RETIRE** entries as contexts seal | S |
| `.github/workflows/nightly-backup.yml` | CI | `.github/workflows` | `pg_dump --schema=public` | Hobby-era backup backstop | GitHub Actions | — | — | nightly | DR capability | **REBUILD** — geo-independent recoverable + PITR + restore test (Wave 0/1) | M |

---

## M6. Current Database Inventory

`Migration type`: **A** identity/reference mapping · **B** immutable/versioned
authoring data · **C** current mutable aggregate state · **D** append-only
evidence/history · **E** derived/rebuildable projection · **F** security-sensitive
secret/credential · **G** active ephemeral realtime state (M12).

| Current table | Current writer(s) | Current reader(s) | Cross-domain FK | RLS | Target owner | Target logical DB | Migration type | Backfill? | Historical risk | Cutover risk |
|---|---|---|---|---|---|---|---|---|---|---|
| `auth.users` | Supabase Auth | everything (FK) | — | managed | **Supabase Auth** (unchanged) | external | A | no | none | none |
| `profiles` | Core | Core KE governance | **FK → `auth.users` cascade** | yes | Account Lifecycle (standing) + KE (`ke_role`) | Account Lifecycle DB / Authoring plane | A + C | **authorized Auth admin enumeration → baseline standing rows** (M12) | low (rebuild) | low |
| `subjects` | Core seed / KE | all learner code | — | read | Curriculum Registry + Exam Catalog | Catalog DB | A + B | reference import | **medium** — `exam_question_count` semantics move to `ExamVersion` | medium |
| `topics` | Core seed / KE | all learner code | FK → `subjects` | read | Curriculum Registry | Catalog DB | A + B | reference import + **`topic → concept` mapping generation** | **high** — mapping errors corrupt Learning keys | medium |
| Core KE tables, schema `public` (concept, block, page, edge, fact_node, glossary, governance, review, validation, learning_objective) *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)* | Core KE | Core KE only (`content-api` does not read them) | internal FKs | yes (stage 1) | Knowledge Engine / Authoring | Authoring plane | B | full authoring migration + **immutable `ContentVersion` generation** | **high** — silent mutation of question/content identity | high |
| `workbook_cards` | Core | Core / clients | — | read | Content Delivery / Knowledge Engine | Authoring plane / published | B | content migration | medium | low |
| `user_topic_progress` | `progress-api` | `progress-api`, cron, Core, `social-api` (provenance) | FK → `auth.users` cascade, FK → `topics` | service DB | **Learning** (Spring) | Learning DB | C | **snapshot → `MIGRATION_BASELINE` GLK + PreparationProgress** | **high** — historical Preparation reports | **high** |
| `study_sessions` | `progress-api` | `progress-api`, cron, analytics, Core, `social-api` | FK → `auth.users` cascade, FK → `subjects` / `topics` | service DB | **Learning** (Spring — Evidence) | Learning DB | D | **evidence stream backfill with provenance** | **medium** — becomes historical evidence; must not be re-emitted as new | high |
| `wrong_answers` | `progress-api` | `progress-api`, `sr_items`, Core, `social-api` | FK → `auth.users` cascade, FK → `subjects` / `topics`; `exam_id` soft ref | service DB | **Learning** (Spring — Evidence / mistake records) | Learning DB | C + D | migrate records + link to concept | medium | high |
| `sr_items` | `progress-api` | `progress-api`, cron, Core | FK → `auth.users` cascade, FK → `topics`, `wrong_answer_id` unique | service DB | **Learning** (Spring — `GlobalSRState`) | Learning DB | C | **topic-SR → `GlobalSRState(user_id, concept_id)` with a deterministic merge policy (M20)** | **high** — two topic items → one concept: forgetting-state merge | **high** |
| `sr_reviews` | `progress-api` | `progress-api` | FK → `sr_items` | service DB | **Learning** (Spring — SR review evidence) | Learning DB | D | evidence backfill with `preparation_id` provenance = migrated Preparation | medium | high |
| `program_days` | `planner-api` | `planner-api`, cron, Core, `read-api`, AI, export/import, dashboard *(C5, `WAVE8_EXECUTION_BRIEF.md`)* | FK → `auth.users` cascade *(none on `planner-api` TEXT keys; C5)* | service DB | **Planner** (Spring) | Planner DB | C + D (sealed days) | active plan → mirror (`planner_program_day`, `V020`); sealed days → `planner_sealed_day` (local `DEV_READY(8)` off by default; `W8-EXT-PROD-BACKFILL`) | medium | high |
| `tasks` | `planner-api` | `planner-api`, cron, Core, `read-api`, AI, export/import, dashboard *(C5)* | FK → `auth.users` cascade *(none on `planner-api` TEXT keys; C5)*; soft `program_day_id`/`carried_from_task_id` | service DB | **Planner** (Spring) | Planner DB | C | active task state mirror (`planner_task`, `V020`); carryover/rest-day ledger parity (`W8-D`/`K`); `W8-EXT-PROD-BACKFILL` | medium | high |
| `exams` / `exam_subject_results` / `exam_topic_results` | `exams-api` | `exams-api`, cron, Core, `analytics-api`, `read-api`, AI, `platform-assessment` (local `DEV_READY(9)` baseline client, off by default; C8) | no `auth.users` FK (`exams-api` own DB; C1); `UNIQUE(id, user_id)` | service DB | **Assessment** (historical) + **Exam Catalog** (scoring config `V022`) | Assessment DB / Catalog DB | D + B | historical denemeler -> `MIGRATION_BASELINE` results (`id = exams.id`, local `W9-H` proven; production backfill deferred to `W9-EXT-PROD-HISTORICAL-BACKFILL`); **no fabricated attempts/answers** | **high** — historical trend inputs | medium |
| `ai_coach_*` (in `ai-api` DB) | `ai-api` | `ai-api`, Core AI | own DB | service DB | **AI Platform** (Node) | AI ctx DB | D | conversation history migrate (already own DB) | low | low |
| `social_*` (in `social-api` DB; `+ social_moderators, social_reports, social_moderation_actions, social_outbox`, W11 local) | `social-api` | `social-api`, Core | own DB | service DB | **Social** (Node) | Social ctx DB | C + D | already own DB; Social-owned moderation & outbox added locally (`DEV_READY(11)`) | low | low |
| Settings tables (`settings-api` DB; `+ public.settings_refresh_schedule`, W11 local) | `settings-api` | `settings-api`, cron, Core | own DB | service DB | **Preferences** (Node) | Preferences ctx DB | C | already own DB; scheduler state split (`W11-P`), `D5` / `W11-HUM-C7` open (`DEV_READY(11)` PARTIAL on E6) | low | low |
| Insights tables (`analytics-api` DB) | `analytics-api` | `analytics-api`, Core | own DB | service DB | Read API projections + Analytical Data Platform | operational read store / analytical store | E | **rebuild from canonical sources where possible**; retain non-reconstructable analytical history | low | low |
| `game_*` (in `game-api` DB; `+ game_session_finalizations, game_outbox`, W11 local) | `game-api` | `game-api`, Core, clients | own DB | service DB | **Game Core** (Node) | Game Core ctx DB | C + D | already own DB; idempotent `FinalizeGameSession` + outbox built locally (`DEV_READY(11)`, off by default) | low | low |
| `notifications_*` (`notification_records`, `notification_deliveries`, `notification_dead_letters`, `backbone_consumer_cursor`, `backbone_consumer_incidents`, W11 local) | `notifications-api` | `notifications-api` | own DB | service DB | **Notifications** (Node) | Notifications ctx DB | C + D | greenfield local service DB (`DEV_READY(11)`, off by default; `social_notifications` stays in Social `W11-OWN-1`) | low | low |
| `domain_outbox` (Core, producerless after `0051`) | *(no live writer)* | claim query | *(triggers dropped in `0051`)* | — | outbox pattern (per logical DB) — first live instance = **Progress service DB** | each owning DB | E (transport) | not migrated — **relay pattern built on the Progress pilot** (§M9.3); Core table retired under M27 | none | none |
| `write_rate_limits` | Core | Core | — | yes | Security / rate-limit capability | Security capability store | C | operational; not authoritative business truth | none | none |
| External integration credentials | *(none material yet — future External Integrations)* | — | — | — | External Integrations (Node) | Integration ctx DB | **F** | secure owner transfer + rotation (M39) when the context is populated | none | none |

**Flagged concentrations of risk:**

- **`auth.users` FK cascade on every learner table** (G10) — a raw Supabase Auth
  delete today cascades and destroys learner data with no workflow. Target: no
  FK, no cascade, owner-by-owner deletion (M40).
- **Learner state keyed by `topic_id`, not `concept_id`, not `preparation_id`**
  — the single largest re-keying job (G2 + G3 + G5).
- **`sr_items` topic-scoped ladder → global concept forgetting state** — the
  merge policy (M20) is a domain decision that must be validated before that
  migration step; it must **not** casually duplicate forgetting state.
- **`exams` = practice-result store, not an attempt engine** — Assessment is
  mostly greenfield; historical denemeler must be preserved as an explicit
  imported baseline, not reconstructed as fake attempts.
- **The Core KE tables (schema `public`)** — moving authoring to Spring must not silently
  change question/content identity or break `content-api` learner serving (which today
  serves the compiled `@kpss/study-content`, not KE output; fact corrected 2026-11-13, W5-O).
- **`service_role` used in Core migrations + cron** — the target removes
  `service_role` from all normal application / runtime paths and restricts it to
  explicitly authorized privileged server-side administrative / migration /
  recovery / maintenance capabilities; cron becomes workload-identity-
  authenticated (M30).

---

## M7. Target Dependency Graph

**A context cannot cut over until its prerequisites have cut over (or provide a
stable contract).**

```mermaid
flowchart TD
    W0["Wave 0 — Safety baseline"] --> W1["Wave 1 — Cross-runtime foundations<br/>(neutral contracts · workload identity seam · outbox relay · event envelope · Spring/Go conventions)"]
    W1 --> W2["Wave 2 — Account Lifecycle (Spring pilot)"]
    W1 --> W3["Wave 3 — Exam Catalog + Curriculum Registry + Preparation"]
    W3 --> W4["Wave 4 — Read / projection decoupling"]
    W3 --> W5["Wave 5 — Knowledge Engine + Question Bank authoring<br/>(bootstrap/shadow may start before W6 completes)"]
    W5 --> W6["Wave 6 — Publication / Content Delivery boundary"]
    W6 -.->|"serving-readiness gate BLOCKS the W5 authoring-authority cutover"| W5
    W3 --> W7["Wave 7 — Learning (§C5)"]
    W2 -.-> W7
    W5 -.-> W7
    W6 -.-> W7
    W4 -.-> W7
    W7 --> W8["Wave 8 — Planner"]
    W6 --> W9["Wave 9 — Assessment"]
    W7 -.-> W9
    W5 --> W9
    W7 --> W10["Wave 10 — AI boundary hardening"]
    W8 --> W10
    W9 --> W10
    W2 --> W11["Wave 11 — Node domain ownership cleanup<br/>(Content Delivery · Social · Notifications · Game Core · Preferences · External Integrations)"]
    W11 --> W12["Wave 12 — Realtime Game (Go, greenfield)"]
    W11 --> W13["Wave 13 — Legacy retirement + enforcement"]
    W12 --> W13
    W10 --> W13
```

**Hard dependencies (verified against the repo):**

| Dependent | Depends on | Why (repo evidence) |
|---|---|---|
| Preparation | Exam Catalog + Curriculum Registry | Preparation pins `exam_version_id` + `curriculum_version_id`; current `subjects` / `topics` must become versioned first |
| Learning | Preparation + Concept model + event envelope | Target Learning keys on `preparation_id` + `concept_id`; current keys on `topic_id`; needs the §C9 envelope + relay for `learning.*` facts |
| Planner | Learning event contracts + Preparation | current cron reconciles Planner from Learning; carryover keys on Preparation |
| Assessment | Question Bank publication + secure-artifact plane + Preparation (`W7` Learning edge stays soft; Learning fold carved out of `DEV_READY(9)`, `D-W9-3`) | attempts pin `question_version_id`; Spring Assessment (`platform-assessment`, `V021`) + pinning + Exam Catalog scoring (`V022`) built locally (`DEV_READY(9)`, off by default); **`exams-api` today has no attempt engine (`LEGACY_AUTHORITY`)** |
| **Wave 5 authoring-*authority cutover*** | **Wave 6 serving-readiness gate** | W5 bootstrap / shadow / backfill / publication-parity work MAY begin before W6 completes, but the authoring authority must not transfer until W6 provides: an immutable published-version contract, delivery-ready materialization, Content Delivery serving **without a live authoring DB**, the Assessment secure-artifact path where required, continued serving of already-ready learner content during an authoring outage, and validated publication output parity. **W5 and W6 are not reordered.** |
| AI hardening | stable owner contracts (Learning / Planner / Assessment / published planes) | current AI reads domain state via `getAiContext` edge endpoints; target = projection + owner Queries |
| Go Realtime Game | Game Core `FinalizeGameSession` idempotent contract | Go must issue a directed idempotent finalize command; the contract must be stable before Go is authoritative |
| Everything Spring | Wave 1 Spring conventions + neutral contracts + relay | no Spring exists; conventions + contract codegen must precede the first Spring context |
| Read decoupling (Wave 4) | Preparation identity + event relay | projections are `preparation_id`-scoped and event-fed |

---

## M8. Migration State Machine

**Every bounded context (and every large dataset) carries an explicit migration
state.** No ambiguous "half migrated."

```mermaid
stateDiagram-v2
    [*] --> LEGACY_AUTHORITY
    LEGACY_AUTHORITY --> TARGET_BOOTSTRAPPING: target provisioned, contract prepared
    TARGET_BOOTSTRAPPING --> BACKFILLING: snapshot at watermark
    BACKFILLING --> SHADOWING: backfill complete, tail attached
    SHADOWING --> READY_FOR_CUTOVER: comparison window clean, gates green
    READY_FOR_CUTOVER --> TARGET_AUTHORITY: authority cutover + old writer fenced
    TARGET_AUTHORITY --> STABILIZING: cutover done
    STABILIZING --> LEGACY_READ_ONLY: stabilization window passed
    LEGACY_READ_ONLY --> LEGACY_RETIRED: all consumers migrated, adapters removed
    LEGACY_RETIRED --> [*]

    SHADOWING --> BACKFILLING: reconciliation mismatch → re-backfill
    READY_FOR_CUTOVER --> SHADOWING: gate failed → back to shadow
    STABILIZING --> READY_FOR_CUTOVER: rollback within decision window (traffic fallback only, M36)
```

| State | Old owner | New owner | Writes go to | Reads go to | Notes |
|---|---|---|---|---|---|
| `LEGACY_AUTHORITY` | authoritative | — | old | old | current steady state |
| `TARGET_BOOTSTRAPPING` | authoritative | provisioned, non-authoritative | old | old | target exists, contracts drafted |
| `BACKFILLING` | authoritative | non-authoritative | old | old | snapshot + batch load, restartable |
| `SHADOWING` | authoritative | non-authoritative, **live-tailing** | old | old (comparison logs from target) | target applies equivalent domain ops; compare |
| `READY_FOR_CUTOVER` | authoritative | non-authoritative, caught up | old | old | all cutover gates (M34) green |
| `TARGET_AUTHORITY` | **fenced** (no writes) | authoritative | **new** | new (old may temporarily proxy) | writer fencing confirmed (M35) |
| `STABILIZING` | fenced | authoritative | new | new | monitoring window; rollback = traffic fallback only |
| `LEGACY_READ_ONLY` | read-only adapter | authoritative | new | new; old serves historical reads via adapter | |
| `LEGACY_RETIRED` | removed | authoritative | new | new | adapter + tables + credentials removed |

`scripts/check-core-runtime-boundaries.ts` is **extended** to carry this state
per context (replacing the current 3-value `DomainCutoverStatus`), so CI enforces
"no cross-context DB access" and "no legacy authority write path after
`TARGET_AUTHORITY`."

**Generic old-authority → shadow-target pattern (every context):**

```mermaid
flowchart LR
    CL["client → BFF"] --> OLD["OLD OWNER (LEGACY_AUTHORITY) — accepts the authoritative mutation, commits, writes an outbox fact"]
    OLD --> RLY["outbox relay → event backbone"]
    RLY --> SH["NEW TARGET (SHADOWING) — consumes the fact, applies the equivalent domain operation, NON-AUTHORITATIVE"]
    SH --> CMP["comparison harness: target state vs old-owner state (checksums, canonical hashes, invariants — M33)"]
    CMP --> DEC{"mismatch?"}
    DEC -->|"yes"| FIX["investigate → fix mapping / policy / domain op → re-backfill the affected slice"]
    DEC -->|"clean, sustained window"| GATE["cutover gates (M34)"]
    OLD -. "clients NEVER write authoritatively to both · no distributed dual-write transaction" .- SH
```

---

### M8.1 Execution governance gates — `DEV_READY` and `EXTERNAL_CERTIFIED`

**These are execution-governance gates, NOT M8 states.** The M8 authority
lifecycle above
(`LEGACY_AUTHORITY → TARGET_BOOTSTRAPPING → BACKFILLING → SHADOWING →
READY_FOR_CUTOVER → TARGET_AUTHORITY → STABILIZING → LEGACY_READ_ONLY →
LEGACY_RETIRED`, with the unchanged backward transitions) is untouched.
`DEV_READY` and `EXTERNAL_CERTIFIED` are **not** inserted into that machine and
are **not** new `MigrationState` values in `check-core-runtime-boundaries.ts`.
They are a separate qualification layer that governs *when local implementation
of a later wave may begin* versus *when a production authority move is allowed*.

**Context.** The user cannot spend on infrastructure for approximately two
months, so the migration proceeds as **zero-cost local development** while the
Final Target Architecture (`PLATFORM_ARCHITECTURE.md`, Phases 1–14) stays
**CLOSED and unchanged**. This supersedes the previous implicit execution rule
*"Wave N+1 cannot begin until all external evidence for Wave N is closed"*. It
does **not** supersede or weaken the target, and it does **not** relax any
production-cutover safety requirement.

#### `DEV_READY(N)`

A **zero-cost / local / hermetic** qualification gate proving that Wave N's
implementation is suitable for continued development.

**Allowed evidence may include:** local Docker PostgreSQL; PostgreSQL 17 local
targets where configured; PGlite; local Node / Spring / Go service processes;
deterministic fixtures; unit / integration tests; contract tests; local
Playwright; local shadow execution; local reconciliation; local outbox / event-
loop validation; local RED instrumentation validation; local backup / restore
drills; provider-neutral env / config contracts; local security / boundary
tests.

**`DEV_READY` MAY authorize:**

- local implementation of the next wave;
- local migration tests;
- local data transforms / backfills against disposable / local data;
- non-authoritative local shadow execution;
- creation of provider-neutral infrastructure definitions / configuration.

**`DEV_READY` MUST NOT authorize:**

- production deployment authority;
- production writer transition;
- `TARGET_AUTHORITY`;
- legacy writer fencing in production;
- destructive production migration;
- production traffic authority transfer;
- legacy retirement;
- representation of local artifacts as external evidence.

#### `EXTERNAL_CERTIFIED(N)`

The real **external / cloud / provider / CI** operational qualification gate.

**Evidence may include, where applicable:** hosted CI execution; provider
PostgreSQL backup artifacts; real external safe scratch restores; deployed
staging telemetry; bounded production-readonly RED observation; external
provider operational evidence; externally deployed contract / runtime
verification.

**`EXTERNAL_CERTIFIED` is required BEFORE:** `TARGET_AUTHORITY`; production
writer fencing; production authority transfer; dependent legacy retirement;
destructive removal of legacy production state; the final production cutover for
that context.

#### Wave progression rule

For Wave N:

- **`DEV_READY(N) = PASS` MAY permit `LOCAL_IMPLEMENTATION(N+1)`**, provided:
  - there is no hard external dependency that makes N+1 unsafe;
  - N+1 stays local / development / non-authoritative;
  - all canonical architectural prerequisites for N+1 (the §M7 dependency graph,
    the wave's prerequisite table, §MIG invariants) are otherwise satisfied.
- **`EXTERNAL_CERTIFIED(N)` MAY remain `DEFERRED`** while later-wave *local*
  implementation proceeds. Deferred external gates are tracked in
  `docs/architecture/DEFERRED_EXTERNAL_GATES.md`.
- **A production cutover for any context is forbidden if any external gate on
  which that cutover depends remains non-certified.** `DEV_READY` never
  substitutes for `EXTERNAL_CERTIFIED` at a cutover.

#### Hard invariants — unchanged by the dual-gate model

The dual-gate model does **not** weaken any of: exactly one authoritative
writer; mandatory writer fencing (§M35); shadow ≠ authority; no cross-domain DB
access; no distributed 2PC / dual-write; transactional outbox + at-least-once +
idempotency; reconciliation before authority (§M33); the
snapshot → watermark → backfill → live tail → catch-up → reconciliation →
cutover sequence; `pending_deletion` / `deleted` anti-resurrection (§M40);
`MIGRATION_BASELINE` for missing history; the bounded rollback window (§M36);
migration credential revocation (§M39); no fabricated external evidence.

---

## M9. Cross-Runtime Foundations (Wave 1 detail)

### M9.1 Language-neutral contracts

- **Objective:** a canonical contract representation that Node, Spring, and Go
  can each generate types from.
- **Current:** `@kpss/contracts` is a TypeScript package. This is fine **for
  Node** and stays as a *generated Node target*, not the source of truth.
- **Approach:** pick a neutral schema/IDL (JSON Schema / Protobuf / OpenAPI /
  AsyncAPI — was product open; **M42 RESOLVED → JSON Schema, Draft 2020-12**,
  canonical source in `contracts/schema/`). Define events and command/query
  contracts there. Generate: TS types (Node), Java/Kotlin types (Spring), Go
  types.
- **When mandatory:** **before the first Spring context ships a contract another
  runtime consumes** — i.e. before Wave 2 completes. Node-internal contracts may
  migrate to generated form lazily during Wave 11.
- **Compatibility:** during the transition, a Node service may consume both the
  hand-written `@kpss/contracts` type and the generated type; a small adapter
  asserts they are structurally equal (contract test).

### M9.2 Event envelope normalization

Add to the canonical `EventEnvelope` (§C9), **compatibly**:

| Field | Current | Add |
|---|---|---|
| `event_id` | `eventId` ✓ | — |
| `event_type` | `type` ✓ | — |
| `event_version` | `version` ✓ | rename semantics to "contract version" |
| `occurred_at` | `occurredAt` ✓ | — |
| `producer` | `producer` ✓ | — |
| `aggregate_type` | `aggregateType` (in `domain_outbox`) | promote to envelope |
| `aggregate_id` | `aggregateId` (in `domain_outbox`) | promote to envelope |
| `aggregate_version` / `stream_sequence` | **missing** | **add**, producer-assigned, for ordered streams |
| `correlation_id` | **missing** (`traceId` only) | **add** — root-operation lineage |
| `causation_id` | **missing** | **add** — immediate causal parent |
| trace context | `traceparent` declared, unused | **wire** W3C trace context |

**Migration technique:** producers emit the enriched envelope; consumers are
**tolerant readers**; a compatibility adapter fills `correlation_id` =
`traceId` and `causation_id` = null for any legacy event during the deprecation
window. No single deployment rewrites all events.

### M9.3 Outbox relay

**Current reality (reconciled with migration `0051`).** Migration `0043` created
the Core `domain_outbox` table plus `SECURITY DEFINER` trigger producers on
legacy Core domain tables (`social_posts`, `social_post_likes`,
`social_post_comments`, `social_follows`, `study_sessions`, and — via `0046` —
`social_reports`). Migration `0051` (`PRELAUNCH-CORE-PHYSICAL-CLEANUP`) later
physically **dropped every one of those source tables** as the Social and
Progress domains sealed into their own service databases, so those triggers no
longer exist and **no live authoritative producer feeds the Core `domain_outbox`
today**. The table itself is still physically present (`ACTIVE_RESIDUAL` in
`check-core-runtime-boundaries.ts`), holding at most pre-`0051` history —
see *Core `domain_outbox` status* below. It is therefore **not** the M9.3 pilot
source, and it **must not** be re-fed by reintroducing extracted-domain writes
into Core (that would break service ownership and the sealed-domain migration).

- **Gap:** there is no real event pipeline anywhere — no relay, no backbone, no
  consumer. **This is a hard Wave 1 prerequisite; the presence of a
  `domain_outbox` table is not event-driven architecture.**
- **M9.3 first real pipeline — the Progress-service pilot.** Build the first
  live pipeline around the **one canonical domain event that exists today**:

  | Aspect | Decision |
  |---|---|
  | Source logical DB | **Progress service DB** (`PROGRESS_DATABASE_URL`) |
  | Source runtime | **Node / TypeScript** |
  | Source authoritative mutation | `progress-api` `study_sessions` insert (`postgres-progress-repository.ts :: createStudySession`) |
  | First canonical event | **`study.session.completed` v2** (`contracts/schema/events/study-session-completed.v2.json`) |
  | Pipeline | Progress study-session transaction → **Progress-owned transactional outbox** (same local tx) → **Node relay owned by the Progress DB / runtime** → backbone-neutral transport abstraction → **zero-cost local persistent backbone** for `DEV_READY` → **Wave-1 logging / smoke consumer** → **observable relay-lag signal** |

  This is the first live proof of the reusable per-logical-DB outbox / relay
  pattern.

  **One event type, two contract majors.** There is a single semantic
  `eventType` — `study.session.completed` — with two contract MAJOR versions:
  **v1** (`study-session-completed.v1.json`, `producer: kpss-core`,
  `source: migration 0043 :: trg_study_sessions_outbox_insert`, payload
  subject/topic ids as UUIDs, `topicId` nullable) is retained UNCHANGED as
  historical evidence for the pre-`0051` Core `domain_outbox` trigger and the
  M9.1/M9.2 compatibility corpus; **v2**
  (`study-session-completed.v2.json`, `producer: kpss-progress-api`,
  `source: postgres-progress-repository.ts :: createStudySession`, payload
  subject/topic ids as canonical `@kpss/curriculum` string keys per
  `CURRICULUM-IDENTITY-NORMALIZE-A`, `topicId` **required non-null**, strict
  enriched envelope) is the contract the M9.3 Progress pilot actually emits.
  The major bump was required because the payload identity domain and the
  producer authority both changed in a breaking way (`contracts/VERSIONING.md`).
  v2 is **contract governance only** so far — the Progress outbox table, the
  relay, the backbone and the consumer below are still to be built.
- **Semantics (unchanged, §J16):** continuous drain, bounded claim
  (`FOR UPDATE SKIP LOCKED` is the acceptable current pattern),
  publish-before-mark, at-least-once, observable lag, separated pruning.
  No fabricated lineage or ordering history (§MIG); at-least-once, not
  exactly-once, and no 2PC.
- **Backbone:** product open (§J30). A local Postgres-backed queue is a credible
  incremental first implementation and is a valid `DEV_READY` backbone; the
  target semantics stay backbone-neutral. A hosted backbone / provider
  certification is `EXTERNAL_CERTIFIED` work and remains deferred.
- **General rule after the pilot (unchanged target, §J16 / §J4):** every
  outbox-bearing logical DB owns its **own** outbox, and every relay runs in the
  runtime that owns that logical DB (Node-owned DB → Node relay; a future
  Spring-owned DB → Spring relay). A service receives an outbox **only when** (1)
  it owns an authoritative mutation that must emit a canonical cross-domain
  event **and** (2) the corresponding neutral event contract exists / is
  introduced through normal contract governance. **No speculative outbox tables,
  no speculative event types.** In particular, the legacy Core outbox enum's
  `social.*` names are **not** recreated merely because pre-`0051` Core trigger
  history had them — Social canonical events are their own future
  contract-governance work if and when a real consumer needs them.
- **First consumer (Wave 1):** the logging / smoke consumer only. The
  operational-projection workers (Wave 4) and later cross-domain listeners are
  **not** built here.

**Core `domain_outbox` status.** Distinguish two things that are not the same:

| | Value |
|---|---|
| **Physical classification** | `ACTIVE_RESIDUAL` in `check-core-runtime-boundaries.ts` — the table object still exists in the Core schema / inventory. *(This doc does not claim that classification has already changed; if the script still says `ACTIVE_RESIDUAL`, that is the current fact.)* |
| **Live producer authority** | **NONE for extracted domains; active `account.registered` registration producer (`0053`, Wave 13 `C1`).** Every pre-`0051` domain trigger source table was dropped in `0051`, so no extracted learner/social domain writes here; however, `src/db/migrations/0053_account_registered_outbox.sql` inserts `account.registered` rows from an `auth.users` trigger and `src/lib/account-lifecycle/registration-relay.ts` reads them (`WAVE13_EXECUTION_BRIEF.md` C1). |

- No new extracted-domain producer may be reintroduced into Core to feed it.
- Any pre-`0051` rows it still holds are history — they are **not** re-emitted or
  fabricated as new events by any M9.3 work.
- Its retirement is **not** a Wave 13 local cleanup item (`C1`): `domain_outbox` retires (`R-15` in `WAVE13_RETIREMENT_PLAN.md`) only after Account Lifecycle owns registration in production (`W2-EXT-STAGE6-CANARY` §4.1–4.3 + `W13-EXT-CORE-RESIDUAL-RETIRE`) and the relay moves — never by M9.3 and never locally.

**M9.3 `DEV_READY` exit gate.** Requires a **real live authoritative producer
path**, not an empty demonstration table:

- `progress-api` study-session create **+** a same-transaction Progress outbox
  event → relay → persistent local backbone → logging consumer, with an
  observable relay-lag signal;
- publish-before-mark proven; at-least-once with idempotent duplicate handling;
  no fabricated lineage / history; pruning separated from delivery.

`DEV_READY` does **not** require every service to have an outbox first — M9.3
proves the reusable foundation with **one** real authoritative producer; other
services adopt the pattern when their canonical cross-domain event contracts
arrive.

### M9.4 Work queue / durable workflow

- **Can stay as the current Vercel cron temporarily:** the nightly close/refresh
  loop, until Learning and Planner cut over.
- **Must exist before a domain authority cutover:** a durable work queue with
  leases + retries + DLQ for that domain's workers, and a **durable-workflow
  capability** before the user-deletion workflow (M40), the projection-rebuild
  workflow (Wave 4), and the Preparation-completion workflow (M18).
- **Product open (M42).**

### M9.5 Workload identity seam

Staged (full detail in M30):

```
Stage 0  current: shared x-service-auth secret + forwarded bearer + userId params
Stage 1  per-service identity credentials (distinct secret per caller/callee pair) — removes the single universal secret
Stage 2  cryptographically verifiable workload principal (mTLS or signed service tokens — product open)
Stage 3  bounded signed delegated-user context (caller + sub + audience + scope + freshness) OR direct end-user token verification by the resource owner
Stage 4  remove the legacy x-service-auth path and all plain userId params
```

### M9.6 Spring introduction strategy (foundation requirements — NOT implemented here)

The roadmap requires, before the first Spring context, a documented Spring
**foundation baseline**:

- project / module layout (a **Spring modular monolith is the recommended
  initial landing zone** — see M25 / M28);
- neutral-contract code generation for Java/Kotlin;
- HTTP/API conventions matching the Node services' shape;
- Supabase JWT verification (JWKS) + workload-identity integration;
- authorization middleware primitives (deny-by-default, resource-owner
  evaluation, `Principal` model per §SEC9);
- DB access conventions (one authoritative datastore boundary per context;
  no cross-context table access);
- a migration runner (parity with the services' `migrate.ts` discipline —
  expand → migrate → contract, §DP30);
- transactional outbox + relay;
- worker conventions (leases, idempotency, graceful drain);
- OpenTelemetry instrumentation (§O4);
- `/health/live` + `/health/ready` (parity with `@kpss/service-core/health`);
- structured error taxonomy + the §O6 log envelope;
- idempotency-key handling;
- a testing template (unit domain parity + contract tests + integration against
  a real Postgres);
- a deployment template (container-immutable artifact, §DP43).

### M9.7 Go introduction strategy (Wave 12 `DEV_READY(12)` PASS, CLOSED locally — `WAVE12_CLOSURE.md`, off by default)

All nine foundation requirements are implemented locally in `services/realtime-game` (stdlib-only `go1.27.4`), `packages/contracts`, and `services/game-api` behind off-by-default flags (`no production deployment`, `no stage is EXTERNAL_CERTIFIED`; Linux `-race` & deployed rollout deferred to `DEFERRED_EXTERNAL_GATES.md` §4J):

- the realtime session protocol contract (neutral IDL);
- authenticated connection handshake (verified `sub`, §RT14);
- the active session / match state machine;
- checkpoint / rebind / safe-terminate (§RT22);
- the Game Core `FinalizeGameSession` client (idempotent, directed);
- OpenTelemetry;
- graceful drain;
- overload handling / bounded per-node session caps;
- load / soak tests.

---

## M10. Wave 0 — Safety Baseline

**Objective:** be able to *prove* a migration step did not break the product,
before any authority moves.

| Prerequisite | Current state | Exit gate |
|---|---|---|
| Clean test baseline | Vitest unit + integration (real Supabase TEST project) + Playwright E2E exist | all suites green on `main`; flaky tests quarantined and tracked |
| Critical-path E2E suite | Playwright present; coverage unknown | the M38 critical-journey list (login → create Prep → study → dashboard → assessment → AI → account) runs in CI and pre-cutover |
| Cross-user isolation tests | `import-ownership.integration.test.ts`, `account.integration.test.ts` exist | an explicit cross-user / (later) cross-Preparation isolation suite that every wave must keep green |
| Deterministic domain fixtures | some integration fixtures exist | frozen, versioned fixtures for mastery, SR, carryover, net scoring — shared by shadow comparison (M33) |
| Production-like test dataset | TEST Supabase project (migration drift noted in memory) | a sanitized, PII-free, versioned dataset representing realistic learner state |
| Request correlation | `x-request-id` propagated | `correlation_id` + `causation_id` propagated end-to-end (M9.2) |
| Trace propagation | `traceparent` declared, unused | W3C trace context flowing BFF → service → (later) Spring |
| Error-rate / latency baseline | none (no metrics) | RED metrics on every current service + Core route; a recorded pre-migration baseline (§O36 targets as the yardstick) |
| Backup / restore validation | repository-visible evidence = `pg_dump --schema=public` nightly artifact; no repository-visible restore-test or PITR-configuration evidence (external provider config not visible in repo) | a validated restore of every current DB into a scratch environment; documented RPO/RTO for the current posture |
| Feature / routing flags | none evident | a routing-flag mechanism (BFF-level) able to send a request class to old vs new owner per context |
| Migration kill switch | none | a single switch that forces all traffic back to legacy authority for a context (traffic only — not a data rollback) |
| Comparison logging | none | structured shadow-comparison log events (no `user_id` / `preparation_id` as metric labels — §O11) |
| Contract test harness | `check-core-runtime-boundaries.ts` + boundary test | extended to assert neutral-contract ↔ generated-type parity, and event-envelope compatibility |
| Data reconciliation tooling | none | the M33 reconciliation framework (checksums, canonical row hashes, invariant comparison) exists and runs against TEST |
| Migration dashboards | none | the M38 migration-signal set is defined and wired |
| Migration audit records | KE has a local `audit_log`; no central store | privileged migration actions (start/pause/resume backfill, cutover, rollback, fence, credential grant/revoke, manual reconciliation override) are audited (M39) |

**Wave 0 exit gate.** Split per the §M8.1 dual-gate model:

- **`DEV_READY` (Wave 0) — local, required before any later-wave *local*
  implementation:** every current suite green · critical-journey E2E green
  locally · cross-user isolation suite green · local restore drills for all
  current DBs · routing flags + kill switch operational · the M33 reconciliation
  framework exists and executes · migration signal set defined · RED
  instrumentation on every current service + Core route validated locally.
- **`EXTERNAL_CERTIFIED` (Wave 0) — may remain `DEFERRED` under zero-cost
  development, required before any dependent *production* cutover:** critical
  browser journeys in **hosted CI** (`W0-EXT-E1`) · real persistent backup
  artifacts for the 8 service DBs (`W0-EXT-G6-BACKUP`) · real backup artifact →
  safe external scratch restore (`W0-EXT-G6-RESTORE`) · a recorded operational
  RED baseline with **deployed** provenance (`W0-EXT-RED-BASELINE`). All four are
  tracked in `docs/architecture/DEFERRED_EXTERNAL_GATES.md`. Provider PITR is
  recorded there as **closed evidence** (`NOT ENABLED / PLAN_LIMITED` on both
  Free-plan projects, observed 2026-09-06) — not a deferred gate and not
  re-opened as a blocker.

Local drill results are recorded only as local evidence; they are never
represented as `EXTERNAL_CERTIFIED`.

---

## M11. Wave 1 — Platform Foundations

**Objective:** the cross-runtime substrate (M9) exists and is exercised, before
any Spring context ships.

| Deliverable | Detail | Exit gate |
|---|---|---|
| Neutral contract pipeline | schema/IDL chosen; events + command/query contracts defined; codegen for TS (+ Java/Kotlin stubs) | Node services consume generated types in shadow; parity contract test green |
| Enriched `EventEnvelope` | `correlation_id` / `causation_id` / `aggregate_version` / trace context added compatibly; tolerant readers everywhere | every current producer emits the enriched envelope; every consumer tolerates old + new |
| Outbox relay + backbone | a **real transactional outbox → relay → backbone pipeline from an authoritative logical DB**, relay in that DB's runtime; backbone (product open, local Postgres valid for `DEV_READY`) running; a first logging / smoke consumer. **First implementation = the Progress service DB around `study.session.completed`** (§M9.3); reusable per-logical-DB pattern established. | a real `progress-api` study-session write emits a same-transaction outbox event that is **published then marked**; relay lag observable; at-least-once verified with a duplicate-delivery test; no fabricated lineage/history; pruning separated from delivery |
| Work queue capability | durable queue (product open) with leases + retries + DLQ | a canary background job runs through it idempotently; poison isolation verified |
| Durable-workflow capability | coordinator + state store (or engine — product open) | a canary multi-step workflow survives a forced restart |
| Workload identity Stage 1 | per-service credentials replace the single universal `x-service-auth` secret | no single secret grants access to all services; boundary test enforces |
| Spring foundation baseline | M9.6 checklist documented and a **skeleton** Spring modular monolith stood up with **no business context yet** (health, OTel, JWKS verify, migration runner, outbox) | the skeleton passes health / auth / OTel smoke tests in a non-production environment |
| DR upgrade | geo-independent encrypted validated recoverable path + PITR-where-supported + a restore test for the Spring skeleton's DB | documented RPO/RTO meets §O37 targets |

**Wave 1 exit gate:** relay + backbone + queue + workflow capabilities all
exercised by canaries · enriched envelope everywhere · workload-identity Stage 1
complete · Spring skeleton green · DR restore-tested.

**Execution governance (§M8.1).** Wave 1 **local** implementation may begin once
`DEV_READY` (Wave 0) = PASS — a hosted-CI run and provider backup/restore
artifacts are **not** prerequisites for building and locally exercising the
cross-runtime substrate. Wave 1's own external items (the DR restore test for the
Spring skeleton's DB on real infrastructure, any hosted-CI execution) are
`EXTERNAL_CERTIFIED` work and may be `DEFERRED` into
`docs/architecture/DEFERRED_EXTERNAL_GATES.md`. No context reaches
`TARGET_AUTHORITY` — in Wave 1 or any later wave — until its required
`EXTERNAL_CERTIFIED` gates are certified with real external evidence.

---

## M12. Wave 2 — Account Lifecycle

**Recommended first production Spring bounded context.** Verified against the
repo: greenfield (no legacy authority to wrestle from — `profiles` holds only
`ke_role` + timestamps), small state machine, security-sensitive but bounded,
and it forces every Spring convention into production.

### M12.1 Scope

Create (in the Spring modular monolith) the **Account Lifecycle** context with
its own logical datastore boundary (own schema/role — M28):

- `AccountStanding(user_id = sub)` with `active` / `suspended` / `pending_deletion`
  / `terminated` + the lifecycle state-machine rules;
- platform-global account-security restrictions;
- the `RequestAccountDeletion` command + `pending_deletion` state (the deletion
  *workflow* is M40; Account Lifecycle owns the request and the status);
- immutable audited transitions;
- `account.status.changed` domain events on the backbone.

**Do NOT migrate identity into it.** Supabase Auth stays the identity authority.
**`profiles.ke_role` is NOT moved here** — it becomes a Knowledge Engine reviewer/
publisher grant in Wave 5 (§FTA6).

### M12.2 Existing-user initialization

| Question | Answer for the roadmap |
|---|---|
| Source of the existing user population | an **authorized Supabase Auth administrative identity-enumeration capability** — the identity platform's admin API, an approved admin/export interface, or an equivalent approved mechanism. **Not** a direct query against the external Auth database/table, and **not** `profiles` (which may lag). The Account Lifecycle runtime does **not** gain arbitrary direct DB access to the external Auth store. |
| Batch strategy | `authorized Supabase Auth admin enumeration → restartable migration batch → Account Lifecycle baseline rows`: page the admin enumeration by a stable cursor; upsert one `AccountStanding` row per enumerated identity |
| Default state | baseline `active` for every legitimate existing account **where lifecycle policy permits**; identities the enumeration reports as pending-deletion / terminated are **excluded** |
| Idempotency | upsert keyed by `sub`; re-runnable; a checkpoint cursor; restartable at any point |
| Missing-user behaviour | a request for an unknown `sub` that the authorized Auth capability confirms exists → lazy `active` row created on first touch (§C4.1 pattern); a `sub` the Auth capability does not confirm → **deny, do not create** |
| Race with new registrations | new registrations trigger `account.registered` → Account Lifecycle creates `active` lazily/idempotently; the backfill and the live path both upsert, so a race is a no-op |
| Reconciliation | after the batch, compare the authorized Auth enumeration against `AccountStanding`; investigate any gap; the M33 reconciliation job runs continuously until the gap is zero |
| Cutover gate | every identity the authorized Auth enumeration confirms has an `AccountStanding` row; zero unexplained gaps for a stable window |

### M12.3 Suspension cutover

```mermaid
flowchart LR
    L0["LEGACY: suspension = manual Supabase dashboard action (no app path)"] --> B1["SHADOW: Account Lifecycle receives account.* events; standing table populated"]
    B1 --> V1["verify: local security-projection propagation to a canary context"]
    V1 --> C1["CUTOVER: an admin SuspendAccount command routes to Account Lifecycle → commits standing + audit + account.status.changed"]
    C1 --> F1["FENCE: manual dashboard suspension is documented as prohibited; monitoring alerts if the authorized Auth enumeration and AccountStanding diverge"]
    F1 --> R1["downstream contexts consume account.status.changed + revalidate high-risk paths (Phase 12 rules)"]
```

- **No context synchronously calls Account Lifecycle per request.** Standing
  propagates as events; a context may keep a small local account-standing
  security projection; high-risk paths revalidate (§FTA6).
- **An Account Lifecycle outage never grants access.**

### M12.4 Authority transfer

| Stage | Old authority | New target | Writes | Reads | Shadow? | Backfill? | Validation | Rollback | Exit gate |
|---|---|---|---|---|---|---|---|---|---|
| 0 Current | manual dashboard | — | — | — | — | — | — | — | — |
| 1 Contract | — | Account Lifecycle contract + `account.*` events defined | — | — | — | — | contract test | — | contract merged |
| 2 Provisioned | — | Account Lifecycle context in Spring monolith, own schema | — | — | — | — | health / OTel green | — | deployed non-prod |
| 3 Backfill | — | non-authoritative | — | — | — | authorized Auth admin enumeration → `AccountStanding` baseline rows | enumeration ↔ standing parity | drop the table | 100% coverage |
| 4 Shadow | — | non-authoritative, event-fed | — | — | yes | — | projection propagation to a canary | — | clean window |
| 5 Validation | — | — | — | — | — | — | cross-user isolation + fail-closed tests | — | gates green (M34) |
| 6 Canary | — | authoritative for a staff-only cohort | new (staff) | new (staff) | — | — | admin suspend/reactivate flows | flag off | canary clean |
| 7 Cutover | fenced | **authoritative** | new | new | — | — | — | flag → legacy (dashboard-only) | admin commands route to Account Lifecycle |
| 8 Stabilize | — | authoritative | new | new | — | — | monitor `account.status.changed` fan-out | traffic fallback only | stable window |
| 9 Legacy read-only | — | authoritative | new | new | — | — | — | — | dashboard suspension documented prohibited |
| 10 Legacy removal | removed | authoritative | new | new | — | — | — | — | `profiles` reduced to KE-role-only (Wave 5) |

### M12.5 Risks

- **Deleted/pending-deletion race** — the backfill must exclude users already in
  a deletion state (M40). Account Lifecycle is authoritative for standing, so a
  late backfill row must never resurrect a `terminated` account → deletion
  tombstone check on every upsert.
- **Standing/identity divergence** — a Supabase dashboard delete without the
  workflow leaves `AccountStanding` stale → a reconciliation job compares the
  authorized Auth admin enumeration against `AccountStanding != terminated` and
  alerts.

---

## M13. Wave 3 — Exam Catalog / Curriculum Registry / Preparation

**This wave establishes the multi-exam Preparation foundation. Every later
learner-state wave depends on it.**

### M13.1 Current KPSS-specific assumptions to remove (audit targets)

| Assumption | Where (repo evidence) | Target |
|---|---|---|
| Single exam (KPSS) | `@kpss/curriculum` `CANONICAL_TOPICS`; `subjects` / `topics` are one flat KPSS tree | `ExamDefinition` + `ExamVersion` per exam family; KPSS becomes one instance |
| Exam-specific counts on the subject | `subjects.exam_question_count` | per-section counts on `ExamVersion` |
| GY/GK category baked into subjects | `subjects.category` (`subjectCategoryEnum`) | section layout on `ExamVersion`; category is exam-version data |
| Single user | `OWNER_USER_ID` in `env.ts`, seed scripts | many users, many Preparations |
| No Preparation | every learner table keys `user_id + topic_id` / `user_id + date` | `preparation_id` is the learning-state scope key |
| Curriculum not versioned | `subjects` / `topics` mutable in place | `CurriculumVersion`, immutable on publish |
| Fixed program/phases | `program_phase` enum, `@kpss/planner-program` KPSS templates | plan config attached to the exam family |

### M13.2 Catalog / Curriculum migration

```mermaid
flowchart LR
    SRC["CURRENT: subjects + topics (Core) · @kpss/curriculum CANONICAL_TOPICS · @kpss/planner-program templates"] --> BUILD["BUILD (Spring): ExamDefinition(KPSS) + ExamVersion(current cycle) + CurriculumVersion(v1) from the current tree"]
    BUILD --> PIN["immutable publish: CurriculumVersion v1 · ExamVersion pinned"]
    PIN --> MAP["Topic ↔ Concept mapping (versioned) — see M13.3"]
    SRC -. "current curriculum ordering + subject weights preserved verbatim" .- BUILD
```

- **KPSS becomes the first canonical exam/version family.** `subjects` →
  `CurriculumVersion` subjects (order + weight preserved verbatim); `topics` →
  `CurriculumVersion` topics (order preserved); `subjects.exam_question_count` +
  `subjects.category` → `ExamVersion` section layout.
- **Deterministic IDs:** the migration generates stable `curriculum_version_id` /
  `curriculum_subject_id` / `curriculum_topic_id` and records a
  `legacy_topic_id → curriculum_topic_id` mapping table (retained for the
  compatibility window).
- **No loss of ordering or mappings** — a reconciliation compares the published
  `CurriculumVersion` tree against the current `subjects`/`topics` tree
  node-for-node.

### M13.3 Topic ↔ Concept mapping (also a Wave 5 dependency)

- **Current:** learner state keys on `topic_id`; Knowledge Engine `concept`
  entities (Core table `public.concept`; the Spring mirror is schema
  `knowledge_engine`; fact corrected 2026-11-18, W6-O) exist separately with no
  learner-state linkage.
- **Required:** a **versioned** `(curriculum_version_id, curriculum_topic_id) →
  concept_id[]` mapping, owned by Curriculum Registry, validated and governed.
- **Generation:** a governed, reviewed mapping exercise (not a string match).
  Where a topic maps cleanly 1:1 to an existing KE concept, link it; where a
  topic has no concept, the mapping wave creates the concept in KE under
  governance; ambiguous cases are flagged for human review.
- **This mapping is the input to the Learning topic→concept re-keying (M19 /
  M20). Mapping errors corrupt Learning keys — it is validated before Wave 7.**

### M13.4 Preparation migration

**Critical rule:** the migration MUST NOT introduce an "exactly one active
Preparation" invariant. The UI may show one selected Preparation (UI
compatibility); the backend already permits many.

```mermaid
flowchart TD
    U["each existing learner with KPSS learner-state"] --> P["create ONE legacy-derived KPSS Preparation baseline"]
    P --> PIN["pin ExamVersion(KPSS current) + CurriculumVersion(v1)"]
    PIN --> PROV["mark provenance: origin = MIGRATION_BASELINE, not a fabricated multi-Preparation history"]
    PROV --> ATT["attach existing learner-state to this preparation_id (M19/M20)"]
    ATT --> SEL["migrate the selected-pointer: selected_preparation = this preparation_id"]
    SEL --> ADP["old user-scoped learner APIs → adapter that injects the migrated preparation_id"]
```

| Aspect | Roadmap decision |
|---|---|
| Preparation identity strategy | deterministic `preparation_id` per `(user_id, KPSS, v1)`; recorded in a `legacy_user → preparation_id` map |
| How many Preparations per user | **exactly one** migrated Preparation (a KPSS baseline). Do **not** fabricate multiple historical Preparations the data cannot prove. A user may create more Preparations after migration. |
| Provenance | `preparation.origin = MIGRATION_BASELINE`, `migrated_at`, `migrated_from = 'kpss-single-user-v1'` |
| Version pinning | pin the current KPSS `ExamVersion` and `CurriculumVersion v1`; historical interpretation is against those |
| Selected pointer | `Preparation`-owned selected-pointer set to the migrated Preparation (§FTA8) |
| Current-route compatibility | the BFF's user-scoped learner endpoints get an **adapter** that resolves `user_id → selected preparation_id` and forwards; retired when clients pass `preparation_id` |
| Backfill | restartable; one Preparation row per confirmed learner; checkpoint cursor |
| Validation | every learner with any learner-state has exactly one migrated Preparation; the selected pointer resolves; the adapter round-trips |
| Rollback | drop the migrated Preparation rows + the adapter; learner APIs revert to user-scoped (data unchanged because Learning has not cut over yet) |

### M13.5 Authority transfer

| Context | Old authority | Target | Notes |
|---|---|---|---|
| Exam Catalog | none (static `subjects.exam_question_count`) | Spring Exam Catalog | greenfield; publish the KPSS `ExamVersion` |
| Curriculum Registry | Core `subjects` / `topics` (mutable) | Spring Curriculum Registry | strangler: Core tree → published `CurriculumVersion`; Core tree becomes read-only import source, then retired |
| Preparation | none (implicit: user = one KPSS prep) | Spring Preparation | greenfield; the selected pointer moves here |

**Wave 3 exit gate:** KPSS `ExamVersion` + `CurriculumVersion v1` published and
immutable · `topic → concept` mapping generated, reviewed, and validated · every
learner has one migrated Preparation with a resolving selected pointer · the
user-scoped→Preparation adapter round-trips · Core `subjects`/`topics` are
read-only.

---

## M14. Wave 4 — Read / Projection Decoupling

**Objective:** move dashboards to `BFF → Operational Read API / projection`
**before** the authoritative contexts change runtime, so the dashboard does not
need a rewrite after every extraction.

| Step | Detail |
|---|---|
| Current | dashboard = Core fan-out of `progress-client` + `planner-client` + `exams-client` + `analytics-client` calls |
| 1 Projection shadow build | a Node projection worker consumes `learning.*` / `planner.*` / `assessment.*` (legacy) events from the new relay and builds a `LearnerHomeReadModel(user_id, preparation_id)` in an operational read store |
| 2 Comparison | for each dashboard load, compute the projection value and the current fan-out value; log structured mismatches (no business-ID labels) |
| 3 Selective tile rollout | per-tile routing flag: serve tile X from the projection when its mismatch rate is clean; keep others on fan-out |
| 4 Causal RYW | preserve read-your-writes (§R6): the command response carries `{stream, stream_sequence, mini-view}`; the BFF overlays it when the projection watermark is behind the client highwater |
| 5 Complete cutover | all tiles from the projection; the fan-out path becomes a selective authoritative fallback only |
| Rollback | routing flag → fan-out for any tile; the projection is derived and rebuildable, so rollback is free |
| Exit gate | dashboard served from the projection; RYW preserved; fan-out is fallback-only; projection rebuildable from source-by-source snapshots (§R10) |

```mermaid
flowchart LR
    L0["CURRENT: dashboard = Core fan-out of progress-client + planner-client + exams-client + analytics-client"] --> PW["projection worker (Node) consumes learning.* / planner.* / assessment.* events (via the Wave-1 relay)"]
    PW --> ORM[("LearnerHomeReadModel(user_id, preparation_id) — operational read store (L4)")]
    ORM --> CMP["per-load comparison: projection value vs current fan-out value (structured mismatch logs, no business-ID labels)"]
    CMP --> TILE["per-tile routing flag: serve tile X from the projection when its mismatch rate is clean"]
    TILE --> RYW["preserve causal RYW: command response carries {stream, stream_sequence, mini-view}; BFF overlays when the projection watermark is behind"]
    RYW --> CUT["complete cutover: all tiles from the projection; fan-out = selective authoritative fallback only"]
    CUT -. "rollback: routing flag → fan-out for any tile (projection is derived + rebuildable — free rollback)" .- CUT
```

**This wave also builds the projection-rebuild durable workflow (§J15)** — needed
here and reused later.

---

## M15. Wave 5 — Knowledge Engine / Question Bank Authoring

**Authoring moves to Spring. Learner serving MUST NOT stop. `Authoring ≠
Delivery` is preserved throughout.**

### M15.1 Knowledge Engine strangler

```mermaid
flowchart LR
    L0["LEGACY AUTHORITY: Core KE (KE tables in Core schema public) — authoring graph + governance + review + validation + publication"] --> BF["BACKFILL: Spring KE receives the authoring graph via snapshot; internal FKs preserved"]
    BF --> SH["SHADOW: Core KE stays authoritative; every Core KE mutation → migration/outbox fact → Spring KE applies the equivalent domain op"]
    SH --> PAR["PARITY: publication output compared — same immutable version content, same governance state, same review transitions"]
    PAR --> GATE{"W6 serving-readiness gate passed? (immutable published-version contract · delivery-ready materialization · Content Delivery serves without a live authoring DB · Assessment secure-artifact path where required · already-ready content keeps serving during an authoring outage · publication output parity)"}
    GATE -->|"no — keep shadowing / bootstrapping"| SH
    GATE -->|"yes"| CUT["CUTOVER (authority): new authoring mutations route to Spring KE; Core KE → read-only"]
    CUT --> RO["Core KE read-only adapter serves any lingering reader; content-api reads the published plane, not Core KE"]
    RO --> RET["Core KE tables (schema public) retired; profiles reduced to ke_role → moved to Spring KE grant"]
```

### M15.2 Immutable version migration

| Question | Roadmap decision |
|---|---|
| Existing content lacks target immutable version identity | generate a `ContentVersion` baseline for each currently-published KE artifact |
| Deterministic vs generated IDs | **deterministic** `content_version_id` derived from `(concept/artifact id, publish sequence)` so the mapping is reproducible; recorded in a `legacy_ke_artifact → content_version_id` map |
| Provenance | `content_version.origin = MIGRATION_BASELINE`, `published_at` = the original publish time where known, else the migration time (marked as such) |
| Publication status mapping | current KE lifecycle states → `{draft, published}`; only `published` artifacts get a `ContentVersion` + become delivery-ready candidates |
| Draft vs published | drafts stay in Spring KE authoring, never materialized to any learner plane |
| Answer-key protection | see M15.3 |
| Historical references | any learner artifact or attempt referencing an old KE identity resolves through the `legacy_ke_artifact → content_version_id` map for the compatibility window |
| Do not silently mutate identity | the migration **records** every old→new identity mapping; nothing is renamed in place |

### M15.3 Question Bank + question security

- **Current:** there is no distinct Question Bank context. 487 practice
  questions with answer keys live in `@kpss/study-content` (`lessons-data.ts`,
  `correct` / `correctIndex` + explanations) and reach only `game-api`, through
  `content-api`'s service-authenticated `internal-game` route; KE `assessment`
  blocks also carry `correct_answer`; `wrong_answers` are learner-authored;
  `exams-api` stores user-entered results *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)*. **Question Bank authoring +
  `QuestionVersion` + answer keys are largely greenfield.**
- **Build (Spring Question Bank):** canonical questions, immutable
  `QuestionVersion` (stem, options, **answer key**, rubric, rationale,
  difficulty, concept tags), exam mapping, authoring/review workflow.
- **Three single-owner derived artifacts** materialized separately (§FTA16 /
  §FTA19):

| Artifact | Owner | Runtime | Contains | Never contains |
|---|---|---|---|---|
| General / practice learner question artifact | Content Delivery | Node | learner-safe fields | answer key, rubric, unreleased rationale, solution metadata |
| Assessment attempt-serving snapshot | Assessment | Spring | learner-safe attempt fields + captured version identity | any answer key in the client projection |
| Secure grading artifact | Assessment secure read plane | Spring | answer key + rubric | (server-side only; never learner-facing / public CDN) |

- **During migration:** answer keys MUST NOT accidentally move into
  learner-delivery payloads. **No temporary `Assessment → live Question Bank DB`
  access.** A contract test asserts the general/practice artifact and the
  attempt-serving snapshot contain no answer-key fields.

### M15.4 Authority transfer

**Bootstrap / shadow / backfill / publication-parity work MAY begin before Wave
6 completes. The authoring-*authority cutover* (Core KE → read-only, Spring KE
authoritative) is BLOCKED until the Wave 6 serving-readiness gate passes** —
`TARGET_AUTHORITY` for Knowledge Engine / Question Bank authoring depends on Wave
6 readiness (M16). Wave 5 and Wave 6 are not reordered.

| Context | Old authority | Target | Prerequisite for bootstrap/shadow | Prerequisite for authority cutover | Cutover risk |
|---|---|---|---|---|---|
| Knowledge Engine | Core KE tables (schema `public`) | Spring KE | Wave 3 concept model; Wave 1 relay | **+ Wave 6 serving-readiness gate** (immutable published-version contract · delivery-ready materialization · Content Delivery serves without a live authoring DB · already-ready content keeps serving during an authoring outage · publication output parity) | **high** — must not break `content-api` learner serving; parity of publication output required |
| Question Bank | none | Spring Question Bank | Spring KE conventions; Wave 3 concept tags | **+ Wave 6 serving-readiness gate**; Assessment secure-artifact path exists where required | **medium** — greenfield; risk is answer-key leakage in the derived artifacts |

**Wave 5 bootstrap/shadow exit (may complete before Wave 6):** Spring KE
shadowing with publication output parity; `ContentVersion` identity mapping
recorded; Question Bank authoring modules built; contract test proves no
answer-key leakage in learner-facing artifacts.

**Wave 5 authority-cutover exit gate:** the Wave 6 serving-readiness gate has
passed; Spring KE authoritative for authoring; publication emits immutable
`ContentVersion` with recorded identity mapping; Core KE read-only then retired;
`profiles.ke_role` → Spring KE grant; Question Bank authoring live;
`content-api` served continuously throughout (including during the authoring
outage window).

> **Status note (2026-11-18, W6-O; not a normative change).** The Wave 5
> bootstrap/shadow exit is met locally: `DEV_READY(5)` is PASS, CLOSED
> (`WAVE5_CLOSURE.md`, `W5-OWN-1`). The Wave 6 serving-readiness gate (§M16
> step 5) is a **LOCAL qualification only** (`DEV_READY(6)`, status as recorded
> in `WAVE6_CLOSURE.md`; `WAVE6_EXECUTION_BRIEF.md` C13): under §M8.1
> `DEV_READY` never authorizes `TARGET_AUTHORITY`, so even a passed local gate
> does **not** unblock the authority cutover above. The cutover stays BLOCKED on
> `EXTERNAL_CERTIFIED(5)`, `EXTERNAL_CERTIFIED(6)`, the Java port of the KE
> validation engine with its TS ↔ Java differential gate, and the production gate
> `W6-EXT-KE-AUTHORITY-CUTOVER` (`DEFERRED_EXTERNAL_GATES.md` §4D). Knowledge
> Engine and Question Bank stay `LEGACY_AUTHORITY`; Core KE (schema `public`)
> stays the only writer.

---

## M16. Wave 6 — Publication / Content Delivery

**Content Delivery stays Node. Wave 5 authoring bootstrap / shadow work may begin
before Wave 6 completes, but the Wave 5 authoring-*authority cutover* is BLOCKED
until this wave's serving-readiness gate passes** — so already-delivery-ready
content keeps serving even while Knowledge Engine authoring is migrating or
briefly unavailable. Wave 5 and Wave 6 are not reordered.

**Wave 6 serving-readiness gate (blocks the Wave 5 authoring-authority
cutover):** an immutable published-version contract exists · delivery-ready
materialization exists · Content Delivery can serve **without a live authoring
DB** · the Assessment secure-artifact path exists where required · already-ready
learner content keeps serving during an authoring outage · publication output
parity has been validated.

```mermaid
flowchart LR
    A["Spring authoring (KE / Question Bank)"] -->|"PUBLISH — immutable ContentVersion / QuestionVersion + outbox"| S["immutable version snapshot"]
    S -.->|"async delivery process — mechanism open"| DR["DELIVERY_READY"]
    DR --> M["delivery-ready manifest pointer (Class B)"]
    DR --> CDA["Content Delivery materializes: delivery-ready content artifact + general/practice learner question artifact (Node)"]
    M --> CD["content-api serves by content_version_id (Class D, CDN/browser)"]
    CD -. "MIGRATION INVARIANT: already-delivery-ready content keeps serving even while KE is unavailable / migrating" .- CD
    CDX["content-api CURRENT: no DB, no Core KE read — serves the compiled @kpss/study-content catalog baked into its image (fact corrected 2026-11-13, W5-O)"] -. "no live-authoring dependency exists today; it must not be introduced" .-x A
```

| Step | Detail | Exit gate |
|---|---|---|
| 1 | `content-api` reads an immutable published-content read model instead of Core KE tables | no `content-api → Core KE` query |
| 2 | a delivery process materializes delivery-ready artifacts + the manifest pointer from `*.published` events | manifest resolves; artifacts immutable + versioned |
| 3 | `content-api` serves by `content_version_id`; the manifest is a small mutable Class-B pointer | CDN-friendly; cache-forever on version key |
| 4 | verify: kill Core KE / Spring KE → `content-api` keeps serving delivery-ready versions | outage test passes |
| 5 | **serving-readiness gate declared** — steps 1–4 pass, the Assessment secure-artifact path exists where required, and publication output parity is validated | **the Wave 5 authoring-authority cutover is now unblocked** (M15.4) |
| Rollback | `content-api` reverts to reading the published read model's previous generation | content is immutable → rollback is safe (no data reversal) |

> **Status note (2026-11-18, W6-O; not a normative change — the table above
> stays the gate text, the corrections live in `WAVE6_EXECUTION_BRIEF.md` §1).**
> How Wave 6 implements each row locally, all off by default:
> **Step 1** — `content-api` never read Core KE (C1); its real step 1 is serving
> every legacy route from an immutable, hash-verified *generation* (file
> generations + an atomically swapped `CURRENT.json` pointer, g0 baked from
> `@kpss/study-content`) with no study-content data import and no DB variable.
> **Step 2** — the Spring KE / QB publication relays feed the platform backbone;
> a one-shot Node materializer reads the exact `*.published` event types, fetches
> bodies from two internal Spring routes (caller `content-api` only; a fail-closed
> `ke-delivery-v1` projection runs in Spring), verifies hashes and leak scans and
> seals a new generation; the manifest key is `(artifactKind, logicalKey)` (C9).
> **Step 3** — artifacts are keyed by the sha256 of their canonical bytes (never
> `content_hash` or the legacy `revision`, C8), cache-forever with an `ETag`, the
> manifest short-lived; no real CDN (`W6-EXT-CDN-OBJECT-STORAGE`). **Step 4** —
> the outage proof stops the Spring context and the authoring datastore (and runs
> `content-api` with a dead Core URL) with a coupled negative control; Question
> Bank learner artifacts are materialized secure-only and never served
> (D-W6-13). **Rollback** — repoint to the previous generation plus a hold that
> stops the materializer until `unpin`. **Step 5** — declared as a **LOCAL
> qualification only**; it does **not** make the §M15.4 cutover "unblocked"
> (C13; see the §M15.4 status note). The gate verdict, its evidence commit and
> evidence index are recorded in `WAVE6_CLOSURE.md`; the external gates are
> `DEFERRED_EXTERNAL_GATES.md` §4D.

---

## M17. Wave 7 — Learning (§C5)

> **Wave 7 local status (`DEV_READY(7)`, 2026-12-08):** `PASS, CLOSED` (`WAVE7_CLOSURE.md`, local qualification only; `learning` stays `LEGACY_AUTHORITY`, no stage is `EXTERNAL_CERTIFIED`). See `WAVE7_EXECUTION_BRIEF.md` §1 C1–C25 & C27–C37 for repo-verified corrections: legacy tables reside in `progress-api` DB (`C1`), free text/components travel as digests (`C29`/`C32`), no own `learning.*` stream exists yet (`C36`), real topic→concept re-keying stays carved out under `W7-OWN-1` (`C13`), readiness/historical-snapshot model under `W7-OWN-2` (`C27`/`C28`), pre-migration point-in-time query under `W7-OWN-3` (`C34`), and BFF `preparation_id` forwarding moves to `W7-EXT-CUTOVER` (`C15`).
> Note (`C37` / `D-W7-29`): `prep-concept-progress-v1` is a recorded default only, pending `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF`.

**The highest-risk migration. Learning moves as ONE Spring §C5 context. Progress,
Mastery, and SR are NOT extracted separately.**

*(Deep dive: M18. GLK: M19. Global SR: M20.)*

### M17.1 Target Learning shape (§FTA11)

One Spring context, one §C5 transaction, one Learning DB (`user_id`-placement
affinity):

| Module | Target key | Built from current |
|---|---|---|
| Learning Evidence | `(user_id, concept_id, occurred_at)` + provenance | `study_sessions` + `sr_reviews` + `wrong_answers` + assessment outcomes (as a canonical append-only stream) |
| `GlobalLearnerKnowledge(user_id, concept_id)` (incl. global mastery) | `(user_id, concept_id)` | derived baseline from `user_topic_progress` (topic→concept via M13.3 mapping) |
| `GlobalSRState(user_id, concept_id)` | `(user_id, concept_id)` | `sr_items` (topic-ladder) merged to concept (M20) |
| `PreparationProgress(preparation_id, concept/curriculum)` (incl. exam-scoped mastery/readiness) | `(preparation_id, concept_id)` / `(preparation_id, curriculum_node_id)` | `user_topic_progress` scoped to the migrated Preparation |
| optional `PreparationConceptPriority(preparation_id, concept_id)` | `(preparation_id, concept_id)` | derived from Planner / Preparation context (may start empty) |

### M17.2 Shadow mode

```mermaid
flowchart TD
    C["client → BFF → progress-api (LEGACY AUTHORITY) — accepts a learner mutation"] --> W["progress-api commits + writes a migration/outbox fact (study session / answer / review / progress delta)"]
    W --> R["relay → backbone"]
    R --> SH["Spring Learning SHADOW consumes the fact → applies the equivalent §C5 domain operation (Evidence append + GLK + GlobalSRState + PreparationProgress)"]
    SH --> CMP["COMPARE: PreparationProgress vs user_topic_progress · GLK vs mastery · SR-due set vs sr_items next_review_date · readiness"]
    CMP --> D{"mismatch?"}
    D -->|"yes"| INV["investigate → fix mapping / merge policy / domain op → re-backfill affected slice"]
    D -->|"no, stable window"| G["cutover-eligible"]
    C -. "clients NEVER write authoritatively to both systems" .- C
```

### M17.3 Backfill (snapshot + watermark + live-tail)

| Aspect | Decision |
|---|---|
| Partition unit | `user_id` (aligns with the target `user_id`-placement affinity and the §C5 boundary) |
| Batch restartability | per-user checkpoint; idempotent upserts keyed by `(user_id, concept_id)` for state and by evidence natural key for the stream |
| Watermark | the `progress-api` change position (outbox sequence / updated-at high-water) captured at snapshot time |
| Writes during backfill | continue on `progress-api` (still authoritative); their outbox facts are the live tail applied after the snapshot |
| Evidence provenance | `study_sessions` / `sr_reviews` / `wrong_answers` become **historical** Learning Evidence with `origin = MIGRATION_BASELINE`, the original `occurred_at`, and `preparation_id` = the migrated Preparation. **They are NOT re-emitted as new `learning.*` facts.** |
| Aggregate state without event history | `user_topic_progress` (mastery, completion) has no event trail → imported as a `MIGRATION_BASELINE` GLK + PreparationProgress checkpoint with `provenance = imported_aggregate`, **not** reconstructed as fake study sessions |
| Lag criteria | tail lag below a runbook threshold, sustained; zero unresolved reconciliation mismatches over a window |
| Cutover gate | M34 gates + Learning-specific reconciliation (M33) clean |

```mermaid
flowchart LR
    SNAP["SNAPSHOT progress-api at watermark W (outbox seq / updated-at high-water), partitioned by user_id"] --> B1["BACKFILL per user (checkpointed, idempotent upsert)"]
    B1 --> B2["study_sessions / sr_reviews / wrong_answers → HISTORICAL Learning Evidence (origin=MIGRATION_BASELINE, original occurred_at, preparation_id provenance) — NOT re-emitted as new facts"]
    B1 --> B3["user_topic_progress (no event trail) → MIGRATION_BASELINE GLK + PreparationProgress checkpoint (provenance=imported_aggregate)"]
    B1 --> B4["sr_items (topic ladder) → GlobalSRState(user_id, concept_id) via the deterministic merge policy (M20) + merge-audit"]
    SNAP --> TAIL["LIVE TAIL: progress-api changes AFTER W (outbox/CDC) → Spring Learning applies equivalent §C5 ops"]
    B2 & B3 & B4 & TAIL --> CATCH["CATCH UP: tail lag below threshold, sustained"]
    CATCH --> VAL["VALIDATE (M18.5): evidence completeness+provenance · GLK vs legacy mastery · SR-due set · readiness · historical snapshot ZERO change · stream sequence gap-free"]
    VAL --> CUT["CUTOVER (M17.4): fence progress-api as authoritative writer (mechanism per runbook — see M35) → independently verify the fence took → Spring Learning authoritative"]
```

### M17.4 Cutover

| Stage | `progress-api` | Spring Learning | Writes | Reads |
|---|---|---|---|---|
| `READY_FOR_CUTOVER` | authoritative | caught up, non-authoritative | old | old |
| `TARGET_AUTHORITY` | **fenced as authoritative writer** (mechanism per runbook — M35; independently verified before this state is declared) | **authoritative** | Spring | Spring; `progress-api` may **temporarily proxy** reads via an adapter |
| `STABILIZING` | fenced | authoritative | Spring | Spring |
| `LEGACY_READ_ONLY` | read-only historical adapter | authoritative | Spring | Spring |
| `LEGACY_RETIRED` | removed | authoritative | Spring | Spring |

- **Rollback rule:** within the stabilization decision window, rollback =
  **traffic fallback only** to `progress-api` (which was fenced, so its data is
  as of the cutover instant). Any Spring writes since cutover are **preserved**;
  `progress-api` is **not** re-enabled as an authoritative writer without an
  explicit, designed reverse-sync (M36). After the decision window, only
  forward-fix.
- **Unknown commit outcome:** a timeout during the fence step does not prove the
  fence did or did not take — the cutover procedure **independently verifies**
  the fence (by an acceptable method per M35 — e.g. a rejected stale-owner
  mutation, a DB-role write test, an ownership-epoch mismatch, or a route/owner-
  registry assertion plus a negative mutation test) before declaring
  `TARGET_AUTHORITY`. An ambiguous verification result is **not** treated as
  success.

### M17.5 Old schema retirement

`user_topic_progress`, `sr_items`, `sr_reviews`, `study_sessions`,
`wrong_answers` in `progress-api` → read-only → (after the stabilization window +
all consumers migrated + historical reads served from Spring or an adapter) →
dropped in a topological order (`0051`-style strict drop). The
`legacy_topic_id → concept_id` and `legacy_user → preparation_id` maps are
retained until Wave 13.

---

## M18. Learning Data Deep Dive

### M18.1 Current evidence discovered (repo-verified)

| Dataset | Nature | Reconstructable as historical evidence? |
|---|---|---|
| `study_sessions` (`question_count`, `correct`, `wrong`, `blank`, `date`, `topic_id`, `source`) | **observed evidence** — a real learner-recorded study event with a timestamp | **Yes** — becomes historical Learning Evidence, provenance retained, `occurred_at` = `date` |
| `sr_reviews` (`result`, `step_before`, `step_after`, `reviewed_at`) | **observed evidence** — a real SR review event | **Yes** — historical SR-review evidence, provenance retained |
| `wrong_answers` (`mistake_reason`, `correct_reasoning`, `difficulty`, `tags`, `status`, `consecutive_correct`) | **learner-authored records** (partly evidence, partly current state) | **Partially** — the record is evidence (created at some time); `status` / `consecutive_correct` are current derived state |
| `user_topic_progress` (`is_completed`, `mastery_score`, `mastery_components`, `mastery_calculated_at`, `mastery_input_version`) | **current aggregate state** — no event trail behind it | **No** — import as a `MIGRATION_BASELINE` checkpoint, not fake events |
| `sr_items` (`current_step`, `next_review_date`, `status`, `lapse_count`) | **current SR state** — step-ladder, topic-scoped | **No** — convert to `GlobalSRState` via the M20 merge policy; the ladder history is partially in `sr_reviews` |

### M18.2 Classification (per the M12 A–G scheme, Learning slice)

| Data | Type | Backfill strategy | Live-change strategy | Verification |
|---|---|---|---|---|
| `study_sessions` | **D** append-only evidence | snapshot → historical evidence import (no re-emit) | tail: new sessions on `progress-api` → outbox → Spring evidence | count + per-user checksum of `(topic→concept, date, correct, wrong, blank)` |
| `sr_reviews` | **D** | snapshot → historical evidence import | tail via `sr_item` change facts | count + per-item review-sequence hash |
| `wrong_answers` | **C + D** | record → evidence + current mistake state | tail: create/update facts | count + per-record canonical hash; `status` parity |
| `user_topic_progress` | **C** current aggregate | snapshot → `MIGRATION_BASELINE` GLK + PreparationProgress checkpoint | tail: progress-delta facts re-derive both | GLK vs mastery invariant comparison; completion set parity |
| `sr_items` | **C** | snapshot → `GlobalSRState` via merge policy (M20) | tail: SR-item change facts | SR-due-set comparison (dates within tolerance); merged-item audit |

### M18.3 `preparation_id` introduction

Every current learner row is `user_id`-scoped. In the Learning target:

- **`PreparationProgress`** rows are created for the **one migrated Preparation**
  per user (M13.4).
- **`GlobalLearnerKnowledge`** and **`GlobalSRState`** are `user_id`-scoped
  (cross-Preparation) — they do **not** get a `preparation_id`; provenance on the
  contributing evidence carries `preparation_id` = the migrated Preparation.
- **Learning Evidence** rows carry `preparation_id` provenance = the migrated
  Preparation for all migrated evidence.

### M18.4 Concept mapping requirement

The M13.3 versioned `topic → concept` mapping is the join key for the entire
Learning migration:

- **1:1 topic→concept** — direct re-key.
- **1:many topic→concepts** — the topic's progress/evidence contributes to each
  mapped concept per a documented split rule (a domain decision, validated
  before Wave 7).
- **many:1 topics→concept** — the concepts' GLK / GlobalSRState **merge** (M19 /
  M20).
- **topic with no concept** — a concept is created in KE under governance during
  Wave 5; the mapping wave blocks Wave 7 until every learner-relevant topic maps.

### M18.5 Reconciliation for Learning (see M33)

| Compare | Method | Threshold |
|---|---|---|
| Evidence completeness | count + per-user checksum; provenance present on every migrated row | zero missing; zero fabricated |
| GLK vs legacy mastery | for each `(user, concept)`, the migrated GLK is consistent with the legacy topic-mastery (via mapping) within a documented tolerance; drift tracked | zero unexplained drift beyond tolerance |
| Global SR vs legacy `sr_items` | SR-due set (`next_review` within N days) matches within tolerance; every merged item has an audit record | zero unexplained divergence |
| Preparation readiness | `PreparationProgress` completion/readiness vs legacy `is_completed` / mastery | parity on completion; readiness within tolerance |
| Historical snapshot | no completed-Preparation report changes value after backfill | **exact** — zero change |
| Outbox / stream sequence | Spring Learning's per-stream `aggregate_version` is monotonic; no gaps | zero gaps |

### M18.6 Learning cutover & rollback

Per M17.4. Rollback preserves the one-writer invariant: `progress-api` is fenced
at cutover; rollback is traffic fallback to that fenced snapshot; Spring writes
since cutover are preserved and reconciled forward; `progress-api` is not
re-enabled as an authoritative writer.

### M18.7 Old schema retirement

Per M17.5.

---

## M19. GLK Migration

- **`GlobalLearnerKnowledge(user_id, concept_id)` is the learner's current
  cross-Preparation concept knowledge, including any global concept mastery
  (§FTA11 / §FTA12).**
- **Baseline strategy:** derive the best-possible current GLK from
  `user_topic_progress` via the versioned `topic → concept` mapping:
  - 1:1 → carry the topic mastery to the concept GLK, marked
    `provenance = imported_aggregate`.
  - many:1 (several topics → one concept) → combine per a documented
    aggregation rule (a domain decision, validated pre-Wave-7); record which
    legacy topics contributed.
  - concept with no legacy topic mastery → no GLK row (absence, not zero).
- **Do NOT change historical completed Preparation reports.** GLK is
  current-state; the historical report reads the Learning-owned Preparation
  Readiness sealed snapshot (M13.4 creates one at migration time for the migrated
  Preparation, pinned to `CurriculumVersion v1` / the KPSS `ExamVersion`).
- **Incomplete evidence:** where the mapping or the aggregate is uncertain, the
  GLK row carries an explicit `confidence = migration_estimate` / provenance
  marker; downstream (AI, dashboards) treat it as an estimate until real evidence
  accrues.
- **Point-in-time global knowledge** is **not** served from a Preparation
  snapshot (§FTA12). Until an optional Learning-owned GLK checkpoint capability
  exists, point-in-time global state = Learning Evidence replay; migrated
  aggregate baselines have no pre-migration evidence, so pre-migration
  point-in-time global queries return "insufficient historical evidence," not a
  fabricated value.

```mermaid
flowchart LR
    UTP["user_topic_progress (mastery_score, mastery_components) — CURRENT AGGREGATE, no event trail"] --> MAP["versioned topic → concept mapping (M13.3)"]
    MAP --> AGG{"cardinality?"}
    AGG -->|"1:1"| C1["GLK(user, concept) = topic mastery · provenance=imported_aggregate"]
    AGG -->|"many:1"| C2["GLK(user, concept) = documented aggregation of contributing topics · record contributors"]
    AGG -->|"topic w/o concept"| C3["concept created in KE under governance (Wave 5) → then map"]
    C1 & C2 --> BASE["GLK MIGRATION_BASELINE — marked confidence=migration_estimate"]
    BASE -. "NEVER emitted as fake study sessions · NEVER rewrites a completed Preparation report" .- BASE
```

---

## M20. Global SR Migration

**The hardest single data transform.** Current SR is a **topic-scoped
step-ladder** (`sr_items.current_step`, `ref_type ∈ {topic, wrong_answer}`,
`next_review_date`, `status`, `lapse_count`). Target is **`GlobalSRState(user_id,
concept_id)`** — one memory/forgetting state per canonical concept per learner
(§FTA11).

### M20.1 The merge problem

A learner studying "rational numbers" for KPSS today has **one** `sr_items` row
(topic-scoped). In the target, that maps to a concept. But if the migration ever
produces **two** legacy SR items mapping to the **same** canonical concept
(e.g. a topic split, or `topic` + `wrong_answer` items for the same concept),
the target must **not** create two forgetting clocks.

### M20.2 Merge requirements (the exact algorithm is NOT decided by Phase 15 — it is a later migration / domain-runbook decision, validated before this step runs)

**Phase 15 does not choose the merge algorithm.** No `min` / `max` / `earliest`
/ `latest` / `lower-step` (or any other) rule is selected in this roadmap. What
Phase 15 *does* lock is the set of requirements the eventual algorithm must
satisfy:

| Requirement | Detail |
|---|---|
| Exactly one resulting state | when multiple legacy SR items map to one `GlobalSRState(user_id, concept_id)`, the migration produces **exactly one** global memory/forgetting state for that concept — never two forgetting clocks |
| Deterministic | the same legacy input always produces the same merged output |
| Explicit provenance | every contributing legacy `sr_items` id (and `ref_type`) is recorded on the resulting state |
| Per-concept audit / reconciliation record | every merged concept gets an audit record naming its contributors and the applied rule |
| Frozen fixtures | the algorithm is exercised against a frozen, versioned fixture set covering 1:1, many:1, `wrong_answer`-ref, and non-`aktif` cases |
| Domain-owner validation | the Learning domain owner signs off on the algorithm and its fixture outcomes |
| Representative human review | a representative sample of real merged concepts is reviewed by a human before execution |
| `wrong_answer`-ref items | the concept is resolved via the `wrong_answer.topic_id` → concept mapping and folded into the same `GlobalSRState(user_id, concept_id)` |
| Non-`aktif` legacy items (`status != aktif`) | do not seed an active memory state; record as historical |
| `sr_reviews` history | preserved as Learning Evidence with `preparation_id` provenance = the migrated Preparation, regardless of the merge outcome |

**Locks for this step:**

- **Do NOT casually duplicate forgetting state** — one forgetting clock per
  canonical concept per learner.
- **The merge algorithm is a domain decision**, validated against the frozen
  fixture set + domain-owner sign-off + a representative human sample **before**
  the migration step is allowed to run. It stays an **open decision** in the
  register (M42, status: *algorithm OPEN*) until that runbook decision is made.
- A **Preparation-specific SR priority** (`PreparationConceptPriority`) may be
  seeded from Planner context, but it is a scheduling-urgency layer, **not** a
  second forgetting state.

```mermaid
flowchart TD
    SRI["sr_items (topic-ladder, per user) + sr_reviews (history)"] --> MAP["topic / wrong_answer → concept mapping"]
    MAP --> GRP["group legacy SR items by (user_id, concept_id)"]
    GRP --> N{"how many legacy items → this concept?"}
    N -->|"1"| ONE["conversion per the validated spec → memory-state seed"]
    N -->|">1"| MERGE["DETERMINISTIC merge per the validated algorithm (NOT chosen by Phase 15 — see M20.2 / M42) · exactly one resulting state · per-concept MERGE-AUDIT record of every contributor"]
    ONE & MERGE --> GSR["GlobalSRState(user_id, concept_id) — ONE forgetting clock"]
    SRI -->|"sr_reviews"| EV["Learning Evidence (SR-review) with preparation_id provenance"]
    GSR -. "NEVER two forgetting clocks for the same concept · algorithm validated (fixtures + domain owner + human sample) pre-execution" .- GSR
    PCP["PreparationConceptPriority(preparation_id, concept_id) — optional urgency layer, NOT a forgetting state"]
```

### M20.3 Verification

SR-due-set comparison (legacy `next_review_date` set vs target scheduled set,
within a documented tolerance); every merged concept has a merge-audit record;
zero concepts with more than one active memory state; `sr_reviews` count parity
in the evidence stream.

---

## M21. Wave 8 — Planner

Migrates after Learning event contracts stabilize (the current cron reconciles
Planner from Learning events).

```mermaid
flowchart LR
    L0["LEGACY: planner-api (program_days, tasks, carryover, day sealing) — cron-reconciled from Progress"] --> SH["Spring Planner SHADOW consumes current authoritative state + planner.* / learning.* events"]
    SH --> CMP["compare DETERMINISTIC outputs: carryover accounting · day-seal state · task transitions · generated program"]
    CMP --> ST["migrate ACTIVE plan state (current program_days + tasks for the migrated Preparation)"]
    ST --> SEAL["seal HISTORICAL day/task state as Planner-owned owner-local records (M13.4 / M18) — pinned, immutable"]
    SEAL --> CUT["CUTOVER: Planner commands route to Spring; planner-api fenced"]
    CUT --> RET["planner-api → read-only adapter → retired"]
```

| Aspect | Decision |
|---|---|
| Determinism | Planner logic (`@kpss/planner-program`) is deterministic — the shadow can be compared exactly against the legacy output for the same inputs |
| Active plan state | current `program_days` + `tasks` for the migrated Preparation → migrated to Spring Planner, keyed `(preparation_id, date, task)` |
| Historical / sealed days | `program_days.closed_at != null` → sealed Planner-owned historical records (owner-local, M14 / M18) |
| Carryover accounting | parity check: total carryover in vs out matches legacy before and after |
| AI independence | **AI must not become a migration dependency for Planner.** Planner's deterministic logic runs standalone; AI suggestions route through `Planner Command` post-cutover only |
| Cron | the Planner slice of the nightly cron (`processWorkItems` day-close) moves to a Spring Planner worker + the dispatcher (M31) |
| Rollback | traffic fallback to fenced `planner-api`; Spring writes since cutover preserved; forward-fix after the window |
| Exit gate | Spring Planner authoritative; carryover parity; sealed-day history intact; cron slice moved; `planner-api` retired *(Production authority, cron move & `planner-api` retirement remain `EXTERNAL` under `W8-EXT-CUTOVER` / `W8-EXT-CRON-MOVE` / `W8-EXT-RETIRE`.)* |

> **Wave 8 reality corrections & local closure status (`2026-12-14`, `WAVE8_EXECUTION_BRIEF.md` C1–C19, `WAVE8_CLOSURE.md`):**
> - **Legacy reality (C1–C19):** Core cron does not consume `learning.*` events; `temporary-progress-planner-reconcile.ts` is a synchronous BFF seam and `planner-api` is the single business writer (cron calls `planner-api` HTTP). `@kpss/planner-program` is a fixed 82-day / 399-task dataset ending `2026-10-04` (`W8-HUM-PROGRAM-CYCLE` open / `NEEDS_HUMAN`). Legacy `planner-api` uses own DB + TEXT subject/topic keys (`domain_outbox` bound 262,144 B), does not enforce sealed-day immutability outside `sealDay` (`C7`, `W8-HUM-SEALED-DAY-POLICY` open / `NEEDS_HUMAN`), and resets `carry_count = 0` on `declareRestDay` (`C19`, exact parity mirrored as `REST_DAY` links).
> - **Local `DEV_READY(8)` qualification (local, non-authoritative, off by default):** `platform-planner` (`V020__provision_planner.sql`, lossless mirrors, append-only `planner_sealed_day` / `planner_post_seal_change`), `planner.get-planner-baseline` v1 (`PLANNER_BASELINE_ONLY_CALLER_IDS`), `planner.program-day.state.changed` v1 / `planner.task.state.changed` v1 facts on `planner_fact_stream`, off-by-default `planner-api` platform relay, backfill runner, unwired shadow consumer, bit-exact Java domain ports, reconciliation parity CLI (`W8-K`), local writer fence drill (`W8-N`), and cross-runtime `W8-X` are built and locally qualified (`DEV_READY(8) — PASS, CLOSED` in `WAVE8_CLOSURE.md`).
> - **Unchanged legacy ownership & carve-outs:** `planner-api` remains the sole authoritative runtime (`LEGACY_AUTHORITY`), `W8-OWN-1` / `W8-OWN-2` / `W8-HUM-*` stay carved out, and all `W8-EXT-*` production gates stay `DEFERRED` / `BLOCKED` in `DEFERRED_EXTERNAL_GATES.md` §4F.

---

## M22. Wave 9 — Assessment

**High-risk authority transfer AND largely greenfield.** `exams-api` today stores
user-entered practice-exam results (denemeler), not an attempt/grading engine.

### M22.1 Prerequisites

- Wave 5 Question Bank publication contracts + the Assessment attempt-serving
  snapshot + the secure grading artifact plane.
- Wave 3 `preparation_id` + version pinning (attempts pin `question_version_id`).
- Wave 7 Learning event contracts (results fold into
  `PreparationProgress` / `GlobalLearnerKnowledge` / `GlobalSRState`).

### M22.2 What migrates vs what is built

| Element | Current | Action |
|---|---|---|
| Practice-exam results (`exams`, `exam_subject_results`, `exam_topic_results`) | user-entered totals + per-subject/topic breakdown (`exams.id` UUID PK, no `auth.users` FK in `exams-api` DB; `C1`) | **MIGRATE** as historical `MIGRATION_BASELINE` Assessment results (`id = exams.id`, local `W9-H` proven; production backfill deferred to `W9-EXT-PROD-HISTORICAL-BACKFILL`) — **no fabricated attempts or per-question answers** |
| Net / scoring calculator (`EX/domain/net-calculator.ts` + `src/domain/net.ts` copy; `C2`) | in `exams-api` (copied in Core `src/domain/net.ts`); `exam_topic_results` carries no net | scoring **config** -> Exam Catalog (`ExamScoringPolicy`, `V022`, local off by default); calculation parity in Spring Assessment (`W9-D`/`W9-R`, local `DONE_LOCAL`) |
| Attempt engine (attempts, answers, submission, grading) | **does not exist in `exams-api`** (no live attempt engine; `game-api` runs `hizli-tur` rounds via `content-api`; `C3`/`C4`) | **BUILD** greenfield in Spring Assessment (`platform-assessment`, `V021`, local off by default, non-authoritative) |
| Secure grading | **does not exist in production** (answer keys exist in `@kpss/study-content` served to `game-api`, KE `assessment` blocks, `game_sessions.items`, and — local only — Wave 5 QB secret table + Wave 9 `assessment.grading_key`) *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)* | **BUILD** — consumes Wave 5/9 pinned attempt-serving snapshot + `grading_key` (never queries live QB DB; `W9-S`/`W9-E` local) |
| Trend inputs (cron) | `exams-api` (`getCronTrendInputs` <- `systemGetTrendInputs`; tie-break beyond `created_at` open `W9-OWN-1`, `C9`) -> Core cron -> insights | Spring `TrendInputProjection` runs locally in shadow with `CLEAN` parity (`DONE_LOCAL_SHADOW`); cron stays in Node (`src/application/cron.ts`) until `W9-EXT-CUTOVER` |

### M22.3 Active attempt cutover rule

**Do NOT split one active attempt across old and new Assessment owners.**

- Today there is **no live attempt engine** in `exams-api` (`D-W9-9`), so there are **no active attempts**
  to grandfather — new attempts would start on Spring Assessment only once cutover authority is granted under `W9-EXT-CUTOVER`.
- **If** a lightweight quiz/attempt flow is introduced on `exams-api` before
  Spring Assessment cutover (not currently present): **grandfather** — active
  legacy attempts complete on the legacy engine; new attempts start on Spring once cutover is active.
  Resumable cross-engine attempt migration is only allowed with a captured
  immutable snapshot and proven grading parity, and is **not** the recommended
  path.

### M22.4 Migration

```mermaid
flowchart LR
    L0["LEGACY: exams-api practice-exam RESULTS (user-entered) + net calculator"] --> HIST["MIGRATE: historical denemeler -> Assessment MIGRATION_BASELINE results (origin marked; no fabricated attempts/answers)"]
    L0 --> CFG["scoring config -> Exam Catalog ExamVersion"]
    GF["greenfield: Spring Assessment attempt engine — attempts, answers, submission, deterministic grading, secure artifacts"] --> SHW["shadow test cases: known question sets -> expected results vs Spring grading"]
    SHW --> PAR["result parity + grading parity on the frozen fixture set"]
    PAR --> CUT["CUTOVER (W9-EXT-CUTOVER): new attempts -> Spring Assessment; exams-api -> read-only historical adapter"]
    CUT --> FOLD["assessment.attempt.completed -> Learning folds (W9-OWN-1 carved out)"]
    CUT -. "Assessment NEVER queries the live Question Bank authoring DB — uses the pinned attempt-serving snapshot + grading_key" .- GF
    CUT --> RET["exams-api trend-input cron -> Spring Assessment worker (W9-EXT-CUTOVER); exams-api retired (W9-EXT-RETIRE-EXAMS-API)"]
```

| Aspect | Decision |
|---|---|
| Historical denemeler | preserved as `origin = MIGRATION_BASELINE` results with the original date (`W9-H` local `DONE_LOCAL`; production backfill deferred to `W9-EXT-PROD-HISTORICAL-BACKFILL`); feed historical trend inputs |
| Version binding | new attempts pin `question_version_id` (`W9-S`, 487/487 pinned locally); historical results reference `BaselineTarget.KPSS_V1` (`ExamVersion`, `C5`) |
| Result parity | Spring grading matches both legacy net calculator copies across every frozen fixture (`W9-D`/`W9-R` `DONE_LOCAL`) |
| Grading parity | deterministic MCQ grading only (no LLM, §AI17); `24/24` fixture parity in `W9-E` / `W9-X` (`DONE_LOCAL`) |
| Rollback | off-by-default flags + disabled relay verified locally (§3.6); traffic fallback to fenced `exams-api` + forward-fix deferred to `W9-EXT-CUTOVER` |
| Exit gate | `DEV_READY(9)` local qualification only (`WAVE9_CLOSURE.md`); production authority, writer fence, traffic switch, trend cron move & retirement deferred to `W9-EXT-CUTOVER` / `W9-EXT-RETIRE-EXAMS-API` |

> **Wave 9 closure note (`DEV_READY(9) — PASS, CLOSED` in `WAVE9_CLOSURE.md`, `2026-12-15`):**
> - **Legacy reality (`C1`–`C15`):** `exams-api` owns historical denemeler (`exams.id` UUID PK, `UNIQUE(id, user_id)`, no `auth.users` FK in `exams-api` DB; `C1`), shares net calculation logic with `src/domain/net.ts` (`C2`), and has no attempt engine (`C3`/`C4`). Core cron (`src/application/cron.ts`) calls `getCronTrendInputs` -> `systemGetTrendInputs` with tie-break beyond `created_at` open (`C9`).
> - **Local `DEV_READY(9)` qualification (local, off by default, non-authoritative):** `platform-assessment` (`V021`, `pinned_question`/`grading_key`, attempt engine, deterministic grading, backfill, parity CLI, shadow `TrendInputProjection`, `assessment.attempt.completed` v1 outbox), `platform-exam-catalog` (`V022` `ExamScoringPolicy`), read-only `exams-api` `historical-results-baseline` route (`W9-B`), `W9-N` local fence/census, and cross-runtime `W9-X` are qualified locally (`no stage is EXTERNAL_CERTIFIED`).
> - **Unchanged authority & carve-outs:** `exams-api` stays `LEGACY_AUTHORITY`, `assessment.targetProvisioned` stays `false`, Learning fold / review projection / blueprint-timer / multi-Preparation / trend tie-break stay carved out (`W9-OWN-1`, `W3-OWN-2`), and all external cutover/pipeline/CI/backup/retirement gates stay `DEFERRED` or `BLOCKED` in `DEFERRED_EXTERNAL_GATES.md` §4G.

---

## M23. Assessment Deep Dive

| Question | Repo-verified answer / roadmap decision |
|---|---|
| Current question source | 487 practice questions with answer keys live in `@kpss/study-content`, served by `content-api` to `game-api` only (service-authenticated `internal-game` route); **no distinct Question Bank** in production (Wave 5/9 local `DEV_READY` are off by default and non-authoritative); `exams-api` stores results, not questions *(fact corrected 2026-11-13, W5-O; `WAVE6_EXECUTION_BRIEF.md` C1 / C2)* |
| Current answer-key handling | `exams-api` has no grading path (`C3`/`C4`); answer keys are stored in `@kpss/study-content` (`correct` / `correctIndex`), in KE `assessment` blocks, in `game_sessions.items` (`game-api` grades `hizli-tur` server-side), and locally in `question_bank.question_version_secret` / `assessment.grading_key` (never exposed to learner payloads) |
| Current attempt storage | **none in `exams-api`** — `exams` rows (`id` UUID PK, no `auth.users` FK; `C1`) are user-entered totals + `exam_subject_results` / `exam_topic_results` (tagged `legacy_subject_id`/`legacy_topic_id`) breakdowns |
| Target secure artifact | Wave 5 builds `QuestionVersion` -> (Content Delivery) general/practice artifact · (Assessment) attempt-serving snapshot · (Question Bank secure plane) derived key materialized via `PinningBackboneReader` into `assessment.{pinned_question,grading_key}` (`W9-S`, local `DONE_LOCAL`) |
| Current active attempts | **none in `exams-api`** — nothing to grandfather today (`D-W9-9`) |
| Grandfather strategy | N/A today; if an interim quiz flow appears before `W9-EXT-CUTOVER`, grandfather-on-legacy + new-on-Spring |
| Version binding | attempts pin `question_version_id` and `ExamScoringPolicy` (`V022`); historical results reference `BaselineTarget.KPSS_V1` (`ExamVersion`, `C5`) |
| Result parity | frozen fixture set (`24/24` + net fixtures); Spring grading matches both `EX/domain/net-calculator.ts` and `src/domain/net.ts` (`W9-D` / `W9-R`, `DONE_LOCAL`) |
| Grading parity | deterministic only; server-side (`assessment.grading_key` grader role only); learner payload keys zero (`R7`, `DONE_LOCAL`) |
| Shadow test cases | known question sets with known correct answers -> run through deterministic grading & `W9-R` reconciler -> `CLEAN` (`W9-E` / `W9-R` / `W9-X`) |
| Cutover | new attempts -> Spring and `exams-api` -> historical read-only adapter ONLY under `W9-EXT-CUTOVER` (blocked under `DEV_READY(9)`) |
| Rollback | off-by-default flags verified locally (§3.6); traffic fallback to fenced `exams-api` + forward-fix deferred to `W9-EXT-CUTOVER` |
| Historical reads | production historical denemeler remain in `exams-api` (`LEGACY_AUTHORITY`); local `W9-H` backfill (`MIGRATION_BASELINE`) + `W9-P` results route proven in `DEV_READY(9)` |

---

## M24. Wave 10 — AI Boundary Hardening

**AI stays Node. It is NOT rewritten into Spring. The migration is boundary
hardening.**

| Audit target (repo evidence) | Current | Target |
|---|---|---|
| AI reads domain state | `getProgressAiContext` / planner / exams / settings AI-context edge endpoints (a per-domain fan-out) | **AI Learner-Context projection** (`(user_id, preparation_id)`-scoped, event-fed, freshness-aware) + approved owner Queries where correctness requires |
| AI orchestration location | split: `src/application/ai/` in Core + `ai-api` persistence | consolidated into the `ai-api` Node service (AI Platform) |
| AI mutations | (currently limited) | `AI → validated structured args → owner-domain Command → owner authz → owner invariant → commit` (§AI4); model-supplied foreign scope rejected |
| Retrieval | structured domain summaries; embeddings provider exists, **no RAG wired** | learner-facing retrieval from the published / delivery-ready learner-safe plane only (§AI12); secure assessment material never enters learner AI |
| Provider | NVIDIA NIM single provider, deterministic keyword router | keep as current implementation evidence; provider abstraction + capability routing already present |

```mermaid
flowchart LR
    subgraph BEFORE["CURRENT"]
      AIO["Core src/application/ai + ai-api"] -->|"getAiContext fan-out"| PROG["progress-api"] & PLAN["planner-api"] & EXAM["exams-api"] & SET["settings-api"]
    end
    subgraph AFTER["TARGET"]
      AIP["AI Platform (ai-api, Node) — orchestration consolidated"] --> PROJ[("AI Learner-Context projection (user_id, preparation_id)")]
      AIP -->|"mutation: validated args → owner Command"| OWN["owning contexts (Spring / Node)"]
      AIP -->|"retrieval"| PUB[("published / delivery-ready learner-safe plane")]
      AIP -. "NEVER a foreign domain DB · NEVER live authoring · NEVER secure assessment material" .-x OWN
    end
    BEFORE ==>|"Wave 10 — hardening, not rewrite"| AFTER
```

**Exit gate:** no AI foreign-context fan-out (projection or owner Query only) · AI
mutations route through owner Commands · retrieval from published planes only · AI
orchestration consolidated in `ai-api` · AI outage does not block Learning /
Planner / Assessment (regression test).

**Local vs external (§M8.1).** AI boundary hardening is `DEV_READY`-qualifiable
with a local / mock / hermetic AI provider: the projection contract, the
`AI → validated args → owner Command` path, the published-plane retrieval
boundary, and the outage-isolation regression test are all provable locally with
no external credentials or network. **Wave 10 closure note:** `DEV_READY(10)` —
**PASS, CLOSED** locally (`WAVE10_CLOSURE.md`, fake providers and local services
with synthetic credentials only, flags off by default, Core fallback retained under
`W10-OWN-3`, no stage is `EXTERNAL_CERTIFIED`; external gates deferred to
`DEFERRED_EXTERNAL_GATES.md` §4I and `W10-HUM-*` policies remain open). **Live
provider / model evaluation** (the §AI-required evaluation against a real model set)
is `EXTERNAL_CERTIFIED` work — it needs real provider credentials and network and
is deferred accordingly (`W10-EXT-LIVE-MODEL-EVAL`). AI target ownership (`ai-platform`
= Node, no educational business truth, currently `LEGACY_AUTHORITY`) is unchanged.

---

## M25. Wave 11 — Node Domain Ownership Cleanup

The contexts that **stay Node** still need final target ownership boundaries.
"They all use Node" is not a reason to leave them as one shared-core
pseudo-domain.

| Context | Current | Cleanup action | Physical deployment |
|---|---|---|---|
| **Content Delivery** (`content-api`) | serves `@kpss/study-content` `g0` + one-shot materializer (no DB, no Core KE read; W6 C1/C2); Core `/notlar` also reads `docs/content` locally | published-plane contract formalized (`CONTENT_DELIVERY_PUBLISHED_PLANE.md`, `W11-CD`); Core `/notlar` path fenced (`W11-OWN-6`) | stays a separate Node service |
| **Social** (`social-api`) | own DB, own service; bearer-only inbound (C1); `social_notifications` inbox stays in Social (`W11-OWN-1`) | built Social-owned moderation (`social_moderators`, `social_reports`, `social_moderation_actions`, local CLI, `W11-OWN-2`) + transactional `social_outbox` (`notification.created`) | stays separate |
| **Notifications** (`notifications-api`) | greenfield context in Wave 11 (in-app `social_notifications` inbox remains in Social, C6 / `W11-OWN-1`) | **BUILT locally** (`DEV_READY(11)`, off by default): own DB, durable record, per-channel `mock-push`/`mock-email` workers, `platform_event_backbone` consumer (`notification.created`); business tx never sync-depends on a provider | new Node service (local only, off by default) |
| **Game Core** (`game-api`) | own DB, single-player `hizli-tur` quiz rounds (C3), bearer inbound + outbound service-auth to `content-api` (C1) | added idempotent `FinalizeGameSession` contract + transactional `game_outbox` (`game.session.completed`) + `finishSessionOutcome` (`DEV_READY(11)`, off by default) | stays separate |
| **Preferences** (`settings-api`) | own DB (+ W3/W7/W8 ownership debt `W11-OWN-3`) | `public.settings_refresh_schedule` split out (byte-compatible, `W11-P`); "move to dispatcher" = **PARTIAL** (blocked on `D5` §M31 dispatcher & `W11-HUM-C7` import hole) | stays separate |
| **External Integrations** (`@kpss/external-integrations`) | boundary library built locally (SSRF-safe fetch, OAuth state/PKCE, webhook verifier, credential envelope, `MockProvider`) | local boundary & contract tests green; zero DB / zero runtime consumer; live OAuth/webhook round-trip & KMS deferred (§4H) | new workspace package / future Node service |

```mermaid
flowchart TB
    subgraph BEFORE["CURRENT (Node)"]
      CD0["content-api (static @kpss/study-content, no DB)"]; SO0["social-api"]; N0["notifications: NONE"]
      GC0["game-api"]; SET0["settings-api"]; EI0["external integrations: thin/none"]
    end
    subgraph AFTER["TARGET (Node) — each: own domain model + contract + schema/role, no cross-context table access"]
      CD1["Content Delivery — published-plane contract, no live KE"]
      SO1["Social — owns its OWN membership/moderation authz (no central authz table)"]
      N1["Notifications — NEW context: durable record + per-channel workers; business tx never sync-depends on a provider"]
      GC1["Game Core — + stable idempotent FinalizeGameSession contract (Wave 12 prerequisite)"]
      SET1["Preferences — hardened; cron scheduling state → dispatcher"]
      EI1["External Integrations — defined boundary (OAuth state · adapters · webhook normalization · SSRF-safe fetch); populated as needed"]
    end
    BEFORE ==>|"Wave 11 — ownership cleanup (co-packaging allowed; extraction stays cheap)"| AFTER
```

**Physical service count:** the roadmap does **not** require 17 physical services.
Same-runtime contexts may be co-packaged initially, provided each has a distinct
domain model, an explicit contract, its own logical datastore boundary (schema +
role), no cross-context table access, and a cheap extraction path (§DP3).

**Local vs external (§M8.1) — External Integrations.** The External Integrations
context boundary (OAuth state model, provider adapters, webhook normalization,
SSRF-safe outbound fetch) is `DEV_READY`-qualifiable with **mock providers and
local webhook contract tests**. A **live OAuth / webhook round-trip
certification** against a real third-party provider is `EXTERNAL_CERTIFIED` work
and is deferred until real provider credentials and a reachable callback
endpoint exist. Target ownership of the context is unchanged.

> **Wave 11 closure note (`W11-O`, `DEV_READY(11) — PASS, CLOSED (WAVE11_CLOSURE.md)`):** Wave 11 (C1–C12) is locally qualified (`DEV_READY(11)` `PASS`, off by default, no production deployment) on `EV11` (`8bc571be`) and `W11-V`; E6 Preferences dispatcher transfer stays `PARTIAL` (`D5` + `W11-HUM-C7`); all six Wave 11 Node contexts stay `LEGACY_AUTHORITY` with external gates deferred to `DEFERRED_EXTERNAL_GATES.md` §4H (and zero production cutover authorized).

---

## M26. Wave 12 — Realtime Game / Go

**Greenfield. Last. Do NOT first rewrite ordinary realtime into Go — only the
active game session state.**

### M26.1 Prerequisites

- Game Core (`game-api`) exposes a **stable idempotent `FinalizeGameSession`
  contract** (`DONE_LOCAL` in Wave 11, `DEV_READY(11)`, `WAVE11_CLOSURE.md`, off by default).
- The Go foundation baseline (M9.7).
- General Realtime Delivery (Node capability, §RT4 — *capability, not a bounded context, C8 / `W11-OWN-5`*) — **out of Wave 11 scope** (no realtime transport was built in Wave 11; in-app delivery stays pull `GET` and notification feed stays in `social-api`, `W11-OWN-1`).

### M26.2 Incremental rollout

```mermaid
flowchart TD
    GC["Game Core FinalizeGameSession contract stable + idempotent (session_id + finalization version)"] --> DEV["Go game server development (session state machine · checkpoint/rebind · finalize client)"]
    DEV --> LOAD["synthetic + load/soak tests (connection storm · tick-loop latency · bounded per-node caps)"]
    LOAD --> INT["internal matches (staff)"]
    INT --> SHDW["shadow / non-ranked matches — Go runs the session; NO durable reward; compare against a legacy path or expected outcomes"]
    SHDW --> CAN["small canary cohort — ranked matches, Go authoritative for the ACTIVE session only"]
    CAN --> BROAD["broader rollout by cohort flag"]
    BROAD --> RET["legacy live-game path retired"]
    CAN -. "ONE live session = ONE authoritative game-state owner · Go NEVER writes Game Core DB · Game Core dedup is the final safety boundary" .- CAN
```

### M26.3 Cutover invariant

For one live session: **one active authoritative game-state owner.** Two game
engines both able to finalize rewards is prohibited. If a legacy live-game path
exists, it is disabled for a cohort at the same moment Go becomes authoritative
for that cohort. **Game Core's `FinalizeGameSession` dedup (on `session_id` +
finalization version) is the final safety boundary** — even a
migration-induced duplicate finalize produces exactly one durable effect.

**Wave 12 closure note:** `DEV_READY(12)` — **PASS, CLOSED** locally (`WAVE12_CLOSURE.md`, `C1`–`C10`, `go1.27.4` stdlib-only + PG17 `EV12` + `W12-V --go-required` green `E1`–`E13` PASS / `E14` `NOT_APPLICABLE`; `GAME_RESERVE_COMMAND_ENABLED` & `GAME_FINALIZE_COMMAND_ENABLED` off by default; `W12-HUM-CGO` `-race` gap & external stages deferred to `DEFERRED_EXTERNAL_GATES.md` §4J; `W12-OWN-1..6` carved out; zero production deployment; `realtime-game` & `game-core` keep `LEGACY_AUTHORITY`).

---

## M27. Wave 13 — Legacy Retirement / Enforcement

**The final cleanup wave. Nothing is deleted before its context's stabilization
window closes and all consumers have migrated.**

**Special hard dependency (§M8.1).** Wave 13 is **not** permitted to advance
beyond **analysis**, **retirement-plan drafting**, and **non-destructive dry-run
tooling** until **all** prerequisite production contexts are
`EXTERNAL_CERTIFIED` **and** have completed their real production cutovers
(`TARGET_AUTHORITY` + verified writer fencing + passed stabilization window). A
`DEV_READY` pass on a later implementation wave does **not** unlock any
retirement step. **No physical legacy table / schema / credential deletion may
occur — even locally — merely because later implementation waves exist.** The
existence of later local work is not evidence that an earlier context has cut
over in production.

| Retire | Precondition | Enforcement after |
|---|---|---|
| Legacy domain write paths (`progress-api`, `planner-api`, `exams-api` mutations; Core KE mutations) | context `LEGACY_RETIRED`; stabilization window passed | boundary test + no route exists |
| Old service DB credentials + write roles | context fenced + stabilized | credential revoked; DB network ACL enforces logical ownership |
| `x-service-auth` shared-secret path | workload identity Stage 4 complete on all callers | boundary test rejects any request without a verifiable workload principal |
| `service_role` on normal application / runtime paths | every runtime path authenticates with workload identity; `service_role` retained only for explicitly authorized privileged administrative / migration / recovery / maintenance capabilities | CI check: `service_role` absent from normal application / runtime paths; remaining uses are least-privilege, audited, scoped, non-browser, and not a generic domain runtime identity |
| Plain `x-user-id` / `userId`-param delegation | all callers pass a bounded signed delegation or the resource owner verifies the token directly | boundary test |
| Direct cross-domain queries | all extracted; adapters removed | `check-core-runtime-boundaries.ts` + a DB-connection-audit test: no service connects to another context's DB |
| Old Vercel cron slices | each slice moved to its target worker + the dispatcher | the nightly cron is removed or reduced to a dispatcher trigger only |
| Old event schemas | deprecation window passed; all consumers on the new envelope | schema registry rejects the old form |
| Compatibility aliases (`legacy_topic_id → concept_id`, `legacy_user → preparation_id`, `legacy_ke_artifact → content_version_id`) | no consumer resolves through them for a window | maps archived (not deleted — audit value), then dropped |
| Migration shadow tables + dual-read adapters | all cutovers stable | removed |
| Migration credentials / tooling | migration complete | revoked; tooling archived |
| `daily_metrics`, `workbook_cards` residuals | reclassified / extracted per M2.3 | removed |
| `profiles` table | reduced to nothing beyond what Account Lifecycle / KE own | dropped or repurposed |
| `auth.users` FK cascade | Account Lifecycle deletion workflow live (M40) | schema migration removes the FK; `user_id` is a plain UUID |

```mermaid
flowchart TD
    S["context = TARGET_AUTHORITY, STABILIZING window passed"] --> A["all consumers migrated off the legacy contract/path"]
    A --> B["1. remove legacy domain write routes/paths"]
    B --> C["2. revoke old service DB write role (keep SELECT for the read-only adapter window)"]
    C --> D["3. LEGACY_READ_ONLY window — historical reads via the adapter"]
    D --> E["4. all historical reads served from the target (or archived) — no adapter consumer for a window"]
    E --> F["5. drop legacy tables (topological, 0051-style) · archive then drop identity maps · remove shadow tables + dual-read adapters"]
    F --> G["6. revoke migration credentials · archive migration tooling"]
    G --> H["7. remove x-service-auth path · remove plain userId params · remove service_role from all normal application/runtime paths (restrict to explicitly authorized privileged admin/migration/recovery/maintenance capabilities) · remove auth.users cascade FKs"]
    H --> I["8. CI enforces: no cross-context DB access · workload identity required · no plain x-user-id · no universal secret · service_role absent from normal application/runtime paths · every context TARGET_AUTHORITY or LEGACY_RETIRED"]
    I --> J["context = LEGACY_RETIRED"]
```

**Final enforcement (CI-gated):** no cross-context DB queries · workload identity
required · contract tests green · no plain `x-user-id` · no universal secret ·
`service_role` **absent from normal application / runtime paths** (restricted to
explicitly authorized privileged server-side administrative / migration /
recovery / maintenance capabilities — least privilege, audited, scoped,
non-browser, not a generic domain runtime identity, not used to bypass business
authorization) · every context in `LEGACY_RETIRED` or `TARGET_AUTHORITY` · the
migration signal set converted to steady-state signals.

> **Wave 13 closure note (`DEV_READY(13)` — `PARTIAL`, CLOSED `2026-12-15` in `WAVE13_CLOSURE.md`):**
> **local preparation only; zero retirements; every retirement row `EXTERNAL`.**
> - **Evidence & scope (`D-W13-1`–`D-W13-15`):** Closed on `EV13` (`b0b3f2342f678b60a25f0c3850cfd9ec174d38bd`) and `W13-CG` (`retirement-readiness-gate.ts`, `verdict: PASS`). Delivered locally (`R-28`–`R-33`): `WAVE13_RETIREMENT_PLAN.md` (`R-01`–`R-33`, all `R-01`–`R-27` physical rows `EXTERNAL` / `HUMAN` `R-21`), auth-census CI ratchet (`LIT_SERVICE_AUTH=4`, `LIT_SERVICE_ROLE=5`, `LIT_USER_ID=1` `REDACTION_LIST` only / `0` `RUNTIME`, `SYM_SERVICE_AUTH=41`) + report-only `RPT_USERID_DELEGATION`, legacy-code import-edge ratchet (`24` edges), injected-env DB connection audit + `node-event-backbone` (`EVENT_BACKBONE_DATABASE_URL`, `D-W13-15`), read-only `w13_scratch_*` dry-run tools (`drop-plan`, `identity-map-archive`, `revocation-checklist`), F-JSONB writer fixes (`analytics-api`, `planner-api`, `exams-api`) + Core KE fact probe (`payload=object`, `envelope=object`, `stringRowBehavior=refuses`, `W13-K-fix` not needed), and F5 script-path / W5-F24 required-mode fixes (`E7` `PARTIAL` on `W13-F-F5-OUTSIDE-IMAGE`).
> - **Roadmap reconciliations (`C1`–`C11`, `WAVE13_EXECUTION_BRIEF.md` §1):**
>   - `C1`: `domain_outbox` (`0053` `account.registered` trigger + `registration-relay.ts`) is not producerless and stays `ACTIVE_RESIDUAL` until `W2-EXT-STAGE6-CANARY` + `W13-EXT-CORE-RESIDUAL-RETIRE` (`R-15`).
>   - `C2`–`C3`: "no physical deletion" means no **further** deletion post-`0051`; `daily_metrics` is already physically dropped (`removable: true`); `workbook_cards` is live pending extraction target (`W13-HUM-WORKBOOK-TARGET`).
>   - `C4`: Missing rows (`R-18`–`R-27`: `write_rate_limits`, Insights `analytics-api` split per §M5 with no governance key `D-W13-11`, Core AI fallback `R-20`, dropped Drizzle exports `R-21`, `allowedLegacyFiles` / Core dead code `R-22`, old `settings` columns `R-23`, `social_notifications` `R-24`, `/notlar` FS path `R-25`, F-JSONB stored rows `R-26`, Learning incident acknowledge `R-27`, `userId`-param delegation `R-05`) are tracked in `WAVE13_RETIREMENT_PLAN.md`.
>   - `C5`–`C7`, `C11`: W13 prep code is file-disjoint from W12 (`D-W13-14`, `D-XW-4`), General Realtime Delivery was not built in W11 (`C6`), and stale governance strings were owned by their waves' O slices (`C7`, `D-W13-6`, `routeToOwningO: []`).
>   - `C8`–`C10`: Injected-env connection audit prerequisite closed locally (`W13-RA`); runtime schema registry remains TBD (`W13-EXT-EVENT-SCHEMA-RETIREMENT`, `C9`); `DEV_READY(13)` exit list `E1`–`E11` (`C10`) is recorded in `WAVE13_CLOSURE.md`.
> - **Unchanged authority:** All `17` `migrationGovernance` contexts stay `LEGACY_AUTHORITY`, zero migrations were added or dropped, `W13-HUM-*` human decisions stay open, and all `18` `W13-EXT-*` gates stay `DEFERRED` or `BLOCKED` in `DEFERRED_EXTERNAL_GATES.md` §4K.

---

## M28. Database Ownership Transition

Target contexts may **initially share the same physical PostgreSQL cluster**
(Supabase or otherwise). That is acceptable. **Logical ownership must become
enforceable.**

```mermaid
flowchart LR
    S0["CURRENT: Core DB + 9 service DBs (already physically isolated, zero fallback)"] --> S1["Spring contexts land in a modular monolith: one SCHEMA + one ROLE per bounded context, same cluster"]
    S1 --> S2["cross-context access = application contracts ONLY (no cross-schema SELECT); DB role has no grant on other schemas"]
    S2 --> S3["remove any residual cross-schema reads; connection-audit test enforces"]
    S3 --> S4["OPTIONAL later: physical separation of a context's schema to its own cluster — contract unchanged (§D4.3)"]
```

| Stage | Rule |
|---|---|
| Shared physical DB | allowed; each context = its own schema + its own DB role with **no grant** on other schemas |
| Separate schemas / roles / ownership | mandatory before a context reaches `TARGET_AUTHORITY` |
| Remove cross-schema reads | mandatory before `LEGACY_RETIRED`; a connection-audit test asserts each service/context connects only to its own datastore boundary |
| Physical separation | optional, later, per Phase 9 — the contract does not change because consumers hold only a contract + an opaque ID (§D4.3) |

**Modular monolith as the initial Spring landing zone (RECOMMENDED):** given the
project scale (single small team implied by the repo, greenfield Spring), a
**Spring modular monolith** is the safest initial landing zone for Account
Lifecycle, Preparation, Exam Catalog, Curriculum Registry, Knowledge Engine,
Question Bank, Learning, Planner, and Assessment — **provided** bounded-context
boundaries stay explicit, each context owns its own schema/role, cross-context
calls use application contracts (not table access), later extraction stays
possible, and it is **not** declared the permanent giant Spring monolith
(§DP44 / §RTM25). The same latitude applies to co-packaging Node contexts.

---

## M29. Contract / Event Transition

| Layer | Transition | Compatibility |
|---|---|---|
| Neutral IDL | introduce in Wave 1; define events + command/query contracts | `@kpss/contracts` TS types are generated from it (Node); Java/Kotlin + Go generated when those runtimes appear |
| `EventEnvelope` | enrich compatibly (M9.2) | tolerant readers; adapter fills `correlation_id` = `traceId`, `causation_id` = null for legacy events during the window |
| Events | producers emit the new form; consumers tolerate both | additive-optional = compatible; breaking = major `event_version` bump + deprecation window (§C12) |
| Internal APIs | expand → migrate → contract per owner | N / N+1 coexistence during rolling deploys (§DP31) |
| Owner-internal DB migrations | expand → deploy-both-shapes → backfill → switch → contract (§DP30) | never a destructive migration while old-version code depends on the old shape |
| Old BFF clients | the BFF is versioned with its downstreams; no lockstep | BFF tolerates old + new owner contracts during a context's `SHADOWING` / `STABILIZING` |
| Mobile clients (future) | **do not build migration boundaries that depend permanently on Next.js Server Actions** — target contracts are stable service/API contracts consumable by web, iOS, Android | client API versioning + a support window (§DP32) |

---

## M30. Auth / Security Transition

**Supabase Auth remains. The identity provider is NOT migrated.** The surrounding
security architecture migrates.

```mermaid
flowchart LR
    S0["Stage 0 — CURRENT: single x-service-auth shared secret + forwarded bearer (blind) + userId params + service_role in cron/migrations"] --> S1["Stage 1 — per-caller/callee service credentials (no single universal secret)"]
    S1 --> S2["Stage 2 — cryptographically verifiable workload principal (mTLS or signed service tokens — product open)"]
    S2 --> S3["Stage 3 — bounded signed delegated-user context (caller + sub + audience + scope + freshness) OR resource-owner direct token verification"]
    S3 --> S4["Stage 4 — remove x-service-auth path + all plain userId params; service_role removed from all normal application/runtime paths (restricted to explicitly authorized privileged admin/migration/recovery/maintenance capabilities — least privilege, audited, scoped, non-browser)"]
```

| Concern | Current | Migration |
|---|---|---|
| Service→service auth | `x-service-auth` shared secret (`@kpss/service-core/service-auth`) | Stages 1→4 above; `@kpss/service-core/service-auth` is replaced, not extended |
| User delegation | forwarded `Authorization: Bearer` (blind) + `userId` params | bounded signed delegation OR the resource owner verifies the Supabase token directly (§SEC12) |
| Account standing | none | Account Lifecycle (Wave 2); event-propagated + bounded revalidation on high-risk paths |
| Fine-grained owner authz | RLS + `ke_role` check + ad-hoc | resource-owner deny-by-default evaluation in each context (§SEC13); `ke_role` → Spring KE grant |
| Scoped service credentials | services have their own `*_DATABASE_URL` (good start) | per-context DB role with no cross-schema grant (M28) |
| `service_role` use | Core migrations + cron + some tests | removed from all normal application / runtime paths; restricted to explicitly authorized privileged server-side administrative / migration / recovery / maintenance capabilities (e.g. Supabase Auth / Storage admin ops, controlled migration tooling, recovery tooling, narrowly-scoped operational procedures) — least privilege at the application boundary, audited, scoped, non-browser, never a generic domain runtime identity, never used to bypass business authorization; cron becomes workload-identity-authenticated |
| Audit | KE-local `audit_log` only | local transactional audit intent → async central append-only tamper-evident store (§SEC46); privileged **migration** actions audited (M39) |
| Secret isolation | monolithic env vars | per-workload scoped injection; no universal production `.env` (§SEC41); secret-manager product open |
| Answer-key protection | keys exist in `@kpss/study-content` (served to `game-api`), KE `assessment` blocks, `game_sessions.items`, and locally in `question_bank.question_version_secret` / `assessment.grading_key` (never in `exams-api`; `C10`) | secure grading artifact server-side only; contract tests & W9-P sentinel prevent leakage (`DEV_READY(9)` local `DONE_LOCAL`) |
| Cross-user isolation | `import-ownership` / `account` tests | extended to cross-Preparation isolation; every wave keeps it green |

**Migration/backfill tooling gets: narrow, temporary, audited, revocable
privileges.** No migration script carries a permanent admin credential.

---

## M31. Cron / Background Job Transition

The current **one** Vercel cron (`/api/cron/nightly`) runs
`processWorkItems` (close-backlog) + `processRefreshCandidates` (refresh),
touching Progress, Planner, Exams, Settings.

| Current cron operation | Runs against | Target owner | Migration |
|---|---|---|---|
| Nightly day close (`closeSingleDay`, snapshot + seal) | `planner-api` + `progress-api` | Spring Planner worker + Spring Learning worker | stays on Vercel cron while legacy is authoritative; Planner cron slice moves only after `W8-EXT-CUTOVER` under `W8-EXT-CRON-MOVE` (`D-W8-8`, `D-W8-7`) |
| Mastery recalculation (`getProgressCronMastery`) | `progress-api` | Spring Learning module worker | Wave 7 |
| SR debt / maintenance (`getProgressCronSrDebt`) | `progress-api` | Spring Learning module worker | Wave 7 |
| Insight inputs (`getProgressCronInsightInputs`) | `progress-api` → `analytics-api` | Spring Learning worker emits events → Node projection / analytics worker | Wave 4 + Wave 7 |
| Planner reconciliation | `planner-api` (synchronous BFF seam `temporary-progress-planner-reconcile.ts` + HTTP SR-debt append, C1/C9) | Spring Planner command + `W8-K` parity CLI | Wave 8 (`W8-K` parity CLI built locally; live command cutover & cron move deferred to `W8-EXT-CUTOVER` / `W8-EXT-CRON-MOVE`) |
| Assessment trend inputs | `exams-api` (`getCronTrendInputs` -> `systemGetTrendInputs`; tie-break open `W9-OWN-1`, `C9`) | Spring Assessment `TrendInputProjection` worker | Wave 9 (`TrendInputProjection` local shadow parity `DONE_LOCAL_SHADOW`; `src/application/cron.ts` stays in Node until `W9-EXT-CUTOVER`) |
| Fairness rotation state (`settings.last_refresh_attempt_at`) | `settings-api` | the single-logical dispatcher | Wave 1 (dispatcher) / Wave 11 (Settings cleanup) |

**Coexistence rule:** until a domain cuts over, its cron slice **stays on the
Vercel cron** but is invoked through the new work queue / dispatcher where
possible. **One Node cron never permanently runs Spring-owned business logic** —
each slice moves at its context's cutover. The dispatcher (Wave 1) is
single-logical, duplicate-safe, with per-schedule misfire policy (§J12); it
replaces the monolithic nightly loop incrementally.

---

## M32. Backfill Framework

Generic, reused by every data migration.

```mermaid
flowchart LR
    SNAP["1. SNAPSHOT source at a captured WATERMARK (outbox sequence / updated-at high-water)"] --> BATCH["2. BATCH LOAD into target — partitioned, checkpointed, idempotent upsert, restartable"]
    BATCH --> TAIL["3. LIVE TAIL — consume source changes AFTER the watermark (outbox/CDC) → apply to target"]
    TAIL --> CATCH["4. CATCH UP — tail lag → below a runbook threshold, sustained"]
    CATCH --> VAL["5. VALIDATE — reconciliation (M33) clean over a window"]
    VAL --> CUT["6. CUT OVER (M34) — writer fence (M35)"]
    BATCH -. "writes during backfill stay on the SOURCE (still authoritative); their outbox facts are the tail" .- TAIL
```

| Property | Rule |
|---|---|
| Partition unit | chosen per dataset (Learning: `user_id`; Catalog: reference set; Planner: `user_id`) |
| Restartability | per-partition checkpoint cursor; a crash resumes from the last checkpoint |
| Idempotency | upsert keyed by the target natural key; a re-run is a no-op |
| Watermark discipline | one watermark per source stream; the tail attaches from exactly that position (no gap, no overlap-that-isn't-idempotent) |
| Provenance | every migrated row carries `origin` (`MIGRATION_BASELINE` / `imported_aggregate` / `imported_ladder` / …) and `migrated_at` |
| No fabrication | absence of history → an explicit baseline state, never invented events (M4.9) |
| Deleted-user safety | every batch checks the Account Lifecycle deletion tombstone / status and **excludes** `pending_deletion` / `terminated` users (M40) |
| Large-table handling | time-window or key-range partitions; `OFFSET` pagination is prohibited (§J13) |

---

## M33. Reconciliation Framework

**Counts are not enough.** Per context:

| Technique | Use |
|---|---|
| Aggregate checksum | per-partition rolling hash of canonical fields — fast "are these the same?" |
| Row-level canonical hash | high-risk entities (attempts, results, sealed snapshots) — exact per-row comparison |
| Lifecycle-state comparison | Account standing, Preparation status, attempt state, plan day state |
| Event sequence / watermark | the target's per-stream `aggregate_version` is monotonic and gap-free |
| Domain invariant comparison | carryover in == carryover out (Planner); mastery consistent with GLK (Learning); grading result == fixture expectation (Assessment) |
| Sampled semantic comparison | a random sample gets a full deep compare + (for GLK / SR merge) a human spot-check |
| Full comparison | for the highest-risk entities and before every cutover gate |

**Per-context comparison sets:**

| Context | Compare |
|---|---|
| Account Lifecycle | authorized Auth admin enumeration vs `AccountStanding` presence + state; audited-transition count |
| Preparation | one migrated Preparation per learner; selected pointer resolves; pinned versions correct |
| Curriculum / Catalog | published tree node-for-node vs `subjects`/`topics`; `topic → concept` mapping coverage 100% for learner-relevant topics |
| Knowledge Engine | publication output parity (same immutable version content); governance/review state parity; identity map complete |
| Content Delivery | delivery-ready set == published set; manifest resolves; outage test (KE down → still serving) |
| **Learning** | evidence counts + per-user checksum + provenance present; GLK vs legacy mastery (tolerance); Global SR-due set vs `sr_items` (tolerance) + merge-audit for every merged concept; PreparationProgress completion parity; **historical snapshot: zero change after backfill**; stream sequence gap-free |
| Planner | carryover accounting parity (`REST_DAY` + `CARRYOVER` ledgers); sealed-day history intact; active plan state parity; deterministic program output parity *(local `DEV_READY(8)` `W8-K`/`W8-X` parity CLI qualified; production backfill/census deferred to `W8-EXT-PROD-BACKFILL`/`W8-EXT-LEDGER-CENSUS`)* |
| **Assessment** | attempt state; answers; result; question-version binding; grading result vs fixture; historical denemeler count + per-record `sha256(JCS)` canonical hash + trend parity *(local `DEV_READY(9)` `W9-R`/`W9-X` parity CLI qualified `CLEAN` on seeded data; production backfill/census deferred to `W9-EXT-PROD-HISTORICAL-BACKFILL`/`W9-EXT-CUTOVER`)* |
| Read projections | projection value vs source-of-truth for a sampled window; rebuild-from-snapshot parity |
| Game Core | `FinalizeGameSession` produces exactly one durable effect under duplicate delivery |

---

## M34. Cutover Framework

Every authority cutover requires **measurable gates**. Exact numeric thresholds
are **migration-runbook decisions** (not invented here) unless already canonical
in §O36 / §O37.

| Gate | Evidence |
|---|---|
| Target caught up | tail lag below the runbook threshold, sustained for a window |
| Zero unexplained reconciliation mismatches | M33 comparison clean over a window; every remaining mismatch has a documented explanation |
| Contract tests pass | neutral IDL ↔ generated types; event compatibility; API compatibility |
| Authorization tests pass | resource-owner authz; deny-by-default; fail-closed on high-risk paths |
| Cross-user / cross-Preparation isolation | the isolation suite green |
| Error rate acceptable | shadow-path error rate within the baseline; target error rate at or below §O36 tier |
| Latency acceptable | target p95 within the §O36 tier for the affected journeys |
| Queue / outbox lag healthy | relay lag + queue oldest-work age within the runbook threshold |
| Rollback tested | the rollback procedure (M36) executed in a non-production environment for this context |
| Backup / restore verified | the target context's DB has a validated restore |
| Migration dashboard green | the M38 signal set for this context shows no red |
| Shadow comparison window completed | a sustained clean window (duration = runbook decision) |
| Old owner freeze confirmed | the old writer is fenced (mechanism per runbook — M35) and the fence is **independently verified** by an acceptable method before `TARGET_AUTHORITY` is declared; an ambiguous verification result is **not** treated as success |
| New writer fencing confirmed | the new owner is the only writer; no second path can commit; the one-writer invariant is preserved |

**Cutover procedure (generic):**

```mermaid
flowchart TD
    G["all gates green"] --> F1["1. begin freeze: old owner stops accepting NEW authoritative mutations (route removed / flag)"]
    F1 --> F2["2. drain: let in-flight old-owner transactions finish; final tail applied to target"]
    F2 --> F3["3. FENCE the old writer as authoritative writer — mechanism per runbook (M35): one or more of route removal · feature/ownership switch · DB role/write-privilege revocation · deployment-generation fencing · epoch fencing · command-owner generation · credential revocation · process drain + ownership lease · equivalent independently-verifiable mechanism"]
    F3 --> V1["4. INDEPENDENTLY VERIFY the fence took — acceptable method per M35 (rejected stale-owner mutation · DB-role write test · ownership-epoch mismatch · route/owner-registry assertion + negative mutation test · equivalent independent proof); an ambiguous result is NOT success"]
    V1 --> C1["5. flip routing: authoritative mutations → new owner"]
    C1 --> V2["6. verify: a write to the new owner succeeds; a subsequent read reflects it (RYW)"]
    V2 --> S1["7. STABILIZING window: monitor; rollback = traffic fallback only (M36)"]
    S1 --> OK["8. STABILIZING passes → LEGACY_READ_ONLY"]
    V1 -. "unknown outcome on the fence step (timeout) → verify independently, do NOT assume success" .- V1
```

---

## M35. Writer Fencing

**Writer fencing is REQUIRED at every authority cutover. The mechanism is OPEN
per context / runbook — no single universal combination is mandated.**

At authority cutover:

1. the **old authoritative writer is fenced**;
2. fencing **prevents accidental or stale writer resumption**;
3. the authority transfer is **independently verified before `TARGET_AUTHORITY`
   is declared**;
4. an **ambiguous fencing outcome is NOT treated as success** (a timeout does
   not prove the fence took — §DP17);
5. the **one-writer invariant is preserved** throughout.

**Acceptable mechanisms** (choose one or more per context — the roadmap does not
mandate a fixed combination):

| Mechanism | How it can apply here |
|---|---|
| Routing removal | the BFF / edge client no longer has a path to the old owner's write endpoints |
| Feature / ownership switch | forces all authoritative-mutation traffic to the new owner; the old owner returns "not authoritative" |
| DB role / write-privilege revocation | the old owner's DB role loses `INSERT` / `UPDATE` / `DELETE` on the context's tables (kept `SELECT` for the read-only adapter) |
| Deployment-generation fencing | the old owner's running generation is marked superseded; a stale instance's writes are rejected |
| Epoch fencing | an epoch bump fences stale writers (e.g. the placement resolver's epoch for sharded contexts — §S9) |
| Command-owner generation | the command router recognises exactly one owner generation for the aggregate |
| Credential revocation | the old owner's write credential is revoked / rotated out |
| Process drain + ownership lease | the old owner drains in-flight work and releases an ownership lease that the new owner acquires |
| Equivalent independently-verifiable mechanism | any mechanism whose effect can be independently proven |

**Acceptable verification** (choose one or more per context):

| Verification | Evidence it produces |
|---|---|
| Rejected stale-owner mutation | an attempted authoritative write via the old owner is rejected |
| DB-role write test | the old owner's role can no longer `INSERT` / `UPDATE` / `DELETE` the context's tables |
| Ownership-epoch mismatch | the old owner's epoch / generation no longer matches the authoritative one |
| Route / owner-registry assertion + negative mutation test | the owner registry names only the new owner **and** a mutation through the old path fails |
| Equivalent independent proof | any check that independently confirms the old writer cannot commit |

The chosen mechanism and verification are recorded in the per-context cutover
runbook. Writer fencing is not optional; only its implementation is open.

---

## M36. Rollback Strategy

**Rollback is NOT "turn the old writer back on immediately"** — that risks split
brain.

```mermaid
flowchart TD
    P["problem detected in STABILIZING"] --> W{"within the rollback decision window?"}
    W -->|"yes"| T["ROLLBACK = TRAFFIC FALLBACK ONLY: route authoritative reads/writes back to the OLD owner (still fenced-snapshot state, as of cutover)"]
    T --> PRES["target writes since cutover are PRESERVED in the target (not discarded)"]
    PRES --> REC["reconcile forward: replay/merge target-since-cutover changes into the old owner ONLY IF a safe reverse-sync was designed; otherwise hold"]
    REC --> DEC{"safe reverse-sync designed for this context?"}
    DEC -->|"yes"| RS["execute the designed reverse migration → old owner authoritative → one writer at all times"]
    DEC -->|"no"| FF["FORWARD-FIX: keep target authoritative, fix the defect, do NOT re-enable the old writer"]
    W -->|"no (window passed / data diverged)"| FF
```

| Per-cutover, define | Detail |
|---|---|
| Rollback decision window | a bounded period after cutover during which traffic fallback is safe (runbook decision) |
| Target-writes preservation | target writes since cutover are never discarded; they are the source for reconcile-forward or forward-fix |
| Old-owner catch-up | only if a safe reverse-sync was explicitly designed for that context; otherwise the old owner stays a frozen snapshot |
| What rollback means | **traffic fallback only** unless a designed reverse migration exists |
| One-writer invariant | maintained at every instant — the old owner is either fenced (target authoritative) or the sole authority (after a designed reverse migration); never both |
| Default posture | **forward-fix after authoritative data has diverged**, unless a safe reverse migration was designed up front |

---

## M37. Testing

Layered migration test plan (on top of the M10 baseline):

| # | Layer | What it proves |
|---|---|---|
| 1 | Unit domain parity | the target domain calculation == the legacy calculation for the same inputs (mastery, SR, carryover, net scoring) — frozen fixtures |
| 2 | Contract tests | neutral IDL ↔ generated types; API request/response shape; event envelope compatibility |
| 3 | Schema / event compatibility | N/N+1 coexistence; expand→contract migrations; tolerant readers |
| 4 | Old-vs-new shadow comparison | per-request diff during `SHADOWING`; mismatch rate trend |
| 5 | Backfill reconciliation | M33 comparison passes on a full TEST dataset |
| 6 | Authorization / isolation | resource-owner authz; deny-by-default; cross-user + cross-Preparation isolation; fail-closed on high-risk |
| 7 | Deterministic replay | replay a captured event stream into the target → identical state |
| 8 | Failure injection | relay down, backbone down, queue down, DB failover, Account Lifecycle down — core learning continues |
| 9 | Duplicate delivery | at-least-once → consumers/handlers idempotent; `FinalizeGameSession` produces one effect |
| 10 | Queue retry / poison | retryable vs terminal classification; poison isolation; DLQ re-drive idempotent |
| 11 | Cutover tests | the M34 procedure executes end-to-end in a non-prod environment |
| 12 | Rollback / fencing tests | the fence is independently verified by an acceptable method (M35); traffic fallback works; no two writers; the one-writer invariant holds |
| 13 | Restore tests | every context DB restores from backup/PITR into a scratch environment |
| 14 | Load / performance | target meets the §O36 tier for the affected journeys under realistic load |
| 15 | End-to-end product tests | the M38 critical-journey list green before and after each cutover |

---

## M38. Migration Observability

**Migration-specific signals** (steady-state observability is Phase 11). **No
`user_id` / `preparation_id` / business IDs as metric labels** (§O11).

| Signal | Meaning |
|---|---|
| `migration.backfill.progress` (by context) | % of partitions loaded |
| `migration.source.watermark` / `migration.target.watermark` | positions for tail lag |
| `migration.tail.lag` | how far behind the target is |
| `migration.reconciliation.mismatch.count` (by context, by kind) | open mismatches |
| `migration.reconciliation.unresolved.age` | oldest unexplained mismatch |
| `migration.shadow.comparison` (match / mismatch rate, by context) | shadow health |
| `migration.cutover.traffic_pct` (by context) | rollout progress |
| `migration.fallback_pct` (by context) | rollback / degradation signal |
| `migration.legacy.writes_rejected` (by context) | fence effectiveness after cutover |
| `migration.queue.lag` / `migration.relay.lag` | async health |
| `migration.target.error_rate` / `migration.target.latency` | target readiness vs §O36 |
| `migration.authority_state` (by context) | the M8 state |
| `migration.delete_resurrection.violations` | a `pending_deletion` / `terminated` user's data reappeared → **critical** |
| `migration.isolation.failures` | cross-user / cross-Preparation leakage → **critical** |

**Critical-journey coverage (E2E, before/after every cutover):** login · create
Preparation · switch Preparation · historical Preparation read · study session ·
question answer · SR review · wrong answer · Planner · dashboard · lesson
content · practice question · start Assessment · submit Assessment · grading *(API lifecycle proven locally in `W9-P` / `W9-X`; learner attempt UI and hosted browser journey deferred to `W9-EXT-CRITICAL-JOURNEY`, `C12`)* · AI
tutor · AI-authorized tool mutation · Social · Notification · Game · account
suspension · reactivation · deletion · data export.

---

## M39. Migration Security / Audit

Migration does **not** weaken Phase 12. Preserved throughout: resource-owner
authz · cross-user isolation · (progressively) workload identity · no
client-trusted `user_id` · no universal DB credential · `service_role` never
browser-exposed and absent from normal application / runtime paths (privileged
admin / migration / recovery / maintenance capabilities only — least privilege,
audited, scoped, non-browser) · no answer-key leakage · least privilege ·
dev/staging/prod isolation.

**Audited privileged migration actions** (local transactional intent → central
audit store, §SEC46): start / pause / resume backfill · cutover · rollback ·
writer fence · credential grant · credential revoke · manual reconciliation
override · data correction · legacy retirement.

**Migration tooling privileges:** narrow, temporary, audited, revocable. No
permanent admin credential in any script. Comparison / reconciliation logs are
redacted (no full learner content, no secrets, no answer keys).

**Secrets / integrations:** External integration credentials (type **F**) —
**no casual decrypt-export-reencrypt.** Plan: a restricted migration process,
redacted logs, no telemetry leakage, **rotation after transfer**, reconciliation,
source-credential retirement.

---

## M40. Data Deletion / Export During Migration

### M40.1 The deletion-during-backfill race

**A user requests deletion while their data is being backfilled / copied.**
Deleted or `pending_deletion` user data must **not** be resurrected by a late
backfill.

```mermaid
flowchart TD
    D["user → RequestAccountDeletion"] --> AL["Account Lifecycle: status = pending_deletion + account.deletion_requested"]
    AL --> TOMB["deletion tombstone / status is authoritative and queryable by migration tooling"]
    subgraph BACKFILL["any running backfill batch"]
      B1["for each user in the batch"] --> B2{"Account Lifecycle status = pending_deletion or terminated?"}
      B2 -->|"yes"| SKIP["EXCLUDE — do not copy; record 'excluded: deletion'"]
      B2 -->|"no"| COPY["copy / apply"]
    end
    AL --> WF["owner-by-owner deletion workflow (§FTA35): each context deletes/anonymizes its own slice; Supabase Auth identity deletion near the end"]
    WF --> POST["post-copy reconciliation: any row for a terminated user in a target → flagged as migration.delete_resurrection.violation (CRITICAL)"]
```

**Required mechanisms (one or more):** deletion tombstone · lifecycle-status
check on every batch · backfill exclusion list · post-copy deletion
reconciliation · epoch / generation check. **Account Lifecycle is authoritative
for global account standing** and is the source of truth for the check.

### M40.2 Data export during migration

**Do not double-return the same logical record from old + new authority.** The
export coordinator (§FTA35) knows each context's migration authority state (M8):
it asks the **current authoritative owner** for each slice. During a context's
`SHADOWING`, the old owner answers; during `TARGET_AUTHORITY`, the new owner
answers; the read-only adapter serves historical-only data explicitly labelled as
such.

---

## M41. Risk Register

Probability is **not** a number; use relative L/M/H. Detection / Prevention /
Recovery are the operational levers.

| # | Risk | Prob. | Impact | Detection | Prevention | Recovery | Owner |
|---|---|---|---|---|---|---|---|
| R1 | Dual-authority / split brain | M | **critical** | `migration.legacy.writes_rejected` > 0 after cutover; reconciliation divergence spike | writer fencing (M35) + fence verification before `TARGET_AUTHORITY`; one-writer invariant test | fence the errant writer; reconcile the newer authority forward | Migration lead |
| R2 | Missing historical provenance → fabricated evidence | M | high | provenance-present assertion fails; audit review | `MIGRATION_BASELINE` states; "no fabrication" contract test | mark affected rows as estimate; re-derive from real evidence as it accrues | Learning owner |
| R3 | Bad Preparation backfill (wrong version pin / duplicate) | L | high | reconciliation: one Preparation per learner; pinned versions correct | deterministic `preparation_id`; single migrated Preparation; validation gate | drop + re-run the Preparation backfill (Learning not cut over yet) | Preparation owner |
| R4 | `topic → concept` mapping errors | M | **critical** (corrupts Learning keys) | mapping coverage < 100%; sampled human review; GLK/SR reconciliation drift | governed, reviewed mapping; validated before Wave 7; ambiguous cases flagged | fix the mapping; re-key the affected concept slice; re-backfill | Curriculum + KE owners |
| R5 | GLK baseline drift | M | medium | GLK vs legacy mastery beyond tolerance | documented aggregation rule; `confidence = migration_estimate` marker | recompute GLK from evidence once real evidence accrues; treat as estimate meanwhile | Learning owner |
| R6 | Global SR merge errors (duplicated forgetting state) | M | high | > 1 active memory state per concept; SR-due-set divergence | merge requirements locked (M20.2); algorithm chosen by the domain owner and validated against frozen fixtures + a representative human sample **before** execution; per-concept merge-audit | recompute `GlobalSRState` for affected concepts from the merge-audit + `sr_reviews` | Learning owner |
| R7 | Assessment answer-key leakage | L | **critical** | contract test: no answer-key fields in learner-facing artifacts | three single-owner artifacts (M15.3); server-side grading only; no `Assessment → live QBank DB` | rotate/regenerate affected `QuestionVersion`s; incident review | Question Bank + Assessment owners |
| R8 | Active Assessment attempt split | L | high | an attempt referenced by both engines | grandfather-on-legacy / new-on-Spring; no cross-engine attempt | grandfather completes on legacy; investigate | Assessment owner |
| R9 | Authoring/delivery coupling → learner serving breaks | M | high | outage test: it fails if `content-api` stops serving delivery-ready content when KE is down | the W5 authoring-authority cutover is blocked until the W6 serving-readiness gate passes (Content Delivery serves without a live authoring DB); delivery-ready invariant | serve the previous delivery-ready generation (immutable) | Content Delivery + KE owners |
| R10 | Stale shadow (target falls behind, comparison misses it) | M | medium | `migration.tail.lag` alert; watermark divergence | watermark discipline; lag gate before cutover | pause cutover; catch up; re-validate | Migration lead |
| R11 | Lost event tail (gap between snapshot and tail) | L | high | stream-sequence gap detection | one watermark per stream; tail attaches from exactly that position | re-snapshot + re-attach the tail from the recorded watermark | Migration lead |
| R12 | Duplicate events | H | low | duplicate-delivery test; consumer dedup counters | idempotent consumers/handlers; `event_id` dedup | no action needed (idempotent by design) | per-context owner |
| R13 | Outbox relay failure | L | medium | `migration.relay.lag` alert | relay is its own deployable; bounded batches; observable lag | relay restart drains the backlog; domain writes already committed | Platform owner |
| R14 | Deleted-user resurrection by backfill | L | **critical** | `migration.delete_resurrection.violations` > 0 | deletion tombstone check on every batch (M40) | delete the resurrected rows; audit; tighten the exclusion | Account Lifecycle owner |
| R15 | Cross-user / cross-Preparation leakage | L | **critical** | `migration.isolation.failures`; isolation suite | scoped keys by construction; isolation suite every wave | fix the scope bug; audit affected reads; incident review | per-context owner |
| R16 | Workload identity migration failure (services can't authenticate) | M | high | auth error spike on internal calls | staged rollout (M30); dual-accept window (old secret + new principal) | roll back to the dual-accept stage; fix; retry | Security owner |
| R17 | Legacy service credential still usable after cutover | M | high | credential-audit test; `service_role` grep | Wave 13 revocation checklist; CI enforcement | revoke immediately; rotate; audit usage | Security owner |
| R18 | Schema compatibility break during rolling deploy | M | medium | N/N+1 contract tests; deploy canary | expand → migrate → contract; tolerant readers | roll back the artifact (schema still compatible) | per-context owner |
| R19 | Rollback after target writes diverged | M | high | reconciliation divergence post-cutover | rollback decision window; forward-fix default; designed reverse-sync only where safe | forward-fix; do not re-enable the old writer | Migration lead |
| R20 | Performance regression on the target | M | medium | `migration.target.latency` vs §O36 | load tests pre-cutover; warm capacity | scale the target; optimize; delay cutover | per-context owner |
| R21 | Queue backlog under migration load | M | medium | queue oldest-work age | bounded consumers; workload classes; backpressure | scale workers within the ceiling; shed non-critical | Platform owner |
| R22 | Go duplicate finalization | L | medium | Game Core dedup counter | `FinalizeGameSession` idempotent (session_id + finalization version) | Game Core dedup absorbs it (one effect); no action | Game Core owner |
| R23 | Current cron behaviour divergence after split | M | medium | cron-concurrency / planner-cutover integration tests | move cron slices at the context's cutover only; keep the fairness model | restore the legacy slice; investigate | Platform owner |
| R24 | Hidden current-repo coupling (undiscovered) | M | medium | boundary tests; connection audit; integration suites | the M5/M6 inventory + `check-core-runtime-boundaries.ts` extension | pause the affected wave; map the coupling; adapt | Migration lead |
| R25 | Old client compatibility (BFF / future mobile) | M | medium | contract tests; canary | BFF versioned with downstreams; stable API contracts; support window | BFF adapter for the old shape during the window | BFF owner |
| R26 | Spring/Go greenfield underestimation | H | high | wave slips; foundation checklist incomplete | M9.6 / M9.7 foundation gates before any business context | do not start the business context until the foundation gate is green | Migration lead |

---

## M42. Migration Decision Register

| Decision | Migration choice | Why | Alternative rejected | Prerequisite | Rollback implication | Status |
|---|---|---|---|---|---|---|
| Migration style | wave-based strangler; contract-first; shadow-then-cutover | matches the pattern the repo already runs (7 domains SEALED); preserves usability | big-bang rewrite (prohibited, M4.1) | — | per-context traffic fallback | **LOCKED** |
| First Spring context | **Account Lifecycle** | greenfield, small, high-leverage; establishes every Spring convention | Preparation first (larger, blocks more); Learning first (highest risk) | Wave 1 foundations | drop the context; `profiles` unchanged | **RECOMMENDED** |
| Spring landing zone | **modular monolith** (schema + role per context) initially | project scale; greenfield; avoids premature microservice explosion; extraction stays cheap | 9 physical Spring services from day one | M28 boundary rules | — | **RECOMMENDED** |
| Preparation count at migration | **one** migrated Preparation per learner (KPSS baseline) | the data cannot prove more; no fabrication (M4.9) | fabricate historical Preparations | Wave 3 | drop the migrated Preparation rows + adapter | **LOCKED** |
| UI Preparation exposure | UI may stay single-Preparation | UI compatibility; the backend already permits many | force multi-Preparation UI in this program | Preparation selected-pointer | — | **LOCKED** |
| Learning extraction granularity | **one §C5 context** — Progress + Mastery + SR + Evidence + GLK together | §FTA11; the §C5 transaction cannot be split | extract Mastery / SR separately (prohibited, M4 / anti-patterns) | Wave 3 + concept mapping | traffic fallback to fenced `progress-api` | **LOCKED** |
| GLK / Global SR home | inside the one Spring Learning context | §FTA11 / §FTA12; no new runtime | a separate GLK service (prohibited) | Wave 7 | — | **LOCKED** |
| Global SR merge | **requirements** locked (exactly one resulting state · deterministic · provenance-preserving · per-concept audit record · frozen fixtures · domain-owner validation · representative human sample **before** execution); **the algorithm itself is NOT chosen by Phase 15** — no `min`/`max`/`earliest`/`latest`/`lower-step` rule is selected; Wave 7 note: algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending | §FTA11 — one forgetting clock per concept; no casual duplication; the correct rule depends on the step-ladder semantics + real learner data | topic-scoped SR forever; naive duplication; picking a merge formula prematurely in the roadmap | M13.3 mapping | recompute from the per-concept merge-audit + `sr_reviews` | **LOCKED (requirements); algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending (M20.2)** |
| Historical data | immutable owner-local sealed records + derived composition; `MIGRATION_BASELINE` for aggregates | §FTA14; historical truth preserved | one cross-domain historical snapshot transaction (prohibited) | Wave 7 / 8 / 9 | — | **LOCKED** |
| Assessment | greenfield attempt engine + migrate historical denemeler as `MIGRATION_BASELINE` results (`DEV_READY(9) — PASS, CLOSED` local only, off by default, non-authoritative, `WAVE9_CLOSURE.md`) | `exams-api` has no attempt engine today (`LEGACY_AUTHORITY` kept until `W9-EXT-CUTOVER`) | reconstruct fake attempts from denemeler (prohibited, M4.9) | Wave 5 QB + Wave 3 Exam Catalog / Preparation (+ Wave 6 pinning availability; C13) | off by default locally; traffic fallback to fenced `exams-api` under `W9-EXT-CUTOVER` | **LOCKED (local `DEV_READY(9)` PASS, CLOSED; cutover deferred to `W9-EXT-CUTOVER`)** |
| Active attempt cutover | grandfather-on-legacy / new-on-Spring (no cross-engine split) | correctness > convenience | resumable cross-engine attempt migration (unsafe) | Wave 9 | grandfathered attempts finish on legacy | **LOCKED** |
| AI | harden in place (Node); no rewrite; projection + owner Commands | §FTA21; AI owns no truth | rewrite AI into Spring (prohibited) | Wave 7/8/9 contracts | revert to the edge-context fan-out (off by default) | **LOCKED (`DEV_READY(10)` PASS, CLOSED local only with fake providers, `WAVE10_CLOSURE.md`; `W10-OWN-1..5` & `W10-HUM-*` carved out; cutover deferred to `W10-EXT-CUTOVER`)** |
| Go Realtime Game | greenfield, last, gated on `FinalizeGameSession` | §FTA24 / §FTA25; Go = active session only | rewrite general realtime into Go (prohibited) | Wave 11 `FinalizeGameSession` (`DONE_LOCAL` in `DEV_READY(11)`, `WAVE11_CLOSURE.md`, off by default) | disable the Go path for a cohort; Game Core dedup is the safety net | **LOCKED (`DEV_READY(12)` PASS, CLOSED local only on `go1.27.4` + PG17, `WAVE12_CLOSURE.md`, off by default; `W12-OWN-1..6` carved out; cutover deferred to `W12-EXT-CUTOVER`)** |
| Physical DB | shared cluster acceptable initially; logical ownership enforced (schema + role) | §D4.3; avoids premature infra work | physical DB-per-context immediately | M28 | — | **LOCKED** |
| Cross-domain FK | convert `auth.users` cascade FKs to plain `user_id` + application-managed deletion | §D2.1 / §SEC4; enables the deletion workflow | keep cascade FKs | M40 deletion workflow live | schema migration reversible (expand/contract) | **LOCKED** |
| Cron | move each slice at its context's cutover; single-logical dispatcher | §J12 / §RTM16; one Node cron never runs Spring logic permanently | leave the monolithic nightly cron | Wave 1 dispatcher | restore the legacy slice | **LOCKED** |
| Contract representation | neutral IDL = **JSON Schema (Draft 2020-12)** in `contracts/schema/` (canonical, NOT TypeScript). Each resource has a canonical `$id` (`https://contracts.kpss-os.dev/schema/<relpath>`) and the graph is standards-resolvable (Draft 2020-12). Deterministic zero-cost codegen: `json-schema-to-typescript` → `packages/contracts/src/generated/` (re-exported through `@kpss/contracts`); an in-repo IR-driven emitter → `contracts/generated/{java,kotlin,go}/` (one public Java type per file; Kotlin/Go enums preserve exact wire literals). Evolution = tolerant reader (§C12): additive optional fields no bump, breaking change ⇒ new `*.vN.json`; a concrete event contract mechanically pins its envelope semver MAJOR to `x-contract.version`. `npm run contracts:check` fails on drift or an orphan generated file. `contracts/README.md` + `contracts/VERSIONING.md` carry the detail. | §RTM20 / §C9; Spring/Go can't import TS. JSON Schema fits: current services already speak JSON/HTTP and `EventEnvelope` is a plain JSON object (zero wire change); covers events + command/query in one representation; pure-npm / in-repo generators (no `protoc`/JVM/`buf`/registry/SaaS); Windows-friendly; keeps `@kpss/contracts` as a generated Node target with structural parity tests | keep `@kpss/contracts` TS as the cross-runtime contract (prohibited). **Protobuf** — native `protoc`/`buf` toolchain, binary wire model mismatches the JSON services, proto3 optionality erases required/optional parity. **OpenAPI** — HTTP-endpoint shaped, awkward for events, JSON Schema underneath anyway. **AsyncAPI** — message-only, needs a second spec for command/query, weaker Java/Go model generation. | Wave 1 | Node keeps hand-written types during the window; generated output is a pure function of the schema (delete + regenerate) | **LOCKED (strategy); representation RESOLVED — JSON Schema, Wave 1 §M9.1 / §M11 deliverable 1)** |
| Rollback default | forward-fix after authoritative data diverges; traffic fallback within the window; designed reverse-sync only where safe | avoids split brain (M4.11) | "turn the old writer back on" (unsafe) | per-cutover rollback design | — | **LOCKED** |
| Writer fencing | **required** at every authority cutover; old writer fenced, fence independently verified before `TARGET_AUTHORITY`, ambiguous outcome ≠ success, one-writer invariant preserved; **mechanism + verification method OPEN per context / runbook** (M35 menu) | §DP17; contexts differ (route vs DB role vs epoch vs lease); a single mandated combination would not fit every runtime | mandating one universal combination (e.g. "route removal + DB write-role revoke + rejected canary write") for all contexts | cutover runbook per context | — | **LOCKED (requirement); mechanism OPEN** |
| `service_role` end state | absent from normal application / runtime paths; restricted to explicitly authorized privileged server-side admin / migration / recovery / maintenance capabilities (least privilege, audited, scoped, non-browser, not a generic domain runtime identity, not used to bypass business authz) | §SEC42; some privileged platform operations legitimately need it | "admin scripts only" (too narrow); keeping it as a default service credential (prohibited) | Wave 13 CI enforcement | — | **LOCKED** |

---

## M43. Anti-Patterns (prohibited during migration)

Big-bang rewrite · two authoritative writers for one business truth · indefinite
dual-write · an app transaction writing old DB + new DB · temporary cross-domain
DB joins · a new Spring context querying an old Node domain DB directly · Node
compatibility code writing a Spring DB · the BFF directly writing domain tables ·
using `service_role` to bypass migration authorization · rebuilding missing
history as fake user actions · retroactively changing completed Preparation truth
· moving Mastery without the rest of Learning · moving SR without the rest of
Learning · a separate new service just for GLK · Assessment migration before
secure published artifacts exist · an active attempt split between engines · an
authoring cutover that breaks published Content Delivery · Go introduced before
the Game Core finalization contract · Go directly writing the Game Core DB ·
migration scripts with permanent admin credentials · a backfill resurrecting
deleted users · production PII copied to dev for testing · a cutover without
writer fencing · a rollback that re-enables an out-of-date old writer · deleting
legacy code before the stabilization window · measuring migration only by row
counts · removing a compatibility contract before all consumers migrate ·
permanent migration adapters · changing the target architecture merely because
migration is inconvenient · inventing calendar dates or numeric thresholds not
grounded in a real planning request or a canonical §O value.

---

## M44. Completion Definition

**TARGET MIGRATION COMPLETE** when **all** of the following hold:

- [ ] Every canonical bounded context (§FTA4) has its correct primary runtime
  owner and is in `TARGET_AUTHORITY` or `LEGACY_RETIRED`.
- [ ] All Spring-owned authorities have moved (Account Lifecycle, Preparation,
  Exam Catalog, Curriculum Registry, Knowledge Engine, Question Bank, Learning,
  Planner, Assessment).
- [ ] Realtime Game (Go) is introduced **if** the product feature is enabled;
  otherwise the Go context is explicitly deferred with a documented contract.
- [ ] Account Lifecycle is authoritative for global account standing.
- [ ] Supabase Auth remains the identity authority; no identity migration
  occurred.
- [ ] The Learning §C5 boundary is intact — one context, one transaction, one
  placement.
- [ ] The `GlobalLearnerKnowledge` / `GlobalSRState` / `PreparationProgress` /
  optional `PreparationConceptPriority` model is active; SR memory state is
  global per `(user_id, concept_id)`.
- [ ] The Preparation / `ExamVersion` / `CurriculumVersion` model is active;
  many simultaneous Preparations are permitted; no "exactly one active" rule
  exists.
- [ ] Authoring is separated from delivery; Content Delivery serves immutable
  delivery-ready artifacts and survives an authoring outage.
- [ ] The Assessment secure-artifact model is active; Assessment never queries a
  live Question Bank authoring DB; answer keys never reach an unauthorized
  learner client.
- [ ] The Operational Read API and projections are derived, rebuildable, and
  never an OLTP authority.
- [ ] AI has no foreign-domain DB access on any path; AI mutations route through owner
  Commands; retrieval is from published planes. *(Local `DEV_READY(10)` PASS, CLOSED behind flags in `WAVE10_CLOSURE.md` using fake providers and local services; Core fallback remains under `W10-OWN-3` until `W10-EXT-CUTOVER`.)*
- [ ] No cross-domain DB access exists anywhere (connection audit + boundary
  tests green). *(Wave 13 local prep: `W13-RA` extended `auditDbConnectionAccess` to injected env objects and registered `node-event-backbone` / `EVENT_BACKBONE_DATABASE_URL` [`D-W13-15`], `0` violations locally; production DB ACL enforcement remains `W13-EXT-CREDENTIAL-REVOCATION` / `W13-EXT-FINAL-CERTIFICATION`.)*
- [ ] No shared universal internal secret; no plain `x-user-id` delegation;
  workload identity is required and verified. *(Wave 13 local prep: `W13-C1`/`W13-CG` `auth-census` ratchets `LIT_SERVICE_AUTH=4`, `SYM_SERVICE_AUTH=41`, `LIT_USER_ID=1` `REDACTION_LIST` / `0` `RUNTIME` and inventories `RPT_USERID_DELEGATION`; removal deferred to `W13-EXT-WORKLOAD-IDENTITY-STAGE4` & `W13-EXT-SIGNED-DELEGATION`.)*
- [ ] `service_role` is absent from all normal application / runtime paths and
  is restricted to explicitly authorized privileged server-side administrative /
  migration / recovery / maintenance capabilities (least privilege at the
  application boundary, audited, scoped, non-browser, not a generic domain
  runtime identity, not used to bypass business authorization). *(Wave 13 local prep: `auth-census` ratchets `LIT_SERVICE_ROLE=5` incl. `2` `RUNTIME` entries; restriction deferred to `W13-EXT-SERVICE-ROLE-RESTRICTION`.)*
- [ ] Owner workers run in the correct runtime; the single-logical dispatcher
  replaced the monolithic nightly cron.
- [ ] The outbox relay is operational per logical DB; the event backbone is
  running; consumers are idempotent.
- [ ] The durable-workflow capability is operational (user deletion, data
  export, projection rebuild, Preparation completion).
- [ ] All legacy authority write paths are fenced (mechanism per context — M35;
  fence independently verified before each `TARGET_AUTHORITY`) and removed; the
  one-writer invariant held at every cutover.
- [ ] All compatibility adapters, dual-read paths, shadow tables, and identity
  maps are retired (archived where audit value remains).
- [ ] All temporary migration credentials are revoked; migration tooling is
  archived.
- [ ] Reconciliation is clean across every context; historical Preparation
  reports are unchanged from their sealed values.
- [ ] Migration-specific alerts are retired or converted to steady-state signals
  (Phase 11).
- [ ] `PLATFORM_ARCHITECTURE.md`, this roadmap, and
  `check-core-runtime-boundaries.ts` reflect the final state.

> **Wave 13 status note (`DEV_READY(13)` in `WAVE13_CLOSURE.md`, `2026-12-15`):** **local preparation only; zero retirements; every retirement row `EXTERNAL`.** All checkboxes above remain unchecked (`- [ ]`): `DEV_READY(13)` is a local preparation gate (`R-28`–`R-33`, ratchets, dry-run tools, F-JSONB/hygiene fixes) and **never** satisfies **TARGET MIGRATION COMPLETE**. All `17` `migrationGovernance` contexts remain `LEGACY_AUTHORITY`, all `W13-HUM-*` decisions remain open, and production certification awaits `DEFERRED_EXTERNAL_GATES.md` §4K (`W13-EXT-FINAL-CERTIFICATION`).

---

## M45. Implementation Backlog Handoff

Each wave is a set of implementable slices. For any slice, an implementing agent
(Claude / Codex / Gemini) has, from this document:

- **objective** (the wave M-section)
- **prerequisites** (M7 dependency graph + the wave's prerequisite table)
- **current-state dependencies** (M5 inventory + M6 DB inventory)
- **architecture changes** (the target §FTA / §RTM / §D / §C sections cited)
- **data changes needed later** (M6 migration type + backfill column)
- **compatibility layer** (the wave's adapter row)
- **shadow strategy** (M8 states + the wave's shadow diagram)
- **tests** (M37 layers)
- **observability** (M38 signals)
- **rollout** (the wave's authority-transfer table)
- **cutover** (M34 gates + procedure)
- **rollback** (M36)
- **exit criteria** (the wave's exit gate)
- **legacy cleanup** (M27)
- **risks** (M41, filtered to the wave)

**Recommended first three implementable slices (Wave 0 / Wave 1):**

1. Extend `scripts/check-core-runtime-boundaries.ts` with the M8
   `MigrationState` per context and a DB-connection-audit assertion (no
   cross-context DB access) — a pure tooling/test change, low risk, high leverage.
2. Enrich the `EventEnvelope` (`correlation_id`, `causation_id`,
   `aggregate_version`, W3C trace context) compatibly + tolerant readers — the
   foundation for every later shadow.
3. Build the **first real M9.3 pipeline on the Progress logical DB** around
   `study.session.completed` — a Progress-owned transactional outbox (same
   local tx as the `study_sessions` write) + a Node relay owned by that DB +
   a backbone-neutral transport + a zero-cost local persistent backbone + a
   Wave-1 logging/smoke consumer + the relay-lag signal. This is the first live
   proof of the reusable per-logical-DB outbox/relay pattern (§M9.3). *(The
   Core `domain_outbox` is producerless after `0051` and is not the source; it
   is retired under M27.)*

---

*End of migration roadmap. The Final Target Architecture (`PLATFORM_ARCHITECTURE.md`
Phases 1–14) is closed and unchanged by this document.*
