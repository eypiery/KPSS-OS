# Upstream decision

Two open-source pixel offices were evaluated as a base for the Agent Office.

| | [esteban-dcp/AgentOffice](https://github.com/esteban-dcp/AgentOffice) | [fedevgonzalez/pixel-office](https://github.com/fedevgonzalez/pixel-office) |
|---|---|---|
| License | MIT | MIT |
| Lineage | fork of [pablodelucca/pixel-agents](https://github.com/pablodelucca/pixel-agents) | fork of pablodelucca/pixel-agents |
| Shape | VS Code / Electron extension with MCP tools, GitHub issue orchestration, task assignment and provider routing | standalone server (~3100-line single file) plus a web client |
| Binding | extension host | listens on `0.0.0.0` |
| Assets | inherited sprites | Metro City character packs (separate itch.io license) and a paid Donarg tileset that is not in the repo |
| Data model | owns sessions and tasks (it *is* an orchestrator) | watches Claude Code transcript files |

## Decision: custom renderer, inspired by both, no code or assets copied

Reasons:

1. **Authority.** Both projects assign work, own sessions or route providers. KPSS-OS already
   has a supervisor, and this tool must stay an observer. Removing that orchestration would
   leave very little of either codebase.
2. **Network exposure.** pixel-office binds `0.0.0.0`. The office must bind `127.0.0.1` only,
   with a Host/Origin guard, and the standalone server would need a near-total rewrite to
   reach that.
3. **Asset licensing.** The attractive sprites are third-party packs with their own terms,
   and one is paid and missing. Shipping them in this repo is not possible; shipping without
   them leaves placeholder art.
4. **Data model.** Both read Claude Code transcripts. The KPSS-OS supervisor has three
   providers (Claude, Gemini, Codex) and its own state files, so the adapter layer had to be
   new anyway.

The rendering is a small procedural canvas (`src/pixel/`) on a 320×180 logical grid. Ideas
taken from the upstream projects, as concepts only:

- integer-only scaling of a low-resolution canvas so pixels stay crisp
- a per-character state machine driving pose, station and walking
- desks and rooms as stations, with y-sorted drawing
- speech bubbles for the current state

## License and attribution

No source file, sprite, tileset or other asset from pixel-agents, AgentOffice or
pixel-office is included, so their MIT notices do not have to be redistributed. They are
credited in `THIRD_PARTY_NOTICES.md` as inspiration.

Third-party packages the tool does ship (fonts, React, Zod) are installed from npm under
their own licenses and listed in `THIRD_PARTY_NOTICES.md`.
