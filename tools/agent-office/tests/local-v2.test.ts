// Local adapter V2: dry-run detection and LIVE/HISTORY evidence, the structured handoff from per-attempt records,
// derived AGENT_ASSIGNED / ESCALATION / SUPERVISOR_ALIVE events, role elapsed time, blocker attribution, the
// next-action kinds, owner policy and the last dry-run report — all read-only.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalAdapter } from "../server/adapters/local";
import { mapOrchestratorEvent } from "../server/adapters/local-normalize";
import { buildHandoff } from "../server/adapters/handoff";
import { SnapshotSchema, type Snapshot } from "../shared/snapshot";
import { classifyEvent, scopeContext } from "../shared/scope";
import type { GitRunner } from "../server/git";
import { NOW, defaultFixture, fingerprint, iso, makeRoot, task, type FixtureOptions } from "./fixtures/make-root";

const HEAD = "b".repeat(40);
const COMMIT = "c".repeat(40);
const fakeGit: GitRunner = async (args) => {
  if (args[0] === "rev-parse") return HEAD;
  if (args[0] === "log" && args.includes("--name-only")) return "services/read-api/src/resolver.ts\nservices/read-api/test/resolver.test.ts";
  if (args[0] === "log") return `2026-10-05T22:49:00+03:00\x1fW4-I-T01: add resolver`;
  return null;
};
const adapterFor = (root: string, now = NOW) => new LocalAdapter({ root, now: () => now, git: fakeGit, maxEvents: 1000 });
const write = (root: string, rel: string, value: unknown) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof value === "string" ? value : JSON.stringify(value));
};

/* --------------------------------------------------------------- dry run vs live (W4-I scenario) ---- */

describe("LIVE vs HISTORY evidence: the W4-I dry run", () => {
  function scenario(): FixtureOptions {
    const fx = defaultFixture();
    fx.runner = null;
    fx.roleLogs = [];
    fx.health = {};
    fx.events = [];
    fx.supervisorLeaseExpires = null;
    fx.tasks = [task("W4-H-T01", { status: "done", attemptCount: 1, commitHash: HEAD })];
    fx.session = { ...fx.session!, sessionId: "cs-1", status: "BLOCKED", enabled: false, phase: "IDLE", currentWave: 4, activeSlice: null, stoppedAt: iso(-200_000), blocker: { category: "other", reason: "Lead Engineer BLOCK: resolver / HTTP transaction contradiction", humanDecision: "decide which source is authoritative", at: iso(-200_000) } };
    fx.history = [
      { at: iso(-500_000), sessionId: "cs-1", type: "session.granted", previousSessionId: null },
      { at: iso(-400_000), sessionId: "cs-1", type: "slice.proposed", round: 1, provider: "gemini", verdict: "PROPOSE", slice: "W4-I" },
      { at: iso(-300_000), sessionId: "cs-1", type: "slice.lead", round: 1, provider: "claude", verdict: "BLOCK", slice: "W4-I" },
      { at: iso(-200_000), sessionId: "cs-1", type: "session.blocked", blocker: { category: "other", reason: "Lead Engineer BLOCK: resolver / HTTP transaction contradiction" } },
      // `agents:continue --dry-run` later: recordHistory stamps the ENDED session's id on its records
      { at: iso(-100_000), sessionId: "cs-1", type: "slice.proposed", round: 1, provider: "gemini", verdict: "PROPOSE", slice: "W4-I" },
      { at: iso(-90_000), sessionId: "cs-1", type: "slice.lead", round: 1, provider: "codex", verdict: "BLOCK", slice: "W4-X" },
      // and a dry run with no session file at all
      { at: iso(-50_000), sessionId: null, type: "slice.proposed", round: 1, provider: "gemini", verdict: "BLOCK", slice: null },
    ];
    return fx;
  }

  it("marks discovery records written outside every running session as dry runs, and only those", async () => {
    const { events } = await adapterFor(makeRoot(scenario())).refresh();
    const disc = events.filter((e) => e.event === "SLICE_PROPOSED" || e.event.startsWith("LEAD_"));
    expect(disc.map((e) => [e.event, e.metadata?.dryRun === true])).toEqual([
      ["SLICE_PROPOSED", false],
      ["LEAD_BLOCKED", false],
      ["SLICE_PROPOSED", true],
      ["LEAD_BLOCKED", true],
      ["SLICE_PROPOSED", true],
    ]);
  });

  it("the UI shows the session's own records as LIVE and the dry runs as HISTORY · DRY RUN", async () => {
    const { snapshot, events } = await adapterFor(makeRoot(scenario())).refresh();
    const ctx = scopeContext(snapshot);
    const scopes = events.filter((e) => e.event === "SLICE_PROPOSED").map((e) => classifyEvent(e, ctx));
    expect(scopes).toEqual([
      { scope: "live", dryRun: false },
      { scope: "history", dryRun: true },
      { scope: "history", dryRun: true },
    ]);
  });

  it("attributes the session blocker from the real (not the dry-run) Lead verdict: slice, provider, wave", async () => {
    const { snapshot: s } = await adapterFor(makeRoot(scenario())).refresh();
    expect(s.supervisor.status).toBe("BLOCKED");
    expect(s.blocker).toMatchObject({ category: "other", slice: "W4-I", provider: "claude", wave: 4, humanDecision: "decide which source is authoritative" });
    expect(s.nextAction).toEqual({ kind: "BLOCKED", text: "Human decision: decide which source is authoritative" });
    expect(s.session.stoppedAt).toBe(iso(-200_000));
  });

  it("does not count a later dry run's provider calls as calls of the stopped session", async () => {
    const fx = scenario();
    fx.events = [
      { at: iso(-300_000), type: "provider.call", provider: "claude", role: "lead", ok: true, ms: 1 },
      { at: iso(-95_000), type: "provider.call", provider: "gemini", role: "planner", ok: true, ms: 1 },
    ];
    const { snapshot } = await adapterFor(makeRoot(fx)).refresh();
    expect(snapshot.providers.claude.callsThisSession).toBe(1);
    expect(snapshot.providers.gemini.callsThisSession).toBeNull();
  });

  it("reports the last dry-run report as history", async () => {
    const root = makeRoot(scenario());
    write(root, "reports/continuous/dry-run.json", { at: iso(-40_000), currentWave: 4, outcome: "WOULD BLOCK", proposedSlice: { id: "W4-I", title: "resolver" }, halt: { kind: "blocked", category: "other", reason: "Lead Engineer BLOCK: resolver / HTTP transaction contradiction" }, coverage: [] });
    const { snapshot } = await adapterFor(root).refresh();
    expect(snapshot.history?.lastDryRun).toEqual({ at: iso(-40_000), wave: 4, outcome: "WOULD BLOCK", proposedSlice: "W4-I", haltCategory: "other", haltReason: "Lead Engineer BLOCK: resolver / HTTP transaction contradiction" });
  });
});

