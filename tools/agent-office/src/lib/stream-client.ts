// SSE client with bounded memory and reconnect. Transport-agnostic (the EventSource factory is injected) so the
// reconnect and de-duplication behaviour is unit-tested without a browser.
import { StreamMessageSchema, type Snapshot } from "../../shared/snapshot";
import { compareEvents, type OfficeEvent } from "../../shared/events";
import type { ControlState } from "../../shared/control";

export const CLIENT_MAX_EVENTS = 500;

export type ConnectionState = "connecting" | "open" | "reconnecting";

export interface StreamState {
  snapshot: Snapshot | null;
  events: OfficeEvent[];
  /** Control-plane state (null until the bridge sends it; read-only bridges never do). */
  control: ControlState | null;
  connection: ConnectionState;
  malformed: number;
  reconnects: number;
}

export interface EventSourceLike {
  addEventListener(type: string, fn: (e: { data: string }) => void): void;
  onerror: ((e: never) => void) | null;
  onopen: ((e: never) => void) | null;
  close(): void;
}

export interface StreamClientOptions {
  url: string;
  create: (url: string) => EventSourceLike;
  onChange: (s: StreamState) => void;
  schedule?: (fn: () => void, ms: number) => unknown;
  maxEvents?: number;
}

export function backoffMs(attempt: number): number {
  return Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4));
}

/** Merge new events into a bounded, ordered, duplicate-free list. Returns a new array. */
export function mergeEvents(current: readonly OfficeEvent[], incoming: readonly OfficeEvent[], max = CLIENT_MAX_EVENTS): OfficeEvent[] {
  if (!incoming.length) return current as OfficeEvent[];
  const ids = new Set(current.map((e) => e.id));
  const fresh = incoming.filter((e) => !ids.has(e.id) && (ids.add(e.id), true));
  if (!fresh.length) return current as OfficeEvent[];
  const merged = [...current, ...fresh].sort(compareEvents);
  return merged.length > max ? merged.slice(merged.length - max) : merged;
}

export class StreamClient {
  private state: StreamState = { snapshot: null, events: [], control: null, connection: "connecting", malformed: 0, reconnects: 0 };
  private source: EventSourceLike | null = null;
  private attempt = 0;
  private closed = false;

  constructor(private readonly opts: StreamClientOptions) {}

  get current(): StreamState {
    return this.state;
  }

  connect(): void {
    if (this.closed) return;
    const cursor = this.state.events.at(-1)?.id;
    const src = this.opts.create(cursor ? `${this.opts.url}?since=${encodeURIComponent(cursor)}` : this.opts.url);
    this.source = src;
    src.onopen = () => {
      this.attempt = 0;
      this.set({ connection: "open" });
    };
    src.onerror = () => {
      // we own reconnection (with backoff and a resume cursor), so the browser's built-in retry is cancelled
      src.close();
      if (this.closed || this.source !== src) return;
      this.source = null;
      this.set({ connection: "reconnecting", reconnects: this.state.reconnects + 1 });
      const schedule = this.opts.schedule ?? ((fn, ms) => setTimeout(fn, ms));
      schedule(() => this.connect(), backoffMs(this.attempt++));
    };
    const handle = (e: { data: string }) => this.receive(e.data);
    src.addEventListener("snapshot", handle);
    src.addEventListener("events", handle);
    src.addEventListener("control", handle);
  }

  close(): void {
    this.closed = true;
    this.source?.close();
    this.source = null;
  }

  receive(data: string): void {
    let parsed;
    try {
      parsed = StreamMessageSchema.safeParse(JSON.parse(data));
    } catch {
      parsed = null;
    }
    if (!parsed?.success) {
      this.set({ malformed: this.state.malformed + 1 });
      return;
    }
    const msg = parsed.data;
    if (msg.type === "snapshot") this.set({ snapshot: msg.snapshot, connection: "open" });
    else if (msg.type === "control") this.set({ control: msg.control, connection: "open" });
    else this.set({ events: mergeEvents(this.state.events, msg.events, this.opts.maxEvents ?? CLIENT_MAX_EVENTS), connection: "open" });
  }

  private set(patch: Partial<StreamState>): void {
    this.state = { ...this.state, ...patch };
    this.opts.onChange(this.state);
  }
}
