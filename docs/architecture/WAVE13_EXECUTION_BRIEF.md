# Wave 13 — execution brief (tech-lead synthesis, 2026-11-20, revision 2)

> Companion to roadmap §M27 (Wave 13 — Legacy Retirement / Enforcement), plus the Wave 13 parts of §M2.3, §M8.1, §M9.3, §M28 (connection audit), §M30 (workload identity), §M31 (cron), §M35 (writer fencing), §M39 (migration credentials), §M40 (deletion workflow), §M41 R17 and §M44 (completion definition). This brief comes from a read-only review by three scouts (roadmap, repo, open findings) of HEAD **5781e903**, then one critic round (35 items; dispositions in §7). The checkout holds uncommitted Wave 8, 9, 10 and 11 work (planner-api, settings-api, Spring `platform-app`/`platform-exam-catalog`, `service-auth.ts`, the governance registry and the architecture test). The lead also ran read-only checks of their own, cited below as `file:line` at 5781e903 (working tree where it says so). The Wave 12 brief exists only as a draft (`C:/Projects/_tools/plans/WAVE12_EXECUTION_BRIEF.md`, not yet in `docs/architecture/`); this revision plans against that draft and lists the companion amendments it needs (§3.2a).
>
> §1 corrects the roadmap. Where the roadmap and this brief differ, this brief wins. Owner decisions are closed with recommended defaults in §2, using the same delegated owner authority as WAVE6–WAVE11. Some items need a real human or Owner action. Those are listed as `W13-HUM-*` and are **not** closed by delegation.
>
> **The one rule that shapes this wave (§M27 + §M8.1).** Wave 13 may do only three things locally: **analysis**, **drafting the retirement plan** and **non-destructive dry-run tooling**. It may do more only once every prerequisite production context is `EXTERNAL_CERTIFIED` **and** has cut over in production (`TARGET_AUTHORITY`, a verified writer fence and a passed stabilization window). Today no context qualifies: all 17 `migrationGovernance` contexts are `LEGACY_AUTHORITY`. So **every retirement row of §M27 is EXTERNAL**. The local wave is retirement **preparation**: inventory, runbooks, dry-run tools, ratchet enforcement, and fixes for the open findings left by earlier waves that are hygiene rather than retirement. No table, schema, role, credential, route or adapter is removed. That applies locally too.
>
> **Binding working mode** (unchanged from WAVE6–WAVE11 §3.4a):
> - Claude-only agents in one shared checkout. No git worktrees. The gate mirror `C:/Projects/.kpss-gate` is the only other copy, and it is used only for gates and evidence (CROSS_WAVE_SCHEDULE D-XW-1).
> - Agents never run git write commands. The lead commits per slice, by path, after a green mirror gate.
> - Strict per-slice file ownership. Each registry **file** has one editor at a time (D-W10-18 per-file mutex).
> - Everything new is **off by default**. W13 tools run only when invoked by hand. Nothing is wired into a runtime path.
> - External and paid gates are deferred and listed (§6), never faked. Anything unknown is TBD.
> - Every gate failure goes to an independent chain: **triage agent → fix agent → verify agent**. The coding agent never verifies its own fix.
> - Live PG17 lanes run **one file at a time**, and never while a mirror gate or EV runs (the mirror shares the 54371 ports).
>
> **Speed (re-stated against the real schedule, D-W13-13).** Wave 12 holds SW10 (W12 draft §3.4). Wave 13 therefore codes in **at most one own window** plus a tail: **path B** (Wave 12 Go not approved, SW10 runs 5 W12 agents) puts W13's 3 core agents into SW10's 3 free slots and shares EV12's evidence commit, so W13 has **zero own coding windows**; **path A** (Go approved, SW10 full) makes W13 R1 = **SW11**, authoring over SW10's heavy steps. Against Wave 5's 8 windows that is ≥ 4× **by W13's own window count**. It is **not** "one window on top of SW9": in cross-wave wall-clock, W13 adds about **1.25 h after W12-O** on path B and about **3 h after W12-O** on path A (§3.4). The tail waits for W12-O in both paths (D-W13-2: closure status, docs registry order). A spill or a red re-gate may add one more window, recorded in §7. The plan never assumes it.

---

## 0. Summary and what is real today

**What Wave 13 delivers (local only, nothing retired):**
1. `WAVE13_RETIREMENT_PLAN.md` covers every §M27 row plus the rows §M27 omits (C4). Each row gives current reality, the precondition gate ids (literal ids only), the §M27 flowchart steps 1–9 for that context, the owner, and the class (LOCAL / EXTERNAL / HUMAN).
2. An auth census and ratchet over the **real** service-auth surface: non-comment string literals `x-service-auth`, `service_role`/`SERVICE_ROLE` and `x-user-id`, **plus** references to the shared service-auth helper symbols (§4 W13-C). Existing uses are inventoried, never removed. A new use, with a literal or through a helper, fails CI. A report-only inventory of userId-param delegation under service auth (§M27 step 7) is added; it is not ratcheted in v1.
3. The DB-connection audit is extended to injected env objects (`env.X`, `*Env.X`, `env["X"]`, `deps.env.X`). The `process.env` forms are already covered. The one Node event-backbone identifier the wider detector exposes (`EVENT_BACKBONE_DATABASE_URL`) gets its own ownership entry in the same registry hunk (D-W13-15). This is a prerequisite of the §M27 "DB-connection-audit test" (W5-F23 / W6-F15).
4. Three non-destructive dry-run tools that work only on local `w13_scratch_*` databases, read-only:
   - a topological drop-plan generator, 0051-style, which emits SQL and never runs it;
   - an identity-map archive exporter;
   - a credential-revocation checklist generator.
5. **F-JSONB** fixed in the remaining Node writers (analytics-api, planner-api, exams-api): a two-line writer change per service, because every reader already accepts both forms (§0 F-JSONB row). For the Core KE fact writer, a live-PG17 probe comes first and a fix follows only if the probe proves the defect.
6. Open hygiene findings: WAVE6_CLOSURE **F5**, script half only (stale `content:start` and content-api `start` scripts; the outside-image `@kpss/*` resolution half stays open and is recorded), and W5-F24 (the `w5-ke-shadow-e2e` skip counted as a pass).
7. A ratchet on the runtime import edges into the `allowedLegacyFiles` code (the edges that exist today are pinned; a new edge fails).
8. A retirement-readiness gate and evidence collector that **fail on any retirement claim**: any context in `LEGACY_READ_ONLY`, `LEGACY_RETIRED` or `TARGET_AUTHORITY`, or any **W13** commit (attributed by subject prefix and checked against the §3.5 path allow-list) that touches a migration directory.
9. The DEV_READY(13) closure, recorded as "local preparation only; zero retirements".

**What is real at 5781e903 (verified):**

