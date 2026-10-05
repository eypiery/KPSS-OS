// Pure mapping from (snapshot, recent events) to what the pixel office draws. No randomness and no clock reads:
// `now` is passed in, so every visual state is testable and follows only from real state/events.
//
// A character is a PROVIDER (fixed identity: name, colours, desk). Its ROLE is dynamic and decides where in the
// office it goes: planner → PLAN board, implementer → its DEV FLOOR desk, tester → QA BENCH, reviewer → REVIEW,
// spec guardian → SPEC desk, Lead → the lead desk in the review room, cooldown → BREAK, blocked → stays put.
import { HANDOFF_EVENTS, PROVIDERS, type OfficeEvent, type ProviderId } from "./events";
import { PROVIDER_TITLES, type Activity, type Snapshot } from "./snapshot";

export const VISUAL_STATES = [
  "IDLE",
  "PLANNING",
  "CODING",
  "TESTING",
  "REVIEWING",
  "SPEC_GUARDIAN",
  "LEAD_REVIEW",
  "WAITING",
  "RETRYING",
  "COOLDOWN",
  "BLOCKED",
  "DONE",
  "ESCALATION",
] as const;
export type VisualState = (typeof VISUAL_STATES)[number];

/**
 * Where a character goes. `desk` is the provider's own desk; `floor` is the idle schedule (desk → stroll → break);
 * `here` means "stay where you are" (blocked, or a just-finished step).
 */
export type Station = "desk" | "board" | "qa" | "review" | "spec" | "lead" | "lounge" | "floor" | "here";

/** The office area each station belongs to (what the floor plan labels it). */
export const AREA_BY_STATION: Record<Exclude<Station, "here" | "floor">, "PLAN" | "DEV FLOOR" | "QA BENCH" | "REVIEW" | "SPEC" | "BREAK"> = {
  board: "PLAN",
  desk: "DEV FLOOR",
  qa: "QA BENCH",
  review: "REVIEW",
  lead: "REVIEW",
  spec: "SPEC",
  lounge: "BREAK",
};

export type Tone = "neutral" | "work" | "warn" | "error" | "ok";
export type BubbleIcon = "clock" | "alert" | "coffee" | "spark" | null;
export type IdleSpot = "desk" | "stroll" | "lounge";

export interface CharacterModel {
  provider: ProviderId;
  title: string;
  visual: VisualState;
  station: Station;
  /** Short state line under the name, e.g. "REVIEWING", "IMPLEMENTING · TAKEOVER". */
  label: string;
  bubble: string | null;
  icon: BubbleIcon;
  tone: Tone;
  takeover: boolean;
  task: string | null;
  cooldownRemainingMs: number | null;
  /** Where an idle character is in its schedule (null when not idle). */
  idleSpot: IdleSpot | null;
  /** The office is stopping safely and this character is finishing its current step. */
  finishing: boolean;
  /** A step just finished: show the brief success sparkle. */
  doneFresh: boolean;
}

export interface HandoffPacket {
  id: string;
  kind: "ESCALATION" | "AGENT_ASSIGNED" | "HANDOFF_CREATED";
  from: ProviderId;
  to: ProviderId;
  task: string | null;
  startedAt: number;
  /** 0..1 progress of the packet's flight. */
  progress: number;
}

/** The whole room's mood, from the supervisor's real state: lights, wall sign, alarm lamp. */
export type OfficeMood = "RUNNING" | "STARTING" | "STOPPING" | "PAUSED" | "STOPPED" | "BLOCKED" | "IDLE" | "OFFLINE";

export interface OfficeModel {
  characters: Record<ProviderId, CharacterModel>;
  packets: HandoffPacket[];
  commitFlash: { commit: string; progress: number } | null;
  alert: { tone: "error" | "warn"; text: string } | null;
  mood: OfficeMood;
}

export const HANDOFF_FLIGHT_MS = 2000;
export const RECENT_EVENT_MS = 5000;
export const COMMIT_FLASH_MS = 3500;
export const DONE_FLASH_MS = 3000;
export const IDLE_SLOT_MS = 12_000;

