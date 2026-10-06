// Runs ONE prepared invocation and reports how it ended. No shell, no stdin, bounded output, and no kill: the
// canonical CLIs bound themselves (`agents:stop` waits at most 15 min, `agents:continue` 30 s for the supervisor to
// report), and a hard kill is exactly what the orchestrator's graceful-stop semantics exist to avoid.
import { spawn } from "node:child_process";
import type { ControlAction, ControlOutcome } from "../../shared/control";
import { redactString } from "../../shared/redact";
import type { Invocation } from "./commands";

export interface RunResult {
  exitCode: number | null;
  output: string;
}

export type CommandRunner = (inv: Invocation) => Promise<RunResult>;

export const OUTPUT_LIMIT = 32_000;
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

export function cleanOutput(raw: string, limit = OUTPUT_LIMIT): string {
  const text = redactString(raw.replace(ANSI, "").replace(/\r\n?/g, "\n"));
  return text.length > limit ? `…\n${text.slice(text.length - limit)}` : text;
}

export const spawnRunner: CommandRunner = (inv) =>
  new Promise((resolve) => {
    let out = "";
    const keep = (chunk: Buffer) => {
      out = (out + chunk.toString("utf8")).slice(-OUTPUT_LIMIT * 2);
    };
    let child;
    try {
      child = spawn(inv.file, [...inv.args], { cwd: inv.cwd, env: inv.env, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      resolve({ exitCode: null, output: `could not start ${inv.display}: ${(e as Error).message}` });
      return;
    }
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    child.on("error", (e) => resolve({ exitCode: null, output: cleanOutput(`${out}\ncould not start ${inv.display}: ${e.message}`) }));
    child.on("close", (code) => resolve({ exitCode: code, output: cleanOutput(out) }));
  });

/** Reads what the canonical CLI said happened. Only phrases ao.mjs really prints are recognised. */
export function parseOutcome(action: ControlAction, r: RunResult): ControlOutcome {
  const o = r.output;
  if (action === "stop") {
    if (/SAFE FOR HUMAN TAKEOVER/.test(o)) return "SAFE_FOR_HUMAN_TAKEOVER";
    if (/NOT YET SAFE/.test(o)) return "NOT_YET_SAFE";
    if (/still winding down/.test(o)) return "STILL_WINDING_DOWN";
  }
  if (action === "continue") {
    if (/a supervisor is already running/.test(o)) return "SUPERVISOR_ALREADY_RUNNING";
    if (/supervisor running in the background/.test(o)) return "SUPERVISOR_STARTED";
    if (/supervisor did not report/.test(o)) return "SUPERVISOR_DID_NOT_REPORT";
    if (/^ERROR: /m.test(o)) return "REFUSED_BY_ORCHESTRATOR";
  }
  if (action === "status" && r.exitCode === 0) return "STATUS_REPORTED";
  return "EXITED";
}
