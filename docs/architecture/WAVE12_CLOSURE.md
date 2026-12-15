# Wave 12 — DEV_READY Closure Record

Status date: 2026-12-15. Normative sources: `MIGRATION_ROADMAP.md` §M26 (Wave 12 — Realtime Game / Go), §M9.7 (Go introduction foundation requirements), §M42 (Go Realtime Game row), §M44 (Go deferral/introduction rule), §M8.1 (dual-gate local qualification vs external certification model). Execution sources: `WAVE12_EXECUTION_BRIEF.md` (`D-W12-1`–`D-W12-21`, `C1`–`C10`, `W12-C` through `W12-O`), `REALTIME_GAME_LOAD_PLAN.md`, `WAVE12_GO_MODULES.json`. This file records the local qualification state of Wave 12 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `92c3b67c601c632566cf7dbe773ce6faf04babae` (`main`, after all 12 `W12-*` slice commits and `W12-C` registry completion).

> **Wave 12 status: `DEV_READY` — PASS, CLOSED (2026-12-15); open owner and product items (`W12-OWN-1..6`, carried `W11-OWN-5`/`W11-OWN-9`/`W11-OWN-11`) are carved out, and `W12-EXT-*` external gates are deferred to `DEFERRED_EXTERNAL_GATES.md` §4J.** Closed on the local evidence of the single `EV12` run at `92c3b67c601c632566cf7dbe773ce6faf04babae` (`39/39` commands exit `0`, `74` indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty, Go `go1.27.4 windows/amd64` `go mod verify` / `gofmt -l .` / `go vet ./...` / `go test ./...` across 14 Go packages green, all 32 cited Vitest files including all 7 live PostgreSQL 17 suites green with zero skipped and zero failures in targeted runs; `-race` gap deferred to `W12-EXT-HOSTED-CI` under `W12-HUM-CGO: absent` / `D-W12-21`) and the `W12-V` realtime readiness gate (`verdict: PASS`, `devReady: PASS`, `goRequired: true`, `identity.current: true`, `findings: []`), recorded under `W12-OWN-CLOSURE` (decided 2026-12-15 by delegated owner authority). `DEV_READY(12)` is a `LOCAL / DEV only`, non-authoritative qualification only (`GAME_RESERVE_COMMAND_ENABLED` and `GAME_FINALIZE_COMMAND_ENABLED` off by default, stdlib-only Go server, no production deployment, no stage is `EXTERNAL_CERTIFIED`), qualifying only what `§M8.1` permits. Legacy `game-api` and `realtime-game` both remain `LEGACY_AUTHORITY`, `src/test/migration/e2e/journey-registry.ts` and `src/lib/migration/contexts.ts` are untouched (`targetProvisioned = false`), and zero contexts hold `TARGET_AUTHORITY`.

## Owner decisions (`## 7.` of `WAVE12_EXECUTION_BRIEF.md`), carve-outs & carried TBDs

