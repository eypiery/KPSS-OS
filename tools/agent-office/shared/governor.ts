// Read-only mirror of the orchestrator's Budget/Limit Governor (.agent-orchestration/scripts/lib/governor.mjs):
// the same window, the same levels, the same "room again at" rule — computed from the records the orchestrator writes
// (config › governor, state/budget/calls.jsonl, state/provider-health.json, state/governor.json). Nothing is
// estimated: a provider without a configured limit shows its measured calls and no cap. The limits are INTERNAL
// conservative ceilings, never a subscription quota.
import { z } from "zod";
import { PROVIDERS, type ProviderId } from "./events";
import type { GovernorProvider, GovernorState, RunnerActive } from "./snapshot";

const H = 3_600_000;

/** config/orchestration.json › governor (loose: only the keys the office reads). */
export const RawGovernorConfigSchema = z
  .object({
    windowHours: z.number().positive().optional(),
    workers: z.record(z.string(), z.unknown()).optional(),
    budget: z.record(z.string(), z.unknown()).optional(),
    conserve: z.object({ claudeFallbackAfterMinutes: z.number().nonnegative().optional() }).passthrough().optional(),
  })
  .passthrough();
export type RawGovernorConfig = z.infer<typeof RawGovernorConfigSchema>;

const BudgetEntrySchema = z.object({ callsPerWindow: z.number().int().positive(), managerReserve: z.number().int().nonnegative().optional(), conserveAtPercent: z.number().positive().max(100).optional() }).passthrough();

/** One ledger line (state/budget/calls.jsonl). */
export const LedgerRowSchema = z.object({ at: z.string(), provider: z.string(), kind: z.enum(["manager", "worker"]).optional(), role: z.string().optional() }).passthrough();
export interface LedgerCall {
  at: number;
  provider: ProviderId;
  kind: "manager" | "worker";
}

export function ledgerCall(raw: unknown): LedgerCall | null {
  const r = LedgerRowSchema.safeParse(raw);
  if (!r.success) return null;
  const at = Date.parse(r.data.at);
  if (Number.isNaN(at) || !(PROVIDERS as readonly string[]).includes(r.data.provider)) return null;
  return { at, provider: r.data.provider as ProviderId, kind: r.data.kind ?? (r.data.role === "lead" ? "manager" : "worker") };
}

export interface GovernorInput {
  config: RawGovernorConfig | null;
  /** roles.lead.providers[0] — the provider whose budget keeps the Manager's reserve. */
  managerProvider?: ProviderId | null;
  slots?: number | null;
  calls: readonly LedgerCall[];
  cooldowns?: Partial<Record<ProviderId, { until: string; reason: string | null }>>;
  waits?: GovernorState["waits"];
  now: number;
}

/** null when the orchestrator has no governor block (an orchestrator from before the Claude Manager). */
export function computeGovernor(inp: GovernorInput): GovernorState | null {
  if (!inp.config) return null;
  const windowHours = inp.config.windowHours ?? 5;
  const win = windowHours * H;
  const cp: ProviderId = inp.managerProvider ?? "claude";
  const providers = {} as Record<ProviderId, GovernorProvider>;
  for (const p of PROVIDERS) {
    const calls = inp.calls.filter((c) => c.provider === p && c.at > inp.now - win && c.at <= inp.now);
    const used = calls.length;
    const managerUsed = calls.filter((c) => c.kind === "manager").length;
    const b = BudgetEntrySchema.safeParse(inp.config.budget?.[p]);
    const wc = inp.config.workers?.[p];
    const cool = inp.cooldowns?.[p];
    const coolLive = cool && Date.parse(cool.until) > inp.now ? cool : null;
    const base = { used, managerUsed, workerUsed: used - managerUsed, workerCap: Number.isInteger(wc) && (wc as number) >= 1 ? (wc as number) : null, cooldownUntil: coolLive?.until ?? null, cooldownReason: coolLive?.reason ?? null };
    if (!b.success) {
      providers[p] = { ...base, cap: null, reserve: 0, conserveAt: null, level: "OK", workerRoomAt: null };
      continue;
    }
    const cap = b.data.callsPerWindow;
    const reserve = b.data.managerReserve ?? 0;
    const conserveAt = Math.ceil((cap * (b.data.conserveAtPercent ?? 100)) / 100);
    const level = used >= cap ? "EXHAUSTED" : used >= cap - reserve ? "MANAGER_ONLY" : used >= conserveAt ? "CONSERVE" : "OK";
    const times = calls.map((c) => c.at).sort((a, z2) => a - z2);
    const limit = cap - reserve;
    const workerRoomAt = used < limit ? null : new Date(times[used - limit]! + win).toISOString();
    providers[p] = { ...base, cap, reserve, conserveAt, level, workerRoomAt };
  }
  return {
    limitKind: "internal-conservative",
    windowHours,
    conserveProvider: cp,
    conserving: providers[cp].cap !== null && providers[cp].level !== "OK",
    slots: inp.slots ?? null,
    claudeFallbackAfterMinutes: inp.config.conserve?.claudeFallbackAfterMinutes ?? null,
    providers,
    waits: (inp.waits ?? []).slice(0, 50),
  };
}

/** Worker instances a provider shows: its cap, or every instance actually seen, whichever is larger (at least one). */
export function instanceCount(p: ProviderId, gov: GovernorState | null | undefined, active: readonly RunnerActive[] = [], seen: readonly string[] = []): number {
  const ids = [...active.map((a) => a.worker), ...seen].filter((w): w is string => !!w && w.startsWith(`${p}#`));
  const highest = Math.max(0, ...ids.map((w) => Number(w.split("#")[1]) || 0));
  return Math.max(1, gov?.providers[p].workerCap ?? 1, highest);
}
