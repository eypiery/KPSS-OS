import { describe, expect, it, vi } from "vitest";
import { DEMO_SCRIPT, DemoAdapter } from "../server/adapters/demo";
import { OfficeEventSchema, type OfficeEvent } from "../shared/events";
import { SnapshotSchema } from "../shared/snapshot";
import { CLIENT_MAX_EVENTS, StreamClient, backoffMs, mergeEvents, type EventSourceLike } from "../src/lib/stream-client";

describe("demo source", () => {
  const noSchedule = () => setTimeout(() => {}, 1e9);

  it("plays the whole story with valid events and snapshots, clearly labelled demo", () => {
    let now = Date.parse("2026-10-05T19:00:00Z");
    const a = new DemoAdapter({ now: () => (now += 500), schedule: noSchedule });
    const seen = new Set<string>();
    for (let i = 0; i < DEMO_SCRIPT.length; i++) {
      const e = a.tick();
      expect(OfficeEventSchema.safeParse(e).success).toBe(true);
      expect(e.id.startsWith("demo-")).toBe(true);
      expect(e.metadata?.demo).toBe(true);
      seen.add(e.event);
      const s = a.getSnapshot();
      expect(SnapshotSchema.safeParse(s).success).toBe(true);
      expect(s.source.mode).toBe("demo");
      expect(s.source.label).toBe("DEMO DATA");
    }
    for (const required of ["IMPLEMENTATION_STARTED", "REVIEW_STARTED", "RETRY", "ESCALATION", "PROVIDER_COOLDOWN", "COMMIT_CREATED", "SLICE_DONE", "BLOCKED", "HANDOFF_CREATED"]) {
      expect(seen.has(required)).toBe(true);
    }
  });

  it("shows Codex idle while the others work, then loops back to a clean state", () => {
    const a = new DemoAdapter({ schedule: noSchedule });
    for (let i = 0; i < 17; i++) a.tick(); // through Gemini's first implementation
    const s = a.getSnapshot();
    expect(s.providers.gemini.activity).toBe("IMPLEMENTING");
    expect(s.providers.codex.activity).toBe("IDLE");
    for (let i = 17; i < DEMO_SCRIPT.length; i++) a.tick();
    expect(a.getSnapshot().metrics).toEqual({ retries: 0, escalations: 0, commits: 0 });
    expect(a.tick().id.startsWith("demo-1-")).toBe(true);
  });
});

class FakeES implements EventSourceLike {
  static all: FakeES[] = [];
  onerror: ((e: never) => void) | null = null;
  onopen: ((e: never) => void) | null = null;
  closed = false;
  listeners = new Map<string, (e: { data: string }) => void>();
  constructor(public url: string) {
    FakeES.all.push(this);
  }
  addEventListener(type: string, fn: (e: { data: string }) => void) {
    this.listeners.set(type, fn);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: unknown) {
    this.listeners.get(type)?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
  }
}

const mk = (i: number): OfficeEvent => ({ id: `e-${String(i).padStart(5, "0")}`, timestamp: new Date(Date.parse("2026-10-05T19:00:00Z") + i).toISOString(), event: "PROVIDER_CALL", provider: "gemini" });

describe("stream client (SSE reconnect)", () => {
  it("reconnects with backoff and resumes from the last event id", () => {
    FakeES.all = [];
    const scheduled: [() => void, number][] = [];
    const onChange = vi.fn();
    const c = new StreamClient({ url: "/api/stream", create: (u) => new FakeES(u), onChange, schedule: (fn, ms) => scheduled.push([fn, ms]) });
    c.connect();
    const first = FakeES.all[0]!;
    first.onopen?.(undefined as never);
    first.emit("events", { type: "events", events: [mk(1), mk(2)], cursor: "e-00002" });
    expect(c.current.connection).toBe("open");

    first.onerror?.(undefined as never);
    expect(first.closed).toBe(true);
    expect(c.current.connection).toBe("reconnecting");
    expect(scheduled[0]![1]).toBe(backoffMs(0));
    scheduled[0]![0]();
    expect(FakeES.all[1]!.url).toBe("/api/stream?since=e-00002");

    FakeES.all[1]!.onerror?.(undefined as never);
    expect(scheduled[1]![1]).toBe(backoffMs(1));
    expect(backoffMs(1)).toBeGreaterThan(backoffMs(0));
    expect(backoffMs(99)).toBe(15_000);
    expect(c.current.reconnects).toBe(2);
    c.close();
  });

  it("ignores malformed messages and duplicate events", () => {
    const c = new StreamClient({ url: "/s", create: (u) => new FakeES(u), onChange: () => {} });
    c.receive("{nope");
    c.receive(JSON.stringify({ type: "events", events: [{ id: "x", event: "BAD" }], cursor: null }));
    expect(c.current.malformed).toBe(2);
    c.receive(JSON.stringify({ type: "events", events: [mk(1), mk(1), mk(2)], cursor: null }));
    c.receive(JSON.stringify({ type: "events", events: [mk(2)], cursor: null }));
    expect(c.current.events.map((e) => e.id)).toEqual(["e-00001", "e-00002"]);
  });

  it("keeps client memory bounded", () => {
    let list: OfficeEvent[] = [];
    for (let i = 0; i < 2000; i += 100) list = mergeEvents(list, Array.from({ length: 100 }, (_, k) => mk(i + k)));
    expect(list).toHaveLength(CLIENT_MAX_EVENTS);
    expect(list.at(-1)!.id).toBe("e-01999");
  });
});
