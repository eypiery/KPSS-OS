// Control plane: compile-time allowlist, exact canonical commands, HTTP guards (Origin / Host / loopback / content
// type / token / body), concurrency and idempotency, redaction, and no filesystem reach. CONTINUE is only ever run
// with a fake runner here; STOP and STATUS also run for real, against a throw-away AO_RUNTIME_DIR.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CANONICAL, buildInvocation, childEnv, displayCommand, resolveNpmCli, verifyControlRoot, type Invocation } from "../server/control/commands";
import { ControlPlane, STATUS_MIN_INTERVAL_MS } from "../server/control/plane";
import { AuditLog } from "../server/control/audit";
import { guardControlRequest, isLoopbackAddress, newControlToken } from "../server/control/guard";
import { parseOutcome, spawnRunner, type CommandRunner, type RunResult } from "../server/control/runner";
import { localControlPlane, demoControlPlane } from "../server/control/factory";
import { CONTROL_ACTIONS, CONTROL_HEADER_TOKEN, type ControlAction } from "../shared/control";
import { createOfficeServer } from "../server/http";
import { DemoAdapter } from "../server/adapters/demo";
import { emptySnapshot, type Snapshot } from "../shared/snapshot";
import { LOOPBACK_HOST } from "../server/config";
import { fingerprint } from "./fixtures/make-root";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ORCH = path.join(REPO, ".agent-orchestration");
const orchestratorPresent = fs.existsSync(path.join(ORCH, "scripts", "ao.mjs"));

function snap(status: Snapshot["supervisor"]["status"], patch: (s: Snapshot) => void = () => {}): Snapshot {
  const s = emptySnapshot("local", "test");
  s.source.state = "ONLINE";
  s.supervisor.status = status;
  s.queue = { ready: 0, running: 0, done: 0, blocked: 0, pending: 0, failed: 0, total: 0 };
  s.policy = { continuousEnabled: true };
  patch(s);
  return s;
}

/** A fake runner that records every invocation and finishes when told to. */
function fakeRunner(result: RunResult = { exitCode: 0, output: "ok" }) {
  const calls: Invocation[] = [];
  const pending: ((r: RunResult) => void)[] = [];
  const runner: CommandRunner = (inv) => {
    calls.push(inv);
    return new Promise((resolve) => pending.push(() => resolve(result)));
  };
  return { runner, calls, finishAll: () => pending.splice(0).forEach((f) => f(result)) };
}

function plane(s: () => Snapshot, runner: CommandRunner, now = () => Date.now()) {
  return new ControlPlane({
    mode: "local",
    unavailableReason: null,
    getSnapshot: s,
    invocation: (a) => buildInvocation(a, { controlRoot: "/ctl", npmCli: "/npm/bin/npm-cli.js", execPath: "/usr/bin/node", env: { PATH: "/bin" } }),
    runner,
    audit: new AuditLog({ file: null, demo: false, now }),
    now,
  });
}
const flush = () => new Promise((r) => setTimeout(r, 0));

/* ------------------------------------------------------------------------------- allowlist ---- */

