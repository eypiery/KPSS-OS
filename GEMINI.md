# KPSS-OS — Gemini / Antigravity Project Instructions

This file is the Antigravity/Gemini entry point for KPSS-OS.

## Canonical project rules

@./AGENTS.md

## Antigravity execution adapter

These rules do not replace `AGENTS.md`; they adapt its execution to Antigravity.

@./.agents/rules/antigravity-execution.md

## Priority

1. Follow the user's current task and explicit constraints.
2. Treat `AGENTS.md` as the canonical KPSS-OS product/design/engineering rule set.
3. Apply the Antigravity execution adapter only to how those rules are executed inside Antigravity.
4. Never weaken content fidelity, production-integration, accessibility, responsive, QA, or validation requirements from `AGENTS.md`.
5. If a referenced skill or MCP is unavailable, do not pretend it was used. Continue with the strongest available method and report the missing capability clearly.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- One canonical repo: Claude Code, Codex and Antigravity all operate from this same checkout (`C:\Projects\KPSS-OS`) and read the one local graph at `graphify-out/graph.json`. No AI-specific worktrees. `graphify update .` runs here.
