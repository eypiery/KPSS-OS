# KPSS-OS Agent Office

A local control room for the KPSS-OS multi-agent autopilot: a pixel office where the three
providers (Claude, Gemini, Codex) visibly work, an operations dashboard, a LIVE / HISTORY
event timeline, and an optional, tightly allowlisted control surface (CONTINUE, STATUS,
GRACEFUL STOP).

**This application is NOT the orchestration authority.** The deterministic orchestrator and
its continuous supervisor (`.agent-orchestration/scripts/ao.mjs`) decide everything. The
office reads their state files and draws them. Its only way to *act* is to run one of three
existing, official CLI entrypoints — `npm run agents:continue`, `npm run agents:stop`,
`npm run agents:status` — exactly as the owner would in a terminal, with every orchestrator
guard still in force. It cannot authorize, claim, retry, commit, push, merge, deploy, edit
configuration or run anything else. The CLI keeps working exactly as before; the dashboard
is an optional surface, not a replacement.

This is developer tooling. It is not part of the KPSS-OS web application, has its own
`package.json`, and is excluded from the app's typecheck, lint and build.

## Run it

```bash
cd tools/agent-office && npm ci        # once

npm run demo                            # scripted demo story, DEMO DATA badge, nothing executed
npm run local                           # this checkout's own .agent-orchestration
KPSS_ORCHESTRATION_ROOT=/path/to/control-worktree/.agent-orchestration npm run local
```

From the repo root: `npm run agent-office:install`, `npm run agent-office:demo`,
`npm run agent-office:local` (`npm run agent-office` uses `DATA_SOURCE`, default demo).

Open http://127.0.0.1:4317.

| Variable | Default | Meaning |
|---|---|---|
| `DATA_SOURCE` | `demo` | `demo` or `local` |
| `KPSS_ORCHESTRATION_ROOT` | this checkout's `.agent-orchestration` | `local` only; the `.agent-orchestration` directory of the control checkout the supervisor runs from. Its parent directory is the **control checkout** whose `npm run agents:*` scripts the control plane runs |
| `AGENT_OFFICE_CONTROL` | `on` | `off` = the V1 read-only office: no control endpoints at all |
| `AGENT_OFFICE_PORT` | `4317` | 1024–65535 |
| `AGENT_OFFICE_HOST` | `127.0.0.1` | only loopback values are accepted |
| `AGENT_OFFICE_POLL_MS` | `1500` | local-mode poll interval |
| `DEMO_SPEED` | `1` | demo playback speed |

On Windows the control checkout is typically `C:\Projects\.agent-wt\control`, so
`KPSS_ORCHESTRATION_ROOT=C:\Projects\.agent-wt\control\.agent-orchestration`. The variable
is a path only — never a secret.

For UI work: `npm run dev:server` and `npm run dev:ui` (Vite proxies `/api` to the bridge).

## Architecture

```
CONTINUOUS SUPERVISOR + ORCHESTRATOR  (ao.mjs, .agent-orchestration/*)   ← the only authority
        │ state files (read-only)                    ▲ npm run agents:continue | agents:stop | agents:status
        ▼                                            │ (verified canonical scripts, fixed argv, no shell)
READ PATH  server/adapters/local.ts                 CONTROL PATH  server/control/*
  checks root, tails JSONL, polls JSON,               commands.ts  compile-time allowlist + script check
  read-only git (rev-parse, log)                      plane.ts     state checks, single-flight, audit
  local-normalize.ts / handoff.ts                     guard.ts     loopback · Host · Origin · JSON · token
        │ Zod-validated Snapshot + canonical events   runner.ts    spawn (no shell), bounded, redacted
        ▼                                            │
server/http.ts  127.0.0.1 only · GET read API · SSE /api/stream · 3 POST control endpoints
        ▼
src/  React UI
  TopBar (status, session, wave/slice, task, uptime, LIVE, VIEW, controls)
  Banners (blocker, safe stop, history) · PixelOffice (canvas) · OpsPanel · EventStream · AgentDrawer
  shared/office.ts  deriveOffice(snapshot, events, now) → characters, stations, packets, mood
```

- `shared/` is the contract used by both sides: `events.ts` (canonical events), `snapshot.ts`,
  `control.ts` (control contract, kept apart from the event stream), `scope.ts` (LIVE vs
  HISTORY), `office.ts` (pure visual mapping), `reducer.ts` (demo only).
