# Future orchestrator changes (proposed, NOT made)

Agent Office V2 did not change `.agent-orchestration` in any way. While building it, these
small orchestrator additions would let the office show more with less inference. Each is
optional; the office already handles both the current and the proposed shape.

## 1. Canonical `handoff.created` record (context diet)

**Today:** the office normalizes the structured handoff from the per-attempt records
(`reports/<task>/attempt-<n>/*.json`, see `server/adapters/handoff.ts`). Decisions and risks
come from routing, lead-triage, reviewer and spec-guardian records; there is no single record
that *is* the handoff.

**Proposal:** after `processTask` finishes an attempt (done, failed or blocked), append to
`state/events.jsonl`:

```json
{ "at": "…", "type": "handoff.created", "to": "claude",
  "handoff": { "taskId": "W4-I-T02", "provider": "gemini", "role": "IMPLEMENTER", "status": "failed",
               "changedFiles": ["…"], "tests": [{ "name": "typecheck", "status": "fail" }], "commit": null,
               "decisions": ["…"], "risks": ["…"], "reviewerNeeds": ["…"], "nextDependency": "W4-I-T03" } }
```

`to` = the provider the next attempt is routed to (`routeTask(...).order[0]`), when known.
**Office support:** already mapped (`local-normalize.ts › mapOrchestratorEvent`,
`handoff.created` → `HANDOFF_CREATED` with a desk-to-desk packet when `to` is set); an
event-sourced handoff takes precedence over the derived one.

## 2. Session id on `state/events.jsonl` records

**Today:** `logEvent` records carry no session id, so LIVE/HISTORY for them falls back to the
session's time window.

**Proposal:** `logEvent` adds `sessionId: readSession()?.status === "RUNNING" ? sessionId : null`.

## 3. Dry-run marker on history records

**Today:** `recordHistory` stamps the *current* `session.json` id on every record, including
records written by `agents:continue --dry-run` after that session ended. The office detects
dry runs from the session timeline (`SessionTracker`), which is exact but needs the grant to be
inside the tail it reads.

**Proposal:** `runSupervisor(..., { dryRun: true })` passes `dryRun: true` into the records it
writes (`slice.proposed`, `slice.lead`), or `recordHistory` writes `sessionId: null` when the
session is not RUNNING.

## 4. A role-start record

**Today:** which provider holds a role, and since when, is read from role-log files
(`<role>-<provider>-<transport>.log`, birth time). `provider.call` is logged only when a call
*ends*.

**Proposal:** `runRoleInner` logs `provider.call.start { provider, role, task, attempt }`
before `runOnProvider`. The office would map it to `AGENT_ASSIGNED` directly.

## 5. `agents:status` without side effects

**Today:** `ao.mjs status` is not strictly write-free: `resolveBase` pins `state/base.json`
on first use, and `tasks.mjs › tasksDir` / `continuous.mjs › cdir` create directories. The
STATUS button runs it as the owner would, so the same happens.

**Proposal:** a `--read-only` path (or making `status` itself) that never pins the base or
creates directories.

## 6. Machine-readable `agents:stop` / `agents:continue` results

**Today:** the office reads the outcome from the CLI's printed text (`SAFE FOR HUMAN
TAKEOVER`, `NOT YET SAFE`, `supervisor running in the background`, …), recognising only
phrases `ao.mjs` really prints.

**Proposal:** `--json` for both commands, e.g. `{ "outcome": "SAFE_FOR_HUMAN_TAKEOVER",
"checks": [...] }`. The control plane would pass the flag as part of the canonical command.

## 7. A `--no-wait` stop

**Today:** `agents:stop` always waits up to 15 minutes (`flags.wait !== false` cannot be
switched off from the command line), so the STOP button's process lives that long.

**Proposal:** honour `--no-wait` and let the office follow the stop through `session.json`.
