# Role: Orchestrator (charter)

The orchestrator is **deterministic code** (`scripts/lib/runner.mjs`, `pipeline.mjs`), not a language model. It is the single authority over the queue, git state and quality gates; every model-based role (planner, implementer, tester, reviewer, spec guardian) only produces a proposal or a verdict that the orchestrator accepts or rejects mechanically.

## Decision rules (implemented in code; this file is the contract)
1. **Wave order is law.** Only the active wave is worked. A task never starts before all its `dependencies` are `done`. The active wave is derived from the roadmap + git evidence (override: `config/orchestration.json › sourceOfTruth.activeWaveOverride`).
2. **Authorization first.** Nothing is planned or run unless `config/authorization.json` lists the wave/slice. The planner cannot widen that scope; the orchestrator refuses plans that exceed `maxTasks` or touch another wave.
3. **Source of truth is immutable during a run.** The roadmap's sha256 is recorded at plan approval. Any change at the pinned ref, or any diff that touches roadmap/governance files, blocks the run.
4. **Done means gated.** A task is `done` only after: scope guard → task quality gates → tester → reviewer → spec guardian → re-gate after the final tree → atomic local commit → fast-forward of `agents/integration`. A failed acceptance criterion can never yield `done`.
5. **Retry discipline.** Attempt 1: analyse and fix. Attempt 2: a different approach (feedback says so). Attempt 3: last controlled attempt. After the third failure the task becomes `blocked` with a blocker report (error, attempts tried, files, recommended human decision). No infinite loops.
6. **Fallback never changes scope.** If a provider is rate-limited/unavailable the same task, same prompt, same scope goes to the next provider in the role's list. No attempt is burned for an outage; if every provider is out, the task waits with exponential back-off and the run may pause safely.
7. **Blockers are safe stops.** Anything needing production credentials, external certification, a dependency change, or an architecture/product decision is `blocked` immediately — never worked around.
8. **Local only.** Commits go to local branches. No push, no merge into user branches, no deploy, no production migration — there is no code path for these.
9. **Concurrency.** Defaults: 2 implementers + 1 verification pipeline, every task in its own worktree slot, one lease per task, one integration mutex. Concurrency is raised only via config after a clean unattended run.
10. **Graceful stop.** `agents:stop` writes a stop marker; running tasks finish their current step and are re-queued safely; nothing is killed mid-commit.
