// Builds the control plane for a data source. Local: the canonical CLIs of the control checkout (the directory
// that holds `.agent-orchestration`), only after their scripts are verified. Demo: the demo story's own hooks;
// nothing is ever executed and every result is labelled DEMO.
import path from "node:path";
import type { ControlAction } from "../../shared/control";
import type { DemoAdapter } from "../adapters/demo";
import { AuditLog } from "./audit";
import { buildInvocation, displayCommand, resolveNpmCli, verifyControlRoot, type Invocation } from "./commands";
import { ControlPlane } from "./plane";
import { spawnRunner, type CommandRunner } from "./runner";
import type { Snapshot } from "../../shared/snapshot";

export function localControlPlane(opts: {
  orchestrationRoot: string;
  getSnapshot: () => Snapshot;
  onFinished?: (a: ControlAction) => void;
  auditFile: string | null;
  runner?: CommandRunner;
  env?: NodeJS.ProcessEnv;
  execPath?: string;
  now?: () => number;
}): ControlPlane {
  const controlRoot = path.dirname(path.resolve(opts.orchestrationRoot));
  const v = verifyControlRoot(controlRoot);
  const npmCli = resolveNpmCli(opts.env ?? process.env, opts.execPath ?? process.execPath);
  const problems = [...v.problems, ...(npmCli ? [] : ["npm's CLI (npm-cli.js) was not found next to this Node.js"])];
  return new ControlPlane({
    mode: "local",
    unavailableReason: problems.length ? `control disabled: ${problems.join("; ")}` : null,
    getSnapshot: opts.getSnapshot,
    invocation: (a) => buildInvocation(a, { controlRoot, npmCli: npmCli ?? "", execPath: opts.execPath, env: opts.env }),
    runner: opts.runner ?? spawnRunner,
    audit: new AuditLog({ file: opts.auditFile, demo: false, now: opts.now }),
    now: opts.now,
    onFinished: opts.onFinished,
  });
}

export function demoControlPlane(demo: DemoAdapter, opts: { now?: () => number } = {}): ControlPlane {
  const invocation = (a: ControlAction): Invocation => Object.freeze({ action: a, file: "(demo)", args: Object.freeze([]), cwd: "(demo)", env: {}, display: `${displayCommand(a)} (DEMO — not executed)` });
  const runner: CommandRunner = (inv) => (inv.action === "continue" ? demo.demoContinue() : inv.action === "stop" ? demo.demoStop() : demo.demoStatus());
  return new ControlPlane({ mode: "demo", unavailableReason: null, getSnapshot: () => demo.getSnapshot(), invocation, runner, audit: new AuditLog({ file: null, demo: true, now: opts.now }), now: opts.now });
}