describe("control allowlist and exact commands", () => {
  it("knows exactly three actions, each mapped to one canonical npm script", () => {
    expect([...CONTROL_ACTIONS]).toEqual(["continue", "stop", "status"]);
    expect(Object.keys(CANONICAL)).toEqual(["continue", "stop", "status"]);
    expect(Object.isFrozen(CANONICAL)).toBe(true);
    expect(CANONICAL.continue).toEqual({ script: "agents:continue", command: "node .agent-orchestration/scripts/ao.mjs continue" });
  });

  it.each([
    ["continue", "agents:continue"],
    ["stop", "agents:stop"],
    ["status", "agents:status"],
  ] as const)("%s runs exactly `npm run %s` in the control checkout, through node + npm-cli.js (no shell)", (action, script) => {
    const inv = buildInvocation(action, { controlRoot: "/ctl", npmCli: "/npm/bin/npm-cli.js", execPath: "/usr/bin/node", env: { PATH: "/bin" } });
    expect(inv).toMatchObject({ action, file: "/usr/bin/node", args: ["/npm/bin/npm-cli.js", "run", script], cwd: "/ctl", display: `npm run ${script}` });
    expect(Object.isFrozen(inv.args)).toBe(true);
    expect(displayCommand(action)).toBe(`npm run ${script}`);
  });

  it("strips npm's per-invocation variables, so a nested npm run can never resolve the office's own package.json", () => {
    const env = childEnv({ PATH: "/bin", HOME: "/home/u", npm_config_prefix: "/repo/tools/agent-office", NPM_CONFIG_USERCONFIG: "/x", npm_lifecycle_event: "local", INIT_CWD: "/repo", AO_RUNTIME_DIR: "/rt" });
    expect(env).toEqual({ PATH: "/bin", HOME: "/home/u", AO_RUNTIME_DIR: "/rt" });
  });

  it("finds npm's CLI next to this node", () => {
    expect(resolveNpmCli({}, process.execPath)).toMatch(/npm-cli\.js$/);
  });

  it.skipIf(!orchestratorPresent)("verifies this repository's canonical scripts", () => {
    expect(verifyControlRoot(REPO)).toEqual({ ok: true, problems: [] });
  });

  it("refuses control when a script is tampered with, missing, or wrapped in a pre/post hook", () => {
    const mk = (scripts: Record<string, string>) => {
      const d = fs.mkdtempSync(path.join(os.tmpdir(), "ao-ctl-"));
      fs.mkdirSync(path.join(d, ".agent-orchestration", "scripts"), { recursive: true });
      fs.writeFileSync(path.join(d, ".agent-orchestration", "scripts", "ao.mjs"), "");
      fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ scripts }));
      return d;
    };
    const good = Object.fromEntries(Object.values(CANONICAL).map((c) => [c.script, c.command]));
    expect(verifyControlRoot(mk(good)).ok).toBe(true);
    expect(verifyControlRoot(mk({ ...good, "agents:continue": "rm -rf / ; node .agent-orchestration/scripts/ao.mjs continue" })).problems.join()).toContain("not the canonical command");
    expect(verifyControlRoot(mk({ ...good, "agents:stop": undefined as unknown as string })).problems.join()).toContain("missing");
    expect(verifyControlRoot(mk({ ...good, "preagents:status": "curl evil" })).problems.join()).toContain("hook");
    expect(verifyControlRoot(fs.mkdtempSync(path.join(os.tmpdir(), "ao-empty-"))).ok).toBe(false);
  });

  it("a control plane over an unverified checkout is unavailable and runs nothing", () => {
    const f = fakeRunner();
    const p = localControlPlane({ orchestrationRoot: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ao-x-")), ".agent-orchestration"), getSnapshot: () => snap("IDLE"), auditFile: null, runner: f.runner });
    expect(p.available).toBe(false);
    const r = p.request("continue", { confirm: true });
    expect(r.status).toBe(503);
    expect(r.response.code).toBe("CONTROL_UNAVAILABLE");
    expect(f.calls).toEqual([]);
  });

  it("reads what the canonical CLI printed, never more", () => {
    expect(parseOutcome("stop", { exitCode: 0, output: "…\nSAFE FOR HUMAN TAKEOVER\n=====" })).toBe("SAFE_FOR_HUMAN_TAKEOVER");
    expect(parseOutcome("stop", { exitCode: 0, output: "NOT YET SAFE — see the failing check" })).toBe("NOT_YET_SAFE");
    expect(parseOutcome("stop", { exitCode: 0, output: "still winding down (an atomic step is finishing)" })).toBe("STILL_WINDING_DOWN");
    expect(parseOutcome("continue", { exitCode: 0, output: "supervisor running in the background (pid 7)" })).toBe("SUPERVISOR_STARTED");
    expect(parseOutcome("continue", { exitCode: 0, output: "a supervisor is already running (pid 7)" })).toBe("SUPERVISOR_ALREADY_RUNNING");
    expect(parseOutcome("continue", { exitCode: 1, output: "ERROR: continuous authorization refused: …" })).toBe("REFUSED_BY_ORCHESTRATOR");
    expect(parseOutcome("status", { exitCode: 0, output: "AUTOPILOT STATUS" })).toBe("STATUS_REPORTED");
  });
});

/* ------------------------------------------------------------------- concurrency / state checks ---- */

