/**
 * W3-N2 — the selected-Preparation ROUND TRIP: user → selected Preparation (BFF adapter) → migrated baseline (Read API
 * client) → the same user.
 *
 * One stub of the Spring Preparation owner serves BOTH accepted routes from ONE owner state, each with its own caller rule
 * (as the real owner does): `GET /v1/internal/preparation/selected` for the BFF workload `core` + the user's own bearer
 * token (exactly-empty request), `GET /v1/internal/preparation/migrated-baseline?userId=` for the `read-api` workload only.
 * The REAL BFF adapter and the REAL Read API baseline client talk to it over HTTP. Proven:
 *   - a migrated learner's selection resolves to a Preparation of THAT learner whose id is exactly the migrated baseline the
 *     Read API resolves for the same learner (the two Node readers agree on one owner fact; neither derives it);
 *   - two learners never see each other's Preparation (the token decides the subject; no id is sent);
 *   - a learner with a baseline but NO selection gets the typed `none` — the adapter does not fall back to the baseline;
 *   - the Read API caller cannot use the selected route and the BFF caller cannot use the baseline route.
 *
 * Honest scope: the owner here is a STAND-IN with fixed state. The real Spring route (Wave 3 S3) and the end-to-end run on a
 * real Spring platform (Wave 3 N6) are separate items.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMigratedBaselineClient } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { createSelectedPreparationAdapter, type SelectedPreparationDeps } from "../lib/preparation/selected-preparation";

const CORE_SECRET = "synthetic-w3n2-core-to-spring";
const READ_API_SECRET = "synthetic-w3n2-read-api-to-spring";
const U = "00000000-0000-4000-8000-0000000c0101";
const V = "00000000-0000-4000-8000-0000000c0102";
const W = "00000000-0000-4000-8000-0000000c0103"; // migrated, but no selection
const TOKENS: Record<string, string> = { "token-u": U, "token-v": V, "token-w": W };
const BASELINE: Record<string, string> = {
  [U]: "00000000-0000-4000-8000-0000000d0101",
  [V]: "00000000-0000-4000-8000-0000000d0102",
  [W]: "00000000-0000-4000-8000-0000000d0103",
};
const SELECTED: Record<string, string> = { [U]: BASELINE[U], [V]: BASELINE[V] };
const EXAM_VERSION = "00000000-0000-4000-8000-0000000e0001";
const CURRICULUM_VERSION = "00000000-0000-4000-8000-0000000e0002";

const calls: Array<{ path: string; caller: string | undefined }> = [];

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function owner(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://owner");
  const caller = req.headers["x-service-caller"] as string | undefined;
  const credential = req.headers["x-service-auth"];
  calls.push({ path: url.pathname, caller });
  const forbidden = () => send(res, 403, { code: "FORBIDDEN", category: "FORBIDDEN", message: "denied" });

  if (url.pathname === "/v1/internal/preparation/selected") {
    if (caller !== "core" || credential !== CORE_SECRET) return forbidden();
    if (url.search !== "") return send(res, 400, { code: "VALIDATION", category: "VALIDATION" }); // exactly-empty request
    const token = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
    const user = TOKENS[token];
    if (!user) return send(res, 401, { code: "UNAUTHENTICATED", category: "UNAUTHENTICATED" });
    const id = SELECTED[user];
    if (!id) return send(res, 404, { code: "NO_SELECTED_PREPARATION", category: "NOT_FOUND", message: "none" });
    return send(res, 200, {
      preparation: { id, userId: user, examVersionId: EXAM_VERSION, curriculumVersionId: CURRICULUM_VERSION, origin: "migration_baseline", createdAt: "2026-10-01T09:00:00Z" },
    });
  }
  if (url.pathname === "/v1/internal/preparation/migrated-baseline") {
    if (caller !== "read-api" || credential !== READ_API_SECRET) return forbidden();
    const user = url.searchParams.get("userId") ?? "";
    const id = BASELINE[user];
    if (!id) return send(res, 404, { code: "NO_MIGRATED_BASELINE_PREPARATION", category: "NOT_FOUND" });
    return send(res, 200, { userId: user, preparationId: id, origin: "migration_baseline" });
  }
  send(res, 404, { code: "NOT_FOUND", category: "NOT_FOUND" });
}

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer(owner);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

function bffFor(token: string, user: string, secret = CORE_SECRET) {
  const deps: SelectedPreparationDeps = {
    env: { SELECTED_PREPARATION_ADAPTER: "on", SPRING_PLATFORM_BASE_URL: base, SPRING_PLATFORM_CORE_SERVICE_SECRET: secret },
    fetch: (input, init) => fetch(input, init),
    currentUser: async () => ({ id: user }),
    userToken: async () => token,
  };
  return createSelectedPreparationAdapter(deps);
}

const readApi = () => createMigratedBaselineClient({ baseUrl: base, credential: READ_API_SECRET, timeoutMs: 2000, maxAttempts: 1 });

describe("W3-N2 round trip: user → selected → migrated baseline → same user", () => {
  it.each([
    ["token-u", U],
    ["token-v", V],
  ])("%s: the selection is the learner's own migrated baseline", async (token, user) => {
    const selected = await bffFor(token, user).require();
    expect(selected.userId).toBe(user);
    expect(selected.origin).toBe("migration_baseline");
    const baseline = await readApi().resolveMigratedBaseline(selected.userId);
    expect(baseline).toMatchObject({ outcome: "SUCCESS", userId: user, preparationId: selected.id });
  });

  it("two learners never see each other's Preparation (the token decides, no id is sent)", async () => {
    const [u, v] = await Promise.all([bffFor("token-u", U).require(), bffFor("token-v", V).require()]);
    expect(u.id).not.toBe(v.id);
    // a session whose token belongs to someone else fails closed instead of returning their Preparation
    expect(await bffFor("token-v", U).resolve()).toEqual({ kind: "unavailable", reason: "user_mismatch" });
  });

  it("a migrated learner without a selection gets the typed `none` — never the baseline the owner also holds", async () => {
    calls.length = 0;
    expect((await readApi().resolveMigratedBaseline(W)).outcome).toBe("SUCCESS"); // the baseline exists…
    const adapter = bffFor("token-w", W);
    expect(await adapter.resolve()).toEqual({ kind: "none" }); // …and is still not used as a fallback
    await expect(adapter.require()).rejects.toMatchObject({ code: "NO_SELECTED_PREPARATION" });
    expect(calls.filter((c) => c.caller === "core").every((c) => c.path === "/v1/internal/preparation/selected")).toBe(true);
  });

  it("each Node reader can reach only its own owner route", async () => {
    expect(await bffFor("token-u", U, READ_API_SECRET).resolve()).toEqual({ kind: "unavailable", reason: "auth_refused" });
    const wrongCaller = await fetch(`${base}/v1/internal/preparation/migrated-baseline?userId=${U}`, {
      headers: { "x-service-caller": "core", "x-service-auth": CORE_SECRET },
    });
    expect(wrongCaller.status).toBe(403);
  });
});
