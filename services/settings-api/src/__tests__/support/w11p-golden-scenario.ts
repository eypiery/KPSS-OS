/**
 * W11-P golden scenario (WAVE11_EXECUTION_BRIEF §4 "W11-P", tests (1) and (2)).
 *
 * One scripted HTTP sequence over the real settings-api routes. It was run once against the UNMODIFIED routes at
 * slice start (HEAD dba206a, before the scheduler split) for both repository adapters; the captured status codes and
 * raw response bodies are pinned as literals in `refresh-schedule-split.test.ts` (the 4 internal routes) and
 * `backup-markers-compat.test.ts` (export → import round trip). After the split the same sequence must reproduce
 * those bytes exactly. The only normalisation is `maskServerClock`: the backup bodies carry the aggregate's
 * `createdAt` / `updatedAt`, which are server-clock values (`now()`), never scheduler markers.
 */

import { expect } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createSettingsApp, type SettingsAppInstance } from "../../app.js";
import type { ISettingsRepository } from "../../domain/types.js";

export const GOLDEN_SECRET = "w11-p-golden-service-secret";
export const U1 = "a1a1a1a1-0000-4000-8000-000000000001";
export const U2 = "a2a2a2a2-0000-4000-8000-000000000002";
export const U3 = "a3a3a3a3-0000-4000-8000-000000000003";
export const U4 = "a4a4a4a4-0000-4000-8000-000000000004";
export const UX = "afafafaf-0000-4000-8000-0000000000ff";
const TOKENS: Record<string, string> = { [U1]: "w11p-tok-1", [U2]: "w11p-tok-2", [U3]: "w11p-tok-3", [U4]: "w11p-tok-4" };

/** [step, HTTP status, raw response body] */
export type GoldenStep = readonly [string, number, string];

export interface GoldenScenarioResult {
  internal: GoldenStep[];
  backup: GoldenStep[];
}

export function maskServerClock(body: string): string {
  return body.replace(/"(createdAt|updatedAt)":"[^"]*"/g, '"$1":"<server-clock>"');
}

/** Starts a settings-api on an ephemeral port over `repository`. */
export async function startGoldenApp(repository: ISettingsRepository): Promise<{ app: SettingsAppInstance; base: string }> {
  const verifier = new TestTokenVerifier();
  for (const [sub, tok] of Object.entries(TOKENS)) {
    verifier.registerMockToken(tok, { sub, email: `${sub.slice(0, 4)}@kpss.test`, role: "authenticated" });
  }
  const app = createSettingsApp({
    config: { port: 0, environment: "test", serviceName: "w11p", serviceSecret: GOLDEN_SECRET },
    verifier,
    repository,
  });
  const { port } = await app.server.listen(0);
  return { app, base: `http://127.0.0.1:${port}` };
}