- The browser connects to `/api/stream` (Server-Sent Events): snapshots, new events and
  control-plane state, all validated with Zod. It keeps at most 500 events and reconnects with
  exponential backoff, resuming from the last event id.

## LIVE vs HISTORY

The top bar shows the session status and a **VIEW: LIVE / HISTORY** switch; the timeline has
`ALL / LIVE / HISTORY` scope chips.

- **LIVE** = events of the *current* continuous session only (`session.json › sessionId`).
- **HISTORY** = earlier sessions, dry runs, and records written while no session ran. Every
  history row carries a `HISTORY` badge; detected dry-run records also carry `DRY RUN`. In
  HISTORY view a banner says so and names the last dry run (`reports/continuous/dry-run.json`).
  The office, crew and top bar always show the current state.

Evidence, strongest first (`shared/scope.ts`): an explicit dry-run mark → the session id the
orchestrator stamped on the record → the record's time inside the current session's window.
A record with no evidence is HISTORY. Dry runs are detected exactly: discovery records
(`slice.proposed`, `slice.lead`) are written only by `discoverOnce`, which runs either inside
a running session or as `agents:continue --dry-run`; one written while no session was running
is a dry run (`server/adapters/local.ts › SessionTracker`). The orchestrator stamps those with
the *ended* session's id (`recordHistory` reads the current `session.json`), which is why the
id alone was misleading in V1.

## Control plane (CONTINUE · STATUS · GRACEFUL STOP)

| Button | Runs | Enabled when | Confirmation |
|---|---|---|---|
| **CONTINUE** | `npm run agents:continue` | no supervisor running or starting, no stop under way, no BLOCKED task in the queue, owner policy not off, source readable | *Start autonomous development?* with wave, last slice and next expected action; a BLOCKED session also needs “I have taken the human decision this blocker needs” |
| **STATUS** | `npm run agents:status` | not already running (≥ 3 s apart) | none; output opens in a read-only sheet |
| **GRACEFUL STOP** | `npm run agents:stop` | a supervisor/runner is active or a crashed session is still marked running; no stop already requested | *Request safe stop?* — the current task reaches a safe point |

- Before anything runs, `<control checkout>/package.json` must map `agents:continue`,
  `agents:stop` and `agents:status` to the orchestrator's canonical command line **verbatim**,
  with no `pre`/`post` hooks. Otherwise control shows **CONTROL UNAVAILABLE** and runs nothing.
