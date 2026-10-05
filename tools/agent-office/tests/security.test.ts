import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { redactDeep, redactString } from "../shared/redact";
import { PathRejected, assertSafeId, realInside, resolveInside } from "../server/safe-path";
import { ConfigError, IN_REPO_ORCHESTRATION_ROOT, LOOPBACK_HOST, loadConfig } from "../server/config";
import { GIT_ALLOWLIST, execGit, isSafeRef, revParse } from "../server/git";
import { createOfficeServer, isAllowedHost, parseCursor } from "../server/http";
import { DemoAdapter } from "../server/adapters/demo";

describe("secret redaction", () => {
  it.each([
    ["key sk-ant-api03-AbCdEfGhIjKlMnOpQrStUv", "sk-ant"],
    ["token ghp_0123456789abcdefABCDEF0123456789", "ghp_"],
    ["google AIzaSyA1234567890abcdefghijklmnopqrstu", "AIza"],
    ["Authorization: Bearer abcdefghijklmnopqrstuvwxyz", "abcdefghijklmnop"],
    ["db postgresql://user:hunter2secret@db.example:5432/x", "hunter2secret"],
    ["ANTHROPIC_API_KEY=abcd1234efgh5678", "abcd1234efgh5678"],
    ['{"password": "correct-horse-battery"}', "correct-horse"],
    ["jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U", "eyJhbGci"],
  ])("removes %s", (input, secret) => {
    const out = redactString(input);
    expect(out).not.toContain(secret);
    expect(out).toContain("[REDACTED");
  });

  it("keeps ordinary orchestration text intact", () => {
    const s = "W4-I-T01 attempt 2/3 failed: typecheck in src/app.ts (authorization.json › continuous.enabled)";
    expect(redactString(s)).toBe(s);
  });

  it("deep-redacts objects and drops secret-named fields", () => {
    const out = redactDeep({ message: "ghp_0123456789abcdefABCDEF0123456789", nested: [{ apiKey: "plain", ok: "fine" }] });
    expect(out).toEqual({ message: "[REDACTED]", nested: [{ apiKey: "[REDACTED]", ok: "fine" }] });
  });
});

describe("path traversal rejection", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ao-root-"));
  fs.mkdirSync(path.join(root, "state"));
  fs.writeFileSync(path.join(root, "state", "runner.json"), "{}");

  it.each(["../etc/passwd", "state/../../x", "/etc/passwd", "C:\\Windows\\win.ini", "state/\0x"])("rejects %s", (seg) => {
    expect(() => resolveInside(root, seg)).toThrow(PathRejected);
  });

  it("refuses credential-like files even inside the root", () => {
    for (const f of [".env", ".env.local", "credentials.json", "id_rsa", "server.pem", "auth.json", "tokens.json", "cookies.txt"]) {
      expect(() => resolveInside(root, f)).toThrow(PathRejected);
    }
  });

  it("refuses a symlink that leads outside the root", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "ao-out-"));
    fs.writeFileSync(path.join(outside, "secret.json"), "{}");
    fs.symlinkSync(path.join(outside, "secret.json"), path.join(root, "state", "link.json"));
    expect(() => realInside(root, "state", "link.json")).toThrow(PathRejected);
    expect(realInside(root, "state", "runner.json")).toBe(fs.realpathSync(path.join(root, "state", "runner.json")));
  });

  it("validates ids taken from orchestrator state", () => {
    expect(assertSafeId("W4-I-T01")).toBe("W4-I-T01");
    for (const bad of ["../x", "a/b", "", "a..b", ".hidden"]) expect(() => assertSafeId(bad)).toThrow(PathRejected);
  });
});

describe("localhost-only config", () => {
  it("defaults to demo on 127.0.0.1:4317", () => {
    expect(loadConfig({})).toMatchObject({ dataSource: "demo", host: LOOPBACK_HOST, port: 4317, orchestrationRoot: null });
  });

  it("refuses any non-loopback bind address", () => {
    expect(() => loadConfig({ AGENT_OFFICE_HOST: "0.0.0.0" })).toThrow(ConfigError);
    expect(() => loadConfig({ AGENT_OFFICE_HOST: "192.168.1.5" })).toThrow(ConfigError);
    expect(loadConfig({ AGENT_OFFICE_HOST: "localhost" }).host).toBe("127.0.0.1");
  });

  it("requires KPSS_ORCHESTRATION_ROOT for local mode and rejects unknown sources", () => {
    expect(() => loadConfig({ DATA_SOURCE: "local" }, null)).toThrow(/KPSS_ORCHESTRATION_ROOT/);
    expect(() => loadConfig({ DATA_SOURCE: "local" }, "/nonexistent/.agent-orchestration")).toThrow(/KPSS_ORCHESTRATION_ROOT/);
    expect(() => loadConfig({ DATA_SOURCE: "prod" })).toThrow(ConfigError);
    expect(loadConfig({ DATA_SOURCE: "local", KPSS_ORCHESTRATION_ROOT: "/x/.agent-orchestration" }).orchestrationRoot).toBe(path.resolve("/x/.agent-orchestration"));
  });

  it("defaults local mode to this checkout's own .agent-orchestration when it has one", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".agent-orchestration");
    expect(IN_REPO_ORCHESTRATION_ROOT).toBe(root);
    if (fs.existsSync(root)) expect(loadConfig({ DATA_SOURCE: "local" }).orchestrationRoot).toBe(root);
    expect(loadConfig({ DATA_SOURCE: "local", KPSS_ORCHESTRATION_ROOT: "/y/.agent-orchestration" }).orchestrationRoot).toBe(path.resolve("/y/.agent-orchestration"));
  });

  it("rejects privileged or invalid ports", () => {
    expect(() => loadConfig({ AGENT_OFFICE_PORT: "80" })).toThrow(ConfigError);
    expect(() => loadConfig({ AGENT_OFFICE_PORT: "abc" })).toThrow(ConfigError);
  });
});

