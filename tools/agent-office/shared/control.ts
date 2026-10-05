// Control-plane contract. Kept apart from the canonical orchestrator events (events.ts) on purpose: what the
// dashboard asks for is audited here and is never written into, or mixed with, the orchestrator's own stream.
import { z } from "zod";

/** The complete, compile-time list of things the dashboard may ask for. There is no generic command. */
export const CONTROL_ACTIONS = ["continue", "stop", "status"] as const;
export const ControlActionSchema = z.enum(CONTROL_ACTIONS);
export type ControlAction = z.infer<typeof ControlActionSchema>;

/** Request bodies. Strict: an unknown key (a path, a command, an argument) is a 400, not ignored. */
export const ControlBodySchemas = {
  continue: z.strictObject({ confirm: z.literal(true), acknowledgeBlocker: z.literal(true).optional() }),
  stop: z.strictObject({ confirm: z.literal(true) }),
  status: z.strictObject({}),
} as const satisfies Record<ControlAction, z.ZodType>;

export const REJECT_CODES = [
  "CONTROL_UNAVAILABLE",
  "BAD_REQUEST",
  "ALREADY_RUNNING",
  "ALREADY_STARTING",
  "CONTINUE_IN_PROGRESS",
  "STOP_ALREADY_REQUESTED",
  "NOTHING_TO_STOP",
  "STATUS_ALREADY_RUNNING",
  "TOO_SOON",
  "SOURCE_OFFLINE",
  "TASKS_BLOCKED",
  "POLICY_DISABLED",
  "BLOCKER_NOT_ACKNOWLEDGED",
] as const;
export type RejectCode = (typeof REJECT_CODES)[number];

/** Human-readable headline per rejection, e.g. "ALREADY RUNNING". */
export const REJECT_HEADLINES: Record<RejectCode, string> = {
  CONTROL_UNAVAILABLE: "CONTROL UNAVAILABLE",
  BAD_REQUEST: "BAD REQUEST",
  ALREADY_RUNNING: "ALREADY RUNNING",
  ALREADY_STARTING: "ALREADY STARTING",
  CONTINUE_IN_PROGRESS: "CONTINUE IN PROGRESS",
  STOP_ALREADY_REQUESTED: "STOP ALREADY REQUESTED",
  NOTHING_TO_STOP: "NOTHING TO STOP",
  STATUS_ALREADY_RUNNING: "STATUS ALREADY RUNNING",
  TOO_SOON: "TOO SOON",
  SOURCE_OFFLINE: "SOURCE OFFLINE",
  TASKS_BLOCKED: "TASKS BLOCKED",
  POLICY_DISABLED: "CONTINUOUS MODE DISABLED",
  BLOCKER_NOT_ACKNOWLEDGED: "BLOCKER NOT ACKNOWLEDGED",
};

const PHASES = ["REQUESTED", "ACCEPTED", "REJECTED", "COMPLETED", "FAILED"] as const;
export const CONTROL_EVENT_TYPES = CONTROL_ACTIONS.flatMap((a) => PHASES.map((p) => `CONTROL_${a.toUpperCase()}_${p}`)) as `CONTROL_${Uppercase<ControlAction>}_${(typeof PHASES)[number]}`[];
export const ControlEventTypeSchema = z.enum(CONTROL_EVENT_TYPES as [string, ...string[]]);

export function controlEventType(action: ControlAction, phase: (typeof PHASES)[number]): string {
  return `CONTROL_${action.toUpperCase()}_${phase}`;
}

const iso = z.iso.datetime({ offset: true });

/** One entry of the dashboard's own audit log (category CONTROL in the timeline). */
export const ControlAuditEventSchema = z.object({
  id: z.string().min(1).max(64),
  timestamp: iso,
  event: ControlEventTypeSchema,
  action: ControlActionSchema,
  code: z.string().max(64).nullable(),
  message: z.string().max(600).nullable(),
  demo: z.boolean(),
});
export type ControlAuditEvent = z.infer<typeof ControlAuditEventSchema>;

/** Outcome words parsed from the canonical CLI output (never invented). */
export const CONTROL_OUTCOMES = [
  "SAFE_FOR_HUMAN_TAKEOVER",
  "NOT_YET_SAFE",
  "STILL_WINDING_DOWN",
  "SUPERVISOR_STARTED",
  "SUPERVISOR_ALREADY_RUNNING",
  "SUPERVISOR_DID_NOT_REPORT",
  "REFUSED_BY_ORCHESTRATOR",
  "STATUS_REPORTED",
  "EXITED",
] as const;
export type ControlOutcome = (typeof CONTROL_OUTCOMES)[number];

export const ControlResultSchema = z.object({
  action: ControlActionSchema,
  startedAt: iso,
  finishedAt: iso.nullable(),
  exitCode: z.number().int().nullable(),
  outcome: z.enum(CONTROL_OUTCOMES).nullable(),
  /** Redacted tail of what the CLI printed (bounded). */
  output: z.string().max(40_000),
  demo: z.boolean(),
});
export type ControlResult = z.infer<typeof ControlResultSchema>;

export const ActionAvailabilitySchema = z.object({ enabled: z.boolean(), code: z.string().nullable(), reason: z.string().nullable() });
export type ActionAvailability = z.infer<typeof ActionAvailabilitySchema>;

export const ControlStateSchema = z.object({
  mode: z.enum(["demo", "local", "off"]),
  available: z.boolean(),
  reason: z.string().nullable(),
  /** The canonical CLI each action runs, for display ("npm run agents:continue"). */
  commands: z.object({ continue: z.string(), stop: z.string(), status: z.string() }),
  actions: z.object({ continue: ActionAvailabilitySchema, stop: ActionAvailabilitySchema, status: ActionAvailabilitySchema }),
  inFlight: z.object({ continue: iso.nullable(), stop: iso.nullable(), status: iso.nullable() }),
  last: z.object({ continue: ControlResultSchema.nullable(), stop: ControlResultSchema.nullable(), status: ControlResultSchema.nullable() }),
  audit: z.array(ControlAuditEventSchema).max(200),
});
export type ControlState = z.infer<typeof ControlStateSchema>;

/** Response of a POST /api/control/<action>. */
export const ControlResponseSchema = z.object({
  accepted: z.boolean(),
  action: ControlActionSchema,
  code: z.string().nullable(),
  headline: z.string(),
  message: z.string().nullable(),
});
export type ControlResponse = z.infer<typeof ControlResponseSchema>;

export const CONTROL_HEADER_TOKEN = "x-agent-office-token";
