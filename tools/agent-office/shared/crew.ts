// V3 office model: what the pixel office draws for the TEAM (the Claude Manager + every worker instance), derived from
// shared/team.ts. Same rules as V2's shared/office.ts — pure, no clock reads, only real state/events — and it reuses
// V2's mood / commit flash. A V2 character was a provider; a V3 actor is the Manager or one worker instance.
import type { OfficeEvent, ProviderId } from "./events";
import { DONE_FLASH_MS, HANDOFF_FLIGHT_MS, STATION_BY_VISUAL, deriveOffice, formatCountdown, idleSpot, type BubbleIcon, type IdleSpot, type OfficeModel, type Station, type Tone, type VisualState } from "./office";
import type { Activity, Snapshot } from "./snapshot";
import { deriveMessages, deriveTeam, type ActorRef, type ManagerView, type TeamView, type WorkerView } from "./team";

export interface ActorModel {
  /** "manager" or a worker instance id (gemini#2). */
  id: string;
  provider: ProviderId;
  /** Instance number (0 for the Manager). */
  n: number;
  manager: boolean;
  visual: VisualState;
  station: Station;
  /** Turkish state line under the name. */
  label: string;
  bubble: string | null;
  icon: BubbleIcon;
  tone: Tone;
  task: string | null;
  idleSpot: IdleSpot | null;
  finishing: boolean;
  doneFresh: boolean;
}

export interface CrewPacket {
  id: string;
  /** Actor ids, or "governor" (the wall sign). */
  from: string;
  to: string;
  kind: "ASSIGN" | "HANDOFF" | "ESCALATION" | "WAIT" | "RESULT";
  color: ProviderId | "governor" | "manager";
  progress: number;
}

export interface CrewModel {
  manager: ActorModel;
  workers: ActorModel[];
  /** Instances the office has no desk for (#3 and later) — the panel lists them. */
  hidden: number;
  packets: CrewPacket[];
  team: TeamView;
  mood: OfficeModel["mood"];
  commitFlash: OfficeModel["commitFlash"];
}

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

/** Turkish state line (name plates). Technical words stay where they are the team's own vocabulary. */
export const LABEL_TR: Record<VisualState, string> = {
  IDLE: "BOŞTA",
  PLANNING: "PLANLIYOR",
  CODING: "UYGULUYOR",
  TESTING: "TEST",
  REVIEWING: "REVIEW",
  SPEC_GUARDIAN: "SPEC",
  LEAD_REVIEW: "KARAR",
  WAITING: "DOĞRULANIYOR",
  RETRYING: "RETRY",
  COOLDOWN: "COOLDOWN",
  BLOCKED: "BLOCKED",
  DONE: "BİTTİ",
  ESCALATION: "TAKEOVER",
};

const BUBBLE_TR: Partial<Record<VisualState, string>> = {
  PLANNING: "plan",
  CODING: "kod",
  TESTING: "test",
  REVIEWING: "review",
  SPEC_GUARDIAN: "spec",
  WAITING: "bekle",
  BLOCKED: "blok",
  DONE: "bitti",
  ESCALATION: "takeover",
};

const TONE: Record<VisualState, Tone> = {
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

const ICON: Partial<Record<VisualState, BubbleIcon>> = { WAITING: "clock", BLOCKED: "alert", COOLDOWN: "coffee", DONE: "spark" };
const WORKING = new Set<VisualState>(["PLANNING", "CODING", "TESTING", "REVIEWING", "SPEC_GUARDIAN", "LEAD_REVIEW", "RETRYING"]);
const DONE_EVENTS = new Set<OfficeEvent["event"]>(["HANDOFF_CREATED", "TASK_DONE"]);

export function deriveCrew(snapshot: Snapshot, events: readonly OfficeEvent[], now: number, opts: { stopInFlight?: boolean } = {}): CrewModel {
  const v2 = deriveOffice(snapshot, events, now, opts);
  const team = deriveTeam(snapshot, events, now);
  const stopping = v2.mood === "STOPPING";

  const recentDone = new Map<string, number>();
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    const t = Date.parse(e.timestamp);
    if (now - t > DONE_FLASH_MS) break;
    if (e.worker && DONE_EVENTS.has(e.event) && !recentDone.has(e.worker)) recentDone.set(e.worker, t);
  }

  const workers = team.workers.filter((w) => w.n <= 2).map((w) => workerActor(w, v2, now, stopping, recentDone.has(w.id)));
  const manager = managerActor(team.manager, v2, stopping);
  const drawn = new Set([manager.id, ...workers.map((w) => w.id)]);
  return { manager, workers, hidden: team.workers.length - workers.length, packets: packets(snapshot, events, now, team, drawn), team, mood: v2.mood, commitFlash: v2.commitFlash };
}

