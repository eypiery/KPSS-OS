# Wave 10 — DEV_READY Closure Record

Status date: 2026-12-15. Normative sources: `MIGRATION_ROADMAP.md` §M24 (Wave 10 — AI Boundary Hardening), §M42 (AI row), §M44 (AI boundary completion criteria), §M8.1 (dual-gate local qualification vs external certification model). Execution sources: `WAVE10_EXECUTION_BRIEF.md` (`D-W10-1`–`D-W10-19`, `L-1`–`L-4`, `W10-A1` through `W10-O`). This file records the local qualification state of Wave 10 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `78701304891bc09b720ee745a9b2c5dce2ecf327` (`main`, after `W10-H` tail and slice commits).

> **Wave 10 status: `DEV_READY` — PASS, CLOSED (2026-12-15); open owner, product, and safety items (`D-W10-1..19`, carved-out scope) remain carved out (`W10-OWN-1..5`, `W10-HUM-*`), and external gates remain deferred to `DEFERRED_EXTERNAL_GATES.md` §4I.** Closed on the local evidence of the single `EV10` run at `78701304891bc09b720ee745a9b2c5dce2ecf327` (52/52 commands exit 0, 101 indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty, zero skipped / zero failing tests across all 48 cited W10 files including live PostgreSQL 17 equivalence) and the `W10-G` readiness gate run (`verdict: PASS`, `identity.current: true`, `findings: []`), recorded under `W10-OWN-CLOSURE` (decided 2026-12-15 by delegated owner authority). `DEV_READY(10)` is a local, non-authoritative qualification using fake providers and local services with synthetic credentials only (flags off by default, Core orchestration remains the fallback path, no production deployment, no stage is `EXTERNAL_CERTIFIED`), qualifying only what `§M8.1` permits; every gate in `DEFERRED_EXTERNAL_GATES.md` §4I stays `EXTERNAL` (`DEFERRED` or `BLOCKED`). Legacy `ai-platform` stays `LEGACY_AUTHORITY`, `src/lib/migration/contexts.ts` adds no entry (`D-W10-11`), and no context holds `TARGET_AUTHORITY` (`architecture-boundaries.test.ts`).

## Delegated owner decisions, carve-outs & open policies (`W10-OWN-*`, `W10-HUM-*`, `D-W10-*`)

| Id | Scope / Policy note | Status | Notes |
|---|---|---|---|
| `W10-OWN-CLOSURE` | `DEV_READY(10)` local closure on `EV10` (`78701304891bc09b720ee745a9b2c5dce2ecf327`, `evidence-index.json` sha256 `e771774db28360c2368177a55eabf128d99246ecd7017d5e4837a1a69645c8ad`) and `W10-G` gate (`verdict: PASS`, sha256 `a590498adf183a919cab49e4faf088489b1fd4a522291aa2646a2fac04615d05`). Decided 2026-12-15 by delegated owner authority. | `DONE_LOCAL` | Closes Wave 10 locally (`DEV_READY(10)` — `PASS`, `CLOSED`, non-authoritative, fake providers, local services only); `ai-platform` keeps `LEGACY_AUTHORITY`. |
| `W10-OWN-1` | Learning fields (`weakTopics`, `priorityTopics`, `waBacklogCount`, `srBacklogCount`) stay fetched via approved `progress-api` `ai-context` Query (`D-W10-3`) because Wave 7 Learning is shadow-only; projection-only consolidation waits for a stable Learning read path. | `CARVED_OUT` | Open owner work under `W10-OWN-1`. |
| `W10-OWN-2` | Multi-Preparation resolution on AI tool execution scope (`unresolvedAiToolScope`) stays single-Preparation / server-derived (`W10-OWN-2`). | `CARVED_OUT` | Open owner work under `W10-OWN-2`. |
| `W10-OWN-3` | Core AI orchestration (`src/application/ai/**`, `src/lib/ai/**`) remains retained untouched as the flag-off fallback until `W10-EXT-CUTOVER` (`D-W10-4`, `D-W10-17`). | `CARVED_OUT` | Retained fallback under `W10-OWN-3`. |
| `W10-OWN-4` | Real Planner Command tool binding (`services/ai-api/src/tools/bindings/planner-bindings.ts`) remains empty (`[]`) and `CJ-AI-TOOL-MUTATION` stays `FUTURE_CONTEXT_REQUIRED` because Wave 8 (`platform-planner`) shipped no AI-callable Command endpoint; tool gateway is proven locally against `FakeOwnerCommand`. | `CARVED_OUT` | Open owner work under `W10-OWN-4`. |
| `W10-OWN-5` | Post-submit released-review projection (§AI17, `D-W10-9` / `D-W9-8`) remains carved out because Wave 9 shipped no released-review projection. | `CARVED_OUT` | Open owner work under `W10-OWN-5`. |
| `W10-HUM-TOOL-CONFIRMATION-POLICY` | Final production tool confirmation mode (default `confirm_required`, `D-W10-10`). | `CARVED_OUT` | Remains open (`NEEDS_HUMAN`). |
| `W10-HUM-EVAL-THRESHOLDS` | Offline/live model evaluation quality thresholds before cutover. | `CARVED_OUT` | Remains open (`NEEDS_HUMAN`). |
| `W10-HUM-PROVIDER-TOOL-CALLING` | Provider native tool-calling vs structured JSON parser (`D-W10-14`). | `CARVED_OUT` | Remains open (`NEEDS_HUMAN`). |
| `W10-HUM-COACH-SAFETY-MODE` | Coach critic safety posture (Core parity default vs strict input/output gating, `D-W10-14`). | `CARVED_OUT` | Remains open (`NEEDS_HUMAN`). |