/** Runs the scripted sequence on an EMPTY repository. */
export async function runGoldenScenario(base: string): Promise<GoldenScenarioResult> {
  const svc = { "x-service-auth": GOLDEN_SECRET, "Content-Type": "application/json" };
  const user = (u: string) => ({ Authorization: `Bearer ${TOKENS[u]}`, "Content-Type": "application/json" });
  const internal: GoldenStep[] = [];
  const backup: GoldenStep[] = [];
  /** Records the step (masked when asked) and returns the RAW body. */
  const rec = async (into: GoldenStep[], step: string, res: Response, mask = false): Promise<string> => {
    const text = await res.text();
    into.push([step, res.status, mask ? maskServerClock(text) : text]);
    return text;
  };
  const slice = (date: string | null, attempt: string | null, theme: "dark" | "light") => ({
    examDate: "2026-10-04",
    targetNetTotal: 90,
    targetNets: { matematik: 20.5, turkce: 25 },
    dailyReviewCap: 40,
    srDebtThreshold: 15,
    theme,
    lastRefreshDate: date,
    lastRefreshAttemptAt: attempt,
  });

  // Setup (not captured): three restored users + one default user.
  for (const [u, s] of [
    [U1, slice("2026-08-20", "2026-08-20T03:00:00.000Z", "dark")],
    [U2, slice(null, null, "light")],
    [U3, slice("2026-08-27", "2026-08-19T01:30:00.000Z", "dark")],
  ] as const) {
    const r = await fetch(`${base}/v1/settings/import`, { method: "PUT", headers: user(u), body: JSON.stringify(s) });
    expect(r.status).toBe(200);
  }
  const d = await fetch(`${base}/v1/settings/default`, { method: "POST", headers: user(U4), body: "{}" });
  expect(d.status).toBe(200);

  const markers = (u: string) => fetch(`${base}/v1/internal/settings/refresh-markers?userId=${u}`, { headers: svc });
  const post = (path: string, b: unknown) =>
    fetch(`${base}/v1/internal/settings/${path}`, { method: "POST", headers: svc, body: JSON.stringify(b) });

  await rec(internal, "markers U1", await markers(U1));
  await rec(internal, "markers U2", await markers(U2));
  await rec(internal, "markers unknown", await markers(UX));
  await rec(internal, "candidates p=[U3] pl=1 tl=10 today=08-27", await post("refresh-candidates", { today: "2026-08-27", priorityUserIds: [U3], priorityLimit: 1, totalLimit: 10 }));
  await rec(internal, "candidates p=[] pl=0 tl=2 today=08-28", await post("refresh-candidates", { today: "2026-08-28", priorityUserIds: [], priorityLimit: 0, totalLimit: 2 }));
  await rec(internal, "success U2 08-27", await post("refresh-success", { userId: U2, date: "2026-08-27" }));
  await rec(internal, "markers U2 after success", await markers(U2));
  await rec(internal, "candidates p=[] pl=0 tl=10 today=08-27", await post("refresh-candidates", { today: "2026-08-27", priorityUserIds: [], priorityLimit: 0, totalLimit: 10 }));
  await rec(internal, "attempt U3", await post("refresh-attempt", { userId: U3 }));
  await rec(internal, "candidates p=[U1,U3] pl=5 tl=10 today=08-28", await post("refresh-candidates", { today: "2026-08-28", priorityUserIds: [U1, U3], priorityLimit: 5, totalLimit: 10 }));
  await rec(internal, "candidates p=[U3,U3] pl=1 tl=3 today=08-28", await post("refresh-candidates", { today: "2026-08-28", priorityUserIds: [U3, U3], priorityLimit: 1, totalLimit: 3 }));
  await rec(internal, "attempt unknown", await post("refresh-attempt", { userId: UX }));
  await rec(internal, "success unknown", await post("refresh-success", { userId: UX, date: "2026-08-28" }));
  await rec(internal, "markers unknown after writes", await markers(UX));
  await rec(internal, "markers U4 default", await markers(U4));
  await rec(internal, "success U4 08-28", await post("refresh-success", { userId: U4, date: "2026-08-28" }));
  await rec(internal, "markers U4 after success", await markers(U4));

  // Backup round trip: the exported body is sent back verbatim as the import body.
  const ex1Raw = await rec(backup, "export U1", await fetch(`${base}/v1/settings/export`, { headers: user(U1) }), true);
  await rec(backup, "import U1 from export", await fetch(`${base}/v1/settings/import`, { method: "PUT", headers: user(U1), body: ex1Raw }), true);
  await rec(backup, "export U1 after import", await fetch(`${base}/v1/settings/export`, { headers: user(U1) }), true);
  await rec(backup, "markers U1 after import", await markers(U1));
  const ex2Raw = await rec(backup, "export U2", await fetch(`${base}/v1/settings/export`, { headers: user(U2) }), true);
  await rec(backup, "import U2 from export", await fetch(`${base}/v1/settings/import`, { method: "PUT", headers: user(U2), body: ex2Raw }), true);
  await rec(backup, "markers U2 after import", await markers(U2));
  return { internal, backup };
}
