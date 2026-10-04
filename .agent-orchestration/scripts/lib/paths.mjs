// Path resolution. The orchestration root is the directory that CONTAINS `.agent-orchestration/`
// of the checkout the script runs from (the control worktree). Runtime state (queue/state/locks/
// reports/logs) lives inside it but is git-ignored; config/agents/schemas/scripts are versioned.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./proc.mjs";

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const AO_DIR = path.resolve(SCRIPTS, "..");          // .agent-orchestration
export const CONTROL_ROOT = path.resolve(AO_DIR, "..");      // checkout that holds the orchestration code

// AO_RUNTIME_DIR relocates ALL runtime state (state/queue/reports/logs/locks). The self-test uses
// it so that it can never touch the real queue.
const RUNTIME = process.env.AO_RUNTIME_DIR ? path.resolve(process.env.AO_RUNTIME_DIR) : AO_DIR;

export const dirs = {
  config: path.join(AO_DIR, "config"),
  agents: path.join(AO_DIR, "agents"),
  schemas: path.join(AO_DIR, "schemas"),
  state: process.env.AO_STATE_DIR || path.join(RUNTIME, "state"),
  queue: path.join(RUNTIME, "queue"),
  reports: path.join(RUNTIME, "reports"),
  logs: path.join(RUNTIME, "logs"),
  locks: path.join(RUNTIME, "locks"),
};

/** The shared git dir of the repository (same for every worktree). */
export function gitCommonDir(cwd = CONTROL_ROOT) {
  const out = git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).stdout;
  return path.resolve(out);
}

/** Repository root of the MAIN checkout (where the developer works), derived from the git common dir. */
export function mainCheckout(cwd = CONTROL_ROOT) {
  return path.dirname(gitCommonDir(cwd));
}

export const rel = (p, base = CONTROL_ROOT) => path.relative(base, p).split(path.sep).join("/");
