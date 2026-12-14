# Wave 10: execution brief, AI boundary hardening (tech-lead synthesis, 2026-11-18; revision 2 after critic round 1)

> Companion to roadmap §M24, §M42 (AI row), §M44 and `PLATFORM_ARCHITECTURE.md` Phase 8 (§AI1–§AI42). The journeys `CJ-AI-TUTOR` / `CJ-AI-TOOL-MUTATION` are defined only in `src/test/migration/e2e/journey-registry.ts` (L311 / L327); the roadmap has no `CJ-AI` id.
>
> **Inputs.** Three read-only scout reports plus my own read-only checks at **970f06c**, re-checked for this revision at **ce87bfd** (W6 R1 committed; W6 R2 dirty in the working tree). Between those two commits no file under `services/ai-api`, `services/read-api` or `src/application/ai` changed; `packages/contracts/src/index.ts` gained 2 lines (W6-C, c07a3bc). Sibling drafts read for the concurrency plan: `WAVE8_EXECUTION_BRIEF.md`, `WAVE9_EXECUTION_BRIEF.md`, `WAVE11_EXECUTION_BRIEF.md` (same plans folder, not yet committed).
>
> **Precedence.** Where this brief and the roadmap disagree, this brief wins (§1).
>
> **Owner decisions** use the recommended defaults (§2); one is escalated as NEEDS_HUMAN (`W10-HUM-COACH-SAFETY-MODE`, §6). **Working mode (binding):**
> - Claude-only agents, one shared checkout, no worktrees.
> - Agents run no git write; the lead commits per slice after a green window gate.
> - Strict per-slice file ownership; each registry **file** has one editor at a time (D-W10-18).
> - Everything new is off by default.
> - External gates are deferred, never faked; unknowns are TBD.
>
> **Speed.** Wave 5 took 8 windows. Wave 10 plans **no dedicated code window**: its three code batches ride the code phases of W6 R3, W7 R3 and W9 R3, and only its evidence tail (EV, G real run, O) runs on its own after DEV_READY(9) (§3.4).
>
> No repository file was edited, and no test or build was run.

**Sources:**
- `MIGRATION_ROADMAP.md`: §M24 L1588–1630; §M7 L378 (edges L401–403, AI row ≈L420); §M8.1 L483 (progression ≈L552–564); §M21 L1478; §M5 service table L302–313 (ai-api L309, content-api L310).
- `PLATFORM_ARCHITECTURE.md`: §AI from L3618; projection ownership L1635, L9147, L1966.
- `WAVE6_EXECUTION_BRIEF.md`: §3.2, §3.4, §3.4a, T12, T14, T16, W6-D/F/M/T, D-W6-7 (L374).
- `WAVE7_EXECUTION_BRIEF.md`: §3.1, §3.2, §3.4 (R3 = X, N, G, O), §3.4a, W7-B (L270), W7-C gate (L266).
- `DEFERRED_EXTERNAL_GATES.md`: last committed section §4C (§4C.5 = `W5-EXT-SUPABASE-TEST-PROJECT`, L817); WAVE6/7 add §4D/§4E; WAVE8/9 drafts claim §4F/§4G.

---

## 0. Summary, and what is real today

**Wave 10 in one paragraph.** One AI orchestrator, inside `ai-api`, ported from Core's production path. It reads learner context from a new read-only **AI Learner-Context read model in read-api** (`(user_id, preparation_id)`-scoped, built over the existing event-fed L4 tables, freshness-aware), plus a small set of approved owner Queries. It has:
- a tool gateway: validated args, server-derived scope, stable operation identity, an owner Command port, confirm-before-commit;
- a retrieval index built only from content-api's **public** delivery-ready manifest, the Wave 6 published plane;
- a regression proof that an AI outage blocks no Learning, Planner, Assessment, Settings or content flow.

All of it is behind flags that default to off. Core keeps today's path as the flag-off fallback. **No new database table, Flyway file, Core journal entry, event type or production authority** is added. No existing path changes its safety posture (D-W10-14).

**What exists at 970f06c / ce87bfd (verified):**