describe("control plane state checks and idempotency", () => {
  it("double CONTINUE starts one supervisor: the second request is refused while the first runs", async () => {
    const f = fakeRunner({ exitCode: 0, output: "supervisor running in the background (pid 9)" });
    const p = plane(() => snap("PAUSED"), f.runner);
    const results = Array.from({ length: 10 }, () => p.request("continue", { confirm: true }));
    expect(results[0]!.status).toBe(202);
    expect(results.slice(1).every((r) => r.status === 409 && r.response.code === "CONTINUE_IN_PROGRESS")).toBe(true);
    expect(f.calls).toHaveLength(1);
    f.finishAll();
    await flush();
    // the CLI said it started the supervisor: no second start while the snapshot catches up
    expect(p.request("continue", { confirm: true }).response.code).toBe("ALREADY_STARTING");
    expect(f.calls).toHaveLength(1);
  });

  it("CONTINUE while the supervisor runs → ALREADY RUNNING, nothing executed", () => {
    const f = fakeRunner();
    for (const st of ["RUNNING", "STARTING"] as const) {
      const r = plane(() => snap(st), f.runner).request("continue", { confirm: true });
      expect(r).toMatchObject({ status: 409, response: { code: "ALREADY_RUNNING", headline: "ALREADY RUNNING" } });
    }
    expect(f.calls).toEqual([]);
  });

  it("double STOP → STOP ALREADY REQUESTED; a stop already requested by the CLI counts too", async () => {
    const f = fakeRunner();
    const p = plane(() => snap("RUNNING"), f.runner);
    expect(p.request("stop", { confirm: true }).status).toBe(202);
    expect(p.request("stop", { confirm: true }).response).toMatchObject({ code: "STOP_ALREADY_REQUESTED", headline: "STOP ALREADY REQUESTED" });
    expect(p.request("continue", { confirm: true }).response.code).toBe("STOP_ALREADY_REQUESTED");
    expect(f.calls).toHaveLength(1);
    const q = plane(() => snap("RUNNING", (s) => (s.supervisor.stopRequested = true)), fakeRunner().runner);
    expect(q.request("stop", { confirm: true }).response.code).toBe("STOP_ALREADY_REQUESTED");
  });

  it("STOP needs something to stop; a crashed RUNNING session (no stoppedAt) can be stopped", () => {
    expect(plane(() => snap("PAUSED"), fakeRunner().runner).request("stop", { confirm: true }).response.code).toBe("NOTHING_TO_STOP");
    expect(plane(() => snap("STOPPED", (s) => (s.session.stoppedAt = new Date().toISOString())), fakeRunner().runner).request("stop", { confirm: true }).response.code).toBe("NOTHING_TO_STOP");
    expect(plane(() => snap("STOPPED"), fakeRunner().runner).request("stop", { confirm: true }).status).toBe(202);
    expect(plane(() => snap("IDLE", (s) => (s.supervisor.runnerAlive = true)), fakeRunner().runner).request("stop", { confirm: true }).status).toBe(202);
  });

  it("CONTINUE is refused when the answer is already known: blocked tasks, policy off, source offline", () => {
    const f = fakeRunner();
    expect(plane(() => snap("IDLE", (s) => (s.queue!.blocked = 2)), f.runner).request("continue", { confirm: true }).response.code).toBe("TASKS_BLOCKED");
    expect(plane(() => snap("IDLE", (s) => (s.policy = { continuousEnabled: false })), f.runner).request("continue", { confirm: true }).response.code).toBe("POLICY_DISABLED");
    expect(plane(() => snap("IDLE", (s) => (s.source.state = "OFFLINE")), f.runner).request("continue", { confirm: true }).response.code).toBe("SOURCE_OFFLINE");
    expect(f.calls).toEqual([]);
  });

  it("a BLOCKED session can only be continued with the explicit blocker acknowledgement", () => {
    const f = fakeRunner();
    const blocked = () => snap("BLOCKED", (s) => (s.blocker = { category: "x", reason: "r", humanDecision: null, tasks: [], at: null }));
    const p = plane(blocked, f.runner);
    expect(p.state().actions.continue).toMatchObject({ enabled: true, code: "BLOCKER_NOT_ACKNOWLEDGED" });
    expect(p.request("continue", { confirm: true }).response.code).toBe("BLOCKER_NOT_ACKNOWLEDGED");
    expect(f.calls).toEqual([]);
    expect(p.request("continue", { confirm: true, acknowledgeBlocker: true }).status).toBe(202);
    expect(f.calls).toHaveLength(1);
  });

  it("STATUS is single-flight and rate-limited", async () => {
    let now = 1_000_000;
    const f = fakeRunner({ exitCode: 0, output: "AUTOPILOT STATUS" });
    const p = plane(() => snap("IDLE"), f.runner, () => now);
    expect(p.request("status", {}).status).toBe(202);
    expect(p.request("status", {}).response.code).toBe("STATUS_ALREADY_RUNNING");
    f.finishAll();
    await flush();
    expect(p.request("status", {}).response.code).toBe("TOO_SOON");
    now += STATUS_MIN_INTERVAL_MS;
    expect(p.request("status", {}).status).toBe(202);
    expect(f.calls.map((c) => c.args.at(-1))).toEqual(["agents:status", "agents:status"]);
  });

  it.each([
    ["an arbitrary command", { confirm: true, command: "rm -rf /" }],
    ["arbitrary args", { confirm: true, args: ["--grant", "x"] }],
    ["a path", { confirm: true, path: "../../etc/passwd" }],
    ["a cwd", { confirm: true, cwd: "/" }],
    ["no confirmation", {}],
    ["a non-object", "continue"],
  ])("rejects a body with %s (400) and runs nothing", (_label, body) => {
    const f = fakeRunner();
    const p = plane(() => snap("IDLE"), f.runner);
    const r = p.request("continue", body);
    expect(r).toMatchObject({ status: 400, response: { code: "BAD_REQUEST" } });
    expect(p.request("status", { extra: 1 }).status).toBe(400);
    expect(f.calls).toEqual([]);
  });

  it("audits every request without touching the orchestrator's event stream, and redacts CLI output", async () => {
    const f = fakeRunner({ exitCode: 0, output: "ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz\nAUTOPILOT STATUS" });
    const p = plane(() => snap("RUNNING"), f.runner);
    p.request("continue", { confirm: true });
    p.request("status", {});
    f.finishAll();
    await flush();
    const st = p.state();
    expect(st.audit.map((a) => a.event)).toEqual(["CONTROL_CONTINUE_REQUESTED", "CONTROL_CONTINUE_REJECTED", "CONTROL_STATUS_REQUESTED", "CONTROL_STATUS_ACCEPTED", "CONTROL_STATUS_COMPLETED"]);
    expect(st.last.status?.output).not.toContain("sk-ant-api03");
    expect(st.last.status?.output).toContain("[REDACTED]");
  });
});

