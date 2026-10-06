// End-to-end self-test on a THROW-AWAY repository. Never touches the real queue, the real slots or
// the KPSS working tree (child process gets AO_RUNTIME_DIR / AO_REPO / AO_WORKTREE_ROOT pointing at
// a temp directory). Parent process additionally verifies the real environment (Canvas, binding,
// provider smoke tests, real-repo visibility + isolation).
//
//   npm run agents:selftest            mock scenarios + real environment checks
//   npm run agents:selftest -- --real  also one real-provider end-to-end run (planner→…→commit)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { aoHome } from "./lib/env.mjs";
import { git } from "./lib/proc.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AO = path.join(HERE, "ao.mjs");

/* ===================================================================== toy repository ==== */

const ROADMAP = `# Toy roadmap

## M7. Target Dependency Graph

\`\`\`mermaid
flowchart TD
    W0["Wave 0 — Toy baseline"] --> W1["Wave 1 — Toy follow-up"]
\`\`\`

## M8. Migration State Machine

n/a

## M10. Wave 0 — Toy baseline

Slice **W0-A** — arithmetic helpers.

- \`src/math.js\` currently exports \`add(a, b)\`.
- W0-A adds \`multiply(a, b)\` to \`src/math.js\`: it returns the product of two numbers and throws a \`TypeError\` when either argument is not a finite number.
- Every new function must have unit tests in \`test/\`.
- Out of scope: any other function, any rename, any change to README or tooling.

**Wave 0 exit gate:** all W0 tasks done and the test suite green.

## M11. Wave 1 — Toy follow-up

Not started.
`;

export function makeToy(root, name) {
  const repo = path.join(root, name);
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.mkdirSync(path.join(repo, "test"), { recursive: true });
  fs.mkdirSync(path.join(repo, "docs", "architecture"), { recursive: true });
  fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ name: "toy", version: "1.0.0", type: "module", scripts: { test: "node --test" } }, null, 2));
  fs.writeFileSync(path.join(repo, "src", "math.js"), "export function add(a, b) {\n  return a + b;\n}\n");
  fs.writeFileSync(path.join(repo, "test", "math.test.js"), `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { add } from "../src/math.js";\ntest("add", () => assert.equal(add(2, 3), 5));\n`);
  fs.writeFileSync(path.join(repo, "docs", "architecture", "MIGRATION_ROADMAP.md"), ROADMAP);
  fs.writeFileSync(path.join(repo, "README.md"), "# toy\n");
  fs.writeFileSync(path.join(repo, ".gitignore"), "node_modules\n");
  const g = (...a) => git(repo, ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a]);
  g("init", "-q", "-b", "toybase");
  g("add", "-A");
  g("commit", "-q", "-m", "chore: toy repo");
  fs.appendFileSync(path.join(repo, "README.md"), "seeded\n");
  g("commit", "-qam", "feat(toy): W0-A slice seeded");
  return repo;
}

export const TOY_GATES = {
  version: 1,
  levels: ["task", "wave", "final"],
  gates: {
    "toy-test": { level: "task", run: ["npm", "test", "--silent"], timeoutMinutes: 2 },
    "toy-wave": { level: "wave", run: ["npm", "test", "--silent"], timeoutMinutes: 2 },
  },
  profiles: { code: { task: ["toy-test"] }, docs: { task: [] }, contracts: { task: ["toy-test"] }, spring: { task: [] } },
  external: { items: [] },
};

/* ===================================================================== parent ============ */

function fingerprint(repo) {
  const status = git(repo, ["status", "--porcelain"]).stdout;
  const h = crypto.createHash("sha256").update(status);
  for (const line of status.split("\n").filter(Boolean)) {
    const rel = line.slice(3).replace(/^"|"$/g, "").split(" -> ").pop();
    const abs = path.join(repo, rel);
    try {
      if (fs.statSync(abs).isFile()) h.update(fs.readFileSync(abs));
    } catch {
      /* directory or deleted */
    }
  }
  return { hash: h.digest("hex"), count: status.split("\n").filter(Boolean).length };
}

