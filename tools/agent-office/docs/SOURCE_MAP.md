# Source map

Every field the Agent Office shows, and where it really comes from in **local mode**
(`DATA_SOURCE=local`). The root is `KPSS_ORCHESTRATION_ROOT` when set, otherwise this
checkout's own `.agent-orchestration` directory (`server/config.ts › IN_REPO_ORCHESTRATION_ROOT`).

The orchestrator these paths belong to ships on the same branch as this tool
(`cloud/agent-office-v2`, based on `cloud/agent-office-v1` → `cloud/supervisor-handoff-20261005`):
`.agent-orchestration/scripts/ao.mjs` and `.agent-orchestration/scripts/lib/*.mjs`. The office reads those files with
its own read-only code. It does not import the orchestrator's libraries, because several of
them create directories or files as a side effect (for example `tasks.mjs › tasksDir()`
calls `ensureDir`).

Paths below are relative to `KPSS_ORCHESTRATION_ROOT`. **UNAVAILABLE** means the orchestrator
does not record the value anywhere, so the office shows `N/A`, `—` or nothing. It never
invents a value.

## Root check

| Check | Source | On failure |
|---|---|---|
| root exists and is a directory | `KPSS_ORCHESTRATION_ROOT` | `SOURCE OFFLINE` + diagnostic |
| required files | `config/orchestration.json`, `scripts/ao.mjs` | `SOURCE OFFLINE` + diagnostic |
| JSON parses and matches the loose schema | every file below | file skipped, `DEGRADED` + diagnostic |
| file size ≤ 2 MB (JSON), task files ≤ 2000 | — | file skipped + diagnostic |

## Top bar

| Field | Source | Notes |
|---|---|---|
| Supervisor status | `state/continuous/session.json › status` + `locks/supervisor.lock › expiresAt` | `RUNNING` only while the lease is fresh. A RUNNING session with no lease and no `lastHeartbeat` that is younger than 60 s is `STARTING` (`agents:continue` writes the session before it spawns the supervisor). Otherwise `STOPPED` (crashed or not started). `PAUSED`, `BLOCKED` pass through. No session file → `IDLE`. |
| Phase | `session.json › phase` | `DISCOVERING`, `PLANNING`, `RUNNING_QUEUE`, `COOLDOWN`, … |
| Session id | `session.json › sessionId` | |
| Uptime | `session.json › startedAt` → now (or `stoppedAt`) | |
| Wave | active task's `wave` → `session.json › currentWave` → `state/runner.json › activeWave` | |
| Slice | active task's `slice` → `session.json › activeSlice` | |
| Task, step | `state/runner.json › active[0].{id,step}` while the runner heartbeat is < 90 s old (same window as `report.mjs › statusSnapshot`), plus `queue/tasks/*.json › status` | runner.json is rewritten only every 15 s and when a task finishes (`runner.mjs › heartbeat`); task files change on every transition. So while the runner is alive, a task in `running`/`testing`/`review` that runner.json does not list yet is in flight too, and a status further along than the listed step replaces the step (`local-normalize.ts › inFlight`). |
| Stop requested | `session.json › stopRequested` or the `state/STOP` marker | |
| Session stopped at (V2) | `session.json › stoppedAt` when the session is not RUNNING | the LIVE window's end |
| Runner alive (V2) | `state/runner.json › heartbeatAt` < 90 s | used by GRACEFUL STOP's "something to stop" check |

## Providers (Crew strips, pixel characters, drawer)