/* ----------------------------------------------------------------------------- structured handoff ---- */

describe("structured handoff from the attempt records", () => {
  function withAttempt(): string {
    const fx = defaultFixture();
    fx.tasks = [
      task("W4-I-T01", { slice: "W4-I", status: "done", attemptCount: 2, commitHash: COMMIT, completedAt: iso(-10_000), executions: [{ attempt: 1, provider: "gemini", class: "MEDIUM", outcome: "failed", at: iso(-90_000) }, { attempt: 2, provider: "claude", class: "MEDIUM", outcome: "done", at: iso(-40_000) }] }),
      task("W4-I-T02", { slice: "W4-I", status: "pending", dependencies: ["W4-I-T01"] }),
    ];
    fx.runner = null;
    const root = makeRoot(fx);
    const a = "reports/W4-I-T01/attempt-2";
    write(root, `${a}/routing.json`, { at: iso(-45_000), class: "MEDIUM", order: ["claude"], escalated: { from: "gemini", to: "claude", failures: 2 } });
    write(root, `${a}/implementer.json`, { at: iso(-30_000), provider: "claude", class: "MEDIUM", result: { status: "done", summary: "long model text that is never shown in full", filesChanged: ["x.ts"], notes: "kept the resolver pure\nsecond line" }, patch: null });
    write(root, `${a}/gates-post-implement.json`, { at: iso(-29_000), ok: true, results: [{ id: "typecheck", ok: true }, { id: "unit", ok: true }, { id: "e2e", skipped: true, reason: "n/a" }] });
    write(root, `${a}/tester.json`, { at: iso(-25_000), provider: "gemini", result: { status: "pass", testsAdded: ["a.test.ts"] } });
    write(root, `${a}/reviewer.json`, { at: iso(-20_000), provider: "gemini", result: { verdict: "APPROVE", findings: [{ severity: "minor", file: "resolver.ts", line: 12, message: "name could be clearer" }, { severity: "nit", message: "ignored" }] } });
    write(root, `${a}/spec-guardian.json`, { at: iso(-20_000), provider: "codex", result: { verdict: "ACCEPT", criteria: [{ criterion: "six outcomes", met: true }], outOfScope: [], mdDeviations: [] } });
    write(root, `${a}/lead-triage.json`, { at: iso(-50_000), provider: "claude", decision: "TAKEOVER", rootCause: "x", guidance: "y", approach: "rewrite the matcher" });
    write(root, `${a}/outcome.json`, { at: iso(-10_000), outcome: "done", commit: COMMIT, provider: "claude" });
    write(root, `${a}/implementer-claude-cli.log`, "TRANSCRIPT WITH A RAW PROMPT — never read\n");
    return root;
  }

  it("normalizes {taskId, provider, role, status, changedFiles, tests, commit, decisions, risks, reviewerNeeds, nextDependency}", async () => {
    const { snapshot } = await adapterFor(withAttempt()).refresh();
    const h = snapshot.handoffs.find((x) => x.taskId === "W4-I-T01");
    expect(h).toMatchObject({
      taskId: "W4-I-T01",
      provider: "claude",
      role: "IMPLEMENTER",
      status: "done",
      changedFiles: ["services/read-api/src/resolver.ts", "services/read-api/test/resolver.test.ts"],
      commit: COMMIT,
      nextDependency: "W4-I-T02",
      attempt: 2,
      derivedFrom: "reports/W4-I-T01/attempt-2/",
    });
    expect(h!.tests).toEqual([
      { name: "typecheck", status: "pass" },
      { name: "unit", status: "pass" },
      { name: "e2e", status: "skipped" },
      { name: "independent tester (gemini)", status: "pass" },
    ]);
    expect(h!.decisions).toEqual(["Routed as MEDIUM → claude", "Escalated gemini → claude after 2 failure(s)", "Lead triage: TAKEOVER — rewrite the matcher", "Implementer note: kept the resolver pure"]);
    expect(h!.risks).toEqual(["[minor] resolver.ts:12 name could be clearer"]);
    expect(h!.reviewerNeeds).toEqual([]);
    expect(JSON.stringify(snapshot)).not.toContain("never shown in full");
    expect(JSON.stringify(snapshot)).not.toContain("RAW PROMPT");
  });

  it("says nothing (Handoff unavailable) when the critical fields do not exist", async () => {
    expect(buildHandoff({ taskId: "T", attempt: 1, taskStatus: "running", taskCommit: null, commitFiles: null, nextDependency: null, records: { gates: [] } })).toBeNull();
    expect(buildHandoff({ taskId: "T", attempt: 1, taskStatus: "running", taskCommit: null, commitFiles: null, nextDependency: null, records: { gates: [], implementer: { provider: "mock-x", result: { status: "done" } } } })).toBeNull();
    const { snapshot } = await adapterFor(makeRoot(defaultFixture())).refresh();
    expect(snapshot.handoffs).toEqual([]);
  });

  it("a failed attempt's handoff carries the failure line and the reviewer's needs", () => {
    const h = buildHandoff({
      taskId: "T",
      attempt: 1,
      taskStatus: "ready",
      taskCommit: null,
      commitFiles: null,
      nextDependency: null,
      records: { gates: [], implementer: { provider: "gemini", result: { status: "done" }, patch: { applied: [{ path: "a.ts", action: "edit" }] } }, reviewer: { provider: "claude", result: { verdict: "CHANGES_REQUESTED", findings: [{ severity: "major", message: "missing null check" }] } }, "spec-guardian": { provider: "claude", result: { verdict: "REJECT", criteria: [{ criterion: "handles timeouts", met: false }] } }, outcome: { outcome: "failed", provider: "gemini", feedback: "Reviewer requested changes:\n- detail" } },
    });
    expect(h).toMatchObject({ provider: "gemini", status: "failed", changedFiles: ["a.ts"], failure: "Reviewer requested changes:", reviewerNeeds: ["missing null check", "Unmet: handles timeouts"] });
  });

  it("is ready for a future canonical handoff.created record", () => {
    const handoff = { taskId: "W4-I-T03", provider: "gemini", role: "IMPLEMENTER", status: "done", changedFiles: [], tests: [], commit: "abc1234", decisions: [], risks: [], reviewerNeeds: [], nextDependency: null };
    const [e] = mapOrchestratorEvent({ at: iso(0), type: "handoff.created", handoff, to: "claude" }, "h1", 3);
    expect(e).toMatchObject({ event: "HANDOFF_CREATED", provider: "gemini", task: "W4-I-T03", fromProvider: "gemini", toProvider: "claude", commit: "abc1234" });
    expect(mapOrchestratorEvent({ at: iso(0), type: "handoff.created", handoff: { taskId: 1 } }, "h2", 3)).toEqual([]);
  });
});