| Id | Scope / Policy note | Status | Disposition |
|---|---|---|---|
| `W12-OWN-CLOSURE` | `DEV_READY(12)` local closure on `EV12` (`92c3b67c601c632566cf7dbe773ce6faf04babae`, `evidence-index.json` sha256 `401a0e990692bfa8ffea1b9cbcb41e4b1aa5842665460b633f8a69cb86a50d2f`) and `W12-V` gate (`verdict: PASS`, sha256 `806a3b5507051af638d62e461652bd4a0f5eb352f79f045a9a42cbdd7b56f714`). Decided 2026-12-15 by delegated owner authority. | `DONE_LOCAL` | Closes Wave 12 locally (`DEV_READY(12)` — `PASS`, `CLOSED`, non-authoritative, off by default); `realtime-game` and `game-core` stay `LEGACY_AUTHORITY`. |
| `W12-HUM-SCOPE` | Realtime game local scope recorded as `enabled` in `WAVE12_EXECUTION_BRIEF.md` `## 7.` for full TS + Go `DEV_READY(12)` qualification. | `DONE_LOCAL` | Recorded `enabled` for local qualification; production cohort rollout deferred to `W12-EXT-CANARY` / `W12-EXT-CUTOVER`. |
| `W12-HUM-GO` | Go toolchain (`go version go1.27.4 windows/amd64`) recorded as `approved` in `WAVE12_EXECUTION_BRIEF.md` `## 7.` and executed fail-closed (`W12_GO_REQUIRED=1`). | `DONE_LOCAL` | Verified `go mod verify`, `gofmt -l .`, `go vet ./...`, `go test ./...`, and Go cross-language PG17 runs. |
| `W12-HUM-GO-DEPS` | Go dependencies recorded as `approved` (`WAVE12_GO_MODULES.json` = `[]`, stdlib-only `go.mod` with zero third-party requires). | `DONE_LOCAL` | Verified zero external Go modules. |
| `W12-HUM-CGO` | C compiler (`cgo` / `-race`) recorded as `absent` on Windows runner (`D-W12-21`). | `CARVED_OUT` | Race-detector execution deferred to Linux hosted CI under `W12-EXT-HOSTED-CI`. |
| `W12-OWN-1` | Multiplayer / rooms / ratings scope beyond single-player `realtime-game` protocol (`D-W12-1`). | `CARVED_OUT` | Product TBD; out of Wave 12 scope. |
| `W12-OWN-2` | Optional UUIDv7 finalization field (`D-W12-12`). | `CARVED_OUT` | Future refinement; UUIDv4 + `finalizationVersion` active. |
| `W12-OWN-3` | Explicit abandon command beyond disconnect/leave/expiry (`D-W12-8`). | `CARVED_OUT` | Deferred product command. |
| `W12-OWN-4` | Late-finalize product rule after `expiresAt` vs §RT23 "not lost" and §O36 row 11 success window, incl. D-W12-17 expiry default (`Game Core` preserves `FINALIZABLE_STATUSES` without expiry check, `D-W12-8`). | `CARVED_OUT` | Preserves committed Wave 11 Game Core semantics; open owner rule. |
| `W12-OWN-5` | Compose service entry for `services/realtime-game`. | `CARVED_OUT` | Standalone binary/process harness verified locally; runtime compose wiring deferred to deployment/Final Phase. |
| `W12-OWN-6` | Background session sweeper moving stale `active` sessions to `expired`. | `CARVED_OUT` | No sweeper mutates `expired` today. |
| `W11-OWN-5`, `W11-OWN-9`, `W11-OWN-11` | Carried from Wave 11 (`WAVE11_CLOSURE.md`): general realtime transport (§RT4), Game UI wiring, `game.session.completed` consumer/relay wiring. | `CARVED_OUT` | Inherited open owner work. |

## Exit criteria (`§M9.7` / `§M26` / `WAVE12_EXECUTION_BRIEF.md` §5 — 15 rows)