| Field | Source | Notes |
|---|---|---|
| health `UNAVAILABLE` | `config/orchestration.json › providers.<id>.enabled === false` | |
| health `COOLDOWN`, cooldownUntil, cooldownReason | `state/provider-health.json › <id>.until / kind` while `until` is in the future | |
| health `WORKING`, role, task, startedAt | a **live** role log (written in the last 10 min) of an active runner step: `reports/<task>/attempt-<n>/<roleKey>-<provider>-{cli,container,agy}.log` (`providers.mjs`, `tag.role` = the role key); fallback for `implement`: `queue/tasks/<task>.json › executions[]` with `outcome: "running"` (`router.mjs › beginExecution`) | step → role: `implement` → implementer, `tester` → tester, `review` → reviewer + specGuardian (parallel). Lead triage (`pipeline.mjs › leadTriage`) has no runner step of its own: while a `lead-*` log is the newest live log of the attempt, its provider holds the LEAD role. |
| role during discovery / planning | live logs under `reports/continuous/discovery-w<wave>/` and `reports/plan-w<wave>-<slice>/` while `session.phase` is `DISCOVERING` / `PLANNING` | `lead-*` → LEAD, otherwise PROPOSER (discovery) or PLANNER (planning) |
| health `READY` | the provider's last `provider.call` in `state/events.jsonl` succeeded | otherwise `UNKNOWN`; the orchestrator has no health probe |
| attempt / maxAttempts | `queue/tasks/<task>.json › attemptCount` / `config/orchestration.json › retry.maxAttempts` | |
| RETRYING | implementer with `attemptCount > 1` and no takeover | |
| takeover | `queue/tasks/<task>.json › takeover.to === <provider>` | Lead triage `TAKEOVER` |
| worktree | `state/runner.json › active[].slot` → `slot-<n>` | the absolute worktree path is not shown |
| slice (V2) | the held task's `queue/tasks/<task>.json › slice`; during discovery/planning `session.json › activeSlice` | |
| time in current role (V2) | **birth time** of the live role log that gave the role | `proc.mjs › run` opens the log (flags `"a"`) before the provider starts, so its creation time is when the role began; `null` (shown `—`) where the filesystem records no birth time |
| callsThisSession | count of `provider.call` events in `state/events.jsonl` since `session.startedAt` | |
| latest event, last N events | normalized event stream (below) | |
| callsThisSession | count of `provider.call` events in `state/events.jsonl` from `session.startedAt` to `session.stoppedAt` (+5 s) | V2 bounds it by the stop time: a later dry run's calls are not this session's |
| tokens, cost, remaining quota, plan usage, allowance | **UNAVAILABLE** | always `N/A` |
| raw prompts, CLI transcripts | **not shown on purpose** | role logs are only listed (name + mtime), never read |

## Queue and metrics

| Field | Source |
|---|---|
| ready / running / done / blocked / pending / failed | `queue/tasks/*.json › status` (`running` = running + testing + review, as in `agents:status`) |
| retries | Σ `max(0, attemptCount − 1)` (`report.mjs › autopilotStatus`) |
| escalations | tasks whose `executions[]` used more than one provider, or that have `takeover` |
| commits | tasks with `commitHash` |

## Git

| Field | Source |
|---|---|
| integration branch | `config/orchestration.json › target.integrationBranch` |
| integration HEAD / latest commit | `git rev-parse refs/heads/<branch>` in the checkout that contains the root |
| commit subject / time | `git log -1 --format=%cI%x1f%s <sha>` |

Only `rev-parse` and `log` are allowed (`server/git.ts › GIT_ALLOWLIST`), run through
`execFile` without a shell, with a timeout and a scrubbed environment.

## Blocker and next expected action

| Field | Source |
|---|---|
| blocker | `session.json › blocker {category, reason, humanDecision, tasks, at}` when `status = BLOCKED`, otherwise the first task with `status = blocked` (`blocker.reason`, `blocker.recommendedHumanDecision`) |
| blocker wave / slice (V2) | the blocked task's `wave`/`slice`; else `session.json › currentWave` / `activeSlice`; for a Lead BLOCK (`reason` starts with `Lead Engineer BLOCK`, `supervisor.mjs › discoverOnce`) the slice of the same session's non-dry-run `history.jsonl › slice.lead` record with `verdict: BLOCK` |
| blocker provider (V2) | task blocker → the task's execution with `outcome: "blocked"`, else its last execution (`router.mjs › endExecution`); Lead BLOCK → that `slice.lead` record's `provider`; otherwise none |
| next expected action (`nextExpectedAction`, V1 contract) | rule-based from the fields above, unchanged from V1: blocker → human decision; paused/stopped → owner resumes; `COOLDOWN` → back-off until; active task → next pipeline step (`prepare → implement → scope → gates → tester → review → source-check → commit → regate`); `DISCOVERING` / `PLANNING` → the lead review that follows |
| next action kind + text (`nextAction`, V2) | `BLOCKED` (human decision) · `STOPPING` (stop requested while running) · `PAUSED` (`pauseReason`) · `STOPPED` · `STARTING` · `COOLDOWN` (`session.json › cooldownUntil/Reason`) · `WAITING_FOR_PROVIDER` / `LEAD_REVIEW` (the provider holding a role on the in-flight task, from its live role log) · `PIPELINE` (deterministic next step) · `DISCOVERING` / `PLANNING` / `LEAD_REVIEW` (phase + live discovery/plan logs) · `RETRY_SCHEDULED` (a `ready` task with `attemptCount ≥ 1`, `notBefore` if in the future) · `QUEUE_EMPTY` (running, no open task) · `READY_TO_CONTINUE` / `WAITING_FOR_USER` (no session; `authorization.json › continuous.enabled` true / false) · `IDLE` |
| owner policy (V2) | `config/authorization.json › continuous.enabled` (only this key is read; `null` when the file is missing) |
| last dry run (V2) | `reports/continuous/dry-run.json › at, currentWave, outcome, proposedSlice.id, halt.category/kind, halt.reason` (written by `ao.mjs › continue --dry-run`) — shown only in HISTORY view |

