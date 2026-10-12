// Bounded, de-duplicated, ordered event buffer. Memory never grows past `max` events.
import { compareEvents, parseEvents, type OfficeEvent } from "../shared/events";

export interface AddResult {
  added: OfficeEvent[];
  duplicates: number;
  rejected: { index: number; reason: string }[];
}

export class EventStore {
  private events: OfficeEvent[] = [];
  private readonly ids = new Set<string>();

  constructor(private readonly max = 1000) {}

  /** Validates, drops duplicates (by id), keeps chronological order and trims to the newest `max`. */
  add(raw: unknown[]): AddResult {
    const { events, rejected } = parseEvents(raw);
    const added: OfficeEvent[] = [];
    let duplicates = 0;
    for (const e of events) {
      if (this.ids.has(e.id)) {
        duplicates++;
        continue;
      }
      this.ids.add(e.id);
      added.push(e);
    }
    if (added.length) {
      this.events.push(...added);
      this.events.sort(compareEvents);
      if (this.events.length > this.max) {
        for (const old of this.events.splice(0, this.events.length - this.max)) this.ids.delete(old.id);
      }
    }
    added.sort(compareEvents);
    return { added, duplicates, rejected };
  }

  all(): OfficeEvent[] {
    return [...this.events];
  }

  /** Events after the given cursor (an event id). Unknown cursor → the whole buffer (the client re-syncs). */
  since(cursor: string | null): OfficeEvent[] {
    if (!cursor) return this.all();
    const i = this.events.findIndex((e) => e.id === cursor);
    return i === -1 ? this.all() : this.events.slice(i + 1);
  }

  cursor(): string | null {
    return this.events.at(-1)?.id ?? null;
  }

  get size(): number {
    return this.events.length;
  }
}