Every `PASS` row cites `scripts/w12/realtime-readiness-gate.ts` (`W12-V`, `--go-required`) and sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0`).

| Row | Criterion | Status | Evidence |
|---|---|---|---|
| `E1` | Neutral realtime session protocol & reserve command exist, union-free, regenerated to TS/Go/Kotlin/Java (`§M9.7` item 1) | `PASS` | `contracts:check`, `realtime-game-protocol-contract`, `game-reserve-realtime-session-contract`, `neutral-contracts` (`W12_GO_REQUIRED=1`). |
| `E2` | Authenticated handshake binds identity from verified `sub`; mismatch on resume terminates (`§RT14`, `§SEC28.4`) | `PASS` | `w12-model-state-machine`, `go-test` (`internal/auth`, `internal/transport`, `internal/session`). |
| `E3` | Duplicate `FinalizeGameSession` and duplicate reserve produce 1 durable effect (incl. two owners after rebind) | `PASS` | `game-reserve-idempotency`, `game-reserve.live-pg`, `w12-finalize-client-ref`, `w12-reserve-client-ref`, `w12-finalize-harness.live-pg`, `w12-owner-race.live-pg`, `w12h/w12-harness-report.json`. |
| `E4` | One authoritative owner per session (`user` vs `realtime`); user routes cannot finalize realtime sessions (`§M26.3`) | `PASS` | `game-realtime-owner-guard`, `game-finalize-internal-route`, `game-finalize-domain`, `game-finalize.live-pg`, `w12h/w12-harness-report.json`. |
| `E5` | State machine parity Go == TS model across all conformance scenarios (`§M9.7` item 3) | `PASS` | `w12-model-state-machine`, `w12-model-scenarios-golden`, `w12-model-generated-parity`, `go-test` (`parity_test.go`). |
| `E6` | Class-C checkpoint / rebind / safe-terminate with zero durable effect after safe-terminate (`§RT22`) | `PASS` | `w12-model-state-machine`, `w12-finalize-harness.live-pg`, `w12h/w12-harness-report.json`, `go-test` (`internal/checkpoint`, `internal/lease`, `internal/session`). |
| `E7` | Finalize retries durable via journal; `pending_confirmation` never reported as success (`§RT23`) | `PASS` | `w12-finalize-client-ref`, `w12-pending-confirmation.live-pg`, `w12h/w12-harness-report.json`, `w12-go-finalize-cross.live-pg`, `go-test` (`internal/journal`, `internal/client`). |
| `E8a` | No DB credential, driver, or Game Core DB name can enter Go tree (static fence + 13 bite fixtures, `§SEC28.2`, `§M43`) | `PASS` | `w12-realtime-go-fence`. |
| `E8b` | Real Go tree holds none and refuses `*DATABASE_URL` env vars at startup (`forbidden_env.go`) | `PASS` | `w12-realtime-go-fence`, `go-test` (`internal/config`). |
| `E9` | Per-node caps, overload rejection, graceful drain, OTel/§O22 metrics locally (`§M9.7` items 6–8) | `PASS` | `w12-model-state-machine`, `w12-load-driver`, `w12l/w12-load-report.json`, `go-test` (`internal/caps`, `internal/drain`, `internal/telemetry`). |
| `E10` | Local load/soak run (`connection-storm`, `steady-soak`, `cap-saturation`, `drain-under-load`) with finalize p95 <= 5000 ms (`§O36` row 11) | `PASS` | `w12-load-driver`, `w12l/w12-load-report.json`, `w12-go-load.live-pg`. |
| `E11` | Real `go vet ./...`, `go test ./...`, `gofmt -l .`, `go mod verify` ran (`D-W12-14`); `-race` gap recorded (`D-W12-21`) | `PASS` | `neutral-contracts`, `commands/go-vet.log`, `commands/go-test.log`, `commands/go-fmt.log`, `commands/go-mod-verify.log`. |
| `E12` | Everything new off by default; zero `TARGET_AUTHORITY`; `realtime-game` & `game-core` keep `LEGACY_AUTHORITY` | `PASS` | `game-reserve-flag-off`, `game-reserve-route`, `game-sessions-api`, `game-finalize-route`, `game-api`, `game-db-postgres`, `game-fail-closed-startup`, `game-authority-ddl-parity`, `w12-readiness-gate`, `test:boundaries`. |
| `E13` | Node never proxies game packets; zero answer keys in client-visible protocol messages (`§RT5`, leak ban) | `PASS` | `w12-no-game-proxy-fence`, `answer-key-leak`, `realtime-game-protocol-contract`. |
| `E14` | Legacy live-game path retired (`§M26.2 RET`) | `NOT_APPLICABLE` | No legacy live-game path exists (`WAVE12_EXECUTION_BRIEF` §1 C2). |

## Gate results (`EV12` and `W12-V` real run; local Windows mirror, PG17 + `go1.27.4` — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV12`) | `npx tsx scripts/w12/collect-evidence.ts --live-pg-url <PG17 lane URL> --go-required` on clean mirror `C:/Projects/.kpss-gate` against live PG17 lane `127.0.0.1:54371`; `39/39` commands exit `0` (`go version go1.27.4 windows/amd64`; `-race` not run on Windows due to missing C compiler, gap deferred to `W12-EXT-HOSTED-CI`). |
| `evidenceCommit` | `92c3b67c601c632566cf7dbe773ce6faf04babae` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:/Projects/_evidence/w12/evidence-index.json`, sha256 `401a0e990692bfa8ffea1b9cbcb41e4b1aa5842665460b633f8a69cb86a50d2f`, `74` entries (`39` command/test logs, `33` vitest JSON reports covering all `32` W12 files = `329` targeted/live-PG tests with `0` skipped and `0` failures + clean `vitest-full.json`, `w12h/w12-harness-report.json`, `w12l/w12-load-report.json`). |
| `W12-V` gate JSON | Archived at `C:/Projects/_evidence/w12/w12-gate-report.json`, sha256 `806a3b5507051af638d62e461652bd4a0f5eb352f79f045a9a42cbdd7b56f714`: `verdict: PASS`, `devReady: PASS`, `goRequired: true`, `identity.current: true`, `findings: []`, `postEvidenceDiff: []`, `15` rows (`E1`–`E13` = `PASS`, `E14` = `NOT_APPLICABLE`). |

## Governance metadata (changed by `W12-O` inside `W12-V` AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: updated `realtime-game.currentAuthority`/`notes` and `game-core.currentAuthority`/`notes` inside `migrationGovernance` to record `DEV_READY(12)` local qualification (`LOCAL / DEV only`, `non-authoritative`, `off by default`, `no production deployment`, `carved out`, `no stage is EXTERNAL_CERTIFIED`) while preserving `migrationState: "LEGACY_AUTHORITY"` and Wave 11 assertions.
- `src/test/architecture-boundaries.test.ts`: extended the single closure-coupling test matching `^keeps the Wave .* governance notes truthful` with Wave `12` (`W12-OWN-CLOSURE`, `["realtime-game", 12]`, `["game-core", 12]`).
- `src/test/migration/e2e/journey-registry.ts` and `src/lib/migration/contexts.ts`: untouched per `WAVE12_EXECUTION_BRIEF.md` §3.2 / R0 #13.

## Slice commits (`Batch 12`)

| Slice | Commit | Scope |
|---|---|---|
| Brief / Lead Docs | `9e6b5c27` | `WAVE12_EXECUTION_BRIEF.md` (`## 7.` owner approvals) & `WAVE12_GO_MODULES.json` (`[]`) |
| `W12-C` | `cc3803f4`, `92c3b67c` | `realtime-game-protocol.v1` + `reserve-realtime-session.v1` schemas, codegen targets, & `selected-preparation-contract` allowlist |
| `W12-S` | `57685998` | Pure TS reference state machine, Class-C checkpoint/lease/expiry/caps model & scenario golden |
| `W12-G` | `ee857f34` | `game-api` migration `0003`, off-by-default `POST /v1/internal/game/realtime-sessions`, & single-owner authority guard |
| `W12-H` | `928651f9` | Reference reserve/finalize clients, local stack launcher & PG17 harness suites |
| `W12-F` | `1387d153` | Go DB-isolation fence & Core no-game-proxy fence with bite fixtures |
| `W12-L` | `0a38f53c` | WebSocket load/soak plan & TypeScript load driver |
| `W12-GA1` | `8968cb58` | Stdlib Go module foundation (`auth`, `caps`, `config` incl. `forbidden_env`, `drain`, `health`, `telemetry`) |
| `W12-GA2` | `a51e973d` | Go binary protocol codec & WebSocket transport |
| `W12-GB` | `950414e5` | Go session state machine, Class-C checkpoint, lease, scoring & TS scenario parity |
| `W12-GC` | `e72a8bb2` | Go Game Core reserve/finalize clients, durable journal, wired binary & cross-language PG17 runs |
| `W12-V` | `70b377b3` | Wave 12 evidence collector & realtime readiness gate |
