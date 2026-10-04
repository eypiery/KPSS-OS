// Quality-gate runner. Gates are declared in config/quality-gates.json (real repo scripts only).
// Fail-fast, hermetic (scrubbed env), logs per gate, and never "fixes" anything by itself.
import fs from "node:fs";
import path from "node:path";
import { run } from "./proc.mjs";
import { agentEnv } from "./env.mjs";
import { matchesAny } from "./glob.mjs";
import { ensureDir } from "./store.mjs";
import { minutes } from "./config.mjs";

const LINTABLE = ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.mjs", "**/*.cjs"];

/** npm/npx are .cmd shims on Windows; run their JS entry with node directly (no shell, no quoting issues). */
export function nodeTool(name) {
  const dir = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin");
  const file = path.join(dir, name === "npm" ? "npm-cli.js" : "npx-cli.js");
  if (!fs.existsSync(file)) throw new Error(`cannot locate ${name} entry at ${file}`);
  return file;
}

function resolveCommand(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "npm" || cmd === "npx") return { file: process.execPath, args: [nodeTool(cmd), ...rest] };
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
    const argv = expand(gate.run, { changed, baseSha, lintExcluding: gate.when?.excluding ?? [] });
    if (!argv) {
      results.push({ id, skipped: true, reason: "nothing to lint" });
      continue;
    }
    const { file, args } = resolveCommand(argv);
    const logFile = path.join(logDir, `gate-${id}.log`);
    fs.rmSync(logFile, { force: true });
    onGate(id, "start");
    const r = await run(file, args, {
      cwd,
      env: agentEnv({ AO_GATE: id }),
      timeoutMs: minutes(gate.timeoutMinutes ?? 20),
      logFile,
    });
    const ok = r.code === 0 && !r.timedOut;
    const tail = `${r.stdout}\n${r.stderr}`.trim().split("\n").slice(-60).join("\n").slice(-6000);
    const res = { id, ok, code: r.code, timedOut: r.timedOut, durationMs: r.durationMs, logFile, command: argv.join(" ").slice(0, 400), tail: ok ? "" : tail };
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
