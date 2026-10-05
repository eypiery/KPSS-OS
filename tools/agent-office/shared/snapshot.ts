// Normalized snapshot contract. A field the source does not provide is null — never estimated.
import { z } from "zod";
import { OfficeEventSchema, ProviderIdSchema, RoleSchema, type ProviderId } from "./events";

export const SUPERVISOR_STATUSES = ["RUNNING", "STARTING", "PAUSED", "BLOCKED", "STOPPED", "IDLE", "UNKNOWN"] as const;
export const PROVIDER_HEALTH = ["READY", "WORKING", "COOLDOWN", "UNAVAILABLE", "UNKNOWN"] as const;

/** What a provider is doing right now; drives both the provider card and the pixel character. */
export const ACTIVITIES = [
  "IDLE",
  "PLANNING",
  "IMPLEMENTING",
  "TESTING",
  "REVIEWING",
  "SPEC_GUARDIAN",
  "WAITING",
  "RETRYING",
  "COOLDOWN",
  "BLOCKED",
  "DONE",
] as const;
export const ActivitySchema = z.enum(ACTIVITIES);
export type Activity = z.infer<typeof ActivitySchema>;

const iso = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

export const ProviderStateSchema = z.object({
  health: z.enum(PROVIDER_HEALTH),
  role: RoleSchema.nullable(),
  activity: ActivitySchema,
  task: z.string().nullable(),
  startedAt: iso.nullable(),
  attempt: count.nullable(),
  maxAttempts: count.nullable(),
  cooldownUntil: iso.nullable(),
  cooldownReason: z.string().nullable(),
  callsThisSession: count.nullable(),
  takeover: z.boolean(),
  worktree: z.string().nullable(),
  lastEventId: z.string().nullable(),
});
export type ProviderState = z.infer<typeof ProviderStateSchema>;

/** Future structured handoff (context diet). No source produces it yet; the UI shows "Handoff unavailable". */
export const HandoffSchema = z.object({
  taskId: z.string(),
  provider: ProviderIdSchema,
  role: RoleSchema.nullable(),
  status: z.string(),
  changedFiles: z.array(z.string()),
  tests: z.array(z.object({ name: z.string(), status: z.string() })),
  commit: z.string().nullable(),
  decisions: z.array(z.string()),
  risks: z.array(z.string()),
  reviewerNeeds: z.array(z.string()),
  nextDependency: z.string().nullable(),
});
export type Handoff = z.infer<typeof HandoffSchema>;

export const BlockerSchema = z.object({
  category: z.string().nullable(),
  reason: z.string(),
  humanDecision: z.string().nullable(),
  tasks: z.array(z.string()),
  at: iso.nullable(),
});

export const SourceSchema = z.object({
  mode: z.enum(["demo", "local"]),
  state: z.enum(["ONLINE", "OFFLINE", "DEGRADED"]),
  /** Display label of the source (directory basename for local mode; never a secret). */
  label: z.string(),
  diagnostics: z.array(z.string()),
  readAt: iso,
});

export const SnapshotSchema = z.object({
  source: SourceSchema,
  supervisor: z.object({
    status: z.enum(SUPERVISOR_STATUSES),
    phase: z.string().nullable(),
    heartbeatAt: iso.nullable(),
    alive: z.boolean().nullable(),
    stopRequested: z.boolean().nullable(),
  }),
  session: z.object({
    id: z.string().nullable(),
    startedAt: iso.nullable(),
    uptimeMs: count.nullable(),
    iterations: count.nullable(),
    completedSlices: z.array(z.string()),
  }),
  work: z.object({
    wave: z.union([z.number().int(), z.string()]).nullable(),
    slice: z.string().nullable(),
    task: z.string().nullable(),
    taskTitle: z.string().nullable(),
    step: z.string().nullable(),
    attempt: count.nullable(),
    maxAttempts: count.nullable(),
  }),
  queue: z.object({
    ready: count,
    running: count,
    done: count,
    blocked: count,
    pending: count,
    failed: count,
    total: count,
  }).nullable(),
  providers: z.object({
    claude: ProviderStateSchema,
    gemini: ProviderStateSchema,
    codex: ProviderStateSchema,
  }),
  metrics: z.object({
    retries: count.nullable(),
    escalations: count.nullable(),
    commits: count.nullable(),
  }),
  git: z.object({
    latestCommit: z.string().nullable(),
    latestCommitSubject: z.string().nullable(),
    latestCommitAt: iso.nullable(),
    integrationHead: z.string().nullable(),
    integrationBranch: z.string().nullable(),
  }),
  blocker: BlockerSchema.nullable(),
  nextExpectedAction: z.string().nullable(),
  handoffs: z.array(HandoffSchema),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const StreamMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), snapshot: SnapshotSchema }),
  z.object({ type: z.literal("events"), events: z.array(OfficeEventSchema), cursor: z.string().nullable() }),
]);
export type StreamMessage = z.infer<typeof StreamMessageSchema>;

export function emptyProvider(): ProviderState {
  return {
    health: "UNKNOWN",
    role: null,
    activity: "IDLE",
    task: null,
    startedAt: null,
    attempt: null,
    maxAttempts: null,
    cooldownUntil: null,
    cooldownReason: null,
    callsThisSession: null,
    takeover: false,
    worktree: null,
    lastEventId: null,
  };
}

export function emptySnapshot(mode: "demo" | "local", label: string, now = new Date()): Snapshot {
  return {
    source: { mode, state: "OFFLINE", label, diagnostics: [], readAt: now.toISOString() },
    supervisor: { status: "UNKNOWN", phase: null, heartbeatAt: null, alive: null, stopRequested: null },
    session: { id: null, startedAt: null, uptimeMs: null, iterations: null, completedSlices: [] },
    work: { wave: null, slice: null, task: null, taskTitle: null, step: null, attempt: null, maxAttempts: null },
    queue: null,
    providers: { claude: emptyProvider(), gemini: emptyProvider(), codex: emptyProvider() },
    metrics: { retries: null, escalations: null, commits: null },
    git: { latestCommit: null, latestCommitSubject: null, latestCommitAt: null, integrationHead: null, integrationBranch: null },
    blocker: null,
    nextExpectedAction: null,
    handoffs: [],
  };
}

export const PROVIDER_TITLES: Record<ProviderId, string> = {
  claude: "Lead Engineer",
  gemini: "Planner / Engineer",
  codex: "Specialist",
};

/** Role → the activity a provider shows while it holds that role. */
export function activityForRole(role: z.infer<typeof RoleSchema> | null): Activity {
  switch (role) {
    case "PLANNER":
    case "PROPOSER":
      return "PLANNING";
    case "IMPLEMENTER":
      return "IMPLEMENTING";
    case "TESTER":
      return "TESTING";
    case "REVIEWER":
    case "LEAD":
      return "REVIEWING";
    case "SPEC_GUARDIAN":
      return "SPEC_GUARDIAN";
    default:
      return "IDLE";
  }
}