| Area | Fact (anchor) |
|---|---|
| Core orchestration (production path) | `src/application/ai/` (13 files, 1,904 lines, plus `__tests__`). `coach.ts` `askAiCoachCore` (L271) persists through `aiServiceClient.system*` (L297–561). Safety: `applySafetyGate` (L198–232) runs on the critic path only and is **FAIL-OPEN** (a classifier failure returns the content; `unsafe`/`unknown` returns a fixed refusal text). Entry points: `src/app/api/ai-coach/ask/route.ts` (NDJSON stream, L100) and the server actions in `src/actions/ai-coach.ts`. UI: `src/app/(app)/koc/**`. |
| Context fan-out | `src/application/ai/context.ts` makes five reads. (1) `withRlsReadDb(... select app_today())`, a **Core DB read** (L36, L89; `app_today()` = `(now() at time zone 'Europe/Istanbul')::date`, `src/db/migrations/0000_fn_app_today.sql`). (2) `progressServiceClient.systemGetAiContext` → `GET /v1/internal/progress/ai-context` (`services/progress-api/src/routes/internal.ts` L183). (3) `examsServiceClient.systemGetAiContext` → `GET /v1/internal/exams/ai-context` (`internal-exams.ts` L46). (4) `plannerServiceClient.systemGetToday` → `GET /v1/planner/today?userId=`. (5) `settingsServiceClient.systemGetSettings` → `GET /v1/internal/settings/user?userId=`. All system calls go out with `createCoreServiceAuthHeaders` plus an explicit `userId`. |
| Study summary semantics | progress-api `getAiContext` (`adapters/postgres-progress-repository.ts` L1743–1760) sums **every** `study_sessions` row of the user (no date filter; only `today_*` filters on `date = today`). Core labels the result `periodDays: AI_COACH_CONTEXT_DAYS` (= 14, `config.ts` L53; `context.ts` L155): the 14 is a label, not a window (C20). |
| Second orchestrator | `services/ai-api` has `StandaloneAiService` (`domain/ai-service.ts`, 251 lines), its own router (66 lines vs Core's 136), critic, models and providers, and `POST /v1/chat` (`routes/chat.ts`): **user bearer** (`requireAuthenticatedUser`), stateless (body messages only; no owner context, no threads, no usage or rate-limit records), NDJSON or JSON, and **FAIL-CLOSED** safety (input and output checks). `ai-safety-close.test.ts` pins it: REJECT → 400; timeout, provider error, malformed result → 503 (cases 2–5), and imports `StandaloneAiService` (L2). It has no prompts, no context and no embeddings. Its only repo caller is `src/actions/__tests__/ai-service-failure-isolation.test.ts`, against a dead port. |
| ai-api tests bound to the old copy | `ai-service.test.ts` and `ai-safety-close.test.ts` construct `StandaloneAiService`; `ai-api-endpoints`, `ai-red-metrics`, `ai-persistence-endpoints`, `ai-persistence-core-delta` use `createAiApp` (`app.ts`). |
| ai-api persistence + build | `/v1/internal/ai/*` (`internal-ai.ts`, `createServiceAuthPolicy` + `AI_SERVICE_AUTH_CALLERS_JSON`). `db/migrate.ts` creates exactly 4 tables, all keyed by `user_id`, with **no `preparation_id`**. `package.json` depends on `@kpss/contracts`, `@kpss/service-core`, `dotenv`, `postgres`, `zod` (**no `uuid`, no `@kpss/curriculum`**). `tsconfig.json` `paths` lists only contracts and service-core (precedent for curriculum: `planner-api/tsconfig.json` L18–19). The `Dockerfile` copies and builds only contracts and service-core; whether the image starts at all (the W6 C26 class of defect) is **not verified** (TBD). |
| Mutations / tools | None. No `tool_calls` or `function_call` anywhere in the AI trees. `journey-registry.ts`: `CJ-AI-TUTOR` = `CURRENTLY_RUNNABLE`; `CJ-AI-TOOL-MUTATION` = `FUTURE_CONTEXT_REQUIRED`; both `cutoverGate: "Wave 10 - AI boundary hardening"`. No name-based UUID code or dependency exists; `src/test/preparation-baseline-fence.test.ts` (W4-C, L105–110) flags sha1/md5 or v5 use in any Node production file that mentions `preparation` or `baseline`. |
| Retrieval | `getEmbeddingProvider` (`src/lib/ai/provider-factory.ts` L106) has no runtime caller. There is no vector store and no RAG. |
| Governance + arch test | `ai-platform` = `LEGACY_AUTHORITY`, `SEALED` (registry ≈L142–150); `domainDefinitions.ai` ≈L373–387; models path pinned (L569); callee slot pinned (L1423); no `contexts.ts` entry. Arch test §8 (L1047–1130) pins exactly 4 AI tables; its zero-Core-DB list omits `context.ts`. `realCallerBindings` (`check-core-runtime-boundaries.ts` L1447–1457) is a positive requirement list (a missing row is not a violation). |
| Outage proof | Client-level test only. No non-AI code imports `@/application/ai` (grep). progress-, planner-, exams-, settings- and content-api hold **no** AI client and no AI variable (grep: only a doc comment and synthetic caller ids in tests). |
| read-api precedent | One GET `server/learner-home-route.ts` (caller exactly `core`, constants `LEARNER_HOME_ROUTE_PATH`/`LEARNER_HOME_CALLER` in `CON/learner-home-read-model.ts` L28–29) over `learner_home_{study_sessions,planner_days,planner_tasks,exams,exam_subject_results,review_items}`. `scope-fence.test.ts` (1,643 lines) pins exact files per vocabulary (§4 W10-P lists every list the new files touch), one route file/route, the caller rule, no SQL in routes, 7 owner clients, V001–V018. L4 `learner_home_study_sessions` has `correct_count`, `wrong_count`, `blank_count`, `duration_seconds`, `completed_at TIMESTAMPTZ` and **no** `question_count` or `date` column (`read-api/src/db/migrate.ts` L206–223). |
| Published plane (W6 R2, in the working tree at ce87bfd) | W6-F: `GET /v1/content/manifest` (public only), `GET /v1/content/artifacts/:artifactKey` (secure/unknown → 404); D-W6-7 no `delivery_ready` event; D-W6-13 `learner_question` is secure. |

---

## 1. Corrections to the roadmap

Applied to `MIGRATION_ROADMAP.md` by W10-O (§4). Rows marked "(unrecorded)" are recorded as notes.

| # | Roadmap text | Repo truth (verified) |
|---|---|---|
| C1 | §M24 row 1, §M3 G14 (≈L211), §M24 mermaid: "progress / planner / exams / settings AI-context edge endpoints" | Only Progress and Exams have `ai-context` routes. Planner and Settings are generic system reads (`/v1/planner/today`, `/v1/internal/settings/user`). A sixth read is a **direct Core DB query** (`app_today()` via `withRlsReadDb`) that the roadmap does not record. |
| C2 | §M5 L302: caller = "Core `AskTutor` route", auth = "forwarded bearer"; deps "`progress-api` / `planner-api`" | There is no `AskTutor` symbol. The entry points are `src/app/api/ai-coach/ask/route.ts` and `src/actions/ai-coach.ts`. Every context and persistence call is a system call (`x-service-auth`, caller `core`, explicit `userId`), not a forwarded bearer. Deps also include exams-api, settings-api, the Core DB and `@kpss/curriculum`. |
| C3 | §M24 row 2 and §M5 L309: "Core + ai-api persistence"; ai-api will "absorb orchestration" | ai-api already holds a second, drifted orchestrator (`StandaloneAiService`, `/v1/chat`) with no production caller. Wave 10 **reconciles two copies into one**; it does not move one. |
| C4 | §M24 row 3: "AI mutations (currently limited)" | There are **zero** domain mutations and no tool calling. §AI4 routing is greenfield. |
| C5 | §M24 row 4: "embeddings provider exists" | True only in Core `src/lib/ai/nvidia-embedding-provider.ts`, and it has no runtime caller. ai-api has none. |
| C6 | §M24 target `(user_id, preparation_id)` | No AI table, DTO or source carries `preparation_id`. read-api resolves Preparation through its migrated-baseline scope (Wave 4), so that is the only available scope source. |
| C7 | §M44 "AI has no foreign-domain DB access" (target) | `context.ts` imports `@/db/rls-client` and drizzle `sql` and runs raw SQL on the Core DB. The arch-test zero-Core-DB list omits it. |
| C8 | (unrecorded) | Core never passes `today` to the progress `ai-context` route, so progress-api falls back to the **UTC** date (`internal.ts` L187) while Core's `snapshotDate` is the Istanbul date. The two disagree between 21:00 and 24:00 UTC. |
| C9 | (unrecorded) | `src/app/(app)/koc/data.ts` L52 is a second, non-AI consumer of progress `ai-context`. Retiring the route breaks the coach page, not only AI. |
| C10 | §M8 L462: "MigrationState per context" | `ai-platform` has a state (`LEGACY_AUTHORITY`) in the registry but no `MIGRATION_CONTEXTS` entry. |
| C11 | §M24 exit item "regression test" | No such test exists. The client-level test proves nothing about owners. |
| C12 | Hard-dependency row ≈L420: "current AI reads domain state via `getAiContext` edge endpoints" | Partially true. See C1. |
| C13 | (governance) | The model catalog must stay at `services/ai-api/src/domain/models.ts`. Moving it would require a registry edit to `dynamicEnvAccessExceptions` (L569). |
| C14 | (governance) | The arch test pins ai-api's DDL to exactly 4 tables. Any AI-DB table is a registry edit, so Wave 10 adds none (D-W10-8). |
| C15 | Scout open item "projection in read-api or ai-api?" | Already locked. `PLATFORM_ARCHITECTURE.md` L1635 and L9147 put the AI Learner-Context projection under **Read API & Operational Projections** (read-api), never in the AI Platform. |
| C16 | §M7 W7/W8/W9 → W10 hard edges | They block **DEV_READY(10)** and the W10 evidence run, not the prerequisite-independent pieces. D-W10-1 records the split. |
| C17 | (leftover) | `src/db/schema/ai-coach/*` is still exported through `src/db/schema/legacy.ts` L22, but the tables were dropped in `0051`. It is a Wave 13 / M27 item. |
| C18 | (behaviour) | `studyStreakDays` is a hard-coded heuristic. `subjectPerformance`, `dueItemsPreview` and `recentReasons` are always `[]`. Wave 10 carries all of them verbatim (D-W10-13). |
| C19 | (neighbour, not AI) | `migrationGovernance["content-delivery"].currentAuthority` still names a live Core KE dependency, contradicting the content-api row at roadmap **L310**. W6-O owns that row; this brief only records the mismatch. |
| C20 | (unrecorded) | The AI "recent study summary" is **all-time**, not 14 days: progress-api sums every session (L1743–1760) and Core only labels it `periodDays: 14` (`context.ts` L155). |
| C21 | (unrecorded) | Two safety postures exist: ai-api `/v1/chat` is fail-closed, Core's coach path is fail-open. Wave 10 keeps each on its path (D-W10-14). |

---

## 2. Tech-lead decisions

Owner defaults, recorded. W10-O copies these into `WAVE10_CLOSURE.md`.

| Id | Decision (default taken) | Evidence / reason |
|---|---|---|
| D-W10-1 | **Split by prerequisite, no dedicated code window.** W10-R1 (A1 orchestration port, D retrieval, E outage proof) codes in the W6 R3 code phase; W10-R2 (C contracts + T tools, P read model, A2 routes/fence, B Core forwarding) in the W7 R3 code phase; W10-R3 (K, H, X, G, O drafts) in the W9 R3 code phase. Each batch commits at its host gate **before** the host evidence run. The W10 tail (H's governance row, EV, G real run, O) starts only after DEV_READY(9) = PASS. **DEV_READY(10) is claimable only in the tail.** | §M7 L401–403; §M8.1 progression rule; the §M7 precedent "W5 bootstrap may begin before the W6 gate"; the WAVE9 R1b precedent (code phase of W6 R3, committed before the W6 EV); WAVE9 §3.4 leaves 5 W9 R3 slots for Wave 10/11. Each batch's own prerequisites (W1 service auth, W4 read-api, W6 published plane, W7/W8/W9 committed code for R3) are committed when it starts. |
| D-W10-2 | **Projection home = read-api.** A read model over the existing L4 tables behind one new GET `GET /v1/internal/ai-learner-context?userId=`, caller allowlist exactly `ai-api`. No new table, projector, event type or Flyway file. Response: the server-resolved `preparationId` (or `warming`), `projectionVersion`, per-source watermark and freshness. | C15; §AI5.1, §AI8, §R20 (derived, rebuildable). |
| D-W10-3 | **Owner Queries kept** for the Learning fields (`weakTopics`, `priorityTopics`, `waBacklogCount`, `srBacklogCount`, via progress `ai-context`) and the exam date (settings). The projection-only form waits for a stable Learning read path (**W10-OWN-1**). | §AI5.1 allows owner reads; no Learning fact reaches read-api; Wave 7 is shadow-only. |
| D-W10-4 | **One orchestrator in ai-api, ported from Core** (Core is the production reference). The `StandaloneAiService` class and the old `domain/{router,critic-pipeline,image-input}.ts` are deleted; Core `src/application/ai/**` and `src/lib/ai/**` stay unchanged as the flag-off fallback (**W10-OWN-3**). **`/v1/chat` mapping (contract kept, removal = Wave 13):** same request/response shapes (`AiChatRequest`, NDJSON `token`/`done`/`error`, JSON), user bearer via `requireAuthenticatedUser` (no service auth, no `userId` from the body); **no owner context** (only the body's `systemPrompt`/`messages`/`message`/`imageDataUrl`, as today); **no thread persistence, no usage or rate-limit record** (as today); **safety = fail-closed**, ai-api's existing input + output `checkSafety` semantics, unchanged. It is re-hosted as `AI/orchestration/chat-service.ts` over the merged router, critic, model catalog and providers. A role choice that differs because Core's router replaces the 66-line one is a recorded delta (§7), never a silent test edit. | C3; C21; §M4.15. |
| D-W10-5 | **Core → ai-api transport:** `POST /v1/internal/ai/coach/ask` (NDJSON), `x-service-auth` caller `core` plus the session `userId`; caller allowlist exactly `core`; no bearer forwarding, no `userId` from the body. | The `internal-ai.ts` pattern; Phase 12 security (no blind multi-hop bearer). |
| D-W10-6 | **Config keys final in R1 (A1); no later slice adds one; env read only in each `config.ts`.** ai-api: `AI_COACH_ORCHESTRATION_ENABLED` (off; mounts the coach route), `AI_CONTEXT_SOURCE` (`owner` default = legacy-equivalent reads; `projection`), `AI_RETRIEVAL_ENABLED` (off), `AI_RETRIEVAL_VECTOR_ENABLED` (off; refused at startup without an engine), `AI_RETRIEVAL_POLL_MS` (lead default recorded in §7 before A1 starts), `AI_TOOLS_ENABLED` (off), `AI_API_{PROGRESS,EXAMS,PLANNER,SETTINGS,READ_API,CONTENT}_BASE_URL`, `AI_API_{PROGRESS,EXAMS,PLANNER,SETTINGS,READ_API}_SERVICE_SECRET` (empty defaults), plus `AI_API_CONTENT_SERVICE_SECRET` only if G0-R1 check (c) finds W6-F's delivery routes authenticated. Core: `AI_COACH_ORCHESTRATION_IN_AI_API` (off; B). read-api: `READ_API_AI_LEARNER_CONTEXT_ENABLED` (off; P). | "Everything new off by default"; one rule for keys (critic 11, 22). |
| D-W10-7 | **"Today"** = the Europe/Istanbul date computed in ai-api (`app_today()` semantics, the `Intl` method of `progress-api/src/domain/istanbul-clock.ts`), passed explicitly as `today` to progress. This fixes C8 in the new path only. | C8; `0000_fn_app_today.sql`. |
| D-W10-8 | **No AI-DB schema change, no new dependency.** `operationId` = an RFC 9562 §5.5 name-based (v5, SHA-1) UUID of `threadId:assistantTurnId:callIndex` under a fixed random namespace constant, **hand-rolled with `node:crypto`** in `AI/tools/operation-identity.ts`; that file contains neither `preparation` nor `baseline` (any case, comments included) and the namespace is not derived from such a string, so the W4-C fence (`preparation-baseline-fence.test.ts` L105–110) stays green. Deduplication is owner-side (the owner commits idempotently by `operationId`). The retrieval index lives in memory per `generationId`; its persistent store is TBD. | C14; §AI4.1; ai-api has no `uuid` dependency and T holds no package file. |
| D-W10-9 | **Retrieval** only from content-api's public delivery routes over HTTP, with a manifest ETag poll (no `delivery_ready` event; D-W6-7 kept); metadata + in-process lexical; vector port disabled (engine, embedding model, reranker TBD). `learner_question` / `secure_game_pool` are never indexed; a manifest that lists either as public is refused. `RETRIEVAL_INDEX_READY` = every READY public entry of generation N fetched, hash-verified and indexed; until then generation N-1 or `degraded`. | §AI12, §AI12.1, §AI17, §AI38, §AI41. |
| D-W10-10 | **Tool policy.** The registry is **empty in every shipped configuration** until a real owner Command exists (R3). Default `confirm_required`: proposal first, owner called only after a confirm by the same user. After an ambiguous timeout: exactly one retry with the same `operationId` (a config constant). Final policy is NEEDS_HUMAN `W10-HUM-TOOL-CONFIRMATION-POLICY`. | §AI4, §AI18, §AI19, §AI28 ("öner ama uygulama"). |
| D-W10-11 | **No `MIGRATION_CONTEXTS` entry** for `ai-platform` (env flags suffice, Node → Node). `migrationState` stays `LEGACY_AUTHORITY`; W10-O updates only `currentAuthority`/`notes`. | C10. |
| D-W10-12 | `ai_coach_*` stays `user_id`-keyed; conversation Preparation scope TBD (**W10-OWN-2**). | §M24 does not require it; C14. |
| D-W10-13 | **Parity first:** legacy heuristics and empty fields are carried verbatim. | C18. |
| D-W10-14 | **Provider unchanged; safety posture kept per path.** NIM, keyword router, single bounded fallback. **Coach path (new in ai-api) = fail-open on the critic path, exactly Core's `applySafetyGate`** (the posture learners get in production today). **`/v1/chat` = fail-closed, unchanged** (`ai-safety-close.test.ts` cases 1–6 keep their assertions). No existing path weakens its posture; whether the coach path should become fail-closed is NEEDS_HUMAN **`W10-HUM-COACH-SAFETY-MODE`** (default until answered: Core parity). **No provider tool-calling wired** (NIM support TBD); tool proposals pass a provider-neutral structured-output parser, proven with the fake provider only. | §AI39; C21; critic 2. |
| D-W10-15 | **Projection-mode exam line:** L4 `learner_home_exams` has no name or duration, so projection mode renders type, date and net (Σ subject nets, checked by P). This is a recorded prompt delta; the `owner` default is unchanged; K re-checks it against the Wave 9 contract. | `read-api/src/db/migrate.ts` L312–347. |
| D-W10-16 | **Windows:** cap 8 agents per window, counted over host + every sibling draft (WAVE8/9/11) + W10. Placement, commit orders and fallbacks: §3.4. | Binding working mode; critic 15–19. |
| D-W10-17 | **Nothing retired in Wave 10:** Core orchestration, the progress/exams `ai-context` routes and DTOs, `koc/data.ts`'s read and `src/db/schema/ai-coach/*` all stay until `W10-EXT-CUTOVER` / Wave 13. | §M4.12–§M4.13; C9, C17. |
| D-W10-18 | **Registry mutex is per file.** Two slices may hold different files of one registry in the same window (sequential commits, each in its own registration commit); one file never has two holders in one window. | WAVE8 §3.2 precedent (W7-O → W8-T in W8 R1); critic 25(b). |
| D-W10-19 | **`studySummary.periodDays` is the legacy label** (the constant 14, `AI_COACH_CONTEXT_DAYS`), carried verbatim; the sums mirror the legacy **all-time** sums. No 14-day filter anywhere. | C20; critic 4. |

---

## 3. Order, dependencies, parallelism, file ownership

### 3.1 Gate 0 (one per batch; the lead records each result in §7)

**G0-R1 (W6 R3 code phase):**
1. Wave 6 R2 committed (D, E, F, M, ST, XH), with the sibling pre-work their briefs put there.
2. This brief committed as `docs/architecture/WAVE10_EXECUTION_BRIEF.md` (lead, docs only); base HEAD recorded; the anchors re-checked in files Wave 6 edited.
3. Read-only checks:
   - (a) no W6 R3 slice and neither W9-C nor W9-B owns a §3.5 W10-R1 path;
   - (b) `package-lock.json`, `services/ai-api/{package.json,tsconfig.json,Dockerfile,src/config.ts}` are unheld in W6 R3 (W6-O, if still in W6 R3, holds only its governance rows; D-W10-18);
   - (c) W6-F's committed delivery paths, shapes and auth match §0 (public → no content credential; any difference recorded, and D-W10-6's conditional key decided);
   - (d) W9-B's `EX/app.ts` and `EX/routes/index.ts` edits are the ones WAVE9 §4 describes (E's in-process exams-api is co-gated with them);
   - (e) capacity: W6 R3 host + sibling agents counted (5, or 6 if W6-O stays); 6 → E takes its fallback (§3.4);
   - (f) Docker and the local PG lane are up.

**G0-R2 (W7 R3 code phase):**
1. A1 committed (else the §3.4 park closure applies); W7 R2 committed after a green gate.
2. Checks: (a) the contract registry and `scope-fence.test.ts` are unheld in W7 R3 (W7-G holds only the `MigrationHistoryImmutabilityTest` V019 pin row); (b) no W7 R3 slice owns a W10-R2 path; (c) W7-B's `w7-learning-read-path-inventory` pins only `progress-client.ts` methods and Core call sites, and W10-B adds or removes none; (d) the facts W7-P added to the progress relay are noted for P's equivalence test (no exact relay counts, §4 W10-P); (e) D's committed `AI/retrieval/index.ts` factory signature recorded for A2's wiring.

**G0-R3 (W9 R3 code phase):**
1. DEV_READY(7) and (8) = PASS, closures committed; W9 R2 committed after a green gate.
2. The lead re-scopes W10-K from the Wave 8 closure and Wave 9's committed code: the planner/assessment read-api sources, any AI-callable Planner Command, any released-review projection (§AI17). Anything absent → `CARVED_OUT`, recorded in §7. Because DEV_READY(9) is not yet claimed, K's Wave 9 rows are re-checked against the W9 closure at G0-tail.
3. The contract registry, `scope-fence.test.ts` and `packages/service-core/src/{service-auth,index}.ts` are unheld in W9 R3 (W9-G holds only its V021 pin row).

**G0-tail (after DEV_READY(9)):**
1. DEV_READY(9) = PASS (W9-O committed); K's Wave 9 rows re-checked (§7); tree porcelain-clean outside `docs/**`.
2. The Node governance registry is unheld (W9-O committed); the next free `DEFERRED_EXTERNAL_GATES.md` section letter is recorded (after W8 §4F, W9 §4G and the letter Wave 11 took at its closure).

### 3.2 Shared registry files (mutex per file, D-W10-18; edited only in the holder's registration commit)

| Registry | Files | Wave 10 holders |
|---|---|---|
| Contract (WAVE6/7 §3.2 list) | `contracts/codegen/bundle.mjs`, `contracts/schema/index.json`, `contracts/generated/**`, `packages/contracts/src/{generated/**,index.ts,neutral-parity.ts}`, `packages/contracts/src/__tests__/{neutral-contracts,answer-key-leak}.test.ts`, `contracts/{README,VERSIONING}.md` | **W10-C (R2, W7 R3 code phase; agent CT).** **W10-K (R3, W9 R3)** only if a re-point changes schema text (§4 W10-K). Not W6 R3 (W9-C holds it there). |
| Spring (scope-fence only) | `services/read-api/src/__tests__/scope-fence.test.ts` | **W10-P (R2) → W10-K (R3)**. No other Spring registry file, unless K binds a Spring command (recorded in §7). |
| Node governance | `scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, `src/lib/migration/contexts.ts`, `docker-compose.services.yml`, root `package.json`, `package-lock.json` | **W10-A1 (R1):** `package-lock.json` only. **W10-H (tail, after W9-O):** the ai-api `realCallerBindings` row and the compose env. **W10-O (tail, after H):** the `ai-platform` `currentAuthority`/`notes` and the closure-coupling `it`. `contexts.ts` is not edited (D-W10-11). |
| service-core (WAVE7 §3.2) | `packages/service-core/src/{service-auth,index}.ts` | **W10-H (R3, W9 R3 code phase)** |
| ai-api (new) | `services/ai-api/{package.json,tsconfig.json,Dockerfile}`, `services/ai-api/src/{app,config,index}.ts`, `services/ai-api/src/routes/index.ts`, `services/ai-api/src/__tests__/ai-scope-fence.test.ts` | **A1 (R1):** `package.json` (`@kpss/curriculum`), `tsconfig.json` (curriculum `paths`, planner-api L18–19 form), `Dockerfile` (copy + build `packages/curriculum`), `config.ts` (every key, D-W10-6). **A2 (R2):** `app.ts`, `index.ts`, `routes/index.ts`, `ai-scope-fence.test.ts`. **K (R3):** any of them, if needed. D and T hold none. |
| read-api (new) | `services/read-api/src/{config,server-index}.ts`, `services/read-api/src/server/read-api-server.ts` | **P (R2) → K (R3)**, if needed |
| Journey | `src/test/migration/e2e/journey-registry.ts` (the two AI entries) | **K (R3)** |
| Docs | `MIGRATION_ROADMAP.md`, `DEFERRED_EXTERNAL_GATES.md`, `WAVE10_CLOSURE.md` | **O (tail)**; this brief's §7 is lead-only |

Rules:
1. A1 commits once: registration (`package.json`, `package-lock.json`, `tsconfig.json`, `Dockerfile`, `config.ts`) together with its code.
2. C's commit precedes every T, P, A2 and B commit (they import C's generated types or `CON` exports).
3. H's governance commit precedes O's.
4. W10 never edits a file a host or sibling slice holds in the same window. Checked holders: W6 R3 — W9-C (contract registry), W9-B (`service-auth`, `EX/{app,routes/index,domain/types}.ts`), W6-O if present (its governance rows); W7 R3 — W7-G (V019 pin row), W7-O (docs + governance rows, tail only); W9 R3 — W9-G (V021 pin row), W9-O (governance + docs, tail only).

### 3.3 Dependency graph

```
G0-R1 (W6 R3 code) ─┬─ W10-A1 orchestration port, owner clients, owner-mode context, parity, registration
                    ├─ W10-D  published-plane retrieval   ← A1 (wt: RetrievalPort), W6-D/F/M committed
                    └─ W10-E  outage-isolation regression  (co-gated with W9-B's exams-api edits)
G0-R2 (W7 R3 code) ─┬─ W10-CT contracts (one registry commit) → tool gateway ← A1 committed (ToolGatewayPort)
                    ├─ W10-P  read-api read model + route  ← C (wt)
                    ├─ W10-A2 coach route, /v1/chat re-host, projection source, wiring, ai-scope-fence ← C, T (wt), A1, D committed
                    └─ W10-B  Core forwarding flag         ← C, A2 (wt)
G0-R3 (W9 R3 code) ─┬─ W10-H  ai-api caller ceiling + owner opt-ins (code)
                    ├─ W10-K  projection-first profile, W8/W9 re-point, read-api hand-offs, tool binding ← H (wt)
                    ├─ W10-X  cross-service e2e ← K, H (wt)
                    ├─ W10-G  gate + evidence collector
                    └─ W10-O  drafts only
G0-tail (DEV_READY(9)) ─ H governance row → porcelain clean → W10 EV → G real run → O rows/docs → QA
```
`wt` = codes against a sibling's working-tree files in the same window; the binding run is the host window gate.

Seams. C's schema text is fixed in §4, so P and A2 start at once. A1 fixes the ports in `AI/orchestration/ports.ts` (committed in R1, so every later consumer builds on committed code):
```ts
LearnerContextSource.load(userId, today)
RetrievalPort.search({ text, limit })   // A1 ships a null implementation
ToolGatewayPort.propose(...) / confirm(...)
```
A1 also creates the stub `AI/tools/index.ts` (`createToolGateway(config)` → a disabled gateway); T owns `AI/tools/**` from R2 and replaces the body behind the same symbol, so A2's wiring never depends on T's working tree compiling. D creates `AI/retrieval/index.ts` (`createRetrievalPort(config)`) in R1; A2 wires it in R2 (null port from `ports.ts` if D is parked).

### 3.4 Run windows (no dedicated code window; cap 8 = host + siblings + W10)

| W10 batch | Host phase | Host + sibling agents (per their briefs) | W10 agents | Total |
|---|---|---|---|---|
| **R1** | W6 R3 code phase | W6-P, X, G (+ W6-O only if it did not move to W7 R1, WAVE7 §3.1) + W9-C, W9-B = **5 (6)** | **3:** A1, D, E (E takes its fallback when the host count is 6) | 8 |
| **R2** | W7 R3 code phase | W7-X, N, G, O (drafting) = **4**; WAVE8/9/11 place nothing here | **4:** CT (one agent: C then T, so the tool schema follows T's needs), P, A2, B | 8 |
| **R3** | W9 R3 code phase | W9-X, G, O = **3**; WAVE9 §3.4 leaves 5 slots for Wave 10/11; Wave 11 has closed by then | **5:** K, H, X, G, O (drafts) | 8 |
| **tail** | after DEV_READY(9) = PASS | — | H governance row, EV, G real run, O | — |

**Commit orders (one combined order per host window; the lead copies each into the host's and WAVE9's §7):**
- **W6 R3:** W6-P/X/G → W9-C → W9-B → W10-A1 → W10-D → W10-E → porcelain clean outside `docs/**` → W6 EV.
- **W7 R3:** W7-X/N/G code (incl. the V019 pin) → W10-C → W10-T → W10-P → W10-A2 → W10-B → porcelain clean → W7 EV.
- **W9 R3:** W9-X/G code (incl. the V021 pin) → W10-H (code) → W10-K → W10-X → W10-G → porcelain clean → W9 EV → W9-G real run → W9-O → **W10 tail:** W10-H governance row → porcelain clean → W10 EV → W10-G real run → W10-O.

**Park rule (every batch).** A red W10 slice never blocks a host gate or EV. The lead (1) saves its `git diff` and new files to `scratchpad/w10-parked/<slice>/`, (2) restores the paths of its **park closure**, (3) commits the host and sibling slices and runs the host EV, (4) re-applies the closure in its re-apply slot. Park closures (a parked slice takes every slice that imports its files):

| Batch | Parked | Closure | Re-apply slot (in order) |
|---|---|---|---|
| R1 | A1 | A1 + D (+ all of R2 except C and P, which do not import A1) | A1 → the single W7 R2 spare slot (W7 R2 = 6 + W8-C = 7), which keeps R2 intact; if a WAVE11 R2 spill claims that slot, A1 + D re-run in the R2 batch in place of A2 and B, and A2 + B move to R3 (R3 then 7 + 3 = 10 → G and O move to the tail, a recorded slip) |
| R1 | D | D | the W7 R2 spare slot if A1 does not need it, else the tail; A2 wires the null RetrievalPort meanwhile |
| R1 | E | E | the W7 R2 spare slot, else the tail |
| R2 | C | C + T + P + A2 + B (everything in R2 imports C) | R3 replaces K's re-point (K becomes a re-scope only, §4 W10-K) and the whole R2 closure runs there; capacity → G and O move to the tail (recorded slip) |
| R2 | T | T (A2 wires A1's stub) | the tail |
| R2 | P | P | R3 (K's read-api hand-off is then P's own work) |
| R2 | A2 | A2 + B | R3 (capacity: G and O move to the tail) |
| R2 | B | B | the tail |
| R3 | H | H + K's opt-in hunk + X | the tail |
| R3 | K | K + X | the tail |
| R3 | X / G | itself | the tail |

"The tail" means one extra code + gate cycle before the W10 EV; it is a recorded slip, never hidden. A slice that cannot be re-applied leaves its §5 rows PARTIAL.

**Fallbacks.** E's first fallback (W6 R3 at 6) is the W7 R2 spare slot; if a WAVE11 R2 spill takes it, E goes to the tail. There is no other free slot before W9 R3 (table below).

**Concurrency statement** (loads from the sibling drafts as written today):

| Host window | Load (host + siblings) | Wave 10 |
|---|---|---|
| W6 R2 | 6 + W8-L + W9-L + W11-C + W11-G = **10** (sibling over-cap; outside W10, flagged for the lead) | **No.** W6-M holds `package-lock.json`; D needs F/M committed. |
| W6 R3 code phase | 5 (6) | **Yes: R1** (3, or 2 + E's fallback). |
| W6 R3 tail (EV, G real run) | — | No W10 file dirty. |
| W7 R1 | 6 + W8-Q + W11-N + W11-SP = **9** (sibling over-cap; flagged) | **No.** |
| W7 R2 | 6 + W8-C = 7 (WAVE11 counts 2 spares; only 1 exists) | **Park re-apply / E fallback only**; yields to a WAVE11 R2 spill. |
| W7 R3 code phase | 4 | **Yes: R2** (4). |
| W7 R3 tail | W7-O + W11 R3 (6) + W8 R1 (7 incl. W7-O) = **14** (sibling over-cap; flagged) | **No.** |
| W8 R1 / W8 R2 | 8 / 6 + W9-A + W9-D = 8 | **No.** |
| W9 R2 | 7 + W8-O tail = 8 | **No.** |
| W9 R3 code phase | 3 | **Yes: R3** (5). |
| After DEV_READY(9) | — | **W10 tail.** |

**Speed.** Wave 10 adds **zero** dedicated code windows and one sequential evidence tail (EV + G real run + O + QA). The host gates carry W10's Node suites; Maven load: one `mvn-fast platform-foundation` for C in R2 (inside the 2-slot cap) and Spring builds in R3 only if K touches Spring.

### 3.4a Execution adaptation

WAVE7 §3.4a items 1–5 and 7 apply unchanged. Differences:
- The cap is 8 agents per window, host + siblings + W10.
- **Maven:** R1 none. R2: W10-C runs `node mvn-fast.mjs platform-foundation` (its generated Java lands in `contracts/generated/java`, which Spring compiles as an extra source root: `services/spring-platform/pom.xml` L59, `platform-foundation/pom.xml` L114; W7-C precedent) under the global 2-slot semaphore; the W7 R3 gate's Spring half is the binding run. R3: only if K touches Spring.
- The host window gate is the binding run for every W10 slice.
- **Live-PG lane (P's equivalence test, WAVE6 T12 mechanics):** variables `W10_LIVE_PG_REQUIRED` and `W10_LIVE_PG_URL` (names that do not end in `DATABASE_URL`). With `W10_LIVE_PG_REQUIRED=1`, a missing or unreachable URL throws in `beforeAll` (FAIL, never skip); unset, the live describe is skipped and that skip is **not evidence**. The default describe runs on embedded PGlite like the W4-O harness. The evidence run passes the URL as an argument (W6 T16 form) and refuses to start if `.env`/`.env.local` define either `W10_*` variable.
- No tests under `scripts/`.

### 3.5 File ownership (outside the shared registry files)

`AI = services/ai-api/src`, `RA = services/read-api/src`, `CON = packages/contracts/src`.

| Slice | Owns exclusively |
|---|---|
| W10-A1 (R1) | `AI/orchestration/**` except `chat-service.ts` and `context-source-projection.ts` (coach service, owner context builder, router, critic, prompts incl. the flag-gated snippet slot, capabilities, image input, Istanbul clock, `ports.ts`); `AI/sources/**` (owner clients + `owner-http.ts` with `createServiceAuthHeaders({ callerId: "ai-api" })`, GET and POST); the stub `AI/tools/index.ts` (handed to T in R2); `AI/domain/{models,types}.ts` (additive edits, C13); `AI/providers/**` (Core's `classify` safety provider and a ported `nvidia-embedding-provider.ts`; ai-api's existing `checkSafety` stays); `AI/__tests__/{context-builder,istanbul-clock,orchestration-coach-service}.test.ts`; `src/test/w10-orchestration-parity.test.ts` + `src/test/fixtures/w10/**` |
| W10-D (R1) | `AI/retrieval/**` (incl. `index.ts` and `content-delivery-client.ts`); `AI/__tests__/retrieval-{index,boundary,degrade}.test.ts`; `src/test/w10-retrieval-published-plane.test.ts` |
| W10-E (R1) | `src/test/w10-ai-{import-fence,outage-isolation}.test.ts`; `src/test/support/w10-{blackhole-server,planted-ai-caller}.ts` |
| W10-C (R2; agent CT) | `contracts/schema/queries/read-api.get-ai-learner-context.v1.json`; `contracts/schema/shared/ai-tool-invocation.v1.json`; their two conformance goldens; `CON/{ai-learner-context,ai-tool-invocation,ai-coach-orchestration}.ts` + tests |
| W10-T (R2; agent CT) | `AI/tools/**` (incl. A1's stub `index.ts`); `AI/__tests__/tool-{gateway,scope-guard,operation-identity,fence}.test.ts`; `AI/__tests__/support/fake-owner-command.ts` |
| W10-P (R2) | `RA/server/ai-learner-context-route.ts`; `RA/projection/ai-learner-context-read-model.ts`; `RA/__tests__/ai-learner-context-{route,read-model}.test.ts`; `src/test/w10-ai-learner-context-equivalence.test.ts` (default + live-PG describes) |
| W10-A2 (R2) | `AI/orchestration/{chat-service,context-source-projection}.ts`; `AI/sources/read-api-ai-context-client.ts` (new file in A1's directory); `AI/routes/{internal-coach,chat}.ts`; deletion of `AI/domain/{ai-service,router,critic-pipeline,image-input}.ts`; `AI/__tests__/{coach-route,chat-route,context-source-projection}.test.ts`; the existing `AI/__tests__/{ai-service,ai-api-endpoints,ai-safety-close,ai-red-metrics,ai-persistence-endpoints,ai-persistence-core-delta}.test.ts` for import / constructor edits and recorded router deltas only (assertions otherwise unchanged; `createAiApp` keeps its existing options, new dependencies optional) |
| W10-B (R2) | `src/lib/api-edge/ai-client.ts` (adds `systemCoachAskStream`; existing methods unchanged); the flag branches in `src/app/api/ai-coach/ask/route.ts` and `src/actions/ai-coach.ts`; `src/app/api/ai-coach/ask/__tests__/forwarding.test.ts`; `src/test/w10-coach-browser-contract-parity.test.ts`; one method row in `src/lib/api-edge/__tests__/edge-lineage-contract.test.ts`, only if that file lists client methods |
| W10-H (R3) | `packages/service-core/src/__tests__/ai-platform-caller-ceiling.test.ts`; owner opt-in lines in progress `routes/internal.ts` (`ai-context` only), exams `routes/internal-exams.ts` (`ai-context` only), the settings user and planner today route files (named at slice start); `services/{progress,exams,settings,planner}-api/src/__tests__/ai-caller-ceiling.test.ts`. **No read-api file** (K applies the read-api opt-in). |
| W10-K (R3) | R3 hand-offs: `AI/orchestration/context-source-projection.ts` and `AI/sources/read-api-ai-context-client.ts` (from A2); `RA/projection/ai-learner-context-read-model.ts`, `RA/server/ai-learner-context-route.ts` (incl. the ai-api opt-in line against H's working-tree option), `RA/__tests__/ai-learner-context-{route,read-model}.test.ts` and `src/test/w10-ai-learner-context-equivalence.test.ts` (from P); W8/W9 re-point files named at G0-R3; `AI/tools/bindings/**`; `src/test/w10-projection-first-profile.test.ts` |
| W10-X (R3) | `src/test/w10-ai-boundary-e2e.test.ts`; `src/test/support/w10-recording-proxy.ts` |
| W10-G (R3) | `scripts/w10/{ai-boundary-gate,collect-evidence}.ts`; `src/test/w10-ai-boundary-gate.test.ts` |
| W10-O (R3 drafts, tail) | `docs/architecture/WAVE10_CLOSURE.md` |

**Unchanged in Wave 10 (nobody owns them):** progress-api and exams-api adapters and DTOs; `src/application/ai/**`; `src/lib/ai/**`; `src/app/(app)/koc/**`; the four AI tables; content-api; `ai-persistence-postgres.test.ts`; every Spring module (except under K, if recorded).

### 3.6 Local rollback

Configuration only: unset the W10 flags (D-W10-6). Wave 10 adds no table, file store, event or schema, so there is nothing to clean. Rollback after an external cutover belongs to `W10-EXT-CUTOVER`.

### 3.7 Risks

1. **Host-gate load and host evidence.** W10 code lands in three hosts' evidence commits. The park rule (§3.4) keeps a red W10 slice out of every host EV.
2. **Exact prompt parity.** A later Core prompt change must update A1's fixtures in the same commit.
3. **Wave 8/9 unknowns.** Handled by the G0-R3 re-scope and the G0-tail re-check; anything absent becomes `CARVED_OUT`.
4. **L4 study-session fidelity (replaces the old "retention" risk).** Legacy sums are all-time over `study_sessions(question_count, correct, wrong, blank, duration_min, date)`; L4 holds `correct_count`, `wrong_count`, `blank_count`, `duration_seconds`, `completed_at` and drops a fenced learner's rows (`subject-fence.ts` L90). Whether `question_count = correct + wrong + blank`, whether `Σ duration_seconds / 60` reproduces `Σ duration_min` after rounding, and which calendar date `completed_at` maps to are **not verified** (TBD). P proves each mirror on the equivalence fixture; a field that is not exact is left out of v1 (`studySummary` and `todayActivity` stay on the progress Query, recorded in §7), never approximated.
5. **Stage-1 credentials.** ai-api caller credentials are synthetic locally (`W10-EXT-SERVICE-IDENTITY`).
6. **Sibling over-caps.** W6 R2 (10), W7 R1 (9) and the W7 R3 tail (14) are over the cap in the sibling drafts. W10 takes no slot there; any sibling re-plan that moves work into W6 R3, W7 R3 code or W9 R3 code re-opens §3.4 (re-checked at each G0).
7. **Image build.** The ai-api Dockerfile gains the curriculum copy, but no local gate builds or starts the image (C26 class unknown; `W10-EXT-DEPLOYED-AI-PATH`).

---

## 4. Slice specs

**Common gates for every slice:**
- targeted tests green and collected (a skipped file is not a pass);
- `npm run typecheck`;
- `npm run lint` on touched files;
- `npm run test:boundaries` for any `.ts` change under `services/`, `src/`, `packages/`, `scripts/` (WAVE7 T14 attribution while siblings are dirty);
- `npm run contracts:check` after any contract-registry change;
- the binding run is the host window gate.

### W10-A1: orchestration port, owner context, parity (R1, W6 R3 code phase)

**Scope.**
1. **Registration (one commit with the code):** `@kpss/curriculum` in `services/ai-api/package.json`; `package-lock.json`; `tsconfig.json` `paths` for `@kpss/curriculum` and `@kpss/curriculum/*` (planner-api L18–19 form); `Dockerfile` copies `packages/curriculum/{package.json,tsconfig.json,src}` and builds it before ai-api; `config.ts` with every D-W10-6 key (an enabled source without a credential refuses to start; vector on without an engine refuses to start).
2. **Port Core's orchestration** into `AI/orchestration/**` with behaviour parity (NodeNext, `.js` import suffixes):
   - Core's router (136 lines) is the orchestration router;
   - the critic pipeline, the prompts (incl. `<STUDENT_DATA>`), capabilities and image input;
   - the model catalog merged in place in `AI/domain/models.ts`, additively (the old copy keeps compiling until A2 deletes it);
   - **coach safety = Core's `applySafetyGate`, fail-open, critic path only** (D-W10-14), and the single bounded fallback;
   - usage and rate limiting through ai-api's own repository (no HTTP to itself);
   - **retrieval snippets:** the prompt builder inserts `RetrievalPort` hits inside the student-data delimiter only when `AI_RETRIEVAL_ENABLED`; with the null port nothing is inserted (D owns no orchestration file).
3. **Owner context builder.** `owner` source = the four Core owners over `AI/sources/**`:
   - progress `ai-context` with an explicit Istanbul `today`;
   - exams `ai-context` with limit `AI_COACH_CONTEXT_MAX_EXAMS`;
   - planner `GET /v1/planner/today`;
   - settings `GET /v1/internal/settings/user`;
   - topic names from `@kpss/curriculum` `CANONICAL_TOPICS`, as in Core.
4. `owner-http.ts` is the only `fetch` in ai-api: GET for owner reads, POST reserved for `AI/tools/owner-command-port.ts` (enforced by A2's fence). Stub `AI/tools/index.ts` exports `createToolGateway(config)` returning a gateway that answers `TOOLS_DISABLED`.

**Tests.**
- **`src/test/w10-orchestration-parity.test.ts`** (fixture owner responses; a pinned clock where the UTC and Istanbul dates agree; `vi.mock` of Core's clients and `withRlsReadDb`):
  - (a) Core `buildAiCoachContext` / `buildFastAiCoachContext` and ai-api's `owner` builder (stub owner servers) return deep-equal objects;
  - (b) identical prompt message arrays per router role;
  - (c) the same role for every input of Core's `router.test.ts`;
  - (d) the same critic and safety invocation sequence with the fake provider, incl. a throwing safety provider (both return the content: fail-open parity).
- **`istanbul-clock.test.ts`:** `2026-01-01T21:30Z` → `2026-01-02`; `20:59Z` → `2026-01-01`; every progress call sends `today=`.
- **`context-builder.test.ts`:** `owner` calls exactly the four owner routes (request recorder); an owner timeout degrades a field exactly as Core does.
- **`orchestration-coach-service.test.ts`:** persistence order and rules (no assistant row on failure), one rate-limit consume per ask, usage per invocation; snippet slot empty with the null port and inside `<STUDENT_DATA>` with a fake port when the flag is on.
- The existing ai-api suites stay green unmodified (A1 deletes and rewires nothing).

**Exit.** Arch test §8 unchanged and green; `test:boundaries` 0 new violations; `preparation-baseline-fence` green.

### W10-D: retrieval from the published plane only (R1, W6 R3 code phase)

**Scope.**
- **Client** `AI/retrieval/content-delivery-client.ts`: `GET /v1/content/manifest` (`If-None-Match`) and `GET /v1/content/artifacts/:artifactKey`, base URL `AI_API_CONTENT_BASE_URL`, sending through A1's `owner-http.ts` (working tree in R1).
- **Poller:** interval `AI_RETRIEVAL_POLL_MS`; 304 → no work.
- **Build of N+1.** The generation is refused (incident; N is kept) if any of these holds:
  - a public entry of kind `learner_question` / `secure_game_pool`, or with `visibility != "public"`;
  - an artifact whose `sha256(JCS(body)) != artifactKey`;
  - a planted answer-key sentinel (`correct_answer`, `answerKey`, an option `isCorrect`).
- **Index:** a deterministic, Turkish-casefold-aware lexical index plus subject/topic/kind metadata, swapped in atomically only when complete (`RETRIEVAL_INDEX_READY`).
- **`RetrievalPort.search`** (A1's port): hits `{ generationId, artifactKey, snippet }` or `{ degraded: "NO_INDEX" | "SOURCE_UNAVAILABLE" }`. A query never carries user data.
- **Factory** `AI/retrieval/index.ts` `createRetrievalPort(config)`; vector on without an engine → refused (config already refuses at startup).
- D adds **no config key, no wiring and no ai-scope-fence edit**: A1 owns the keys, A2 wires the factory and lists D's committed client and the two delivery paths in the fence (R2).

**Tests.**
- **Index:** golden ranking; 304 → no rebuild; a new ETag → one build and one swap; a mid-build failure → N still served.
- **Boundary:** a secure kind listed as public → refused, 0 artifact fetches; a planted sentinel → refused; the request recorder sees only the two delivery paths; `AI/retrieval/**` has no `/v1/internal/`, `knowledge-engine`, `question-bank`, `authoring` or `secure/` string, no `postgres`, no Spring URL and no `fetch(`; every check bites.
- **Degrade:** content-api down → `SOURCE_UNAVAILABLE`, and A1's coach service still answers (direct service call; the route is A2's); no generation yet → `NO_INDEX`.
- **`src/test/w10-retrieval-published-plane.test.ts`:** against the real content-api over its baked generation, the index is READY on that `generationId`, and every hit is a public READY manifest entry.

### W10-E: AI outage isolation regression (R1, W6 R3 code phase)

- **`w10-ai-import-fence.test.ts`** (the primary guard):
  - Scope: non-test files under `src/`, `services/*/src` (not ai-api) and `packages/*/src`.
  - The importers of `@/application/ai/*`, `@/lib/ai/*` and `@/lib/api-edge/ai-client` equal the exact allowlist captured at the G0-R1 base: the AI entry points, `src/app/(app)/koc/**`, and the AI trees.
  - No non-AI service names `AI_API_BASE_URL`, an `AI_API_*` key, `ai-api:` or `:3002`, or imports `@kpss/ai-api` or `services/ai-api`.
  - Bites on a planted import and a planted variable; B's later flag branch adds no new importer file.
- **`w10-ai-outage-isolation.test.ts`** (a regression guard; at the base it holds by construction, because no owner has an AI client, so its value is that it bites):
  - Setup: progress-, planner-, exams- and settings-api and content-api run in process with the helpers their existing tests use. A blackhole server accepts, never answers and counts connections; every AI variable a process could read points at it.
  - Flows: study-session create and complete; SR review submit; wrong-answer create; planner today read and task update; exam create and list; settings read; content-api manifest plus one public artifact. Each flow has a deadline (2× its p99 on the fixture, recorded in §7).
  - Pass: every flow returns its normal 2xx body within its deadline, and the blackhole records **0 connections**.
  - **Bite:** `support/w10-planted-ai-caller.ts` wraps one owner app with a planted handler that calls the blackhole before answering; the same harness must then report ≥ 1 connection **and** a deadline miss for that flow (proving both detectors work), and the planted wrapper is never imported outside this test.
  - The "ai-api up with a throwing provider" repetition is dropped (no owner calls ai-api, so it proves nothing); the Core-side outage (Core ask → `error`, owners unaffected) is X (e).
- **Co-gate:** the exams-api flows bind at the W6 R3 gate after W9-B's commit; a red flow whose evidence sits in W9-B's working-tree files is attributed (T14) and re-run after W9-B commits.

### W10-C: contracts, single registry commit (R2, W7 R3 code phase; agent CT, before T)

- **`read-api.get-ai-learner-context.v1`** (`queries/read-api.get-ai-learner-context.v1.json`; precedent `read-api.get-learner-home.v1`). Request `{ userId }`. Response:
  ```
  { status: "ready" | "warming",
    preparationId: uuid | null,
    projectionVersion,
    today,
    sources: [{ source, watermark, freshness: "fresh" | "stale" | "warming" }],
    todayActivity?: { questions, studyMinutes },
    studySummary?: { periodDays, totalQuestions, correct, wrong, blank, studyMinutes },
    dueReviewsCount,
    todayProgram: { dayNumber | null, isRestDay, tasks: [{ title, subjectKey | null, status }] },
    recentExams: [{ examDate, examType, totalNet }] }
  ```
  - Every property carries `x-field-source` (its L4 table and columns).
  - `studySummary.periodDays`: `const` 14, described as "legacy label (`AI_COACH_CONTEXT_DAYS`); the sums are all-time" (D-W10-19). `todayActivity` and `studySummary` are optional because P may leave them out (§3.7 risk 4).
  - A field L4 cannot support is left out of v1, never defaulted.
  - `additionalProperties: false`; no free text beyond task titles; no answer-key field.
  - `CON/ai-learner-context.ts` exports `AI_LEARNER_CONTEXT_ROUTE_PATH` and `AI_LEARNER_CONTEXT_CALLER = "ai-api"` (the `CON/learner-home-read-model.ts` L28–29 pattern).
- **`ai-tool-invocation.v1`** (`shared/ai-tool-invocation.v1.json`; id and file name match):
  ```
  { toolName: ^[a-z][a-z0-9_.-]{2,63}$,
    toolVersion: ≥ 1,
    operationId: uuid,
    scope: { userId, preparationId | null },
    args: object,
    confirmation: { mode: confirm_required | suggest_only,
                    confirmedAt: date-time | null } }
  ```
  `x-contract.note`: "scope is server-derived; model-supplied scope keys are rejected (§AI19)".
- **TS-only, exported from `CON/index.ts`:** `CON/ai-coach-orchestration.ts` (the coach-ask request and NDJSON events, shared by A2 and B; `@kpss/contracts` exports only `.` and `./generated`, so it must go through the barrel).
- **Tests:** the goldens validate; the answer-key leak test covers both schemas; neutral parity holds; the validators reject an extra property, a non-UUID `operationId`, a missing `confirmation` and `periodDays ≠ 14`.
- **Gates:** `npm run contracts:check`; `npx vitest run packages/contracts`; typecheck; **`node mvn-fast.mjs platform-foundation`** (generated Java compiles; W7-C precedent).

### W10-T: tool gateway against a fake owner (R2, W7 R3 code phase; agent CT, after C)

**Scope.**
- A versioned registry: name, version, a zod args schema, the owner Command target, the confirmation mode.
- The gateway chain: `propose` → parse → lookup → validate → scope guard → `operationId` → pending proposal → `confirm` (same user principal) → `OwnerCommandPort.execute(ai-tool-invocation.v1)`.
- `AI/tools/owner-command-port.ts` sends **through A1's `owner-http.ts`** (POST); `AI/tools/**` contains no `fetch(` at all.
- A provider-neutral `{"tool", "args"}` parser.
- `AI/tools/operation-identity.ts`: hand-rolled v5 per D-W10-8 (no new dependency; no `preparation`/`baseline` text).
- `AI/tools/index.ts` `createToolGateway(config)` (A1's symbol): off unless `AI_TOOLS_ENABLED`; the shipped registry is empty; the pending store is in memory (a durable store is TBD).

**Tests.**
- **Gateway:** `UNKNOWN_TOOL`, `UNKNOWN_TOOL_VERSION`, `INVALID_ARGS` (an extra arg); flag off → `TOOLS_DISABLED`, 0 owner calls; `confirm_required` → 0 owner calls before the confirm and 1 after; a confirm by another user → `CONFIRMATION_PRINCIPAL_MISMATCH`, 0 calls; `suggest_only` never calls the owner; owner 4xx → tool error, no retry; timeout → exactly one retry with the same `operationId`.
- **Scope guard:** `userId`, `user_id`, `preparationId`, `preparation_id`, or any undeclared UUID-valued key → `FOREIGN_SCOPE_REJECTED`, even when the value equals the caller's own id. `scope` always equals the server context.
- **Operation identity:** the RFC 9562 Appendix A v5 example vector (namespace and expected value copied from the RFC at slice start, recorded in §7) reproduces; the same `(threadId, turnId, callIndex)` gives the same id; a different `callIndex` gives a different one; version nibble 5 and variant bits checked. With the deduplicating fake owner, a duplicate execute after an ambiguous timeout gives exactly one committed command.
- **Fence:** `AI/tools/**` has no `postgres`, no `drizzle-orm`, no `@/`, no `sql` tag, no `fetch(`, no `*_DATABASE_URL` (§AI18), and only `owner-command-port.ts` imports `../sources/owner-http.js`. It bites.

### W10-P: read-api AI learner-context read model (R2, W7 R3 code phase)

**Scope.**
- `ai-learner-context-read-model.ts`: SELECT-only over the existing `learner_home_*` tables, in a `ISOLATION LEVEL REPEATABLE READ READ ONLY` snapshot, at `readActiveProjectionVersion(tx, …)`.
  - Preparation scope comes from the learner-home scope cache (read only; never `recordLearnerHomePreparation`): fenced → `fenced`; unresolved → `warming`.
  - Legacy semantics mirrored from progress-api's `getAiContext` SQL, read-only: **all-time** sums for `studySummary` (no date window; `periodDays` is the constant label, D-W10-19), `today`-filtered sums for `todayActivity`, the same rounding and status filters. Each mirror is proven exact on the equivalence fixture or the field is left out (§3.7 risk 4).
  - Field sources: `todayActivity` / `studySummary`: `study_sessions`; `dueReviewsCount`: active `review_items` with `next_review_date ≤ today`; `todayProgram`: `planner_days` + `planner_tasks`; `recentExams`: last `AI_COACH_CONTEXT_MAX_EXAMS`, net = Σ `exam_subject_results.net`; `sources[]`: watermarks read in the same snapshot as the data.
  - Anything L4 cannot mirror → left out of v1, recorded in §7.
- Route `ai-learner-context-route.ts` (the learner-home pattern), registered by `read-api-server.ts` only with `READ_API_AI_LEARNER_CONTEXT_ENABLED`:
  - `requireServiceAuth(ctx, policy)`, then `new Set([AI_LEARNER_CONTEXT_CALLER])`; path through `AI_LEARNER_CONTEXT_ROUTE_PATH` only;
  - exactly one UUID `userId`; `no-store`; errors never echo the learner id;
  - the route names no `preparationId`/`preparation_id` and no `learner_home`/`LearnerHome` token (it delegates to the read model).

**`scope-fence.test.ts` edits (P is the file's holder; each edit names its bite).** These are the only `it`s P changes; every other `it` stays unmodified.
1. Exact-file vocabulary lists gain `src/projection/ai-learner-context-read-model.ts` (a new constant `AI_LEARNER_CONTEXT_READ_MODEL`):
   - `STUDY_SESSION_VOCAB_FILES` (L300; `PROGRESS_BANNED_EVERYWHERE` L289 bans `learner_home` everywhere);
   - `PLANNER_VOCAB_FILES` (L851, `learner_home_planner`);
   - `EXAMS_VOCAB_FILES` (L964, `learner_home_exam`);
   - `REVIEW_ITEM_VOCAB_FILES` (L1074, `learner_home_review_items`).
   Not `INSIGHT_VOCAB_FILES` (the model reads no insight). The non-vacuous loops (L878, L991, L1115) then require the model to really name each table. Bite: the AI route file and a look-alike `src/projection/ai-other.ts` are not in any list.
2. `PREPARATION_SCOPE_FILES` (L166) gains the read model only (the route stays outside). Bite (L1419 `it`): the strip removes `preparationId` in the model, not in `src/server/ai-learner-context-route.ts`.
3. `SERVER_FILES` (L153) gains the route file. Consequences, edited in the same commit: L1318 (`src/server/` equals `SERVER_FILES`), L676/L688 (service-core import allowance now four files), and the L1442 comment/assertions in the W4-O bite `it` ("names exactly four files"; the entry, the read models and the composition root still may not import service-core).
4. L1329: the server registers exactly the two health probes, calls `registerLearnerHomeRoute(` and `registerAiLearnerContextRoute(` once each; the AI route file registers exactly `AI_LEARNER_CONTEXT_ROUTE_PATH` through `server.get(`; no literal `/v1/` in any server file; no other file registers a route. Bite: a third registration or a literal path fails.
5. New `it`: the AI route authorizes exactly `ai-api` via `new Set([AI_LEARNER_CONTEXT_CALLER])` and `requireServiceAuth(ctx, policy)`, never `core`, never `allowProjectionReadCaller`. Bite on synthetic text with `core` and with the opt-in.
6. L1355: no SQL in any `SERVER_FILES` entry (now incl. the AI route); a new assertion that the AI read model's `writeTargets` is `[]`, that it holds `ISOLATION LEVEL REPEATABLE READ READ ONLY` and `readActiveProjectionVersion(tx,`, and that it names no `INSERT|UPDATE|DELETE|CREATE|ALTER`. Bite: a synthetic `INSERT INTO learner_home_preparations` in the model fails.

**Tests.**
- **Route** (`RA/__tests__/ai-learner-context-route.test.ts`): off → absent. On → `ai-api` 200; `core` or `read-api` 403 with the invalid-credential text; two `userId`s → 400; fenced → 404; unknown → 200 `warming`. The body passes C's validator.
- **Read model:** statement capture shows SELECT only; the snapshot and the pointer read are inside one transaction.
- **Equivalence** — `src/test/w10-ai-learner-context-equivalence.test.ts` (root test, because a service test may not import another service; the W4-O harness `src/test/w4o-learner-home-equivalence.test.ts`: real progress/planner/exams producers → relays → backbone → read-api runner). On a seeded learner, every v1 field equals the legacy owner DTO (progress `ai-context` with the same `today`, planner today, exams `ai-context` date and net). Pinned clock with equal UTC and Istanbul dates. It asserts per-learner field values and watermarks only, **never an exact relay or backbone row count** (W7-P added learning facts to the progress relay in W7 R2; W7 §3.2 (iv)–(vi) precedent). Default describe on embedded PGlite; live-PG describe per §3.4a (needed for the snapshot claim).
- Existing learner-home suites pass unmodified.

**Gates:** `npx vitest run services/read-api packages/contracts src/test/w10-ai-learner-context-equivalence.test.ts`, plus the live-PG lane command (`W10_LIVE_PG_REQUIRED=1 W10_LIVE_PG_URL=<PG17 admin URL> npx vitest run src/test/w10-ai-learner-context-equivalence.test.ts --reporter=json`, `numPendingTests = 0`).

### W10-A2: coach route, `/v1/chat` re-host, projection source, wiring, ai-api fence (R2, W7 R3 code phase)

**Scope.**
1. **`POST /v1/internal/ai/coach/ask`** (`AI/routes/internal-coach.ts`), mounted only with `AI_COACH_ORCHESTRATION_ENABLED`:
   - `requireServiceAuth`, then a caller allowlist of exactly `core` (other callers get the same 403 text as an invalid credential);
   - body `{ userId, threadId?, message, image? }` validated by `CON/ai-coach-orchestration.ts`;
   - drives A1's coach service; Core's NDJSON events and persistence rules (no assistant row on failure); fail-open safety (D-W10-14).
2. **`/v1/chat` re-host** per D-W10-4: `AI/orchestration/chat-service.ts` over the merged router/critic/catalog/providers, **fail-closed** `checkSafety` input + output exactly as today, no context, no persistence; `AI/routes/chat.ts` keeps its shapes and auth. Delete `AI/domain/{ai-service,router,critic-pipeline,image-input}.ts`. Re-target `ai-safety-close.test.ts` and `ai-service.test.ts` to `chat-service.ts` (import and constructor lines only; all safety assertions and status codes unchanged); a role assertion that changes because of the merged router is a recorded delta (§7).
3. **`projection` source** (`context-source-projection.ts` + `AI/sources/read-api-ai-context-client.ts`) on C's generated types: read-api for the v1 fields, plus progress and settings for the D-W10-3 fields only; a left-out v1 field falls back to its owner Query (recorded).
4. **Wiring** (`app.ts`, `index.ts`, `routes/index.ts`): the coach route behind its flag; `createToolGateway` from `AI/tools/index.ts`; `createRetrievalPort` from D's committed `AI/retrieval/index.ts` (null port if D is parked); `createAiApp` keeps its existing options (new dependencies optional) so `ai-red-metrics`, `ai-persistence-*` and `ai-api-endpoints` need no edit beyond imports.
5. **`ai-scope-fence.test.ts`:**
   - outbound HTTP only through `AI/sources/owner-http.ts`: no other `fetch(` in ai-api; owner-http importers ⊆ `AI/sources/**`, `AI/tools/owner-command-port.ts`, `AI/retrieval/content-delivery-client.ts`;
   - routes ⊆ `GET /v1/internal/progress/ai-context`, `GET /v1/internal/exams/ai-context`, `GET /v1/planner/today`, `GET /v1/internal/settings/user`, `GET /v1/internal/ai-learner-context`, `GET /v1/content/manifest`, `GET /v1/content/artifacts/:artifactKey`;
   - POST through owner-http only from `AI/tools/owner-command-port.ts`;
   - no `@/`, no `drizzle-orm`, no env read outside `config.ts`, no `*_DATABASE_URL` except the two AI ones;
   - every detector bites (planted `fetch`, planted route, planted POST, planted env read).

**Tests.**
- **`coach-route.test.ts`:** 404 without the flag; with the flag only `core` gets 200; `read-api`, an unknown caller or a bearer-only call get 401/403; a non-UUID `userId` gets 400; order `token…` then `done{threadId}`; user and assistant messages persisted once each; one rate-limit consume per ask; a provider error gives an `error` event and no assistant row.
- **`chat-route.test.ts`:** bearer required; no service-auth path; no persistence or usage write (repository spy = 0 calls); NDJSON and JSON shapes as today; with `ai-safety-close.test.ts` green unchanged (REJECT 400, timeout/error/malformed 503).
- **`context-source-projection.test.ts`:** `projection` calls read-api, progress and settings and never exams or planner (request recorder); `warming` → owner fallback per field (recorded).
- Every existing ai-api suite green.

**Exit.** Arch test §8 unchanged; `test:boundaries` 0 new violations; `ai-service.ts` absent.

### W10-B: Core forwarding behind a flag (R2, W7 R3 code phase, after A2)

**Scope.**
- Flag off: today's path, byte for byte.
- Flag on, the ask route and the action call `aiServiceClient.systemCoachAskStream`:
  - service auth as `core`; `userId` from `getAuthenticatedUser()`; body fields only `threadId`, `message`, `image` (types from `CON/ai-coach-orchestration.ts`);
  - the ai-api NDJSON maps one-to-one onto today's browser NDJSON;
  - Core's context, rate-limit and usage code is not called;
  - ai-api unreachable → the existing `error` event within the client timeout, and no Core thread write.
- Thread CRUD actions are unchanged.

**Tests.**
- **`forwarding.test.ts`:** flag off → 0 forwards; flag on → 0 calls to the progress, exams, planner and settings clients and to `withRlsReadDb`; exactly one forward with caller `core` and the session `userId`, even when the body carries another `userId`; ai-api down → an `error` event and no `systemAppendThreadMessage`.
- **`w10-coach-browser-contract-parity.test.ts`:** with fake providers, the browser event-type sequence and the `done` payload shape are identical with the flag off (Core orchestrator) and on (Core → in-process ai-api on A2's working tree, `owner` source, stub owners).
- Existing Core AI suites, `route-auth.test.ts` and E's import fence pass unmodified.

### W10-K: projection-first profile, W8/W9 re-point, tool binding (R3, W9 R3 code phase; re-scoped at G0-R3)

K holds, in R3, every W10 read-api file (§3.5 hand-offs from P), `scope-fence.test.ts`, the read-api registry files if needed, and the contract registry only if a re-point changes schema text.
1. **Local proof profile** `AI_CONTEXT_SOURCE=projection`; the default stays `owner` until `W10-EXT-CUTOVER`. `w10-projection-first-profile.test.ts`: outbound set = exactly {read-api AI context, progress `ai-context`, settings user}; 0 exams and 0 planner calls; the prompt equals `owner` mode except the D-W10-15 exam line.
2. **Re-point** the planner and assessment fields of the read model to the read-api sources Wave 8/9 committed, with the matching scope-fence list edits (each with a bite) and the equivalence test re-run. A change of `x-field-source` or of any field is a contract-registry edit by K in W9 R3 (free there), allowed only as `contracts/VERSIONING.md` permits within v1; anything VERSIONING classifies as breaking is **CARVED_OUT** (no v2 in Wave 10), recorded in §7.
3. **Read-api opt-in:** K adds H's ai-api opt-in to `ai-learner-context-route.ts` (against H's working-tree `service-auth.ts` option) and updates P's caller `it` to accept exactly that opt-in (bite: any other option fails); a ceiling case (ai-api served on this route, refused on the learner-home route) joins the route test. Commit order H → K.
4. **Real tool binding,** if Wave 8 ships an AI-callable Planner Command: bind one tool in `AI/tools/bindings/**`; prove owner-side idempotency by `operationId` against the real local owner; set `CJ-AI-TOOL-MUTATION` to the status the contract supports. Otherwise the journey stays `FUTURE_CONTEXT_REQUIRED` and the row is `CARVED_OUT` (`W10-OWN-4`).
5. **§AI17:** record Wave 9's released-review projection as the only assessment input to learner AI, or `CARVED_OUT` (`W10-OWN-5`); re-checked at G0-tail against the W9 closure.

### W10-H: ai-api caller ceiling (R3 code; governance row in the tail)

**Scope.**
- `service-auth.ts`: `AI_PLATFORM_READ_ONLY_CALLER_IDS = ["ai-api"]` (frozen), refused centrally unless the call site opts in, like `PROJECTION_READ_ONLY_CALLER_IDS`; placed next to W7-B's, W8-B's and W9-B's ceilings.
- Opt-ins (H) on: progress `ai-context`, exams `ai-context`, settings user, planner today, and K's bound Command route if any. The read-api AI route opt-in is applied by K (§4 W10-K item 3).
- **Tail commit (after W9-O, before the W10 EV):** `realCallerBindings` gains `services/ai-api/src/sources/owner-http.ts` → `callerId: "ai-api"`; `docker-compose.services.yml` gets the ai-api env.

**Tests.**
- Central refusal gives the invalid-credential 403 body.
- Per owner, over real HTTP: `ai-api` is refused on at least one mutating route and one non-allowlisted read route, and served on its opt-in.
- `exams-api/.../projection-caller-ceiling.test.ts`, `progress-api/.../snapshot-caller-authorization.test.ts` (which already lists `ai-api` among other workloads) and every W4/W7/W8/W9 ceiling test pass **unmodified**.
- `test:boundaries` = 0.

### W10-X: cross-service local e2e (R3, W9 R3 code phase)

**`w10-ai-boundary-e2e.test.ts`.**
- Setup: the real Core ask handler with the flag on; in-process ai-api (fake provider, projection mode, retrieval on content-api's baked generation, tools on with K's binding or T's fake owner); read-api seeded through the W4 harness; the progress and settings owners; a recording proxy on every ai-api upstream.
- Assertions:
  - (a) outbound ⊆ the ai-scope-fence allowlist; 0 exams/planner calls; no DB connection except the AI DB;
  - (b) prompt snippets come only from public READY entries;
  - (c) propose → confirm → one owner commit; a forced ambiguous timeout → one retry with the same `operationId` and one effect;
  - (d) a `preparation_id` arg → `FOREIGN_SCOPE_REJECTED`, 0 owner calls;
  - (e) kill ai-api → E's owner flows stay green (re-run on the Wave 8/9 owners named at G0-R3), and the Core ask returns `error` within the client timeout.
- No exact relay or backbone counts (as P).

### W10-G: gate aggregator (R3, W9 R3 code phase)

- `collect-evidence.ts` runs every cited suite on `evidenceCommit` (incl. P's live-PG lane via `--live-pg-url`) and writes `evidence-index.json` in the WAVE6/7 T16 format (per-suite counts and sha256).
- `ai-boundary-gate.ts` maps the §5 rows to evidence items. No green item → FAIL; a skip is never evidence.
- **Test:** a complete synthetic index → PASS; one missing item → FAIL; one skipped item → FAIL.

### W10-O: DEV_READY(10) closure (drafts in R3, rows/docs in the tail)

See §5.

---

## 5. Evidence and DEV_READY(10) closure

**W10 tail (lead, after DEV_READY(9) = PASS):** H's governance-row commit → porcelain clean outside `docs/**` → EV (`collect-evidence.ts`, one job) → G real run → O rows + docs → final gates + independent QA (separate agent) → commit (KPSS-OS finish mode). A red EV gets a lead-spawned fix agent and a fresh EV (§7); if impossible, the closure is **PARTIAL**, never faked.

**Exit-gate mapping (W10-G rows → `WAVE10_CLOSURE.md`):**

| §M24 / §M44 item | Local evidence | Closure status target |
|---|---|---|
| No AI foreign-context fan-out (projection or owner Query only) | A1 parity + context-builder tests; A2 projection-source test; K projection profile; X (a); P equivalence. **Flag-on path:** no Core DB read, no exams/planner fan-out. Remaining owner Queries per D-W10-3. | DONE_LOCAL. The legacy flag-off path is retained (W10-OWN-3). Learning projection-only = W10-OWN-1. |
| AI mutations route through owner Commands | T suites; X (c)/(d); H ceiling (ai-api cannot call owner mutation routes) | DONE_LOCAL on the fake owner. Real owner binding = K item 4 or CARVED_OUT (W10-OWN-4). |
| Retrieval from published planes only | D suites; X (b) | DONE_LOCAL. Vector/embedding = TBD; scale = EXTERNAL. |
| Orchestration consolidated in ai-api | A1 + A2 (one orchestrator, `StandaloneAiService` gone, `/v1/chat` re-hosted with its fail-closed posture); B parity; the ai-api scope fence | DONE_LOCAL. Core copy kept as rollback (D-W10-17). Coach safety mode = W10-HUM-COACH-SAFETY-MODE. |
| AI outage does not block Learning / Planner / Assessment (regression test) | E (static fence = primary; runtime guard with its planted bite); X (e) | PASS on the legacy owners. Wave 8/9 owners per G0-R3. |
| No foreign-domain DB access (§M44) | A2 scope fence; arch test §8 unchanged; E | DONE_LOCAL (flag-on path). Core `context.ts` Core-DB read is retained only on the flag-off path. |
| Secure assessment material never in learner AI (§AI17) | D boundary; the contract answer-key leak test | DONE_LOCAL. Released-review = K item 5 or CARVED_OUT (W10-OWN-5). |

**W10-O deliverables:**
- **`WAVE10_CLOSURE.md`:** the table above, each row citing a G item; `evidenceCommit` and the index sha256; D-W10-1…19; W10-OWN-1…5; a plain statement that every proof uses fake providers and local services.
- **Registry (after EV), committed after H:**
  - `ai-platform` `currentAuthority` → "ai-api orchestration available behind flags (DEV_READY(10), local, non-authoritative); Core orchestration remains the default path";
  - `notes` without any EXTERNAL_CERTIFIED phrasing (WAVE6 W6-O rule);
  - the closure-coupling `it` extended to Wave 10 (title still matching `^keeps the Wave .* governance notes truthful`; no second matching `it`).
- **Roadmap:** the §M24 / §M42 / §M44 notes and C1–C21.
- **Deferred gates:** the new `DEFERRED_EXTERNAL_GATES.md` section (§6), letter per G0-tail.
- **Gates:** typecheck, lint, `contracts:check`, `test:boundaries`, `curriculum:check`, `test:unit`; `npx tsx scripts/w10/ai-boundary-gate.ts --docs-only` (closure wording check); committed-diff check (only docs and the whitelisted rows after `evidenceCommit`); independent QA PASS.

---

## 6. Deferred external gates (new section in `DEFERRED_EXTERNAL_GATES.md`; letter per G0-tail)

| Id | What | Why it is external |
|---|---|---|
| `W10-EXT-LIVE-MODEL-EVAL` | §AI34 offline and online evaluation against the real NIM model set: versioned golden datasets, the actual model identity recorded, an answer-leakage dimension. Thresholds TBD (`W10-HUM-EVAL-THRESHOLDS`). | Real credentials, network, cost |
| `W10-EXT-HOSTED-CI` | Wave 10 suites and the X e2e in hosted CI | GitHub Actions billing |
| `W10-EXT-DEPLOYED-AI-PATH` | Deployed ai-api with orchestration on, real owners and read-api, incl. the ai-api image build/start with `@kpss/curriculum` (not verified locally, §3.7 risk 7); the observability targets already locked in `PLATFORM_ARCHITECTURE.md` (AI contract reliability 99.9%, AI feature availability 99%, TTFT p95 ≤ 3 s) measured, not assumed | Deployed environment |
| `W10-EXT-SERVICE-IDENTITY` | `ai-api` caller entries in the deployed Stage-1 registries of progress, exams, planner, settings and read-api; the core → ai-api coach caller; later M30 workload identity | Deployed secrets |
| `W10-EXT-RETRIEVAL-SCALE` | Index build time and memory at production content volume; vector engine, embedding model and reranker choice (§AI38, TBD) | Production volume, a vendor decision |
| `W10-EXT-CJ-AI-TUTOR` | The Playwright `[CJ-AI-TUTOR]` journey (`e2e/migration-critical-journeys.spec.ts` L473) with the flag on | Needs `E2E_TEST_EMAIL`/`PASSWORD` and a TEST Supabase project (`W0-EXT-E1`, §3.1; `W5-EXT-SUPABASE-TEST-PROJECT`, §4C.5 L817) |
| `W10-EXT-CUTOVER` | Prerequisites: projection-first default in production; Core orchestration, the `/v1/chat` duplicate and the legacy `ai-context` routes/DTOs retired (Wave 13, incl. `koc/data.ts` re-pointed first, C9); `src/db/schema/ai-coach/*` removed (C17); the Learning projection-only read (W10-OWN-1); the rollback window per §M36. | Production authority |

**NEEDS_HUMAN:**
- `W10-HUM-TOOL-CONFIRMATION-POLICY` (§AI28: which tools may run on suggestion only versus confirmation; D-W10-10 is a recorded default);
- `W10-HUM-EVAL-THRESHOLDS` (§AI34);
- `W10-HUM-PROVIDER-TOOL-CALLING` (whether the chosen NIM models support structured tool calls; until then, provider-neutral parsing only);
- `W10-HUM-COACH-SAFETY-MODE` (whether the coach path moves from Core's fail-open safety gate to fail-closed like `/v1/chat`; default until answered: Core parity, D-W10-14).

**Owner-later obligations:**

| Id | Obligation |
|---|---|
| W10-OWN-1 | Learning fields via progress `ai-context` until a stable Learning read path exists |
| W10-OWN-2 | Conversation Preparation scope |
| W10-OWN-3 | Core orchestration retained as the flag-off fallback |
| W10-OWN-4 | Real tool binding (if Wave 8 has no Command) |
| W10-OWN-5 | §AI17 released-review projection (if Wave 9 has none) |

---

## 7. Window decisions (tech lead, recorded during execution)

_(The lead records here: Gate 0 results, base HEADs, re-anchored lines, park-rule uses and re-apply slots, fallback moves, P's L4 coverage findings, the `AI_RETRIEVAL_POLL_MS` default, E's flow deadlines, T's RFC vector, router deltas on `/v1/chat`, the G0-R3 re-scope and G0-tail re-check of W10-K, EV results and the deferred-gates section letter; and, in the host briefs' and WAVE9's §7, the combined commit orders of §3.4.)_

**Revision 2 (2026-11-18), critic notes.** Each item was checked against the repo at ce87bfd and the sibling drafts.

Accepted (fixed in this revision): 1 (P's scope-fence edits listed with bites; the "every other `it` unchanged" claim replaced), 2 (per-path safety posture, NEEDS_HUMAN added; A2 owns `ai-safety-close.test.ts`), 3 and 24 (A1 owns ai-api `tsconfig.json`/`Dockerfile`/`package.json`; A2 owns the affected existing tests; `uuid` replaced by `node:crypto`, D-W10-8), 4 (C20, D-W10-19, risk 4 rewritten; also found that L4 has no `question_count`/`date` column), 5 (C runs `mvn-fast platform-foundation`), 6 (one outbound path: T sends through `owner-http.ts`), 7 (E reframed: static fence primary, runtime guard with a planted bite; the throwing-provider repetition dropped), 9 (A split into A1/A2; C paired with T instead of P), 10 (D-W10-4 `/v1/chat` mapping), 11 and 22 (keys final in A1; snippet slot implemented by A1; D edits no orchestration file), 12 (D-W10-8), 13 and 23 (K holds every W10 read-api file, scope-fence and, if needed, the contract registry in R3; H holds no read-api file), 14 (a)(b)(c)(e) (citations fixed; shared schema id = file name `ai-tool-invocation.v1`), 15–20 (windows rebuilt against WAVE8/9/11: R1 in W6 R3 code, R2 in W7 R3 code, R3 in W9 R3 code, no dedicated code window; G0-R2 no longer waits for the W6 EV), 21 (park closures and re-apply slots defined), 25 (a) combined commit orders, (c) E/W9-B co-gate recorded, (d) no exact relay counts.

Rejected or partly rejected:
- **14 (d) rejected.** `W5-EXT-SUPABASE-TEST-PROJECT` exists: `DEFERRED_EXTERNAL_GATES.md` §4C.5, L817 (also cited at L767). The §6 reference stays.
- **8 partly rejected.** Location and gate were wrong (fixed: root test under `src/test/`, gate names it). But the W4-O harness does not require PG/Docker: its helpers fall back to embedded PGlite (`progress-api/__tests__/test-pg-helper.ts` L100–121, `read-api/__tests__/test-db.ts` L4–21). So the default describe runs on PGlite and the fail-closed live-PG lane (§3.4a) is required only for the REPEATABLE READ snapshot claim.
- **16 option (c) rejected as a fix.** A "TS-only" contract still needs a `CON/index.ts` export (`@kpss/contracts` exports only `.` and `./generated`), and `index.ts` is a contract-registry file, so it frees nothing. Option (a) (fold into W9-C) was not taken because it would amend WAVE9 and couple a red W9-C to Wave 10. Option (b) was taken: W10-C moves to the W7 R3 code phase, where the registry is free.
- **25 (b) partly rejected.** "W6/W7 never had two holders of one registry in one window" is right for W6/W7, but the WAVE8 draft already chains W7-O → W8-T on the governance registry in W8 R1. D-W10-18 states the per-file rule either way.
- **19 refined, not rejected.** H's code commits before the W9 EV; its governance row commits in the W10 tail after W9-O, because WAVE9 §3.2 keeps W9-O as the only Wave 9 governance holder.
- **Outside W10, flagged for the lead:** in the sibling drafts, W6 R2 (10 agents), W7 R1 (9) and the W7 R3 tail (14) are over the 8-agent cap, and WAVE11 counts 2 spare W7 R2 slots where W8-C leaves 1. W10 takes no slot in those windows.

### Lead execution log (2026-11-18/20)
- **L-1:** W10-A1/D/E rode the W6 window (committed 364b0c0, 78194bd, c6dbaac); W10-CT took the contract registry right after W8-C (8f9366c); A2 and B parked once on C's missing files and were relaunched (6c41f8c, be40b3c). All gated on the filtered mirror (CROSS_WAVE_SCHEDULE D-XW-1).
- **L-2 (D-W10-FENCE):** the lead authorized one narrow carve-out of the W4-C A3 fence for the read-api AI-context reader; A2 did **not** need it (the projection path never spells the scope key), so the fence is unchanged.
- **L-3 (open):** the W10-A2 `ai-scope-fence.test.ts` route allowlist only sees `/v1/` string literals; a path taken from a `@kpss/contracts` constant bypasses it. Assigned to a separate fix agent after the batch commit.
- **L-4 (W10-H / W10-X amendments):** (a) `services/progress-api/src/__tests__/snapshot-caller-authorization.test.ts` (L43, L205–208) was originally assumed in §4 W10-H to pass unmodified, but `OTHER_WORKLOADS` included `"ai-api"` asserting `200` on `totals` (`/v1/internal/progress/day-session-totals`); because W10-H places `"ai-api"` in `AI_PLATFORM_READ_ONLY_CALLER_IDS` (`packages/service-core/src/service-auth.ts`), `totals` rejects `"ai-api"` (`401`), so `OTHER_WORKLOADS` is narrowed to `["planner-api", "core", "analytics-api", "read-api-ext"]` (`200` on `totals`, `403` on `strictSnap`) while `"ai-api"` explicitly asserts `401` on `totals` and `403` on `strictSnap`; (b) W10-X's full-stack harness and inline recording proxy reside in `src/test/__tests__/w10-ai-boundary-e2e/harness.ts` (under `__tests__` so runtime boundary scanners skip it) rather than `src/test/support/w10-recording-proxy.ts`, and the unreferenced duplicate `src/test/__tests__/w10-ai-boundary-e2e/recording-proxy.ts` was deleted.