const VISUAL_BY_ACTIVITY: Record<Activity, VisualState> = {
  IDLE: "IDLE",
  PLANNING: "PLANNING",
  IMPLEMENTING: "CODING",
  TESTING: "TESTING",
  REVIEWING: "REVIEWING",
  SPEC_GUARDIAN: "SPEC_GUARDIAN",
  LEAD_REVIEW: "LEAD_REVIEW",
  WAITING: "WAITING",
  RETRYING: "RETRYING",
  COOLDOWN: "COOLDOWN",
  BLOCKED: "BLOCKED",
  DONE: "DONE",
};

export const STATION_BY_VISUAL: Record<VisualState, Station> = {
  IDLE: "floor",
  PLANNING: "board",
  CODING: "desk",
  TESTING: "qa",
  REVIEWING: "review",
  SPEC_GUARDIAN: "spec",
  LEAD_REVIEW: "lead",
  WAITING: "desk",
  RETRYING: "desk",
  COOLDOWN: "lounge",
  BLOCKED: "here",
  DONE: "here",
  ESCALATION: "desk",
};

const TONE_BY_VISUAL: Record<VisualState, Tone> = {
  IDLE: "neutral",
  PLANNING: "work",
  CODING: "work",
  TESTING: "work",
  REVIEWING: "work",
  SPEC_GUARDIAN: "work",
  LEAD_REVIEW: "work",
  WAITING: "neutral",
  RETRYING: "warn",
  COOLDOWN: "warn",
  BLOCKED: "error",
  DONE: "ok",
  ESCALATION: "warn",
};

const BUBBLE_BY_VISUAL: Record<VisualState, string | null> = {
  IDLE: null,
  PLANNING: "plan",
  CODING: "code",
  TESTING: "test",
  REVIEWING: "review",
  SPEC_GUARDIAN: "spec",
  LEAD_REVIEW: "lead",
  WAITING: "wait",
  RETRYING: "retry",
  COOLDOWN: "break",
  BLOCKED: "blocked",
  DONE: "done",
  ESCALATION: "takeover",
};

const ICON_BY_VISUAL: Partial<Record<VisualState, BubbleIcon>> = {
  WAITING: "clock",
  BLOCKED: "alert",
  COOLDOWN: "coffee",
  DONE: "spark",
};

const LABEL_BY_VISUAL: Record<VisualState, string> = {
  IDLE: "IDLE",
  PLANNING: "PLANNING",
  CODING: "IMPLEMENTING",
  TESTING: "TESTING",
  REVIEWING: "REVIEWING",
  SPEC_GUARDIAN: "SPEC GUARDIAN",
  LEAD_REVIEW: "LEAD REVIEW",
  WAITING: "WAITING",
  RETRYING: "RETRYING",
  COOLDOWN: "COOLDOWN",
  BLOCKED: "BLOCKED",
  DONE: "DONE",
  ESCALATION: "ESCALATION",
};

const WORKING: ReadonlySet<VisualState> = new Set(["PLANNING", "CODING", "TESTING", "REVIEWING", "SPEC_GUARDIAN", "LEAD_REVIEW", "RETRYING"]);
const FINISHING_EVENTS = new Set<OfficeEvent["event"]>(["TEST_PASSED", "REVIEW_ACCEPTED", "SPEC_ACCEPTED", "LEAD_ACCEPTED", "PLAN_APPROVED", "TASK_DONE", "SLICE_PROPOSED"]);

