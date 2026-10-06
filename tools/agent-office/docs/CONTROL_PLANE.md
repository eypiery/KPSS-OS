# Control plane

The Agent Office has two strictly separated paths:

- **READ PATH** (`server/adapters/*`, `server/git.ts`, `server/safe-path.ts`): reads the
  orchestrator's files, normalizes, streams. Unchanged from V1 in kind: it never writes,
  executes or mutates anything.
- **CONTROL PATH** (`server/control/*`): a very small, allowlisted local controller that can
  do exactly three things, each by running one existing, official orchestrator CLI.

The deterministic orchestrator stays the only authority. The control plane never decides what
the orchestrator decides; it only declines to bother it when the answer is already known, and
otherwise hands over to the canonical CLI, whose own guards (human-grant ledger, supervisor
lease, `continuous.enabled`, graceful-stop semantics) still apply.

## The complete command surface

| Action | Canonical script | Verified command line | Endpoint |
|---|---|---|---|
| CONTINUE | `npm run agents:continue` | `node .agent-orchestration/scripts/ao.mjs continue` | `POST /api/control/continue` |
| GRACEFUL STOP | `npm run agents:stop` | `node .agent-orchestration/scripts/ao.mjs stop` | `POST /api/control/stop` |
| STATUS | `npm run agents:status` | `node .agent-orchestration/scripts/ao.mjs status` | `POST /api/control/status` (run) · `GET /api/control/status` (last output) |

`server/control/commands.ts › CANONICAL` is a frozen compile-time table. There is no generic
command endpoint, no way to pass arguments, a path, a working directory or environment
variables, and no way to add an action at runtime.

**Script verification.** At startup the plane reads `<control checkout>/package.json` (the
parent of `KPSS_ORCHESTRATION_ROOT`) and requires each of the three scripts to equal the
canonical command line verbatim, with no `pre<script>` / `post<script>` hook, and
`.agent-orchestration/scripts/ao.mjs` to exist. Any mismatch → **CONTROL UNAVAILABLE**; nothing
else is ever run instead.

**Execution.** `spawn(process.execPath, [npm-cli.js, "run", <script>], { cwd: control checkout,
shell: false })`. npm itself runs the verified script string. The child's environment is the
office's own (what the owner's terminal would give the CLI) minus every `npm_*` variable and
`INIT_CWD`: `npm --prefix tools/agent-office run local` exports
`npm_config_prefix=tools/agent-office`, which would otherwise make the nested `npm run` resolve
the office's package.json. Output is bounded (32 kB tail) and redacted.

**No kill.** The plane never kills a process and sets no timeout. `agents:stop` bounds itself
(15-minute wait for a safe point), `agents:continue` waits at most 30 s for the supervisor to
report. A hung CLI keeps its action locked (shown as in progress) rather than risking a second
run.

## State checks (decided before anything runs)

| Request | Refused with | When |
|---|---|---|
| CONTINUE | `CONTINUE_IN_PROGRESS` | a CONTINUE is already running |
| | `STOP_ALREADY_REQUESTED` | a stop is in flight or the session/STOP marker says stop requested |
| | `SOURCE_OFFLINE` | the orchestration root cannot be read |
| | `ALREADY_RUNNING` | supervisor RUNNING or STARTING |
| | `ALREADY_STARTING` | the last CONTINUE reported a started supervisor < 45 s ago |
| | `TASKS_BLOCKED` | a queue task is BLOCKED (continuing would block again; decide, then `agents:unblock` from the CLI) |
| | `POLICY_DISABLED` | `config/authorization.json › continuous.enabled` is not true |
| | `BLOCKER_NOT_ACKNOWLEDGED` | the session is BLOCKED and the request lacks `acknowledgeBlocker: true` |
| GRACEFUL STOP | `STOP_ALREADY_REQUESTED` | a stop is in flight or already requested |
| | `CONTINUE_IN_PROGRESS` | a CONTINUE is still starting the supervisor (avoids a stop landing on the superseded session) |
| | `NOTHING_TO_STOP` | no supervisor/runner active and no crashed session still marked RUNNING |
| STATUS | `STATUS_ALREADY_RUNNING` / `TOO_SOON` | one at a time, ≥ 3 s apart |
| any | `BAD_REQUEST` (400) | the body is not exactly the confirmation object |
| any | `CONTROL_UNAVAILABLE` (503) | scripts not verified / npm not found |

Each action is single-flight (the in-flight mark is set synchronously before the process
starts), so ten clicks produce one process.

## HTTP guards (`server/control/guard.ts`)

A control POST must satisfy all of:

1. loopback peer address (`127.0.0.0/8`, `::1`, `::ffff:127.x`);
2. loopback `Host` with the office's port (blocks DNS rebinding);
3. `Origin` present and equal to the office's own loopback origin;
4. `Sec-Fetch-Site` absent or `same-origin`;
5. `Content-Type: application/json` (an HTML form cannot send it cross-site without a CORS
   preflight, and the bridge answers no preflight and sends no CORS headers);
6. `x-agent-office-token` equal (timing-safe) to the per-start random token, which only a
   same-origin page can read from `GET /api/control`;
7. byte-exact path (no dot segments or encodings) and no query string;
8. body ≤ 256 bytes, valid JSON, matching a strict Zod schema (unknown keys → 400; larger → 413).

The server binds `127.0.0.1` only; `0.0.0.0` is impossible by configuration.

## Audit

`CONTROL_<CONTINUE|STOP|STATUS>_<REQUESTED|ACCEPTED|REJECTED|COMPLETED|FAILED>` entries with
the reject code or CLI outcome, kept in memory (200) and appended to
`tools/agent-office/.local/control-audit.jsonl` (git-ignored, rotated once at 512 KB; local
mode only). They are streamed to the UI as a separate `control` message and shown in the
timeline under **CONTROL**. They are never written into, or mixed with, the orchestrator's
event stream.

## What the dashboard can never do

push · merge · deploy · touch a production database · `reset --hard` · force-push · edit
`authorization.json`, the roadmap, routing or provider configuration · disable tests · read
secrets or credential files · write arbitrary files · run any command other than the three
canonical scripts.

## Verification

`tests/control.test.ts`: allowlist and exact argv for all three actions; script tampering and
hooks disable control; double CONTINUE / double STOP / already running; blocker
acknowledgement; bad bodies (command, args, path, cwd) rejected without running anything;
wrong Origin / Host / peer / content type / token / query / oversized body; the read path
stays read-only; redaction of CLI output; demo control never executes. STOP and STATUS are
also run for real through the plane against a throw-away `AO_RUNTIME_DIR`, asserting the
repository's own runtime is untouched. CONTINUE is never run for real by the tests.