/* ----------------------------------------------------------------------------------- guards ---- */

describe("control request guards", () => {
  const token = newControlToken();
  const req = (h: Record<string, string | undefined>, opts: { remote?: string; url?: string } = {}) => ({
    headers: { host: "127.0.0.1:4317", origin: "http://127.0.0.1:4317", "content-type": "application/json", [CONTROL_HEADER_TOKEN]: token, ...h },
    url: opts.url ?? "/api/control/continue",
    socket: { remoteAddress: opts.remote ?? "127.0.0.1" },
  });
  const g = (r: ReturnType<typeof req>) => guardControlRequest(r as never, 4317, token);

  it("accepts the office page's own request", () => expect(g(req({}))).toEqual({ ok: true }));
  it("rejects non-local peers", () => {
    expect(isLoopbackAddress("127.0.0.1") && isLoopbackAddress("::1") && isLoopbackAddress("::ffff:127.0.0.1")).toBe(true);
    for (const a of ["10.0.0.5", "192.168.1.20", "::ffff:10.0.0.1", "", undefined]) expect(isLoopbackAddress(a)).toBe(false);
    expect(g(req({}, { remote: "192.168.1.20" }))).toMatchObject({ ok: false, status: 403 });
  });
  it("rejects a wrong Host (DNS rebinding)", () => expect(g(req({ host: "evil.example:4317" }))).toMatchObject({ ok: false, status: 403 }));
  it("rejects a missing or foreign Origin", () => {
    expect(g(req({ origin: undefined }))).toMatchObject({ ok: false, status: 403 });
    expect(g(req({ origin: "http://evil.example" }))).toMatchObject({ ok: false, status: 403 });
    expect(g(req({ origin: "http://127.0.0.1:9999" }))).toMatchObject({ ok: false, status: 403 });
  });
  it("rejects cross-site fetch metadata", () => expect(g(req({ "sec-fetch-site": "cross-site" }))).toMatchObject({ ok: false, status: 403 }));
  it("rejects form posts (content type) and query strings", () => {
    expect(g(req({ "content-type": "application/x-www-form-urlencoded" }))).toMatchObject({ ok: false, status: 415 });
    expect(g(req({ "content-type": "text/plain" }))).toMatchObject({ ok: false, status: 415 });
    expect(g(req({}, { url: "/api/control/continue?cmd=ls" }))).toMatchObject({ ok: false, status: 400 });
  });
  it("rejects a missing or wrong token", () => {
    expect(g(req({ [CONTROL_HEADER_TOKEN]: undefined }))).toMatchObject({ ok: false, status: 403 });
    expect(g(req({ [CONTROL_HEADER_TOKEN]: "0".repeat(64) }))).toMatchObject({ ok: false, status: 403 });
  });
});