## Events

Sources: `state/events.jsonl` (orchestrator events), `state/continuous/history.jsonl`
(supervisor history), both tailed incrementally, plus events **derived** from observed state
changes, which carry `metadata.derivedFrom`.

| Office event | Source |
|---|---|
| TASK_QUEUED | `task.created`; `task.transition` running → ready (a requeue after a provider outage or a stop request, message `requeued: <note>`) |
| IMPLEMENTATION_STARTED / TEST_STARTED / REVIEW_STARTED … | `task.transition`, and derived from `runner.json › active[].step` changes |
| RETRY | `task.transition` to running with `attempt > 1` |
| COMMIT_CREATED | `task.done` with a commit hash |
| TASK_FAILED | `task.failure` |
| BLOCKED | `task.blocked`, `session.blocked` |
| QUEUE_STUCK | `session.blocked` with category `queue-stuck` |
| ESCALATION | `lead.triage` with decision `TAKEOVER` (fromProvider → toProvider) |
| PROVIDER_COOLDOWN | `provider.outage` |
| PROVIDER_CALL | `provider.call` |
| RUNNER_STARTED / RUNNER_STOPPED | `runner.start` / `runner.stop`, `runner.exit` |
| SUPERVISOR_STARTED / RESUMED / PAUSED / BACKOFF | `session.granted` (RESUMED when `previousSessionId`), `session.paused`, `backoff` |
| SLICE_DONE / SLICE_PROPOSED / LEAD_* / SLICE_AUTHORIZED | `slice.completed`, `slice.proposed`, `slice.lead`, `slice.authorized` |
| PLAN_APPROVED / PLAN_REJECTED | `plan.approved`, `plan.rejected` |
| WAVE_CHANGED / ROADMAP_CHANGED | `wave.transition`, `roadmap.changed` |
| WARNING | `independence.degraded`, `readonly.violation`, `slice.duplicate-prevented` |
| CHECKPOINT_CREATED, WORKTREE_CREATED | derived from runner steps |
| AGENT_ASSIGNED (V2) | derived: a new role log `reports/<task>/attempt-<n>/<role>-<provider>-<transport>.log` appearing for an in-flight task (timestamp = its birth time). When the attempt's previous role log belongs to another provider, the event carries `fromProvider → toProvider` (the task moved between them) |
| ESCALATION (V2, derived) | `reports/<task>/attempt-<n>/routing.json › escalated {from, to, failures}` (`router.mjs › routeTask`, recorded by `pipeline.mjs`), once per task and pair, skipped when `lead.triage` TAKEOVER already reported the same hand-over |
| SUPERVISOR_ALIVE (V2) | derived: `locks/supervisor.lock › acquiredAt` of a fresh lease for the RUNNING session (the supervisor's first heartbeat; STARTING → RUNNING) |
| HANDOFF_CREATED | a future canonical `handoff.created` record (`docs/FUTURE_ORCHESTRATOR_CHANGE.md`); not written by the orchestrator yet |
| GRACEFUL_STOP_STARTED | derived from the `state/STOP` marker |
| SPEC_ACCEPTED / SPEC_REJECTED, TEST_PASSED, REVIEW_PASSED | **UNAVAILABLE** as discrete events; the orchestrator records the outcome inside the task, so the office only shows the next step starting |

`task.transition` pending → ready (dependency promotion) and failed → ready (retry with feedback) map to
nothing: TASK_QUEUED, TASK_FAILED and the next attempt's RETRY already say it.

Malformed lines are dropped and counted (`source.diagnostics`), never shown. Both logs are append-only, so
their first bytes never change; if they do, the file was replaced (a wiped runtime) and the tail restarts
instead of continuing mid-line.

## How this map is verified

- `tests/orchestrator-contract.test.ts` writes state with the orchestrator's **own** exported writers
  (`continuous.mjs › grantSession / updateSession / recordHistory / blockSession`, `tasks.mjs › addTask /
  transition / logEvent`, `router.mjs › beginExecution / endExecution`, `store.mjs › LeaseLock`) into a
  throw-away `AO_RUNTIME_DIR`, then checks what the local adapter shows. Only `runner.json` and
  `provider-health.json` are written by hand there, because their writers are not exported; the test copies
  their literal shapes from `runner.mjs` and `dispatch.mjs`. The test skips itself on a checkout without the
  orchestrator.
- Before V1, the orchestrator's own self-test scenarios (`selftest-child.mjs`, `selftest-supervisor.mjs`, real
  pipeline with mock providers) were run in an isolated runtime and their state was captured 171 times and replayed
  through the adapter: every snapshot passed the schema, no line was malformed, and the only unmapped records were
  the two silent transitions above and calls from the self-test's mock provider names.

