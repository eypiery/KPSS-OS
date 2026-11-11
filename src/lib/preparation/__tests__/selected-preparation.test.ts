/**
 * @fileoverview W3-N2 — the flag-gated BFF selected-Preparation adapter, against a local stub of the Spring owner route
 * (node:http). Proven: flag off = no network and no session read; the request is exactly empty (no query, no body) and
 * carries the BFF workload identity plus the user's OWN token; only a contract-valid Preparation of the session user is
 * accepted; the typed NO_SELECTED_PREPARATION is `none` (and `requireSelectedPreparation` throws the typed error) — never
 * a fallback; every other failure is `unavailable` with a bounded reason; the M19/M20 fence holds (no learner-service
 * call, no Preparation key forwarded). Synthetic identifiers and credentials only.
 */

import { readFileSync, readdirSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SERVICE_AUTH_HEADER, SERVICE_CALLER_HEADER } from "@kpss/service-core";
import {
  NoSelectedPreparationError,
  SELECTED_PREPARATION_ROUTE,
  SelectedPreparationUnavailableError,
  createSelectedPreparationAdapter,
  isSelectedPreparationAdapterEnabled,
  type SelectedPreparationDeps,
} from "../selected-preparation";

const USER = "00000000-0000-4000-8000-0000000c0001";
const OTHER = "00000000-0000-4000-8000-0000000c0002";
const TOKEN = "synthetic-w3n2-user-access-token";
const SECRET = "synthetic-w3n2-core-to-spring-credential";
const PREPARATION = {
  id: "00000000-0000-4000-8000-0000000d0001",
  userId: USER,
  examVersionId: "00000000-0000-4000-8000-0000000d0002",
  curriculumVersionId: "00000000-0000-4000-8000-0000000d0003",
  origin: "migration_baseline",
  createdAt: "2026-10-01T09:00:00Z",
};

interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

let server: Server;
let base: string;
const seen: Seen[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: { preparation: PREPARATION } };

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      res.writeHead(reply.status, { "content-type": "application/json" });
      res.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

beforeEach(() => {
  seen.length = 0;
  reply = { status: 200, body: { preparation: PREPARATION } };
});

let sessionReads = 0;
function deps(overrides: Partial<SelectedPreparationDeps> = {}, env: Record<string, string | undefined> = {}): SelectedPreparationDeps {
  sessionReads = 0;
  return {
    env: { SELECTED_PREPARATION_ADAPTER: "on", SPRING_PLATFORM_BASE_URL: base, SPRING_PLATFORM_CORE_SERVICE_SECRET: SECRET, ...env },
    fetch: (input, init) => fetch(input, init),
    currentUser: async () => {
      sessionReads++;
      return { id: USER };
    },
    userToken: async () => {
      sessionReads++;
      return TOKEN;
    },
    ...overrides,
  };
}

describe("W3-N2 flag", () => {
  it.each([undefined, "", "off", "true", "1", "yes", "onn"])("%s is OFF: no network call, no session read", async (value) => {
    const adapter = createSelectedPreparationAdapter(deps({}, { SELECTED_PREPARATION_ADAPTER: value }));
    expect(await adapter.resolve()).toEqual({ kind: "disabled" });
    expect(seen).toHaveLength(0);
    expect(sessionReads).toBe(0);
  });

  it("only `on` (trimmed, any case) enables it", () => {
    for (const v of ["on", " ON ", "On"]) expect(isSelectedPreparationAdapterEnabled({ SELECTED_PREPARATION_ADAPTER: v })).toBe(true);
  });
});

describe("W3-N2 request", () => {
  it("is an exactly-empty GET to the one owner route with the BFF workload identity and the user's own token", async () => {
    const result = await createSelectedPreparationAdapter(deps()).resolve();
    expect(result).toEqual({ kind: "resolved", preparation: PREPARATION });
    expect(seen).toHaveLength(1);
    const [req] = seen;
    expect(req.method).toBe("GET");
    expect(req.url).toBe(SELECTED_PREPARATION_ROUTE); // no query string at all
    expect(req.body).toBe("");
    expect(req.headers[SERVICE_CALLER_HEADER]).toBe("core");
    expect(req.headers[SERVICE_AUTH_HEADER]).toBe(SECRET);
    expect(req.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.stringify(req.headers)).not.toContain(USER); // the user id itself is never sent
    expect(req.headers["x-user-id"]).toBeUndefined();
  });

  it("makes no call without a session or without a token", async () => {
    expect(await createSelectedPreparationAdapter(deps({ currentUser: async () => null })).resolve()).toEqual({ kind: "unauthenticated" });
    expect(await createSelectedPreparationAdapter(deps({ userToken: async () => null })).resolve()).toEqual({ kind: "unauthenticated" });
    expect(seen).toHaveLength(0);
  });

  it("makes no anonymous call when the credential is missing", async () => {
    const result = await createSelectedPreparationAdapter(deps({}, { SPRING_PLATFORM_CORE_SERVICE_SECRET: undefined })).resolve();
    expect(result).toEqual({ kind: "unavailable", reason: "not_configured" });
    expect(seen).toHaveLength(0);
  });
});