/* ----------------------------------------------------------------------------------- HTTP ---- */

describe("control over HTTP (loopback server, fake runner)", () => {
  let server: http.Server;
  let port = 0;
  let runner: ReturnType<typeof fakeRunner>;
  let token = "";
  let state: Snapshot = snap("PAUSED");

  beforeAll(async () => {
    runner = fakeRunner({ exitCode: 0, output: "supervisor running in the background (pid 1)" });
    const adapter = new DemoAdapter({ schedule: () => setTimeout(() => {}, 1e9) });
    token = newControlToken();
    const control = plane(() => state, runner.runner);
    // the port must be known for Host/Origin checks: listen first, then build the server for that port
    const probe = http.createServer();
    await new Promise<void>((r) => probe.listen(0, LOOPBACK_HOST, () => r()));
    port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    server = createOfficeServer({ adapter, port, distDir: os.tmpdir(), control, controlToken: token });
    await new Promise<void>((r) => server.listen(port, LOOPBACK_HOST, () => r()));
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const post = (p: string, body: string, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const r = http.request({ host: LOOPBACK_HOST, port, path: p, method: "POST", headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, "content-type": "application/json", [CONTROL_HEADER_TOKEN]: token, ...headers } }, (res) => {
        let b = "";
        res.on("data", (c) => (b += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: b }));
      });
      r.on("error", reject);
      r.end(body);
    });

  it("serves the token only on GET /api/control", async () => {
    const j = (await (await fetch(`http://${LOOPBACK_HOST}:${port}/api/control`)).json()) as { token: string; mode: string };
    expect(j.token).toBe(token);
    const status = (await (await fetch(`http://${LOOPBACK_HOST}:${port}/api/control/status`)).json()) as Record<string, unknown>;
    expect(status).not.toHaveProperty("token");
  });

  it("runs the allowlisted action with the exact canonical command", async () => {
    const r = await post("/api/control/continue", JSON.stringify({ confirm: true }));
    expect(r.status).toBe(202);
    expect(runner.calls).toHaveLength(1);
    expect(runner.calls[0]).toMatchObject({ args: ["/npm/bin/npm-cli.js", "run", "agents:continue"], cwd: "/ctl" });
    runner.finishAll();
  });

  it("has no generic command endpoint: unknown actions are 404, other methods 405, and nothing runs", async () => {
    const before = runner.calls.length;
    for (const p of ["/api/control/exec", "/api/control/run", "/api/control/shell", "/api/control"]) expect([404, 405]).toContain((await post(p, "{}")).status);
    // dot segments / encodings would normalise into a real action: refused outright
    expect((await post("/api/control/continue/../stop", '{"confirm":true}')).status).toBe(400);
    for (const p of ["/api/control/%73top", "/api/control//stop", "/api/control/stop/"]) expect([400, 404]).toContain((await post(p, '{"confirm":true}')).status);
    expect((await fetch(`http://${LOOPBACK_HOST}:${port}/api/control/continue`)).status).toBe(405);
    expect((await fetch(`http://${LOOPBACK_HOST}:${port}/api/control/stop`, { method: "PUT" })).status).toBe(405);
    expect(runner.calls.length).toBe(before);
  });

  it("rejects wrong Origin, wrong Host, no token, form posts, query args, extra keys and oversized bodies", async () => {
    const before = runner.calls.length;
    state = snap("RUNNING");
    expect((await post("/api/control/stop", '{"confirm":true}', { origin: "http://evil.example" })).status).toBe(403);
    expect((await post("/api/control/stop", '{"confirm":true}', { host: "attacker.example" })).status).toBe(403);
    expect((await post("/api/control/stop", '{"confirm":true}', { [CONTROL_HEADER_TOKEN]: "nope" })).status).toBe(403);
    expect((await post("/api/control/stop", "confirm=true", { "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
    expect((await post("/api/control/stop?args=--now", '{"confirm":true}')).status).toBe(400);
    expect((await post("/api/control/stop", '{"confirm":true,"args":["--now"]}')).status).toBe(400);
    expect((await post("/api/control/stop", JSON.stringify({ confirm: true, pad: "x".repeat(5000) }))).status).toBe(413);
    expect(runner.calls.length).toBe(before);
  });

  it("the READ path is still read-only", async () => {
    for (const p of ["/api/snapshot", "/api/events", "/api/stream", "/api/health"]) expect((await post(p, "{}")).status).toBe(405);
    const health = await (await fetch(`http://${LOOPBACK_HOST}:${port}/api/health`)).json();
    expect(health).toEqual({ ok: true, mode: "demo", readOnly: true });
  });
});

/* ------------------------------------------------------------- demo control never executes ---- */

describe("demo control", () => {
  it("never builds a real invocation and labels every result DEMO", async () => {
    const adapter = new DemoAdapter({ schedule: (fn) => (setTimeout(fn, 0) as unknown as NodeJS.Timeout) });
    const p = demoControlPlane(adapter);
    const r = p.request("status", {});
    expect(r.status).toBe(202);
    await new Promise((res) => setTimeout(res, 20));
    expect(p.state().last.status).toMatchObject({ demo: true, outcome: "STATUS_REPORTED" });
    expect(p.state().last.status?.output).toContain("NOT executed");
    expect(p.state().audit.every((a) => a.demo)).toBe(true);
    await adapter.close();
  });
});

/* --------------------------------------- real STOP / STATUS against an isolated runtime ---- */

describe.skipIf(!orchestratorPresent)("canonical CLI end to end (isolated AO_RUNTIME_DIR, never the real runtime)", () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "ao-runtime-"));
  const realState = path.join(ORCH, "state");
  const realBefore = fs.existsSync(realState) ? fingerprint(realState) : [];

  const realPlane = (getSnapshot: () => Snapshot) =>
    localControlPlane({ orchestrationRoot: ORCH, getSnapshot, auditFile: null, runner: spawnRunner, env: { ...process.env, AO_RUNTIME_DIR: runtime } });

  async function finish(p: ControlPlane, action: ControlAction) {
    for (let i = 0; i < 300 && p.state().inFlight[action]; i++) await new Promise((r) => setTimeout(r, 100));
    return p.state().last[action];
  }

  it("GRACEFUL STOP runs the real `npm run agents:stop` and reports SAFE FOR HUMAN TAKEOVER", async () => {
    const p = realPlane(() => snap("STOPPED"));
    expect(p.available).toBe(true);
    expect(p.request("stop", { confirm: true }).status).toBe(202);
    const last = await finish(p, "stop");
    expect(last).toMatchObject({ exitCode: 0, outcome: "SAFE_FOR_HUMAN_TAKEOVER", demo: false });
    expect(last?.output).toContain("> node .agent-orchestration/scripts/ao.mjs stop");
    expect(fs.existsSync(path.join(runtime, "state", "STOP"))).toBe(false); // the CLI cleans its marker once nobody runs
  }, 60_000);

  it("STATUS runs the real `npm run agents:status` (read-only report)", async () => {
    const p = realPlane(() => snap("IDLE"));
    expect(p.request("status", {}).status).toBe(202);
    const last = await finish(p, "status");
    expect(last).toMatchObject({ exitCode: 0, outcome: "STATUS_REPORTED" });
    expect(last?.output).toContain("AUTOPILOT STATUS");
  }, 60_000);

  it("left the repository's real runtime untouched", () => {
    expect(fs.existsSync(realState) ? fingerprint(realState) : []).toEqual(realBefore);
  });
});
