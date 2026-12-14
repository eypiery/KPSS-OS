# Wave 11 — DEV_READY Closure Record

Status date: 2026-12-14. Normative sources: `MIGRATION_ROADMAP.md` §M25 (Wave 11 — Node Domain Ownership Cleanup), §M26.1 (Go prerequisites note), §M5 / §M6 (Wave 11 Node service & table baselines), §M42 (Go Realtime Game Decision Register row), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`). Execution sources: `WAVE11_EXECUTION_BRIEF.md` (corrections C1–C12, decisions D-W11-1 … D-W11-17, §7 `C-1` … `C-7`) and `CROSS_WAVE_SCHEDULE.md` (`D-XW-2`). This file records the local qualification state of Wave 11 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `8bc571bef025f42121ba1bfced45c09ac662985d` (`main`, after `W11-V` commit).

> **Wave 11 status: `DEV_READY` — PASS, CLOSED (2026-12-14); E6 Preferences dispatcher move is `PARTIAL` (blocked on `D5` / `D-W11-1` and `W11-HUM-C7`), `W11-OWN-1` … `W11-OWN-11` carved out, and `W11-EXT-*` deferred to `DEFERRED_EXTERNAL_GATES.md` §4H.** Closed on the local evidence of the single `EV11` evidence run at `8bc571bef025f42121ba1bfced45c09ac662985d` (51/51 commands exit 0, 97 indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty, `vitest-full` 6314 tests / 0 failures) and the `W11-V` real gate run (`verdict: PASS`, `identity.current: true`, `findings: []`, `J1–J5` all matched), approved under `W11-OWN-12` (decided 2026-12-14 by delegated owner authority). A local / hermetic qualification only, off by default, never `EXTERNAL_CERTIFIED(11)` and authorizing no production deployment: every gate in `DEFERRED_EXTERNAL_GATES.md` §4H stays `DEFERRED` or `BLOCKED`. No authority moves: all six Wave 11 Node contexts (`content-delivery`, `social`, `notifications`, `game-core`, `preferences`, `external-integrations`) stay `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false` across all entries, and zero `TARGET_AUTHORITY` contexts stays asserted (`architecture-boundaries.test.ts`).
>
> **Journey-registry note (`CJ-NOTIFICATION-DELIVERY`):** In `src/test/migration/e2e/journey-registry.ts`, `CJ-NOTIFICATION-DELIVERY` retains `status: "FUTURE_CONTEXT_REQUIRED"` (no local-only status exists in the registry vocabulary; user notification routes and production delivery are absent per D-W11-3), with its `blockerReason` updated truthfully to reflect local off-by-default consumer/worker availability.

## Delegated owner decisions & carve-outs (`W11-OWN-*`, `W11-HUM-C7`)

| Id | Decision / Carve-out | Effect |
|---|---|---|
| `W11-OWN-1` | Notifications inbox move (`D-W11-3`): `social_notifications`, read status, and Core `/sosyal/bildirimler` stay in `social-api` for Wave 11 while `social-api` also emits `notification.created` to `platform_event_backbone`. Decided 2026-12-14 by delegated owner authority. | E3 passes for durable record/per-channel local delivery; inbox & read-status migration remains `CARVED_OUT` (`CJ-NOTIFICATION-DELIVERY` stays `FUTURE_CONTEXT_REQUIRED`). |
| `W11-OWN-2` | Moderation UI (`D-W11-4`): Social moderation routes (`social_moderators`, `social_reports`, `social_moderation_actions`) and local CLI ship with HTTP routes only; moderation admin UI is carved out. Decided 2026-12-14 by delegated owner authority. | E5 passes locally; operator CLI and HTTP routes verified without Core admin UI changes. |
| `W11-OWN-3` | Settings ownership debt & subject weights (`D-W11-5`): Preparation-shaped (`exam_date`, `target_net_total`, `target_nets`), Learning/Planner policy (`daily_review_cap`, `sr_debt_threshold`), and `CANONICAL_KPSS_SUBJECT_WEIGHTS` (`adapters/content-provider.ts`) stay unmoved. Decided 2026-12-14 by delegated owner authority. | Ownership debt stays explicitly tracked for W3/W7/W8 owners. |
| `W11-OWN-4` | Compose fallback & `/health/ready` `degraded` contract (`D-W11-6`): dev fallbacks remain reported as 200 `{ status: "ok", checks: { ...status: "not_configured" } }` without breaking existing readiness pins; production compose wiring and future `degraded` status mapping carved out. Decided 2026-12-14 by delegated owner authority. | Local topology boot stays green; production fail-closed checks verified in `fail-closed-startup` suites. |
| `W11-OWN-5` | General Realtime Delivery (§M26.1 / §RT4, `D-W11-7`): capability, not a bounded context; out of Wave 11 scope (no realtime transport built, in-app delivery remains pull `GET`, no `migrationGovernance` key added). Decided 2026-12-14 by delegated owner authority. | Documented in `MIGRATION_ROADMAP.md` §M25 / §M26.1. |
| `W11-OWN-6` | `/notlar` Core filesystem path (`D-W11-8`): Core filesystem reader `src/lib/study-notes.ts` and its three `src/app/(app)/notlar/**` `data.ts` importers are fenced by `W11-CD`, not moved to `content-api`. Decided 2026-12-14 by delegated owner authority. | Published-plane contract passes (`W11-CD`); UI cutover deferred. |
| `W11-OWN-7` | Account standing projections (§M12.3) & §M40 deletion fan-out for Wave 11 Node contexts (`D-W11-9`): Spring `account-lifecycle` producers are composition-absent; no `account.status.changed` consumer or deletion fan-out added in Wave 11. Decided 2026-12-14 by delegated owner authority. | Tracked for later-wave composition cutover. |
| `W11-OWN-8` | Shared backbone/worker extraction (`D-W11-10`): relay, backbone reader, and work-queue helpers were cleanly copied into `game-api`, `social-api`, and `notifications-api`; package extraction is carved out. Decided 2026-12-14 by delegated owner authority. | Boundaries remain decoupled with independent per-service DB isolation. |
| `W11-OWN-9` | `GameServiceClient.finishSessionOutcome` UI wiring (`D-W11-13`, §FTA41): `finishSessionOutcome` distinguishes `finished`, `pending_confirmation`, and `rejected`; existing `finishSession` and `src/app/(app)/oyun/actions.ts` stay untouched for Final Phase / later UI wiring. Decided 2026-12-14 by delegated owner authority. | Contract & BFF client tests pass without touching frozen UI actions. |
| `W11-OWN-10` | Core legacy social/settings retirement (§3.5, W13 scope): Core `src/application/**` / `src/db/**` cleanup stays under Wave 13 M27 retirement. Decided 2026-12-14 by delegated owner authority. | Untouched in Wave 11. |
| `W11-OWN-11` | `game_finalize_duplicates_total` local counter (`W11-G`): `finalize-metrics.ts` tracks process-local duplicate finalize metrics; external telemetry export/dashboarding deferred to observability cutover. Decided 2026-12-14 by delegated owner authority. | Local metric increments verified in `finalize-internal-route.test.ts` and `W11-X`. |
| `W11-OWN-12` | `DEV_READY(11)` closes as PASS, CLOSED on the local evidence of `EV11` (`8bc571bef025f42121ba1bfced45c09ac662985d`, `evidence-index.json` sha256 `5b1a2addfee5cec7d1beb8795b03d54ca19af5c24ebb859677ef5e2276c8d202`) and `W11-V` gate JSON (`verdict: PASS`, `identity.current: true`, sha256 `3553763ec38870bf475cdccf74b2e983f08657aaabef995d5b869261192ec90b`), with E6 recorded `PARTIAL` (`D5` + `W11-HUM-C7`). Decided 2026-12-14 by delegated owner authority. | Wave 11 status PASS, CLOSED (local qualification only, off by default, no production deployment). All 6 contexts remain `LEGACY_AUTHORITY`. |

### `W11-HUM-C7` — `PUT /v1/settings/import` rotation markers (`NEEDS_HUMAN`, `D-W11-16`)

`PUT /v1/settings/import` still accepts `lastRefreshDate` and `lastRefreshAttemptAt` in the user-bearer import payload to preserve byte-compatible `SETTINGS-CUTOVER-A` backup fidelity. Three human options remain open:
- **(a) Import ignores the markers:** Drop or ignore import markers in `packages/contracts/src/settings.ts` (`SettingsImportRequest`), `services/settings-api/src/routes/settings.ts`, `settings-api.test.ts:291-326`, `settings-db-postgres.test.ts:318-348`, `src/actions/__tests__/settings.integration.test.ts:141-170`, and `src/application/data-import.ts:201-202` (owners: Settings + Core Actions/Application).
- **(b) Keep round-trip, bound values server-side:** Enforce server-side bounds/rejection on future/reset attempt markers on `PUT /v1/settings/import` (owner: Settings + Contracts).
- **(c) Accept risk until §M31 dispatcher owns rotation state (implemented local default):** Keep byte-compatible round-trip backed by `public.settings_refresh_schedule` until a §M31 dispatcher owns rotation state. Status: **`NEEDS_HUMAN`**.

## Exit criteria (§M25 / §DP3 / §M28 / §M33 / §FTA23·24·27)

Every row cites `W11-V` gate evidence (`scripts/w11/node-domain-readiness-gate.ts`) and sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0`).

| # | Exit criterion | Class | Evidence & Result |
|---|---|---|---|
| `E1` | Duplicate `FinalizeGameSession` → one durable effect (§M33, §M37 row 9) | DONE_LOCAL | `PASS` — `game-finalize-session-contract` (17/0/0), `game-finalize-domain` (22/0/0), `game-finalize-route` (4/0/0), `game-finalize-internal-route` (9/0/0), `game-fail-closed-startup` (6/0/0), `game-finalize-ddl-parity` (3/0/0), `game-finalize.live-pg` (7/0/0), `game-client-finish-outcome` (7/0/0), `w11-node-domains-e2e` J1 (`userFinishCalls: 2`, `internalFinalizeReplays: 1`, `finalizations: 1`, `results: 1`, `outboxRows: 1`, `duplicateReplays: 2`, `duplicateConflicts: 0`, `backboneEvents: 1`). |
| `E2` | `game.session.completed` emitted only after commit via `game_outbox` | DONE_LOCAL | `PASS` — `game-session-completed-contract` (8/0/0), `game-finalize.live-pg` (7/0/0), `game-platform-outbox-relay` (11/0/0), `game-platform-outbox-relay.live-pg` (3/0/0), `w11-node-domains-e2e` J1. |
| `E3` | Notifications: durable record + per-channel status, stable idempotency key, bounded retry, DLQ (§J18; `mock-push`/`mock-email`, off by default) | DONE_LOCAL | `PASS` — `notification-created-contract` (10/0/0), `notifications-app` (6/0/0), `notifications-config` (5/0/0), `notifications-delivery-worker` (13/0/0), `notifications-governance-registration` (8/0/0), `notifications-record` (13/0/0), `notifications.live-pg` (13/0/0), `notifications-migrate-service-db.live-pg` (2/0/0), `notifications-consumer` (11/0/0), `notifications-consumer.live-pg` (4/0/0), `w11-node-domains-e2e` J2 (`records: 1`, `deliveries: 2`, `pushSent: 1`, `emailAttempts: 5`, `emailDead: 1`, `deadLetters: 1`). Social inbox & user routes stay `W11-OWN-1`. |
| `E4` | Business transaction never depends on delivery provider or backbone | DONE_LOCAL | `PASS` — `social-outbox-tx` (9/0/0), `social-tx.live-pg` (8/0/0), `social-platform-outbox-relay` (9/0/0), `social-platform-outbox-relay.live-pg` (3/0/0), `w11-node-domains-e2e` J2/J3 (`unpublishedWhileDown: 1`, `backboneEventsWhileDown: 0`, then recovery `backboneEvents: 1`, `records: 1`). |
| `E5` | Social owns moderation authz with no central table (`social_moderators` CLI) | DONE_LOCAL | `PASS` — `social-moderation-cli` (6/0/0), `social-moderation-hidden-content` (4/0/0), `social-moderation-routes` (4/0/0), `social-report-persistence` (6/0/0), `social-fail-closed-startup` (4/0/0), `test-boundaries`, `w11-node-domains-e2e` J5 (`reports: 1`, `feedHitsBefore: 1`, `hiddenPosts: 1`, `moderationActions: 1`, `feedHitsAfter: 0`). |
| `E6` | Preferences no longer owns scheduler state in its aggregate (`public.settings_refresh_schedule`); user cannot write it | PARTIAL | `PARTIAL` — Aggregate split **PASS** (`settings-refresh-schedule-split` 11/0/0, `settings-backup-markers-compat` 2/0/0, `settings-refresh-schedule-backfill.live-pg` 6/0/0, `w11-node-domains-e2e` J4 `scheduleRows: 1`, `legacyMarkerColumnsWritten: 0`); dispatcher move blocked on **D5 (`D-W11-1`)** and user write path blocked on **`W11-HUM-C7`** (`D-W11-16`, `NEEDS_HUMAN`). |
| `E7` | `@kpss/external-integrations` boundary defined with mock-provider and local webhook/OAuth/SSRF tests | DONE_LOCAL | `PASS` — `ei-boundary-scan` (4/0/0), `ei-credential-envelope` (6/0/0), `ei-mock-provider` (3/0/0), `ei-oauth-state` (7/0/0), `ei-ssrf-safe-fetch` (49/0/0), `ei-webhook-verifier` (7/0/0); live provider round-trip deferred to `W11-EXT-OAUTH-WEBHOOK-LIVE` / §4H. |
| `E8` | Content Delivery published-plane contract formalized (`CONTENT_DELIVERY_PUBLISHED_PLANE.md` + `/notlar` fence) | DONE_LOCAL | `PASS` — `w11-published-plane-contract` (9/0/0), `w11-content-filesystem-fence` (11/0/0); mirrors `DEV_READY(6)` `PASS`. |
| `E9` | Each context: own schema/role, no cross-context table access (§DP3, §M28) | DONE_LOCAL | `PASS` — `test-boundaries` (exit 0), `contracts-check` (exit 0), `notifications-governance-registration` (8/0/0), `migrate-{game,social,settings,notifications}` scratch-DB runs (all exit 0). |
| `E10` | Everything new off by default (`GAME_FINALIZE_COMMAND_ENABLED`, relays, consumer, worker) | DONE_LOCAL | `PASS` — Flag-off tests in `game-finalize-internal-route`, `game-platform-outbox-relay`, `social-platform-outbox-relay`, `notifications-config`, `notifications-consumer`, `notifications-delivery-worker`. |
| `E11` | Connection-audit test before `LEGACY_RETIRED` (§M28) | NOT_APPLICABLE | `NOT_APPLICABLE` — No Wave 11 context is retired (`LEGACY_AUTHORITY` across all 6 contexts). |

## Gate results (`EV11` and `W11-V` real run; local Windows mirror, PG17 — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV11`) | `npx tsx scripts/w11/collect-evidence.ts --live-pg-url <PG17 lane URL>` on clean mirror `C:/Projects/.kpss-gate` against live PG17 lane `127.0.0.1:54371`; 51/51 commands exit 0. |
| `evidenceCommit` | `8bc571bef025f42121ba1bfced45c09ac662985d` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:/Projects/_evidence/w11/w11-evidence/evidence-index.json`, sha256 `5b1a2addfee5cec7d1beb8795b03d54ca19af5c24ebb859677ef5e2276c8d202`, 97 entries (51 logs, 45 vitest JSON, 1 `w11x/w11-e2e-report.json`; full `vitest-full` 6314 tests / 0 failures / 121 tolerated pre-existing skips, all Wave 11 files 0 skips / 0 failures). |
| `W11-V` gate JSON | Archived at `C:/Projects/_evidence/w11/w11-node-domain-readiness-gate.json`, sha256 `3553763ec38870bf475cdccf74b2e983f08657aaabef995d5b869261192ec90b`: `gate: w11-node-domain-readiness` v1, verdict `PASS`, `identity.current: true`, `postEvidenceDiff` containing only the 7 `W11-O` files, `findings: []`, J1–J5 all `match: true`. |
| `w11x/w11-e2e-report.json` | sha256 `75676a255d921e9e80bdc1acea5d3effbe965aa197c3149b1888dbb7f586e1b3`. |

## Deferred external gates (`DEFERRED_EXTERNAL_GATES.md` §4H — zero certified externally)

All seven `W11-EXT-*` gates remain `DEFERRED` or `BLOCKED` and block production cutover:
- `W11-EXT-HOSTED-CI` (`DEFERRED`)
- `W11-EXT-NOTIFICATION-PROVIDERS` (`DEFERRED`)
- `W11-EXT-OAUTH-WEBHOOK-LIVE` (`DEFERRED`)
- `W11-EXT-CREDENTIAL-KMS` (`DEFERRED`)
- `W11-EXT-DEPLOYED-RELAYS` (`DEFERRED`)
- `W11-EXT-CUTOVER` (`BLOCKED`)
- `W11-EXT-SUPABASE-AUTH` (`DEFERRED`, reuses `W5-EXT-SUPABASE-TEST-PROJECT`)

## Governance metadata (changed by `W11-O` inside `W11-V` AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: updated `currentAuthority` and `notes` strings of the six Wave 11 contexts (`content-delivery`, `social`, `notifications`, `game-core`, `preferences`, `external-integrations`) to record `DEV_READY(11)` local qualification, off by default, non-authoritative, no production deployment, `no stage is EXTERNAL_CERTIFIED`, and clear W13 §0 stale-rule matches while preserving `LEGACY_AUTHORITY` on all entries.
- `src/test/architecture-boundaries.test.ts`: extended `keeps the Wave 2 / 3 / 5 / 6 / 7 / 11 governance notes truthful: local Spring / Node work exists, authority has not moved` with Wave 11 closure & `MIGRATION_ROADMAP.md` §M25 assertions.
- `src/lib/migration/contexts.ts`: header JSDoc comment note only (`targetProvisioned` unchanged at `false` across all entries).
- `src/test/migration/e2e/journey-registry.ts`: updated `CJ-NOTIFICATION-DELIVERY` `blockerReason` only (`status` unchanged at `FUTURE_CONTEXT_REQUIRED`).

## Slice commits

| Slice | Commit | Scope |
|---|---|---|
| `W11-C` | pre-tail (`ca`/`7d` baseline) | Contracts & conformance goldens (`game-core.finalize-session`, `game.session.completed`, `notification.created`) |
| `W11-G` | pre-tail | `FinalizeGameSession`, transactional `game_outbox`, `finishSessionOutcome` |
| `W11-N` | pre-tail | `services/notifications-api` greenfield service, worker, mock push/email channels |
| `W11-S` | pre-tail | Social moderation (`social_moderators`, reports, actions, CLI) & `social_outbox` |
| `W11-P` | `5771b27e` | `settings_refresh_schedule` split & backfill (15 files incl. deletion of `temporary-core-settings-repository.ts`) |
| `W11-I` | `01dc18ce` | `@kpss/external-integrations` SSRF/OAuth/webhook/envelope boundary library (17 files) |
| `W11-R` + brief §7 | `cd66cacf` | Game/social backbone relays, notifications consumer, `C-6`/`C-7`, governance registration (29 files) |
| `W11-CD` | `8e5fcb1e` | Published-plane contract doc, contract test, `/notlar` filesystem fence (3 files) |
| `W11-X` | `d43364fc` | Cross-service Node domain E2E harness (`J1–J5`) (5 files) |
| `W11-V` | `8bc571be` | Evidence collector & `W11-V` readiness gate (3 files) |
| `W11-O` | pending | Closure docs, §4H ledger, §M5/§M6/§M25/§M26.1/§M42 notes, governance/journey-registry masked metadata (7 files) |
