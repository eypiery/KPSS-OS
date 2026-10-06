// Normalized snapshot contract. A field the source does not provide is null — never estimated.
import { z } from "zod";
import { OfficeEventSchema, ProviderIdSchema, RoleSchema, WorkerIdSchema, type ProviderId } from "./events";
import { ControlStateSchema } from "./control";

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
  "LEAD_REVIEW",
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
  /** Slice of the task the provider works on. */
  slice: z.string().nullable(),
  /** When the provider took its current role (local: birth time of the live role log; demo: the start event). */
  roleStartedAt: iso.nullable(),
});
export type ProviderState = z.infer<typeof ProviderStateSchema>;

/**
 * Structured handoff (context diet). Local mode normalizes it from the orchestrator's per-attempt records
 * (reports/<task>/attempt-<n>/*.json); a future canonical `handoff.created` event maps to the same shape. When the
 * critical fields (task, provider, status) are missing, there is no handoff and the UI says "Handoff unavailable".
 */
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
  /** Optional provenance: attempt number and the record the values were read from. */
  attempt: z.number().int().nonnegative().nullable().optional(),
  at: iso.nullable().optional(),
  failure: z.string().nullable().optional(),
  derivedFrom: z.string().optional(),
});
export type Handoff = z.infer<typeof HandoffSchema>;

export const BlockerSchema = z.object({
  category: z.string().nullable(),
  reason: z.string(),
  humanDecision: z.string().nullable(),
  tasks: z.array(z.string()),
  at: iso.nullable(),
  /** Context the source really records; null when it does not. */
  wave: z.union([z.number().int(), z.string()]).nullable().optional(),
  slice: z.string().nullable().optional(),
  /** The provider the blocker is attributable to (the task's blocked execution, or the Lead that issued a BLOCK). */
  provider: ProviderIdSchema.nullable().optional(),
});
export type Blocker = z.infer<typeof BlockerSchema>;

/** What happens next, as a kind the UI can style plus a sentence built only from real state. */
export const NEXT_ACTION_KINDS = [
  "BLOCKED",
  "PAUSED",
  "STOPPING",
  "STOPPED",
  "STARTING",
  "COOLDOWN",
  "DISCOVERING",
  "LEAD_REVIEW",
  "PLANNING",
  "WAITING_FOR_PROVIDER",
  "PIPELINE",
  "RETRY_SCHEDULED",
  "QUEUE_EMPTY",
  "READY_TO_CONTINUE",
  "WAITING_FOR_USER",
  "IDLE",
] as const;
export const NextActionSchema = z.object({ kind: z.enum(NEXT_ACTION_KINDS), text: z.string() });
export type NextAction = z.infer<typeof NextActionSchema>;

/** The last `agents:continue --dry-run` report (reports/continuous/dry-run.json); history, never live state. */
export const DryRunSchema = z.object({
  at: iso,
  wave: z.union([z.number().int(), z.string()]).nullable(),
  outcome: z.string().nullable(),
  proposedSlice: z.string().nullable(),
  haltCategory: z.string().nullable(),
  haltReason: z.string().nullable(),
});
export type DryRun = z.infer<typeof DryRunSchema>;

/** Budget levels of the Budget/Limit Governor (orchestrator lib/governor.mjs). */
export const BUDGET_LEVELS = ["OK", "CONSERVE", "MANAGER_ONLY", "EXHAUSTED"] as const;

export const GovernorProviderSchema = z.object({
  /** Measured provider calls in the rolling window (state/budget/calls.jsonl) — calls, not tokens. */
  used: count,
  managerUsed: count,
  workerUsed: count,
  /** The INTERNAL conservative limit (config › governor.budget); null = no limit configured. Never a subscription quota. */
  cap: count.nullable(),
  reserve: count,
  conserveAt: count.nullable(),
  level: z.enum(BUDGET_LEVELS),
  /** Max concurrent implementer workers of this provider (config › governor.workers); null = only the slot count. */
  workerCap: count.nullable(),
  /** When a worker call fits under the limit again (null = it fits now / no limit). */
  workerRoomAt: iso.nullable(),
  cooldownUntil: iso.nullable(),
  cooldownReason: z.string().nullable(),
});
export type GovernorProvider = z.infer<typeof GovernorProviderSchema>;

/**
 * What the Budget/Limit Governor enforces right now, read-only. `limitKind` is always "internal-conservative": these
 * limits are the owner's deliberately low internal ceiling, NOT a provider's subscription quota (which nobody here knows).
 */