| Area | Reality |
|---|---|
| Governance | `scripts/check-core-runtime-boundaries.ts` L61-202 has **17** `migrationGovernance` contexts, all `migrationState: "LEGACY_AUTHORITY"`. That is 9 Spring, 7 Node and 1 Go, matching §FTA4. `src/test/architecture-boundaries.test.ts` L132-150 pins the key set, and L197-205 asserts that zero contexts are `TARGET_AUTHORITY`. `LEGACY_READ_ONLY` and `LEGACY_RETIRED` exist only as enum values (`src/lib/migration/types.ts`, `authority.ts`, `audit/taxonomy.ts`). **Stale strings at base (field named):** `planner.notes` "Spring Planner target migration has not begun" (L127; W8 is in flight); `notifications.currentAuthority` "not yet materially implemented" (L169) and `notifications.notes` "has not been built" (L170), both false since W11-N `dba206ab`; `external-integrations.currentAuthority` "not yet materially implemented" (L192; W11-I in the working tree); `game-core.notes` "FinalizeGameSession hardening is future Wave 11 work" (L176; W11-G is committed); `learning`, `assessment` and `ai-platform` predate their waves. Each row belongs to its wave's O slice (W7-O, W8-O, W9-O, W10-O, W11-O; W12-O for `realtime-game` and `game-core`), which extends the existing closure-coupling `it` "keeps the Wave .* governance notes truthful" (architecture-boundaries.test.ts:207). Never Wave 13 (D-W13-6). |
| Routing registry | `src/lib/migration/contexts.ts` has 5 routed contexts, all with `targetProvisioned: false`. |
| Core residual tables | `residualCoreTables` L422-431: `profiles`, `subjects`, `topics`, `domain_outbox`, `knowledge_engine` and `write_rate_limits` are `ACTIVE_RESIDUAL`. `daily_metrics` is `LEGACY_PHYSICAL_COMPATIBILITY` with `removable: true`; it was already dropped in Core `0051`, and its Drizzle schema `src/db/schema/daily-metrics.ts` is still exported by `src/db/schema/legacy.ts`. `workbook_cards` is `FUTURE_EXTRACTION_CANDIDATE` and **live**: `src/application/workbook.ts` and `src/actions/workbook.ts` use it. |
| `domain_outbox` | **Not producerless.** `src/db/migrations/0053_account_registered_outbox.sql` L19/L46 inserts `account.registered` rows from an `auth.users` trigger, and `src/lib/account-lifecycle/registration-relay.ts` reads them (C1). |
| Legacy allow-list | `allowedLegacyFiles` L438-456 lists **13** entries: `src/db/` (the **live** Core DB module: "Schema definitions and DB infrastructure", not dead code), 10 `src/application/*.ts` files, `src/lib/import-resnapshot-inputs.ts` and `src/application/social/`. The "unreachable from runtime" reasons describe their legacy **DB write paths**, not their module graph: runtime server actions import value exports from allow-listed files (`src/actions/tasks.ts:8` `setTaskStatusSchema` from `task-schemas.ts`; `src/actions/study-sessions.ts:10-16` `quickLogSchema`, `updateQuickLogSchema` from `study-sessions.ts`; `src/actions/social/*` from 11 `src/application/social/*` modules, several value imports). So a "zero runtime importers" pin would fail at HEAD; W13-C ratchets today's edges instead (D-W13-3). `legacy.ts` L8/L21/L22 still exports `settings`, `social` and `ai-coach`. The `ai-coach` tables were dropped in 0051, and WAVE10 C17 / D-W10-17 binds them to `W10-EXT-CUTOVER`. |
| F-JSONB (WAVE7 §7 L-5) | Fixed in progress-api only (`bec98938`, `tx.json`). Still binding `${JSON.stringify(event)}::jsonb`, which postgres.js encodes a second time, so a jsonb **string scalar** lands on PG17: `services/{analytics,exams,planner}-api/src/events/*-outbox-writer.ts:25` and `.../postgres-event-backbone.ts:78`. **The hash** is `canonicalHash(event)` (`postgres-event-backbone.ts:67`, from `./canonical-json.js`), stored in the `envelope_hash` column and compared on conflict (L91-95). It never reads the bound jsonb text, so the writer change cannot move it. **Every reader is already tolerant** (`typeof raw === "string" ? JSON.parse(raw) : raw`): `services/{analytics,exams,planner}-api/src/events/*-outbox-store.ts` `parseEnvelope` L48-53 and `services/read-api/src/backbone/backbone-reader.ts` L43-51. So W13-J is a two-line writer change per service, with no reader edit. Core: `src/application/ke-authoring-facts.ts:1009-1010` binds both `payload` and `envelope` the same way through drizzle `sql` on `drizzle-orm/postgres-js` (`src/db/client.ts:2`); the Core KE relay library is `src/application/ke-authoring-relay.ts` (imported at `scripts/ke/run-authoring-relay.ts:24`), which "re-parses the stored envelope strictly" (L23-25) and binds its own publish as `$4::text::jsonb` (L32). Whether drizzle double-encodes the fact row is **TBD** (live probe, W13-K). |
| F5 | Root `package.json:24` `content:start` = `node services/content-api/dist/index.js`, and `services/content-api/package.json:10` `start` = `node dist/index.js`; the same file's `main` (L6, `./dist/index.js`) is equally stale. With `tsconfig.json` set to `rootDir: "../.."` and `outDir: "./dist"`, the emit is `dist/services/content-api/src/index.js`, which is what the Dockerfile `CMD` (L73) already uses. The image rewrites package `main`/`exports` (Dockerfile L40-52); outside the image `@kpss/*` still resolves to `.ts`. That second half of F5 is not fixed by W13 (D-W13-9). |
| W5-F24 | `src/test/w5-ke-shadow-e2e.test.ts` computes `skipReason` at **module level** (L48-51) and wraps the whole suite in `describe.skipIf(skipReason !== null)` (L104). A required-mode check inside `beforeAll` would never run when skipped, so H restructures the skip decision (§4 W13-RA). |
| Live-PG Core harness | Precedent exists: `src/test/__tests__/cross-runtime/core-db.ts` exports `applyCoreMigrations`, `supabaseStubs` and `localOnly`, and `w5-ke-shadow-e2e.test.ts` L110-135 builds a throwaway Core DB on real PG17 with them and sets `DATABASE_URL` **before** the dynamic import of `@/db/client` (which reads `env.DATABASE_URL` at import, `src/db/pg-client.ts:12`). The plain Core migration tests (`migration-0051.test.ts`, `w2-account-registered-producer.test.ts`) use PGlite. W13-K reuses the real-PG pattern, never PGlite. |
| Auth census (non-test `.ts`; excluding `__tests__`, `*.test.ts`, `src/test/**`, `dist/`, `target/`, generated code) | **Raw grep** (case-insensitive literal, comments included): `x-service-auth` 16 files, `service_role`/`SERVICE_ROLE` 5, `x-user-id` 3. **Comment-only hits** are among them: `x-service-auth` in `src/lib/resnapshot-inputs.ts:47`, `packages/contracts/src/progress.ts:284`, `packages/contracts/src/ai-coach-orchestration.ts`, `services/exams-api/src/routes/internal-exams.ts:5` (at least 4); all three `x-user-id` files are non-uses: two comments (`services/progress-api/src/routes/internal.ts:245`, `services/read-api/src/sources/http-source-client.ts:9`) and one `PROTECTED_REQUEST_HEADERS` denylist entry (`services/ai-api/src/sources/owner-http.ts:37`). **There is zero runtime plain `x-user-id` use.** The real service-auth surface goes through helpers: `SERVICE_AUTH_HEADER` (`packages/service-core/src/service-auth.ts:14`), `createServiceAuthHeaders`, `requireServiceAuth`, `createServiceAuthPolicy`, `authenticateServiceCaller`, `hasValidServiceAuth` and Core's `createCoreServiceAuthHeaders` (`src/lib/api-edge/service-credentials.ts:8`); **34** non-test files reference one of them (e.g. `src/lib/api-edge/content-client.ts`), most with no literal. `service_role` on runtime paths: `src/lib/supabase/admin.ts` (imported only by `src/application/account.ts`) and `src/lib/env.ts`; the other three are redaction lists (`packages/service-core/src/logging.ts`, `src/lib/migration/audit/redaction.ts`) and a fixture script. **userId-param delegation** (an explicit `userId` supplied by a trusted service under service auth, e.g. `InternalBatchTaskQuestionCountRequest`, `packages/contracts/src/progress.ts:280-288`) is not inventoried anywhere yet. All counts are re-measured by W13-C (Gate 0 item 4). |
| Connection audit | `auditDbConnectionAccess` (`check-core-runtime-boundaries.ts:727`) already handles `process.env.X` (L782-785), `process.env["X"]` and dynamic `process.env[k]` (L787-803), `const { X } = process.env` incl. aliasing (L806-827) and assignment destructuring (L829-848); tests at `architecture-boundaries.test.ts` ~L1395-1425 (cases C–E). **Only injected env objects are invisible:** `env.EVENT_BACKBONE_DATABASE_URL` in `services/{analytics,exams,planner}-api/src/events/relay-config.ts:62`, `services/progress-api/src/events/relay-config.ts:63` and `services/read-api/src/config.ts:90` (W5-F23 lists read-api too); plus owned-path reads that stay clean: `services/read-api/src/config.ts:78` (`READ_API_DATABASE_URL`), `services/social-api/src/cli/moderator.ts:136` (`deps.env.SOCIAL_DATABASE_URL`), `src/db/pg-client.ts:12/24` (`env.DATABASE_URL`, `env.DATABASE_READ_URL`). `EVENT_BACKBONE_DATABASE_URL` is in **no** `dbConnectionOwnership` entry (L489-597) and not in `allServiceDbUrls` (L459-487); `checkEnvVar` (L731-743) would report `UNKNOWN_DB_ENV` for each of the 5 backbone reads. The pinned sorted identifier list is `architecture-boundaries.test.ts` L326-360. |
| Callee registry | `calleeRegistrySlots` is a **local `const`** inside the boundary check function (`check-core-runtime-boundaries.ts:1478`), not exported. `allServiceDbUrls` and `dbConnectionOwnership` are exported. |
| Cron | `vercel.json`: one nightly cron `0 22 * * *` → `/api/cron/nightly` → `src/application/cron.ts`. No §M31 dispatcher exists (WAVE11 C5, D-W11-1). |
| Tooling | No `scripts/w13`. There is no retirement, drop-plan or archive tooling. `scripts/w6`, `w7` and `w8` exist. |
| Wave 12 | Draft brief only (`C:/Projects/_tools/plans/WAVE12_EXECUTION_BRIEF.md`): SW10 = W12 R2 own window (8 agents with Go approval, 5 without, its Gate 0 item 6); W12-O holds the full Node governance registry (incl. root `package.json` and the closure-coupling `it`) in the W12 tail after W10-O (its §3.2); W12-G adds game-api inbound service-auth routes (its C4, D-W12-5) and migration `services/game-api/db/migrations/0003_realtime_ownership.sql` (D-W12-4); it reserves ledger §4J (its Gate 0 item 4). No Go code; the only Go file is the generated `contracts/generated/go/contracts.go`. |
| Cross-wave schedule | `CROSS_WAVE_SCHEDULE.md` stops at SW9 and records D-XW-1..3 only. D-XW-4 is recorded in `WAVE9_EXECUTION_BRIEF.md` §7 L-2 (working tree). Real execution has drifted from the SW table: W10-A2 (`6c41f8ca`) and W10-B (`be40b3c8`) are committed early, and W9 R2 was coded beside W7 R3 / W8 R1 (WAVE9 L-2). |
| Ledger | `DEFERRED_EXTERNAL_GATES.md` has §3, §4, §4A–§4D (Waves 0–6). The W7–W11 gates live only in each brief's §6 until their closures write §4E–§4I (D-XW-2: 4E W7, 4F W8, 4G W9, 4H W11, 4I W10). W12 reserves §4J; FINAL_PHASE D-FP-14 expects W13 = §4K. |
| Closures | Only WAVE2, 3, 5 and 6 `_CLOSURE.md` exist. W7 is not closed (W7-X, EV7, W7-G real run and W7-O pending). |

---

## 1. Corrections to the roadmap (this brief wins)

- **C1 (§M2.3 `domain_outbox` row, §M9.3 note):** "producerless" is false. Migration 0053 writes `account.registered` in the same transaction as the `auth.users` INSERT, and the W2 registration relay reads it. `domain_outbox` retires only after Account Lifecycle owns registration in production (`W2-EXT-STAGE6-CANARY`, §4.1–4.3) and the relay moves. It is **not** a W13 local item.
- **C2 (§M27 "no physical deletion — even locally"):** Core `0051_drop_legacy_extracted_tables.sql` dropped 27 tables before the rule was written. Read the rule as "no **further** physical deletion".
- **C3 (§M27 `daily_metrics, workbook_cards` row):** `daily_metrics` is already gone physically; only its Drizzle schema export and registry row remain. `workbook_cards` is live with no target owner (§M2.3 says "Content Delivery / Knowledge Engine (per content model)"). It is an **extraction** with an open target (`W13-HUM-WORKBOOK-TARGET`), not a removal.
- **C4 (§M27 missing rows):** each gets a row in `WAVE13_RETIREMENT_PLAN.md`.
  - Insights / `analytics-api`: SPLIT per §M5 L307. Insights is a capability, not a §FTA4 context, so no governance key is added.
  - Core AI orchestration fallback (`src/application/ai/**`, `src/lib/ai/**`), the ai-api `/v1/chat` duplicate, the progress and exams `ai-context` routes and DTOs, and the `koc/data.ts` re-point (D-W10-4, D-W10-17).
  - Drizzle exports of dropped tables (`ai-coach`, `daily-metrics`).
  - The `allowedLegacyFiles` legacy code and the Core dead social/settings code (`W11-OWN-10`).
  - The old `settings` columns and the `settings_refresh_schedule` compatibility window (WAVE11 §3.6, D-W11-1).
  - `social_notifications` → Notifications (`W11-OWN-1`).
  - The `/notlar` filesystem path (`W11-OWN-6`).
  - `write_rate_limits` → the Security capability (target owner TBD).
  - F-JSONB legacy string rows that already exist in production tables.
  - The Learning consumer-incident acknowledge path (WAVE7 L-4).
  - userId-param delegation under service auth (§M27 step 7 "plain userId"), inventoried by W13-C's report.
- **C5 (§M7 graph, W12 → W13):** Wave 13's local preparation reads and edits no W12 code territory, so its coding does not wait for W12 code. Its **closure status** does (D-W13-2), and its window placement and commit order are fixed against the W12 draft (D-W13-13, D-W13-14).
- **C6 (§M26.1):** "General Realtime Delivery (Node) exists, a Wave 11 capability" is false; it was not built (D-W11-7). Recorded by the W12 draft (its C1).
- **C7 (§M25 Notifications row, registry note):** "no dedicated service" is stale since W11-N. W11-O fixes it, and W13 only reports it (D-W13-6).
- **C8 (§M27 table "Direct cross-domain queries"):** "connection-audit test" assumes the audit sees every connection. Today it misses injected env objects (§0), so W13-RA's detector change is a prerequisite rather than "enforcement after".
- **C9 (§M27 "Old event schemas … schema registry rejects the old form"):** the contract registry is a build-time bundle (`contracts:check`). No runtime schema registry exists that could reject anything. Its design is TBD and belongs to the EXTERNAL row.
- **C10 (§M27, no exit gate):** the roadmap defines no local exit for Wave 13. The DEV_READY(13) exit list in §5 of this brief is **derived** from §M27, §M8.1 and §M44, not roadmap text.
- **C11 (process, not roadmap):** **D-XW-4** ("later waves code before the previous wave's evidence run; only commit order is kept") is recorded in `WAVE9_EXECUTION_BRIEF.md` §7 L-2, not yet in `CROSS_WAVE_SCHEDULE.md`. The W12 draft's Gate 0 item 4 adds it there; W13 only **checks** it (Gate 0 item 3). D-XW-4 itself keeps commit order, so W13's early commits need their own recorded decision (D-W13-14).

---

## 2. Tech-lead decisions (Owner decisions closed with the recommended default)

