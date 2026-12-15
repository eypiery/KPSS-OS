# Wave 13 — DEV_READY Closure Record

Status date: 2026-12-15. Normative sources: `MIGRATION_ROADMAP.md` §M27 (Wave 13 — Legacy Retirement / Enforcement), §M2.3 (Core `ACTIVE_RESIDUAL` state), §M9.3 (Core `domain_outbox` reconciliation), §M28 (DB ownership audit), §M30 (auth/workload identity), §M31 (cron transition), §M35 (writer fencing), §M39 (migration credentials), §M40 (deletion workflow), §M41 R17, §M44 (completion definition), and §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`). Execution sources: `WAVE13_EXECUTION_BRIEF.md` (`C1`–`C11`, `D-W13-1`–`D-W13-15`, `W13-P` through `W13-O`) and `WAVE13_RETIREMENT_PLAN.md` (`R-01`–`R-33`, 17 contexts + 2 shared capabilities). This file records the local qualification state of Wave 13 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `b0b3f2342f678b60a25f0c3850cfd9ec174d38bd` (`main`, Path A after `W12-O` `c090e69dc13fccad71f2b0639c4a43f09a9db08a` and all Wave 13 slices).

> **Wave 13 status: `DEV_READY(13)` — `PARTIAL`, CLOSED (`2026-12-15`); local preparation only; zero retirements; every retirement row `EXTERNAL`.** Closed on the local evidence of the single `EV13` run at `b0b3f2342f678b60a25f0c3850cfd9ec174d38bd` (`33/33` indexed entries exit `0`, `porcelainAtStart` / `porcelainAtEnd` empty outside `docs/**`, all `14` cited W13 Vitest files incl. all `5` live PG17 lanes green with zero skipped and zero failures) and the `W13-CG` retirement-readiness gate (`verdict: PASS`, `pathMode: "A"`, `identity.current: true`, `findings: []`, `postEvidenceDiff: []`, `blockedRows: 33`, `routeToOwningO: []`, `docs.findings: []`), recorded under `W13-OWN-CLOSURE` (decided `2026-12-15` by delegated owner authority; `E7` = `PARTIAL` due to `W13-F-F5-OUTSIDE-IMAGE`). `DEV_READY(13)` is **local preparation only** and is **not `EXTERNAL_CERTIFIED`**: zero tables, schemas, roles, credentials, routes, cron entries, identity maps, or adapters are removed locally, and **zero retirements** occurred (`D-W13-1`). All `17` `migrationGovernance` contexts remain `LEGACY_AUTHORITY`, zero contexts hold `TARGET_AUTHORITY` / `LEGACY_READ_ONLY` / `LEGACY_RETIRED`, `contexts.ts` keeps `targetProvisioned: false` across all entries, and all `18` `W13-EXT-*` gates stay deferred/blocked in `DEFERRED_EXTERNAL_GATES.md` §4K. `DEV_READY(13)` does not authorize any physical retirement step, `TARGET_AUTHORITY`, production migration, credential revocation, or the §M44 `"TARGET MIGRATION COMPLETE"` claim (§M8.1, §M27).

## Owner decisions (`D-W13-*`), human items (`W13-HUM-*`) & inherited decisions

| Id | Scope / Policy note | Status | Disposition |
|---|---|---|---|
| `W13-OWN-CLOSURE` | `DEV_READY(13)` local closure on `EV13` (`b0b3f2342f678b60a25f0c3850cfd9ec174d38bd`, `evidence-index.json` sha256 `f9856f048f2f434cbe5ca63447af1a817d26c3b55d363ebb1afc5b6af6e626a2`) and `W13-CG` gate (`verdict: PASS`, sha256 `6a5009c3597194ce11d3aa8f5f1e2db6b2d47d030360374b0a5b897acd46d782`). Decided `2026-12-15` by delegated owner authority. | `DONE_LOCAL` | Closes Wave 13 locally (`DEV_READY(13)` — `PARTIAL`, `CLOSED`, **local preparation only; zero retirements**); `E7` stays `PARTIAL` (`W13-F-F5-OUTSIDE-IMAGE`); all `17` contexts stay `LEGACY_AUTHORITY`. |
| `D-W13-1`..`D-W13-15` | Local prep scope, W12 coupling (`DEV_READY(12)` PASS at `c090e69d`), legacy-code import-edge ratchet, auth-census ratchet (`4`/`5`/`1`/`41`) + report-only `RPT_USERID_DELEGATION`, read-only local `w13_scratch_*` dry-run tools, zero `W13-O` governance edits, F-JSONB tolerant-reader preservation, Core KE probe-first rule, F5 script fix (`W13-F-F5-OUTSIDE-IMAGE` open), W6 F1–F4 deferred, §4K letter, Path A in SW11, `node-event-backbone` (`EVENT_BACKBONE_DATABASE_URL`) registration. | `DONE_LOCAL` | Applied in W13 slices and verified by `W13-CG` (`W13-K-fix`: not needed — live probe returned `payload=object`, `envelope=object`, `stringRowBehavior=refuses`). |
| `W13-HUM-W12-STATUS` | Plan Wave 12 or formally defer Go `realtime-game` (§M44). | `DONE_LOCAL` | Satisfied by `DEV_READY(12)` = `PASS, CLOSED` (`WAVE12_CLOSURE.md`, `W12-O` `c090e69d`); `W12-HUM-GO: approved`. |
| `W13-HUM-DEAD-CODE` | Rule whether deleting `allowedLegacyFiles` (`R-22`) & dropped Drizzle exports (`ai-coach`, `daily-metrics`, `R-21`) is local hygiene or `EXTERNAL` retirement. | `NEEDS_HUMAN` | Kept in repo; runtime import edges ratcheted (`W13-C1` `legacy-import-edges.baseline.json`, `24` edges). |
| `W13-HUM-ANSWER-KEY` | Assign owner wave for W6 `F1`–`F4` (`internal-game`, cog01 `/ders`, `game_sessions.items`). | `NEEDS_HUMAN` | Untouched by Wave 13 (`D-W13-10`); recommended for Wave 12/Game or dedicated hardening slice. |
| `W13-HUM-WORKBOOK-TARGET` | `workbook_cards` target owner (`R-12`): Content Delivery or Knowledge Engine. | `NEEDS_HUMAN` | Stays Core-resident (`FUTURE_EXTRACTION_CANDIDATE`, live in `src/application/workbook.ts`). |
| `W13-HUM-RATE-LIMIT-OWNER` | `write_rate_limits` target capability owner (`R-18`). | `NEEDS_HUMAN` | Stays Core-resident (`ACTIVE_RESIDUAL`). |
| `W13-HUM-DISPATCHER-OWNER` | Owner for building the §M31 cron dispatcher (`D5`, `R-07`). | `NEEDS_HUMAN` | Vercel `/api/cron/nightly` stays intact. |
| `W13-HUM-RETIREMENT-OWNERS` | Production retirement owners for `exams-api` (§M4.12) & `planner-api` adapter (`R-01`, `R-02`, `R-22`). | `NEEDS_HUMAN` | Marked TBD in `WAVE13_RETIREMENT_PLAN.md` until production cutover. |
| Inherited (`W3`–`W12`) | `W3-OWN-2` (real topic→concept map), `W5-F21` (Java KE validator port), `W5-F22` (`ke_role` RFC), `W7-HUM-*`, `W8-HUM-PROGRAM-CYCLE`, `W8-HUM-SEALED-DAY-POLICY`, `W10-HUM-*`, `W11-HUM-C7`, `W12-HUM-CGO` (`-race` on Windows), `W12-OWN-1..6`. | `NEEDS_HUMAN` / `CARVED_OUT` | Unchanged as recorded in `WAVE3_CLOSURE.md`–`WAVE12_CLOSURE.md`. |

## Exit criteria (`WAVE13_EXECUTION_BRIEF.md` §5 — 11 rows, `E1`–`E11`)

Every `PASS` / `PARTIAL` row cites `scripts/w13/retirement-readiness-gate.ts` (`W13-CG`) and sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0` in targeted and solo live-PG17 runs; Wave 13 brief §5 defines `E1`–`E11`, with no `E12`–`E14` rows).

| Row | Exit criterion | Status | Evidence & Notes |
|---|---|---|---|
| `E1` | Retirement plan (`WAVE13_RETIREMENT_PLAN.md`) covers every §M27 row and every C4 row (`R-01`–`R-33`), with literal precondition gate IDs (`§4K` + W0–W11 IDs) and per-context §M27 steps 1–9 | `PASS` | `W13-P`; `w13-retirement-readiness-gate` (`14/0/0`) test 4; `W13-CG` check (c) (`33/33` `blockedRows`, `0` `UNKNOWN_GATE`). |
| `E2` | Auth surface inventoried (non-comment literals **and** helper symbols); growth blocked (§M27 step 8 early form); `userId`-param delegation inventoried (`RPT_USERID_DELEGATION`, report-only) | `PASS` | `w13-auth-census-tooling` (`6/0/0`, tests 1–6); `w13-auth-census` (`4/0/0`, tests 1, 5–7; `LIT_SERVICE_AUTH=4`, `LIT_SERVICE_ROLE=5`, `LIT_USER_ID=1` `REDACTION_LIST` only / `0` `RUNTIME`, `SYM_SERVICE_AUTH=41`); `w13-auth-census-cli` (`exitCode: 0`). |
| `E3` | Connection audit sees injected env reads (`env.X`, `*Env.X`, `env["X"]`, destructuring) and every hit is owned (`node-event-backbone` / `EVENT_BACKBONE_DATABASE_URL`, `D-W13-15`) | `PASS` | `w13-db-connection-audit` (`6/0/0`, tests 1–6: `11` clean injected hits across `getDbAuditFiles`, `0` violations); `test-boundaries` (`exitCode: 0`). |
| `E4` | Dry-run tools (`drop-plan`, `identity-map-archive`, `revocation-checklist`, `scratch-guard`) proven non-destructive (`BEGIN TRANSACTION READ ONLY`) and local-only (`w13_scratch_*`) | `PASS` | `w13-dry-run-tools` (`5/0/0`, unit 1–5); `w13-dry-run-tools.live-pg` (`5/0/0`, live 1–5 on `127.0.0.1:54371`). |
| `E5` | F-JSONB: new writes are jsonb objects in `analytics-api`, `planner-api`, `exams-api`; legacy string rows still read; `envelope_hash` (`canonicalHash`) unchanged | `PASS` | `w13-analytics-jsonb-shape.live-pg` (`4/0/0`), `w13-planner-jsonb-shape.live-pg` (`4/0/0`), `w13-exams-jsonb-shape.live-pg` (`4/0/0`, tests 1–4 each); stored production rows stay `W13-EXT-JSONB-LEGACY-ROWS`. |
| `E6` | Core KE fact encoding known (`ke-authoring-facts.ts`) and, if defective, fixed with `ke-authoring-relay.ts` parity | `PASS` | `w13-ke-fact-jsonb-probe.live-pg` (`1/0/0`, observed `payload=object`, `envelope=object`, `stringRowBehavior=refuses` with `KeRelayFactRejectedError: ENVELOPE_BYTES_MISMATCH`); `W13-K-fix` not needed (`D-W13-8`). |
| `E7` | F5 script half (`content:start` & CA `start` → `dist/services/content-api/src/index.js`) and W5-F24 (`w5-ke-shadow-e2e` required-mode `fail` in `beforeAll`) closed; F5 outside-image half recorded | `PARTIAL` | `w13-start-script-paths` (`3/0/0`, tests 1–3); `w13-ke-e2e-required-mode` (`4/0/0`); outside-image `@kpss/*` resolution & CA `package.json` `main` remain open as `W13-F-F5-OUTSIDE-IMAGE` (`D-W13-9`). |
| `E8` | Nothing retired: zero W13 migration files, zero protected governance value changes, every context stays `LEGACY_AUTHORITY` | `PASS` | `W13-CG` checks (a), (b) (`DESTRUCTIVE_SCOPE=0`, `SCOPE_OUTSIDE_ALLOWLIST=0`); `w13-retirement-invariants` (`3/0/0`, `17/17` `LEGACY_AUTHORITY`, `daily_metrics.removable=true`, `domain_outbox=ACTIVE_RESIDUAL`, `node-event-backbone`). |
| `E9` | Legacy-code import edges (`allowedLegacyFiles` minus `src/db/`) do not grow (`D-W13-3`) | `PASS` | `w13-legacy-import-edges` (`5/0/0`, tests 1–5 against `legacy-import-edges.baseline.json`, `24` baseline edges). |
| `E10` | Every §M27 physical retirement row (`R-01`–`R-27`) executed | `NOT_APPLICABLE` | **NOT_APPLICABLE locally.** Local preparation only; zero retirements; every physical retirement row is `EXTERNAL` (or `HUMAN` `R-21`) in `WAVE13_RETIREMENT_PLAN.md` and deferred to §4K. |
| `E11` | Prerequisite waves (`DEV_READY(7)`–`DEV_READY(12)`) | `PASS` | `DEV_READY(7)` (`WAVE7_CLOSURE.md`, `bbe306ca`), `DEV_READY(8)` (`WAVE8_CLOSURE.md`, `84a24fcb`), `DEV_READY(9)` (`WAVE9_CLOSURE.md`, `0f2cae55`), `DEV_READY(10)` (`WAVE10_CLOSURE.md`, `78701304`), `DEV_READY(11)` (`WAVE11_CLOSURE.md`, `8bc571be`, E6 PARTIAL), `DEV_READY(12)` (`WAVE12_CLOSURE.md`, `92c3b67c` / `W12-O` `c090e69d`, Go approved & PASS). |

## Findings log (`F1`–`F5` carried + `W13-F-*` findings)

| Id | Finding / Source | Status | Disposition |
|---|---|---|---|
| `F1` | `sectionTitle` in `content-api` `internal-game` payload (`W5-F1` / `WAVE6_CLOSURE.md` F1) | `OPEN (not W13)` | Untouched (`D-W13-10`); tracked under `W13-HUM-ANSWER-KEY`. |
| `F2` | `internal-game` repeated-scope enumeration (`W5-F3` / `WAVE6_CLOSURE.md` F2) | `OPEN (not W13)` | Untouched (`D-W13-10`); tracked under `W13-HUM-ANSWER-KEY`. |
| `F3` | `cog01` (`/ders`) `correctIndex` & unmerged `/notlar` header (`W5-F2` / `W5-F5` / `WAVE6_CLOSURE.md` F3) | `OPEN (not W13)` | Untouched (`D-W13-10`); tracked under `W13-HUM-ANSWER-KEY`. |
| `F4` | `game_sessions.items` answer keys at rest without `contentVersion` (`W5-F4` / `WAVE6_CLOSURE.md` F4) | `OPEN (not W13)` | Untouched (`D-W13-10`); tracked under `W13-HUM-ANSWER-KEY`. |
| `F5` (script half) | Root `content:start` & `services/content-api` `start` script paths (`WAVE6_CLOSURE.md` F5) | `FIXED_LOCAL` | `W13-RA` (`R-33`, `D-W13-9`) aligned both scripts to `dist/services/content-api/src/index.js` matching Dockerfile `CMD`. |
| `W13-F-F5-OUTSIDE-IMAGE` | Outside-image `@kpss/*` resolution & stale `services/content-api/package.json` `main` (`./dist/index.js`) (`WAVE6_CLOSURE.md` F5) | `OPEN` | Recorded (`D-W13-9`); keeps `E7` = `PARTIAL`. |
| `W13-F-KE-JSONB` *(conditional)* | Core KE fact writer/relay string-scalar handling (`D-W13-8`) | `NOT_TRIGGERED (object)` | Live PG17 probe (`w13-ke-fact-jsonb-probe.live-pg`) measured `payload=object`, `envelope=object`, `stringRowBehavior=refuses`; `W13-K-fix` omitted cleanly per `D-W13-8`. |

## Gate results (`EV13` and `W13-CG` real run; local Windows mirror, PG17 — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV13`) | `npx tsx scripts/w13/collect-evidence.ts --live-pg-url <PG17 lane URL>` on clean mirror `C:/Projects/.kpss-gate` against live PG17 lane `127.0.0.1:54371` (`pathMode: "A"`); `33/33` indexed entries exit `0`. |
| `evidenceCommit` | `b0b3f2342f678b60a25f0c3850cfd9ec174d38bd` |
| `baseCommit` (`§7` base HEAD) | `c090e69dc13fccad71f2b0639c4a43f09a9db08a` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:\Projects\_evidence\w13\w13-evidence\evidence-index.json`, sha256 `f9856f048f2f434cbe5ca63447af1a817d26c3b55d363ebb1afc5b6af6e626a2`, `33` entries (`test-boundaries`, `vitest-full` `7151` total / `6945` passed / `0` failed / `206` tolerated skips incl. `5` `LIVE_SKIP_IN_FULL_RUN`, `14` W13 targeted/live-PG17 JSON+log pairs with `0` skipped and `0` failures, `w13-auth-census-cli`, `w13-readiness-gate-report`). |
| `W13-CG` gate JSON | Archived at `C:\Projects\_evidence\w13\w13-gate-report.json`, sha256 `6a5009c3597194ce11d3aa8f5f1e2db6b2d47d030360374b0a5b897acd46d782`: `verdict: PASS`, `pathMode: "A"`, `identity.current: true`, `findings: []`, `postEvidenceDiff: []`, `blockedRows: 33` (`R-01`..`R-33`), `routeToOwningO: []`, `docs.findings: []`. |
| `--docs-only --require-closure` | `npx tsx scripts/w13/retirement-readiness-gate.ts --docs-only --require-closure`: `verdict: PASS`, `findings: []` (verified on final `W13-O` docs). |

## Deferred external gates (`DEFERRED_EXTERNAL_GATES.md` §4K — zero certified externally)

All `18` `W13-EXT-*` gates remain `DEFERRED` or `BLOCKED` (zero `CERTIFIED`):
- `DEFERRED`: `W13-EXT-HOSTED-CI`, `W13-EXT-PROD-BACKUP-BEFORE-RETIRE`, `W13-EXT-IDENTITY-MAP-ARCHIVE`, `W13-EXT-JSONB-LEGACY-ROWS`
- `BLOCKED`: `W13-EXT-PREREQ-CUTOVERS`, `W13-EXT-WRITE-PATH-REMOVAL`, `W13-EXT-CREDENTIAL-REVOCATION`, `W13-EXT-WORKLOAD-IDENTITY-STAGE4`, `W13-EXT-SERVICE-ROLE-RESTRICTION`, `W13-EXT-SIGNED-DELEGATION`, `W13-EXT-CRON-DISPATCHER`, `W13-EXT-EVENT-SCHEMA-RETIREMENT`, `W13-EXT-SHADOW-ADAPTER-REMOVAL`, `W13-EXT-CORE-RESIDUAL-RETIRE`, `W13-EXT-AUTH-USERS-FK`, `W13-EXT-SETTINGS-COLUMNS`, `W13-EXT-AI-FALLBACK-RETIRE`, `W13-EXT-FINAL-CERTIFICATION`

## Governance metadata (`W13-O` zero governance edits per `D-W13-6`)

- `W13-O` edits **zero** files outside `docs/architecture/{WAVE13_CLOSURE,DEFERRED_EXTERNAL_GATES,MIGRATION_ROADMAP,CROSS_WAVE_SCHEDULE,WAVE13_EXECUTION_BRIEF}.md` (`scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, `src/lib/migration/contexts.ts`, and `src/test/migration/e2e/journey-registry.ts` are untouched by `W13-O`).
- Earlier in `Batch 13`, `W13-RA` extended `auditDbConnectionAccess` to injected env objects (`env.X`, `*Env.X`, `env["X"]`, destructuring) and registered `node-event-backbone` (`EVENT_BACKBONE_DATABASE_URL`, `D-W13-15`) without touching `migrationGovernance`, `residualCoreTables`, `allowedLegacyFiles`, or `calleeRegistrySlots` (`W13-CG` check (b) AST-verified).

## Slice commits (`Batch 13`)

| Slice | Commit | Scope |
|---|---|---|
| `W13-P` | `e3698768` | `docs/architecture/WAVE13_RETIREMENT_PLAN.md` (`R-01`–`R-33` + per-context §M27 steps 1–9) |
| `W13-DK` | `eb8c19f3` | `scripts/w13/{drop-plan,drop-plan-render,identity-map-archive,revocation-checklist,scratch-guard}.ts`, `w13-live-pg.ts`, dry-run tests & Core KE jsonb probe |
| `W13-C1` | `d05c6d0e` | `scripts/w13/{auth-census,auth-census-rules,legacy-import-edges}.ts`, `legacy-import-edges.baseline.json` (`24` edges), synthetic & edge-ratchet tests |
| `W13-J1` / `J2` / `J3` | `2f4a17c7`, `96a3a27a`, `21805cbe` | F-JSONB writer fixes + local `w13-jsonb-shape.live-pg.test.ts` in `analytics-api`, `planner-api`, `exams-api` |
| `W13-RA` | `4308282d` | Injected-env DB connection audit + `node-event-backbone` (`D-W13-15`), F5 `content:start`/`start` scripts (`D-W13-9`), W5-F24 `required-mode.ts` |
| `W13-K-fix` *(conditional)* | `N/A` (not needed) | Core KE probe (`w13-ke-fact-jsonb-probe.live-pg`) returned `payload=object`, `envelope=object`, `stringRowBehavior=refuses` |
| `W13-CG` | `45f72061`, `b0b3f234` | `scripts/w13/auth-census.baseline.json` (`4`/`5`/`1`/`41`), `collect-evidence.ts`, `retirement-readiness-gate.ts`, `w13-path-allowlist.ts`, census/gate/invariants tests, vitest-full fixture & timeout fix |
| `W13-O` | pending (head after EV13) | This closure record, `DEFERRED_EXTERNAL_GATES.md` §4K, `MIGRATION_ROADMAP.md` §M2.3/§M9.3/§M27/§M44, `CROSS_WAVE_SCHEDULE.md` SW10/SW11, `WAVE13_EXECUTION_BRIEF.md` §6/§7 |
