// Pure mapping from (snapshot, recent events) to what the pixel office draws. No randomness and no clock reads:
// `now` is passed in, so every visual state is testable and follows only from real state/events.
import { PROVIDERS, type OfficeEvent, type ProviderId } from "./events";
import { PROVIDER_TITLES, type Activity, type Snapshot } from "./snapshot";

export const VISUAL_STATES = [
  "IDLE",
  "PLANNING",
  "CODING",
  "TESTING",
  "REVIEWING",
  "SPEC_GUARDIAN",
  "WAITING",
  "RETRYING",
  "COOLDOWN",
  "BLOCKED",
  "DONE",
  "ESCALATION",
] as const;
export type VisualState = (typeof VISUAL_STATES)[number];

/** Where in the office a character stands for a given state. Desk stations are per provider. */
export type Station = "desk" | "board" | "qa" | "review" | "spec" | "lounge" | "floor";

export type Tone = "neutral" | "work" | "warn" | "error" | "ok";

export interface CharacterModel {
  provider: ProviderId;
  title: string;
  visual: VisualState;
  station: Station;
  label: string;
  bubble: string | null;
  tone: Tone;
  takeover: boolean;
  task: string | null;
  cooldownRemainingMs: number | null;
}

export interface HandoffPacket {
  id: string;
  from: ProviderId;
  to: ProviderId;
  task: string | null;
  startedAt: number;
  /** 0..1 progress of the packet's flight. */
  progress: number;
}

export interface OfficeModel {
  characters: Record<ProviderId, CharacterModel>;
  packets: HandoffPacket[];
  commitFlash: { commit: string; progress: number } | null;
  alert: { tone: "error" | "warn"; text: string } | null;
}

export const HANDOFF_FLIGHT_MS = 2400;
export const RECENT_EVENT_MS = 5000;
export const COMMIT_FLASH_MS = 3500;

const VISUAL_BY_ACTIVITY: Record<Activity, VisualState> = {
  IDLE: "IDLE",
  PLANNING: "PLANNING",
  IMPLEMENTING: "CODING",
  TESTING: "TESTING",
  REVIEWING: "REVIEWING",
  SPEC_GUARDIAN: "SPEC_GUARDIAN",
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
  WAITING: "desk",
  RETRYING: "desk",
  COOLDOWN: "lounge",
  BLOCKED: "desk",
  DONE: "desk",
  ESCALATION: "desk",
};

const TONE_BY_VISUAL: Record<VisualState, Tone> = {
  IDLE: "neutral",
  PLANNING: "work",
  CODING: "work",
  TESTING: "work",
  REVIEWING: "work",
  SPEC_GUARDIAN: "work",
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
  WAITING: "wait",
  RETRYING: "retry",
  COOLDOWN: "break",
  BLOCKED: "blocked",
  DONE: "done",
  ESCALATION: "takeover",
};

function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function deriveOffice(snapshot: Snapshot, events: readonly OfficeEvent[], now: number): OfficeModel {
  const recent = events.filter((e) => now - Date.parse(e.timestamp) <= Math.max(RECENT_EVENT_MS, HANDOFF_FLIGHT_MS, COMMIT_FLASH_MS) && Date.parse(e.timestamp) <= now);
  const escalatedTo = new Set<ProviderId>();
  const packets: HandoffPacket[] = [];
  for (const e of recent) {
    if ((e.event === "ESCALATION" || e.event === "HANDOFF_CREATED") && e.fromProvider && e.toProvider && e.fromProvider !== e.toProvider) {
      const startedAt = Date.parse(e.timestamp);
      const progress = (now - startedAt) / HANDOFF_FLIGHT_MS;
      if (progress <= 1) packets.push({ id: e.id, from: e.fromProvider, to: e.toProvider, task: e.task ?? null, startedAt, progress: Math.max(0, progress) });
      if (e.event === "ESCALATION" && now - startedAt <= RECENT_EVENT_MS) escalatedTo.add(e.toProvider);
    }
  }

  const characters = {} as Record<ProviderId, CharacterModel>;
  for (const id of PROVIDERS) {
    const p = snapshot.providers[id];
    let visual = VISUAL_BY_ACTIVITY[p.activity];
    // a fresh real escalation shows the takeover moment before the new role takes over the visual
    if (escalatedTo.has(id) && (visual === "WAITING" || visual === "IDLE")) visual = "ESCALATION";
    const cooldownRemainingMs = p.cooldownUntil ? Math.max(0, Date.parse(p.cooldownUntil) - now) : null;
    let bubble = BUBBLE_BY_VISUAL[visual];
    if (visual === "COOLDOWN" && cooldownRemainingMs !== null) bubble = formatCountdown(cooldownRemainingMs);
    if (visual === "RETRYING" && p.attempt != null) bubble = `try ${p.attempt}${p.maxAttempts ? `/${p.maxAttempts}` : ""}`;
    const roleLabel = p.role ? p.role.replace("_", " ") : null;
    characters[id] = {
      provider: id,
      title: PROVIDER_TITLES[id],
      visual,
      station: STATION_BY_VISUAL[visual],
      label: [visual === "CODING" ? "IMPLEMENTING" : visual, p.takeover ? "TAKEOVER" : null].filter(Boolean).join(" · ") || (roleLabel ?? "IDLE"),
      bubble,
      tone: TONE_BY_VISUAL[visual],
      takeover: p.takeover,
      task: p.task,
      cooldownRemainingMs,
    };
  }

  const lastCommit = [...recent].reverse().find((e) => e.event === "COMMIT_CREATED" && e.commit);
  const commitAge = lastCommit ? now - Date.parse(lastCommit.timestamp) : Infinity;
  const commitFlash = lastCommit?.commit && commitAge <= COMMIT_FLASH_MS ? { commit: lastCommit.commit.slice(0, 7), progress: commitAge / COMMIT_FLASH_MS } : null;

  let alert: OfficeModel["alert"] = null;
  if (snapshot.blocker) alert = { tone: "error", text: `Blocked: ${snapshot.blocker.reason}` };
  else if (snapshot.source.state === "OFFLINE") alert = { tone: "warn", text: "Source offline" };

  return { characters, packets, commitFlash, alert };
}
