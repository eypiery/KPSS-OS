# .agent-orchestration

Control plane for the Claude / Codex / Gemini multi-agent pipeline (kept **separate from the application code** in `src/`).

Full documentation: [`docs/AGENT_ORCHESTRATION.md`](../docs/AGENT_ORCHESTRATION.md)

```
config/     orchestration.json · quality-gates.json · authorization.json   (human-owned)
agents/     role charters / prompt templates: orchestrator · planner · implementer · tester · reviewer · spec-guardian
schemas/    JSON Schemas: task · plan · verdict
scripts/    ao.mjs (CLI) · lib/ (queue, gates, worktrees, pipeline …) · canvas/ (Agent Canvas lifecycle)
state/ queue/ reports/ logs/ locks/   runtime only — git-ignored (.gitkeep keeps the folders)
```

Quick reference (`npm run …` from this worktree): `agents:preflight` · `agents:status` · `agents:start` · `agents:stop` · `agents:report` · `agents:plan` · `agents:approve` · `agents:canvas:start` · `agents:selftest`.

Rules that never change: local commits only (no push / merge / deploy) · the roadmap markdown is the source of truth and is never edited · only authorized waves/slices are planned · a task is `done` only after scope guard → gates → tester → reviewer → spec guardian.
