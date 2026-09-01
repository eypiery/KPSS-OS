## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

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
