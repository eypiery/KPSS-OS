# Wave 12 — execution brief (tech-lead synthesis, rev 2, 2026-11-20)

> Companion to roadmap §M26 (Wave 12 — Realtime Game / Go), plus §M9.7 (Go foundation), §M7 graph/hard-dependency row (W11 → W12 → W13), §M37 rows 9 and 14, §M41 R22/R26, §M42 Go row (LOCKED: greenfield, last, gated on `FinalizeGameSession`), §M43 (Go before the finalize contract; Go writing the Game Core DB) and §M44 ("introduced **if** the product feature is enabled; otherwise explicitly deferred with a documented contract"). Target definitions: `PLATFORM_ARCHITECTURE.md` §RT5, §RT6, §RT7/§RT25, §RT14, §RT22, §RT23, §RT24, §DP11, §DP12, §O22, §O36 rows 11/11-inv, §SEC28, §FTA25. This brief comes from three read-only scouts of HEAD **5781e903** plus the tech lead's own read-only checks, cited as `file:line` at 5781e903. Rev 2 applies a 27-item critic pass (all verified against the repo; outcomes in §7 R0).
>
> **In flight in the shared checkout at 5781e903 (uncommitted, verified with `git status`):** W7-X (`src/test/w7-learning-shadow-e2e*`, `src/test/__tests__/cross-runtime/w7-learning-driver.ts`); W8 R1 (planner-api, settings-api, `V020__provision_planner.sql`, `platform-planner/**`, `scripts/w8/`); W9 R2 (`platform-assessment/**`, `V021`/`V022`, exam-catalog scoring, and a **full W9-C contract-registry pass**: `bundle.mjs`, `schema/index.json`, 4 new schemas, regenerated `contracts/generated/**` and `packages/contracts/src/generated/**`, `CON/index.ts`, `neutral-contracts.test.ts`); W11-R/X/CD (`GA/src/events/*relay*`, `GA/src/relay-index.ts`, `GA/package.json`, `src/test/w11-node-domains-e2e/**`, `CONTENT_DELIVERY_PUBLISHED_PLANE.md`); `packages/service-core/src/service-auth.ts`. In effect SW5–SW8 are merged in the tree; this brief therefore keys every W12 start and commit to **dependency events**, not to SW labels (§3.4).
>
> §1 corrects the roadmap; where they differ, this brief wins. Owner decisions are closed with recommended defaults in §2 (delegated owner authority, as WAVE6/7/11 §2). **Three items need a real Owner action and are not closed by delegation:** `W12-HUM-GO` (confirm the Go install that appeared on 2026-11-20 is intended, and its pin), `W12-HUM-GO-DEPS` (Go module downloads) and `W12-HUM-SCOPE` (is a realtime game product feature enabled). One optional Owner action: `W12-HUM-CGO` (a C compiler, only for `go test -race`). Until the three are answered, Wave 12 runs only its Go-free slices and closes at most **DEV_READY(12) = PARTIAL** (§5).
>
> **Binding working mode** (unchanged from WAVE6/7/11 §3.4a): Claude-only agents in one shared checkout, no git worktrees (the gate mirror `C:/Projects/.kpss-gate` is the only copy, used for gates and evidence, D-XW-1); agents never run git write commands, the lead commits per slice by path after a green mirror gate; strict per-slice file ownership, shared registry files edited by one holder at a time **in the working tree** (a dirty file is a held file, whatever the commit order); everything new is **off by default**; external and paid gates are deferred and listed (§6), never faked; anything unknown is TBD, never invented. Every gate failure goes to an independent triage → fix → verify agent chain. Live PG17 lanes run one file at a time.
>
> **Speed (estimate, §3.4c):** W12 coding rides freed agent slots (live count ≤ 8); W12 adds one own binding gate plus a strictly sequential tail after W10-O. Marginal wall-clock ≈ 3.1 h with no spill, ≈ 4.6 h with one spilled coding window, + ≈ 1 h per red gate, against ≈ 19 h for one wave at Wave 5 pace (≈ 4–6×). By window count: 0–1 own coding window + 1 own gate + tail, against 8 (≥ 4×). Durations are CROSS_WAVE_SCHEDULE's assumed units, TBD until measured.

---

## 0. Summary and what is real today

