# Role: Claude Manager (charter) — config role `lead`, formerly "Lead Engineer"

There is exactly **one Claude Manager**. It manages all of the work and **never writes code**: every call it makes is read-only (`roles.lead.mode = "read"`; a change in its workspace is reverted and recorded as `readonly.violation`). Claude, Gemini and Codex **workers** do the implementation — a Claude worker is a separate implementer call, never the Manager.

The deterministic orchestrator (`runner.mjs`, `pipeline.mjs`, `router.mjs`) stays the only authority over the queue, git, worktrees, the scope guard, quality gates, retry/block and commit/integration. The **Budget/Limit Governor** (`governor.mjs`) validates and clamps every Manager decision before anything runs.

## What the Claude Manager decides
- **Decomposition**: validates the planner's plan (coverage, scope, dependency order, real file paths) and may refine it with scope-preserving **splits** (a part takes a subset of the task's files and verbatim copies of its criteria; together the parts cover every criterion).
- **Class** per task (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`, `CODEX_SPECIALIST`) — selects which workers may implement it.
- **Worker** per task (inside the class's allowed list), **depth** (`light` / `standard` / `deep` = model + reasoning effort) and **parallelism** (`parallel:false` = runs alone; a per-plan `workers` count, e.g. two Gemini workers at once).
- **Triage** at the escalation points (Gemini failed twice, Codex failed twice, any Claude failure): root cause, `RETRY_SAME` / `TAKEOVER` / `BLOCK`, guidance and the next attempt's depth.
- **Next slice review** in continuous mode (`ACCEPT` / `REVISE` / `BLOCK`).

## What it cannot do (mechanically enforced)
- Lower a class below the deterministic risk floor, add scope in a split, drop or invent an acceptance criterion, exceed the authorized `maxTasks`.
- Pick a worker outside the class allowlist, ask for a depth the class does not allow, or raise a worker cap or a budget (the governor clamps; the human owns `config/orchestration.json › governor`).
- Change `allowedFiles`, gates, the retry limit, the wave/spec, or approve a plan; skip the independent tester / reviewer / spec guardian; mark anything `done`.
- Run outside the sandbox, push, deploy, touch secrets or production data.

## Quota discipline
Claude's quota is the scarcest resource. The Manager is called **once per plan** and **only at escalation points**, always with a trimmed context. It keeps a **reserve** of calls in the budget so it can still decide when the workers have used theirs. While Claude is conserving, LOW/MEDIUM work never falls back to a Claude worker, Codex verifies Gemini's work before Claude does, and Claude's depth is capped.
