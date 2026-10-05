# KPSS-OS Agent Office

A local, read-only window onto the KPSS-OS multi-agent autopilot: a pixel office where the
three providers (Claude, Gemini, Codex) visibly work, next to an operations dashboard and a
live event stream.

**This application is NOT the orchestration authority.** The supervisor (`scripts/ao.mjs`
and `.agent-orchestration/`) decides everything. The office only reads its state files and
draws them. It cannot start, stop, authorize, claim, retry, commit, push or change anything.

This is developer tooling. It is not part of the KPSS-OS web application, has its own
`package.json`, and is excluded from the app's typecheck, lint and build.

## Run it

```bash
cd tools/agent-office && npm ci        # once

npm run demo                            # scripted demo story, DEMO DATA badge
npm run local                           # this checkout's own .agent-orchestration
KPSS_ORCHESTRATION_ROOT=/path/to/control-worktree/.agent-orchestration npm run local
```

From the repo root the same commands are `npm run agent-office:install`,
`npm run agent-office:demo` and `npm run agent-office:local` (`npm run agent-office` uses
`DATA_SOURCE`, default demo).

Open http://127.0.0.1:4317.

| Variable | Default | Meaning |
|---|---|---|
| `DATA_SOURCE` | `demo` | `demo` or `local` |
| `KPSS_ORCHESTRATION_ROOT` | this checkout's `.agent-orchestration` | `local` only; point it at the control worktree the supervisor actually runs from if that is a different checkout |
| `AGENT_OFFICE_PORT` | `4317` | 1024–65535 |
| `AGENT_OFFICE_HOST` | `127.0.0.1` | only loopback values are accepted |
| `AGENT_OFFICE_POLL_MS` | `1500` | local-mode poll interval |
| `DEMO_SPEED` | `1` | demo playback speed |

For UI work: `npm run dev:server` and `npm run dev:ui` (Vite proxies `/api` to the bridge).

## Architecture

```
supervisor (ao.mjs, .agent-orchestration/*)      ← the only authority
        │  files on disk (read-only)
        ▼
server/adapters/local.ts ─┐                       server/adapters/demo.ts
  checks root, tails       │  OrchestratorAdapter   scripted story,
  JSONL, polls JSON,       ├─ getSnapshot           metadata.demo = true
  read-only git            │  getSession / getTasks
        │                  │  getProviders
        ▼                  │  getEventsSince(cursor)
local-normalize.ts        │  subscribe
  Zod-validated Snapshot  ─┘
  + canonical OfficeEvents
        │
        ▼
server/http.ts   127.0.0.1 only · GET/HEAD only · SSE /api/stream
        │
        ▼
src/  React UI
  shared/office.ts  deriveOffice(snapshot, events, now) → characters, packets, flashes
  PixelOffice (canvas) · OpsPanel · EventStream · AgentDrawer
```

- `shared/` holds the contract used by both sides: `events.ts` (event types + Zod schema),
  `snapshot.ts`, `reducer.ts` (demo only) and `office.ts` (pure visual mapping).
- The browser connects to `/api/stream` (Server-Sent Events). It receives a snapshot and
  new events, validates both with Zod, keeps at most 500 events, and reconnects with
  exponential backoff (1 s → 15 s), resuming from the last event id.

## Demo mode

`DATA_SOURCE=demo` replays a ~80 second story in a loop: slice discovery, plan, Gemini
implements, Claude's tests fail twice, Lead triage escalates Gemini → Claude, Claude takes
over, review and spec guard pass, commit, a structured handoff, a Claude cooldown, two more
tasks, slice done, and finally a Lead block that pauses the session.

Every demo event has an id `demo-…` and `metadata.demo = true`, and the top bar shows a
**DEMO DATA** badge. The local adapter never loads demo code, so demo data cannot appear in
local mode.

## Local mode

`DATA_SOURCE=local` reads `KPSS_ORCHESTRATION_ROOT`:

- If the root is missing, is not a directory, or lacks `config/orchestration.json` or
  `scripts/ao.mjs`, the office shows **SOURCE OFFLINE** with the reason. It does not crash.
- A corrupt or oversized file is skipped and listed as a diagnostic (**DEGRADED**).
- A session that says RUNNING with a stale supervisor lease is shown as **STOPPED** (or **STARTING** during the first minute after the owner's grant, before the supervisor's first heartbeat).

Every field and its source file is listed in [docs/SOURCE_MAP.md](docs/SOURCE_MAP.md).
Values the orchestrator does not record (tokens, cost, quota, plan usage, structured
handoffs) are shown as `N/A` or "Handoff unavailable", never estimated.