/* ----------------------------------------------------------------------------- derived events ---- */

describe("derived events from observed orchestrator records", () => {
  it("a role log appearing is AGENT_ASSIGNED; a different previous holder makes it a real hand-over (from → to)", async () => {
    const fx = defaultFixture();
    fx.runner!.active = [{ id: "W4-H-T02", step: "tester", slot: 1, since: iso(-30_000) }];
    fx.roleLogs = [
      { dir: ["reports", "W4-H-T02", "attempt-2"], name: "implementer-gemini-agy.log", mtime: NOW - 40_000 },
      { dir: ["reports", "W4-H-T02", "attempt-2"], name: "tester-claude-cli.log", mtime: NOW - 2_000 },
    ];
    const a = adapterFor(makeRoot(fx));
    const { events } = await a.refresh();
    const assigned = events.filter((e) => e.event === "AGENT_ASSIGNED");
    expect(assigned.map((e) => [e.provider, e.role, e.fromProvider ?? null, e.toProvider ?? null])).toEqual([
      ["gemini", "IMPLEMENTER", null, null],
      ["claude", "TESTER", "gemini", "claude"],
    ]);
    expect((await a.refresh()).events.filter((e) => e.event === "AGENT_ASSIGNED")).toEqual([]); // announced once
  });

  it("routing.json › escalated is an ESCALATION, once, and not twice when lead triage already reported it", async () => {
    const fx = defaultFixture();
    fx.tasks = [task("W4-H-T02", { status: "running", attemptCount: 3, executions: [{ attempt: 1, provider: "gemini", class: "MEDIUM", outcome: "failed" }, { attempt: 2, provider: "gemini", class: "MEDIUM", outcome: "failed" }] })];
    fx.roleLogs = [];
    const root = makeRoot(fx);
    write(root, "reports/W4-H-T02/attempt-3/routing.json", { at: iso(-1_000), class: "MEDIUM", order: ["claude"], escalated: { from: "gemini", to: "claude", failures: 2 } });
    const a = adapterFor(root);
    const esc = (await a.refresh()).events.filter((e) => e.event === "ESCALATION");
    expect(esc).toEqual([expect.objectContaining({ fromProvider: "gemini", toProvider: "claude", task: "W4-H-T02", timestamp: iso(-1_000) })]);
    expect((await a.refresh()).events.filter((e) => e.event === "ESCALATION")).toEqual([]);

    const fx2 = { ...fx, events: [{ at: iso(-2_000), type: "lead.triage", id: "W4-H-T02", decision: "TAKEOVER", failedProvider: "gemini" }] };
    const root2 = makeRoot(fx2);
    write(root2, "reports/W4-H-T02/attempt-3/routing.json", { at: iso(-1_000), class: "MEDIUM", order: ["claude"], escalated: { from: "gemini", to: "claude", failures: 2 } });
    expect((await adapterFor(root2).refresh()).events.filter((e) => e.event === "ESCALATION")).toHaveLength(1);
  });

  it("the supervisor lease appearing for the current session is SUPERVISOR_ALIVE (STARTING → RUNNING)", async () => {
    const root = makeRoot(defaultFixture());
    const { events, snapshot } = await adapterFor(root).refresh();
    const alive = events.filter((e) => e.event === "SUPERVISOR_ALIVE");
    expect(alive).toHaveLength(1);
    expect(alive[0]!.metadata).toMatchObject({ sessionId: "cs-20261005194000-abc123" });
    expect(classifyEvent(alive[0]!, scopeContext(snapshot)).scope).toBe("live");
  });

  it("time in the current role comes from the role log's birth time (when the filesystem records one)", async () => {
    const root = makeRoot(defaultFixture());
    const { snapshot } = await adapterFor(root).refresh();
    const st = fs.statSync(path.join(root, "reports", "W4-H-T02", "attempt-2", "implementer-gemini-agy.log"));
    const expected = st.birthtimeMs > 0 && st.birthtimeMs <= st.mtimeMs + 1 ? new Date(st.birthtimeMs).toISOString() : null;
    expect(snapshot.providers.gemini).toMatchObject({ role: "IMPLEMENTER", slice: "W4-H", roleStartedAt: expected });
  });
});