- npm is started as `node npm-cli.js run <script>` in the control checkout: no shell, fixed
  argv, `npm_*` variables of the office's own npm stripped (so `npm --prefix tools/agent-office
  run local` can never redirect it to the office's package.json).
- Ten clicks start one supervisor: each action is single-flight, the plane refuses CONTINUE
  while one runs (`CONTINUE IN PROGRESS`), while the supervisor runs (`ALREADY RUNNING`) and
  for 45 s after the CLI reported a start (`ALREADY STARTING`); a second stop is
  `STOP ALREADY REQUESTED`. The orchestrator's own lease guards still apply on top.
- No kill, ever: `agents:stop` waits up to 15 minutes for a safe point by itself. The UI shows
  **STOPPING SAFELY…** until the CLI exits, then **SAFE FOR HUMAN TAKEOVER** (or what the CLI
  reported instead).
- Every request is audited (`CONTROL_<ACTION>_REQUESTED | ACCEPTED | REJECTED | COMPLETED |
  FAILED`) in memory and in `.local/control-audit.jsonl` (git-ignored), shown in the timeline
  under **CONTROL** — never mixed into the orchestrator's event stream.
- Demo mode has the same buttons, but nothing is executed: the demo story reacts and every
  result says DEMO.

Details and the threat model: [docs/CONTROL_PLANE.md](docs/CONTROL_PLANE.md).

## Demo mode

`DATA_SOURCE=demo` replays a ~100 s story in a loop: supervisor STARTING → Gemini plans at the
PLAN board → Claude's Lead review at the lead desk → Gemini implements at its desk → Claude
tests at the QA bench → TEST_FAILED → Gemini retries → second failure → Lead triage →
ESCALATION with a task packet flying Gemini → Claude → Claude implements (takeover) → Gemini
reviews, Codex guards the spec → COMMIT → TASK_DONE → structured handoff → Claude COOLDOWN in
the break room while Gemini and Codex continue → SLICE_DONE → everyone idle → next discovery →
Lead BLOCK → BLOCKED banner and red alert → PAUSED → loop. CONTINUE / STOP / STATUS work on
the story (STOP shows the safe-stop flow and ends STOPPED).

Every demo event has an id `demo-…` and `metadata.demo = true`, each loop is its own
`demo-session-n`, and the top bar shows **DEMO DATA**. The local adapter never loads demo
code, so demo data cannot appear in local mode.

## Local mode

`DATA_SOURCE=local` reads `KPSS_ORCHESTRATION_ROOT`:

- Missing root or missing `config/orchestration.json` / `scripts/ao.mjs` → **SOURCE OFFLINE**
  with the reason. It does not crash.
- A corrupt or oversized file is skipped and listed as a diagnostic (**DEGRADED**).
- A session that says RUNNING with a stale supervisor lease is **STOPPED** (or **STARTING**
  during the first minute after the owner's grant).

Every field and its source file is listed in [docs/SOURCE_MAP.md](docs/SOURCE_MAP.md). Values
the orchestrator does not record (tokens, cost, quota, plan usage) are `N/A`, never estimated.

## Pixel office

Each character is a **provider** with a fixed identity (name, colours, desk, name plate); the
**role** is dynamic and decides where in the office the character goes. There are no fake
Tester / Reviewer / Spec Guardian characters.

| Role / state | Area | Pose / indicator |
|---|---|---|
| PLANNER, PROPOSER (PLANNING) | PLAN board | pointing at the board (the board's cards are the real queue: ready / running / done / blocked) |
| IMPLEMENTER (IMPLEMENTING) | own desk on the DEV FLOOR | typing, screen lit |
| TESTER (TESTING) | QA BENCH | at the bench, test bars animate |
| REVIEWER (REVIEWING) | REVIEW room | reading a document |
| SPEC_GUARDIAN | SPEC lectern | reading the spec |
| LEAD (Lead review / triage) | LEAD DESK (review room) | behind the lead desk, lamp on |
| WAITING | own desk | clock bubble |
| RETRYING | own desk | yellow `try n/max` |
| COOLDOWN | BREAK area | coffee, `m:ss` countdown when the until is known |
| BLOCKED | where it stands | red alert, `! blocked` |
| DONE | where it finished | brief check sparkle |
| ESCALATION | own desk | `takeover`, packet arrives |
| IDLE | desk → stroll → break, on a deterministic schedule | never a working pose |

Workers walk through the doorways between rooms. The room itself carries the supervisor's
real state: a wall sign (RUNNING, STARTING, SAFE STOP, PAUSED, STOPPED, BLOCKED, IDLE,
OFFLINE), warm lights while running, dimmed lights when paused/stopped/idle, a red alarm lamp
and red edge when blocked, and FINISHING tags on workers completing their step during a
graceful stop. A task packet flies desk to desk only on a real `ESCALATION`,
`AGENT_ASSIGNED` (with a previous holder) or `HANDOFF_CREATED` event; a commit chip rises
from the server rack only on a real `COMMIT_CREATED`. The wall clock shows the viewer's real
time. Under `prefers-reduced-motion` nothing walks, blinks or flies; all information stays in
the text panels.

The canvas renders at ~30 fps with a cached static layer, fits the stage at any size (V1 used
integer-only scaling), and on phones becomes a sideways-pannable window so the workers stay
legible.

## Operations dashboard

- **Top bar:** KPSS-OS AUTOPILOT, LIVE indicator (or HISTORY VIEW), status + phase, session
  id, wave / slice, task, uptime, VIEW switch, control buttons, data-source badge.
- **Banners:** SOURCE OFFLINE / DEGRADED; **BLOCKED** (wave / slice, reason, category, task,
  provider, since, recommended next action — only the fields the source records);
  **STOPPING SAFELY… / SAFE FOR HUMAN TAKEOVER**; **HISTORY VIEW**; control feedback
  (e.g. `ALREADY RUNNING`).
- **Crew cards:** provider, role, state, task, slice, attempt, health, cooldown, calls, time in
  the current role, latest event. Click a card or a character for the drawer.
- **Next expected:** a kind (WAITING FOR PROVIDER, LEAD REVIEW, RETRY SCHEDULED, COOLDOWN,
  DISCOVERING, PLANNING, QUEUE EMPTY, READY TO CONTINUE, BLOCKED, PAUSED, STOPPING, …) and a
  sentence built only from evidence.
- **Queue, metrics** (retries, escalations, commits), **git** (latest commit, integration HEAD),
  **latest handoff**.
- **Agent drawer:** provider, role, state, wave, slice, task, attempt / max, worktree, started,
  elapsed, time in role, health, cooldown, calls, commit, latest event, the last 20 relevant
  events (with HISTORY / DRY RUN badges), and the structured handoff. Never raw prompts, model
  transcripts or log contents.
- **Timeline:** `ALL · LIVE · HISTORY` and `CLAUDE · GEMINI · CODEX · ERRORS · GIT · CONTROL ·
  SUPERVISOR`, search by task id / slice id / commit prefix, newest/oldest toggle, at most 300
  rows rendered from the 500 kept.

### Structured handoff (context diet)

`{taskId, provider, role, status, changedFiles, tests, commit, decisions, risks,
reviewerNeeds, nextDependency}` is normalized from the records the pipeline already writes per
attempt (`reports/<task>/attempt-<n>/implementer.json, gates-*.json, tester.json,
reviewer.json, spec-guardian.json, lead-triage.json, routing.json, independence.json,
outcome.json`) plus the integrated commit's file list. Model-written text is clipped to one
line. Without task, provider and status there is no handoff and the UI says
**Handoff unavailable**. A future canonical `handoff.created` record is already mapped
(see [docs/FUTURE_ORCHESTRATOR_CHANGE.md](docs/FUTURE_ORCHESTRATOR_CHANGE.md)).

## V3: Claude Manager, worker instances, Governor, team conversation

The dashboard is in Turkish; technical words the team uses as-is (slice, task, handoff, review,
cooldown, retry, commit, worker, BLOCKED) stay in English. The bridge protocol (event names,
control codes, CLI output) stays English and is translated in `src/lib/tr.ts` only.

- **Claude Manager** (`shared/team.ts › deriveTeam`): one, read-only — it decides (slice/plan
  review, triage: retry / takeover / BLOCK), it never writes code. It has its own office in the
  pixel plan (YÖNETİCİ, brass trim, crown and sash) and its own brass card on the panel; it never
  walks to a worker desk. Its state comes only from `LEAD_*` / triage events.
- **Worker instances**: `claude#1`, `gemini#1`, `gemini#2`, `codex#1` … — as many as the
  Governor's worker cap (`config › governor.workers`) or as the records actually show, never
  invented. The holder of a task comes from `runner.json › active[].worker` (local) or the event's
  `worker`; a verifier role runs on a free instance of its provider. Each instance is ACTIVE /
  IDLE / COOLDOWN / BLOCKED; the pools count them plus the tasks the Governor holds back. In the
  office, instance #n sits in desk row n (two rows drawn; #3+ are listed on the panel).