## Security model

- Binds `127.0.0.1` only. Any other `AGENT_OFFICE_HOST` is refused at startup.
- Rejects requests whose `Host` or `Origin` is not loopback (DNS-rebinding guard).
- Only `GET`/`HEAD`; everything else is `405`. Fixed endpoints: `/api/health`,
  `/api/snapshot`, `/api/events?since=`, `/api/tasks`, `/api/stream`. No endpoint takes a
  path, file name, command or git argument.
- File access goes through `server/safe-path.ts`: no `..`, no absolute segments, no NUL,
  symlinks must stay inside the root, and credential-like names (`.env*`, `credentials*`,
  `*.pem`, `*.key`, `id_*`, `auth.json`, `tokens.json`, cookies, secrets) are refused even
  inside the root. Task ids from state files are validated before they become paths.
- Git: only `rev-parse` and `log`, through `execFile` (no shell), with validated refs, a
  timeout and a scrubbed environment.
- Everything sent to the browser passes `shared/redact.ts` (API keys, GitHub/Google/Slack/AWS
  tokens, JWTs, bearer/basic auth, URL credentials, `KEY=value` secrets; secret-named fields
  are dropped). Role logs, prompts and transcripts are never read, only their names and
  times.
- Strict CSP (`default-src 'self'`, no inline scripts), `X-Content-Type-Options`,
  `frame-ancestors 'none'`, no CORS headers.

## Event model

`shared/events.ts` defines the canonical events, from `SUPERVISOR_STARTED` to
`GRACEFUL_STOP_STARTED`, with the fields `id, timestamp, event, provider, role, wave, slice,
task, attempt, maxAttempts, status, message, worktree, commit, fromProvider, toProvider,
metadata`. `parseEvents` validates each one; a malformed event is dropped and reported as a
diagnostic, and the rest still load. Events are ordered by timestamp, then id, and
deduplicated by id on both server and client.

## Pixel mappings

Each character is a **provider**, not a role. Roles move between providers; the character
walks to the station of the role it holds right now.

| Visual state | Station | Bubble |
|---|---|---|
| IDLE | office floor | — |
| PLANNING | plan board | plan |
| IMPLEMENTING | own desk, screen lit | code |
| TESTING | QA bench | test |
| REVIEWING | review shelves | review |
| SPEC_GUARDIAN | spec lectern | spec |
| WAITING | own desk | wait |
| RETRYING | own desk | try n/max |
| COOLDOWN | break room | m:ss countdown |
| BLOCKED | own desk, red | blocked |
| DONE | own desk | done |
| ESCALATION | own desk | takeover |

A handoff packet flies between desks only on a real `ESCALATION` or `HANDOFF_CREATED` event.
A commit flash shows only on a real `COMMIT_CREATED`. Under `prefers-reduced-motion`
characters move instantly and effects are drawn without animation; all information stays in the text panels.

## Operations dashboard

- **Top bar:** session status and phase, wave, slice, task, uptime, data-source badge,
  connection state.
- **Crew:** one strip per provider with role, task, attempt, health, cooldown, calls this
  session and the latest event. Click a strip or a character for the drawer.
- **Drawer:** provider, role, state, wave, slice, task, attempt, worktree, started, elapsed,
  latest event, the last events, the structured handoff, and usage (`N/A`).
- **Blocker**, **next expected action**, **queue**, **metrics** (retries, escalations,
  commits) and **git** (latest commit, integration HEAD).
- **Live events:** filters ALL / CLAUDE / GEMINI / CODEX / ERRORS / GIT / SUPERVISOR.

## Tests

```bash
npm test          # vitest: adapters, model, security, stream client, UI render
npm run typecheck
npm run build
```

## Troubleshooting

| Symptom | Cause |
|---|---|
| `SOURCE OFFLINE` | `KPSS_ORCHESTRATION_ROOT` is wrong, or the checkout has no supervisor yet (`config/orchestration.json`, `scripts/ao.mjs`) |
| `DEGRADED` with diagnostics | a state file is corrupt, oversized, or the session says RUNNING without a live lease |
| every provider `UNKNOWN` | no `provider.call` events this session yet |
| git `N/A` | the integration branch does not exist locally |
| page shows 403 | open it as `127.0.0.1` or `localhost`, not through another host name |
| `dist not built` (503) | run `npm run build`, or use `npm run demo` / `npm run local`, which build first |
