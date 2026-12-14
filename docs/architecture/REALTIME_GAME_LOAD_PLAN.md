# Realtime Game Load & Soak Test Plan (Wave 12 — W12-L)

> Companion to `docs/architecture/WAVE12_EXECUTION_BRIEF.md` (§2 D-W12-1, D-W12-11; §4 `W12-L`, `W12-GC`), `docs/architecture/PLATFORM_ARCHITECTURE.md` (§O22, §O34, §O36 row 11 & 11-inv, §RT5, §RT14, §RT22, §RT23, §SEC28), and `docs/architecture/MIGRATION_ROADMAP.md` (§M37 row 14).

## 1. Scope & Transport Invariants

- **Target service:** `services/realtime-game/` (Go active-session WebSocket tier hosting single-player `hizli-tur` rounds, D-W12-1).
- **Direct connection (§RT5 / §FTA25):** Load clients connect directly to the Go WebSocket endpoint (`ws://` / `wss://`). Node never proxies game packets.
- **Identity & token rule (§RT14):** The bearer JWT is sent **only** inside the `hello` / `resume` message body. The WebSocket adapter refuses any URL containing a token or credential in its query string (`?token=...`, `?access_token=...`, `?bearer=...`, `?jwt=...`, `?auth=...`).
- **Client implementation (D-W12-11):** `scripts/w12/load/` uses **Node 24's built-in global `WebSocket` client** with zero new npm dependencies, plus an in-memory transport adapter for deterministic self-tests and model verification.

## 2. Scenarios

| ID | Scenario | Objective | Observed Behaviours |
|---|---|---|---|
| `connection-storm` | Burst of concurrent WebSocket handshakes and `hello` starts | Measure handshake latency under simultaneous admission | All accepted sessions receive `welcome` + first `question` and complete cleanly |
| `steady-soak` | Sustained rounds (`hello` → `question` → `answer` × N → `finalize-status` → `terminated{finished}`) over a configured duration/round count | Measure steady-state `answer-result` and finalize latency plus RSS / heap memory over time | No unbounded heap/RSS growth; all rounds finalize cleanly |
| `cap-saturation` | Submit `total` concurrent `hello` connections where `total > cap` against a node with configured `perNodeCap = cap` | Verify overload shedding preserves active sessions | First `cap` sessions complete (`finished`); **exactly `total − cap`** receive `terminated{outcome: "overloaded"}` |
| `drain-under-load` | Start `inFlight` live sessions, trigger node drain (`draining = true`), and submit `postDrainAttempts` additional `hello` connections | Verify graceful drain (§M9.7, D-W12-21) | All `inFlight` sessions complete (`inFlightLost = 0`); new `hello` attempts receive `terminated{outcome: "draining"}` |

## 3. Collected Metrics

Every `RealtimeLoadReport` (`schemaVersion: "w12-load-report.v1"`) records:

- **Latency summaries (`min`, `p50`, `p95`, `p99`, `max`, `count`, in ms):**
  - `handshake`: `hello` sent → `welcome` (or terminal rejection) received
  - `answerResult`: `answer` sent → `answer-result` received
  - `finalize`: final answer / `finalize-status: pending_confirmation` → `finalize-status: confirmed` (or `terminated{finished}`)
- **Counters:**
  - `totalAttempts`, `admitted`, `completed`, `rejectedOverloaded`, `rejectedDraining`, `inFlightLost`, `errors`
- **Memory over time (`process.memoryUsage()` samples):**
  - `samples[]`: `{ timestampMs, rssBytes, heapUsedBytes, heapTotalBytes, externalBytes }`
  - `peakRssBytes`, `peakHeapUsedBytes`, `deltaHeapUsedBytes`

## 4. Thresholds Policy (Measured, Not Invented)

- **Canonical SLO target (§O36 row 11):** `finalize` p95 (`finalize-request -> durable Game Core commit`) **≤ 5000 ms (5 s)**.
- **Canonical correctness invariant (§O36 row 11-inv, §O34):** **Zero-tolerance** — no duplicate durable Game Core business effect for one finalization identity (at-least-once delivery, idempotent Game Core commit).
- **All other thresholds (`handshake` latency, `answerResult` latency, `perNodeCap`, soak concurrency, memory ceiling):** **TBD (`null` in report `thresholds`) — measured and recorded, never judged against invented numbers.** Production/network-realistic targets belong to `W12-EXT-REAL-LOAD` (`DEFERRED_EXTERNAL_GATES.md` §4J).

## 5. Local Execution & Gate Usage

- **Transport-free self-test (W12-L):** `src/test/w12-realtime/load/__tests__/load-driver.test.ts` exercises all four scenarios over the in-memory adapter and verifies URL token-query rejection on the `WebSocket` adapter.
- **Go cross-language load run (W12-GC, if Go approved):** `src/test/w12-realtime/go-cross/go-load.live-pg.test.ts` runs `scripts/w12/load/` over `createWebSocketTransport` against the spawned Go binary + `game-api` on scratch PG17 and records the measured numbers into the evidence bundle (`EV12`).