/** Deterministic idle schedule per provider (purely visual; never a "working" pose). */
const IDLE_CYCLE: IdleSpot[] = ["desk", "stroll", "desk", "lounge", "stroll"];
export function idleSpot(p: ProviderId, now: number): IdleSpot {
  const i = PROVIDERS.indexOf(p);
  return IDLE_CYCLE[(Math.floor(now / IDLE_SLOT_MS) + i * 2) % IDLE_CYCLE.length]!;
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function moodOf(snapshot: Snapshot, opts: { stopInFlight?: boolean } = {}): OfficeMood {
  if (snapshot.source.state === "OFFLINE") return "OFFLINE";
  const st = snapshot.supervisor.status;
  if (st === "BLOCKED") return "BLOCKED";
  if ((snapshot.supervisor.stopRequested || opts.stopInFlight) && (st === "RUNNING" || st === "STARTING" || st === "STOPPED")) return "STOPPING";
  if (st === "RUNNING" || st === "STARTING" || st === "PAUSED" || st === "STOPPED") return st;
  return "IDLE";
}

export function deriveOffice(snapshot: Snapshot, events: readonly OfficeEvent[], now: number, opts: { stopInFlight?: boolean } = {}): OfficeModel {
  const horizon = Math.max(RECENT_EVENT_MS, HANDOFF_FLIGHT_MS, COMMIT_FLASH_MS, DONE_FLASH_MS);
  // events are ordered oldest → newest; only the tail can be recent
  const recent: OfficeEvent[] = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const t = Date.parse(events[i]!.timestamp);
    if (now - t > horizon) break;
    if (t <= now) recent.unshift(events[i]!);
  }
  const mood = moodOf(snapshot, opts);

  const escalatedTo = new Set<ProviderId>();
  const packets: HandoffPacket[] = [];
  for (const e of recent) {
    if (!HANDOFF_EVENTS.has(e.event) || !e.fromProvider || !e.toProvider || e.fromProvider === e.toProvider) continue;
    const startedAt = Date.parse(e.timestamp);
    const progress = (now - startedAt) / HANDOFF_FLIGHT_MS;
    if (progress <= 1) packets.push({ id: e.id, kind: e.event as HandoffPacket["kind"], from: e.fromProvider, to: e.toProvider, task: e.task ?? null, startedAt, progress: Math.max(0, progress) });
    if (e.event === "ESCALATION" && now - startedAt <= RECENT_EVENT_MS) escalatedTo.add(e.toProvider);
  }

  const blockerProvider = snapshot.blocker?.provider ?? null;
  const characters = {} as Record<ProviderId, CharacterModel>;
  for (const id of PROVIDERS) {
    const p = snapshot.providers[id];
    let visual = VISUAL_BY_ACTIVITY[p.activity];
    // a fresh real escalation shows the takeover moment before the new role takes over the visual
    if (escalatedTo.has(id) && (visual === "WAITING" || visual === "IDLE")) visual = "ESCALATION";
    // the provider a real blocker is attributed to shows it, where it stands
    if (blockerProvider === id && (mood === "BLOCKED" || snapshot.blocker) && visual !== "COOLDOWN") visual = "BLOCKED";
    const cooldownRemainingMs = p.cooldownUntil ? Math.max(0, Date.parse(p.cooldownUntil) - now) : null;
    let bubble = BUBBLE_BY_VISUAL[visual];
    if (visual === "COOLDOWN" && cooldownRemainingMs !== null) bubble = formatCountdown(cooldownRemainingMs);
    if (visual === "RETRYING" && p.attempt != null) bubble = `try ${p.attempt}${p.maxAttempts ? `/${p.maxAttempts}` : ""}`;
    const finishing = mood === "STOPPING" && WORKING.has(visual);
    let doneFresh = false;
    if (visual === "DONE") {
      const last = [...recent].reverse().find((e) => e.provider === id);
      doneFresh = !!last && FINISHING_EVENTS.has(last.event) && now - Date.parse(last.timestamp) <= DONE_FLASH_MS;
    }
    const label = [LABEL_BY_VISUAL[visual], p.takeover ? "TAKEOVER" : null, finishing ? "FINISHING" : null].filter(Boolean).join(" · ");
    characters[id] = {
      provider: id,
      title: PROVIDER_TITLES[id],
      visual,
      station: STATION_BY_VISUAL[visual],
      label,
      bubble,
      icon: ICON_BY_VISUAL[visual] ?? null,
      tone: TONE_BY_VISUAL[visual],
      takeover: p.takeover,
      task: p.task,
      cooldownRemainingMs,
      idleSpot: visual === "IDLE" ? idleSpot(id, now) : null,
      finishing,
      doneFresh,
    };
  }

  let lastCommit: OfficeEvent | undefined;
  for (let i = recent.length - 1; i >= 0 && !lastCommit; i--) if (recent[i]!.event === "COMMIT_CREATED" && recent[i]!.commit) lastCommit = recent[i];
  const commitAge = lastCommit ? now - Date.parse(lastCommit.timestamp) : Infinity;
  const commitFlash = lastCommit?.commit && commitAge <= COMMIT_FLASH_MS ? { commit: lastCommit.commit.slice(0, 7), progress: commitAge / COMMIT_FLASH_MS } : null;

  let alert: OfficeModel["alert"] = null;
  if (snapshot.blocker) alert = { tone: "error", text: `Blocked: ${snapshot.blocker.reason}` };
  else if (snapshot.source.state === "OFFLINE") alert = { tone: "warn", text: "Source offline" };

  return { characters, packets, commitFlash, alert, mood };
}