describe("read-only git allowlist", () => {
  it("only rev-parse and log exist, and refs are validated", async () => {
    expect([...GIT_ALLOWLIST]).toEqual(["rev-parse", "log"]);
    expect(await execGit(["push", "origin"], process.cwd())).toBeNull();
    expect(await execGit(["checkout", "main"], process.cwd())).toBeNull();
    expect(isSafeRef("refs/heads/agents/integration")).toBe(true);
    for (const bad of ["--upload-pack=x", "a..b", "$(id)", "a b"]) expect(isSafeRef(bad)).toBe(false);
    const calls: string[][] = [];
    await revParse(async (args) => (calls.push([...args]), null), "/", "--output=/tmp/x");
    expect(calls).toEqual([]);
  });
});

async function freePort(): Promise<number> {
  const srv = net.createServer();
  await new Promise<void>((r) => srv.listen(0, LOOPBACK_HOST, () => r()));
  const { port } = srv.address() as AddressInfo;
  await new Promise<void>((r) => srv.close(() => r()));
  return port;
}

/** Raw request so the Host / Origin headers can be forged like a DNS-rebinding page would. */
function raw(port: number, pathname: string, opts: { method?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: LOOPBACK_HOST, port, path: pathname, method: opts.method ?? "GET", headers: opts.headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("HTTP bridge", () => {
  let port = 0;
  let server: http.Server;
  const adapter = new DemoAdapter({ schedule: () => setTimeout(() => {}, 1e9) });
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "ao-dist-"));
  fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>t</title>");

  beforeAll(async () => {
    adapter.tick();
    port = await freePort();
    server = createOfficeServer({ adapter, port, distDir: dist });
    await new Promise<void>((r) => server.listen(port, LOOPBACK_HOST, () => r()));
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it("binds to loopback only", () => {
    expect((server.address() as AddressInfo).address).toBe("127.0.0.1");
  });

  it("allows only loopback Host headers (DNS-rebinding guard)", async () => {
    expect(isAllowedHost("127.0.0.1:4317", 4317)).toBe(true);
    expect(isAllowedHost("localhost:4317", 4317)).toBe(true);
    expect(isAllowedHost("evil.example:4317", 4317)).toBe(false);
    expect(isAllowedHost(undefined, 4317)).toBe(false);
    expect((await raw(port, "/api/snapshot", { headers: { host: "evil.example" } })).status).toBe(403);
    expect((await raw(port, "/api/snapshot", { headers: { origin: "http://evil.example" } })).status).toBe(403);
  });

  it("validates the event cursor", () => {
    expect(parseCursor("demo-0-0001")).toBe("demo-0-0001");
    expect(parseCursor("../../etc")).toBeNull();
  });

  it("serves the read-only API with security headers", async () => {
    const snap = await fetch(`http://${LOOPBACK_HOST}:${port}/api/snapshot`);
    expect(snap.status).toBe(200);
    expect(snap.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(snap.headers.get("access-control-allow-origin")).toBeNull();
    expect((await snap.json()).source.mode).toBe("demo");
    const health = await (await fetch(`http://${LOOPBACK_HOST}:${port}/api/health`)).json();
    expect(health).toEqual({ ok: true, mode: "demo", readOnly: true });
    const events = await (await fetch(`http://${LOOPBACK_HOST}:${port}/api/events?since=../../x`)).json();
    expect(Array.isArray(events.events)).toBe(true);
  });

  it("rejects writes, unknown endpoints and static-path traversal", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) expect((await raw(port, "/api/snapshot", { method })).status).toBe(405);
    expect((await raw(port, "/api/exec?cmd=ls")).status).toBe(404);
    expect((await raw(port, "/api/file?path=/etc/passwd")).status).toBe(404);
    expect((await raw(port, "/api/git?args=push")).status).toBe(404);
    // dot segments are either normalised away by the URL parser (→ the SPA index) or refused; never a file outside dist
    for (const attempt of ["/%2e%2e/%2e%2e/etc/passwd", "/..%2f..%2fetc/passwd", "/../../../etc/passwd", "/%5c..%5c..%5cetc%5cpasswd"]) {
      const r = await raw(port, attempt);
      expect([200, 400]).toContain(r.status);
      expect(r.body).not.toContain("root:");
      if (r.status === 200) expect(r.body).toContain("<title>t</title>");
    }
    expect((await raw(port, "/..%2f..%2fetc/passwd")).status).toBe(400);
    const spa = await raw(port, "/some/client/route");
    expect(spa.status).toBe(200);
    expect(spa.body).toContain("<title>t</title>");
  });
});