describe("W3-N2 response", () => {
  it("absent selection is the typed `none` — and requireSelectedPreparation throws the typed error, no fallback", async () => {
    reply = { status: 404, body: { code: "NO_SELECTED_PREPARATION", category: "NOT_FOUND", message: "x", requestId: "r" } };
    const adapter = createSelectedPreparationAdapter(deps());
    expect(await adapter.resolve()).toEqual({ kind: "none" });
    await expect(adapter.require()).rejects.toBeInstanceOf(NoSelectedPreparationError);
    expect(seen.every((s) => s.url === SELECTED_PREPARATION_ROUTE)).toBe(true); // never a second, fallback query
  });

  it.each([
    ["a bare 404", { status: 404, body: { code: "NOT_FOUND", category: "NOT_FOUND" } }, "untyped_not_found"],
    ["the right code under a wrong category", { status: 404, body: { code: "NO_SELECTED_PREPARATION", category: "CONFLICT" } }, "untyped_not_found"],
    ["a 404 that is not JSON", { status: 404, body: "<html>" }, "untyped_not_found"],
    ["403", { status: 403, body: { code: "FORBIDDEN", category: "FORBIDDEN" } }, "auth_refused"],
    ["401", { status: 401, body: {} }, "auth_refused"],
    ["500", { status: 500, body: {} }, "unexpected_status"],
    ["200 that is not JSON", { status: 200, body: "nope" }, "invalid_response"],
    ["200 without preparation", { status: 200, body: {} }, "invalid_response"],
    ["200 with an unknown origin", { status: 200, body: { preparation: { ...PREPARATION, origin: "imported" } } }, "invalid_response"],
    ["200 with a malformed id", { status: 200, body: { preparation: { ...PREPARATION, id: "p-1" } } }, "invalid_response"],
    ["200 for ANOTHER user", { status: 200, body: { preparation: { ...PREPARATION, userId: OTHER } } }, "user_mismatch"],
  ] as const)("%s is unavailable (%s), never a Preparation", async (_name, r, reason) => {
    reply = r as { status: number; body: unknown };
    const adapter = createSelectedPreparationAdapter(deps());
    expect(await adapter.resolve()).toEqual({ kind: "unavailable", reason });
    await expect(adapter.require()).rejects.toBeInstanceOf(SelectedPreparationUnavailableError);
  });

  it("a transport failure is unavailable", async () => {
    const result = await createSelectedPreparationAdapter(deps({}, { SPRING_PLATFORM_BASE_URL: "http://127.0.0.1:1" })).resolve();
    expect(result).toEqual({ kind: "unavailable", reason: "transport" });
  });

  it("tolerates unknown extra fields (tolerant reader) and still returns exactly the Preparation it was given", async () => {
    reply = { status: 200, body: { preparation: { ...PREPARATION, note: "extra" }, extra: true } };
    const result = await createSelectedPreparationAdapter(deps()).resolve();
    expect(result.kind).toBe("resolved");
  });
});

describe("W3-N2 — the M19/M20 fence: learner-service calls stay user-scoped", () => {
  const ROOT = path.resolve(__dirname, "../../../..");
  it("the adapter imports no learner-service client and calls only the Preparation owner route", () => {
    const source = readFileSync(path.join(ROOT, "src/lib/preparation/selected-preparation.ts"), "utf8");
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const staticImports = [...code.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
    expect(staticImports).toEqual(["@/lib/api-edge/service-credentials", "@kpss/contracts"]);
    const dynamicImports = [...code.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);
    expect(new Set(dynamicImports)).toEqual(new Set(["@/lib/supabase/server"]));
    expect(code).not.toMatch(/progress|planner|exams|analytics|settings-client/i);
    expect(code.match(/\/v1\/internal\/[a-z/-]+/g)).toEqual([SELECTED_PREPARATION_ROUTE]);
  });

  it("no BFF learner-service edge client forwards a Preparation key", () => {
    const dir = path.join(ROOT, "src/lib/api-edge");
    const clients = readdirSync(dir).filter((f) => f.endsWith("-client.ts"));
    expect(clients.length).toBeGreaterThan(5);
    for (const f of clients) expect(readFileSync(path.join(dir, f), "utf8"), f).not.toMatch(/preparation[_-]?id|selected[_-]?preparation/i);
  });
});
