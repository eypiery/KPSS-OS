// The control plane: decides whether a CONTINUE / GRACEFUL STOP / STATUS request may run right now, runs at most
// one of each at a time, and audits every request. It never decides anything the orchestrator decides — it only
// declines to bother the orchestrator when the answer is already known (it is running; a stop is under way; the
// owner switched continuous mode off), and otherwise hands over to the canonical CLI, whose own guards still apply.
import {
  CONTROL_ACTIONS,
  ControlBodySchemas,
  REJECT_HEADLINES,
  type ActionAvailability,
  type ControlAction,
  type ControlResponse,
  type ControlResult,
  type ControlState,
  type RejectCode,
} from "../../shared/control";
import type { Snapshot } from "../../shared/snapshot";
import { AuditLog } from "./audit";
import { displayCommand, type Invocation } from "./commands";
import { cleanOutput, parseOutcome, type CommandRunner } from "./runner";

/** After the CLI said the supervisor started, the snapshot needs a poll or two to show it; no second start meanwhile. */
export const CONTINUE_SETTLE_MS = 45_000;
export const STATUS_MIN_INTERVAL_MS = 3_000;

export interface ControlPlaneOptions {
  mode: "local" | "demo";
  /** Why control is unavailable (canonical scripts not verified, npm not found, …); null = available. */
  unavailableReason: string | null;
  getSnapshot: () => Snapshot;
  invocation: (a: ControlAction) => Invocation;
  runner: CommandRunner;
  audit: AuditLog;
  now?: () => number;
  /** Called after an action finished (the bridge re-reads the source at once). */
  onFinished?: (a: ControlAction) => void;
}

type Rejection = { code: RejectCode; reason: string };
const reject = (code: RejectCode, reason: string): Rejection => ({ code, reason });

export class ControlPlane {
  private readonly inFlight: Record<ControlAction, number | null> = { continue: null, stop: null, status: null };
  private readonly last: Record<ControlAction, ControlResult | null> = { continue: null, stop: null, status: null };
  private readonly listeners = new Set<() => void>();
  private lastStatusStart = 0;

  constructor(private readonly opts: ControlPlaneOptions) {}

  private now(): number {
    return this.opts.now?.() ?? Date.now();
  }

