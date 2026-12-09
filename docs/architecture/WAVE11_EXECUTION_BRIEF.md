# Wave 11 — execution brief (tech-lead synthesis, 2026-11-18)

> Companion to roadmap §M25 (Wave 11 — Node Domain Ownership Cleanup), plus the Wave 11 parts of §M26.1, §M31, §M33, §M37 row 9, §M41 R22 and §M42 (Go is gated on `FinalizeGameSession`). Target definitions: `PLATFORM_ARCHITECTURE.md` §FTA18, §FTA22–§FTA27, §DP3, §RT4, §J18, §SEC29, §SEC37, §SEC38. This brief comes from a read-only review by three scouts (roadmap, repo, overlap) of HEAD **970f06c** with Wave 6 R1 uncommitted in the same checkout, plus the tech lead's own read-only checks (cited below as `file:line` at 970f06c).
>
> §1 corrects the roadmap; where they differ, this brief wins. Owner decisions are closed with the recommended defaults and recorded in §2 (delegated owner authority, same as WAVE6/WAVE7 §5). One item needs a human decision and is **not** closed by delegation: `W11-HUM-C7` (D-W11-16).
>
> **Revision 2 (2026-11-18, after an independent critic pass of 26 findings: 6 high, 10 medium, 4 low, 6 scheduling; 24 accepted, 1 accepted in part, 1 rejected with the path made explicit; each checked against the repo first, §7 "critic notes"):** transport copy sources are the platform-backbone publisher and the W6-M keyset reader, not the Node `event_backbone` relay (D-W11-2, D-W11-10, W11-R); consumer dedup is proven by cursor rewind and concurrent consumers, not by a backbone duplicate (W11-R); the C7 import fix is **withdrawn** to a human decision because it would break a contract, three existing settings tests and a Core test outside Wave 11's fence (D-W11-16); `pending_confirmation` becomes a new, caller-less `game-client` method (D-W11-13); the duplicate counter is game-api-local (W11-G); health reporting uses the real routes and keeps `/health/ready` at `ok` (D-W11-6); FinalizeGameSession scoring and evidence order are pinned (D-W11-13); W11-SP is split into **W11-S** (Social) and **W11-P** (Preferences); W11-N is the only Wave 11 governance holder in W7 R1 and writes S's and P's table rows; the old R3 window is merged into W7 R3 before W7's evidence run, leaving only a short Wave 11 tail (§3.4); explicit red-slice rules for every host window (D-W11-17); W11-C's Maven cost is planned (§3.4a); WAVE7 §3.1/§3.2/§3.4a amendments are Gate 0 items.
>
> **Binding working mode** (unchanged from WAVE6/WAVE7 §3.4a):
> - Claude-only agents in one shared checkout, no git worktrees.
> - Agents never run git write commands. The lead commits per slice, by path, after a green window gate. The one exception is inherited from WAVE7 §3.1: **W6-O** is committed mid-window in W7 R1 under its own gate (§3.4).
> - Strict per-slice file ownership; shared registry files are edited by one slice at a time.
> - Everything new is **off by default**.
> - External and paid gates are deferred and listed (§6), never faked. Anything unknown is TBD and recorded, never invented.
>
> **Speed:** Wave 11 runs all of its coding inside four existing Wave 6/7 windows (W6 R2, W7 R1, W7 R2, W7 R3 before W7's evidence run) and adds only a **short sequential tail** (its own evidence run, the W11-V real run and the W11-O rows and docs; no coding window), against 8 windows for Wave 5.

---

## 0. Summary and what is real today

**What Wave 11 delivers (DEV_READY, local only):**
1. Game Core: a transactional, idempotent `FinalizeGameSession` command (dedup on `session_id` + finalization version), plus a game outbox emitting `game.session.completed` after the commit. This is the Wave 12 prerequisite (§M42, LOCKED).
2. Notifications: a new context, `services/notifications-api` (own DB). It keeps a durable record, runs delivery workers per channel (bounded retry, DLQ) behind **mock channel adapters only**, and consumes `notification.created` from `platform_event_backbone`.
3. Social: moderation built inside Social (Social-owned moderator role, persisted reports, review/resolve flow, hidden content). Social also produces `notification.created` through its own outbox in the same transaction as the action.
4. Preferences: scheduler state is moved out of the Preferences aggregate into an isolated, compatibility-windowed table, with byte-compatible routes. Dead adapter removed. The user-import write hole (C7) is **recorded, not fixed** (D-W11-16).
5. External Integrations: a provider-neutral boundary library (SSRF-safe fetch, webhook verifier with replay window, OAuth state + PKCE, credential envelope, mock provider). It has no DB and no runtime consumer.
6. Content Delivery: the published-plane contract is formalized on top of what Wave 6 built, and the second (Core filesystem) delivery path is fenced.
7. Fail-closed persistence: game-api and social-api no longer fall back silently in production.
8. Wave 11 governance rows, an evidence run, and the DEV_READY(11) closure.

**What is real at 970f06c (verified):**

| Context | Reality |
|---|---|
| Content Delivery | **Routes:** `services/content-api` still serves in-process from `@kpss/study-content` (`app.ts:13`). W6-A's generation library (`src/delivery/**`, `generations/000000`) is uncommitted and wired to no route. W6-D/E/F/M/P (R2/R3) are unstarted. **DB:** none today; W6-M adds a backbone reader. **Second path:** `/notlar` reads `docs/content/**` from the filesystem in Core and never calls content-api. The only filesystem reader is `src/lib/study-notes.ts` (`CONTENT_ROOT` L11, `node:fs` `readdirSync`/`readFileSync`); its only importers are `src/app/(app)/notlar/data.ts`, `notlar/[ders]/data.ts` and `notlar/[ders]/[konu]/data.ts`. About 20 other `src` files mention `docs/content` only in comments or tests. |
| Social | **DB and auth:** own DB (`social_*`, 9 tables, `db/migrate.ts`); bearer-only inbound auth. **Moderation:** `reportContent` returns `randomUUID()` and persists nothing (`domain/social-service.ts:372-379`), although the `social_reports` table exists (`migrate.ts:155`); there is no moderator concept. **Inbox:** `social_notifications` is written by 3 non-transactional calls (`social-service.ts:205/259/320`). **Fallback:** with no DB URL it silently falls back to in-memory (`app.ts:109-113`) and registers a `persistence` check that always returns ok (`app.ts:127-133`). **Health routes:** `/health/live`, `/health/ready`. **Central authz:** it reads no central authz table (no `ke_role` or `profiles` reference). |
| Notifications | No service, module, table or event schema. `CJ-NOTIFICATION-DELIVERY` = `FUTURE_CONTEXT_REQUIRED`, gate "Wave 11" (`src/test/migration/e2e/journey-registry.ts:362`; the registry's status vocabulary has only `CURRENTLY_RUNNABLE` and `FUTURE_CONTEXT_REQUIRED`). `NOTIFICATIONS_DATABASE_URL` exists only as the **negative fixture** of the UNKNOWN_DB_ENV test (`src/test/architecture-boundaries.test.ts:397-410`). |
| Game Core | **Tables:** own DB (`GAME_DATABASE_URL`, `config.ts:26`): `game_sessions`, `game_answers` (unique `session_id,item_id`, `answered_at`, server-computed `is_correct`/`points`/`combo_after`), `game_results` (PK `session_id`). **Finish path:** `POST /v1/sessions/:id/finish` (`routes/sessions.ts:62`) is bearer-scoped. `finishSession` (`domain/game-service.ts:217-273`) checks "result exists?", then runs `saveResult` and `finalizeSession` (`db/postgres-repository.ts:186-196`) as **two separate statements outside a transaction**, and `finalizeSession` ignores `_result`. The score is `summarizeSession` over the stored per-answer `comboAfter` (`scoring.ts:34-64`), which depends on answer order. The last answer already sets the session to `completed` (`game-service.ts:191-192`), so most finishes see a `completed` session with no result. **Missing:** no version, no command contract, no outbox, no event. `EVENT_TYPES.GAME_SESSION_COMPLETED` = `"game.session.completed"` exists with zero producers (`packages/contracts/src/events.ts:119-138`). **Fallbacks:** no `CONTENT_API_BASE_URL` → `MockQuestionProvider`; no DB → in-memory (`app.ts:131-146`). Compose sets no `CONTENT_API_BASE_URL` (`docker-compose.services.yml:22-40`), so compose game-api serves mock questions. **App factory:** `createGameApp` (`app.ts:63`). **Health routes:** only `/health/live` and `/health/ready` (`routes/health.ts`); `/health/ready` returns 503 for any status other than `ok`, and `HealthCheckManager.getReady` (`packages/service-core/src/health.ts:38-99`) returns only `ok` or `unhealthy`, never `degraded`. **Metrics:** `RedMetricsRegistry` (`packages/service-core/src/red-metrics.ts:150-156, 318-415`) records only HTTP RED observations (service, operation, method, statusClass, durationMs); it has no counter API and no custom labels. **BFF:** `GameServiceClient.finishSession` returns `FinishGameSessionResponse | null` (`src/lib/api-edge/game-client.ts:226-255`); its only caller `src/app/(app)/oyun/actions.ts:153-166` returns it as `ActionResult<FinishGameSessionResponse>`. |
| Preferences | **The `settings` row (`db/migrate.ts:20-36`) mixes:** theme (the only true preference), Preparation-shaped columns (`exam_date`, `target_net_total`, `target_nets`), Learning/Planner policy (`daily_review_cap`, `sr_debt_threshold`) and cron state (`last_refresh_date`, `last_refresh_attempt_at`). **Cron coupling:** the nightly cron is `vercel.json` 22:00 UTC → `/api/cron/nightly` → `src/application/cron.ts` `processRefreshCandidates` (L668) → `settings-client.ts` → `routes/internal.ts` (refresh-candidates / attempt / success / markers). **Backup contract:** the markers are part of the SETTINGS-CUTOVER-A backup envelope by design: `SettingsBackupDto` carries them as required fields and `SettingsImportRequest` as optional (`packages/contracts/src/settings.ts:49-73`); `src/application/data-import.ts:201-202` sends them; `routes/settings.ts:146-155` writes them; the round-trip is asserted by `services/settings-api/src/__tests__/settings-api.test.ts:291-326`, `settings-db-postgres.test.ts:318-348` (default vitest lane) and `src/actions/__tests__/settings.integration.test.ts:141-170` (integration lane). User GET/PUT (`UserSettingsDto`) never carry them. **Dispatcher:** the §M31 single-logical dispatcher does not exist. The §M9.4 durable work queue **does** exist as a reusable per-logical-DB pattern (`services/progress-api/src/work/**`: `work-queue.ts`, `postgres-work-queue.ts` with `FOR UPDATE SKIP LOCKED`, `work-runner.ts`, `workflow-store.ts`, `work-schema.ts`, `work-admin.ts` DLQ/redrive, `README.md` "Reuse in another domain"; test `m9-4-durable-work.test.ts`); nothing schedules the refresh rotation through it. **Dead code:** `adapters/temporary-core-settings-repository.ts` targets the dropped Core table and has no importer. |
| External Integrations | None. Supabase OAuth sign-in (`src/lib/auth/oauth.ts`) belongs to Account; NVIDIA NIM calls belong to the AI Platform. |
| General realtime | No Node WebSocket/SSE transport. The only `text/event-stream` user is AI chat (`services/ai-api/src/routes/chat.ts`). |
| Backbones | Two different transports exist. **Node `event_backbone`** (`event_backbone.messages` / `consumer_receipts`, `EVENT_BACKBONE_DATABASE_URL`; progress `events/relay-config.ts:63`, read-api `config.ts:90`, `backbone/backbone-reader.ts:90-117`; 262 144-byte envelope CHECK, `progress-api/src/events/backbone-migrate.ts:28`). **`platform_event_backbone`** (`PLATFORM_EVENT_BACKBONE_DATABASE_URL`; provisioned by Spring `PostgresEventBackbone.ensureSchema()` L104-135; idempotent publish `ON CONFLICT (event_id) DO NOTHING` + canonical read-back; `append_xid xid8` with the `(append_xid, event_id)` keyset below `pg_snapshot_xmin(pg_current_snapshot())`, javadoc L28-52; no envelope bound, W7 C35). Node publisher precedent: `src/lib/account-lifecycle/registration-relay.ts` `publishToPlatformBackbone` (L120-136). Node tests create the table from a DDL copy (`src/test/w2-account-registered-producer.test.ts:80-90`). Wave 11 uses **only** `platform_event_backbone`. |
| Governance | **Node governance registry** (`scripts/check-core-runtime-boundaries.ts`, 1580 lines): all six contexts are `LEGACY_AUTHORITY` (L135-189). The `content-delivery` `currentAuthority` text is false ("live Core Knowledge Engine dependency"); that fix belongs to W6-O. game-core and content-delivery have no `domainDefinitionKey`. **Stale entries:** social `domainDefinitions` lists `social_mentions` (L331), which is never created (table lists only feed the Core-side seal checks, so a listed table need not exist). **Missing entries:** no notifications ownership entry. `calleeRegistrySlots` (L1423-1431) has no game or social slot; a slot passes only if that exact file contains `process.env.<NAME>` (L1432-1444, `SERVICE_AUTH_REGISTRY_MISSING`). **Pinned list:** the "DB connection ownership audit" pins the sorted owned-identifier list at **22** entries (`architecture-boundaries.test.ts:301-324`). |

---

## 1. Corrections to the roadmap (this brief wins)

- **C1 (§M5 L308/L311):** social-api and game-api are **bearer-only inbound**, not "`x-service-auth` + bearer". game-api uses service auth only **outbound**, toward content-api.
- **C2 (§M25 Social row):** Social has **no membership concept and no moderation**, and it depends on **no central authz table**. The real Wave 11 work is to **build** Social-owned moderation (report persistence, moderator role, review flow). It is not "remove a dependency".
- **C3 (§M5 L311 "turn-based sessions"):** the sessions are single-player `hizli-tur` quiz rounds. `FinalizeGameSession` is **not started**, and the current finish path is non-transactional and unversioned.
- **C4 (§M25 Content Delivery row):** "already decoupled in Wave 6" is not true yet; it becomes true only once W6 R2/R3 are committed. "No DB" goes stale once W6-M lands. Content Delivery also has a second, Core-side filesystem path (`/notlar`) that §M25 omits.
- **C5 (§M25 Preferences row, §M31 L1867):** the "move to the dispatcher" target has no dispatcher to move to: the §M31 **single-logical dispatcher** was never built (Wave 1 did not build it). The §M9.4 **durable work queue** that the dispatcher would sit on **does exist** as a reusable per-logical-DB pattern in `services/progress-api/src/work/**` (pilot instance, §0). `last_refresh_date` is cron state as well. The Preparation-shaped columns and the Learning/Planner policy columns also live in `settings` (ownership debt of W3/W7/W8, not moved by Wave 11; D-W11-5).
- **C6 (§M25 Notifications row):** "no dedicated module" is true, but §M25 omits Social's existing `social_notifications` inbox (D-W11-3).
- **C7 (new finding, not fixed in Wave 11):** `PUT /v1/settings/import` (`routes/settings.ts:146-155`, user-bearer-scoped) accepts `lastRefreshDate` / `lastRefreshAttemptAt` from the request body, so a user can rewrite the cron fairness rotation state (a far-future attempt so the user is never picked, or null so the user is always first). This round-trip is an **intentional SETTINGS-CUTOVER-A design** (backup fidelity, §0 Preferences row), pinned by a contract and four tests, two of them outside Wave 11's fence. Changing it is a human decision: `W11-HUM-C7` (D-W11-16).
- **C8 (§M26.1 L1689-1690):** General Realtime Delivery is called "a Wave 11 capability", but it is absent from the §M25 table and from governance (D-W11-7).
- **C9 (§M7 graph L404, `W2 --> W11` only):** that graph understates the dependencies. The real edges:
  - W6 → W11 for the Content Delivery row (W6-O committed);
  - W7-T → W11 for any Node `platform_event_backbone` relay inside a domain with `serviceDir` (game has none; social, notifications do), and as the copy source of the publisher;
  - W6/W7 windows and evidence runs → W11 scheduling (§3).
- **C10 (§M2.2):** game-api's DB prefix shows "—", but game-api has its own DB (`GAME_DATABASE_URL`; `dbConnectionOwnership` game entry L519-524). There is simply no `domainDefinitions` entry, so check 2 (service DB isolation, L1129-1184) never scans game-api.
- **C11 (`WAVE3_CLOSURE.md` L68):** "removing `OWNER_USER_ID`, `program_phase` and topic keys belongs to W7/W8/W11". The **Wave 11 share is empty**: none of these occur in `services/{game,social,settings,content}-api/src`. Their use in the Core cron stays with W7/W8. Recorded; no slice.
- **C12 (§M25):** there is no exit gate in the roadmap. The Wave 11 exit list is §5 of this brief, recorded as *derived* from §M25 + §DP3/§M28 + §M33 + §FTA23/24/27.

---

## 2. Tech-lead decisions (owner decisions closed with the recommended default)

- **D-W11-1 Dispatcher (D5): not built in Wave 11.** The §M31 single-logical dispatcher is product-open. When it is built, it reuses the existing §M9.4 work-queue pattern (`services/progress-api/src/work/**`); Wave 11 does not build it and does not schedule the refresh rotation through a work queue. W11-P moves `last_refresh_date` and `last_refresh_attempt_at` out of the Preferences aggregate into a separate table, `settings_refresh_schedule`, inside settings-api. This is an explicit compatibility window (§M4 #12):
  - entry: Wave 11;
  - exit: a dispatcher exists and owns the rotation state;
  - retirement owner: the future dispatcher slice (TBD).

  The internal route shapes and the export/import shapes stay byte-compatible, so neither the Core cron nor Core's backup import is edited. §M25's "move to the dispatcher" is reported as **PARTIAL (blocked on D5)**, not done.
- **D-W11-2 `notification.created` transport: `platform_event_backbone`** (never the Node `event_backbone`). Producer outbox (same transaction) → relay → `platform_event_backbone` (`ON CONFLICT (event_id) DO NOTHING` + canonical-envelope read-back; a conflicting envelope under the same `event_id` fails closed) → Notifications consumer. The consumer reads with the `(event_type, append_xid, event_id)` keyset, advances only past rows with `append_xid < pg_snapshot_xmin(pg_current_snapshot())` (same-xid continuation by `event_id`), so a late-committing row is never skipped (`PostgresEventBackbone.java` javadoc L28-52; W6-M reader). Its cursor lives in the notifications DB and advances **in the same transaction** as `recordNotification`; the record is also idempotent on the envelope's `eventId`. Target does not bend (§M4 #15): no directed command, no synchronous call. Every relay and the consumer land in W7 R3 (before W7's evidence run), after W7-T's check-2 carve-out and relay files are committed.
- **D-W11-3 Social inbox stays in Social for Wave 11.** `social_notifications`, the read status and the Core page `/sosyal/bildirimler` are unchanged. Social *also* emits `notification.created` for channel delivery. Moving the inbox and read status into Notifications is `W11-OWN-1`:
  - exit: Notifications serves an in-app channel, Core reads through a notifications client, and the data is copied by a local transform;
  - production move: an external gate.
- **D-W11-4 Moderator role source: a Social-owned `social_moderators` table.** It is granted and revoked only by a local operator CLI inside the service (`services/social-api/src/cli/moderator.ts`, `SOCIAL_DATABASE_URL` only), and every change is audited in `social_moderation_actions`. There is no central authz, no Core profile flag and no Account role. Moderation has HTTP routes only; there is no moderation UI (`W11-OWN-2`).
- **D-W11-5 Settings ownership debt is not moved.** `exam_date`, `target_net_total` and `target_nets` (Preparation-shaped) and `daily_review_cap` and `sr_debt_threshold` (Learning/Planner policy) stay as they are. They are listed in the W11 closure as `W11-OWN-3`, owned by W3 (Preparation) and W7/W8 (Learning/Planner). The selected-Preparation pointer is untouched (§FTA26). `CANONICAL_KPSS_SUBJECT_WEIGHTS` (`adapters/content-provider.ts`) is recorded too (`W11-OWN-3`), not moved.
- **D-W11-6 Fail-closed persistence; truthful fallback reporting without editing service-core or contracts.** game-api and social-api **refuse to start in `production`** (`createGameApp` / `createSocialApp` throw) when the DB URL is missing; game-api also refuses when `CONTENT_API_BASE_URL` is missing. Outside production the fallbacks stay. They are reported on the **existing** `GET /health/ready` route: each service's own `routes/health.ts` adds a component entry after `getReady` returns — game-api `checks.questions = { status: "not_configured", message: "mock-questions" }` when the mock provider is active, social-api `checks.persistenceMode = { status: "not_configured", message: "in-memory-persistence" }` when the in-memory repositories are active (game-api's in-memory mode already shows `checks.database.status = "not_configured"`). The top-level `status` stays `ok` and the HTTP status stays **200**, because `HealthCheckManager` never produces `degraded`, `/health/ready` maps every non-`ok` status to 503, and the existing readiness tests pin `status: "ok"` in in-memory mode (`game-api.test.ts:30-37`, `game-db-health.test.ts:31-44`, `social-api-endpoints.test.ts:43-49`). An injected test double (custom provider or repositories) adds no entry. The contract's `degraded` value stays unused (`W11-OWN-4` records the compose wiring and a future `degraded` mapping). Rationale for keeping dev fallbacks: compose does not set `CONTENT_API_BASE_URL`, so a dev hard-fail would break the local topology proof.
- **D-W11-7 General Realtime Delivery: out of Wave 11 scope.** No transport is built. In-app delivery stays pull (GET). §RT4 makes it a capability, not a context, so **no** `migrationGovernance` key is added (the key set at `architecture-boundaries.test.ts:136-146` is unchanged). Recorded as `W11-OWN-5`, with W11-O adding a §M25/§M26.1 note.
- **D-W11-8 `/notlar` filesystem path: fenced, not moved.** W11-CD pins (a) the set of Core runtime files that read `docs/content` from the filesystem and (b) the set of importers of that reader, by an explicit detection rule (W11-CD). Moving `/notlar` to content-api is `W11-OWN-6` (needs a content/UX decision). The governance `content-delivery` row is touched only by W11-O, after W6-O.
- **D-W11-9 Account standing projections (§M12.3) and deletion fan-out (§M40) for Wave 11 contexts: not in Wave 11.** The Spring producers are "composition-absent" (WAVE2_CLOSURE), so this could only be tested against fixtures. Recorded as `W11-OWN-7`. No `account.status.changed` golden is added.
- **D-W11-10 Relay, consumer and worker code is copied, not extracted.** The copy sources are read-only for Wave 11:
  - **publisher + relay:** W7-T's `services/progress-api/src/events/{platform-relay-config,platform-backbone-publisher,platform-outbox-relay}.ts` (committed in W7 R2), and `src/lib/account-lifecycle/registration-relay.ts` `publishToPlatformBackbone` (L120-136);
  - **consumer reader:** W6-M's `services/content-api/src/materializer/platform-backbone-reader.ts` (committed in W6 R2), the TS port of `KeBackboneReader`;
  - **delivery worker:** the §M9.4 pattern in `services/progress-api/src/work/**` (`postgres-work-queue.ts` claim with `FOR UPDATE SKIP LOCKED` and a bounded batch, `work-runner.ts` loop that never holds the claim transaction during the handler, `work-queue.ts` bounded retry policy and DLQ semantics, `README.md` "Reuse in another domain").

  **Not** copy sources: `services/progress-api/src/events/{outbox-relay,relay-runner}.ts` and `services/read-api/src/backbone/backbone-reader.ts`, which target the Node `event_backbone` through `EVENT_BACKBONE_DATABASE_URL`. read-api is fenced by `services/read-api/src/__tests__/scope-fence.test.ts` (read-api's own test, listed in the Spring registry by WAVE5/6/7 §3.2). Extracting the copies into a shared package is `W11-OWN-8`.
- **D-W11-11 Cap of 8 agents per window applies to every window that co-hosts Wave 11 slices.** It follows the Owner speed target of 2026-11-17 (≥ 3×, up to 8 parallel agents) and supersedes the 6-cap of WAVE6 §3.4a item 6 and WAVE7 §3.4a item 6 **for those windows only**: W6 R2 = 6 + 2, W7 R1 = 6 + 2, W7 R2 = 6 + 2, W7 R3 = 4 + 4. The lead records this in WAVE6 §7 and WAVE7 §7 at Gate 0.
- **D-W11-12 Event and command naming.** Command `game-core.finalize-session` v1, event `game.session.completed` v1 (it matches the existing `EVENT_TYPES` constant and §FTA24), event `notification.created` v1. Goldens use the context prefix: `game-core.*`, `notifications.*`.
- **D-W11-13 `FinalizeGameSession` semantics v1:**
  - **Evidence:** an **ordered** answer list (array order = answer order; order is significant because combo scoring depends on it, `scoring.ts:34-64`). Client scores are never trusted.
  - **Evidence digest:** sha256 over the canonical JSON of the evidence object (object keys sorted recursively, **array order preserved**, the `canonicalJson` rule of `registration-relay.ts:101-108`). Two evidences with the same answers in a different order have different digests.
  - **Scoring, user path:** user `/finish` builds the evidence from the stored answers in the repository order (`answered_at ASC, item_id ASC`; G adds the `item_id` tie-break to `postgres-repository.ts` L107 and the in-memory equivalent) with `source: "user-finish"`, version 1, and computes the result exactly as today: `summarizeSession` over the stored, server-computed `isCorrect` / `points` / `comboAfter`. A user `/finish` score therefore never changes relative to 970f06c.
  - **Scoring, service path (`source: "realtime-game"`):** the server recomputes `isCorrect` from the session's stored items (`correctIndex`) and recomputes `comboAfter` and `points` in evidence order with `calculatePoints` / `summarizeSession`.
  - **Finalizable states:** `active` (finish early, partially answered) and `completed` with no finalization and no result (the normal case after the last answer). `abandoned` and `expired` return `409 SESSION_NOT_FINALIZABLE`.
  - **Pre-0002 rows:** a session with a `game_results` row but no finalization row (data written before migration 0002) returns that stored result: user path → `ALREADY_COMMITTED`; service path → `409 FINALIZATION_CONFLICT` with `storedVersion: null`. No finalization row and no outbox row are written for it.
  - **Dedup:** one finalization row per `session_id` (first commit wins). A replay with the same `(finalizationVersion, evidenceDigest)` returns `ALREADY_COMMITTED` with the stored result.
  - **Conflicts:** a different digest under the same version, or any other version after a commit, returns `409 FINALIZATION_CONFLICT` naming the stored version.
  - **Service path:** the directed command route `POST /v1/internal/game/sessions/:id/finalize` is bound to the caller registry read in `services/game-api/src/config.ts` from `process.env.GAME_SERVICE_AUTH_CALLERS_JSON` (that exact file, so N's `calleeRegistrySlots` row passes) and **disabled unless** `GAME_FINALIZE_COMMAND_ENABLED=1` (read in the same file). No real caller exists until Go (Wave 12).
  - **"Pending confirmation" (§FTA41):** a **new** method `GameServiceClient.finishSessionOutcome(token, sessionId, correlation?)` returns a typed union `{ status: "finished"; data: FinishGameSessionResponse } | { status: "pending_confirmation"; retryable: true } | { status: "rejected"; httpStatus: number; code?: string }`: timeout, connection error or 5xx → `pending_confirmation`; 4xx (incl. 409) → `rejected`. The existing `finishSession` and its caller `src/app/(app)/oyun/actions.ts` are unchanged, so the action never reports a pending finish as a success. Wiring the action and UI to the new method, and the UI wording, are `W11-OWN-9` (they live in `src/app/**`, outside Wave 11's fence).
- **D-W11-14 Notification channels:** `mock-push` and `mock-email` adapters only. Real channels and vendors are TBD (§FTA48 leaves them open) and deferred (§6). The `kind` vocabulary in v1 is closed: `social.follow`, `social.comment`, `social.like`. `"mention"` has no producer and is excluded.
- **D-W11-15 Time-sliced governance mutex** (precedent: the W6-M and W7-T "first commit" rule). A Wave 11 slice holds the Node governance registry only in these slots, and is then the **only** holder of the files it edits:
  - **W7 R1:** W11-N only, and only **after W6-O's mid-window commit** (§3.4). N's governance edits are in the working tree before the W7 R1 gate, so that gate covers them. N writes S's and P's table rows on their behalf (as it enters G's callee slot). No other W7 R1 slice edits a Node governance file.
  - **W7 R2:** W11-I, `package-lock.json` only, committed **after** W7-T's registration commit. W7-T's registration paths (`check-core-runtime-boundaries.ts`, `architecture-boundaries.test.ts`, `services/progress-api/src/events/platform-relay-config.ts`) and I's lock are file-disjoint, so neither by-path commit sweeps the other.
  - **W7 R3, before W7's evidence run:** W11-R only. W7-T finished in W7 R2; W7-O holds only after W7's evidence run.
  - **Wave 11 tail:** W11-O only, after W7-O's commit.

  The W6-M/W7-T rule is restated for Wave 11: **`services/notifications-api/src/config.ts` (naming `NOTIFICATIONS_DATABASE_URL`) is created only in the same working-tree change as N's `allServiceDbUrls` / `dbConnectionOwnership` / `domainDefinitions` edits**, and R's three `*-config.ts` files naming `PLATFORM_EVENT_BACKBONE_DATABASE_URL` only in the same working-tree change as R's `allowedPathPrefixes` widening; the lead commits each pair together.
- **D-W11-16 C7 is recorded, not fixed (`W11-HUM-C7`).** Closing the import write hole needs a human decision because it reverses the SETTINGS-CUTOVER-A backup design and edits files no Wave 11 slice may own:
  - option (a) "import ignores the markers": edit `packages/contracts/src/settings.ts` (`SettingsImportRequest` markers removed or marked ignored; `SettingsBackupDto` markers kept or dropped), `services/settings-api/src/routes/settings.ts`, `settings-api.test.ts:291-326`, `settings-db-postgres.test.ts:318-348`, `src/actions/__tests__/settings.integration.test.ts:141-170` and `src/application/data-import.ts:201-202` (the last two are in Wave 11's forbidden set);
  - option (b) "keep the round-trip, bound the values server-side" (for example reject an attempt marker in the future): a behaviour change of the same import route;
  - option (c) "accept the risk until the dispatcher owns the rotation state" (the default while undecided).

  Wave 11 implements (c): W11-P keeps the export/import round-trip byte-compatible (now backed by `settings_refresh_schedule`). The closure lists `W11-HUM-C7` as NEEDS_HUMAN with these three options and the owners each needs; E6 is PARTIAL (§5).
- **D-W11-17 A red Wave 11 slice never blocks a host window's commits.** WAVE6/WAVE7 §3.4a item 2 ("nothing red is committed") applies to the combined tree. If a Wave 11 slice is red at a host window gate:
  1. the lead spawns one fix agent for that slice inside the window (same file set);
  2. if it is still red at the re-run gate, the lead saves the slice's working-tree changes as a patch **outside the repository** (scratchpad, with `git diff` of tracked files plus copies of untracked files), removes them from the working tree by path (the lead does this, never another agent), re-runs the host gate, and commits the host slices;
  3. the slice resumes from the saved patch in the **Wave 11 tail** (after W7-O's commit and W7's final gates; §3.4), where no host wave holds any registry. It never spills into a host window whose registry holder would collide (W11-C cannot go to W7 R1, where W7-C holds the contract registry; N's governance edits cannot go to W7 R2, where W7-T holds the governance registry);
  4. dependants move with it: a spilled C or G moves R, X and V to the tail; a spilled N or S moves R and X; a spilled P moves X. The lead records each spill and the patch path in §7.

  Removal before a porcelain-clean evidence run (W6 R3, W7's EV) follows the same steps.

---

## 3. Order, dependencies, windows, ownership

### 3.1 Gate 0 (before W11 R1, recorded in §7)

1. Wave 2 DEV_READY closed (`WAVE2_CLOSURE.md`: "DEV_READY — PASS, CLOSED (2026-11-11)"). **Met.**
2. **Wave 6 R1 is committed** (W5-O, A, C, K, R, Q, plus the W6-R-fix), and W6's R2 is about to start. W6-C's contract-registry commit must be in history, because W11-C is the next registry holder.
3. This brief is committed by the lead (docs only), with the W11 base HEAD recorded in §7.
4. The lead re-anchors every `file:line` in this brief at the base HEAD (section headings stay authoritative) and records the drift in §7.
5. **WAVE6 amendments recorded in WAVE6 §7:** W6 R2 = 8 agents (D-W11-11); W11-C regenerates `contracts/generated/java`, which `platform-foundation` compiles as an extra source root (`services/spring-platform/pom.xml:59`, `platform-foundation/pom.xml:114`), so W6 R2's Maven plan counts one extra `platform-foundation` reinstall after C's regeneration (§3.4a).
6. **WAVE7 amendments recorded in WAVE7 §7** (needed because W11-N edits W6-O's files in W7 R1, which WAVE7 §3.1's overlap rule otherwise forbids):
   - §3.1 overlap rule: W11-N may edit `scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, `docker-compose.services.yml`, `scripts/migrate-service-db.ts`, root `package.json` and `package-lock.json` only **after W6-O's commit**; W11-N touches no other W6-O file;
   - §3.4a item 1: W6-O is committed **mid-window** in W7 R1, as soon as it is done, under the W6-O-specific gate of WAVE7 §3.1 (doc-only committed diff, T14 attribution); every other W7 R1 commit (incl. W11-N, W11-S) follows the window gate;
   - §3.2 Node governance holders: add W11-N (W7 R1, after W6-O), W11-I (W7 R2, `package-lock.json` only, after W7-T's registration commit), W11-R (W7 R3, before EV), W11-O (after W7-O);
   - §3.4a item 6: cap 8 in W7 R1, R2 and R3 (D-W11-11);
   - §3.4 R3 tail: W11-R, W11-X, W11-V and W11-CD commit **before** W7's porcelain-clean check; W7's evidence run then covers a tree that contains them; W7's final gates and independent QA finish before Wave 11's first non-doc commit after W7's `evidenceCommit` (W7 evidence going stale after W7's closure is expected, as W6's did after W7 R1).
7. **Live-PG lane:** Docker Desktop up; local PG17 reachable (54371 recipe) with an admin URL that may `CREATE DATABASE`. Each live-PG test creates and drops its own scratch database(s) (W6-M T12 mechanics); W11-X needs **5** at once: game, social, settings, notifications, backbone. **Requirement:** every Wave 11 live-PG test reads `W11_LIVE_PG_REQUIRED` and `W11_LIVE_PG_URL` (the name does not end in `DATABASE_URL`, and the files sit under `__tests__/`, so the pinned identifier list is unaffected); with `REQUIRED=1` a missing URL or unreachable server **fails** in `beforeAll`. With `REQUIRED` unset the describe is skipped and that skip is not evidence. The existing `test-pg-helper.ts` silently falls back to PGlite, and PGlite hides concurrency bugs (Progress live-PG lesson), so no Wave 11 concurrency test uses it.

### 3.2 Shared registry files (mutex: one holder at a time, edited only in the holder's registration commit)

- **Contract registry** (as WAVE7 §3.2: `contracts/codegen/bundle.mjs`, `contracts/schema/index.json`, `contracts/generated/**`, `packages/contracts/src/generated/**`, `packages/contracts/src/{index,neutral-parity}.ts`, `packages/contracts/src/__tests__/{neutral-contracts,answer-key-leak}.test.ts`, `contracts/README.md`, `contracts/VERSIONING.md`).
  - Holder: **W11-C only** (W6 R2, where W6 has no holder).
  - Additive only: W6 R2 slices compile against C's committed generated outputs.
  - Not Maven-free: `contracts/generated/java` is a `platform-foundation` source root (Gate 0 item 5, §3.4a).
- **Node governance registry** (`scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, `src/lib/migration/contexts.ts`, `docker-compose.services.yml`, `scripts/migrate-service-db.ts`, root `package.json`, `package-lock.json`). Holders in time order (D-W11-15):
  - **W11-N (W7 R1)**, after W6-O's mid-window commit; the only Wave 11 holder in that window. It edits:
    - `allServiceDbUrls` + `NOTIFICATIONS_DATABASE_URL`, `TEST_NOTIFICATIONS_DATABASE_URL`;
    - a new `dbConnectionOwnership` `notifications` entry (`services/notifications-api/`);
    - a new `domainDefinitions.notifications` entry (status `SEALED`, its tables, `serviceDir`, `serviceDbPrefix: "NOTIFICATIONS"`, no `clientPath`);
    - **on W11-S's behalf:** `domainDefinitions.social.tables` drops `social_mentions` and adds `social_moderators`, `social_moderation_actions`, `social_outbox` (with their `drizzle` symbol names);
    - **on W11-P's behalf:** `domainDefinitions.settings.tables` adds `settings_refresh_schedule` (table lists only feed the Core-side seal checks, so listing a table before P creates it in W7 R2 is safe);
    - **on W11-G's behalf:** one `calleeRegistrySlots` row `["services/game-api/src/config.ts", "GAME_SERVICE_AUTH_CALLERS_JSON"]`. N does **not** edit `services/game-api/src/config.ts`; the row passes because G's committed (W6 R2) config.ts contains `process.env.GAME_SERVICE_AUTH_CALLERS_JSON` (D-W11-13);
    - the `owners` of the `scripts/migrate-service-db.ts` access exception;
    - in the architecture test: the UNKNOWN_DB_ENV negative fixture renamed from `NOTIFICATIONS_DATABASE_URL` to `UNREGISTERED_DATABASE_URL`; the pinned sorted owned-identifier list in the "DB connection ownership audit" (L301-324) grows from **22 to 24** (`NOTIFICATIONS_DATABASE_URL`, `TEST_NOTIFICATIONS_DATABASE_URL` in sorted position); plus a notifications ownership assertion in that describe;
    - compose: `notifications-db` + `notifications-api` (no worker started);
    - `migrate-service-db.ts`: the `notifications` runner;
    - `package-lock.json` (new workspace).
  - **W11-I (W7 R2)**, `package-lock.json` only, committed after W7-T's registration commit (I runs `npm install` for the new workspace only after that commit).
  - **W11-R (W7 R3, before W7's evidence run).** It widens the `platform-event-backbone` `allowedPathPrefixes` by exactly the three new config files of §3.5 (W7-T's generic carve-out then admits them in check 2), plus their mirror assertion.
  - **W11-O (Wave 11 tail, after W7-O)**:
    - the `currentAuthority`/`notes` string values of `social`, `notifications`, `game-core`, `preferences`, `external-integrations` and (after W6-O) `content-delivery`; nothing else in those entries;
    - the **existing** closure-coupling `it` (`architecture-boundaries.test.ts:200`, the block W6-G/W7-G locate by `^keeps the Wave .* governance notes truthful`), extended after W7-O; **no second matching `it`**;
    - `contexts.ts` comments only.
- **Docs registry:**
  - `MIGRATION_ROADMAP.md` (W11-O: §M25, §M26.1 note, §M5/§M6 rows of the W11 services, §M42 Go row status line; not before W7-O, because W7-O holds §M42);
  - `DEFERRED_EXTERNAL_GATES.md` (W11-O: a new §4 section for Wave 11; the letter is the next free one at closure, recorded in §7);
  - `src/test/migration/e2e/journey-registry.ts` (W11-O: the `blockerReason` string of `CJ-NOTIFICATION-DELIVERY` only; its `status` stays `FUTURE_CONTEXT_REQUIRED` because the vocabulary has no local-only status, recorded in the closure; `CJ-SOCIAL-FEED` unchanged);
  - this brief's §7 (lead only).
- **Untouched by Wave 11:**
  - the Spring registry and every `.java`, `.sql` (Spring) and `pom.xml` file (W11-C's regenerated Java models are written only by the codegen into `contracts/generated/java`);
  - the Core migration journal;
  - `packages/service-core/**` (W7-B holds it in W7 R1, and Wave 11 needs no change there);
  - `services/read-api/**`;
  - `services/progress-api/**`;
  - `services/content-api/src/**` except W11-CD's new test file.

### 3.3 Dependency graph

```
G0 (W2 closed; W6 R1 committed) ─┬─ W11-C (contracts; platform-foundation compile) ─┐
                                 └─ W11-G (finalize, game outbox table; codes against C's wt types) ── W6 R2
W6 EV done → W6-O mid-window commit ─┬─ W11-N (notifications-api, worker, mock channels; sole W11 governance holder) ─┐
                                     └─ W11-S (social moderation + social outbox; no registry file) ─────────────────┘ W7 R1
W7 R1 committed ─┬─ W11-P (settings schedule split; table row already entered by N)            ← N
                 └─ W11-I (external-integrations library; lock after W7-T registration)         ← nothing           W7 R2
W7 R2 committed ─┬─ W11-R (game/social relays, notifications consumer; sole governance holder) ← G, N, S, W7-T
                 ├─ W11-CD (published-plane contract + fence)                                 ← W6 closed (W6-O)
                 ├─ W11-X (local e2e)                                                          ← G, N, S, P (committed), R (wt)
                 └─ W11-V (readiness gate + evidence collector)                                ← X report format  W7 R3, before W7 EV
W7 EV → W7-G real run → W7-O → W7 final gates + QA → [spilled slices, D-W11-17] → W11 EV → W11-V real run
      → W11-O rows + docs → final gates + independent QA                                                         Wave 11 tail
```
**Intra-window seams (WAVE6 §3.4a item 2):** in each case below, the binding run is the lead's window gate on the combined tree.
- G codes against C's working-tree generated TS.
- S's outbox envelope validates against C's committed `notification.created` validator (C committed in W6 R2).
- X codes against R's working-tree relays and consumer.
- V codes against X's working-tree report format.

### 3.4 Run windows (all coding co-hosted; one short sequential tail)

| W11 slot | Host window (agents) | W11 slices | Commit order inside the window | Why not earlier |
|---|---|---|---|---|
| **R1** | **W6 R2** (D, E, F, M, ST, XH = 6) + 2 = **8** | **W11-C ∥ W11-G** | W6-M registration first (W6 rule) → **W11-C** (early, so the `platform-foundation` reinstall happens once) → W11-G → remaining W6 commits | The contract registry is free only from W6 R2 on (W6-C held it in R1). G needs C. Neither touches governance, content-api or any W6-owned file. |
| **R2** | **W7 R1** (W6-O, A, C, B, D1, D2 = 6) + 2 = **8** | **W11-N ∥ W11-S** | **W6-O mid-window** (as soon as it is done; WAVE7 §3.1 gate) → N starts its governance edits and `NA/src/config.ts` → window gate → W7-C → W7 commits → **W11-N** (registry rows + `NA/**`, one commit) → **W11-S** → remaining W7 commits | N needs the governance registry, which W6 holds until W6-O. Neither may be dirty during the W6 evidence run (porcelain rule). Neither edits the contract registry (W7-C holds it). S edits no registry file (N enters its rows). |
| **R2b** | **W7 R2** (P, T, E, F, H, K = 6) + 2 = **8** | **W11-P ∥ W11-I** | **W7-T registration first** (W7 rule) → W7 commits → **W11-P** → **W11-I** (with `package-lock.json`) → W7-T final | P needs N's committed settings table row and is the second half of the old W11-SP (the cap of 8 binds in W7 R1). I has no dependency; it sits here because W7 R1 is full, and its lock commit must follow W7-T's registration commit. |
| **R3** | **W7 R3** (X, N, G, O = 4) + 4 = **8** | **W11-R ∥ W11-X ∥ W11-V ∥ W11-CD** | window gate → W7-X, W7-N, W7-G commits → **W11-R** (registration + code, one commit) → W11-CD → W11-X → W11-V → porcelain clean outside `docs/**` → **W7 EV** | R needs G, N, S and W7-T's carve-out and relay files, all committed by the end of W7 R2. Before W7's EV there is no W7 governance holder (W7-T finished in R2; W7-O holds only after EV), so R's registration does not break the mutex. Code committed before W7's `evidenceCommit` is simply part of W7's evidence tree; only non-doc commits **after** it make W7 evidence stale. CD needs W6 closed (W6-O). |
| **Tail** | after W7-O + W7 final gates + QA | W11-O (+ any spilled slice, D-W11-17) | spilled slices (if any) commit after their gate → porcelain clean outside `docs/**` → **W11 EV** → W11-V real run → **W11-O** rows + docs → final gates + independent QA | Wave 11's own evidence must be taken after the last Wave 11 code commit; W11-O's governance rows need W7-O committed; W11-O's docs need the W11-V real run. |

**W11-O start:** W11-O starts drafting (docs only, under `docs/**`) once the W7 R3 coding agents have finished (it would otherwise be a 9th agent in W7 R3). It edits governance rows only after W7-O's commit.

**Explicit "can run concurrently with":**

| Host window | Wave 11 |
|---|---|
| W6 R2 | **Yes**: W11-C, W11-G. |
| W6 R3 | **No** (W6 evidence run; porcelain clean). A red C or G is removed per D-W11-17 before W6 R3 starts. |
| W7 R1 | **Yes**: W11-N, W11-S. N's governance edits only after W6-O's mid-window commit. |
| W7 R2 | **Yes**: W11-P, W11-I. |
| W7 R3 | **Yes, before W7's evidence run**: W11-R, W11-X, W11-V, W11-CD (all committed or removed before W7's porcelain-clean check). **No** Wave 11 non-doc commit between W7's `evidenceCommit` and the end of W7's final gates. |

**Speed:** Wave 11 occupies slots in four host windows and adds only the tail (one evidence run, one gate run, one docs/rows step, final gates). Against Wave 5's 8 windows that is ≥ 3×. Spill-overs (D-W11-17) lengthen the tail and are recorded in §7.

### 3.4a Execution adaptation

WAVE7 §3.4a items 1–5 and 7 apply unchanged, with the Gate 0 amendments (§3.1 item 6) and these Wave 11 deltas:
- **Window size:** 8 in every co-host window (D-W11-11).
- **Maven:** W11-G, N, S, P, R, I, CD, X, V and O use no Maven. **W11-C** regenerates `contracts/generated/java`, which `platform-foundation` compiles: C's gate adds `node mvn-fast.mjs platform-foundation` (compile + its tests) under the global 2-slot cap, and C checks before regeneration that no new `$defs` name equals an existing one (the bundler already throws on an exact duplicate, `bundle.mjs` rule E) or differs from one only by case (Windows file system) or is a Java reserved word. After C's regeneration every W6 R2 agent's next `mvn-fast` reinstalls `platform-foundation` once (install stamp) and rebuilds its downstream module under the cap; C therefore regenerates **once**, early, from final schemas, and the lead commits C first among the non-registration commits of W6 R2. The window gate's Spring half covers the result.
- **TS half of every co-hosted gate adds:**
  - full `npx vitest run` (it already includes `services/**`);
  - the W11 live-PG files under `W11_LIVE_PG_REQUIRED=1` with `W11_LIVE_PG_URL`;
  - `npm run test:boundaries`;
  - `npm run contracts:check` (from R1 on).
- **Collected-test check (T17-style):** each W11 test file must lie under a `vitest.config.ts` include root (`services/**/*.test.ts`, `packages/**/*.test.ts`, `src/**/*.test.ts`) and must **not** end in `.integration.test.ts` (excluded by `vitest.config.ts:36`; the integration lane runs only the KE files and needs Supabase, `W5-EXT-SUPABASE-TEST-PROJECT`), with test names visible in the output. No Wave 11 evidence cites an `*.integration.test.ts` file.
- **Red slices:** D-W11-17.
- **Never stash, revert or edit another agent's files.** (Removal under D-W11-17 is a lead action with a saved patch.)

### 3.5 File ownership (outside the shared registry files)

Abbreviations: `GA = services/game-api`, `SA = services/social-api`, `STA = services/settings-api`, `NA = services/notifications-api`, `EI = packages/external-integrations`, `CA = services/content-api`, `CON = packages/contracts/src`.

| Slice | Owns exclusively |
|---|---|
| W11-C | `contracts/schema/commands/game-core.finalize-session.v1.json`; `contracts/schema/events/{game-session-completed,notification-created}.v1.json`; `contracts/conformance/{game-core.finalize-session.v1,game-core.session-completed.v1,notifications.notification-created.v1}.golden.json` (+ one `*.max-size.golden.json` per event); `CON/{game-finalize-session,game-session-completed-events,notification-created-events}.ts` + `CON/__tests__/` tests of each; + contract registry (§3.2) |
| W11-G | `GA/src/domain/{game-service,repository,types,finalize,finalize-metrics}.ts` (`finalize.ts` new: evidence digest, scoring, decision; `finalize-metrics.ts` new: the local duplicate counter); `GA/src/db/{migrate,postgres-repository}.ts`; `GA/db/migrations/0002_finalization_and_outbox.sql`; `GA/src/routes/{sessions,internal-finalize,index,health}.ts`; `GA/src/{app,config}.ts`; `GA/src/events/game-outbox.ts` (outbox write helper only, no relay); `GA/src/__tests__/{finalize-domain,finalize-route,finalize-internal-route,fail-closed-startup,finalize-ddl-parity}.test.ts` + `GA/src/__tests__/finalize.live-pg.test.ts` + `GA/src/__tests__/support/w11-live-pg.ts` (game-api's live-PG helper; R's game-api tests import it read-only, same service); `src/lib/api-edge/game-client.ts` (the new `finishSessionOutcome` method only; `finishSession` unchanged) + `src/lib/api-edge/__tests__/game-client-finish-outcome.test.ts`. All existing GA tests stay unmodified (§4 W11-G). |
| W11-N | all of `NA/**` (new: `package.json`, `Dockerfile`, `tsconfig.json`, `src/{index,app,config}.ts`, `src/db/{client,migrate}.ts`, `src/domain/**`, `src/channels/{channel-adapter,mock-push,mock-email}.ts`, `src/worker/{delivery-worker,worker-index}.ts`, `src/routes/{health,meta,index}.ts`, `src/__tests__/**` incl. `src/__tests__/support/w11-live-pg.ts`), **except** `NA/src/backbone/**`, `NA/src/consumer-index.ts` and R's NA tests (W11-R); + Node governance rows (§3.2). **Hand-offs to W11-R in W7 R3 (recorded in §7):** `NA/src/db/migrate.ts` (one new numbered step) and `NA/package.json` (one `consume` script). |
| W11-S | `SA/src/{domain/**,adapters/**,db/migrate.ts,routes/{reports,moderation,health,index}.ts,app.ts,config.ts,cli/moderator.ts}`; `SA/src/events/social-outbox.ts` (outbox write helper only); `SA/package.json` (one `moderator` script); `SA/src/__tests__/{moderation-*,report-persistence,social-outbox-tx,fail-closed-startup}.test.ts` + `SA/src/__tests__/social-tx.live-pg.test.ts` + `SA/src/__tests__/support/w11-live-pg.ts`. **Hand-off to W11-R in W7 R3 (recorded in §7):** `SA/package.json` (one `relay` script). No registry file (N enters S's table rows). |
| W11-P | `STA/src/**` (delete `adapters/temporary-core-settings-repository.ts`; new `adapters/*refresh-schedule*`; edits in `db/migrate.ts`, `domain/types.ts`, `routes/internal.ts`, `routes/settings.ts` (export/import read and write through the new table, same shapes), `adapters/{postgres,in-memory}-settings-repository.ts`) + `STA/src/__tests__/{refresh-schedule-split,backup-markers-compat}.test.ts` + `STA/src/__tests__/refresh-schedule-backfill.live-pg.test.ts` + `STA/src/__tests__/support/w11-live-pg.ts`. No registry file (N enters P's table row). |
| W11-R | `GA/src/events/{platform-relay-config,platform-backbone-publisher,game-outbox-relay}.ts`, `GA/src/relay-index.ts`; `SA/src/events/{platform-relay-config,platform-backbone-publisher,social-outbox-relay}.ts`, `SA/src/relay-index.ts`; `NA/src/backbone/{consumer-config,platform-backbone-reader,notification-consumer}.ts`, `NA/src/consumer-index.ts`; one `relay`/`consume` script in each of `GA/package.json`, `SA/package.json` (hand-off from S), `NA/package.json` (hand-off from N); one numbered step in `NA/src/db/migrate.ts` (hand-off from N); test-only backbone DDL helpers `{GA,SA,NA}/src/__tests__/support/platform-backbone-ddl.ts` (copy of `PostgresEventBackbone.ensureSchema()` L104-135, cited in the file header); tests `{GA,SA}/src/__tests__/platform-outbox-relay*.test.ts`, `NA/src/__tests__/notification-consumer*.test.ts` (+ `.live-pg.test.ts`); + the `platform-event-backbone` row (§3.2) |
| W11-I | all of `EI/**` (new package `@kpss/external-integrations`: `src/{ssrf-safe-fetch,ip-policy,webhook-verifier,oauth-state,credential-envelope,provider-adapter,mock-provider,index}.ts` + `src/__tests__/**`); + `package-lock.json` (§3.2) |
| W11-CD | `docs/architecture/CONTENT_DELIVERY_PUBLISHED_PLANE.md` (new); `CA/src/__tests__/w11-published-plane-contract.test.ts` (new); `src/test/w11-content-filesystem-fence.test.ts` (new) |
| W11-X | `src/test/w11-node-domains-e2e.test.ts`; `src/test/w11-node-domains-e2e/**` (incl. its own live-PG and backbone-DDL helpers; it imports no other slice's test helper) |
| W11-V | `scripts/w11/{collect-evidence,node-domain-readiness-gate}.ts`; `src/test/w11-readiness-gate.test.ts` |
| W11-O | `docs/architecture/WAVE11_CLOSURE.md` (new); docs registry rows (§3.2); Node governance rows (§3.2) |

**No Wave 11 slice may touch:**
- any W6-owned file until W6-O is committed, in particular `CA/src/**` (except CD in W7 R3), `packages/study-content/**`, `src/lib/api-edge/content-client.ts` and `CON/content.ts`;
- any W7-owned file;
- `services/{progress-api,read-api}/**` and `packages/service-core/**`;
- `src/lib/api-edge/__tests__/edge-lineage-contract.test.ts` (must stay green **unmodified**);
- `CON/settings.ts`, `CON/game.ts` (no Wave 11 owner; D-W11-6, D-W11-16);
- `src/application/**`, `src/db/**` (Core dead social/settings code is a Wave 13 retirement item, `W11-OWN-10`), `src/lib/api-edge/{social,settings}-client.ts`, `src/actions/**`, `src/app/**`.

### 3.6 Rollback (local)

Everything new is off by default:
- `GAME_FINALIZE_COMMAND_ENABLED` is unset, so the internal route is not registered.
- `GAME_PLATFORM_RELAY_ENABLED`, `SOCIAL_PLATFORM_RELAY_ENABLED`, `NOTIFICATIONS_CONSUMER_ENABLED` and `NOTIFICATIONS_DELIVERY_WORKER_ENABLED` are unset, so no loop starts and no backbone connection opens.
- `finishSessionOutcome` has no caller.

What is **not** a flag:
- **User `/finish`** becomes transactional and versioned (same response shape and score): that is a code revert of W11-G, not a flag.
- **Outbox rows** are written in the business transaction and stay inert without the relays.
- **The schedule split** is additive. The old `settings` columns stay in place, unread and unwritten (compatibility window; dropping them is a W13/production item).

Rollback therefore = flags off. Data left behind (outbox rows, `notifications` DB) is inert. Dropping anything is an operator runbook step under the §6 cutover gate, never a Wave 11 migration.

---

## 4. Slice specs

**Common gates for every slice:**
- targeted tests green, named in the output;
- `npm run typecheck`;
- `npm run lint` on touched files;
- `npm run test:boundaries` whenever any `.ts` under `services/`, `scripts/`, `src/` or `packages/` changes;
- a live-PG file runs with `W11_LIVE_PG_REQUIRED=1` (missing URL ⇒ the test **fails**, never skips);
- existing tests of the touched service stay green; any edit to them is listed in that slice's spec (none is planned);
- every new env flag defaults to off, with a test proving it.

### W11-C — Wave 11 contract registry, single commit (W6 R2)
- **Scope:** four contracts.
  - **`game-core.finalize-session` v1 (command):**
    - request `{ sessionId: uuid, finalizationVersion: int ≥ 1, source: "user-finish" | "realtime-game", evidence: { answers: [{ itemId, selectedIndex: int|null, elapsedMs: int ≥ 0 }] (maxItems 200, unique itemId, **array order = answer order, significant**) }, requestedAt }`;
    - response `{ sessionId, finalizationVersion, status: "COMMITTED" | "ALREADY_COMMITTED", evidenceDigest: sha256-hex, result: GameResult }`;
    - error codes `FINALIZATION_CONFLICT` (with `storedVersion: int | null`), `SESSION_NOT_FOUND`, `SESSION_NOT_FINALIZABLE`, `EVIDENCE_INVALID`.
  - **`game.session.completed` v1:** on `shared/event-envelope.v1` (enriched); aggregateType `game-session`. Payload `{ sessionId, userId, mode, finalizationVersion, totalScore, correctCount, wrongCount, isPerfect, durationMs, completedAt }`.
  - **`notification.created` v1:** aggregateType `notification-source`, aggregateId = `sourceKey`. Payload `{ sourceContext: "social", sourceKey (producer-unique, ≤ 128 chars), recipientUserId, kind: "social.follow" | "social.comment" | "social.like", params: { [k: string]: string } (≤ 8 entries, key ≤ 32 chars, value ≤ 128 chars), occurredAt }`.
  - **TS mirrors** with a structural-equality parity test (§M9.1).
  - **Size bounds:** the new `game_outbox` and `social_outbox` tables carry `CHECK (pg_column_size(envelope) <= 8192)` (the `domain_outbox` precedent, `services/progress-api/src/db/migrate.ts:197`); `platform_event_backbone` has no bound (W7 C35); the Node `event_backbone` 262 144-byte cap (`backbone-migrate.ts:28`) does not apply because Wave 11 never uses that transport.
- **Tests (concrete):**
  - (1) every golden validates against its schema, and the `contracts:check` byte pin is green;
  - (2) answer-key leak: none of the three schemas or their goldens contains `correctIndex`, `correctAnswer` or `explanation` (extends the existing leak test);
  - (3) the `notification.created` `kind` enum rejects `"mention"`, and `params` with 9 entries or a 129-char value is rejected;
  - (4) `finalize-session` rejects duplicate `itemId`s, `finalizationVersion: 0` and `additionalProperties`;
  - (5) the parity test fails if a TS mirror field is renamed (bite: the test is run once against a mutated copy inside the test);
  - (6) each max-size golden (every bounded string at its maximum length, filled with 3-byte UTF-8 characters) validates and its serialized UTF-8 size is **≤ 6 144 bytes**, leaving headroom under the 8 192-byte outbox CHECK (W7-C precedent);
  - (7) no new `$defs` name collides with an existing one case-insensitively or is a Java reserved word (§3.4a).
- **Gates:** common gates + `node mvn-fast.mjs platform-foundation` (§3.4a).
- **Exit:** one registry commit; additive only (`git diff` of `contracts/generated/**` shows only additions); W6 R2 slices still green at the W6 R2 gate, Spring half included.

### W11-G — Game Core idempotent `FinalizeGameSession` + game outbox (W6 R2)
- **Scope:**
  - **Migration `0002`** (also mirrored into `migrate.ts`'s inline DDL; the two must stay equal, and `finalize-ddl-parity.test.ts` diffs them):
    - `game_session_finalizations(session_id PK → game_sessions, finalization_version INT NOT NULL CHECK > 0, evidence_digest CHAR(64) NOT NULL, source VARCHAR(24) NOT NULL, committed_at TIMESTAMPTZ NOT NULL)`;
    - `game_outbox(id UUID PK, event_id UUID UNIQUE, event_type, aggregate_id, envelope JSONB CHECK (pg_column_size(envelope) <= 8192), created_at, published_at NULL)`.
  - **`finalize.ts`:** evidence digest and scoring per D-W11-13 (order-preserving canonical digest; user path = stored server-computed answers; service path = re-score in evidence order); decision table per D-W11-13.
  - **One transaction** through a **new** port method `GameSessionRepository.commitFinalization(...)` (Postgres adapter: one `sql.begin`; in-memory adapter: the same steps, all-or-nothing): lock the session row (`SELECT … FOR UPDATE`) → insert the finalization `ON CONFLICT DO NOTHING` → if inserted: insert `game_results`, set session `completed` + `completed_at` (no-op on status if already `completed`), insert one `game_outbox` row (`game.session.completed`) → else compare `(version, digest)`.
  - **Compatibility:** `new GameDomainService(sessionRepo, resultRepo, questionProvider)` stays valid with exactly these three arguments (any new dependency is an optional 4th argument with a default); `GameResultRepository.saveResult` and `GameSessionRepository.finalizeSession` keep their signatures and behaviour (called directly by `game-db-postgres.test.ts:255-259`); `FinishGameSessionResponse` is unchanged.
  - **Counter (game-api-local, §M41 R22):** `finalize-metrics.ts` holds an in-process counter `game_finalize_duplicates_total` with label `outcome = "replay" | "conflict"`, exposed on the app instance (`app.finalizeMetrics.snapshot()`). It is **not** added to `RedMetricsRegistry`, which has no counter API and lives in `packages/service-core/**` (W7-B holds it; untouchable). Exporting it through the shared observability path is `W11-OWN-11`.
  - **Config:** `GA/src/config.ts` reads `process.env.GAME_SERVICE_AUTH_CALLERS_JSON` and `process.env.GAME_FINALIZE_COMMAND_ENABLED` (that file only).
  - **Routes:** user `/finish` delegates to finalize. The internal route is registered only when the flag is `1`, guarded by `requireServiceAuth(ctx, finalizeServiceAuthPolicy)` built with `createServiceAuthPolicy` from the config value.
  - **Fail-closed and fallback reporting** per D-W11-6 (`createGameApp`, `GA/src/routes/health.ts`).
  - **Core `game-client.ts`:** the new `finishSessionOutcome` method per D-W11-13; `finishSession` unchanged.
- **Tests (concrete):**
  - (1) user `/finish` twice → identical response bodies, exactly 1 `game_results` row, 1 finalization row, 1 outbox row, counter `replay` = 1;
  - (2) internal finalize, same version, different evidence → 409 `FINALIZATION_CONFLICT` with `storedVersion: 1`; result row unchanged; counter `conflict` = 1;
  - (3) version 2 after version 1 committed → 409;
  - (4) `abandoned` session → 409 `SESSION_NOT_FINALIZABLE`;
  - (5) evidence with an `itemId` not in the session → 400 `EVIDENCE_INVALID`; nothing written;
  - (6) the service path re-scores: evidence claiming a correct index that is wrong yields the server score; the same answers in a different order yield a different digest and, where combos differ, a different score;
  - (7) **live PG17:** 20 concurrent finalize calls with the same payload → exactly 1 result, 1 outbox row, 19 `ALREADY_COMMITTED`; 10 concurrent with conflicting digests → 1 committed, 9 conflicts, no partial rows;
  - (8) failure injection: the outbox insert throws → no finalization, no result, and the session's `status` and `completed_at` equal their values before the call (`active` for a partially answered session; `completed` with no result for a fully answered one; both cases run);
  - (9) internal route absent (404) when the flag is unset; with the flag set but no caller registry → 401/403; a valid caller → 200;
  - (10) `NODE_ENV=production` with no `GAME_DATABASE_URL` → `createGameApp` throws; with no `CONTENT_API_BASE_URL` → throws; in `development` with no `CONTENT_API_BASE_URL`, `GET /health/ready` → HTTP 200, `status: "ok"`, `checks.questions = { status: "not_configured", message: "mock-questions" }`; with an injected question provider → no `checks.questions`;
  - (11) the `game.session.completed` envelope in the outbox validates against W11-C's schema and is ≤ 8 192 bytes;
  - (12) `finishSessionOutcome`: timeout / ECONNREFUSED / 503 → `{ status: "pending_confirmation", retryable: true }`; 409 → `{ status: "rejected", httpStatus: 409, code: "FINALIZATION_CONFLICT" }`; 200 → `finished`; `finishSession` still returns `null` on any failure (existing `game-client.test.ts` unmodified);
  - (13) a fully answered (`completed`, no result) session finalizes via user `/finish` with a score equal to `summarizeSession` over the stored answers (pinned against a fixture computed with the 970f06c code path).
- **Existing tests:** `sessions-api.test.ts`, `game-db-postgres.test.ts`, `game-domain-contract.test.ts` (3-argument constructor L24; finish idempotency L246-258; finish-early L229-244), `game-api.test.ts`, `game-db-health.test.ts`, `auth-security.test.ts`, `game-red-metrics.test.ts`, `content-question-provider.test.ts` and `src/lib/api-edge/__tests__/game-client.test.ts` stay green **unmodified**.
- **Exit:** the W6 R2 gate is green; `edge-lineage-contract.test.ts` is unmodified and green.

### W11-N — Notifications context, durable record, delivery workers (W7 R1)
- **Scope:** new `services/notifications-api` (port TBD at implementation as the next free one, recorded in §7), factory `createNotificationsApp`.
  - **Own DB** `NOTIFICATIONS_DATABASE_URL`:
    - `notification_records(id, recipient_user_id, kind, source_context, source_key, source_event_id UUID UNIQUE, params JSONB, created_at)`;
    - `notification_deliveries(id, record_id, channel, status pending|sent|failed|dead, attempts, idempotency_key UNIQUE = "<record_id>:<channel>", next_attempt_at, last_error, updated_at)`;
    - `notification_dead_letters(delivery_id PK, reason, payload, dead_at)`.
  - **Domain `recordNotification(tx, envelope)`:** validates against the W11-C schema; idempotent on `source_event_id`; creates one delivery per enabled channel in the same transaction; takes the caller's transaction so R's consumer can advance its cursor in it.
  - **Worker:** copies the §M9.4 pattern (D-W11-10): claims due deliveries with `FOR UPDATE SKIP LOCKED` in a short claim transaction, calls `ChannelAdapter.send(idempotencyKey, message)` outside it, retries up to `max_attempts` (default 5, exponential backoff with cap), then moves to DLQ. A delivery failure never touches the record.
  - **Channels:** `mock-push` and `mock-email`, both with an injectable failure mode.
  - **Routes:** `/health/live`, `/health/ready` and `/v1/meta` only (the fleet's route names). No user route (D-W11-3).
  - **Off by default:** the worker runs only with `NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1`.
  - **Production:** a missing DB URL means fail-closed.
  - **Order of work:** N first codes `src/domain/**`, `src/channels/**`, `src/worker/**` against an injected `Sql`; it creates `src/config.ts` and makes its governance edits (§3.2) only after W6-O's mid-window commit, in one working-tree change (D-W11-15).
  - **Governance registration** per §3.2, including S's and P's table rows and G's callee slot.
- **Tests (concrete):**
  - (1) the same envelope recorded twice → 1 record, 2 deliveries (one per channel);
  - (2) provider always failing → after 5 attempts the status is `dead`, 1 DLQ row, the record is still present, and the attempt count equals 5 exactly;
  - (3) provider fails twice then succeeds → `sent` with `attempts = 3`, and the idempotency key is identical on all 3 calls (spy);
  - (4) **live PG17:** 2 workers claim concurrently → every delivery is sent exactly once (adapter spy count = deliveries);
  - (5) an invalid envelope (kind `mention`) is rejected; nothing is written;
  - (6) the worker flag is unset → no claim query is executed (spy on sql);
  - (7) `npx tsx scripts/migrate-service-db.ts notifications` applies the schema (live PG);
  - (8) `test:boundaries`: notifications-api references no other service's DB URL; Core references no `notification_*` table;
  - (9) the renamed UNKNOWN_DB_ENV fixture still yields `UNKNOWN_DB_ENV`; the pinned owned-identifier list has exactly 24 entries;
  - (10) the `calleeRegistrySlots` game row passes on the real tree and fails on a fixture root whose `services/game-api/src/config.ts` lacks `process.env.GAME_SERVICE_AUTH_CALLERS_JSON` (bite).
- **Exit:** N's governance edits are in the tree before the W7 R1 gate; the gate is green; one commit (registry rows + `NA/**`).

### W11-S — Social moderation + Social outbox (W7 R1)
- **Scope:**
  - **New tables** (in `SA/src/db/migrate.ts`):
    - `social_moderators(user_id PK, granted_at, granted_by_operator)`;
    - `social_moderation_actions(id, moderator_user_id NULL, operator TEXT NULL, action, target_type, target_id, report_id NULL, created_at)`;
    - `hidden_at` columns on `social_posts` and `social_post_comments`;
    - `social_outbox` (same shape as `game_outbox`, incl. the 8 192-byte CHECK).
  - **Reports:** `reportContent` persists into `social_reports` (new repository port), with dedup on `(reporter, target_type, target_id)` while status is `pending`.
  - **Moderation routes:** `GET /v1/moderation/reports?status=pending`, `POST /v1/moderation/reports/:id/resolve {action: "dismiss" | "hide"}`. Authz = `social_moderators` row only.
  - **Hidden content:** excluded from feed, profile, post and comment reads.
  - **CLI:** `cli/moderator.ts grant|revoke <userId> --operator <name>` (local URL only; refuses a non-local host like `assertLocalPostgresUrl`).
  - **Transactions:** follow, like and comment each write the action + the `social_notifications` row + one `social_outbox` `notification.created` row **in one transaction** (unit of work in the Postgres adapter; the in-memory adapter mirrors it). The existing `SocialRepositories` shape stays usable by the existing tests.
  - **Fail-closed and fallback reporting** per D-W11-6 (`createSocialApp`, `SA/src/routes/health.ts`).
  - **No registry file:** N enters S's table rows (§3.2).
- **Tests:**
  - (1) report → row persisted, returned id = DB id; duplicate pending report → same id;
  - (2) non-moderator `GET /v1/moderation/reports` → 403; moderator → 200 with the report;
  - (3) resolve `hide` → post absent from the feed and from `GET /v1/posts/:id` for other users, plus 1 audit row;
  - (4) the CLI against a non-local URL → exits non-zero with no write;
  - (5) **live PG17:** inject an outbox-insert failure on comment → no comment, no inbox row, no outbox row;
  - (6) a successful comment → exactly one outbox envelope that validates against `notification.created` with `kind: "social.comment"` and a `sourceKey` equal to the comment id;
  - (7) a self-action produces no outbox row (matches the existing inbox rule);
  - (8) production without a DB URL → `createSocialApp` throws; in `development` with no DB URL, `GET /health/ready` → HTTP 200, `status: "ok"`, `checks.persistenceMode = { status: "not_configured", message: "in-memory-persistence" }`;
  - (9) every existing social-api test (`social-api-endpoints`, `social-db-postgres`, `social-red-metrics`, `social-service`) is green, unmodified.
- **Exit:** committed after W11-N in W7 R1; the W7 R1 gate is green.

### W11-P — Preferences schedule split (W7 R2)
- **Scope:**
  - new `settings_refresh_schedule(user_id PK, last_refresh_date, last_refresh_attempt_at)` plus its index; an idempotent backfill from the old columns inside `migrate.ts`;
  - the internal routes read and write only the new table, with byte-identical response shapes;
  - export and import keep their shapes (`SettingsBackupDto` / `SettingsImportRequest` unchanged) and read/write the markers through the new table; user GET/PUT never carried them and stay unchanged; the `Settings` domain aggregate no longer holds the markers (a separate schedule type does);
  - C7 is **not** changed (D-W11-16);
  - delete `temporary-core-settings-repository.ts`;
  - **no registry file:** N entered P's table row in W7 R1 (§3.2).
- **Tests:**
  - (1) a captured golden of the 4 internal route responses before and after the split is byte-equal (captured from the unmodified routes at slice start, in the same test file);
  - (2) export → import round-trip restores the markers through `settings_refresh_schedule` with byte-identical response bodies (golden captured the same way as (1));
  - (3) the old columns are neither read nor written: a source scan of `STA/src` (excluding `db/migrate.ts` and `__tests__/`) finds no `last_refresh_` outside `*refresh-schedule*` files;
  - (4) the backfill runs twice idempotently (live PG);
  - (5) the existing `settings-api.test.ts` (incl. the marker round-trip L291-326 and internal routes L370-385), `settings-db-postgres.test.ts` (incl. L318-348) and `settings-red-metrics.test.ts` stay green **unmodified** in the default vitest lane. (`src/actions/__tests__/{settings,refresh-scheduler}.integration.test.ts` are not evidence: they run only under `vitest.integration.config.ts` against a Supabase TEST project, `W5-EXT-SUPABASE-TEST-PROJECT`.)
- **Exit:** the W7 R2 gate is green.

### W11-R — Backbone relays and Notifications consumer (W7 R3, before W7's evidence run)
- **Scope:**
  - **Game and Social relays:** claim unpublished outbox rows (`FOR UPDATE SKIP LOCKED`, bounded batch) → publish to `platform_event_backbone` with `ON CONFLICT (event_id) DO NOTHING` + canonical-envelope read-back (`PUBLISHED` / `ALREADY_PRESENT` / fail-closed conflict), at most 500 envelopes per backbone transaction → mark published. Copied from W7-T's `platform-backbone-publisher.ts` / `platform-outbox-relay.ts` and `registration-relay.ts` (D-W11-10).
  - **Notifications consumer:** copies W6-M's `platform-backbone-reader.ts` (exact subscription `notification.created` v1; `(event_type, append_xid, event_id)` keyset; `append_xid < pg_snapshot_xmin(pg_current_snapshot())`; same-xid continuation). Its cursor `notification_consumer_cursor(consumer_name, event_type, last_append_xid xid8, last_event_id uuid)` is added by R through a new numbered step in `NA/src/db/migrate.ts` (hand-off from N). Each batch runs in one notifications-DB transaction: lock the cursor row `FOR UPDATE` → read the batch from the backbone → `recordNotification(tx, envelope)` per event → advance the cursor → commit. Invalid envelopes are recorded as incidents, never silently skipped.
  - **Flags:** all three loops are off by default (§3.6).
  - **Config:** the backbone URL is named only in the three `*-config.ts` files listed in the governance row, created in the same working-tree change as the widening (D-W11-15).
  - **Test DDL:** the backbone table in each scratch backbone DB is created by R's `platform-backbone-ddl.ts` helpers (copy of `PostgresEventBackbone.ensureSchema()` L104-135, incl. `append_xid xid8 DEFAULT pg_current_xact_id()` and both indexes; precedent `w2-account-registered-producer.test.ts:80-90`). Spring provisions the real table; no Node runtime code creates it.
- **Tests:**
  - (1) the relay disabled → no backbone connection is opened (connection-factory spy) and no row changes;
  - (2) **live PG17:** 3 outbox rows → 3 backbone rows with matching `eventId`; a re-run publishes 0;
  - (3) **relay crash after publish and before mark** (injected) → the next pass gets `ALREADY_PRESENT`, the backbone still holds exactly 1 row for that `eventId`, and the outbox row is marked published; a conflicting envelope under the same `eventId` fails closed and is not marked;
  - (4) **live PG17, consumer dedup:** after a full consume, the cursor row is rewound to the start (simulated operator reset / lost cursor) and 2 consumers run concurrently → every `eventId` still has exactly 1 record and no new delivery rows; an injected failure after `recordNotification` and before cursor advance rolls both back, and the next run creates the record once;
  - (5) **live PG17, late commit:** a backbone row inserted by a transaction that commits after a later row is consumed is still delivered (cursor never passes `pg_snapshot_xmin`);
  - (6) the consumer ignores other event types and advances its cursor only for its subscription;
  - (7) backbone down → the social comment transaction still commits (the outbox row stays pending);
  - (8) `test:boundaries` green: check 2 admits exactly the three config files, and an extra file naming the backbone URL is flagged (bite case inside the mirror test).
- **Exit:** registered (one commit, registration + code) before W7's porcelain-clean check; the W7 R3 gate is green.

### W11-I — External Integrations boundary library (W7 R2)
- **Scope:**
  - **`ssrf-safe-fetch`:**
    - scheme allowlist `https:` (with `http:` only when the caller passes `allowInsecureForTests`);
    - resolve DNS first and check **every** resolved address;
    - dial the **pinned** checked IP through `node:https` `lookup` (prevents DNS rebinding);
    - re-check each redirect (max 3), with timeout and response-size cap.
  - **`ip-policy`** blocks:
    - IPv4: `0.0.0.0/8`, `10/8`, `100.64/10`, `127/8`, `169.254/16` (incl. `169.254.169.254`), `172.16/12`, `192.168/16`, `198.18/15`, multicast/reserved;
    - IPv6: `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, IPv4-mapped `::ffff:0:0/96` (checked against the v4 list), `64:ff9b::/96`, and `fd00:ec2::254`.
  - **`webhook-verifier`:** HMAC-SHA256 with `timingSafeEqual`, a configurable per-provider timestamp tolerance (default 300 s), and a nonce/replay store port with an in-memory implementation.
  - **`oauth-state`:** state + PKCE S256 verifier; single-use, TTL, bound to `(userId, provider)`; store port.
  - **`credential-envelope`:** AES-256-GCM field-level encryption with `keyId`, plus `revoke(keyId)` making decrypt fail.
  - **Provider adapter:** a `ProviderAdapter` port + `MockProvider`.
  - **Dependencies:** no new npm dependencies (`node:*` only); no DB; no consumer.
  - **Lock:** `EI/package.json` is written first; `npm install` (updating `package-lock.json` for the new workspace) runs only after W7-T's registration commit (D-W11-15). Tests use relative imports inside the package until then.
- **Tests:**
  - (1) SSRF table: each blocked range above, plus decimal/octal/hex IPv4 spellings (`2130706433`, `0177.0.0.1`, `0x7f.1`), is rejected before any socket opens (socket spy = 0);
  - (2) a hostname resolving to `[public, 10.0.0.1]` → rejected;
  - (3) a redirect to `http://169.254.169.254/` → rejected;
  - (4) webhook: a valid signature is accepted; a 1-byte change is rejected; a timestamp 301 s old is rejected; the same nonce twice is rejected the second time;
  - (5) oauth-state: reuse → rejected, expired → rejected, other user → rejected;
  - (6) envelope: round-trip OK; tampered tag → throws; revoked key → throws;
  - (7) a boundary scan: `EI/src` imports nothing from `services/` or `src/`.
- **Exit:** committed after W7-T's registration commit; the W7 R2 gate is green.

### W11-CD — Content Delivery published-plane contract (W7 R3, before W7's evidence run)
- **Scope:** `CONTENT_DELIVERY_PUBLISHED_PLANE.md` formalizes, from the **committed** Wave 6 result (W6-C schemas `shared/content-delivery.v1.json`, the manifest/artifacts goldens, and the W6-F routes and cache policy, W6-E rollback):
  - the public routes and their schemas;
  - immutability (artifact keys = sha256);
  - pointer semantics;
  - the cache policy;
  - the answer-material boundary (`/v1/internal/game/question-sets` is service-auth only);
  - rollback;
  - the outage behaviour.

  Every claim cites a W6 test. Anything W6 did not deliver is written as TBD, never as a claim.
- **Tests:**
  - (1) `w11-published-plane-contract.test.ts`: every registered public delivery route's response validates against its W6-C schema; the route list equals the doc's table (parsed from the doc);
  - (2) `w11-content-filesystem-fence.test.ts`, with an explicit detection rule over Core runtime files (`src/**/*.{ts,tsx}`, excluding `**/__tests__/**`, `**/*.test.{ts,tsx}`, `src/test/**`, `src/db/seed/**`):
    - **readers** = files that import `fs`, `node:fs` or `fs/promises` (any form) **and**, after comments are stripped (TypeScript scanner), contain the path segment pair `docs`/`content` as a string literal (`"docs/content"`, or `"docs"` and `"content"` as adjacent `path.join`/`path.resolve` arguments); pinned set = **exactly `{src/lib/study-notes.ts}`**;
    - **delivery consumers** = files importing `@/lib/study-notes` or a relative path resolving to it; pinned set = **exactly `{src/app/(app)/notlar/data.ts, src/app/(app)/notlar/[ders]/data.ts, src/app/(app)/notlar/[ders]/[konu]/data.ts}`** (re-checked at the base HEAD, §7);
    - bite cases on in-memory fixtures: a new file reading `docs/content` with `node:fs` fails; a comment-only mention passes; a fourth importer fails.
- **Exit:** no runtime file changed (`git diff --name-only` limited to the three owned paths).

### W11-X — Local Wave 11 end-to-end (W7 R3, before W7's evidence run)
- **Scope:** one vitest file driving the real services' factories (`createGameApp`, `createSocialApp`, `createSettingsApp`, `createNotificationsApp`) against live PG17 (5 scratch DBs: game, social, settings, notifications, backbone; backbone table from X's own DDL copy), with the relays and the consumer run in-process by their exported loop functions.
- **Journeys:**
  - **J1:** start session → answer all → `/finish` ×2 + internal finalize replay → 1 result, 1 backbone `game.session.completed`.
  - **J2:** comment with `mock-email` down → commit OK → outbox → backbone → 1 record → retries → DLQ after 5; `mock-push` `sent`.
  - **J3:** backbone down during J2 → the comment still commits; after recovery exactly 1 record.
  - **J4:** export → import round-trips the markers through `settings_refresh_schedule`, and the internal refresh routes see the imported values (the C7 behaviour is unchanged by design, D-W11-16).
  - **J5:** a moderator hides a post → absent from the feed.
- **Exit:** writes `w11-e2e-report.json` (counts per journey) for W11-V.

### W11-V — Readiness gate and evidence collector (W7 R3 code; real run in the Wave 11 tail)
- **Scope:** `collect-evidence.ts` runs once on the Wave 11 `evidenceCommit` (taken in the tail), with `porcelainAtStart`/`porcelainAtEnd` clean outside `docs/**` and a sha256 index. It runs:
  - full vitest (recorded; gated on `numFailedTests = 0` only);
  - the **targeted** vitest files of every W11 slice with `--reporter=json` (the W11 file list is written into the index);
  - the W11 live-PG files with `W11_LIVE_PG_REQUIRED=1`;
  - `test:boundaries`;
  - `contracts:check`;
  - W11-X;
  - `npx tsx scripts/migrate-service-db.ts {game,social,settings,notifications}`.

  `node-domain-readiness-gate.ts` reads only `evidence-index.json` and fails on: `skipped > 0` **in a W11 targeted or live-PG file** (skips in other waves' files, e.g. live-PG describes without their env or existing `skipIf` files such as `w5-ke-shadow-e2e` and the read-api live-concurrency file, are tolerated and listed); `numFailedTests > 0` in the full run; a stale commit; a missing W11-X journey; any J-count mismatch; porcelain outside `docs/**`.
- **Evidence identity ("stale"; WAVE7 W7-G rule, masks adapted to W11-O):** evidence is current iff (1) the index exists with clean `porcelainAtStart`/`porcelainAtEnd`, (2) every indexed file's sha256 matches, and (3) `git diff --name-only <evidenceCommit> HEAD` lists only `docs/**`, `*.md` and these four files, each accepted only after an AST-masked equality check (TypeScript compiler API, both revisions via `git show <rev>:<path>`):
  - `scripts/check-core-runtime-boundaries.ts` with the string values of `currentAuthority` and `notes` in the six W11 `migrationGovernance` entries (`social`, `notifications`, `game-core`, `preferences`, `external-integrations`, `content-delivery`; only those entries) replaced by `""`;
  - `src/test/architecture-boundaries.test.ts` with the closure-coupling `it(...)` call replaced by an empty statement (located as in W7-G: the unique direct `it` of `describe("M8 migration governance state machine", …)` whose title matches `^keeps the Wave .* governance notes truthful`; zero or several matches → stale);
  - `src/lib/migration/contexts.ts` printed with `removeComments: true`;
  - `src/test/migration/e2e/journey-registry.ts` with the `blockerReason` value of the `CJ-NOTIFICATION-DELIVERY` entry replaced by `""`.

  Each must print byte-identical at `evidenceCommit` and HEAD; anything else → stale → FAIL.
- **Tests:** the gate rejects a synthetic index with `skipped: 1` in a W11 file, with a stale commit, with J2 `records: 2`, and with `numFailedTests: 1`; it accepts `skipped: 1` in a non-W11 file; the identity check accepts a change confined to a masked field of each of the four files and rejects an unmasked change in each (e.g. a `migrationState` edit, a sibling `it`, a code line in `contexts.ts`, another journey row).

### W11-O — DEV_READY(11) closure (Wave 11 tail)
- **Scope:**
  - `WAVE11_CLOSURE.md` with the §5 exit table, PASS/PARTIAL per row and the evidence cite;
  - `W11-OWN-1..11` and `W11-HUM-C7` (NEEDS_HUMAN, D-W11-16, with the three options and their owners);
  - C1–C12 applied to §M25 / §M5 / §M6 / §M26.1;
  - the §M42 Go row status line (FinalizeGameSession contract DONE_LOCAL);
  - the deferred-gates section (§6);
  - governance rows (§3.2): `currentAuthority`/`notes` truthful (all six stay `LEGACY_AUTHORITY`; zero `TARGET_AUTHORITY`, so `architecture-boundaries.test.ts:190-198` is unchanged);
  - the closure-coupling `it` extended with Wave 11 assertions (the notes say "local", "off by default" and "no production deployment", and §M25 carries the closure line);
  - journey registry: the `CJ-NOTIFICATION-DELIVERY` `blockerReason` text made truthful (consumer and worker exist locally, off by default; no production delivery); `status` stays `FUTURE_CONTEXT_REQUIRED` (no local-only status exists), recorded in the closure.
- **Exit:** the committed diff `evidenceCommit..O` passes W11-V's identity check (only `docs/**`, `*.md` and the four masked fields); final gates + independent QA (a separate agent) PASS.

---

## 5. Evidence and the DEV_READY(11) exit list (derived from §M25, §DP3/§M28, §M33, §FTA23/24/27; not roadmap text)

| # | Exit criterion | Evidence | Expected |
|---|---|---|---|
| E1 | Duplicate `FinalizeGameSession` → exactly one durable effect (§M33, §M37 row 9) | G tests 1, 7, 8; X J1 | PASS |
| E2 | `game.session.completed` emitted only after commit, via the outbox | G test 8; R tests 2, 3; X J1 | PASS |
| E3 | Notifications: durable record + per-channel status, stable idempotency key, bounded retry, DLQ (§J18) | N tests 1–4; R test 4; X J2 | PASS |
| E4 | A business transaction never depends on a provider or on the backbone | S test 5; R test 7; X J2/J3 | PASS |
| E5 | Social owns moderation authz with no central table | S tests 2–3; boundaries | PASS |
| E6 | Preferences no longer owns scheduler state in its aggregate; the user cannot write it | P tests 1–3 | **PARTIAL**: the aggregate split is PASS; "move to dispatcher" is blocked on D5 (D-W11-1) and "the user cannot write it" is `W11-HUM-C7` (D-W11-16) |
| E7 | External Integrations boundary defined, with mock-provider and local webhook tests | I tests 1–7 | PASS (live round-trip deferred, §6) |
| E8 | Content Delivery published-plane contract formalized | CD tests 1–2 | PASS if W6 closed DEV_READY; else PARTIAL, mirroring W6 |
| E9 | Each context: own schema/role, no cross-context table access (§DP3, §M28) | `test:boundaries` incl. notifications | PASS |
| E10 | Everything new off by default | flag tests in G, N, R | PASS |
| E11 | Connection-audit test before `LEGACY_RETIRED` (§M28) | n/a: nothing retired | NOT_APPLICABLE |

**DEV_READY(11) = PASS** only if E1–E5, E7, E9 and E10 pass and none is skipped. E6 and E8 may be PARTIAL with a recorded reason. DEV_READY(11) authorizes local Wave 12 work only. It does **not** authorize production deploy, `TARGET_AUTHORITY`, traffic transfer, a production migration, or any Wave 13 retirement step (§M8.1, §M27).

---

## 6. Deferred external gates (a new Wave 11 section in `DEFERRED_EXTERNAL_GATES.md`; the letter is assigned at closure)

| Id | Gate | Why deferred |
|---|---|---|
| `W11-EXT-HOSTED-CI` | Wave 11 gates and W11-X in hosted CI | GitHub Actions billing |
| `W11-EXT-NOTIFICATION-PROVIDERS` | Real push/email channels; vendor choice; deliverability, bounce and complaint handling | Vendor TBD (§FTA48); credentials |
| `W11-EXT-OAUTH-WEBHOOK-LIVE` | Live OAuth / webhook round-trip against a real provider (§M25 local-vs-external note) | Real credentials and a reachable callback endpoint |
| `W11-EXT-CREDENTIAL-KMS` | Production key custody and rotation for credential envelopes (§SEC37, §M39) | Paid KMS / secret manager |
| `W11-EXT-DEPLOYED-RELAYS` | Deployed game/social relays, notifications consumer and worker telemetry | Staging environment |
| `W11-EXT-CUTOVER` | Production schema apply (notifications DB, game 0002, social, settings split), dropping old `settings` columns, `social_notifications` → Notifications move, compose/production wiring of game-api to content-api | Production data; operator approval |
| `W11-EXT-SUPABASE-AUTH` | Bearer-auth suites and the Core settings / refresh-scheduler integration suites against a real Supabase test project | Paid Supabase (reuses `W5-EXT-SUPABASE-TEST-PROJECT`) |

`W11-HUM-C7` is a human decision, not an external gate; it is listed in the closure (D-W11-16).

---

## 7. Window decisions (tech lead, recorded during execution)

*(the lead records the base HEAD, re-anchored lines, the Gate 0 WAVE6/WAVE7 amendments, cap records, the notifications port, hand-offs (N → R: `NA/src/db/migrate.ts`, `NA/package.json`; S → R: `SA/package.json`), red-slice removals and spill-overs with patch paths (D-W11-17) here)*

### Critic notes (revision 2, 2026-11-18)

Each finding was checked against the repo at 970f06c before it was applied.

- **Accepted (24):** 1 (transport/copy sources; consumer keyset; backbone DDL owner = W11-R test helpers and W11-X), 2 (consumer dedup via cursor rewind and concurrent consumers; relay crash yields `ALREADY_PRESENT`), 3 (C7 fix withdrawn to `W11-HUM-C7`; the round-trip is kept byte-compatible; three settings-api tests and a Core test were also found to pin it), 4 (integration tests are not evidence; P's test (5) replaced by the default-lane settings-api tests), 5 (new `finishSessionOutcome` method, no caller), 6 (game-api-local counter, `W11-OWN-11`), 7 (fence detection rule; reader and importer sets), 8 (scoring order, order-preserving digest, `completed` sessions finalizable, test (8) restated), 9 (constructor and repository compatibility; all existing GA tests unmodified), 10 (`createGameApp`, `/health/ready`, fallback reported without `degraded` because existing tests pin `ok`), 11 (§M9.4 work queue exists and is N's copy source; C5 and D-W11-1 restated), 12 (four masks incl. `journey-registry.ts`; skip check scoped to W11 files), 13 (W11-SP split into W11-S and W11-P), 14 (pinned list 22 → 24; N does not edit G's config.ts), 15 (one live-PG helper per service; 5 scratch DBs), 16 (8 192-byte outbox CHECK; ≤ 6 144-byte goldens; backbone unbounded), 18 (N sole Wave 11 holder in W7 R1; W6-O committed mid-window first; config/allowance same-change rule), 19 (WAVE7 §3.1/§3.2/§3.4a amendments at Gate 0), 20 (no spill into W7 R2; spills go to the Wave 11 tail), 21 (explicit red-slice rule for every host window, D-W11-17), 22 (W11-C Maven cost and collision checks), 23 (old R3 merged into W7 R3 before W7's EV), 25 (callers read pinned to `GA/src/config.ts`), 26 (`NA/package.json` and `SA/package.json` hand-offs recorded).
- **Accepted in part (1):** 24. W11-I moves to W7 R2 (lock after W7-T's registration commit; the reserve text's contradiction is removed). W11-CD goes to W7 R3 rather than W7 R2, because the split-off W11-P takes W7 R2's second spare slot and W7 R3 has four free slots; CD is off the critical path either way.
- **Rejected (1):** 17. `services/read-api/src/__tests__/scope-fence.test.ts` is read-api's own test, but WAVE5/WAVE6/WAVE7 §3.2 list it in the **Spring registry**, so "the Spring registry `scope-fence.test.ts`" matches the registry definition. No substantive change; D-W11-10 now gives the full path.

### R1 (W11-C, W11-G — early riders beside W6 R2, 2026-11-18)
- **C-1 (registry pins, accepted):** W11-C appended its 10 closed objects to the exact allow-list in `selected-preparation-contract.test.ts` and raised the module count in `content-delivery-contracts.test.ts` (59 → 62; the lead fixed the stale title). These pins are registry-holder edits from now on (any later contract-registry holder, e.g. W7-C, updates them in its registration commit). Committed with W11-C.
- **C-2 (lead fix, W11-G):** `buildResult` copied the stored `mode`/`scope` unchecked into the internal-route response and `game.session.completed`; it now maps the scope through `toGameCoreFinalizeScope` and fails closed with `SESSION_NOT_FINALIZABLE` (409) when the mode is not `hizli-tur` or the scope is not representable; new test in `finalize-domain.test.ts` (nothing committed on that path). Found by the W11-C round-2 verifier.
- **C-3:** both W11-C/W11-G gate runs are the rider gate on the mirror (CROSS_WAVE_SCHEDULE D-XW-1).
- **C-4 (rider gate finding, lead fix):** W11-C's 25 new generated Java files pushed the `javac` command line of `neutral-contracts.test.ts` ("opportunistic native compile") past the Windows 32 767-character limit (301 absolute paths, ~33 K chars; `spawnSync` returned `status: null`). The test now passes the sources through a `javac @argfile`; 109/109 green. Committed with W11-C (registry file).
- **C-5 (W11-P, lead decision Q-P1):** `settings_refresh_schedule` lives in schema `public` of the settings DB (brief §4 W11-P L403), so the existing `pg_dump --schema=public` backup and RESTORE_EXIT_GATE cover it without a workflow change; the never-committed `settings_scheduler` schema is dropped from code and tests. **Amendment of W11-P test (5):** `settings-db-postgres.test.ts` test 1 pins `["settings", "settings_refresh_schedule"]` (title adjusted) — the "unmodified" requirement contradicted L403 itself; this is the only change to that file. Found by the W11-P review, fixed by an independent fix agent.
- **C-6 (W11-R hand-off, lead):** W11-N's committed `governance-registration.test.ts` test (8) copied check 2 without W7-T's backbone carve-out and therefore rejected `services/notifications-api/src/backbone/consumer-config.ts`, which §3.2 (L166) and L422 require to read `PLATFORM_EVENT_BACKBONE_DATABASE_URL`. Hand-off N → R for test (8) L89-98 only: the backbone URL is dropped from the forbidden list for that one exact path; every other NA file keeps the full pattern and check 6 still runs on all files. Committed with W11-R.
- **C-7 (W11-R):** the consumer cursor table is `backbone_consumer_cursor(consumer_name, event_type, last_append_xid xid8, last_event_id uuid)` (replaces the brief's `notification_consumer_cursor` name; one table serves every backbone consumer of the service).