## Exit criteria (`§M24` / `§M44` / `WAVE10_EXECUTION_BRIEF.md` §5 — 11 gate items)

Every `PASS` and `DONE_LOCAL` row cites `scripts/w10/ai-boundary-gate.ts` (`W10-G`) and sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0`).

| §M24 / §5 item | Disposition | Gate item id | Evidence & Notes |
|---|---|---|---|
| 1. No AI foreign-context fan-out (`read-api` projection + approved owner Queries, `D-W10-2`, `D-W10-3`) | `DONE_LOCAL` | `no-foreign-context-fanout` | Proven locally with fake providers and in-process/PG17 `read-api` (`W10-OWN-1`, `W10-OWN-3`; deployed path deferred). |
| 2. AI mutations route through owner Commands (`operationId`, confirm-before-commit, server scope, caller ceiling) | `DONE_LOCAL` | `ai-mutations-via-owner-commands` | Proven locally on `FakeOwnerCommand` + caller ceilings across `progress`, `exams`, `settings`, `planner`, `read-api` (`W10-OWN-4`, human policy & cutover deferred). |
| 3. Retrieval from published planes only (public delivery manifest/artifacts, zero secure kinds) | `DONE_LOCAL` | `retrieval-published-planes-only` | Lexical retrieval proven locally over `content-api` baked generation (`W10-EXT-RETRIEVAL-SCALE` deferred). |
| 4. Orchestration consolidated in `ai-api` (`StandaloneAiService` replaced, strict safety `/v1/chat` re-host, coach route behind flag) | `DONE_LOCAL` | `orchestration-consolidated-in-ai-api` | Proven locally with fake providers; Core fallback retained (`W10-OWN-3`), safety mode remains open (`NEEDS_HUMAN`), production switch deferred to `W10-EXT-CUTOVER`. |
| 5. AI outage does not block Learning / Planner / Assessment / Settings / Content | `PASS` | `ai-outage-does-not-block-owners` | `w10-ai-import-fence`, `w10-ai-outage-isolation`, `w10-ai-boundary-e2e` case (e) all green. |
| 6. No foreign-domain DB access in `ai-api` (flag-on path) | `DONE_LOCAL` | `no-foreign-domain-db-access` | Zero foreign DB access on flag-on `ai-api`; Core `context.ts` fallback kept behind flag until `W10-EXT-CUTOVER` (`W10-OWN-3`). |
| 7. Secure assessment material never enters learner AI (§AI17) | `DONE_LOCAL` | `secure-assessment-material-excluded` | `retrieval-boundary`, `answer-key-leak`, `w10-retrieval-published-plane` green (`W10-OWN-5`). |
| Contracts, curriculum, boundaries and `W10-G` gate suite green | `PASS` | `contracts-curriculum-and-gate-checks` | `test:boundaries`, `contracts:check`, `curriculum:check`, `w10-ai-boundary-gate` green. |
| `ai-platform` stays `LEGACY_AUTHORITY` with zero `MIGRATION_CONTEXTS` edit (`D-W10-11`) | `PASS` | `ai-platform-governance-legacy-authority` | `test:boundaries` + `architecture-boundaries` green; `targetProvisioned = false` everywhere. |
| Open human policy decisions (`§6 NEEDS_HUMAN`) | `CARVED_OUT` | `w10-hum-decisions-open` | Recorded defaults only (`D-W10-10`, `D-W10-14`); human sign-off remains open across all four `W10-HUM-*` items. |
| Deferred external certification gates (`§6 DEFERRED_EXTERNAL_GATES`) | `EXTERNAL` | `w10-ext-deferred-gates` | Local qualification uses fake providers, local services, and synthetic credentials only; all 7 `W10-EXT-*` gates stay deferred in `DEFERRED_EXTERNAL_GATES.md` §4I. |

## Gate results (`EV10` and `W10-G` real run; local Windows mirror, PG17 — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV10`) | `npx tsx scripts/w10/collect-evidence.ts --live-pg-url <PG17 lane URL>` on clean mirror `C:/Projects/.kpss-gate` against live PG17 lane `127.0.0.1:54371`; 52/52 commands exit 0. |
| `evidenceCommit` | `78701304891bc09b720ee745a9b2c5dce2ecf327` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:/Projects/_evidence/w10/evidence-index.json`, sha256 `e771774db28360c2368177a55eabf128d99246ecd7017d5e4837a1a69645c8ad`, 101 entries (52 command/test logs + 49 vitest JSON reports covering all 48 cited W10 files + full vitest run with 0 failures and 0 skipped in targeted/live-PG files). |
| `W10-G` gate JSON | Archived at `C:/Projects/_evidence/w10/w10-gate-report.json`, sha256 `a590498adf183a919cab49e4faf088489b1fd4a522291aa2646a2fac04615d05`: `verdict: PASS`, `identity.current: true`, `findings: []`, `postEvidenceDiff: []`, `docs.findings: []`, 11/11 items evaluated (3 `PASS`, 6 `DONE_LOCAL`, 1 `CARVED_OUT`, 1 `EXTERNAL`). |

## Governance metadata (changed by `W10-O` inside `W10-G` AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: updated `ai-platform.currentAuthority` and `ai-platform.notes` inside `migrationGovernance` to record `DEV_READY(10)` local qualification (`LOCAL / DEV only`, `non-authoritative`, `carved out`, `no stage is EXTERNAL_CERTIFIED`) while keeping `migrationState: "LEGACY_AUTHORITY"`.
- `src/test/architecture-boundaries.test.ts`: extended the single closure-coupling test matching `^keeps the Wave .* governance notes truthful` with Wave `10` (`W10-OWN-CLOSURE`, `["ai-platform", 10]`).
- `src/lib/migration/contexts.ts`: untouched per `D-W10-11`.

## Key commits (`Batch 11` + tail)

| Slice | Commit | Scope |
|---|---|---|
| `W10-H` (code) | `3c2725f8` | `AI_PLATFORM_READ_ONLY_CALLER_IDS` fail-closed caller ceiling in `service-auth` & opted-in owner routes |
| `W10-P` | `6ee1caa2` | `read-api` AI learner-context read model, HTTP route, scope fence & live-PG equivalence |
| `W10-K` | `960f4def` | Projection-first local profile & Planner tool binding carve-out (`W10-OWN-4`) |
| `W10-X` | `5ff99ab6` | Cross-service local AI boundary & outage isolation E2E proof |
| `W10-G` | `58388bde` | Wave 10 evidence collector & AI boundary readiness gate |
| `W10-H` (tail) + `A2` L-3 | `78701304` | `ai-api` `realCallerBindings`, `docker-compose.services.yml` defaults & scope fence |
