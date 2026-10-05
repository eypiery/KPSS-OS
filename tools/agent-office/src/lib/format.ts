import type { OfficeEvent } from "../../shared/events";

export const NA = "N/A";

export function clock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("en-GB", { hour12: false });
}

export function duration(ms: number | null | undefined): string {
  if (ms == null) return NA;
  const s = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

export function since(iso: string | null | undefined, now: number): string {
  if (!iso) return NA;
  return duration(Math.max(0, now - Date.parse(iso)));
}

export function shortSha(sha: string | null | undefined): string {
  return sha ? sha.slice(0, 7) : NA;
}

export function num(n: number | null | undefined): string {
  return n == null ? NA : String(n);
}

/** One-line detail for the event stream, built only from fields the event actually carries. */
export function eventDetail(e: OfficeEvent): string {
  const parts: string[] = [];
  if (e.task) parts.push(e.task);
  else if (e.slice) parts.push(e.slice);
  if (e.event === "ESCALATION" && e.fromProvider && e.toProvider) parts.push(`${e.fromProvider} → ${e.toProvider}`);
  if (e.attempt != null && (e.event === "RETRY" || e.event === "TASK_STARTED" || e.event === "TEST_FAILED")) parts.push(`attempt ${e.attempt}${e.maxAttempts ? `/${e.maxAttempts}` : ""}`);
  if (e.commit) parts.push(e.commit.slice(0, 7));
  // the orchestrator's transition notes often repeat the attempt ("attempt 2/3"); show it once
  if (e.message && !parts.includes(e.message) && !(/^attempt \d/.test(e.message) && parts.some((p) => p.startsWith("attempt ")))) parts.push(e.message);
  return parts.join(" · ");
}

/** 00:32:18 — uptime / elapsed in a fixed-width clock form. */
export function hms(ms: number | null | undefined): string {
  if (ms == null) return NA;
  const s = Math.floor(Math.max(0, ms) / 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** "W4" for a numeric wave, the raw value otherwise. */
export function waveLabel(w: number | string | null | undefined): string {
  if (w === null || w === undefined || w === "") return "—";
  return typeof w === "number" || /^\d+$/.test(w) ? `W${w}` : String(w);
}

/** The task id without its slice prefix (W4-I-T02 → T02) when it has one. */
export function shortTask(task: string | null | undefined, slice: string | null | undefined): string {
  if (!task) return "—";
  return slice && task.startsWith(`${slice}-`) ? task.slice(slice.length + 1) : task;
}

export const humanize = (s: string) => s.replace(/_/g, " ");