**What Wave 12 delivers (DEV_READY, local only):**
1. The neutral realtime session protocol (JSON Schema, `contracts/schema/shared/realtime-game-protocol.v1.json`) and an idempotent Game Core command to start a realtime-owned session (`game-core.reserve-realtime-session` v1, returning the §RT6 session-start projection), regenerated to TS/Java/Kotlin/Go by the existing Node codegen.
2. A pure TypeScript **reference model** of the live session state machine (handshake, start, resume, answer, checkpoint, rebind, safe-terminate, expiry, drain, caps) and a language-neutral **scenario golden** file. It is the parity oracle the Go server must match.
3. game-api: the reserve route (service-auth + forwarded user bearer + reserve idempotency key, off by default) and a **single-owner guard**: a realtime-owned session can be newly finalized only by the `realtime-game` caller, never by the user `/finish` path (§M26.3).
4. A TS reserve/finalize harness and stack launcher that play reference-model sessions against the **real** game-api on live PG17: at-least-once retries, lost reserve responses, concurrent duplicates, two owners after a rebind, pending confirmation, late finalize.
5. Fences: the Go tree holds no DB credential, driver or Game Core DB name; Node never proxies game packets; no answer key reaches a client-visible message.
6. A load/soak harness (spec + TS driver over Node 24's built-in WebSocket client) with a transport-free self-test.
7. **Only if `W12-HUM-GO` + `W12-HUM-GO-DEPS` are approved:** `services/realtime-game/` (Go module) implementing the §M9.7 checklist, the Go-vs-TS parity run, a real `go vet`/`go test`, cross-language tests against real game-api, and a local load/soak run with recorded numbers.
8. Readiness gate + evidence collector, the DEV_READY(12) closure and a Wave 12 section in `DEFERRED_EXTERNAL_GATES.md`.

**What is real at 5781e903 (verified):**

| Area | Reality |
|---|---|
| Go toolchain | **Installed, not yet visible to running shells.** `C:/Program Files/Go/bin/go.exe` reports `go version go1.27.4 windows/amd64` (`VERSION` file: `go1.27.4`, release time 2026-11-02; install directory dated 2026-11-20 07:58–07:59 local). The Machine PATH contains `C:\Program Files\Go\bin` and the User PATH `%USERPROFILE%\go\bin`, but every process started before the install (this scout's shell, the gate shells) has the old PATH, so `where go` fails there and `onPath("go")` is false there. Who installed it is not recorded (TBD; `W12-HUM-GO`). Unlike Maven (`services/spring-platform/mvnw`), Go has no repo-local wrapper. |
| C compiler | **Absent.** No `gcc`, `clang`, `zig` or `cc` on PATH; no `C:/msys64`, `C:/mingw*`, `C:/TDM-GCC*`, chocolatey mingw or `C:/Program Files/LLVM`. `go test -race` needs cgo and a C compiler, so it **cannot run** on this machine (§3.4d). |
| Go in the repo | No `go.mod`, no `go.work`, no Go source. One generated file: `contracts/generated/go/contracts.go` (3460 lines at HEAD, `package contracts`; README: "target-readiness proof for Wave 12 (M9.7) — not a Go runtime"; 3693 lines in the working tree because of W9-C's uncommitted regeneration). It contains `GameSessionCompletedEvent` and `GameCoreFinalizeSessionRequest` with sources `user-finish`/`realtime-game`. |
| Go compile check | `packages/contracts/src/__tests__/neutral-contracts.test.ts:658-660` and `:889-890` run `go vet` only `if (onPath("go"))` (`onPath` = `where`/`which`, L635-636, L870-871). In old-PATH shells it **silently skips**; a skip is not evidence. **Cross-wave risk:** any gate shell started after the install will see Go and start running real `go vet` on generated `contracts.go` inside every wave's full vitest (Gate 0 item 7). CI workflows have no `setup-go`. The gate script `C:/Projects/_tools/kpss/gate.sh` has no Go step; `mirror.sh` hard-codes `SRC=/c/Projects/KPSS-OS` (L26). |
| Codegen limits | `contracts/codegen/ir.mjs` rejects `allOf/anyOf/oneOf/not/if/then/else/dependent*/$ref/$dynamicRef` **only on primitive-shaped `$defs`** (`UNREPRESENTABLE_PRIMITIVE_KEYWORDS`, L208-220; `assertSupportedPrimitiveDef` throws at L238). A bare union `$defs` entry throws "cannot classify" (L312). A **property** with no `type` and only `oneOf`/`anyOf` silently becomes an open `any` slot (L347), and object `$defs` may carry `if/then/else` (e.g. `game-core.finalize-session.v1.json` scope, L147-152). Committed schemas already use `oneOf`/`anyOf` (13 files, incl. finalize-session, content-delivery, curriculum). Rule for Wave 12: **one `$defs` entry per message with a `const` `type`; no union anywhere in the new files**, enforced by C's own test, not by the IR. |
| Contract registry | **Held by W9-C in the working tree** (pulled forward from its SW8 slot): `bundle.mjs` (+8 lines, comments "W9-C (WAVE9_EXECUTION_BRIEF §4)"), `schema/index.json` (+9 entries), new `events/assessment-attempt-completed.v1.json`, `queries/assessment.get-historical-results-baseline.v1.json`, `shared/assessment.v1.json`, `shared/exam-scoring-policy.v1.json`, regenerated `contracts/generated/{go,kotlin,manifest.json}`, untracked `contracts/generated/java/**/Assessment*`, `ExamScoring*`, `GetHistoricalResults*`, `packages/contracts/src/generated/{contracts,manifest}.ts`, `CON/index.ts`, `neutral-contracts.test.ts`. 996 insertions across the 8 tracked registry files. |
| Game Core finalize (W11) | Committed: W11-C `2341293e` (`game-core.finalize-session.v1.json`; `mode` enum `["hizli-tur"]`, scope modes `karisik/ders/konu`; error codes `FINALIZATION_CONFLICT`, `SESSION_NOT_FOUND`, `SESSION_NOT_FINALIZABLE`, `EVIDENCE_INVALID`) and W11-G `cea94d57`. Internal route `POST /v1/internal/game/sessions/:id/finalize` (`routes/internal-finalize.ts:37`) uses `createServiceAuthPolicy`/`requireServiceAuth` (`x-service-auth` + `x-service-caller`), is registered only with `GAME_FINALIZE_COMMAND_ENABLED=1`, reads callers from `GAME_SERVICE_AUTH_CALLERS_JSON` (`GA/src/config.ts:46-48`), accepts only `source: "realtime-game"` and re-scores from the session's **stored** items. Identity = `(sessionId, finalizationVersion)` + `evidenceDigest`. |
| Finalize vs expiry | **No expiry check on finalize.** `FINALIZABLE_STATUSES = {active, completed}` (`domain/finalize.ts:74`), checked inside `plan` at `domain/game-service.ts:386`. No production code ever writes status `expired` (only the state-machine transition table and the 0001 comment name it). The only `expiresAt` comparison is `assertCanAnswerSession` (`domain/state-machine.ts:48`), used by `/answers` only. So a user `/finish` or an internal finalize after `expiresAt` **COMMITs today**. |
| Session creation | Only the bearer route `POST /v1/sessions` (`routes/sessions.ts:23`; body `{mode?, scope, idempotencyKey?}`, `CON/game.ts:76-80`). `startSession` stores `idempotencyKey` on the session but does not dedupe creation (`game-service.ts:178-182`); `game_sessions` has no uniqueness beyond its PK (`0001_initial_game_schema.sql`, indexes L20-21 only). No service path creates a session. Sessions get `expiresAt = now + 30 min` (`game-service.ts:155`). |
| Single owner | Nothing marks a session as realtime-owned. User `/finish` (`routes/sessions.ts:62`) and a realtime finalize can race; W11 dedup keeps one effect but the winner is arbitrary (§M26.3 forbids two engines able to finalize). |
| W11 tests that create sessions directly | `GA/src/__tests__/{finalize-internal-route,finalize-domain,finalize.live-pg,game-db-postgres}.test.ts` build `ServerGameSession` literals (no authority field) and call `sessionRepo.create`; the first three then expect an internal finalize to COMMIT (e.g. `finalize-internal-route.test.ts:129-144`). W11-X (uncommitted) plans "start → answer all → `/finish` ×2 + internal finalize replay" on a bearer-created session (`src/test/w11-node-domains-e2e/report.ts:27-34`). |
| W11 status | W11-R/X/CD uncommitted; `WAVE11_CLOSURE.md` does not exist; DEV_READY(11) is not PASS; W11-N `dba206ab` is the latest W11 commit. WAVE11 evidence identity (L501): between `evidenceCommit` and HEAD only `docs/**`, `*.md` and four AST-masked files may differ, so **no non-doc W12 commit can land before W11's final gates**. |
| Realtime transport | None. No WebSocket/SSE game transport, no `ws` dependency, no `@opentelemetry/*`, no load tool. Node is **v24.19.0** (global WebSocket **client**; no built-in server). |
| Bearer verification | `packages/service-core/src/auth-verifier.ts`: `jose`, remote or local JWKS, `ES256`/`RS256`/`HS256` (L48). |
| Answer-key ban | `QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY` (`CON/question-delivery.ts:74-75`) bans any key matching `answer.*`, `correct.*`, `is_?correct`, `rubric.*`, `solution.*`, `grading.*`, `explanation.*`, `scoring.*`, `distractors?`, … (case-insensitive). It is applied to an explicit list of learner schemas (`answer-key-leak.test.ts:209-239`, `:463-497`). The hand-written HTTP DTO `SubmitGameAnswerResponse` (`CON/game.ts:102-114`: `isCorrect`, `correctIndex`, `explanation`) is outside that list. |
| Governance | `scripts/check-core-runtime-boundaries.ts:195-201` `"realtime-game"`: `targetRuntime "go"`, `LEGACY_AUTHORITY`, currentAuthority "no Go runtime; game-api request/response sessions only". Key set pinned at `src/test/architecture-boundaries.test.ts:133-150`. The boundary scanner walks **TS only**, so a Go tree is invisible to every existing fence. |
| Journeys | `src/test/migration/e2e/journey-registry.ts:381-391` `CJ-GAME-SESSION`: `CURRENTLY_RUNNABLE`, `cutoverGate "Wave 12 - Realtime Game (Go)"`, no `blockerReason`. `CriticalJourneyDescriptor` (`types.ts:55-67`) has no `notes` field; `blockerReason` is documented as "why a future journey cannot run yet". |
| Cross-wave schedule | `CROSS_WAVE_SCHEDULE.md` has no Wave 12 row. D-XW-4 appears only in WAVE9 §7 L-2 (`WAVE9_EXECUTION_BRIEF.md:640`, working-tree edit, not in HEAD). Decision 6 (L33) keeps an option "W10 R3 becomes SW10"; no doc records which way the lead decided. WAVE10 §7 L-1 records W10-A2/B relaunched and committed (`6c41f8ca`, `be40b3c8`), so the W10 park re-apply slot is no longer needed. |
| Product | The only game is single-player `hizli-tur` request/response HTTP (WAVE11 C3). No rooms, matchmaking, ratings or multiplayer (unknown = TBD). |

---

## 1. Corrections to the roadmap (this brief wins)

- **C1 (§M26.1 bullet 3):** "General Realtime Delivery … a Wave 11 capability" is false: WAVE11 D-W11-7 put it out of scope (`W11-OWN-5`). It is **not** a Go prerequisite: §RT5/§FTA25 make the Go game connection direct and separate, and Node must not proxy it. Wave 12 does not build it (D-W12-6).
- **C2 (§M26.2 "compare against a legacy path", "legacy live-game path retired"; §M26.3 "if a legacy live-game path exists"):** no legacy live path exists. Shadow comparison can only be against expected outcomes (the TS reference model). "Retire legacy live path" is **NOT_APPLICABLE**. The real §M26.3 invariant is a per-session owner flag in Game Core (D-W12-4).
- **C3 (§M2 L37 "no `.go` file"):** stale; `contracts/generated/go/contracts.go` is tracked (generated only).
- **C4 (§M5 L311 "turn-based sessions", "`x-service-auth` + bearer"):** WAVE11 C1/C3 stand; Wave 12 adds the first service-auth **inbound** route of game-api besides finalize (reserve).
- **C5 (§SEC28.3 "UUIDv7 idempotent finalization identity"):** the committed identity is `(sessionId, finalizationVersion)` + `evidenceDigest`; Wave 12 uses it unchanged (D-W12-3). §SEC28.1 "move legality, ratings, matchmaking" assumes multiplayer (D-W12-1).
- **C6 (§M26.2 rollout):** only DEV and LOAD can reach DEV_READY locally. INT, SHDW, CAN, BROAD need real users and a deployment (§6).
- **C7 (§M9.7):** still "NOT implemented". Items 1, 3 and 4 (as a TS model), 5 (finalize client reference in TS) and 9 (load harness) can be delivered Go-free; items 2, 6, 7, 8 and the Go halves of 3/4/5/9 need Go.
- **C8 (§M26 exit gate):** the roadmap has none. The Wave 12 exit list is §5 here, *derived*, not roadmap text.
- **C9 (`CROSS_WAVE_SCHEDULE.md`):** no Wave 12 row; D-XW-4 is not recorded there. Gate 0 item 4 adds both.
- **C10 (implicit "sessions expire" premise in §RT23/§O36 row 11 readings):** game-api has no session expiry on the finalize path and no sweeper (§0 "Finalize vs expiry"). Wave 12 does not add one (D-W12-8); the product question is `W12-OWN-4`.

---

## 2. Tech-lead decisions (owner decisions closed with the recommended default)

- **D-W12-1 Scope (pending `W12-HUM-SCOPE`).** Default for local work: the Go server hosts the **existing single-player `hizli-tur` round as a live session**. No rooms, lobby, matchmaking, ratings or multiplayer (`W12-OWN-1`). If the Owner answers "not enabled", Wave 12 closes as **"explicitly deferred with a documented contract"** (§M44): C, S, H, F, L, V, O still run; G may run (it hardens §M26.3 for the future); the Go slices are `NOT_APPLICABLE (deferred)`.
- **D-W12-2 Toolchain (pending `W12-HUM-GO`).** No agent installs, upgrades or removes Go or pulls an image. The Owner is asked: (a) was the go1.27.4 install at `C:/Program Files/Go` (2026-11-20) intended for this project? If yes: `go.mod` pins `go 1.27.4` and `toolchain go1.27.4`, and the lead restarts the gate shells so the Machine PATH entry is seen (no PATH edit by an agent). (b) If not intended: Go stays unused, the Go slices are `BLOCKED_OWNER`, and Gate 0 item 7 still applies because the PATH entry exists. A container image remains an alternative only on an explicit Owner request. Go slices start only after the answer is recorded in §7.
- **D-W12-3 Finalize identity: W11-C unchanged.** Go sends `finalizationVersion: 1` and the ordered evidence; retries resend the identical body (same digest ⇒ `ALREADY_COMMITTED`). No UUIDv7 field (`W12-OWN-2`).
- **D-W12-4 Single owner per session (§M26.3).** Migration `GA/db/migrations/0003_realtime_ownership.sql` adds `game_sessions.authority TEXT NOT NULL DEFAULT 'user' CHECK (authority IN ('user','realtime'))` (plus the reserve key of D-W12-5). TS: `ServerGameSession.authority?: "user" | "realtime"`, **optional**, absent ≡ `user` (W11 constructor-compatibility precedent, WAVE11 §7 item 9), so no existing fixture breaks typecheck. Rules:
  - **User routes** `/answers` and `/finish` on a `realtime` session ⇒ **409 `SESSION_NOT_FINALIZABLE`** before any write or finalize logic (route-level check; existing code, `CON/game.ts` untouched).
  - **Internal finalize, replay first:** a request whose `(sessionId, finalizationVersion)` already has a stored finalization is answered exactly as in W11 (`ALREADY_COMMITTED` / `FINALIZATION_CONFLICT`), whatever the authority; no new effect, so single ownership is not breached. This keeps W11-X's internal replay leg (after `/finish` on a bearer session) green.
  - **Internal finalize, new commit:** the authority check sits next to the `FINALIZABLE_STATUSES` check inside `plan` (`game-service.ts:386`; re-verified at base HEAD that `plan` runs only when no finalization is stored). `user` session ⇒ 409 `SESSION_NOT_FINALIZABLE`; `realtime` session ⇒ allowed only from caller id `realtime-game`.
  - **Committed W11 tests:** fixtures in `finalize-internal-route.test.ts`, `finalize-domain.test.ts` and `finalize.live-pg.test.ts` that expect an internal COMMITTED on a directly created session go red under this rule. W12-G takes over these three files (W11-G §3.5 transfer after W11-O) and changes **only** those fixtures, adding `authority: "realtime"`; each hunk is listed in the commit message. `game-db-postgres.test.ts` stays unmodified (optional field).
  - W11 dedup stays the final safety net.
- **D-W12-5 Session start (§RT6) and reserve idempotency.** New directed command `game-core.reserve-realtime-session` v1, route `POST /v1/internal/game/realtime-sessions`, registered only when `GAME_RESERVE_COMMAND_ENABLED=1` (read in `GA/src/config.ts`), caller id must be `realtime-game` in `GAME_SERVICE_AUTH_CALLERS_JSON` (existing `calleeRegistrySlots` row covers it; no governance edit).
  - **Identity:** the request carries the user's bearer in `Authorization`; game-api verifies it with its own verifier and takes `userId` from the verified `sub` (§RT14). A body `userId` is rejected.
  - **Request** (closed, `additionalProperties: false`): `reserveRequestId` (UUID, required; generated by Go once per accepted `hello`, reused on every retry), `mode` (W11-C `hizli-tur` enum), `scope` (W11-C scope shape `{mode: karisik|ders|konu, subjectSlug?, topicSlug?}`; `$ref` where the IR allows, else a copy with a parity test).
  - **Idempotency:** 0003 adds `game_sessions.reserve_request_id UUID NULL` and a partial unique index on `(user_id, reserve_request_id) WHERE reserve_request_id IS NOT NULL`. A replay with the same key and the same `mode`/`scope` returns **200** with the original projection (same `sessionId`, items, `expiresAt`); the same key with a different `mode`/`scope` ⇒ 409 `RESERVE_CONFLICT` (code defined by the new reserve contract). A first success returns 201.
  - **Response** = the session-start projection: `sessionId`, `expiresAt`, `mode`, `scope`, `scopeLabel`, ordered items **with answer keys only in a field marked `x-visibility: server-only`** (same mechanism as `DeliverySecureGamePoolArtifact`, `answer-key-leak.test.ts:492-497`). Go is authoritative for live feedback (§SEC28.1); Game Core still re-scores from stored items at finalize, so Go's live score is advisory. Alternative recorded, not taken: projection without keys and no live feedback.
- **D-W12-6 General Realtime Delivery:** not built (C1). Stays `W11-OWN-5`.
- **D-W12-7 Protocol shape.** One `$defs` per message, each with `type` as a `const`; no union anywhere in the file.
  - Client → server: `hello` {`token`, `start`: {`mode`, `scope`}} starts a new session; `resume` {`token`, `sessionId`, `resumeToken`} rebinds an existing one; `answer` {`itemId`, `choiceIndex` (integer or null for timeout), `clientSeq`}; `leave`; `ping`. The bearer travels only in the message body, never in the URL. The first message must arrive within a handshake deadline (value TBD, configured).
  - Server → client: `welcome` {`sessionId`, `resumeToken`, `expiresAt`, `itemCount`} (no `sub` echo); `question` {`index`, item without any key}; `answer-result` {`itemId`, `verdict`: `right` | `wrong` | `timeout`, `points`, `comboAfter`, `advisory`: true}; `finalize-status` {`state`: `pending_confirmation` | `confirmed` | `rejected`}; `terminated` {`outcome`: `finished`, `expired`, `safe-terminated`, `identity-mismatch`, `start-rejected`, `overloaded`, `draining`, `protocol-error`}; `error` {`code`, `message`}; `pong`.
  - **Answer-key ban:** every client-visible key avoids the ban regex (no key starting with `answer`, `correct`, `scoring`, `explanation`, `solution`, `grading`, …). `verdict` discloses only right/wrong for the learner's own, already locked submission, after the server accepted it. It is strictly less than today's HTTP `/answers` response (`isCorrect` + `correctIndex` + `explanation`), and it never names the correct option. It is not an exemption: the ban regex stays unmodified and the client-visible messages are added to the scanned list.
  - Server-only: `RealtimeGameCheckpoint` (§RT22 class C, `x-visibility: server-only`). No internal `realtime_game.session_finished` event in v1.
- **D-W12-8 Safe-terminate outcome = null outcome.** If recovery fails (no checkpoint, past grace, cap/drain eviction without rebind) Go sends **no** finalize and writes a tombstone for the session in its journal, so no rebinding node finalizes it later. The Game Core session stays `active` with no result: nothing in game-api moves it to `expired` (§0), and the D-W12-4 user-route guard stops the user path from finalizing it, so it is inert (no result, no reward; §O36 row 11 exclusion "safe-terminated with a domain-defined null outcome"). The grace period is TBD and configured. An explicit abandon command is `W12-OWN-3`; a session sweeper is `W12-OWN-6`.
- **D-W12-9 Durability without a DB.** Go holds **no** DB credential (§SEC28.2). DEV_READY stores: checkpoint = in-process memory + optional local directory (`REALTIME_GAME_CHECKPOINT_DIR`); finalize work = append-only local journal (`REALTIME_GAME_FINALIZE_JOURNAL_DIR`), retried with bounded backoff until success, a terminal 4xx, or a **Go-side retry cutoff** (configured, value TBD; Game Core itself imposes no finalize deadline, C10), after which the entry is kept as `unconfirmed` and reported. Lease = local lock file (D-W12-21). Real stores stay open (§RT25) → `W12-EXT-DEPLOYED-GO`. **`W12-OWN-4` (reframed):** Game Core accepts a finalize at any time after `expiresAt`, so a late finalize (after a Game Core outage, or a stale journal) **succeeds**. Whether late finalizes should be refused needs a product rule; the "operational success window" of §O36 row 11 is undefined. Adding a deadline would change committed W11 behaviour for both paths, so Wave 12 records it and does not build it.
- **D-W12-10 Go dependencies (pending `W12-HUM-GO-DEPS`).** WebSocket and the OTel SDK are not in the Go stdlib. Options: (a) approve named modules pinned in `go.sum` (candidates TBD at approval); (b) stdlib-only: hand-written RFC 6455 framing and OTel-shaped spans/metrics as structured logs (OTel then `BLOCKED_OWNER`). JWT verification uses stdlib `crypto/ecdsa`/`crypto/rsa` with a local JWKS file (`ES256`/`RS256` only; no HS256). Recommended (a). The approved list is written by the lead to `docs/architecture/WAVE12_GO_MODULES.json` (lead-owned, `[]` under (b)), which F's fence reads.
- **D-W12-11 No Node transport and no new npm dependency.** The TS model is transport-free; the load driver uses Node 24's global `WebSocket` client. No `ws`, no load tool, no `package-lock.json` edit.
- **D-W12-12 Directory and governance.** Go module at `services/realtime-game/` with **no `package.json`** (precedent `services/spring-platform/`) and Go layout `cmd/`, `internal/` (no `src/`, so the `services/*/src` walkers in `src/test/w10-ai-import-fence.test.ts:196` and `src/test/preparation-baseline-fence.test.ts:72` never see it). No compose entry (`W12-OWN-5`). `realtime-game` stays `LEGACY_AUTHORITY`; only its `currentAuthority`/`notes` strings change at closure (W12-O).
- **D-W12-13 Env names.** Every Wave 12 live-PG test reads `W12_LIVE_PG_REQUIRED` and `W12_LIVE_PG_URL` (not ending in `DATABASE_URL`, under `__tests__/`, so the pinned identifier list keeps its count). With `REQUIRED=1` a missing URL or unreachable server **fails** in `beforeAll`; without it the describe skips and the skip is not evidence. No PGlite in any concurrency test. Go env names start with `REALTIME_GAME_` and none ends in `DATABASE_URL`.
- **D-W12-14 `go vet` is evidence only when it ran.** W12-C adds to `neutral-contracts.test.ts` at both `onPath("go")` sites: with `W12_GO_REQUIRED=1` and `go` not on PATH, the test **fails** with "go toolchain required (W12-HUM-GO)". The collector records the exit code or `NOT_RUN`; `NOT_RUN` makes the Go rows `BLOCKED_OWNER`.
- **D-W12-15 Red slices** follow WAVE11 D-W11-17: one in-window fix agent (after an independent triage agent), then the lead saves the slice as a patch outside the repo, removes it by path, re-gates and commits; the slice resumes in the W12 tail. A red W12 slice never blocks a host gate or EV. Removing C or S removes the other only if their parity check (S test 12) would break; the lead records which.
- **D-W12-16 Cap 8 live agents across all waves**, counted live (Gate 0 item 10), not inferred from SW labels. Merge rule under pressure (§3.4b).
- **D-W12-17 Live-session expiry (Go-side policy, mirrors HTTP).** When `now > expiresAt`, the live session refuses further `answer` messages (as `assertCanAnswerSession` refuses `/answers`), emits **one** finalize with the evidence accepted so far (as a user `/finish` after expiry commits today), then `terminated{expired}`. It is flagged to `W12-HUM-SCOPE`/`W12-OWN-4` as a product default, not a locked rule.
- **D-W12-18 Session-start flow.** On `hello`, Go first verifies the token locally (JWKS, issuer, audience, expiry); a bad token ends the connection before any state or Game Core call. Go then calls reserve (forwarded bearer + service auth + a fresh `reserveRequestId`), creates the live session from the projection, and sends `welcome` (with `sessionId` and an opaque `resumeToken`) and the first `question`. A reserve 4xx ⇒ `error` + `terminated{start-rejected}`; retry exhaustion ⇒ `terminated{overloaded}`. `identity-mismatch` therefore arises **on `resume`** (the token's verified `sub` ≠ the live session's user), not on `hello`, because reserve binds the user from the same token.
- **D-W12-19 Live-PG capacity.** W12 live-PG files (7, Gate 0 item 9) run one at a time, only in **gaps** where no gate, EV, real run or final gate holds the shared ports (54371). Optional lead decision, recorded in §7 before use: a second local PG17 container on another free port for `W12_LIVE_PG_URL` (free local Docker), allowed only after checking host memory against the WAVE5 W7-5 load lesson. Default: gaps only.
- **D-W12-20 Cross-language wiring.** vitest drives every Go-vs-real-game-api run. W12-H owns the Go-agnostic launcher `T12/harness/launch-stack.ts`; W12-GC owns the TS tests that build and spawn the Go binary (`T12/go-cross/**`). No other script starts the Go process.
- **D-W12-21 Windows platform limits (this machine is windows/amd64).** (1) `go test -race` needs cgo + a C compiler, absent (§0): the local gate runs `go test ./...` and records the gap; race runs in `W12-EXT-HOSTED-CI` (Linux) or after `W12-HUM-CGO`. (2) Go on Windows cannot receive a SIGTERM sent by another process (killing uses `TerminateProcess`): drain is driven by an in-process controller; the signal → drain wiring is one function over an injected `<-chan os.Signal`, unit-tested with a fake channel; real SIGTERM delivery is tested only on Linux (`W12-EXT-HOSTED-CI`). (3) No rename over a file another process holds open (sharing violation, precedent `2a25bffb`): the lease is an exclusive create (`O_CREATE|O_EXCL`) of `<session>.lease` holding owner node id + expiry; takeover after expiry = remove + exclusive create with a bounded retry on sharing/access-denied errors (bound recorded by GB, precedent 15 s). "Kill a node" in tests = `Process.Kill`, a crash, which is the intended case.

---

## 3. Order, dependencies, events, ownership

### 3.1 Gate 0 (recorded in §7)

1. **Commit order (§M7, WAVE11 L501):** no Wave 12 non-doc commit before **W11-O's commit and Wave 11's final gates + QA** (`WAVE11_CLOSURE.md`: DEV_READY(11) PASS). W12 commits also never fall inside an EV blackout: [EV8 `evidenceCommit` → W8 final gates], [EV9 `evidenceCommit` → W9 final gates], [EV10 `evidenceCommit` → W10 final gates].
2. **Coding start (D-XW-4, restated precisely):** "later waves may code before the previous wave's evidence run; only commit order is kept — **for file-disjoint slices**. Shared registry and service files stay mutexed in the working tree." So: new-tree work (S, F, L, V, H, G's new files, the Go slices) starts after item 3; the contract registry starts only per item 5; W11-G's game-api files only per item 2a.
   - **2a.** W12-G edits W11-G-owned files (§3.5) only after W11's last step that could fix game-api (EV11, W11-V real run, W11 final gates) has passed. Earlier only if the lead records in §7 that no W11 fix is open on game-api and keeps G's hunks on those files as a patch outside the repo (patch-mode precedent WAVE9 §7 L-2), so a late W11 fix agent works on the clean file. `GA/package.json` and `GA/src/events/**` stay W11-R's until W11-R commits; G needs neither.
3. This brief committed by the lead (docs only), base HEAD recorded in §7; every `file:line` re-anchored at the base HEAD (headings stay authoritative), drift recorded.
4. **`CROSS_WAVE_SCHEDULE.md` amendments** (lead, docs): record **D-XW-4** under "Lead decisions recorded" with the wording of item 2; record which way decision 6 (L33) was decided; add Wave 12 rows keyed to the events of §3.4; reserve `DEFERRED_EXTERNAL_GATES` letter **4J** for Wave 12 (D-XW-2 holds 4F W8, 4G W9, 4H W11, 4I W10; confirm at closure).
5. **Contract registry (W12-C phase b):** granted only when (i) **W9-C is committed**, (ii) `git status --porcelain -- contracts/codegen/bundle.mjs contracts/schema/index.json contracts/generated packages/contracts/src/generated packages/contracts/src/index.ts packages/contracts/src/neutral-parity.ts packages/contracts/src/__tests__/neutral-contracts.test.ts packages/contracts/src/__tests__/answer-key-leak.test.ts contracts/README.md contracts/VERSIONING.md` is **empty**, and (iii) no other slice holds or is granted the registry. At 5781e903 check (ii) fails (W9-C pass in the tree, §0). Before the grant, W12-C (phase a) authors only its own new files.
6. **Owner actions asked, not assumed:** `W12-HUM-SCOPE`, `W12-HUM-GO` (D-W12-2), `W12-HUM-GO-DEPS` (D-W12-10); optional `W12-HUM-CGO` (D-W12-21). Go slices spawn only after both Go answers are "approve" and item 8 is done; otherwise `BLOCKED_OWNER`.
7. **Go-on-PATH cross-wave check (lead, before the next full gate in a fresh shell):** a fresh shell now sees Go, so `neutral-contracts.test.ts` will run real `go vet` on generated `contracts.go` in every wave's gate. The lead runs that `go vet` once on the mirror and records the result. If it fails, that is a gate failure for the current host gate and goes to the triage chain. If the Owner answers "not intended", the lead records how gate shells are kept Go-free (Owner action; no agent edits PATH).
8. **Gate tooling (lead-owned, not a slice):** add the Go half (§3.4d) to `C:/Projects/_tools/kpss/gate.sh` (or a sibling `gate-go.sh`); check that `mirror.sh` copies `services/realtime-game/` (no `package.json`; its `packages`/`services` loops at L93/L178 are re-checked) and the lead-owned `WAVE12_GO_MODULES.json`. The D-XW-1 helpers' hard-coded `SRC=/c/Projects/KPSS-OS` (L26) stays.
9. **Live-PG lane:** Docker Desktop up; PG17 at the 54371 recipe with an admin URL that may `CREATE DATABASE`; each live-PG file creates and drops its own scratch DB. W12 files: G 2 (`reserve.live-pg`, and the transferred W11 `finalize.live-pg` re-run), H 3, GC 2 (Go only) = **7**, one at a time, in gaps or on the D-W12-19 container.
10. **Live agent count:** every W12 spawn first checks the actual number of running agents across all waves (≤ 8). Free slots are never inferred from commit history or SW labels.
11. **Maven:** each W12-C phase-b regeneration forces one `node mvn-fast.mjs platform-foundation` reinstall under the global 2-slot cap.

### 3.2 Shared registry files (mutex)

- **Contract registry** (as WAVE11 §3.2: `contracts/codegen/bundle.mjs`, `contracts/schema/index.json`, `contracts/generated/**`, `packages/contracts/src/generated/**`, `packages/contracts/src/{index,neutral-parity}.ts`, `packages/contracts/src/__tests__/{neutral-contracts,answer-key-leak}.test.ts`, `contracts/README.md`, `contracts/VERSIONING.md`). Holder: **W12-C phase b only**, per Gate 0 item 5. **Regeneration happens at commit time, on current HEAD, after the last other registry commit:** C(b) runs `contracts:generate` once and the `platform-foundation` reinstall once. If another registry commit lands before C's commit, the lead re-runs the generator (mechanical, no schema edit) and the reinstall, and records it. Before regeneration C checks that no new `$defs` name equals an existing one, differs only by case, or is a Java/Kotlin/Go reserved word. Additive only. `contracts/conformance/**` is **not** a registry path. Verified at 5781e903: `contracts:check` discovers schemas only for its orphan check (`registry.mjs:150`) and does not scan `contracts/conformance/`; re-checked at Gate 0.
- **Node governance registry** (`scripts/check-core-runtime-boundaries.ts`, `src/test/architecture-boundaries.test.ts`, `src/lib/migration/contexts.ts`, `docker-compose.services.yml`, `scripts/migrate-service-db.ts`, root `package.json`, `package-lock.json`). Holder: **W12-O only, in the W12 tail**, after W10-O's commit: the `realtime-game` and `game-core` `currentAuthority`/`notes` strings and the closure-coupling `it` located by `^keeps the Wave .* governance notes truthful` (extended, no second matching `it`).
- **Spring registry:** none.
- **Docs registry:** `MIGRATION_ROADMAP.md` (W12-O: §M26 notes per §1, §M9.7 status, §M42 Go row status line, not before W11-O's §M42 line), `DEFERRED_EXTERNAL_GATES.md` (W12-O: §4J), `CROSS_WAVE_SCHEDULE.md`, `WAVE12_GO_MODULES.json` and this brief's §7 (lead only). **`journey-registry.ts` is not edited** by Wave 12: `CJ-GAME-SESSION` has no field that fits (no `notes` in `CriticalJourneyDescriptor`; `blockerReason` is for journeys that cannot run yet, and this one is `CURRENTLY_RUNNABLE`). Its status and `cutoverGate` stay as they are.

### 3.3 Dependency graph

```
Brief committed (Gate 0 item 3)
 ├─ W12-C(a) author own new files (schemas, goldens, CON predicates/tests) ──┐
 │    └─ W12-S (hand-typed T12/model/types.ts from C's schema files; scenario golden owner)
 │         ├─ W12-L (in-memory adapter bound to S's model) ─┐
 │         └─ W12-H (also ← G's working-tree route) ─────────┼─ W12-V (← H/L report formats)
 ├─ W12-F (fences; allow-list from lead-owned WAVE12_GO_MODULES.json)
 ├─ W12-G new files (reserve.ts, internal-reserve.ts, 0003 SQL, tests) ─ [Gate 0 2a] ─ G edits to W11-G files
 └─ [W12-HUM-GO + GO-DEPS approved + Gate 0 item 8] W12-GA1 ─ W12-GA2 ─ W12-GB ─ W12-GC (gate run ← H launcher, G route, L adapter)
W9-C committed + registry porcelain clean ─ W12-C(b) registry phase: index/bundle hunks, ONE regeneration + reinstall on current HEAD
W11 final gates PASS ─┐
C(b) done ────────────┴─ W12 binding gate (mirror; outside other heavy steps) ─ commits C → S → G → H → F → L → GA1 → GA2 → GB → GC → V (outside EV blackouts)
W10-O committed + all W12 code committed ─ EV12 → W12-V real run → W12-O → final gates + independent QA   (W12 tail)
```
Intra-window seams (binding run = the lead's mirror gate on the combined tree): S reads C's schema files (new files, readable immediately); H codes against G's working-tree route; L against S's working-tree model exports; GA2/GB/GC against GA1's working-tree module; V against H/L report formats.

### 3.4 Run plan keyed to events (concurrency with Waves 7–11 explicit)

#### 3.4a Event table

| W12 work | Starts when | Never during | Commit |
|---|---|---|---|
| **C(a)** author new files | Gate 0 item 3 + a live free slot | — | with C(b) |
| **S** | C(a)'s protocol + reserve schema files exist in the tree | — | after C (S test 12 needs C's generated types) |
| **F + L** (one combined agent, sub-slice ids kept) | Gate 0 item 3 + a live free slot (the W10 park re-apply slot freed per WAVE10 §7 L-1 is the first candidate); L's model adapter once S's `T12/model/index.ts` exports exist | — | after H, in order |
| **V** | H and L report formats drafted | — | last |
| **G** new files | Gate 0 item 3 + a live free slot | — | after S |
| **G** edits to W11-G files | Gate 0 item 2a | — | after S |
| **H** | G's route exists in the tree | — | after G |
| **GA1, GA2, GB, GC** | both Go answers "approve" in §7 + Gate 0 item 8 + live free slots | — | after L |
| **C(b)** registry phase | Gate 0 item 5 | a mirror gate/EV that would copy a half-regenerated tree; Maven cap full | first W12 commit |
| W12 live-PG files (7) | their slice code is ready | any gate, EV, real run or final gates on 54371 (unless D-W12-19 container) | — |
| **W12 binding gate** | W11 final gates PASS + C(b) done + G, H, F, L, V (and Go slices if approved) ready | any other heavy step; the schedule calls this **SW10** if decision 6 stays "Adopted WAVE10", otherwise it follows W10 R3's window | — |
| W12 commits | binding gate green | EV8/EV9/EV10 blackouts (Gate 0 item 1) | C → S → G → H → F → L → GA1 → GA2 → GB → GC → V |
| **Tail**: EV12 → V real run → W12-O → final gates + QA | W10-O committed + every W12 code commit landed | other heavy steps | W12-O last |

**Real commit gaps for W12 code** (from Gate 0 items 1 and 5 and the host orders in CROSS_WAVE_SCHEDULE): W9-C commits after W8-O (SW8 order), i.e. after W8's final gates. So the earliest gap for the C-first commit chain is **between W9-C's commit and EV9's `evidenceCommit`**; otherwise **after W9/W10 final gates**. The gap "after W11 final gates and before EV8's `evidenceCommit`" is usable only if W9-C has already committed by then (not the case at 5781e903). If no gap opens before W10's final gates, all W12 commits land in the tail, before EV12; the speed estimate (§3.4c) assumes that worst case.

**Explicit "can run concurrently with" (by host activity, not SW label):**

| Host activity | Wave 12 |
|---|---|
| W7 R3 / W11 R3 coding and EV7/EV11 | Author-only W12 work in live free slots (C(a), S, F+L, G new files). No game-api edit to W11-G files (Gate 0 2a), no registry, no W12 live-PG during the EVs. |
| W8 R1/R2 coding, EV8 | Same, plus H. No W12 commit inside [EV8 `evidenceCommit` → W8 final gates]. |
| W9 R2/R3 + W10 R3 coding (W9-C holds the registry now) | C(b) waits for W9-C's commit. Go slices may ride free slots once approved. No W12 commit inside the EV9/EV10 blackouts. Under D-XW-1 the host EVs run on the mirror filtered to HEAD + slices under test, so W12's dirty files do not invalidate them. |
| Gaps between heavy steps | W12 live-PG files, one at a time (D-W12-19). |
| After W10 final gates | W12 binding gate (if not earlier), commits, tail. |

#### 3.4b Cap and merge rule

Planned W12 agents: C, S, F+L, V, G, H, and with Go GA1, GA2, GB, GC = 6 without Go, 10 with Go, never all at once (the event table staggers them). Every spawn checks the live count (Gate 0 item 10). If a spawn would exceed 8, merge in this order and keep sub-slice ids and per-slice commits (WAVE11 N "on behalf of" precedent, W6-ST): (1) **C+S** as one agent; (2) **F+L+V** as one agent; (3) **G+H** as one agent; (4) **GB+GC** as one agent. GA1 and GA2 are never merged (size, first Go code). If the cap still blocks, the slice waits for the next freed slot. A slice that has not reached the binding gate when it opens spills to the tail (D-W12-15) and is recorded in §7.

#### 3.4c Wall-clock estimate (CROSS_WAVE_SCHEDULE units: coding 90, gate 40, commits 15, EV 45, G/V real run 10, O commit 15, final gates + QA 60; assumed, TBD until measured)

- **W12 heavy-lane minutes that add to the W7–W11 schedule (≈ 23 h):** C(b) regeneration + `platform-foundation` reinstall (TBD, ~30, can sit in a gap) + W12 binding gate 40 + commits 15 + EV12 45 + W12-V real run 10 + W12-O commit 15 + final gates + QA 60 = **≈ 185 min ≈ 3.1 h** when all W12 coding rides earlier slots.
- **One spilled coding window** (likely for the in-window chain GA1 → GA2 → GB → GC, which is first-ever Go code): + 90 min ⇒ **≈ 4.6 h**. Each red gate ≈ + 1 h. The 7 W12 live-PG files run in gaps; if no gap opens they add their serial run time (TBD) to the binding gate unless D-W12-19 is used.
- **Critical paths:** (1) W9-C commit → C(b) regeneration → C commit → everything else commits; (2) SW9's heavy tail (EV9, W9-G real, EV10, W10-G real, final gates) → W12 live-PG files and the binding gate; (3) W10-O commit → EV12 → V real → W12-O → final gates (strictly sequential, ≈ 130 min).
- **Against Wave 5:** ≈ 19 h per wave at Wave 5 pace (109 h / 5⅔ waves, CROSS_WAVE_SCHEDULE) ⇒ **≈ 4–6×** by wall-clock; 0–1 own coding window + 1 gate + tail against 8 windows ⇒ ≥ 4× by window count.

### 3.4d Execution adaptation

WAVE11 §3.4a applies with these deltas:
- **Window size:** live cap 8 (D-W12-16).
- **Maven:** only W12-C(b) (one `platform-foundation` reinstall per regeneration).
- **TS half of the W12 gate:** full `npx vitest run`; the W12 live-PG files one at a time under `W12_LIVE_PG_REQUIRED=1` with `W12_LIVE_PG_URL`; `npm run test:boundaries`; `npm run contracts:check`; `npm run typecheck`; `npm run lint` on touched files; W11-X's e2e file green unmodified (D-W12-4 replay-first).
- **Go half (only if approved; lead-owned script, Gate 0 item 8):** in `services/realtime-game/`: `go vet ./...`, `go test ./...` (**no `-race`**: no C compiler, D-W12-21; with `W12-HUM-CGO` the lead switches to `go test -race ./...` and records it), `gofmt -l .` empty, `go mod verify`; plus `W12_GO_REQUIRED=1 npx vitest run packages/contracts/src/__tests__/neutral-contracts.test.ts` and GC's `T12/go-cross/**` live-PG files.
- **Collected-test check:** every W12 test file lies under a vitest include root and does not end in `.integration.test.ts`; test names visible in the output.
- **Never stash, revert or edit another agent's files.** Removal under D-W12-15 is a lead action with a saved patch.

### 3.5 File ownership (outside the shared registry files)

Abbreviations: `GA = services/game-api`, `RG = services/realtime-game`, `CON = packages/contracts/src`, `T12 = src/test/w12-realtime`.

| Slice | Owns exclusively |
|---|---|
| W12-C | `contracts/schema/shared/realtime-game-protocol.v1.json`; `contracts/schema/commands/game-core.reserve-realtime-session.v1.json`; `contracts/conformance/{realtime-game.protocol.v1,game-core.reserve-realtime-session.v1}.golden.json` (+ `realtime-game.protocol.v1.max-size.golden.json`); `CON/{realtime-game-protocol,game-reserve-realtime-session}.ts` + their `CON/__tests__/*.test.ts`; + contract registry (§3.2) in phase b only |
| W12-S | `T12/model/{state-machine,checkpoint,lease,caps,drain,expiry,evidence,types,index}.ts` (`types.ts` hand-typed from C's schema files); `T12/model/__tests__/*.test.ts` (incl. the scenario-golden structural check and the generated-type parity check); `T12/scenarios/build-scenarios.ts`; `contracts/conformance/realtime-game.session-scenarios.v1.golden.json` (S writes it with `build-scenarios.ts` at authoring time; tests never write it) |
| W12-G | New: `GA/src/domain/reserve.ts`; `GA/db/migrations/0003_realtime_ownership.sql`; `GA/src/routes/internal-reserve.ts`; `GA/src/__tests__/{reserve-route,realtime-owner-guard,reserve-flag-off,authority-ddl-parity,reserve-idempotency}.test.ts`; `GA/src/__tests__/reserve.live-pg.test.ts`; `GA/src/__tests__/support/w12-live-pg.ts`. Transferred from W11-G after Gate 0 2a: `GA/src/domain/{game-service,repository,types,finalize}.ts`; `GA/src/db/{migrate,postgres-repository}.ts`; `GA/src/routes/{sessions,internal-finalize,index}.ts`; `GA/src/{app,config}.ts`; `GA/src/__tests__/{finalize-internal-route,finalize-domain}.test.ts` and `GA/src/__tests__/finalize.live-pg.test.ts` (fixture `authority` hunks only, D-W12-4) |
| W12-H | `T12/harness/{launch-stack,finalize-client-ref,reserve-client-ref,play-session,report}.ts`; `T12/harness/__tests__/{finalize-harness,owner-race,pending-confirmation}.live-pg.test.ts`; `T12/harness/__tests__/{finalize-client-ref,reserve-client-ref}.test.ts` (imports G's `support/w12-live-pg.ts` read-only) |
| W12-F | `src/test/w12-realtime-go-fence.test.ts`; `src/test/w12-no-game-proxy-fence.test.ts`; `src/test/w12-realtime-fence-fixtures/**` |
| W12-L | `docs/architecture/REALTIME_GAME_LOAD_PLAN.md` (new); `scripts/w12/load/{driver,scenarios,transport,report}.ts`; `T12/load/__tests__/load-driver.test.ts` |
| W12-V | `scripts/w12/{collect-evidence,realtime-readiness-gate}.ts`; `src/test/w12-readiness-gate.test.ts` |
| W12-GA1 | `RG/{go.mod,go.sum,README.md}`; `RG/cmd/realtime-game/main.go`; `RG/internal/{config,auth,health,drain,caps,telemetry}/**` (incl. `_test.go`; `config/forbidden_env.go` holds the `*_DATABASE_URL` startup refusal) |
| W12-GA2 | `RG/internal/{transport,protocol}/**` (WebSocket transport, message codec, handshake/hello/resume wiring) |
| W12-GB | `RG/internal/{session,checkpoint,lease}/**`; `RG/internal/parity/**` (Go runner over S's scenario golden) |
| W12-GC | `RG/internal/{gamecore,finalize,journal}/**`; `T12/go-cross/**` (vitest: builds the binary to a temp dir, spawns it, uses H's launcher and L's WebSocket adapter read-only) |
| W12-O | `docs/architecture/WAVE12_CLOSURE.md` (new); docs registry rows; Node governance rows (§3.2) |
| Lead | `C:/Projects/_tools/kpss/{gate.sh,mirror.sh}` Go half; `docs/architecture/WAVE12_GO_MODULES.json`; `CROSS_WAVE_SCHEDULE.md`; §7 |

`go.mod`/`go.sum` belong to GA1; GA2/GB/GC request any module through GA1 (only modules in `WAVE12_GO_MODULES.json`).

**No Wave 12 slice may touch:** `packages/service-core/**` (dirty now: `service-auth.ts`); `services/{progress,read,planner,ai,exams,content,social,settings,notifications}-api/**`; `GA/package.json`, `GA/src/events/**`, `GA/src/relay-index.ts` (W11-R); `GA/src/__tests__/game-db-postgres.test.ts` and every other existing GA test not listed under W12-G; `src/test/w11-node-domains-e2e/**`; `src/app/**`, `src/application/**`, `src/actions/**`, `src/db/**`, `src/lib/api-edge/**` (incl. `game-client.ts`; `finishSessionOutcome` wiring stays `W11-OWN-9`); `CON/game.ts`; `src/test/migration/e2e/**`; `src/lib/api-edge/__tests__/edge-lineage-contract.test.ts`; any Spring file.

### 3.6 Rollback (local)

Flags, all unset by default: `GAME_RESERVE_COMMAND_ENABLED`, `GAME_FINALIZE_COMMAND_ENABLED` (W11). The Go process is started only by `RG/` Go tests and `T12/go-cross/**` (D-W12-20), never by a script or compose file. Migration 0003 is additive (`DEFAULT 'user'`, nullable `reserve_request_id`, existing rows unchanged); the guard affects only `realtime` rows, which only the flagged route creates. Rollback = flags off; leftover `realtime` sessions stay `active` and inert (D-W12-8). Removing the columns is an operator step under `W12-EXT-CUTOVER`.

---

## 4. Slice specs

**Common gates for every slice:** targeted tests green and named in the output; `npm run typecheck`; `npm run lint` on touched files; `npm run test:boundaries` when any `.ts` under `services/`, `scripts/`, `src/` or `packages/` changes; live-PG files with `W12_LIVE_PG_REQUIRED=1` (missing URL ⇒ fail); existing tests of the touched service stay green unmodified unless listed in §3.5; every new flag defaults off with a test proving it; no invented numbers (thresholds are §O36 or TBD).

### W12-C — protocol + reserve contract (phase a: author; phase b: one registry pass)

**Scope:** the schemas of D-W12-5 and D-W12-7; goldens; TS predicates; registry hunks and regeneration at commit time (§3.2); answer-key-leak and `go vet` hardening.
**Tests (concrete):**
1. Each protocol message `$defs` has `type` as a `const`; a recursive walk of both new schema files finds **no** `oneOf`/`anyOf`/`allOf`/`not`/`if` at any depth (test-level rule; bite: the walk run on a planted copy with a **property-level** `oneOf` fails — that plant would pass the IR silently, `ir.mjs:347`). Separately, a planted **`$defs`-root** union makes `contracts:generate` throw "cannot classify" (`ir.mjs:312`), run on a scratch copy of the bundle, never on the registry.
2. `hello`/`resume` carry the token only in the body; no client → server `$defs` has a property named `userId`, `user_id`, `sub` or `channel` (§RT14).
3. Answer-key leak: the client-visible messages (`welcome`, `question`, `answer-result`, `finalize-status`, `terminated`, `error`, `pong`) are added to the scanned list and are closed at every level; no key at any depth matches `QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY`; `answer-result` has exactly the property set of D-W12-7 (no correct-option index or id, no `explanation`). `RealtimeGameCheckpoint` and the reserve response item are `x-visibility: server-only`, **exempt**, and the ban **bites** on them (precedent `answer-key-leak.test.ts:492-497`).
4. Reserve request: closed; properties exactly `reserveRequestId` (uuid format), `mode`, `scope`; no `userId`. Response requires `sessionId`, `expiresAt`, `mode`, `scope`, `scopeLabel`, `items`; failure codes include `RESERVE_CONFLICT`. `mode`/`scope` reuse W11-C's `$defs` by `$ref` where the IR allows, else a copy plus a parity test against `game-core.finalize-session.v1.json`.
5. Goldens validate; the `max-size` golden of the largest message stays under a bound C states from the golden (recorded, not tuned).
6. `contracts:check` green (no drift, no orphan); generated Go contains a struct per new `$defs`.
7. `W12_GO_REQUIRED=1` with no `go` on PATH ⇒ `neutral-contracts.test.ts` fails at both sites with the message of D-W12-14; unset ⇒ unchanged behaviour.
**Gates:** common + `node mvn-fast.mjs platform-foundation` (compile + tests) after the regeneration.
**Exit:** one commit (schemas, goldens, generated outputs, predicates, tests, registry hunks), first among W12 commits, regenerated on the HEAD it commits onto.

### W12-S — TS reference model and scenario oracle

**Scope:** a pure model `step(state, input, now) → { state, outputs[], effects[] }` over **hand-written** types in `T12/model/types.ts` derived from C's schema files (readable as soon as C(a) writes them); no I/O, no timers (time injected).
**Tests (concrete):**
1. Start: `hello` with a token rejected by the injected verifier ⇒ connection ends, no state, no reserve effect; a valid `hello` ⇒ exactly one `reserve` effect with a fresh `reserveRequestId`; its replayed response ⇒ `welcome` once. Missing `hello`/`resume` before the deadline ⇒ `terminated{protocol-error}`.
2. Resume: a token whose verified `sub` ≠ the live session's user ⇒ `terminated{identity-mismatch}` and no further output; a stale or foreign `resumeToken` ⇒ refused. A client message naming another participant ⇒ terminate (§SEC28.4).
3. `answer` twice for one `itemId` ⇒ second rejected (`error`), evidence keeps one entry; evidence order = acceptance order; at most 200 entries (W11-C bound).
4. `answer-result` points/combo equal game-api's `calculatePoints`/`summarizeSession` over the same sequence (imports `GA/src/domain/scoring.ts` read-only); `verdict` matches the stored key.
5. Checkpoint → restore on a new "node" ⇒ identical state hash.
6. Rebind past grace with no checkpoint ⇒ `terminated{safe-terminated}`, a tombstone effect, and **no** finalize effect (D-W12-8).
7. Caps: with cap N, the N+1th `hello` ⇒ `terminated{overloaded}`, existing sessions unaffected.
8. Drain: after `drain`, new `hello` ⇒ `terminated{draining}`; live sessions finish; no checkpoint dropped.
9. Finish ⇒ exactly one `finalize` effect with version 1; replaying the same input log yields a byte-identical finalize body.
10. Expiry (D-W12-17): `now > expiresAt` ⇒ further `answer` ⇒ `error`; exactly one `finalize` effect with the evidence accepted so far; then `terminated{expired}`.
11. `build-scenarios.ts` is deterministic (two runs identical) and the committed scenario golden equals its output; the golden passes a structural check (array of `{name, steps[], expect}`).
12. **Parity with generated types** (runs once C(b) has regenerated): a compile-time assignability check both ways between each hand-written type and its generated counterpart in `@kpss/contracts` (any field drift fails typecheck).
**Exit:** committed after C.

### W12-G — game-api reserve command and single-owner guard

**Scope:** D-W12-4, D-W12-5; migration 0003; route `POST /v1/internal/game/realtime-sessions`; guard on user routes and internal finalize; fixture takeover of three W11 test files.
**Tests (concrete):**
1. Flag off ⇒ route not registered (404), even with valid credentials.
2. Flag on: wrong/missing service secret ⇒ 401/403; a registered caller id other than `realtime-game` ⇒ 403; missing or invalid user bearer ⇒ 401; a body `userId` or missing `reserveRequestId` ⇒ 400.
3. Valid ⇒ 201, `authority = 'realtime'`, `user_id` = the bearer's verified `sub`, `reserve_request_id` stored; response validates against C's schema; answer keys only in the server-only field.
4. User `/answers` and `/finish` on a `realtime` session ⇒ 409 `SESSION_NOT_FINALIZABLE`, no `game_answers`/`game_results`/outbox row.
5. Internal finalize: on a `user` session with no stored finalization ⇒ 409 `SESSION_NOT_FINALIZABLE`; on a `user` session already committed by `/finish`, an identical internal replay ⇒ `ALREADY_COMMITTED` (W11 behaviour, no new row); on a `realtime` session from caller `realtime-game` ⇒ COMMITTED, one `game_results` row, one outbox row.
6. Existing user flow unchanged: `sessions-api`, `finalize-route`, `game-api`, `game-db-postgres`, `fail-closed-startup` tests green **unmodified**; `finalize-internal-route`, `finalize-domain`, `finalize.live-pg` green with only the listed `authority: "realtime"` fixture hunks.
7. DDL parity: `0003` SQL and `db/migrate.ts` produce the same columns/check/index (precedent `finalize-ddl-parity.test.ts`); pre-0003 rows read as `user`.
8. Reserve idempotency: same key + same body twice ⇒ 201 then 200 with an identical projection; same key + different scope ⇒ 409 `RESERVE_CONFLICT`. Live PG (`reserve.live-pg.test.ts`): 20 concurrent reserves with 20 distinct keys ⇒ 20 sessions; 20 concurrent reserves with **one** key ⇒ exactly 1 session and 20 identical `sessionId`s; **bite:** the same run on a scratch DB where the test itself drops the partial unique index yields > 1 session (proves the test can fail); concurrent user `/finish` + realtime finalize on one `realtime` session ⇒ exactly one result row, the user call 409.
9. No expiry check is added to finalize (D-W12-8): a test pins that `FINALIZABLE_STATUSES` and the `plan` status check are unchanged apart from the authority clause.
10. `GAME_RESERVE_COMMAND_ENABLED` read only in `GA/src/config.ts`.
**Exit:** one commit after the binding gate, after S.

### W12-H — TS reserve/finalize harness and stack launcher on real game-api

**Scope:** `launch-stack.ts` (in-process `createGameApp` on `127.0.0.1:0` against a scratch DB, both flags on, a local ES256 JWKS file generated at test time and wired to game-api's local-JWKS verifier option — exact config names re-read at base HEAD — a token minter, and the service-auth registry entry for `realtime-game`; returns `{gameApiUrl, serviceAuth, jwksPath, mint(sub), stop()}`); reference clients (`reserve-client-ref.ts`, `finalize-client-ref.ts`: retry on timeout/connection error/5xx with the **identical body, including `reserveRequestId`**; stop on 2xx or 4xx; journal entry until terminal); model sessions (S) driven through them.
**Tests (concrete, live PG, one file at a time):**
1. 50 sequential retries of one finalize body ⇒ 1 COMMITTED + 49 ALREADY_COMMITTED; 1 `game_results`, 1 outbox row.
2. 16 concurrent identical finalizes ⇒ same counts; game-api's local duplicate counter = 15 (W11-G `finalize-metrics`).
3. Two owners after a simulated rebind send different evidence ⇒ exactly one effect; the second gets 409 `FINALIZATION_CONFLICT` naming the stored version (§M41 R22).
4. Pending confirmation: the transport fails the first K attempts (injected) ⇒ the client reports `pending_confirmation`, the journal keeps the entry, attempt K+1 commits, the entry is cleared; no second effect.
5. **Late finalize (current behaviour pinned for `W12-OWN-4`):** the scratch session's `expires_at` set in the past (test-only SQL on the scratch DB) ⇒ the finalize is **COMMITTED**; the test fails if this changes without a recorded decision.
6. Server score equals the model's advisory score for every scenario in the golden.
7. Safe-terminated scenario ⇒ no finalize request is ever sent; the session stays `active` with no result row.
8. Lost reserve response: the transport drops the first response after the server committed (injected) ⇒ the retry returns the same `sessionId`; one `game_sessions` row.
**Report:** JSON with counts per test, consumed by V.
**Exit:** committed after G.

### W12-F — fences

1. **Go tree fence** (`w12-realtime-go-fence.test.ts`): walks `services/realtime-game/**` (`.go`, `go.mod`); fails on `database/sql`, `lib/pq`, `pgx`, `postgres://`, `kpss_game`, `GAME_DATABASE_URL`, any `DATABASE_URL` token, and `x-service-caller` values other than `realtime-game`. **Carve-out:** the token `DATABASE_URL` may appear only in `RG/internal/config/forbidden_env.go`, only once, inside one string-literal constant; every other banned token stays banned in that file. `go.mod`'s `require` set must equal the list in `docs/architecture/WAVE12_GO_MODULES.json` (absent file ⇒ empty list). Bites on planted fixtures under `w12-realtime-fence-fixtures/`: each banned token ⇒ red; `DATABASE_URL` in any other file ⇒ red; a second occurrence in the carve-out file ⇒ red; an unlisted module ⇒ red. If the tree does not exist, the test asserts absence and still runs the fixture bites.
2. **No game proxy** (`w12-no-game-proxy-fence.test.ts`): no TS file under `services/**` or `src/**` registers an upgrade handler or route under `/realtime-game` or imports from `services/realtime-game`; `T12/go-cross/**` may spawn the binary by path but not import it; bites on a fixture (§RT5/§FTA25).
3. **Env names:** no `REALTIME_GAME_*` name ends in `DATABASE_URL`; W12 live-PG names do not end in `DATABASE_URL`.
**Exit:** committed after H.

### W12-L — load/soak plan and driver

**Scope:** `REALTIME_GAME_LOAD_PLAN.md` (scenarios: connection storm, steady soak, per-node cap saturation, drain under load; metrics: handshake latency, answer→result latency, rejected-overloaded count, memory over time; **thresholds**: §O36 row 11 finalize p95 ≤ 5 s, everything else TBD, "measured, not judged"); a driver with a transport interface (Node 24 `WebSocket` adapter + in-memory adapter bound to S's model).
**Tests:** in-memory run of each scenario at a small configured scale ⇒ report fields present; cap scenario ⇒ exactly `total − cap` `overloaded` terminations; drain scenario ⇒ no in-flight session lost; the WebSocket adapter refuses a URL carrying a token in its query string.
**Exit:** committed after F. The real run against Go is GC's `T12/go-cross` load file (if approved), repeated in EV12.

### W12-GA1 — Go foundation (only if approved)

**Scope:** `cmd/realtime-game`; config from `REALTIME_GAME_*` env with the startup refusal of any `*_DATABASE_URL` variable (`config/forbidden_env.go`, F carve-out); `/health/live`, `/health/ready` (ready false while draining); JWT verification against a local JWKS file (ES256/RS256; issuer/audience/expiry; HS256 refused); per-node cap; drain controller; signal → drain wiring over an injected channel (D-W12-21); OTel spans/metrics for the §O22 game metrics (or structured-log equivalents under D-W12-10b).
**Tests (`go test`):** expired / wrong-issuer / wrong-audience / HS256 token ⇒ rejected; a `*_DATABASE_URL` in the environment ⇒ startup error naming the variable; cap+1 ⇒ refused; `drain.Begin()` during live sessions ⇒ ready=false, no new admissions, `Wait` returns only after sessions finished or checkpointed (fake session registry); a fake signal on the injected channel triggers `Begin`; telemetry in-memory exporter receives the listed span names.

### W12-GA2 — Go transport and protocol (only if approved)

**Scope:** WebSocket transport (approved module, or RFC 6455 framer under D-W12-10b); protocol codec for every `$defs` of C's protocol (generated Go structs from `contracts/generated/go` copied or mirrored — choice recorded by GA2, no hand drift: a test compares field sets against `contracts.go`); handshake deadline; `hello`/`resume` dispatch to GB's session layer through an interface.
**Tests:** token in a query string ⇒ refused; no first message before the deadline ⇒ `terminated{protocol-error}`; an unknown `type` ⇒ `error` + `terminated{protocol-error}`; frames above the C max-size bound ⇒ refused; `resume` whose verified `sub` ≠ the session's user ⇒ `terminated{identity-mismatch}` (with GB's fake).

### W12-GB — Go session state machine, checkpoint/rebind, parity (only if approved)

**Scope:** live session state (§RT22 class B), checkpoint (class C) to memory/local dir, local lock-file lease (D-W12-21), resume token, expiry (D-W12-17), tombstones (D-W12-8).
**Tests:** the parity runner executes **every** scenario of S's golden and requires identical outputs/effects (0 mismatches); kill a node process (`Process.Kill`) mid-session ⇒ a second process with the same checkpoint dir takes the lease after expiry and resumes; past grace ⇒ safe-terminate with a tombstone and no finalize; two processes never both hold one lease (concurrent acquire test, sharing-violation retry bounded and counted).

### W12-GC — Go Game Core clients, finalize journal, cross-language runs (only if approved)

**Scope:** reserve client (forwards the user bearer + service auth + `reserveRequestId`), finalize client with H's retry rules, append-only journal with the Go-side retry cutoff (D-W12-9); `T12/go-cross/**`.
**Tests:** `go test` against an in-process HTTP stub (retries, lost reserve response, duplicate, two-owner, pending, cutoff); journal survives a process restart and resumes. In the gate, `T12/go-cross/__tests__/go-finalize-cross.live-pg.test.ts` (H's launcher + the spawned binary): retries/duplicates/two-owner/pending/late-finalize/lost-reserve give the same counts as H tests 1–5 and 8. `go-load.live-pg.test.ts`: the local load run with L's WebSocket adapter at a configured scale, numbers recorded, not judged against invented targets.

### W12-V — readiness gate and evidence collector (code before the binding gate; real run in the tail)

`scripts/w12/collect-evidence.ts` gathers: test names/counts per slice, H and L reports, `go vet`/`go test` exit codes or `NOT_RUN` (and whether `-race` ran), Owner answers from §7, the governance strings. `realtime-readiness-gate.ts` maps them to §5's E-rows with `PASS | PARTIAL | BLOCKED_OWNER | NOT_APPLICABLE | FAIL`. Evidence identity (WAVE11 L501 pattern): only `docs/**`, `*.md` and AST-masked `scripts/check-core-runtime-boundaries.ts` (`realtime-game`, `game-core` `currentAuthority`/`notes` strings) and `src/test/architecture-boundaries.test.ts` (the closure-coupling `it`) may differ between `evidenceCommit` and HEAD. **Tests:** a `NOT_RUN` go result can never yield PASS for E2, E5, E7, E8b, E9, E10, E11; with Go `NOT_RUN` and every Go-free row green, the gate yields **DEV_READY(12) = PARTIAL** (bite: the fixture must produce PARTIAL, not FAIL or PASS); a skipped live-PG describe counts as missing; missing H report ⇒ E3/E4 FAIL; output deterministic for a fixed input.

### W12-O — DEV_READY(12) closure (tail)

`WAVE12_CLOSURE.md` (WAVE6_CLOSURE format: evidence commit, gate results, E-table, Owner items, `W12-OWN-*`, deferred gates); governance strings: `realtime-game` currentAuthority = "no Go runtime authority; local Go foundation DEV_READY (off by default)" or, without Go, "Go context deferred with documented contract (protocol + reserve/finalize)"; `game-core` notes updated for the reserve command and owner guard; roadmap §M26/§M9.7/§M42 notes; `DEFERRED_EXTERNAL_GATES.md` §4J. No journey-registry edit (§3.2).

---

## 5. Evidence and the DEV_READY(12) exit list (derived from §M26, §M9.7, §M37 rows 9/14, §O36 rows 11/11-inv, §RT14/§RT22/§RT23, §SEC28; not roadmap text)

EV12 runs on the mirror at `evidenceCommit` (D-XW-1), porcelain clean, all live-PG files with `W12_LIVE_PG_REQUIRED=1`, and `W12_GO_REQUIRED=1` when Go is approved.

| # | Exit criterion | Evidence | Expected |
|---|---|---|---|
| E1 | Neutral realtime session protocol exists, union-free, regenerated to all targets (§M9.7 item 1) | C tests 1–6 | PASS |
| E2 | Authenticated handshake binds identity from the verified `sub`; mismatch on resume terminates (§RT14, §SEC28.4) | S tests 1–2; GA2 resume test | PASS with Go; else **PARTIAL** (TS model only) |
| E3 | Duplicate `FinalizeGameSession` and duplicate reserve ⇒ exactly one durable effect, incl. two owners after rebind (§M37 row 9, §O36 11-inv, §M41 R22) | H tests 1–3, 8; G test 8 | PASS |
| E4 | One authoritative owner per session; the user path cannot finalize a realtime session (§M26.3) | G tests 4–5, 8 | PASS |
| E5 | State machine parity Go ≡ TS model on every scenario (§M9.7 item 3) | S tests; GB parity runner | PASS with Go; else **BLOCKED_OWNER** |
| E6 | Checkpoint / rebind / safe-terminate; no durable effect after a safe-terminate (§RT22) | S tests 5–6; H test 7; GB tests | PASS (model + harness); Go half PASS or BLOCKED_OWNER |
| E7 | Finalize retries are durable; "pending confirmation" never reported as success (§RT23) | H test 4; GC journal + cross test | PASS with Go; TS reference PASS; else **PARTIAL** |
| E8a | No DB credential, driver or Game Core DB name can enter the Go tree (fence + bites) (§SEC28.2, §M43) | F tests 1, 3 | PASS |
| E8b | The real Go tree holds none and refuses a DB env at startup | F test 1 over the real tree; GA1 startup refusal test | PASS with Go; else **BLOCKED_OWNER** |
| E9 | Per-node caps, overload rejection, graceful drain, OTel/§O22 metrics locally (§M9.7 items 6–8) | S tests 7–8; L tests; GA1 tests | PASS with Go; else **BLOCKED_OWNER** |
| E10 | Local load/soak run with recorded numbers; finalize p95 vs §O36 row 11 (≤ 5 s) recorded; other thresholds TBD (§M37 row 14) | L report; GC load run | PASS with Go (measured); else **BLOCKED_OWNER** |
| E11 | Real `go vet`/`go test` ran (D-W12-14); `-race` ran or its gap is named (D-W12-21) | collector | PASS or **BLOCKED_OWNER**, never "skipped = pass" |
| E12 | Everything new off by default; no `TARGET_AUTHORITY`; `realtime-game` stays `LEGACY_AUTHORITY` | G test 1; boundaries | PASS |
| E13 | Node never proxies game packets; no answer key in a client-visible message (§RT5, leak ban) | F test 2; C test 3 | PASS |
| E14 | Legacy live-game path retired (§M26.2 RET) | n/a: none exists (C2) | NOT_APPLICABLE |

**DEV_READY(12) = PASS** only if E1–E13 pass and none is skipped (a missing `-race` with the gap named does not block PASS; it is carried to `W12-EXT-HOSTED-CI`). **DEV_READY(12) = PARTIAL** if E1, E3, E4, E6 (model + harness), E8a, E12 and E13 pass, E2/E7 are PARTIAL or PASS, and E5, E8b, E9, E10, E11 are `BLOCKED_OWNER` with `W12-HUM-GO`/`W12-HUM-GO-DEPS` named. If `W12-HUM-SCOPE` = "not enabled": the closure states **"Realtime Game (Go) explicitly deferred with a documented contract"** (§M44), Go rows `NOT_APPLICABLE (deferred)`. DEV_READY(12) authorizes nothing beyond local work: no deploy, no traffic, no cohort, no `TARGET_AUTHORITY`, and **no Wave 13 step** (§M27).

---

## 6. Deferred external gates (new section §4J in `DEFERRED_EXTERNAL_GATES.md`, letter confirmed at closure)

| Id | Gate | Why deferred |
|---|---|---|
| `W12-EXT-HOSTED-CI` | Go job (`setup-go`, vet/test, **`-race` on Linux**, real SIGTERM drain test) and W12 gates in hosted CI | GitHub Actions billing |
| `W12-EXT-DEPLOYED-GO` | Deployed Go tier: gateway, session routing, lease service, checkpoint store, own bulkhead (§DP11, §DP12, §RT25) | Staging environment; store/topology product-open |
| `W12-EXT-REAL-LOAD` | Load/soak on real network and devices against the §O36 tier (§M37 row 14) | Paid infrastructure |
| `W12-EXT-SERVICE-IDENTITY` | `realtime-game` caller in the deployed caller registry; workload credential rotation (§M9.5) | Deployed secret management |
| `W12-EXT-INTERNAL-MATCHES` | Staff sessions (§M26.2 INT) | Real users |
| `W12-EXT-SHADOW` | Non-ranked sessions with no durable reward (§M26.2 SHDW) | Real users; production telemetry |
| `W12-EXT-CANARY` | Small cohort, Go authoritative for the active session (§M26.2 CAN, BROAD) | Real users; cohort flags in production |
| `W12-EXT-PROD-TELEMETRY` | §O22 game metrics and §O36 row 11 SLO from production | Production observability stack |
| `W12-EXT-CUTOVER` | Production apply of game migration 0003; client wiring to the Go endpoint; app-store/DNS for the game endpoint | Production data; operator approval |

**Owner actions (not external gates), listed in the closure:** `W12-HUM-SCOPE`, `W12-HUM-GO`, `W12-HUM-GO-DEPS`; optional `W12-HUM-CGO`.
**Recorded follow-ups:** `W12-OWN-1` multiplayer/rooms/ratings (product TBD); `W12-OWN-2` UUIDv7 finalization field; `W12-OWN-3` explicit abandon command; `W12-OWN-4` late-finalize rule (Game Core accepts finalizes after `expiresAt` today; product rule vs §RT23 "not lost" and the undefined §O36 row 11 success window; also covers the D-W12-17 expiry default); `W12-OWN-5` compose entry for the Go service; `W12-OWN-6` session sweeper (nothing moves sessions to `expired`); carried from Wave 11: `W11-OWN-5`, `W11-OWN-9`, `W11-OWN-11`.

---

## 7. Window decisions (tech lead, recorded during execution)

### R0 — critic pass on rev 1 (2026-11-20, all 27 items verified read-only at 5781e903)

| # | Outcome | Change in rev 2 |
|---|---|---|
| 1 | Accepted (verified `finalize.ts:74`, `game-service.ts:386`, `state-machine.ts:48`; no code writes `expired`) | Items **rewritten**, no expiry check added (it would change committed W11 behaviour for both paths): §0 row, C10, D-W12-8 (inert `active` session, guard + tombstone), D-W12-9 / `W12-OWN-4` reframed (late finalizes succeed), D-W12-17 (Go-side expiry mirrors HTTP), H test 5 pins current COMMITTED, S test 10, G test 9, `W12-OWN-6`. |
| 2 | Accepted (verified fixtures at `finalize-internal-route.test.ts:40-53/129-144`, `finalize.live-pg.test.ts:31-46`; also `game-db-postgres.test.ts` and W11-X's internal replay leg) | `authority` optional in TS; replay-first internal finalize; route-level user guard; G takes over the three W11-G test files for fixture hunks only; G test 6 lists them; W11-X stays green unmodified. |
| 3 | Accepted (`question-delivery.ts:74-75`) | `isCorrect` → `verdict` enum; key rules for every client-visible message; `answer-result` property set closed, no option index, no explanation; ban regex unchanged, messages added to the scanned list; rationale in D-W12-7. |
| 4 | Accepted with a correction: the Machine PATH **does** contain `C:\Program Files\Go\bin` (User PATH `%USERPROFILE%\go\bin`); `onPath` is false only in shells started before the install | §0 rows, D-W12-2, `W12-HUM-GO` reframed (confirm intent, pin go1.27.4), Gate 0 item 7 (cross-wave `go vet` risk), no-C-compiler gap stated now (D-W12-21, `W12-HUM-CGO`). |
| 5 | Accepted (W9-C pass verified: 8 tracked registry files, 996 insertions, 4 new schemas, untracked Java) | Gate 0 item 5 rewritten as an event + porcelain check; C split into phase a / phase b. |
| 6 | Accepted (`ir.mjs:208-220`, L238, L312, L347; 13 committed schemas use `oneOf`/`anyOf`) | §0 codegen row corrected; C test 1 says where each plant goes and adds a test-level union walk. |
| 7 | Accepted | D-W12-7 `hello.start` scope, `resume`, `welcome.resumeToken`; D-W12-5 request properties; D-W12-18 flow; identity-mismatch moved to resume (S test 2, GA2 test, E2). |
| 8 | Accepted (no uniqueness in 0001; `startSession` does not dedupe) | `reserveRequestId` + partial unique index; replay 200 / `RESERVE_CONFLICT`; G test 8 with a bite; H test 8. |
| 9 | Accepted | Refusal moved to GA1 `config/forbidden_env.go`; F carve-out rule with bites. |
| 10 | Accepted | GA split into GA1/GA2; Windows limits in D-W12-21 (drain via controller + injected signal channel; exclusive-create lease with bounded retry, precedent `2a25bffb`); real SIGTERM and `-race` to `W12-EXT-HOSTED-CI`. |
| 11 | Accepted | D-W12-20: H owns `launch-stack.ts`; GC owns `T12/go-cross/**`; vitest drives. |
| 12 | Accepted | E8 split into E8a/E8b; V test asserts the PARTIAL outcome. |
| 13 | Accepted (`journey-registry.ts:381-391`, `types.ts:55-67`) | Journey-registry edit removed from W12-O and §3.2; file added to the no-touch list. |
| 14 | Accepted (decision 6, L33; no recorded choice found) | The W12 binding gate is keyed to events; "SW10" is used only if decision 6 stays as adopted; Gate 0 item 4 records the choice. |
| 15 | Accepted (same evidence as 5) | Same as 5; fallbacks re-keyed to the W9-C commit event. |
| 16 | Accepted | §3.2: regeneration and reinstall at commit time on current HEAD; re-run if HEAD's registry moves; real commit gaps listed in §3.4a. |
| 17 | Accepted | S hand-types from C's schema files; S test 12 parity against generated types after C(b). |
| 18 | Accepted; orphan question checked: `contracts:check` discovers schemas only (`registry.mjs:150`) and does not scan `contracts/conformance/` (re-checked at Gate 0) | Scenario golden and its structural test moved to S. |
| 19 | Accepted with a condition | G codes new files early; edits to W11-G files per Gate 0 2a (after W11's last game-api-fixing step, or patch mode by lead record); commit after W11 final gates unchanged. |
| 20 | Accepted | D-W12-19 (gaps by default; optional second PG17 container after a memory check); Gate 0 item 9 count corrected to 7 files. |
| 21 | Accepted (WAVE10 §7 L-1) | F+L as one combined agent in the freed park slot, author-only. |
| 22 | Accepted | §3.4b merge order with live count. |
| 23 | Accepted | F reads the lead-owned `WAVE12_GO_MODULES.json`; GA1 cannot change it. |
| 24 | Accepted | Go slices ride free slots once approved; lead owns the gate-script Go half (Gate 0 item 8); `-race` needs `W12-HUM-CGO`. |
| 25 | Accepted | Header lists W7-X, W8 R1, W9 R2 incl. W9-C, W11-R/X/CD; every start and commit keyed to events; live agent count (Gate 0 item 10). |
| 26 | Accepted with a correction: D-XW-4 does appear in WAVE9 §7 L-2 (`WAVE9_EXECUTION_BRIEF.md:640`), but only as a working-tree edit, not in HEAD and not in CROSS_WAVE_SCHEDULE | Gate 0 item 2 restates it ("only commit order is kept, for file-disjoint slices; shared files stay mutexed in the working tree"); item 4 records it in CROSS_WAVE_SCHEDULE. |
| 27 | Accepted | §3.4c estimate in CROSS_WAVE units, spill case, critical paths, tail stated as strictly sequential after W10-O. |

No item was rejected.

### Owner decisions (Gate 0 & patch-mode execution)

- `W12-HUM-SCOPE: enabled`
- `W12-HUM-GO: approved`
- `W12-HUM-GO-DEPS: approved`
- `W12-HUM-CGO: absent` (no C compiler on Windows runner; `-race` gap deferred to `W12-EXT-HOSTED-CI` per D-W12-21).
