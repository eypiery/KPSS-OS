// The only interface the HTTP layer knows. Implementations READ, NORMALIZE and STREAM; there is deliberately
// no method that writes, executes, claims, starts, stops, authorizes or mutates anything.
import type { OfficeEvent, ProviderId } from "../shared/events";
import type { ProviderState, Snapshot } from "../shared/snapshot";

export interface OrchestratorAdapter {
  readonly mode: "demo" | "local";
  start(): Promise<void>;
  close(): Promise<void>;
  getSnapshot(): Snapshot;
  getSession(): Snapshot["session"];
  getTasks(): TaskSummary[];
  getProviders(): Record<ProviderId, ProviderState>;
  getEventsSince(cursor: string | null): { events: OfficeEvent[]; cursor: string | null };
  /** Called after every refresh with the newest snapshot and the events that arrived since the last call. */
  subscribe(listener: (update: AdapterUpdate) => void): () => void;
}

export interface AdapterUpdate {
  snapshot: Snapshot;
  events: OfficeEvent[];
}

export interface TaskSummary {
  id: string;
  title: string | null;
  wave: number | string | null;
  slice: string | null;
  status: string;
  attempt: number | null;
  provider: ProviderId | null;
  commit: string | null;
}

export class Listeners<T> {
  private readonly set = new Set<(v: T) => void>();
  add(fn: (v: T) => void): () => void {
    this.set.add(fn);
    return () => this.set.delete(fn);
  }
  emit(v: T): void {
    for (const fn of this.set) {
      try {
        fn(v);
      } catch {
        /* a broken listener never stops the stream for the others */
      }
    }
  }
}
