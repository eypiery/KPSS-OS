// Canonical, typed event model. Every adapter (demo or local) emits only these events; the UI never
// sees the orchestrator's raw records. Fields are optional because a real source rarely knows all of them.
import { z } from "zod";

export const PROVIDERS = ["claude", "gemini", "codex"] as const;
export const ProviderIdSchema = z.enum(PROVIDERS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

/** Who emitted an event that is not tied to a provider. */
export const ACTORS = [...PROVIDERS, "system", "supervisor"] as const;
export const ActorSchema = z.enum(ACTORS);
export type Actor = z.infer<typeof ActorSchema>;

/** A worker instance of a provider, as the Budget/Limit Governor names it (runner.json › active[].worker): gemini#2. */
export const WORKER_ID = /^(claude|gemini|codex)#\d{1,2}$/;
export const WorkerIdSchema = z.string().regex(WORKER_ID);
export function workerProvider(id: string): ProviderId | null {
  return WORKER_ID.test(id) ? (id.split("#")[0] as ProviderId) : null;
}
export function workerNumber(id: string): number {
  return WORKER_ID.test(id) ? Number(id.split("#")[1]) : 0;
}

export const ROLES = ["LEAD", "PLANNER", "IMPLEMENTER", "TESTER", "REVIEWER", "SPEC_GUARDIAN", "PROPOSER"] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const EVENT_TYPES = [
  "SUPERVISOR_STARTED",
  /** The supervisor's first heartbeat after a grant (local: its lease appeared); STARTING → RUNNING. */
  "SUPERVISOR_ALIVE",
  "SUPERVISOR_RESUMED",
  "SUPERVISOR_PAUSED",
  "SUPERVISOR_STOPPED",
  "SUPERVISOR_BACKOFF",
  "RUNNER_STARTED",
  "RUNNER_STOPPED",
  "SLICE_DISCOVERY_STARTED",
  "SLICE_PROPOSED",
  "SLICE_AUTHORIZED",
  "LEAD_REVIEW_STARTED",
  "LEAD_ACCEPTED",
  "LEAD_REVISED",
  "LEAD_BLOCKED",
  "PLAN_STARTED",
  "PLAN_APPROVED",
  "PLAN_REJECTED",
  "WORKTREE_CREATED",
  "TASK_QUEUED",
  "AGENT_ASSIGNED",
  "TASK_STARTED",
  "IMPLEMENTATION_STARTED",
  "TEST_STARTED",
  "TEST_PASSED",
  "TEST_FAILED",
  "TASK_FAILED",
  "RETRY",
  "ESCALATION",
  "REVIEW_STARTED",
  "REVIEW_ACCEPTED",
  "REVIEW_BLOCKED",
  "SPEC_REVIEW_STARTED",
  "SPEC_ACCEPTED",
  "SPEC_REJECTED",
  "CHECKPOINT_CREATED",
  "TASK_DONE",
  "COMMIT_CREATED",
  "HANDOFF_CREATED",
  "SLICE_DONE",
  "WAVE_DONE",
  "PROVIDER_CALL",
  "PROVIDER_READY",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_COOLDOWN",
  "QUEUE_STUCK",
  "BLOCKED",
  "GRACEFUL_STOP_STARTED",
  "ROADMAP_CHANGED",
  /** The Budget/Limit Governor holds a ready task back (worker cap, cooldown, internal budget, independence). */
  "GOVERNOR_WAIT",
  "WARNING",
] as const;
export const EventTypeSchema = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventTypeSchema>;

const nullableStr = z.string().max(2000).nullable().optional();
const nullableInt = z.number().int().nonnegative().nullable().optional();

export const OfficeEventSchema = z.object({
  id: z.string().min(1).max(128),
  timestamp: z.iso.datetime({ offset: true }),
  event: EventTypeSchema,
  provider: ActorSchema.nullable().optional(),
  role: RoleSchema.nullable().optional(),
  wave: z.union([z.number().int(), z.string().max(32)]).nullable().optional(),
  slice: nullableStr,
  task: nullableStr,
  attempt: nullableInt,
  maxAttempts: nullableInt,
  status: nullableStr,
  message: nullableStr,
  worktree: nullableStr,
  commit: z.string().regex(/^[0-9a-f]{4,64}$/i).nullable().optional(),
  fromProvider: ProviderIdSchema.nullable().optional(),
  toProvider: ProviderIdSchema.nullable().optional(),
  /** The worker instance that did this (implementer calls, handoffs) — Budget/Limit Governor era orchestrators only. */
  worker: WorkerIdSchema.nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type OfficeEvent = z.infer<typeof OfficeEventSchema>;

/** Event groups used by the UI filters. */
export const ERROR_EVENTS: ReadonlySet<EventType> = new Set([
  "TEST_FAILED",
  "TASK_FAILED",
  "REVIEW_BLOCKED",
  "SPEC_REJECTED",
  "LEAD_BLOCKED",
  "BLOCKED",
  "QUEUE_STUCK",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_COOLDOWN",
  "RETRY",
  "ESCALATION",
  "WARNING",
  "PLAN_REJECTED",
]);
export const GIT_EVENTS: ReadonlySet<EventType> = new Set(["COMMIT_CREATED", "CHECKPOINT_CREATED", "WORKTREE_CREATED", "HANDOFF_CREATED"]);
/** Events that move a task packet from one provider to another (only with real from/to providers). */
export const HANDOFF_EVENTS: ReadonlySet<EventType> = new Set(["ESCALATION", "AGENT_ASSIGNED", "HANDOFF_CREATED"]);

export interface EventParseResult {
  events: OfficeEvent[];
  rejected: { index: number; reason: string }[];
}

/** Fail-safe validation: malformed events are dropped and reported, never thrown. */
export function parseEvents(input: unknown[]): EventParseResult {
  const events: OfficeEvent[] = [];
  const rejected: EventParseResult["rejected"] = [];
  input.forEach((raw, index) => {
    const r = OfficeEventSchema.safeParse(raw);
    if (r.success) events.push(r.data);
    else rejected.push({ index, reason: r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ").slice(0, 300) });
  });
  return { events, rejected };
}

/** Stable ordering: timestamp, then id (two events in the same millisecond keep a deterministic order). */
export function compareEvents(a: OfficeEvent, b: OfficeEvent): number {
  const t = Date.parse(a.timestamp) - Date.parse(b.timestamp);
  return t !== 0 ? t : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