/* ----------------------------------------------------------------------------- next action ---- */

describe("next expected action kinds (evidence only)", () => {
  const next = async (fx: FixtureOptions, extra?: (root: string) => void): Promise<Snapshot> => {
    const root = makeRoot(fx);
    extra?.(root);
    const { snapshot } = await adapterFor(root).refresh();
    expect(SnapshotSchema.safeParse(snapshot).success).toBe(true);
    return snapshot;
  };

  it("waiting for the provider that holds the role", async () => {
    expect((await next(defaultFixture())).nextAction).toEqual({ kind: "WAITING_FOR_PROVIDER", text: "Waiting for Gemini: implementing W4-H-T02 (attempt 2/3)" });
  });

  it("retry scheduled, queue empty", async () => {
    const fx = defaultFixture();
    fx.runner = null;
    fx.tasks = [task("W4-H-T03", { status: "ready", attemptCount: 1 })];
    expect((await next(fx)).nextAction).toEqual({ kind: "RETRY_SCHEDULED", text: "Retry scheduled: W4-H-T03 attempt 2/3" });
    fx.tasks = [task("W4-H-T03", { status: "done", attemptCount: 1 })];
    expect((await next(fx)).nextAction?.kind).toBe("QUEUE_EMPTY");
  });

  it("ready to continue / continuous mode switched off, from the owner's own policy file", async () => {
    const fx = defaultFixture();
    fx.session = null;
    fx.runner = null;
    fx.tasks = [];
    const on = await next(fx, (root) => write(root, "config/authorization.json", { continuous: { enabled: true } }));
    expect(on.nextAction?.kind).toBe("READY_TO_CONTINUE");
    expect(on.policy).toEqual({ continuousEnabled: true });
    const off = await next(fx, (root) => write(root, "config/authorization.json", { continuous: { enabled: false } }));
    expect(off.nextAction?.kind).toBe("WAITING_FOR_USER");
    expect((await next(fx)).nextAction?.kind).toBe("IDLE"); // no policy file: no claim either way
  });

  it("paused, cooldown, lead review during discovery", async () => {
    const paused = defaultFixture();
    paused.session = { ...paused.session!, status: "PAUSED", enabled: false, pauseReason: "stopped by the owner (\"dur\")" };
    paused.runner = null;
    expect((await next(paused)).nextAction?.kind).toBe("PAUSED");

    const cool = defaultFixture();
    cool.runner = null;
    cool.session = { ...cool.session!, phase: "COOLDOWN", cooldownUntil: iso(300_000), cooldownReason: "the planner is unavailable" };
    expect((await next(cool)).nextAction).toMatchObject({ kind: "COOLDOWN" });

    const disc = defaultFixture();
    disc.runner = null;
    disc.health = {};
    disc.session = { ...disc.session!, phase: "DISCOVERING", currentWave: 4, activeSlice: null };
    disc.roleLogs = [{ dir: ["reports", "continuous", "discovery-w4"], name: "lead-claude-cli.log", mtime: NOW - 3_000 }];
    const s = await next(disc);
    expect(s.providers.claude).toMatchObject({ role: "LEAD", activity: "LEAD_REVIEW" });
    expect(s.nextAction).toEqual({ kind: "LEAD_REVIEW", text: "Lead review (Claude) of the proposed slice" });
  });

  it("a blocked task is attributed to the provider of its blocked execution", async () => {
    const fx = defaultFixture();
    fx.session = null;
    fx.runner = null;
    fx.tasks = [task("W4-H-T05", { status: "blocked", attemptCount: 3, executions: [{ attempt: 3, provider: "claude", class: "HIGH", outcome: "blocked" }], blocker: { reason: "Failed 3 attempts", category: "max-attempts", recommendedHumanDecision: "split the task", at: iso(-1) } })];
    const s = await next(fx);
    expect(s.blocker).toMatchObject({ provider: "claude", slice: "W4-H", wave: 4, tasks: ["W4-H-T05"] });
    expect(s.nextAction?.kind).toBe("BLOCKED");
  });
});

/* ----------------------------------------------------------------------------- read-only ---- */

describe("the read bridge still cannot mutate", () => {
  it("never writes under the root while reading handoffs, policy, dry-run report and role logs", async () => {
    const fx = defaultFixture();
    const root = makeRoot(fx);
    write(root, "config/authorization.json", { continuous: { enabled: true } });
    write(root, "reports/continuous/dry-run.json", { at: iso(-1), outcome: "WOULD BLOCK" });
    write(root, "reports/W4-H-T02/attempt-2/routing.json", { at: iso(-1), class: "MEDIUM", order: ["gemini", "claude"], escalated: null });
    write(root, "reports/W4-H-T02/attempt-2/implementer.json", { at: iso(-1), provider: "gemini", result: { status: "done" } });
    const before = fingerprint(root);
    const a = adapterFor(root);
    await a.refresh();
    await a.refresh();
    expect(fingerprint(root)).toEqual(before);
  });
});