## LIVE vs HISTORY (V2)

| Evidence (strongest first) | Source |
|---|---|
| dry-run mark | `history.jsonl` discovery records (`slice.proposed`, `slice.lead`) written while their session was not running: the adapter replays `session.granted` / `session.paused` / `session.blocked` in order (`local.ts › SessionTracker`); `sessionId: null` = no session file at all. Only `discoverOnce` writes these records, and it runs inside a running session or as `agents:continue --dry-run` |
| session id | `history.jsonl › sessionId` (stamped by `continuous.mjs › recordHistory`), `SUPERVISOR_ALIVE › metadata.sessionId` |
| time window | the current session's `startedAt` → `stoppedAt` (+5 s) or now while it runs |

With no `session.json` nothing is LIVE. A record with no evidence is HISTORY.

## Handoff (V2)

The structured handoff `{taskId, provider, role, status, changedFiles, tests, commit,
decisions, risks, reviewerNeeds, nextDependency}` is normalized for the 8 most recently active
tasks (in-flight first) from their latest attempt directory (or the previous attempt when the
latest has no record yet), re-read only when the directory's mtime changes:

| Field | Source (`reports/<task>/attempt-<n>/…`) |
|---|---|
| provider | `implementer.json › provider`, else `outcome.json › provider` (must be claude / gemini / codex) |
| status | `outcome.json › outcome`, else `implementer.json › result.status` (`done` → `implemented`) |
| changedFiles | the integrated commit's files (`git log -1 --name-only`, only the allowlisted `log`) when the task is done; else `implementer.json › patch.applied[].path`; else the implementer's own `result.filesChanged` |
| tests | `gates-*.json › results[] {id, ok, skipped}` (latest wins) + `tester.json › result.status` |
| commit | `outcome.json › commit`, else the task's `commitHash` |
| decisions | `routing.json` (class, provider order, `escalated`), `lead-triage.json › decision/approach`, `implementer.json › result.notes` (first line) |
| risks | `reviewer.json › result.findings` (blocker/major/minor, first line), `spec-guardian.json › outOfScope / mdDeviations`, `independence.json › degraded` |
| reviewerNeeds | blocker/major findings of a `CHANGES_REQUESTED` review, unmet spec criteria |
| nextDependency | the first not-done task in `queue/tasks/` whose `dependencies` include this task |
| failure | the first line of `outcome.json › feedback` for a non-done outcome |

Without task, provider and status there is no handoff: the drawer says "Handoff unavailable".
Model-written text is clipped to one line; role logs (transcripts, prompts) are never read.

## Control plane reads (V2)

`<control checkout>/package.json` (the three `agents:*` scripts) and the existence of
`<control checkout>/.agent-orchestration/scripts/ao.mjs` — see `docs/CONTROL_PLANE.md`.
