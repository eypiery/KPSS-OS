# Source map

Every field the Agent Office shows, and where it really comes from in **local mode**
(`DATA_SOURCE=local`, `KPSS_ORCHESTRATION_ROOT=<checkout>/.agent-orchestration`).

The orchestrator these paths belong to lives on branch `cloud/supervisor-handoff-20261005`
(`scripts/ao.mjs`, `.agent-orchestration/scripts/*.mjs`). The office reads those files with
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
| Supervisor status | `state/continuous/session.json › status` + `locks/supervisor.lock › expiresAt` | `RUNNING` only while the lease is fresh, otherwise `STOPPED` (crashed or not started). `PAUSED`, `BLOCKED` pass through. No session file → `IDLE`. |
| Phase | `session.json › phase` | `DISCOVERING`, `PLANNING`, `RUNNING_QUEUE`, `COOLDOWN`, … |
| Session id | `session.json › sessionId` | |
| Uptime | `session.json › startedAt` → now (or `stoppedAt`) | |
| Wave | active task's `wave` → `session.json › currentWave` → `state/runner.json › activeWave` | |
| Slice | active task's `slice` → `session.json › activeSlice` | |
| Task | `state/runner.json › active[0].id` while the runner heartbeat is < 90 s old | same window as `report.mjs › statusSnapshot` |
| Stop requested | `session.json › stopRequested` or the `state/STOP` marker | |

## Providers (Crew strips, pixel characters, drawer)

| Field | Source | Notes |
|---|---|---|
| health `UNAVAILABLE` | `config/orchestration.json › providers.<id>.enabled === false` | |
| health `COOLDOWN`, cooldownUntil, cooldownReason | `state/provider-health.json › <id>.until / kind` while `until` is in the future | |
| health `WORKING`, role, task, startedAt | a **live** role log (written in the last 10 min) of an active runner step: `reports/<task>/attempt-<n>/<roleKey>-<provider>-{cli,container,agy}.log`; fallback for `implement`: `queue/tasks/<task>.json › executions[]` with `outcome: "running"` | step → role: `implement` → implementer, `tester` → tester, `review` → reviewer + specGuardian (parallel) |
| role during discovery / planning | live logs under `reports/continuous/discovery-w<wave>/` and `reports/plan-w<wave>-<slice>/` while `session.phase` is `DISCOVERING` / `PLANNING` | `lead-*` → LEAD, otherwise PROPOSER (discovery) or PLANNER (planning) |
| health `READY` | the provider's last `provider.call` in `state/events.jsonl` succeeded | otherwise `UNKNOWN`; the orchestrator has no health probe |
| attempt / maxAttempts | `queue/tasks/<task>.json › attemptCount` / `config/orchestration.json › retry.maxAttempts` | |
| RETRYING | implementer with `attemptCount > 1` and no takeover | |
| takeover | `queue/tasks/<task>.json › takeover.to === <provider>` | Lead triage `TAKEOVER` |
| worktree | `state/runner.json › active[].slot` → `slot-<n>` | the absolute worktree path is not shown |
| callsThisSession | count of `provider.call` events in `state/events.jsonl` since `session.startedAt` | |
| latest event, last N events | normalized event stream (below) | |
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
| next expected action | rule-based from the fields above: blocker → human decision; paused/stopped → owner resumes; `COOLDOWN` → back-off until; active task → next pipeline step (`prepare → implement → scope → gates → tester → review → source-check → commit → regate`); `DISCOVERING` / `PLANNING` → the lead review that follows |

## Events

Sources: `state/events.jsonl` (orchestrator events), `state/continuous/history.jsonl`
(supervisor history), both tailed incrementally, plus events **derived** from observed state
changes, which carry `metadata.derivedFrom`.

| Office event | Source |
|---|---|
| TASK_CREATED | `task.created` |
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
| GRACEFUL_STOP_STARTED | derived from the `state/STOP` marker |
| SPEC_ACCEPTED / SPEC_REJECTED, TEST_PASSED, REVIEW_PASSED | **UNAVAILABLE** as discrete events; the orchestrator records the outcome inside the task, so the office only shows the next step starting |

Malformed lines are dropped and counted (`source.diagnostics`), never shown.

## Handoff

The structured handoff `{taskId, provider, role, status, changedFiles, tests, commit,
decisions, risks, reviewerNeeds, nextDependency}` is **UNAVAILABLE** in local mode: the
orchestrator writes no such record. The drawer says "Handoff unavailable". Only demo mode
emits `HANDOFF_CREATED`.