- **Budget/Limit Governor** (`shared/governor.ts`, a read-only mirror of
  `scripts/lib/governor.mjs`): measured provider CALLS in the rolling window
  (`state/budget/calls.jsonl`) against the orchestrator's **internal conservative limits** —
  never a subscription quota, never tokens, never an estimate. Levels OK → CONSERVE →
  MANAGER_ONLY → EXHAUSTED, the Manager reserve, live cooldowns (`state/provider-health.json`)
  and the waits of open tasks (`state/governor.json`). A provider without a configured limit shows
  its count and "limit yok". An orchestrator without a `governor` block shows "Governor kaydı yok".
- **Team conversation** (`deriveMessages`): who gave whom what and who answered —
  Manager → worker assignments, worker → Manager results and handoffs, escalations, Manager
  decisions, Governor waits/cooldowns, blocks addressed to the human. Every line is built from
  event fields plus the real task title (`queue/tasks/*.json › title`) and the handoff's own
  one-line `summary`; nothing is a model's reasoning, prompt or transcript (model-written text is
  cut to its first line, ≤ 200 chars). Wide screens show it beside the event stream; narrower
  ones switch between them with tabs.

Local mode reads three more files, all read-only: `state/budget/calls.jsonl` (its newest 512 KB,
re-read only when it changed), `state/governor.json`, and the `governor` block of
`config/orchestration.json`. The control surface is unchanged from V2.