  get available(): boolean {
    return this.opts.unavailableReason === null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        /* one broken subscriber never blocks the others */
      }
    }
  }

  /** Why `action` may not run now, or null when it may. Pure function of the snapshot and the plane's own state. */
  rejection(action: ControlAction, s: Snapshot = this.opts.getSnapshot()): Rejection | null {
    if (!this.available) return reject("CONTROL_UNAVAILABLE", this.opts.unavailableReason!);
    const st = s.supervisor.status;
    const stopping = this.inFlight.stop !== null || !!s.supervisor.stopRequested;
    switch (action) {
      case "continue": {
        if (this.inFlight.continue !== null) return reject("CONTINUE_IN_PROGRESS", "A CONTINUE request is already running.");
        if (stopping) return reject("STOP_ALREADY_REQUESTED", "A graceful stop is under way; continue once it has finished.");
        if (s.source.state === "OFFLINE") return reject("SOURCE_OFFLINE", "The orchestration source cannot be read.");
        if (st === "RUNNING" || st === "STARTING") return reject("ALREADY_RUNNING", "The supervisor is already running.");
        const lc = this.last.continue;
        if (lc?.outcome === "SUPERVISOR_STARTED" && lc.finishedAt && this.now() - Date.parse(lc.finishedAt) < CONTINUE_SETTLE_MS) {
          return reject("ALREADY_STARTING", "The supervisor was just started; waiting for it to report.");
        }
        if (s.queue && s.queue.blocked > 0) return reject("TASKS_BLOCKED", `${s.queue.blocked} task(s) are BLOCKED. Decide, then run agents:unblock from the CLI — continuing now would only block again.`);
        if (s.policy?.continuousEnabled === false) return reject("POLICY_DISABLED", "The owner switched continuous mode off (authorization.json › continuous.enabled).");
        return null;
      }
      case "stop": {
        if (stopping) return reject("STOP_ALREADY_REQUESTED", "A graceful stop is already requested.");
        if (this.inFlight.continue !== null) return reject("CONTINUE_IN_PROGRESS", "A CONTINUE request is still starting the supervisor; stop it once it has reported.");
        if (s.source.state === "OFFLINE") return reject("SOURCE_OFFLINE", "The orchestration source cannot be read.");
        // STOPPED with no stoppedAt = the session is still marked RUNNING but its supervisor died: agents:stop then
        // pauses the session (ao.mjs › stop). A session that already stopped has nothing left to stop.
        const crashed = st === "STOPPED" && !s.session.stoppedAt;
        const running = st === "RUNNING" || st === "STARTING" || crashed || !!s.supervisor.runnerAlive;
        if (!running) return reject("NOTHING_TO_STOP", "No supervisor or runner is active.");
        return null;
      }
      case "status": {
        if (this.inFlight.status !== null) return reject("STATUS_ALREADY_RUNNING", "agents:status is already running.");
        if (this.now() - this.lastStatusStart < STATUS_MIN_INTERVAL_MS) return reject("TOO_SOON", "agents:status ran a moment ago.");
        return null;
      }
    }
  }

  availability(action: ControlAction, s: Snapshot): ActionAvailability {
    const r = this.rejection(action, s);
    if (r) return { enabled: false, code: r.code, reason: r.reason };
    // a BLOCKED session may be continued only after the owner confirms the blocker was dealt with
    if (action === "continue" && s.supervisor.status === "BLOCKED") return { enabled: true, code: "BLOCKER_NOT_ACKNOWLEDGED", reason: "The last session is BLOCKED: confirm the blocker was resolved." };
    return { enabled: true, code: null, reason: null };
  }

  state(): ControlState {
    const s = this.opts.getSnapshot();
    const iso = (n: number | null) => (n === null ? null : new Date(n).toISOString());
    const actions = Object.fromEntries(CONTROL_ACTIONS.map((a) => [a, this.availability(a, s)])) as ControlState["actions"];
    return {
      mode: this.opts.mode,
      available: this.available,
      reason: this.opts.unavailableReason,
      commands: { continue: displayCommand("continue"), stop: displayCommand("stop"), status: displayCommand("status") },
      actions,
      inFlight: { continue: iso(this.inFlight.continue), stop: iso(this.inFlight.stop), status: iso(this.inFlight.status) },
      last: { ...this.last },
      audit: this.opts.audit.recent(50),
    };
  }

  /**
   * Handles one request. `body` is the parsed JSON body (unknown shape). Starts the canonical CLI and returns at once;
   * completion is reported through the state (subscribe) and the audit trail.
   */
  request(action: ControlAction, body: unknown): { status: number; response: ControlResponse } {
    const audit = this.opts.audit;
    audit.record(action, "REQUESTED");
    const parsed = ControlBodySchemas[action].safeParse(body);
    if (!parsed.success) return this.refuse(action, reject("BAD_REQUEST", "The request body must be exactly the confirmation object; nothing else is accepted."), 400);
    const r = this.rejection(action);
    if (r) return this.refuse(action, r, r.code === "CONTROL_UNAVAILABLE" ? 503 : r.code === "TOO_SOON" ? 429 : 409);
    if (action === "continue" && this.opts.getSnapshot().supervisor.status === "BLOCKED" && !(parsed.data as { acknowledgeBlocker?: true }).acknowledgeBlocker) {
      return this.refuse(action, reject("BLOCKER_NOT_ACKNOWLEDGED", "The last session is BLOCKED; confirm the blocker was resolved before continuing."), 409);
    }

    const startedAt = this.now();
    this.inFlight[action] = startedAt; // set synchronously: a second request in the same tick sees it
    if (action === "status") this.lastStatusStart = startedAt;
    const inv = this.opts.invocation(action);
    audit.record(action, "ACCEPTED", null, inv.display);
    this.changed();

    void this.opts
      .runner(inv)
      .catch((e: Error) => ({ exitCode: null, output: `runner error: ${e.message}` }))
      .then((raw) => {
        // redacted and bounded here as well: whatever a runner returns, no secret reaches the UI or the audit trail
        const res = { exitCode: raw.exitCode, output: cleanOutput(raw.output) };
        const outcome = parseOutcome(action, res);
        this.last[action] = {
          action,
          startedAt: new Date(startedAt).toISOString(),
          finishedAt: new Date(this.now()).toISOString(),
          exitCode: res.exitCode,
          outcome,
          output: res.output,
          demo: this.opts.mode === "demo",
        };
        this.inFlight[action] = null;
        const ok = res.exitCode === 0 && outcome !== "REFUSED_BY_ORCHESTRATOR" && outcome !== "SUPERVISOR_DID_NOT_REPORT";
        audit.record(action, ok ? "COMPLETED" : "FAILED", outcome, `${inv.display} exited ${res.exitCode ?? "without a code"} (${outcome})`);
        this.opts.onFinished?.(action);
        this.changed();
      });

    return { status: 202, response: { accepted: true, action, code: null, headline: `${action.toUpperCase()} ACCEPTED`, message: `Running ${inv.display}` } };
  }

  private refuse(action: ControlAction, r: Rejection, status: number): { status: number; response: ControlResponse } {
    this.opts.audit.record(action, "REJECTED", r.code, r.reason);
    this.changed();
    return { status, response: { accepted: false, action, code: r.code, headline: REJECT_HEADLINES[r.code], message: r.reason } };
  }
}
