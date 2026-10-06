// The control plane's ENTIRE command surface, fixed at compile time. Each action runs exactly one existing,
// official orchestrator CLI entrypoint through npm, in the control checkout, with fixed arguments:
//
//   continue → npm run agents:continue      stop → npm run agents:stop      status → npm run agents:status
//
// Before anything runs, the control checkout's package.json must map each script to the orchestrator's canonical
// command line VERBATIM, with no pre/post hook. A tampered or missing script disables control instead of running
// something else. Nothing from a request ever reaches the command line, the working directory or the environment.
import fs from "node:fs";
import path from "node:path";
import type { ControlAction } from "../../shared/control";
import { PathRejected, realInside } from "../safe-path";

export const CANONICAL: Readonly<Record<ControlAction, { readonly script: string; readonly command: string }>> = Object.freeze({
  continue: Object.freeze({ script: "agents:continue", command: "node .agent-orchestration/scripts/ao.mjs continue" }),
  stop: Object.freeze({ script: "agents:stop", command: "node .agent-orchestration/scripts/ao.mjs stop" }),
  status: Object.freeze({ script: "agents:status", command: "node .agent-orchestration/scripts/ao.mjs status" }),
});

export const displayCommand = (a: ControlAction) => `npm run ${CANONICAL[a].script}`;

export interface Invocation {
  readonly action: ControlAction;
  readonly file: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly display: string;
}

export interface Verification {
  ok: boolean;
  problems: string[];
}

/**
 * Proves `<controlRoot>/package.json` carries the three canonical scripts unchanged and that the orchestrator CLI
 * they call exists. Reads exactly two fixed paths inside the control root.
 */
export function verifyControlRoot(controlRoot: string): Verification {
  const problems: string[] = [];
  let pkgFile: string | null = null;
  try {
    pkgFile = realInside(controlRoot, "package.json");
    if (!realInside(controlRoot, ".agent-orchestration", "scripts", "ao.mjs")) problems.push(".agent-orchestration/scripts/ao.mjs is missing");
  } catch (e) {
    if (!(e instanceof PathRejected)) throw e;
    problems.push(`control root refused: ${e.message}`);
  }
  if (!pkgFile) return { ok: false, problems: [...problems, "package.json is missing in the control checkout"] };
  let scripts: Record<string, unknown> = {};
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as { scripts?: Record<string, unknown> };
    scripts = pkg.scripts ?? {};
  } catch {
    return { ok: false, problems: [...problems, "package.json is not valid JSON"] };
  }
  for (const { script, command } of Object.values(CANONICAL)) {
    if (scripts[script] !== command) problems.push(`package.json › scripts["${script}"] is ${scripts[script] === undefined ? "missing" : "not the canonical command"} (expected "${command}")`);
    for (const hook of [`pre${script}`, `post${script}`]) if (hook in scripts) problems.push(`package.json defines a "${hook}" hook — refusing to run anything around the canonical script`);
  }
  return { ok: problems.length === 0, problems };
}

/** npm's own CLI script, so npm is started as `node npm-cli.js` (no shell, no .cmd shim on Windows). */
export function resolveNpmCli(env: NodeJS.ProcessEnv = process.env, execPath = process.execPath): string | null {
  const candidates = [
    env.npm_execpath && /npm-cli\.js$/i.test(env.npm_execpath) ? env.npm_execpath : null,
    path.join(path.dirname(execPath), "node_modules", "npm", "bin", "npm-cli.js"),
    path.join(path.dirname(execPath), "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ].filter((c): c is string => !!c);
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

/**
 * The child's environment: the office's own environment (the same one the owner's terminal would give the CLI)
 * minus npm's per-invocation variables. Those must go: `npm --prefix tools/agent-office run …` exports
 * npm_config_prefix=tools/agent-office, which would make a nested `npm run` resolve the OFFICE's package.json.
 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!/^npm_/i.test(k) && k.toUpperCase() !== "INIT_CWD") out[k] = v;
  return out;
}

export function buildInvocation(action: ControlAction, ctx: { controlRoot: string; npmCli: string; execPath?: string; env?: NodeJS.ProcessEnv }): Invocation {
  const { script } = CANONICAL[action];
  return Object.freeze({
    action,
    file: ctx.execPath ?? process.execPath,
    args: Object.freeze([ctx.npmCli, "run", script]),
    cwd: ctx.controlRoot,
    env: childEnv(ctx.env ?? process.env),
    display: displayCommand(action),
  });
}