## Security model

- Binds `127.0.0.1` only; any other `AGENT_OFFICE_HOST` is refused at startup. Requests from a
  non-loopback peer are refused.
- `Host` must be loopback (DNS-rebinding guard); a cross-origin `Origin` is refused.
- READ PATH: `GET`/`HEAD` only on `/api/health`, `/api/snapshot`, `/api/events?since=`,
  `/api/tasks`, `/api/stream`, `/api/control` (state + token), `/api/control/status` (last
  status output). No endpoint takes a path, file name, command or git argument.
- CONTROL PATH: exactly `POST /api/control/continue|stop|status`, byte-exact paths, and each
  request must have a loopback peer and Host, the office page's own `Origin`,
  `Sec-Fetch-Site: same-origin` when sent, `Content-Type: application/json`, the per-start
  `x-agent-office-token`, no query string, and a ≤ 256-byte body that is exactly
  `{"confirm":true}` (CONTINUE: optionally `"acknowledgeBlocker":true`; STATUS: `{}`).
  Anything else is 400/403/404/405/413/415 and nothing runs. No CORS headers are ever sent.
- File access goes through `server/safe-path.ts`: no `..`, no absolute segments, no NUL,
  symlinks must stay inside the root, credential-like names are refused even inside it. The
  control plane reads exactly two fixed files (`package.json`, `.agent-orchestration/scripts/
  ao.mjs`) and writes exactly one (`.local/control-audit.jsonl`).
- Git: only `rev-parse` and `log`, through `execFile` (no shell), validated refs, timeout,
  scrubbed environment.
- Everything sent to the browser — snapshots, events, CLI output, audit messages — passes
  `shared/redact.ts`. Role logs, prompts and transcripts are never read, only their names and
  times.
- Strict CSP (`default-src 'self'`, no inline scripts), `X-Content-Type-Options`,
  `frame-ancestors 'none'`.

## Event model

`shared/events.ts` defines the canonical events, from `SUPERVISOR_STARTED` /
`SUPERVISOR_ALIVE` to `GRACEFUL_STOP_STARTED`, with the fields `id, timestamp, event,
provider, role, wave, slice, task, attempt, maxAttempts, status, message, worktree, commit,
fromProvider, toProvider, metadata`. `parseEvents` validates each one; a malformed event is
dropped and reported as a diagnostic. Events are ordered by timestamp, then id, and
deduplicated by id on both server and client. Events the office derives from observed records
(runner steps, role logs, routing records, the STOP marker, the supervisor lease) carry
`metadata.derivedFrom`.

## Tests

```bash
npm test          # vitest: V1 + V2 suites + V3 (governor, instances, Manager, conversation, office)
npm run typecheck
npm run build
```

The control tests run CONTINUE only with a fake runner. STOP and STATUS also run the real
canonical CLI end to end, against a throw-away `AO_RUNTIME_DIR`, and assert that the
repository's own runtime is untouched.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `SOURCE OFFLINE` | `KPSS_ORCHESTRATION_ROOT` is wrong, or the checkout has no supervisor yet (`config/orchestration.json`, `scripts/ao.mjs`) |
| `DEGRADED` with diagnostics | a state file is corrupt, oversized, or the session says RUNNING without a live lease |
| `CONTROL UNAVAILABLE` | the control checkout's `package.json` lacks the canonical `agents:*` scripts (or wraps them in hooks), or npm was not found next to Node; hover the chip for the reason |
| `READ-ONLY` | started with `AGENT_OFFICE_CONTROL=off` |
| CONTINUE disabled | hover it: already running, a stop is under way, BLOCKED tasks need `agents:unblock` from the CLI, or continuous mode is off in `authorization.json` |
| LIVE timeline empty | no current session; switch to HISTORY |
| every provider `UNKNOWN` | no `provider.call` events this session yet |
| git `N/A` | the integration branch does not exist locally |
| page shows 403 | open it as `127.0.0.1` or `localhost`, not through another host name |
| `dist not built` (503) | run `npm run build`, or use `npm run demo` / `npm run local`, which build first |