- **D-W13-1 Local scope = §M27's permitted set plus non-retirement hygiene.** Wave 13 removes no route, adapter, role, credential, table, schema, map, cron entry or event schema, and adds no migration file in any runtime (Core `src/db/migrations/**`, `services/*/db/migrations/**`, `services/*/src/db/migrate.ts`, Spring `db/migration/**`). W13-G enforces this mechanically for W13 commits. F-JSONB writer fixes and F5 are **defect fixes**: they change how new rows are encoded and fix a script path, and they retire nothing. The one new `dbConnectionOwnership` entry (D-W13-15) **registers** an existing connection; it removes nothing.
- **D-W13-2 Wave 12 coupling.** W13 code holds no W12 file. **DEV_READY(13) = PASS** needs DEV_READY(7)…(11) PASS **and** one of two things for Wave 12: DEV_READY(12) PASS, or a recorded Owner deferral of the Go context under §M44 ("explicitly deferred with a documented contract"; `W13-HUM-W12-STATUS`). Without either, the closure is **PARTIAL** with that reason. The delegated authority does **not** defer Wave 12. W13-O commits after W12-O in every path (docs registry order, §3.2).
- **D-W13-3 Nothing in the legacy-code family is deleted locally, and its import edges are ratcheted, not claimed unreachable.** This covers the `allowedLegacyFiles`, the Core dead social/settings code, and the Drizzle exports `ai-coach` and `daily-metrics`. D-W10-17 is a recorded decision of another wave ("nothing retired until `W10-EXT-CUTOVER` / Wave 13"), and §M27 lists "legacy domain write paths" by context state. The plan inventories them with their importer graph. W13-C pins today's runtime import edges into the allow-listed files (file → imported names, value or type-only) as a baseline; a **new** edge or a newly imported value name fails, an edge that disappears passes and is reported. `src/db/` is excluded (live Core DB module). Removing them is `W13-HUM-DEAD-CODE`: the Owner may rule it hygiene, and it then becomes a one-slice follow-up.
- **D-W13-4 Ratchet, not report-only, for the auth surface.** A new occurrence outside the baseline fails `vitest`: a non-comment string literal `x-service-auth`, `service_role`/`SERVICE_ROLE` or `x-user-id`, **or** a reference to one of the service-auth helper symbols (§4 W13-C). Existing occurrences are never touched. This is non-destructive: no code is removed and no behaviour changes. It is the earliest form of the §M27 step-8 CI enforcement. The userId-param delegation inventory is **report-only** in v1 (static detection of "explicit userId under service auth" is heuristic; a ratchet on it would invent precision). The baseline is a new **W13 retirement registry** file (§3.2). It is measured after W12-G's commit in both paths (§3.4), so W12 needs no baseline edit; a later slice of any wave that adds a legitimate caller updates it in its own registration commit, with a reason and a §M27 row id.
- **D-W13-5 Dry-run tools run only against local scratch databases.** Each tool refuses unless (a) the host is exactly `localhost`, `127.0.0.1` or `[::1]` **and** (b) the database name starts with `w13_scratch_`. The connection URL comes **only** from a `--admin-url` CLI argument or `W13_LIVE_PG_URL`; never from an env name ending in `DATABASE_URL` (`scripts/` is scanned by the DB audit, `getDbAuditFiles` L887-901). It connects with `BEGIN TRANSACTION READ ONLY`. SQL that would change anything is rendered as text by a module that has **no DB import**. No tool has an execute mode.
- **D-W13-6 W13 writes no `currentAuthority`, `notes` or `migrationState` value.** Each row belongs to its wave's O slice, enforced by that slice's extension of the existing closure-coupling `it` (architecture-boundaries.test.ts:207). W13 does not duplicate that `it`. W13-G **checks** only W13-specific invariants (every context `LEGACY_AUTHORITY`, `daily_metrics` removable, `domain_outbox` `ACTIVE_RESIDUAL`), and its `--report` lists any §0 stale string still present (field named) as `ROUTE_TO_OWNING_O`, never a W13 FAIL.
- **D-W13-7 F-JSONB: fix new writes, rely on the existing tolerant readers, do not rewrite stored rows.** Rewriting existing string-scalar rows is production data work (`W13-EXT-JSONB-LEGACY-ROWS`). Locally, each writer moves to the W7-T pattern (`tx.json(...)` / `sql.json(...)`, as in `bec98938`'s `progress-outbox-writer.ts` and `postgres-event-backbone.ts`). No reader is edited: all four already accept a jsonb string (§0). `envelope_hash = canonicalHash(event)` is untouched; if any pinned hash or published byte stream would change, the slice stops (§4 W13-J).
- **D-W13-8 Core KE: probe first.** W13-K first proves on live PG17 what `jsonb_typeof(payload)` and `jsonb_typeof(envelope)` are for a row written by `ke-authoring-facts.ts`. If both are `object`, K closes as "no defect" and keeps the probe as a pin. If either is `string`, the conditional **K-fix** changes the writer **only** if `ke-authoring-relay.ts` and every reader of `ke_authoring_fact.envelope` accept both forms, or can be made to inside K-fix's file set. K-fix then needs the W5-I e2e (KE Maven classpath) and the named W6 publication suites in its gate. Otherwise it records `W13-F-KE-JSONB` and changes nothing. The probe runs early (a rider, §3.4) so the R1 gate's Maven need is known before R1 starts.
- **D-W13-9 F5 disposition: point both scripts at the emitted file.** `content:start` → `node services/content-api/dist/services/content-api/src/index.js`, and the workspace `start` → `node dist/services/content-api/src/index.js`, identical to the Dockerfile `CMD`. The outside-image `@kpss/*` resolution and the stale CA `main` (L6) are **recorded as `W13-F-F5-OUTSIDE-IMAGE`, not fixed**; F5 is therefore only half closed and E7 is PARTIAL (§5). The other `*:start` scripts are listed in a report, not changed.
- **D-W13-10 W6 answer-key findings F1–F4 are not Wave 13 work.** They are security hardening of serving paths (content-api `internal-game`, cog01, `game_sessions.items`), not legacy retirement. They are recorded under `W13-HUM-ANSWER-KEY` with the recommendation to give them to Wave 12 (game/Go owns `game_sessions`) or a dedicated hardening slice. W13 does not touch them.
- **D-W13-11 No new governance key.** Insights has no §FTA4 context (C4). `game-api` has no `domainDefinitions` entry (WAVE11 C10). Both are recorded in the plan and not added to the registry. (D-W13-15 adds a **connection-ownership** entry, not a governance key.)
- **D-W13-12 Deferred-gate letter: §4K, reserved now.** The W12 draft reserves §4J and FINAL_PHASE D-FP-14 expects W13 = §4K. W13-P and W13-O cite §4K from the start and do not wait for W12-O. If Wave 12 ends up writing no section, §4J stays unused (no renumbering); recorded in §7.
- **D-W13-13 Window placement (replaces "R1 overlaps SW9").** SW9 has no free W13 slot (W9 R3 + W10 R3 = 8, then W10-G and the W9-O/W10-O closure agent take the freed slots). SW10 is Wave 12's own window. Placement:
  - **R0 (now):** the lead writes W13-P (docs only, no agent slot). Optional early **riders** (DK, C1, J1; §3.4) run only in a slot the lead confirms free in the real schedule; none is pre-claimed.
  - **Path B** (`W12-HUM-GO` and `W12-HUM-GO-DEPS` not both approved when SW10 starts, so SW10 runs 5 W12 agents, W12 Gate 0 item 6): W13's 3 core agents **RA, J, CG** take SW10's 3 free slots. Riders not yet done go to SW11.
  - **Path A** (Go approved, SW10 = 8 W12 agents): W13 R1 = **SW11**, starting when SW10's coders finish, author-only while SW10's gate, commits, EV12, W12-V real run and W12 final gates use the mirror.
  - The lead records the path in §7 before SW10 starts, and adds the SW10 (path B riders) or SW11 (path A) row to `CROSS_WAVE_SCHEDULE.md` (Gate 0 item 3).
- **D-W13-14 Commit order: an explicit, narrow exception to §M7's W12 → W13 order.** D-XW-4 keeps commit order, so it alone does not allow W13 commits before W12 commits. Lead decision: a W13 slice that is **file-disjoint** from every W12 slice (W13 §3.5 vs W12 draft §3.5) and from every open W7–W11 slice may commit before later-wave or W12 commits, **outside** every wave's `[evidenceCommit, O-commit]` interval and after its host window's mirror gate. Precedent: CROSS_WAVE SW1 committed W11-C/W11-G before Waves 7–10. Justification: C5 (W13 local preparation reads no W12 code). The registry agent's holder order with W12-O is fixed per path (§3.2). The **closure** order is kept: W13-O after W12-O (or the recorded W12 deferral).
- **D-W13-15 Register `EVENT_BACKBONE_DATABASE_URL` (pre-authorized inside W13-RA's registry hunk).** New `dbConnectionOwnership` entry `ownerKey: "node-event-backbone"` (label "Node event backbone database (M9.3, `event_backbone.messages`)"), `envVars: ["EVENT_BACKBONE_DATABASE_URL"]`, `allowedPathPrefixes` = the 5 exact files that read it (`services/{analytics,exams,planner,progress}-api/src/events/relay-config.ts`, `services/read-api/src/config.ts`), with a comment citing W5-F23 / W6-F15 and this decision; and `"EVENT_BACKBONE_DATABASE_URL"` appended to `allServiceDbUrls` (as `PLATFORM_EVENT_BACKBONE_DATABASE_URL` is). The pinned sorted identifier list (architecture-boundaries.test.ts L340-360) gains exactly that one identifier. Check 2 (`ENV_FALLBACK`, L1196-1210) matches only `process.env.X` literals; at 5781e903 no service file contains `process.env.EVENT_BACKBONE_DATABASE_URL`, so no carve-out is needed. If Gate 0's re-grep finds one in an owner file, RA applies the W7-T carve-out pattern (L1202-1206) to check 2 and its test mirror (architecture-boundaries.test.ts L590-596, L893-903) for this variable, in the same hunk. This is **not** a `migrationGovernance`, `residualCoreTables` or `allowedLegacyFiles` value. Registering a `services/read-api/` path in the registry edits no read-api file.

**Owner and human actions (not closed by delegation; the closure lists them):**

| Id | Decision needed | Default while open |
|---|---|---|
| `W13-HUM-W12-STATUS` | Plan Wave 12, or formally defer the Go context (§M44) | DEV_READY(13) stays PARTIAL (D-W13-2) |
| `W13-HUM-DEAD-CODE` | Is deleting the unreachable Core write paths and the Drizzle exports of dropped tables hygiene (local) or retirement (EXTERNAL)? | Kept; import edges ratcheted (D-W13-3) |
| `W13-HUM-ANSWER-KEY` | Which wave owns W6 F1–F4 | Not fixed (D-W13-10) |
| `W13-HUM-WORKBOOK-TARGET` | `workbook_cards` target: Content Delivery or Knowledge Engine | Stays Core-resident |
| `W13-HUM-RATE-LIMIT-OWNER` | `write_rate_limits` target capability owner | Stays Core-resident |
| `W13-HUM-DISPATCHER-OWNER` | Who builds the §M31 dispatcher (D5) | Nightly cron stays |
| `W13-HUM-RETIREMENT-OWNERS` | Retirement owners for exams-api (§M4.12, W9) and the planner-api adapter | TBD in the plan |
| Inherited, unchanged | `W3-OWN-2` (topic→concept map, needs real concepts); `W11-HUM-C7`; `W8-HUM-PROGRAM-CYCLE`; `W8-HUM-SEALED-DAY-POLICY`; W5-F22 `ke_role` Governance RFC; W5-F21 Java validator port; `W10-HUM-*`; `W12-HUM-GO`, `W12-HUM-GO-DEPS`, `W12-HUM-SCOPE` (they decide path A/B) | As recorded by their waves |

---

## 3. Order, dependencies, windows, ownership

### 3.1 Gate 0 (before W13's first non-doc commit; the lead records each result in §7)

1. This brief is committed by the lead (docs only) to `docs/architecture/WAVE13_EXECUTION_BRIEF.md`. The W13 base HEAD is recorded in §7, and every `file:line` here is re-anchored at that HEAD (section headings are authoritative).
2. **Commit-order preconditions** (per slice, D-W13-14):
   - **RA, CG and K-fix:** Wave 7 closed (W7-X, EV7, W7-G real run, **W7-O**), and W8-O, W9-O, W10-O and W11-O committed, each with its final gates and independent QA done (DEV_READY(7)…(11) recorded or their PARTIAL reasons recorded). W7-O owns the `learning` note the invariants and the plan read.
   - **J2** after W8-O (W8 owns planner-api until then); **J3** after W9-O (exams-api).
   - **Riders (DK, C1, J1)** may commit earlier under D-W13-14.
   - **Every** W13 non-doc commit lands outside every wave's `[evidenceCommit, O-commit]` interval (W7-G's stale rule), including Wave 12's `[EV12 evidenceCommit, W12-O]` on path A.
3. **Cross-wave records (check, not a second edit):** confirm `CROSS_WAVE_SCHEDULE.md` "Lead decisions recorded" carries D-XW-4 (added by the W12 draft's Gate 0 item 4; already in WAVE9 §7 L-2). If W13 starts before that edit, the lead adds the one line and W12 then only checks it. The lead **adds** D-W13-14 and the W13 row (path B: "SW10 + 3 W13 riders RA, J, CG"; path A: "SW11 = W13 R1") after W12's SW10 row exists.
4. **Census baseline timing:** CG measures the baseline at a HEAD that holds every known service-auth editor: W8-B (SW6, `PLANNER_BASELINE_ONLY_CALLER_IDS`), W9-B (SW8), W10-H (SW9) in `packages/service-core/src/service-auth.ts`, and **W12-G's** new game-api inbound routes (SW10, W12 C4 / D-W12-5). In both paths CG's commit follows W12-G's commit (§3.4), so W12 needs no baseline edit.
5. The F-JSONB targets are re-grepped after W8-O and W9-O (a W8 or W9 slice may already have fixed one). Each still-open writer stays in W13-J. A fixed one is recorded and dropped.
6. **Hash check (D-W13-7):** confirm at the base HEAD that each `postgres-event-backbone.ts` still computes `canonicalHash(event)` into `envelope_hash` and that the four `parseEnvelope` readers are still tolerant. If either changed, J's scope is re-derived before J starts.
7. **Live PG17:** Docker Desktop is up and local PG17 is reachable (54371 recipe) with an admin URL that may `CREATE DATABASE`. Every W13 live-PG file reads `W13_LIVE_PG_REQUIRED` and `W13_LIVE_PG_URL`. With `REQUIRED=1`, a missing URL or unreachable server **fails** in `beforeAll`. Each file creates and drops its own `w13_scratch_*` database(s). Files run one at a time, never during a mirror gate or EV. PGlite is never used for a W13 assertion.
8. **Wave 12 companion amendments present** (§3.2a): the W12 brief, as committed, carries the holder order and the SW10 path-B slots. The lead records `W12-HUM-GO`/`GO-DEPS` status and the resulting path (D-W13-13) before SW10 starts.
9. Ledger letters: the letters actually used by the W7–W11 closures are recorded; W13 cites §4K (D-W13-12). Until a section exists, cite "WAVEn brief §6".
10. **Detector inputs (RA):** grep for a `getEnv("…DATABASE_URL")`-style helper (none found at 5781e903); grep for `process.env.EVENT_BACKBONE_DATABASE_URL` in `services/**` (none at 5781e903; decides the D-W13-15 carve-out); list every injected-env hit the new detector will see (the 9 in §0) and confirm none is a new cross-context read.
11. **K probe result** recorded (from the DK rider, or from R1 if no rider slot freed): it decides whether R1 needs K-fix, Maven and the W6 publication suites.

### 3.2 Shared registry files (mutex per file; edited only in the holder's registration commit)

- **Node governance registry** (`scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, root `package.json`): W13 holder is **W13-RA only** (the merged A+H agent). Its hunks are:
  - the `auditDbConnectionAccess` detector;
  - the one D-W13-15 ownership entry plus its `allServiceDbUrls` line, and the check-2 carve-out only if Gate 0 item 10 requires it;
  - in the architecture test: the identifier list (+1) and one detector assertion;
  - the root `content:start` line.

  No `migrationGovernance`, `residualCoreTables`, `allowedLegacyFiles` or `calleeRegistrySlots` value changes (D-W13-3, D-W13-6; D reads `calleeRegistrySlots` from source text, §4 W13-DK). **Holder order (fixed):** W10-O (last SW9 holder) → **path B:** W13-RA (commits after W12's SW10 commits, before EV12) → W12-O (W12 tail) | **path A:** W12-O (W12 tail) → W13-RA (commits after W12-O). Two waves never hold the file in the same interval; RA authors its hunk as a patch while W12-O holds it on path A and applies it after W12-O's commit.
  - `package-lock.json`, `docker-compose.services.yml`, `scripts/migrate-service-db.ts` and `src/lib/migration/contexts.ts`: **untouched**.
- **W13 retirement registry (new):**
  - `scripts/w13/auth-census.baseline.json`: CG creates it (C1 commits only synthetic-baseline tests);
  - `scripts/w13/legacy-import-edges.baseline.json`: C1 creates it (D-W13-3).

  After their creating commits, any slice of any wave that adds an occurrence or an edge updates the file in **its own** registration commit, with `reason` and `m27Row`. Within W13 the per-file holder is the creating slice only.
- **Docs registry:**
  - `MIGRATION_ROADMAP.md`: W13-O only, after W12-O or after the Owner deferral. It adds notes to §M2.3, §M9.3, §M27 and §M44 (C1–C11) and a §M27 closure line.
  - `DEFERRED_EXTERNAL_GATES.md`: W13-O only, §4K (D-W13-12), after W12-O's §4J.
  - `docs/architecture/WAVE13_RETIREMENT_PLAN.md`: the lead (W13-P, new).
  - `CROSS_WAVE_SCHEDULE.md` and this brief's §7: lead only.
- **Untouched by Wave 13:**
  - the contract registry;
  - the Spring registry and every `.java`, `pom.xml` and Flyway file;
  - the Core migration journal (`src/db/migrations/meta/_journal.json`);
  - every service `migrate.ts`;
  - `packages/service-core/**`;
  - `services/read-api/**` (the D-W13-15 path string lives in the registry, not in read-api);
  - `services/content-api/src/**`;
  - `packages/study-content/**`;
  - every file owned by an open W8–W12 slice.

### 3.2a Companion amendments the W12 draft needs (the lead applies them when committing the W12 brief; W13 Gate 0 item 8 checks them)

1. W12 §3.2 "Node governance registry": add the W13-RA holder step per path (W10-O → W13-RA → W12-O on path B; W10-O → W12-O → W13-RA on path A).
2. W12 §3.4 R2 row and the concurrency table: "Without Go approval: 5 W12 agents (G, H, F, L, V) + 3 W13 agents (RA, J, CG) = 8; with Go: 8 W12 agents, W13 R1 = SW11". SW10 is "Wave 12 only" only on path A.
3. W12 Gate 0 item 4 stays the single place that writes D-XW-4 into `CROSS_WAVE_SCHEDULE.md`; it reserves §4J, and W13 reserves §4K.
4. Path B only: W12's EV12 shares its `evidenceCommit` with EV13 (D-W13-16), so W12's live-PG lane (W12-H, 1 file) and W13's live files queue one at a time in the combined EV.
5. No W12 edit is needed for `scripts/w13/auth-census.baseline.json` (CG measures after W12-G, Gate 0 item 4). The W12 brief notes that a **post-CG** W12 change adding a service-auth caller updates it.

### 3.3 Dependency graph

```
G0 (brief committed) ── W13-P (retirement plan, lead, docs only; commits FIRST, before any W13 code) ── now
riders, only in a lead-confirmed free slot (else they join R1):
  ├─ W13-DK  (D tools + shared live-PG helper [first sub-commit] + K probe)         ← P (row ids for the checklist)
  ├─ W13-C1  (census + edge-ratchet tooling, fixtures, synthetic-baseline tests,
  │           legacy-import-edges baseline)                                         ← P (m27Row ids)
  └─ W13-J1  (analytics-api writer, 2 lines; own local live-PG helper copy)
R1 core (path B: SW10's 3 free slots | path A: SW11):
  ├─ W13-RA  (connection-audit detector + D-W13-15 entry; F5 scripts; W5-F24 restructure)  ← W10-O; holder order §3.2
  ├─ W13-J   (J2 planner → J3 exams)                                                  ← J2 after W8-O, J3 after W9-O
  └─ W13-CG  (census baseline after W12-G's commit; readiness gate + collector)      ← P, C1, DK, RA, J (test names)
  └─ [only if the K probe shows a string] W13-K-fix                                  ← DK probe, RA (e2e restructure)
R1 gate → commits (P already in) → DK → C1 → J1 → RA → J2 → J3 → [K-fix] → CG
  path B: … → shared evidenceCommit → EV12 + EV13 (one combined job) → W12-V real → W13-G real → W12-O → W13-O → final gates + QA
  path A: W12-O committed → RA (applies its patch) → … → EV13 → W13-G real → W13-O → final gates + QA          tail
```

**Edges and seams (bound by the lead's R1 gate on the combined tree):**
- **P → C, P → G:** C test 5 (every `m27Row` exists in the plan) and G test 4 (the real plan parses) need P at their own commit, so P commits first.
- **DK helper → DK probe:** the probe imports `src/test/w13-support/w13-live-pg.ts`, which is DK's first sub-commit. J does **not** import it (below).
- **RA → K-fix:** K-fix is verified by running `w5-ke-shadow-e2e.test.ts`, which RA restructures. A red RA blocks K-fix's evidence, so K-fix moves with RA.
- **G's collector names:**
  - C's and C1's test files;
  - `src/test/w13-db-connection-audit.test.ts` (RA);
  - D's unit and live files;
  - the J live files `services/{analytics,planner,exams}-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts`;
  - K's probe `src/test/w13-ke-fact-jsonb-probe.live-pg.test.ts`;
  - RA's `w13-start-script-paths.test.ts` and `w13-ke-e2e-required-mode.test.ts`.

  G codes against the working-tree names and P's working-tree row format.
- **File-disjoint pairs:** RA and C are file-disjoint. RA's detector can surface new violations; C's census never reads them.

### 3.4 Run windows (≤ 3; 2 planned in either path)

**Real schedule anchor (2026-11-20, HEAD 5781e903):** the CROSS_WAVE_SCHEDULE draft rows SW5–SW9 still hold, with this drift:
- W10-A2 and W10-B are committed early, and their 2 SW6 slots go to W12-C/S (W12 draft §3.4).
- W9 R2 was coded beside W7 R3 / W8 R1 (WAVE9 L-2).
- The SW8 reserve slot goes to the W10 park re-apply (CROSS_WAVE conflict 8).
- SW9 is full: 8 coders, then W10-G and the W9-O/W10-O closure agent take the freed slots.

So no W13 coding slot is pre-claimed before SW10.

| W13 slot | Host / timing | Agents | Commit order | Why not earlier |
|---|---|---|---|---|
| **R0** | Now | **W13-P by the lead** (docs only; no slot) | Commits first, any time (docs are masked by every wave's identity check) | — |
| **R0 riders** (optional) | Any slot the lead confirms free in the real schedule (none is pre-claimed). While a host gate or EV runs on the mirror: author and read only, no live-PG lane, no Maven, no full vitest | **DK, C1, J1** | After their host window's gate, D-W13-14 (outside every evidence interval): DK (helper, then tools + probe) → C1 → J1 | They hold no registry file and no W7–W12 file. A rider with no slot joins R1 |
| **R1, path B** | **SW10**, beside 5 W12 agents. Author-only while SW9's heavy steps use the mirror (W12 draft §3.4 R2 rule) | **RA, J, CG** = 3 (W12 total 5 + 3 = 8) | SW10 combined mirror gate (W12 TS half + W13 TS half + live files one at a time) → W12 commits (G → H → F → L → V) → **RA → J2 → J3 → CG** → shared evidenceCommit | RA needs W10-O; J2/J3 need W8-O/W9-O; CG's baseline needs W12-G's commit |
| **R1, path A** | **SW11**: starts when SW10's coders finish. Author-only during SW10's gate, commits, EV12, W12-V real run and W12 final gates. The **R1 gate** runs in the mirror gap after the W12-V real run, while W12-O authors (docs/strings in the checkout) | **RA, J, CG** + riders not done (DK, C1, J1) + K-fix if needed (≤ 8) | R1 gate → W12-O commit → RA (applies its patch) → DK → C1 → J1 → J2 → J3 → K-fix → CG (outside `[EV12, W12-O]`) | Wave 12 holds SW10 and the governance registry until W12-O |
| **Tail** | Path B: after the shared EV. Path A: after R1's commits | W13-O (+ any spilled slice) | Path B: EV12 + EV13 (one job) → W12-V real → **W13-G real** → W12-O → **W13-O**. Path A: porcelain clean outside `docs/**` → **EV13** → W13-G real → **W13-O**. Then final gates + independent QA | W13's evidence follows its last code commit; W13-O follows W12-O (D-W13-2) |
| *(R2, unplanned)* | Only if the triage → fix → verify chain cannot close a red slice inside the R1 re-gate | the red slice + its fix and verify agents | Recorded in §7 with the patch path | — |

**Explicit concurrency with Waves 7–12:**

| Host window | Wave 13 |
|---|---|
| SW5–SW8 (W7 R3/EV7/EV11, W8 R1–R2/EV8, W9 R2) | **Docs:** W13-P by the lead. Riders only in a slot the lead confirms free. Untracked rider files never enter the mirror, which is filtered to HEAD plus the slices under test (D-XW-1). |
| SW9 (W9 R3 + W10 R3, then W10-G, W9-O/W10-O; EV9/EV10) | **No W13 agent** (cap reached by W9/W10). |
| SW10 (W12 R2) | **Path B:** RA, J, CG beside 5 W12 agents (cap 8). **Path A:** none; SW11 agents may start authoring when SW10's coders finish. |
| SW10 heavy steps / W12 tail (SW10 gate, EV12, W12-V real, W12-O, W12 final gates) | **Path B:** W13 is inside them (shared gate and EV). **Path A:** SW11 authoring only. No W13 live-PG run, Maven or full vitest while the mirror is busy. No W13 commit inside `[EV12 evidenceCommit, W12-O]`. |
| Final Phase (FW1) | FINAL_PHASE G0-1 reads W13 §3.5. FW1 coding may overlap the W13 gate/EV (D-XW-4); W13 commits precede every FP commit. |

**Live-PG lane (one serial resource across waves):**
- W13 has 5 live files: DK-tools, DK-probe, J1, J2, J3. Path B adds W12-H's game file to the same queue.
- None runs during a mirror gate or EV.
- J is split: J1 as an early rider, J2 → J3 in R1, each a two-line writer change, so J is not the critical path.
- The queue time is budgeted in the gate figures below. Per-file runtimes are TBD until measured; assume about 5 min each.

**Wall-clock (assumed; TBD until measured):**
- **Path B, added to W12's timeline:**
  - SW10 gate +25 min (W13 TS half + 4 live files serial);
  - commits +10;
  - the combined EV +15 (W13 targeted and live files);
  - W13-G real 10;
  - after W12-O: W13-O 15 + W13 final gates and QA 60.

  About **1.25 h after W12-O** (~2 h total added).
- **Path A:**
  - R1 coding 90 min, hidden under SW10's heavy steps;
  - R1 gate 60 (TS half + up to 5 live files serial; +45 to 60 if K-fix needs the KE Maven build and the W5-I e2e: WAVE7 L-7 measured 41 min for a 10-project reactor; a KE-only build is TBD);
  - after W12-O: commits 15, EV13 30, G real 10, O 15, final gates and QA 60.

  About **3 h after W12-O**.
- A red re-gate adds about 1 h.
- The shortcut that removes W13's wait for the W12 tail is an Owner deferral (`W13-HUM-W12-STATUS`). It lets W13 close against a recorded deferral instead of DEV_READY(12). It does not reorder commits already planned.

### 3.4a Execution adaptation

WAVE11 §3.4a applies, with these Wave 13 deltas:
- **Cap:** 8 agents per window across all waves (path B counts W12's 5).
- **Agent merges:**
  - A + H → **W13-RA** (both tiny governance-registry hunks behind W10-O; W6-ST combined-agent precedent);
  - D + K probe → **W13-DK** (same scratch-DB mechanics);
  - C split into **C1** (rider tooling) and **CG** (baseline + G).
- **Maven:** none, except K-fix **if** the probe shows a string. Its gate then adds:
  - the KE Maven verify that writes the KE classpath;
  - the W5-I e2e (`src/test/w5-ke-shadow-e2e.test.ts` with `W5_KE_SHADOW_E2E_REQUIRED=1`);
  - the W6 publication suites the probe step names (candidates: `src/test/w6-qb-publication-parity-revision.test.ts`, Spring `QuestionBankPublicationParityIT`, `PublicationRelayAppIT`; kept only if they read `ke_authoring_fact.envelope`, recorded in §7).

  The global cap is 2 concurrent Maven slots. If K-fix does not fit the R1 gate, it spills to the tail and E6 is PARTIAL.
- **TS half of every W13 gate:**
  - full `npx vitest run` with **`W13_LIVE_PG_URL` and `W13_LIVE_PG_REQUIRED` unset**, so the W13 live files skip there and never run in parallel;
  - `npm run test:boundaries`;
  - `npm run typecheck`;
  - lint on touched files;
  - then every W13 live-PG file **alone** with `W13_LIVE_PG_REQUIRED=1`, named in the output.
- **Collected-test check:** every W13 test lies under a vitest include root and never ends in `.integration.test.ts`.
- **Red slice:** the triage → fix → verify chain runs inside the window. If the slice is still red at the re-gate, the lead saves its changes as a patch outside the repository (scratchpad), removes them by path, re-gates and commits the rest. The slice resumes in the tail (WAVE11 D-W11-17 mechanics). Dependants move with it:
  - a spilled P moves C1, CG and DK's checklist;
  - a spilled DK helper moves the probe and K-fix;
  - a spilled RA moves K-fix;
  - a spilled C1 moves CG.
- **Never stash, revert or edit another agent's files.**

### 3.5 File ownership (outside the shared registry files)

Abbreviations: `AN = services/analytics-api`, `PL = services/planner-api`, `EX = services/exams-api`, `CA = services/content-api`.

| Slice | Owns exclusively |
|---|---|
| W13-P (lead) | `docs/architecture/WAVE13_RETIREMENT_PLAN.md` (new) |
| W13-DK | `src/test/w13-support/w13-live-pg.ts` (first sub-commit); `scripts/w13/{drop-plan,drop-plan-render,identity-map-archive,revocation-checklist,scratch-guard}.ts`; `src/test/w13-dry-run-tools.test.ts`; `src/test/w13-dry-run-tools.live-pg.test.ts`; `src/test/w13-ke-fact-jsonb-probe.live-pg.test.ts` |
| W13-C1 | `scripts/w13/{auth-census,auth-census-rules,legacy-import-edges}.ts`; `scripts/w13/legacy-import-edges.baseline.json` (W13 retirement registry); `src/test/w13-auth-census-tooling.test.ts`; `src/test/w13-legacy-import-edges.test.ts`; `src/test/w13-auth-census/**` (fixture trees) |
| W13-J1 / J | J1: `AN/src/events/{analytics-outbox-writer,postgres-event-backbone}.ts` (the L25 and L78 binds only) + `AN/src/__tests__/w13-jsonb-shape.live-pg.test.ts` + `AN/src/__tests__/support/w13-live-pg.ts`. J2: the same set under `PL/`. J3: the same under `EX/`. **The helper is a local copy per service** (precedent: game-api and notifications-api each carry their own `__tests__/support/platform-backbone-ddl.ts`; no service test imports root `src/test/**` today), so J does not depend on DK. No reader file is owned (all tolerant, §0). |
| W13-RA | the registry hunks of §3.2; `src/test/w13-db-connection-audit.test.ts`; `CA/package.json` (`start` line only); `src/test/w13-start-script-paths.test.ts`; `src/test/w5-ke-shadow-e2e.test.ts` (skip-structure restructure only; scenario and assertions unchanged); `src/test/w5-ke-shadow-e2e/required-mode.ts` (new; the existing `scenario.ts` and `spring-driver.ts` are untouched); `src/test/w13-ke-e2e-required-mode.test.ts` |
| W13-K-fix (conditional, D-W13-8) | `src/application/ke-authoring-facts.ts` (L1009-1010 binds only); `src/application/ke-authoring-relay.ts` (only if it is not tolerant of a string envelope); extends DK's probe file with tests 2–3 (hand-off after DK's commit) |
| W13-CG | `scripts/w13/auth-census.baseline.json` (W13 retirement registry); `src/test/w13-auth-census.test.ts`; `scripts/w13/{collect-evidence,retirement-readiness-gate,w13-path-allowlist}.ts`; `src/test/w13-retirement-readiness-gate.test.ts`; `src/test/w13-retirement-invariants.test.ts` |
| W13-O | `docs/architecture/WAVE13_CLOSURE.md` (new); the docs registry rows (§3.2) |

**No Wave 13 slice may touch:**
- any migration directory or runner (D-W13-1);
- `src/application/**` except K-fix's lines, and `src/db/**`, `src/actions/**` and `src/app/**`;
- `packages/{service-core,contracts,study-content}/**`;
- `services/{read-api,progress-api,ai-api,content-api/src,game-api,social-api,settings-api,notifications-api}/**`;
- any `migrationGovernance`, `residualCoreTables`, `allowedLegacyFiles` or `calleeRegistrySlots` value;
- `vercel.json`;
- `.env*`.

`scripts/w13/w13-path-allowlist.ts` holds exactly this table plus the §3.2 registry files, as the input of G check (b).

### 3.6 Rollback (local)

- **Tools:** W13 tools run only when invoked. Rollback = do not run them.
- **Ratchet tests and connection-audit detector:** rollback = a code revert of C1/CG or RA. All are test-time only. Reverting RA also removes the D-W13-15 entry; the detector then no longer sees the injected reads, so nothing turns red.
- **F-JSONB writers (not a flag):** rollback is a revert of J or K-fix. Rows written in object form stay readable by the old code, because every reader accepts both forms. Each J test proves this.
- **F5:** a script-path revert.
- **Nothing is dropped**, so no data rollback exists or is needed.

---

## 4. Slice specs

**Common gates for every slice:**
- targeted tests green and named in the output;
- `npm run typecheck`;
- lint on touched files;
- `npm run test:boundaries` when any `.ts` under `services/`, `scripts/`, `src/` or `packages/` changes;
- live-PG files run alone under `W13_LIVE_PG_REQUIRED=1` (a missing URL **fails**), never during a mirror gate or EV;
- existing tests of every touched service stay green **unmodified**, unless the slice spec names the edit;
- no W13 file executes DDL or DCL outside its own scratch-database setup and teardown.

### W13-P — Retirement plan (R0, lead, docs only; commits first)
- **Scope:** `WAVE13_RETIREMENT_PLAN.md` with one row per retirement target. The targets are the 14 §M27 rows and the C4 rows, with Core `domain_outbox` treated per C1. Each row has these fields, in this exact order:
  - `id` (`R-01`…);
  - target;
  - repo reality at base HEAD (`file:line`);
  - context(s) and their `migrationState`;
  - precondition gate ids;
  - §M27 flowchart steps 1–9 as they apply;
  - dry-run tool (if any);
  - owner (or TBD);
  - class (`LOCAL_DONE_IN_W13` / `EXTERNAL` / `HUMAN`);
  - enforcement after.

  The precondition gate ids are **literal** ids that exist in the ledger, a W7–W12 brief §6 or this brief's §6. **No wildcards.** Allowed:
  - `W2-EXT-STAGE6-CANARY`, `W4-EXT-DASHBOARD-CUTOVER`, `W6-EXT-KE-AUTHORITY-CUTOVER`;
  - `W7-EXT-CUTOVER`, `W7-EXT-WRITER-FENCE`;
  - `W8-EXT-CUTOVER`, `W8-EXT-RETIRE`, `W8-EXT-CRON-MOVE`;
  - `W9-EXT-CUTOVER`, `W9-EXT-RETIRE-EXAMS-API`;
  - `W10-EXT-CUTOVER`, `W11-EXT-CUTOVER`;
  - the service-identity ids `W6-EXT-SERVICE-IDENTITY`, `W7-EXT-SERVICE-IDENTITY`, `W8-EXT-SERVICE-IDENTITY`, `W9-EXT-SERVICE-IDENTITY`, `W10-EXT-SERVICE-IDENTITY` (no `W11-EXT-SERVICE-IDENTITY` exists at 5781e903; W12's is TBD);
  - `W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE`;
  - the `W13-EXT-*` ids of §6.

  The ledger section is cited as §4K (D-W13-12).

  A per-context section maps the §M27 flowchart (remove write routes → revoke write role, keep SELECT → `LEGACY_READ_ONLY` window → no adapter consumer for a window → topological drop, archive-then-drop maps → revoke migration credentials → remove `x-service-auth` / plain userId / `service_role` / `auth.users` FKs → CI enforcement → `LEGACY_RETIRED`) to concrete files, roles and tables for that context. Unknown values are TBD, never invented.
- **Tests:** none of its own. CG's census test 5 and G test 4 read it.
- **Exit:** every §M27 row and every C4 row is present. No row is class `LOCAL_DONE_IN_W13` unless a W13 slice delivers it (only the census, edge ratchet, audit, tools, J/K, F5 script half and F24 rows). Every `EXTERNAL` row cites at least one literal gate id.

### W13-DK — Dry-run retirement tools + Core KE jsonb probe (rider, else R1)
- **Sub-commit 1, `src/test/w13-support/w13-live-pg.ts`:**
  - reads `W13_LIVE_PG_REQUIRED` and `W13_LIVE_PG_URL`;
  - creates and drops `w13_scratch_<suffix>` databases;
  - fails in `beforeAll` under `REQUIRED=1`.
- **Tools (D-W13-5):**
  - `scratch-guard.ts` refuses (exit 2, before connecting) on a non-local host or a database name not starting with `w13_scratch_`. It opens `BEGIN TRANSACTION READ ONLY`. Its URL comes from `--admin-url` or `W13_LIVE_PG_URL` only.
  - `drop-plan.ts --tables a,b,…` reads `pg_constraint`, `pg_depend`, `pg_views` and `pg_trigger`. It emits the topological drop order (dependents first) and a SQL plan text, rendered by `drop-plan-render.ts`, which has no DB import.
    - **Tie-break** within one topological level: object kind (table before view), then the schema-qualified name ascending.
    - Triggers are listed with their table.
    - Output goes to stdout or `--out <path>`.
  - `identity-map-archive.ts --table <map> --clock <iso>` writes sorted NDJSON plus a manifest `{table, rowCount, sha256, exportedAt}`. A missing map exits 4 `MAP_ABSENT`; `legacy_topic_id → concept_id` does not exist yet (W3-OWN-2).
  - `revocation-checklist.ts` is pure. It imports the exported `allServiceDbUrls` and `dbConnectionOwnership`. It reads `calleeRegistrySlots` by parsing `scripts/check-core-runtime-boundaries.ts` with the TypeScript compiler API: it finds the unique `const calleeRegistrySlots = [ … ] as const` declaration and reads its string-tuple elements. It fails closed (exit 5 `REGISTRY_SHAPE`) on zero or more than one match, or a non-literal element. The registry file is not edited. It emits a markdown checklist per context: env names, roles, callee registry slots, and the precondition ids from W13-P.
- **K probe (D-W13-8, step 1):**
  - builds a scratch Core DB on live PG17 with `applyCoreMigrations` and `supabaseStubs` from `src/test/__tests__/cross-runtime/core-db.ts` (imported read-only);
  - sets `process.env.DATABASE_URL` to that DB **before** dynamically importing `@/db/client` and the KE wiring (the `w5-ke-shadow-e2e.test.ts` L130-135 pattern), and restores it in `afterAll`;
  - writes one fact through the real `ke-authoring-facts.ts` path;
  - reads `jsonb_typeof(payload)` and `jsonb_typeof(envelope)`;
  - checks whether `ke-authoring-relay.ts` drains a string-scalar envelope row (a fact inserted as `to_jsonb($1::text)`) or refuses it, and records the answer.
- **Tests:**
  - `w13-dry-run-tools.test.ts` (unit):
    1. The guard rejects `db.example.com`, `10.0.0.5` and `w13x_foo`, with exit 2 and no connection attempt (a spy on the client factory).
    2. Static: no file under `scripts/w13/` contains `.unsafe(`, and no file other than `drop-plan-render.ts` contains `DROP `, `REVOKE `, `ALTER `, `TRUNCATE ` or `DELETE FROM` in a string; `drop-plan-render.ts` imports nothing from `postgres`, `pg` or `drizzle-orm`; no `scripts/w13/` file names an identifier ending in `DATABASE_URL`.
    3. The checklist lists every `allServiceDbUrls` entry and every `dbConnectionOwnership` env var exactly once, and every `calleeRegistrySlots` row (≥ 8 at 5781e903). A synthetic source with the const renamed exits 5.
    4. With `process.env.PROGRESS_DATABASE_URL = "postgres://u:SECRET@h/d"`, the checklist output does not contain `SECRET`.
    5. Two runs give identical output.
  - `w13-dry-run-tools.live-pg.test.ts`:
    1. On a scratch schema A←B←C (FKs), with a view on B and a trigger on C, the plan order is `C, view(B), B, A`: level 0 = {C, view(B)}, tables first; then B; then A.
    2. A FK cycle exits 3 `CYCLE`.
    3. After the tools run, a catalog fingerprint (sha256 over `pg_class` and `pg_constraint` rows for the schema) and the per-table row counts are unchanged.
    4. An INSERT issued through the tool's own session fails with the read-only-transaction error.
    5. An archive of a fixture map built from the real `legacy_ke_artifact_map` DDL (Flyway `V016__provision_knowledge_engine.sql`; columns copied, file cited in the fixture header) with 3 rows gives 3 NDJSON lines, a stable sha256 across two runs, and an unchanged source table.
  - `w13-ke-fact-jsonb-probe.live-pg.test.ts` test 1 asserts the observed types and the relay's string-row behaviour, so it is a pin either way.
- **Exit:** all three files green, each live file run alone. The probe result is recorded in §7 (Gate 0 item 11).

### W13-C1 — Census and edge-ratchet tooling (rider, else R1)
- **Scope:**
  - `auth-census.ts --json` walks non-test `.ts` under `services/`, `src/`, `packages/` and `scripts/`. It **excludes** `__tests__/`, `*.test.ts`, `src/test/**`, `scripts/w13/**` (its own rules and tools), `dist/`, `target/`, `node_modules/`, `contracts/generated/**` and `packages/contracts/src/generated/**`. It parses each file with the TypeScript compiler API.
  - **Rules:**
    - `LIT_SERVICE_AUTH`: a string or template literal equal to `x-service-auth`, case-insensitive;
    - `LIT_SERVICE_ROLE`: a string literal or identifier `service_role` / `SERVICE_ROLE`;
    - `LIT_USER_ID`: a string literal equal to `x-user-id`, case-insensitive;
    - `SYM_SERVICE_AUTH`: an identifier reference (import specifier or use) to `SERVICE_AUTH_HEADER`, `SERVICE_CALLER_HEADER`, `createServiceAuthHeaders`, `createCoreServiceAuthHeaders`, `requireServiceAuth`, `authenticateServiceCaller`, `hasValidServiceAuth` or `createServiceAuthPolicy`, outside their defining modules.
  - Comments never count. The tool reports per rule a sorted `{file, count}` list.
  - **Report-only rule `RPT_USERID_DELEGATION`:** files that match `SYM_SERVICE_AUTH` **and** declare or accept a request shape with a `userId` property (interface or type members, zod object keys). It is listed in the JSON under `report`, never ratcheted.
  - Baseline entry shape: one entry per `(rule, file)` with `count`, a non-empty `reason`, an `m27Row` (a W13-P id) and a `class`: `RUNTIME`, `AUTH_LIBRARY` (the defining modules), `REDACTION_LIST` (log, audit and header denylists), `GOVERNANCE_TOOLING` (`scripts/check-*.ts`), `FIXTURE` or `PRIVILEGED_CANDIDATE`.
  - `legacy-import-edges.ts` statically walks the import graph from the runtime entry points (Next app routes, server actions, every `services/*/src/index.ts`). It records each edge into an `allowedLegacyFiles` path **except `src/db/`**, as `{from, to, names[], typeOnly}`.
  - `legacy-import-edges.baseline.json` is measured at C1's HEAD. It includes today's edges (`src/actions/tasks.ts` → `task-schemas.ts`, `src/actions/study-sessions.ts` → `study-sessions.ts`, the `src/actions/social/*` → `src/application/social/*` edges).
- **Tests:**
  - `w13-auth-census-tooling.test.ts` (synthetic baselines only):
    1. A planted fixture file with one `x-user-id` literal fails and names the file and rule.
    2. A fixture caller that uses `createServiceAuthHeaders` with **no** literal fails `SYM_SERVICE_AUTH`.
    3. A comment-only `x-service-auth` is not counted.
    4. Raising one count fails. Removing a file passes and prints `SHRINK <rule> <file>`. The baseline is never rewritten by a test.
    5. A file under `dist/`, `__tests__/` or `scripts/w13/` is not counted.
    6. Two runs give byte-identical JSON.
  - `w13-legacy-import-edges.test.ts`:
    1. The current edges equal the baseline.
    2. A fixture edge from a runtime route to `src/application/sr.ts` fails `NEW_LEGACY_EDGE`.
    3. A new value name on an existing edge fails.
    4. A removed edge passes and prints `SHRINK`.
    5. `src/db/` is never reported.
- **Exit:** both green at C1's HEAD; the edge baseline is committed.

### W13-RA — Registry agent: connection-audit detector, D-W13-15 entry, F5, W5-F24 (R1)
- **Detector scope:** extend `auditDbConnectionAccess` to the **new** forms only:
  - property access `X.Y` where the object expression's last name segment is `env` or ends in `Env` (`env.X`, `deps.env.X`, `configEnv.X`);
  - element access with a literal key on the same objects (`env["X"]`);
  - destructuring from such an object (`const { X } = env`).

  The existing `process.env` handling (L782-848) is unchanged. A `getEnv("X")` helper form is added only if Gate 0 item 10 finds one.
- **Registry scope:** the D-W13-15 entry, the `allServiceDbUrls` line, and the check-2 carve-out only if Gate 0 requires it.
- **F5 (D-W13-9):** the two script lines.
- **W5-F24:**
  - `src/test/w5-ke-shadow-e2e/required-mode.ts` exports `w5KeShadowE2ePrecondition(runtime, dockerOk, env): { kind: "run" } | { kind: "skip"; reason } | { kind: "fail"; reason }`. `fail` iff `W5_KE_SHADOW_E2E_REQUIRED=1` and a precondition is missing.
  - The e2e file computes the decision at module level from that function. For `skip` it keeps `describe.skipIf(true)` (today's behaviour, same warning). For `fail` it uses a plain `describe` whose first `beforeAll` throws the reason (`KE classpath missing` / `no Docker engine`). For `run` it is unchanged.
  - The function lives outside the test file, so importing it never re-runs the suite.
- **Tests:**
  - `w13-db-connection-audit.test.ts`:
    1. Each new form is detected in a fixture string with the correct identifier.
    2. A comment or string-only mention is not detected.
    3. Run over every `getDbAuditFiles` file at HEAD, the new detector reports exactly the injected-env hits of Gate 0 item 10 (at 5781e903: the 5 `EVENT_BACKBONE_DATABASE_URL` reads, `read-api/src/config.ts:78`, `social-api/src/cli/moderator.ts:136`, `src/db/pg-client.ts:12/24`), and **zero violations**. The 5 backbone reads are attributed to `node-event-backbone`, the others to `read-api`, `social` and `core`.
    4. Removing the D-W13-15 entry in a test copy of the ownership list makes the 5 backbone reads `UNKNOWN_DB_ENV`; this proves the entry is load-bearing.
    5. A fixture where `services/analytics-api/src/x.ts` reads `env.PROGRESS_DATABASE_URL` yields exactly one `CROSS_CONTEXT_DB_ENV`.
    6. A fixture where `services/exams-api/src/routes/x.ts` reads `env.EVENT_BACKBONE_DATABASE_URL` (not an owned file) yields one `CROSS_CONTEXT_DB_ENV`.
  - `architecture-boundaries.test.ts`: the pinned sorted identifier list gains exactly `EVENT_BACKBONE_DATABASE_URL`; one added assertion pins that the detector covers `env.X`.
  - `w13-start-script-paths.test.ts`:
    1. Root `content:start` and the CA workspace `start` resolve to the same file as the CA Dockerfile `CMD`.
    2. That file equals the path derived from CA `tsconfig.json` (`rootDir`, `outDir`, `src/index.ts`).
    3. A report lists the other `*:start` scripts and CA `main` with their tsconfig-derived paths, and asserts nothing about them.
  - `w13-ke-e2e-required-mode.test.ts`:
    - required mode with a bogus classpath gives `fail` "KE classpath missing";
    - required mode with no Docker gives `fail`;
    - unset mode with missing preconditions gives `skip`;
    - all present gives `run`.
  - `npm run test:boundaries` is green at HEAD.
- **Stop rule:** if the wider detector finds a **real** unregistered cross-context read beyond the D-W13-15 set, the slice stops. The lead sends the finding through the triage chain and records it as `W13-F-*`. A fix outside RA's files is never made here.
- **Exit:** green tests, zero violations or each recorded.

### W13-J1 / W13-J — F-JSONB in the remaining Node writers (J1 rider; J2 → J3 in R1)
- **Scope (D-W13-7), per service:**
  - `*-outbox-writer.ts:25` and `postgres-event-backbone.ts:78` bind the envelope as a jsonb object (`sql.json(event)` or `tx.json(event)`, following `bec98938`);
  - `const hash = canonicalHash(event)` (L67) and every reader are unchanged;
  - each service carries its own `__tests__/support/w13-live-pg.ts` copy (§3.5).
- **Tests (`<svc>/src/__tests__/w13-jsonb-shape.live-pg.test.ts`, one file per service, run alone):**
  1. After a write through the real writer, `jsonb_typeof(envelope) = 'object'` in the outbox table and in `event_backbone.messages`.
  2. A legacy row stored as `to_jsonb($1::text)` (string scalar) is relayed and read back by the existing `parseEnvelope` to a deep-equal envelope object.
  3. For a fixed event, the stored `envelope_hash` equals a constant pinned in the test, computed with `canonicalHash` before the change.
  4. A relay round-trip of an object row and a string row yields byte-identical published envelopes.

  The service's existing test suite stays green unmodified.
- **Stop rule:** if a hash or a published byte stream would change, the sub-slice stops and goes to triage. It is never "fixed" by editing a pinned golden.
- **Exit:** each sub-commit green on its own live file. `W13-EXT-JSONB-LEGACY-ROWS` is recorded for the stored rows.

### W13-K-fix — Core KE fact writer (conditional, R1; only if the DK probe shows a `string`)
- **Scope:**
  - fix L1009-1010 to bind objects, keeping `envelope_bytes` computed from the same `envelopeText`;
  - make `ke-authoring-relay.ts` tolerant if the probe showed it refuses a string row;
  - extend the probe file.
- **Tests:**
  1. The probe now pins `object` for both columns.
  2. A legacy string row and an object row are relayed to identical platform-backbone envelopes, and `envelope_bytes` is equal for both.
  3. In K-fix's gate the lead runs the KE Maven verify, the W5-I e2e with `W5_KE_SHADOW_E2E_REQUIRED=1` (so a skip fails, via RA's restructure) and the W6 publication suites named in §7, all green.
- **Exit:** a fix ships only with tests 1–3 green. Otherwise `W13-F-KE-JSONB` is recorded and nothing changes (E6 PARTIAL).

### W13-CG — Census baseline, retirement-readiness gate and evidence collector (R1 code; real run in the tail)
- **Census baseline:**
  - measured after W12-G's commit (Gate 0 item 4) with C1's tool;
  - every entry classed and reasoned;
  - the measured per-rule file counts are pinned in the test title.
- **`w13-auth-census.test.ts` (real baseline):**
  - **Test 1:** the current census is a subset of the baseline: same file set or smaller, each count ≤ the baseline count.
  - **Tests 2–4:** C1's synthetic tests (not repeated here).
  - **Test 5:** every baseline entry has a non-empty `reason`, an `m27Row` that exists in `WAVE13_RETIREMENT_PLAN.md`, and a valid `class`.
  - **Test 6:** the counts measured at CG's HEAD are pinned in the test title (per rule).
  - **Test 7:** the `x-user-id` rule has no `RUNTIME` entry (zero runtime use at 5781e903; the `owner-http.ts` denylist is `REDACTION_LIST`).
- **`collect-evidence.ts`** runs once on the W13 `evidenceCommit`, with `porcelainAtStart` and `porcelainAtEnd` clean outside `docs/**` and a sha256 index. It runs:
  - full vitest with `W13_LIVE_PG_URL`/`W13_LIVE_PG_REQUIRED` **unset** (gated on `numFailedTests = 0`);
  - every W13 targeted non-live file with `--reporter=json`;
  - each W13 live-PG file alone under `W13_LIVE_PG_REQUIRED=1` with `--reporter=json`;
  - `test:boundaries`;
  - the census;
  - `retirement-readiness-gate.ts --report`.

  On path B it takes `--shared-run <path>` for the combined EV12+EV13 job's full-vitest and boundaries JSON (sha256-indexed) instead of re-running them.
- **`retirement-readiness-gate.ts`** reads:
  - the evidence index and the governance registry;
  - `WAVE13_RETIREMENT_PLAN.md` and `DEFERRED_EXTERNAL_GATES.md`;
  - the §6 tables of the W7–W12 briefs **and** of `docs/architecture/WAVE13_EXECUTION_BRIEF.md` (the `W13-EXT-*` ids);
  - `w13-path-allowlist.ts`.

  It FAILS on any of these:
  - (a) any context with a `migrationState` other than `LEGACY_AUTHORITY`, unless the ledger shows its cutover gate `CERTIFIED`. None does, so today any other state fails `RETIREMENT_CLAIM_WITHOUT_CERTIFICATION`.
  - (b) **W13 commit attribution:**
    - in the range `<§7 base>..HEAD`, a commit is a W13 commit iff its subject matches `/\bW13-[A-Z0-9]+\b/` (the lead's message convention, e.g. `feat(w13): W13-RA …`);
    - a W13 commit touching a migration directory or runner, `vercel.json`, the contract or Spring registry, or a `migrationGovernance` / `residualCoreTables` / `allowedLegacyFiles` / `calleeRegistrySlots` value (AST compare of those literals at the commit and its parent) fails `DESTRUCTIVE_SCOPE`;
    - a W13 commit touching any path outside the allow-list fails `SCOPE_OUTSIDE_ALLOWLIST`;
    - **non-W13 commits in the range** (W8–W12 commits, incl. W12-G's game-api migration and W12-O's governance strings) are listed as `IGNORED_NON_W13 <sha> <subject>` and never fail.
  - (c) a plan row citing a gate id that exists in neither the ledger, any W7–W12 brief §6 nor the W13 brief §6, or a wildcard id: `UNKNOWN_GATE`.
  - (d) `skipped > 0` in a W13 file within its **solo required-mode live run** or its targeted non-live run. W13 `*.live-pg.test.ts` files inside the full-vitest run are expected to skip and are excluded from (d) there, listed as `LIVE_SKIP_IN_FULL_RUN`.
  - (e) a stale commit.
  - (f) porcelain outside `docs/**`.

  `--report` prints every plan row as `BLOCKED <id> <gate ids>`, and every §0 stale governance string still present as `ROUTE_TO_OWNING_O <context>.<field>` (D-W13-6; never a FAIL).
- **Evidence identity:**
  - **path A:** `git diff --name-only <evidenceCommit> HEAD` may list only `docs/**` and `*.md` (W13-O edits no code; W12-O is already in the evidence commit), so no AST masks are needed;
  - **path B** (shared evidenceCommit, W12-O after it): additionally accepts W12-O's fields after an AST-masked equality check, reusing the W11-V mask mechanics (WAVE11 §4 W11-V, WAVE7 W7-G):
    - the `currentAuthority` and `notes` values of the `realtime-game` and `game-core` entries in `check-core-runtime-boundaries.ts`;
    - the unique closure-coupling `it` matching `^keeps the Wave .* governance notes truthful` in `architecture-boundaries.test.ts`;
    - the `CJ-GAME-SESSION` `blockerReason`/notes strings in `src/test/migration/e2e/journey-registry.ts`.

    Anything else → stale.
- **`w13-retirement-invariants.test.ts` (D-W13-6)** checks that:
  - every context is `LEGACY_AUTHORITY` (stronger than the existing zero-`TARGET_AUTHORITY` assertion);
  - `daily_metrics` keeps `removable: true`;
  - `domain_outbox` stays `ACTIVE_RESIDUAL` (C1);
  - `node-event-backbone` owns exactly `EVENT_BACKBONE_DATABASE_URL` (D-W13-15).

  It does **not** test notes or `currentAuthority` strings (each O slice's closure-coupling `it` owns them).
- **Tests (`w13-retirement-readiness-gate.test.ts`), each on synthetic inputs:**
  1. A synthetic registry with one context `LEGACY_RETIRED` FAILS with `RETIREMENT_CLAIM_WITHOUT_CERTIFICATION`.
  2. Commit attribution:
     - a synthetic `W13-J` commit adding `src/db/migrations/0055_x.sql` FAILS with `DESTRUCTIVE_SCOPE`;
     - a synthetic `W12-G` commit adding `services/game-api/db/migrations/0003_x.sql` in the same range **passes** and is listed `IGNORED_NON_W13`;
     - a `W13-C` commit touching `services/game-api/src/x.ts` FAILS `SCOPE_OUTSIDE_ALLOWLIST`.
  3. Plan gate ids:
     - a plan row citing `W99-EXT-NOPE` FAILS with `UNKNOWN_GATE`;
     - a row citing `W*-EXT-SERVICE-IDENTITY` FAILS;
     - a row citing `W13-EXT-HOSTED-CI` passes (read from the W13 brief §6).
  4. The real plan parses with every §M27 row present and passes check (c).
  5. Skipped counts:
     - `skipped: 1` in a W13 solo live run FAILS;
     - `skipped: 1` for a W13 live file inside the full run passes and is listed;
     - `skipped: 1` in a non-W13 file passes and is listed.
  6. A stale commit FAILS.
  7. A clean synthetic index PASSES.
  8. Path-B identity: a masked W12-O field change is accepted, and an unmasked change in the same file is rejected.
- **Exit:** green in R1. The real run in the tail gives PASS.

### W13-O — DEV_READY(13) closure (tail)
- **Scope:**
  - `WAVE13_CLOSURE.md` with the §5 table, PASS/PARTIAL per row and evidence cites;
  - the `W13-HUM-*` list and the inherited human items;
  - the `W13-F-*` findings (incl. `W13-F-F5-OUTSIDE-IMAGE`);
  - notes for C1–C11 in §M2.3, §M9.3, §M27 and §M44;
  - a §M27 closure line ("local preparation only; zero retirements; every retirement row EXTERNAL");
  - ledger §4K (§6, D-W13-12), after W12-O's §4J.

  It edits no governance value (D-W13-6).
- **Exit:** the diff `evidenceCommit..O` passes CG's identity check. Final gates and independent QA by a separate agent PASS.

---

## 5. Evidence and the DEV_READY(13) exit list (derived from §M27, §M8.1, §M44; not roadmap text)

| # | Exit criterion | Evidence | Expected |
|---|---|---|---|
| E1 | Retirement plan covers every §M27 row and every C4 row, with literal precondition gate ids | W13-P; G test 4; G check (c) | PASS |
| E2 | Auth surface inventoried (literals **and** helper symbols); growth blocked (§M27 step 8, early form); userId-param delegation inventoried (report-only) | C1 tests 1–6; CG census tests 1, 5–7 | PASS |
| E3 | Connection audit sees injected env reads and every hit is owned (prerequisite of the §M27 / §M28 connection-audit test) | RA audit tests 1–6; `test:boundaries` | PASS, or PARTIAL with `W13-F-*` recorded |
| E4 | Dry-run tools proven non-destructive and local-only | DK unit 1–5; DK live 1–5 | PASS |
| E5 | F-JSONB: new writes are jsonb objects in analytics, planner and exams; legacy string rows still read; `envelope_hash` unchanged | J tests 1–4 per service | PASS (a sub-slice fixed earlier by W8/W9 counts as PASS with a cite) |
| E6 | Core KE fact encoding known and, if defective, fixed with relay parity | DK probe test 1; K-fix tests 1–3 | PASS (fixed or "no defect"), or PARTIAL (`W13-F-KE-JSONB`) |
| E7 | F5 script half and W5-F24 closed; F5 outside-image half recorded | RA script and required-mode tests | **PARTIAL** (`W13-F-F5-OUTSIDE-IMAGE`), PASS only if an Owner rules the outside-image half out of scope |
| E8 | Nothing retired: no W13 migration file, no governance value change, no context past `LEGACY_AUTHORITY` | G checks (a), (b); invariants test | PASS |
| E9 | Legacy-code import edges do not grow (D-W13-3) | C1 edge tests 1–5 | PASS |
| E10 | Every §M27 retirement row executed | — | **NOT_APPLICABLE locally.** All are EXTERNAL (§6) |
| E11 | Prerequisite waves | the DEV_READY(7)…(11) closures; W12 closure **or** a recorded `W13-HUM-W12-STATUS` deferral | PASS only if met, else PARTIAL (D-W13-2) |

**DEV_READY(13) = PASS** only if E1, E2, E4, E5, E8, E9 and E11 pass and none is skipped. E3, E6 and E7 may be PARTIAL with a recorded reason. DEV_READY(13) is the last local qualification. It authorizes **no** retirement step, `TARGET_AUTHORITY`, production migration, credential revocation, or the §M44 "TARGET MIGRATION COMPLETE" claim (§M8.1, §M27).

---

## 6. Deferred external gates (ledger §4K, D-W13-12)

| Id | Gate | Why deferred |
|---|---|---|
| `W13-EXT-HOSTED-CI` | W13 gates, the census, the edge ratchet and the readiness gate in hosted CI | GitHub Actions billing |
| `W13-EXT-PREREQ-CUTOVERS` | Aggregate: every prerequisite context `EXTERNAL_CERTIFIED` + `TARGET_AUTHORITY` + verified fence (§M35) + passed stabilization window: `W2-EXT-STAGE6-CANARY` (§4.1–4.3), §4B (W3), `W4-EXT-DASHBOARD-CUTOVER`, `W6-EXT-KE-AUTHORITY-CUTOVER` (§4D.7; needs W5-F21 Java validator port + F22 RFC), `W7-EXT-CUTOVER`/`W7-EXT-WRITER-FENCE`, `W8-EXT-CUTOVER`, `W9-EXT-CUTOVER`, `W10-EXT-CUTOVER`, `W11-EXT-CUTOVER`, W12 TBD | Production authority |
| `W13-EXT-PROD-BACKUP-BEFORE-RETIRE` | Real backup + scratch restore before any destructive step (`W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE`, `blockingForProductionCutover`) | Paid provider |
| `W13-EXT-WRITE-PATH-REMOVAL` | Remove legacy write routes per context (progress/planner/exams mutations, Core KE mutations; `W8-EXT-RETIRE`, `W9-EXT-RETIRE-EXAMS-API`) after the `LEGACY_READ_ONLY` window | Production + stabilization window |
| `W13-EXT-CREDENTIAL-REVOCATION` | Revoke old service DB write roles (keep SELECT for the adapter window), then the migration credentials (§M39); audited | Production DB roles |
| `W13-EXT-WORKLOAD-IDENTITY-STAGE4` | Remove `x-service-auth` and the shared-secret helpers once Stage 4 runs on every caller (§M30; `W6-EXT-SERVICE-IDENTITY` … `W10-EXT-SERVICE-IDENTITY`) | Deployed identity |
| `W13-EXT-SERVICE-ROLE-RESTRICTION` | `service_role` off normal runtime paths (`src/lib/supabase/admin.ts` via `account.ts`); privileged uses scoped and audited | Supabase project + Account Lifecycle authority |
| `W13-EXT-SIGNED-DELEGATION` | Replace **userId-param delegation** under service auth (inventoried by W13-C's `RPT_USERID_DELEGATION` report, e.g. `InternalBatchTaskQuestionCountRequest`) with signed delegation or direct token verification. There is no runtime plain `x-user-id` header use today (only a denylist entry), and the ratchet keeps it at zero | Deployed identity |
| `W13-EXT-CRON-DISPATCHER` | Nightly cron reduced to a dispatcher trigger (`W8-EXT-CRON-MOVE`, W9 trend re-point, the D-W11-1 rotation state) | Dispatcher owner (`W13-HUM-DISPATCHER-OWNER`) + production |
| `W13-EXT-EVENT-SCHEMA-RETIREMENT` | Old envelopes deprecated after every consumer moves; runtime rejection mechanism TBD (C9) | Production consumers |
| `W13-EXT-IDENTITY-MAP-ARCHIVE` | Archive (durable storage, audit retention) and then drop the compatibility maps | Production data + storage |
| `W13-EXT-SHADOW-ADAPTER-REMOVAL` | Remove Spring shadow schemas (W5, W7, W8, W9) and dual-read adapters after every cutover is stable | Production |
| `W13-EXT-CORE-RESIDUAL-RETIRE` | `profiles` (→ Account Lifecycle / KE grant), Core KE public tables, `subjects`/`topics` (→ Curriculum Registry), `domain_outbox` (C1), `workbook_cards` (extraction), `write_rate_limits` (owner TBD) | Production + Owner targets |
| `W13-EXT-AUTH-USERS-FK` | Drop the `auth.users` cascade FKs (0026, 0038; 0053 trigger) once the §M40 deletion workflow is live | Production migration |
| `W13-EXT-JSONB-LEGACY-ROWS` | Rewrite stored string-scalar envelopes, or keep tolerant readers permanently (decision at that time) | Production data |
| `W13-EXT-SETTINGS-COLUMNS` | Drop the old `settings` schedule columns and close the `settings_refresh_schedule` window (refs `W11-EXT-CUTOVER`, D-W11-1) | Production schema |
| `W13-EXT-AI-FALLBACK-RETIRE` | Core AI orchestration, `/v1/chat` duplicate, `ai-context` routes/DTOs, `ai-coach` Drizzle exports (refs `W10-EXT-CUTOVER`, D-W10-17) | Production authority |
| `W13-EXT-FINAL-CERTIFICATION` | §M44 TARGET MIGRATION COMPLETE: every context `TARGET_AUTHORITY` or `LEGACY_RETIRED`, CI enforcement hard-on per context, reconciliation clean, steady-state signals | All of the above |

Human items (`W13-HUM-*`, §2) are not external gates; the closure lists them separately.

> **§6 Ledger status (`W13-O`, `2026-12-15`):** All `18` `W13-EXT-*` gates above are recorded in `docs/architecture/DEFERRED_EXTERNAL_GATES.md` **§4K** (`§4K.1`–`§4K.18`; `4` `DEFERRED`, `14` `BLOCKED`, **zero `CERTIFIED`**) and summarized in `docs/architecture/WAVE13_CLOSURE.md`. None is satisfied by `DEV_READY(13)`.

---

## 7. Window decisions (tech lead, recorded during execution)

*(The lead records here:*
- *the base HEAD and re-anchored lines;*
- *the Gate 0 results: the D-XW-4 check, the D-W13-14 and SW10/SW11 row edits, the path A/B decision with the `W12-HUM-GO` status, the census baseline counts, the F-JSONB re-grep and hash check, the detector-input greps, the W12 companion amendments and the ledger letters;*
- *the DK probe result and the K-fix decision with its named W6 suites;*
- *triage → fix → verify chains with their agents;*
- *red-slice removals and spills with patch paths;*
- *whether §4J stayed unused.)*

### 7.0 Window execution record (Path A)

- base HEAD: c090e69dc13fccad71f2b0639c4a43f09a9db08a
- Path A after `W12-O` (`DEV_READY(12)` PASS at `c090e69dc13fccad71f2b0639c4a43f09a9db08a`, `W12-HUM-GO: approved`, `§4J` used by W12, W13 ledger section `§4K`).

| Item | Result |
|---|---|
| Gate 0 (`§3.1`) | `D-XW-4` + `D-W13-13`/`D-W13-14` + `SW10`/`SW11` recorded in `CROSS_WAVE_SCHEDULE.md`; ledger letters `§4E`–`§4K` verified; F-JSONB hash (`canonicalHash` → `envelope_hash`) and tolerant `parseEnvelope` readers confirmed; `getDbAuditFiles` injected-env check = `11` owned hits, `0` violations; census baseline pinned at `LIT_SERVICE_AUTH=4`, `LIT_SERVICE_ROLE=5`, `LIT_USER_ID=1` (`REDACTION_LIST` only, `0` `RUNTIME`), `SYM_SERVICE_AUTH=41`; DK probe (`w13-ke-fact-jsonb-probe.live-pg`) = `payload=object`, `envelope=object`, `stringRowBehavior=refuses` (`W13-K-fix` not needed). |
| `EV13` evidence run | `b0b3f2342f678b60a25f0c3850cfd9ec174d38bd` (`pathMode: "A"`, `porcelainAtStart: []`, `porcelainAtEnd: []`, `evidence-index.json` sha256 `f9856f048f2f434cbe5ca63447af1a817d26c3b55d363ebb1afc5b6af6e626a2`, `33/33` indexed entries exit `0`). |
| `W13-CG` gate real run | `retirement-readiness-gate.ts` (`verdict: PASS`, sha256 `6a5009c3597194ce11d3aa8f5f1e2db6b2d47d030360374b0a5b897acd46d782`, `identity.current: true`, `findings: []`, `postEvidenceDiff: []`, `blockedRows: 33`, `routeToOwningO: []`). |
| `W13-O` closure | `DEV_READY(13)` — `PARTIAL`, CLOSED (`2026-12-15`): `WAVE13_CLOSURE.md` (local preparation only; zero retirements; every retirement row `EXTERNAL`; `E1`–`E11`, `W13-HUM-*`, `W13-F-F5-OUTSIDE-IMAGE`), `DEFERRED_EXTERNAL_GATES.md` `§4K` (18 `W13-EXT-*` gates, zero `CERTIFIED`), `MIGRATION_ROADMAP.md` (`§M2.3`, `§M9.3`, `§M27`, `§M44`), `CROSS_WAVE_SCHEDULE.md` (`SW10`/`SW11`), and `WAVE13_EXECUTION_BRIEF.md` (`§6`, `§7`). `W13-O` covers these `5` allowlisted docs only (`D-W13-6`); final gates (`typecheck`, `lint`, `test:boundaries`, `--docs-only --require-closure`, `--path-a`, `--report`) + independent QA verified cleanly. |

### 7.1 Critic round 1 dispositions (2026-11-20, 35 items; each verified read-only at 5781e903 before acting)

**Accepted and fixed:**

| # | Fix |
|---|---|
| 1, 26 | `EVENT_BACKBONE_DATABASE_URL` is unowned (verified L459-487, L489-597; `checkEnvVar` L731-743). D-W13-15 pre-authorizes one ownership entry and the `allServiceDbUrls` line in RA's hunk. The pinned list gains one identifier. Read-api's path is registered without editing read-api. The 9 injected hits are listed; only the 5 backbone reads would violate. The check-2 carve-out is conditional, because no `process.env.EVENT_BACKBONE_DATABASE_URL` literal exists. |
| 2 | Verified: `process.env` bracket and destructuring forms already exist (L786-848). Scope is narrowed to injected env objects; read-api is added. |
| 3 | Verified: 13 entries; `src/db/` is live; `tasks.ts:8` and `study-sessions.ts:10-16` (plus `src/actions/social/*`) import value exports. The "unreachable" pin is replaced by an import-edge ratchet (D-W13-3, E9); `src/db/` is excluded. |
| 4 | Verified: all 3 `x-user-id` files are non-uses. `W13-EXT-SIGNED-DELEGATION` is re-scoped to userId-param delegation, with a report-only inventory rule. |
| 5 | Verified: at least 4 comment-only literal hits; helper symbols are used in 34 non-test files (critic said 32; the count depends on the symbol set; incl. `content-client.ts`). AST-based literals (comments skipped) plus a `SYM_SERVICE_AUTH` rule. |
| 6 | `scripts/w13/**` is excluded from the walk; `GOVERNANCE_TOOLING` and `AUTH_LIBRARY` classes are added; counts are measured, not pre-pinned. |
| 7 | Verified: `calleeRegistrySlots` is a local const (L1478). DK reads it by TS-AST extraction from source, fail-closed. No registry edit. |
| 8 | Verified: "not yet materially implemented" is `currentAuthority` (L169, L192), and the notifications note says "has not been built". W13 drops its duplicate of the closure-coupling `it`. Stale strings become `--report` `ROUTE_TO_OWNING_O` lines with the field named. |
| 9, 23 | Commit attribution by subject token `W13-…` plus the §3.5 path allow-list. Non-W13 commits are ignored and listed. Test 2 covers a W12-G migration commit in range. |
| 10 | G also reads the W13 brief §6. Wildcards are banned. P cites the literal W6–W10 `*-EXT-SERVICE-IDENTITY` ids (verified present; there is no W11 one). |
| 11, 27 | P is written by the lead and commits first. P → C and P → G edges are added. Spill rule: "a spilled P moves C1, CG, DK's checklist". |
| 12, 20, 25 | Verified against the W12 draft (§3.2, §3.4, Gate 0 item 6). Path A/B placement (D-W13-13) and a fixed holder order per path (§3.2). Companion amendments are listed for the W12 brief (§3.2a); a CROSS_WAVE row is added by the lead (Gate 0 item 3). |
| 13 | Resolved by D-W13-13: no W13 agent in SW9. |
| 14 | The relay library is named (`ke-authoring-relay.ts`) and given to K-fix. The Maven cost is stated (WAVE7 L-7 41 min; KE-only TBD). W6 suite candidates are named and confirmed by the probe step. **Partly rejected:** see the next table. |
| 15 | Verified: `canonicalHash(event)` → `envelope_hash`; all four readers are tolerant. J is a two-line writer change; Gate 0 item 6 is a confirmation. |
| 16 | Verified: module-level `skipIf` at L104 (skipReason L48-51). Restructure through a new `required-mode.ts` owned by RA. E7 → PARTIAL. CA `main` is recorded. |
| 17 | Live files run with the URL unset in full vitest and the targeted runs, and are excluded from (d) there. Solo required runs count. |
| 18 | The URL comes only from a CLI arg or `W13_LIVE_PG_URL`. The tie-break is stated. |
| 19, 33 | Gate 0 item 2 lists W7-X/EV7/W7-G/W7-O and every wave's final gates and QA. |
| 21 | Speed is re-stated against the post-SW10 timeline (path B ≈ 1.25 h, path A ≈ 3 h after W12-O). The 4× claim is by W13's own window count only. |
| 22 | D-W13-14 records an explicit, narrow commit-order exception (SW1 W11 precedent). C11 notes D-XW-4 in WAVE9 L-2. Gate 0 item 3 is a check, not a second edit. |
| 24 | CG measures the baseline after W12-G's commit in both paths. Gate 0 item 4 names W8-B, W9-B, W10-H and W12-G. |
| 28 | J carries per-service local helper copies (duplication precedent). Only DK's probe uses DK's helper, as its first sub-commit. |
| 29 | Seams list J's live files and K's probe. RA → K-fix edge (the e2e restructure). |
| 30 | A+H → RA, D+K-probe → DK. DK, C1 and J1 are riders. The K probe runs before R1 (Gate 0 item 11). |
| 31 | EV merge adopted on path B only, with W12-O's AST masks (W11-V mechanics). Path A keeps a separate EV13 with no masks. |
| 32 | Live-PG queue stated (5 W13 files + W12-H on path B) and budgeted in the gate figures. J1 split out. |
| 34 | The stale "SW8 reserve slot" is removed. The lead writes P. The concurrency table is re-anchored to the actual drift (W10-A2/B early, WAVE9 L-2). |
| 35 | D-W13-12 reserves §4K now. |

**Rejected or partly rejected (with reason):**

| # | Part | Reason |
|---|---|---|
| 14 | "No live-PG17 Core harness exists" | Rejected. `src/test/__tests__/cross-runtime/core-db.ts` exports `applyCoreMigrations`, `supabaseStubs` and `localOnly`, and `w5-ke-shadow-e2e.test.ts` L110-135 already applies every Core migration to a real PG17 DB and sets `DATABASE_URL` before the dynamic import of `@/db/client`. The import-time env read is handled by that pattern. The probe reuses it. |
| 26 | "`social-api moderator.ts:136` and `src/db/pg-client.ts` are new hits that push E3 to PARTIAL" | Partly rejected. They are new **hits** but owned-path reads: `social` owns `services/social-api/`, `core` owns `src/`. They produce no violation. They are listed in RA test 3 as expected clean hits. |
| 5 | "32 files" | Count not adopted as stated. The figure depends on the symbol set; measured 34 with the set in §4 W13-C1. CG pins the real count at its HEAD. |