export const GovernorStateSchema = z.object({
  limitKind: z.literal("internal-conservative"),
  windowHours: z.number().positive(),
  conserveProvider: ProviderIdSchema,
  conserving: z.boolean(),
  /** Total implementer slots (config › concurrency.implementers). */
  slots: count.nullable(),
  claudeFallbackAfterMinutes: z.number().nonnegative().nullable(),
  providers: z.object({ claude: GovernorProviderSchema, gemini: GovernorProviderSchema, codex: GovernorProviderSchema }),
  /** Ready tasks the governor holds back, with its reason (state/governor.json). */
  waits: z.array(z.object({ task: z.string(), kind: z.string(), reason: z.string(), at: iso.nullable() })).max(50),
});
export type GovernorState = z.infer<typeof GovernorStateSchema>;

/** One running worker (runner.json › active[]): the task it holds, its instance id when the orchestrator records it. */
export const RunnerActiveSchema = z.object({
  task: z.string(),
  worker: WorkerIdSchema.nullable(),
  provider: ProviderIdSchema.nullable(),
  step: z.string().nullable(),
  slot: z.string().nullable(),
  since: iso.nullable(),
});
export type RunnerActive = z.infer<typeof RunnerActiveSchema>;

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
    /** Whether the runner (task dispatcher) heartbeat is fresh; null when the source cannot tell. */
    runnerAlive: z.boolean().nullable().optional(),
  }),
  session: z.object({
    id: z.string().nullable(),
    startedAt: iso.nullable(),
    /** When the current session stopped (paused / blocked); null while it runs or when unknown. */
    stoppedAt: iso.nullable().optional(),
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
  nextAction: NextActionSchema.nullable().optional(),
  handoffs: z.array(HandoffSchema),
  /** Owner policy the control plane needs: config/authorization.json › continuous.enabled (null = unknown). */
  policy: z.object({ continuousEnabled: z.boolean().nullable() }).optional(),
  history: z.object({ lastDryRun: DryRunSchema.nullable() }).optional(),
  /** V3: the Budget/Limit Governor's state (null = the orchestrator has no governor block, i.e. pre-Manager). */
  governor: GovernorStateSchema.nullable().optional(),
  /** V3: workers in flight (empty when the runner is not alive). */
  runnerActive: z.array(RunnerActiveSchema).optional(),
  /** V3: the real task titles (queue/tasks/*.json › title), bounded — the "task message" the team shows. */
  taskTitles: z.record(z.string(), z.string()).optional(),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const StreamMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), snapshot: SnapshotSchema }),
  z.object({ type: z.literal("events"), events: z.array(OfficeEventSchema), cursor: z.string().nullable() }),
  z.object({ type: z.literal("control"), control: ControlStateSchema }),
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
    slice: null,
    roleStartedAt: null,
  };
}

export function emptySnapshot(mode: "demo" | "local", label: string, now = new Date()): Snapshot {
  return {
    source: { mode, state: "OFFLINE", label, diagnostics: [], readAt: now.toISOString() },
    supervisor: { status: "UNKNOWN", phase: null, heartbeatAt: null, alive: null, stopRequested: null, runnerAlive: null },
    session: { id: null, startedAt: null, stoppedAt: null, uptimeMs: null, iterations: null, completedSlices: [] },
    work: { wave: null, slice: null, task: null, taskTitle: null, step: null, attempt: null, maxAttempts: null },
    queue: null,
    providers: { claude: emptyProvider(), gemini: emptyProvider(), codex: emptyProvider() },
    metrics: { retries: null, escalations: null, commits: null },
    git: { latestCommit: null, latestCommitSubject: null, latestCommitAt: null, integrationHead: null, integrationBranch: null },
    blocker: null,
    nextExpectedAction: null,
    nextAction: null,
    handoffs: [],
    policy: { continuousEnabled: null },
    history: { lastDryRun: null },
    governor: null,
    runnerActive: [],
    taskTitles: {},
  };
}

/** What each provider's WORKERS do (the Claude Manager is a separate, read-only role — see shared/team.ts). */
export const PROVIDER_TITLES: Record<ProviderId, string> = {
  claude: "Kıdemli mühendis · HIGH/CRITICAL",
  gemini: "Mühendis · plan, LOW/MEDIUM",
  codex: "Uzman · dar mekanik işler",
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
      return "REVIEWING";
    case "LEAD":
      return "LEAD_REVIEW";
    case "SPEC_GUARDIAN":
      return "SPEC_GUARDIAN";
    default:
      return "IDLE";
  }
}
