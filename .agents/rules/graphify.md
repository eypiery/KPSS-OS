---
trigger: always_on
description: Consult the graphify knowledge graph at graphify-out/ for codebase and architecture questions.
---

## graphify

This project has a graphify knowledge graph at graphify-out/.

Rules:
- For codebase or architecture questions, when `graphify-out/graph.json` exists, first run `graphify query "<question>"` (CLI) or `query_graph` (MCP). Use `graphify path "<A>" "<B>"` / `shortest_path` for relationships and `graphify explain "<concept>"` / `get_node` for focused concepts. These return a scoped subgraph, usually much smaller than `GRAPH_REPORT.md` or raw grep output.
- If graphify-out/wiki/index.md exists, navigate it instead of reading raw files
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context
- After modifying code files in this session, run `graphify update .` to keep the graph current (AST-only, no API cost)

---

## graphify — linked-worktree policy (IMPORTANT)

This directory is a **linked git worktree**, not the primary checkout
(`C:\Projects\KPSS-OS`). Its `graphify-out/` is a Windows directory **junction**
pointing at the primary's single canonical graph
(`C:\Projects\KPSS-OS\graphify-out\graph.json`).

**ALLOWED here — read-only graph access:**
`graphify query`, `graphify explain`, `graphify path`, `graphify god-nodes`,
`graphify affected`, and reading `graphify-out/GRAPH_REPORT.md`.

**NOT ALLOWED here:** `graphify extract`, `graphify update`, `graphify cluster-only`,
`graphify label`, a full `/graphify` rebuild, docs/semantic extraction, or anything
else that writes into `graphify-out/`. This overrides the "run `graphify update .`
after modifying code" line above — that line applies ONLY in the primary checkout.

Reason: this worktree may sit on a different branch; rebuilding from here would
overwrite the canonical knowledge graph with a branch-contaminated version. All
graph writes happen only from `C:\Projects\KPSS-OS`.

Graphify is discovery/context assistance, **not** authoritative source state.
Before editing any file, read the current version of that file from THIS worktree.