export async function runSelfTest({ log, flags }) {
  const results = [];
  const rec = (name, pass, detail = "") => {
    results.push({ name, pass, detail });
    log(`  ${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const root = path.join(aoHome(), "scratch", `selftest-${stamp}`);
  fs.mkdirSync(root, { recursive: true });
  log(`self-test workspace: ${root}\n`);

  /* ---- real-environment checks (parent) ------------------------------------------- */
  log("REAL ENVIRONMENT");
  const { loadConfig } = await import("./lib/config.mjs");
  const canvas = await import("./canvas/canvas.mjs");
  const cfg = loadConfig();

  const dk = await import("./lib/docker.mjs");
  let st = await canvas.status();
  if (!st.healthy && !dk.isDocker(cfg)) {
    log("  (Canvas not running — starting it)");
    await canvas.start({ onProgress: log });
    st = await canvas.status();
  }
  if (dk.isDocker(cfg)) {
    const audit = dk.auditContainer(cfg);
    const bad = audit.filter((c) => !c.ok);
    rec("sandbox container hardened (read-only root, no caps, no host mounts, no docker.sock, limits)", bad.length === 0, bad.length ? bad.map((c) => c.name).join(", ") : `${audit.length} checks`);
    rec("agents cannot run unsandboxed (requireSandbox)", cfg.orch.sandbox.requireSandbox === true && cfg.orch.sandbox.mode === "docker", `mode=${cfg.orch.sandbox.mode} requireSandbox=${cfg.orch.sandbox.requireSandbox}`);
  }
  rec("Agent Canvas up (control UI; not on the sandboxed execution path)", st.healthy, `v${st.version} ${st.url}`);
  const b = await canvas.verifyBinding();
  rec("Agent Canvas localhost-only", b.ok, b.ok ? `${b.listeners.length} listeners on 127.0.0.1; unreachable from ${b.lanIps.length} LAN/virtual adapters` : `exposed: ${JSON.stringify(b.exposed.concat(b.reachableOnLan))}`);
  const unauth = await new Promise((res) => {
    import("node:http").then(({ default: http }) => {
      http.get({ host: "127.0.0.1", port: 8000, path: "/api/conversations/search?limit=1" }, (r) => { r.resume(); res(r.statusCode); }).on("error", () => res(0));
    });
  });
  rec("API key enforced (unauthenticated request rejected)", unauth === 401 || unauth === 403, `HTTP ${unauth}`);

  // providers
  const { runRole, healthReport } = await import("./lib/dispatch.mjs");
  const { disposeConversations, providerStatus } = await import("./lib/providers.mjs");
  const health = healthReport(cfg);
  for (const name of ["claude", "codex", "gemini"]) {
    const scratch = path.join(aoHome(), "scratch", "acp-smoke");
    fs.mkdirSync(scratch, { recursive: true });
    const one = { ...cfg, orch: { ...cfg.orch, roles: { ...cfg.orch.roles, smoke: { providers: [name], mode: "read" } } } };
    const token = `${name.toUpperCase()}_OK`;
    const t0 = Date.now();
    const r = await runRole(one, "smoke", { cwd: scratch, prompt: `Return exactly ${token} and nothing else. Do not use any tools.`, timeoutMs: 180_000, tag: { smoke: name } });
    const clean = (r.text ?? "").replace(/Warning:[^\n]*\n*/g, "").trim();
    rec(`${name} usable (${token})`, r.ok && clean.includes(token), `${r.transport ?? "-"} ${Math.round((Date.now() - t0) / 1000)}s${r.ok ? "" : " " + (r.error ?? "").slice(0, 120)}`);
  }
  await disposeConversations();

  // routing policy as configured + the pinned model identifiers really exist on this account
  const { validateRouting } = await import("./lib/router.mjs");
  const { agyModels, pinnedModel } = await import("./lib/providers.mjs");
  const rv = validateRouting(cfg);
  rec("routing policy audit: Lead = Claude, Gemini first for planning/review/spec, Codex never the default, Gemini/Codex ×2 → Claude", rv.every((x) => x.ok), rv.every((x) => x.ok) ? `${rv.length} checks` : rv.filter((x) => !x.ok).map((x) => x.name).join("; "));
  const pins = [pinnedModel(cfg, "gemini", "standard"), pinnedModel(cfg, "gemini", "light")];
  const offered = new Set(agyModels());
  rec("pinned Gemini 3.8 model IDs are real identifiers offered by this Antigravity account", pins.every((m) => m && offered.has(m)), `${pins.join(" + ")}`);
  rec("Claude and Codex model pins are explicit", !!pinnedModel(cfg, "claude") && !!pinnedModel(cfg, "codex"), `claude ${pinnedModel(cfg, "claude")} · codex ${pinnedModel(cfg, "codex")}`);

  // real repo visible through Canvas + isolation of the developer checkout
  const { ensureIntegration, ensureSlot, prepareSlot, releaseSlot, resolveBase } = await import("./lib/worktrees.mjs");
  const before = fingerprint(cfg.repo);
  resolveBase(cfg);
  ensureIntegration(cfg);
  const slot = ensureSlot(cfg, 1);
  prepareSlot(cfg, slot, { id: "selftest-visibility" });
  let vname = null;
  for (const cand of ["claude", "codex"]) if (providerStatus(cfg, cand).available) { vname = cand; break; }
  if (!vname) rec("KPSS repo visible to an agent inside the sandbox slot", false, "no provider is logged in inside the sandbox yet (npm run agents:sandbox:login -- claude|codex)");
  else {
    const probe = { ...cfg, orch: { ...cfg.orch, roles: { ...cfg.orch.roles, smoke: { providers: [vname], mode: "read" } } } };
    const vr = await runRole(probe, "smoke", { cwd: slot, prompt: "Read package.json in the current directory and reply with exactly the value of its top-level \"name\" field, nothing else.", timeoutMs: 180_000, tag: { smoke: "repo-visibility" } });
    await disposeConversations();
    rec("KPSS repo visible to an agent inside the sandbox slot", vr.ok && /kpss-os/i.test(vr.text ?? ""), `${vname} answered: ${(vr.text ?? vr.error ?? "").trim().slice(0, 60)}`);
  }
  releaseSlot(cfg, slot);
  const after = fingerprint(cfg.repo);
  rec("developer checkout untouched (agent isolation)", before.hash === after.hash, `${before.count} uncommitted changes before and after, identical content hash`);

  /* ---- child: isolated scenarios -------------------------------------------------- */
  const runChild = (script, label, tag) =>
    new Promise((resolve) => {
      log(`\n${label} (throw-away repo, own queue/state/worktrees)`);
      const runtime = path.join(root, `runtime-${tag}`);
      fs.mkdirSync(runtime, { recursive: true });
      const child = spawn(process.execPath, [path.join(HERE, script), ...(flags.real ? ["--real"] : [])], {
        env: { ...process.env, AO_RUNTIME_DIR: runtime, AO_SELFTEST_ROOT: path.join(root, tag), AO_WORKTREE_ROOT: path.join(root, `wt-${tag}`) },
        stdio: ["ignore", "pipe", "pipe"],
      });
      fs.mkdirSync(path.join(root, tag), { recursive: true });
      let buf = "";
      child.stdout.on("data", (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (line.startsWith("@@RESULT ")) {
            const r = JSON.parse(line.slice(9));
            rec(r.name, r.pass, r.detail);
          } else if (line.trim()) log(`    · ${line.slice(0, 220)}`);
        }
      });
      child.stderr.on("data", (d) => log(`    ! ${String(d).trim().slice(0, 300)}`));
      child.on("close", resolve);
    });
  const code = await runChild("selftest-child.mjs", "ISOLATED SCENARIOS", "core");
  if (code !== 0) rec("scenario process exit", false, `child exited ${code}`);
  const code2 = await runChild("selftest-routing.mjs", "LEAD ENGINEER + MODEL ROUTER SCENARIOS", "routing");
  if (code2 !== 0) rec("routing scenario process exit", false, `child exited ${code2}`);
  const code3 = await runChild("selftest-supervisor.mjs", "CONTINUOUS SUPERVISOR SCENARIOS", "supervisor");
  if (code3 !== 0) rec("supervisor scenario process exit", false, `child exited ${code3}`);
  const code4 = await runChild("selftest-manager.mjs", "CLAUDE MANAGER + BUDGET/LIMIT GOVERNOR SCENARIOS", "manager");
  if (code4 !== 0) rec("manager scenario process exit", false, `child exited ${code4}`);

  const passed = results.filter((r) => r.pass).length;
  log(`\nSELF-TEST: ${passed}/${results.length} PASS`);
  const ok = passed === results.length;
  fs.writeFileSync(path.join(root, "result.json"), JSON.stringify({ at: new Date().toISOString(), passed, total: results.length, results }, null, 2));
  // durable marker consulted by `agents:status` / the final report
  const { dirs } = await import("./lib/paths.mjs");
  const { writeJsonAtomic } = await import("./lib/store.mjs");
  writeJsonAtomic(path.join(dirs.state, "selftest.json"), { at: new Date().toISOString(), passed, total: results.length, real: !!flags.real, ok, failed: results.filter((r) => !r.pass).map((r) => r.name) });
  return ok;
}
