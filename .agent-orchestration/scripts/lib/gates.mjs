// Quality-gate runner. Gates are declared in config/quality-gates.json (real repo scripts only).
// Fail-fast, hermetic (scrubbed env), logs per gate, and never "fixes" anything by itself.
import fs from "node:fs";
import path from "node:path";
import { run, isRemotePath } from "./proc.mjs";
import { sanitizeSlot } from "./docker.mjs";
import { slotJoin } from "./slotfs.mjs";
import { agentEnv } from "./env.mjs";
import { matchesAny } from "./glob.mjs";
import { ensureDir } from "./store.mjs";
import { minutes } from "./config.mjs";

const LINTABLE = ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.mjs", "**/*.cjs"];

/** npm/npx are .cmd shims on Windows; run their JS entry with node directly (no shell, no quoting issues). */
export function nodeTool(name) {
  const entry = name === "npm" ? "npm-cli.js" : "npx-cli.js";
  const bin = path.dirname(process.execPath);
  // Windows: <node dir>/node_modules/npm · POSIX installs: <prefix>/lib/node_modules/npm
  const candidates = [path.join(bin, "node_modules", "npm", "bin", entry), path.join(bin, "..", "lib", "node_modules", "npm", "bin", entry)];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) throw new Error(`cannot locate ${name} entry at ${candidates.join(" or ")}`);
  return file;
}

function resolveCommand(argv, remote) {
  const [cmd, ...rest] = argv;
  // inside the sandbox container npm/npx are on PATH; on the host they are .cmd shims, so run their JS entry via node
  if (!remote && (cmd === "npm" || cmd === "npx")) return { file: process.execPath, args: [nodeTool(cmd), ...rest] };
  return { file: cmd, args: rest };
}

function applies(gate, changed) {
  if (!gate.when) return true;
  const any = gate.when.anyChanged;
  if (!any) return true;
  const excl = gate.when.excluding ?? [];
  return changed.some((p) => matchesAny(any, p) && !matchesAny(excl, p));
}

function expand(argv, ctx) {
  const out = [];
  for (const a of argv) {
    if (a === "{changedLintable}") {
      const files = ctx.changed.filter((p) => matchesAny(LINTABLE, p) && !matchesAny(ctx.lintExcluding, p));
      if (!files.length) return null;
      out.push(...files);
    } else if (a === "{baseRef}") out.push(ctx.baseSha);
    else out.push(a);
  }
  return out;
}

/**
 * @param ids      gate ids in order
 * @param changed  existing (non-deleted) changed paths, used for `when` and {changedLintable}
 * @returns {{ok:boolean, results:object[], failed?:object}}
 */
export async function runGates(cfg, { cwd, ids, changed, baseSha, logDir, onGate = () => {} }) {
  ensureDir(logDir);
  const results = [];
  for (const id of ids) {
    const gate = cfg.gates.gates[id];
    if (!gate) throw new Error(`unknown quality gate "${id}"`);
    if (!applies(gate, changed)) {
      results.push({ id, skipped: true, reason: "no matching changed files" });
      continue;
    }
    if (gate.external) {
      results.push({ id, skipped: true, external: true, reason: "EXTERNAL_GATE — " + gate.external });
      continue;
    }
    const remote = isRemotePath(cwd);
    if (remote && gate.hostDockerOnly) {
      results.push({ id, skipped: true, external: true, reason: "needs the host Docker daemon (Testcontainers) — EXTERNAL_GATE, run it manually on the developer machine" });
      continue;
    }
    const argv = expand(remote && gate.runLinux ? gate.runLinux : gate.run, { changed, baseSha, lintExcluding: gate.when?.excluding ?? [] });
    if (!argv) {
      results.push({ id, skipped: true, reason: "nothing to lint" });
      continue;
    }
    const { file, args } = resolveCommand(argv, remote);
    const logFile = path.join(logDir, `gate-${id}.log`);
    fs.rmSync(logFile, { force: true });
    onGate(id, "start");
    let r;
    try {
      r = await run(file, args, {
        cwd: gate.cwd ? slotJoin(cwd, gate.cwd) : cwd,
        env: remote ? undefined : agentEnv({ AO_GATE: id }),
        remoteEnv: { CI: "1", AO_GATE: id, FORCE_COLOR: "0", ...Object.fromEntries(Object.entries(gate.env ?? {}).filter(([k]) => !k.startsWith("$"))) },
        timeoutMs: minutes(gate.timeoutMinutes ?? 20),
        logFile,
      });
    } finally {
      if (remote) sanitizeSlot(cwd); // agent-authored code just ran here: never trust the repo config afterwards
    }
    const ok = r.code === 0 && !r.timedOut;
    const tail = `${r.stdout}\n${r.stderr}`.trim().split("\n").slice(-60).join("\n").slice(-6000);
    const res = { id, ok, code: r.code, timedOut: r.timedOut, durationMs: r.durationMs, logFile, command: argv.join(" ").slice(0, 400), tail: ok ? "" : tail };
    const ext = /^AO_EXTERNAL_TESTS: (.+)$/m.exec(`${r.stdout}`);
    if (ext) res.externalTests = ext[1].split(",").map((s) => s.trim()).filter(Boolean);
    results.push(res);
    onGate(id, ok ? "pass" : "fail");
    if (!ok) return { ok: false, results, failed: res };
  }
  return { ok: true, results };
}

export function profileGateIds(cfg, task, level = "task") {
  const profile = cfg.gates.profiles[task.gateProfile ?? "code"];
  if (!profile) throw new Error(`unknown gate profile "${task.gateProfile}"`);
  return profile[level] ?? [];
}

export function levelGateIds(cfg, level) {
  return Object.entries(cfg.gates.gates)
    .filter(([, g]) => g.level === level)
    .map(([id]) => id);
}

export function formatGateFailure(failed) {
  return `Quality gate "${failed.id}" FAILED (exit ${failed.code}${failed.timedOut ? ", timed out" : ""}).\nCommand: ${failed.command}\nLast output:\n${failed.tail}`;
}