function workerActor(w: WorkerView, v2: OfficeModel, now: number, stopping: boolean, doneFresh: boolean): ActorModel {
  let visual = VISUAL_BY_ACTIVITY[w.activity];
  // the V2 takeover moment belongs to the instance that now holds the task
  if (w.takeover && visual === "CODING" && v2.characters[w.provider].visual === "ESCALATION") visual = "ESCALATION";
  if (w.state === "IDLE" && doneFresh) visual = "DONE";
  const st = v2.characters[w.provider];
  let bubble = BUBBLE_TR[visual] ?? null;
  if (visual === "COOLDOWN" && st.cooldownRemainingMs !== null) bubble = formatCountdown(st.cooldownRemainingMs);
  if (visual === "RETRYING") bubble = "retry";
  const finishing = stopping && WORKING.has(visual);
  const label = [LABEL_TR[visual], w.takeover && visual !== "ESCALATION" ? "TAKEOVER" : null, finishing ? "BİTİRİYOR" : null].filter(Boolean).join(" · ");
  return {
    id: w.id,
    provider: w.provider,
    n: w.n,
    manager: false,
    visual,
    // a worker held "here" while its work is verified sits at its desk; DONE stays where it is
    station: visual === "WAITING" ? "desk" : STATION_BY_VISUAL[visual],
    label,
    bubble,
    icon: ICON[visual] ?? null,
    tone: TONE[visual],
    task: w.task,
    idleSpot: visual === "IDLE" ? (w.n > 1 ? "desk" : idleSpot(w.provider, now)) : null,
    finishing,
    doneFresh: visual === "DONE",
  };
}

function managerActor(m: ManagerView, v2: OfficeModel, stopping: boolean): ActorModel {
  const visual: VisualState = m.state === "REVIEWING" || m.state === "TRIAGE" ? "LEAD_REVIEW" : m.state === "BLOCKED" ? "BLOCKED" : m.state === "COOLDOWN" ? "COOLDOWN" : "IDLE";
  const label = m.state === "TRIAGE" ? "TRIAGE" : m.state === "REVIEWING" ? "KARAR VERİYOR" : m.state === "BLOCKED" ? "İNSAN KARARI" : m.state === "COOLDOWN" ? "COOLDOWN" : "İZLİYOR";
  const cool = v2.characters[m.provider].cooldownRemainingMs;
  return {
    id: "manager",
    provider: m.provider,
    n: 0,
    manager: true,
    visual,
    station: "lead",
    label: stopping && visual === "LEAD_REVIEW" ? `${label} · BİTİRİYOR` : label,
    bubble: m.state === "TRIAGE" ? "triage" : m.state === "REVIEWING" ? "karar" : m.state === "BLOCKED" ? "blok" : m.state === "COOLDOWN" && cool !== null ? formatCountdown(cool) : null,
    icon: m.state === "BLOCKED" ? "alert" : m.state === "COOLDOWN" ? "coffee" : null,
    tone: m.state === "BLOCKED" ? "error" : m.state === "COOLDOWN" ? "warn" : m.state === "IDLE" ? "neutral" : "work",
    task: m.target,
    idleSpot: null,
    finishing: stopping && visual === "LEAD_REVIEW",
    doneFresh: false,
  };
}

/** Recent team messages between two drawn actors fly as a packet (assignments down, handoffs/results up). */
function packets(s: Snapshot, events: readonly OfficeEvent[], now: number, team: TeamView, drawn: Set<string>): CrewPacket[] {
  const recent: OfficeEvent[] = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const t = Date.parse(events[i]!.timestamp);
    if (now - t > HANDOFF_FLIGHT_MS) break;
    if (t <= now) recent.unshift(events[i]!);
  }
  if (!recent.length) return [];
  const resolve = (a: ActorRef, task: string | null): string | null => {
    if (a.kind === "manager") return "manager";
    if (a.kind === "governor") return "governor";
    if (a.kind !== "worker" || !a.provider) return null;
    if (a.id.includes("#")) return drawn.has(a.id) ? a.id : null;
    // a provider without an instance: the instance working on that task, else the first one
    const w = team.workers.find((x) => x.provider === a.provider && x.task === task && drawn.has(x.id)) ?? team.workers.find((x) => x.provider === a.provider && drawn.has(x.id));
    return w?.id ?? null;
  };
  const out: CrewPacket[] = [];
  for (const m of deriveMessages(s, recent)) {
    if (!["ASSIGN", "HANDOFF", "ESCALATION", "WAIT", "RESULT"].includes(m.kind)) continue;
    const from = resolve(m.from, m.task);
    const to = resolve(m.to, m.task);
    if (!from || !to || from === to) continue;
    const progress = (now - Date.parse(m.at)) / HANDOFF_FLIGHT_MS;
    if (progress < 0 || progress > 1) continue;
    out.push({ id: m.id, from, to, kind: m.kind as CrewPacket["kind"], color: from === "governor" ? "governor" : from === "manager" ? "manager" : (m.from.provider ?? "claude"), progress });
  }
  return out.slice(0, 6);
}
