/**
 * @fileoverview W0-C2 fleet completion — every current BFF edge client emits the
 * accepted bounded lineage headers on its outbound hop.
 *
 * Table-driven over all 9 clients against one local echo server (no duplicated
 * per-client integration suite). Each client's representative `getMeta()` call
 * either carries an explicit `{ lineage }` (game / social / ai) or auto-derives a
 * synthetic root (the 6 central-`call` clients) — both paths must attach:
 *   x-correlation-id · x-causation-id · traceparent · x-request-id
 * and must NOT leak Authorization / tokens / secrets.
 */

import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  HEADER_REQUEST_ID,
  HEADER_TRACEPARENT,
  HEADER_TRACESTATE,
  parseTraceparent,
} from "@kpss/contracts";
import { deriveRequestLineage } from "@/lib/observability/request-lineage";
import { ProgressServiceClient } from "../progress-client";
import { PlannerServiceClient } from "../planner-client";
import { ExamsServiceClient } from "../exams-client";
import { SettingsServiceClient } from "../settings-client";
import { AnalyticsServiceClient } from "../analytics-client";
import { SocialServiceClient } from "../social-client";
import { AiServiceClient } from "../ai-client";
import { ContentServiceClient } from "../content-client";
import { GameServiceClient } from "../game-client";

const TRACEPARENT_RE = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-9a-f]$/;

let server: Server;
let baseUrl: string;
let lastHeaders: Record<string, string | string[] | undefined> = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    lastHeaders = req.headers;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ service: "echo", version: "0.0.0", ok: true }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

interface ClientCase {
  name: string;
  supportsExplicitLineage: boolean;
  call: (explicitLineage?: ReturnType<typeof deriveRequestLineage>) => Promise<unknown>;
}

const CASES: ClientCase[] = [
  { name: "progress", supportsExplicitLineage: false, call: () => new ProgressServiceClient({ baseUrl }).getMeta() },
  { name: "planner", supportsExplicitLineage: false, call: () => new PlannerServiceClient({ baseUrl }).getMeta() },
  { name: "exams", supportsExplicitLineage: false, call: () => new ExamsServiceClient({ baseUrl }).getMeta() },
  { name: "settings", supportsExplicitLineage: false, call: () => new SettingsServiceClient({ baseUrl }).getMeta() },
  { name: "analytics", supportsExplicitLineage: false, call: () => new AnalyticsServiceClient({ baseUrl }).getMeta() },
  { name: "content", supportsExplicitLineage: false, call: () => new ContentServiceClient({ baseUrl }).getMeta() },
  {
    name: "social",
    supportsExplicitLineage: true,
    call: (l) => new SocialServiceClient({ baseUrl }).getMeta(l ? { lineage: l } : undefined),
  },
  {
    name: "ai",
    supportsExplicitLineage: true,
    call: (l) => new AiServiceClient({ baseUrl }).getMeta(l ? { lineage: l } : undefined),
  },
  {
    name: "game",
    supportsExplicitLineage: true,
    call: (l) => new GameServiceClient({ baseUrl }).getMeta(l ? { lineage: l } : undefined),
  },
];

describe("W0-C2 fleet — every edge client emits bounded lineage headers", () => {
  it("all 9 current BFF→service clients are covered by this table", () => {
    expect(CASES.map((c) => c.name).sort()).toEqual(
      ["ai", "analytics", "content", "exams", "game", "planner", "progress", "settings", "social"],
    );
  });

  for (const c of CASES) {
    it(`${c.name}-client: emits correlation / causation / W3C traceparent, leaks no secret`, async () => {
      lastHeaders = {};
      await c.call();

      const correlation = String(lastHeaders[HEADER_CORRELATION_ID] ?? "");
      const causation = String(lastHeaders[HEADER_CAUSATION_ID] ?? "");
      const traceparent = String(lastHeaders[HEADER_TRACEPARENT] ?? "");

      expect(correlation.length).toBeGreaterThan(0);
      expect(causation.length).toBeGreaterThan(0);
      expect(causation).not.toBe(correlation); // §O10 — causation != correlation
      expect(traceparent).toMatch(TRACEPARENT_RE);
      expect(String(lastHeaders[HEADER_REQUEST_ID] ?? "").length).toBeGreaterThan(0);

      // No auth / token / secret bleeds into the outbound headers
      const keys = Object.keys(lastHeaders).map((k) => k.toLowerCase());
      expect(keys).not.toContain("authorization");
      expect(keys).not.toContain("cookie");
      const blob = JSON.stringify(lastHeaders).toLowerCase();
      expect(blob).not.toContain("bearer ");
      expect(blob).not.toContain("service-role");
    });
  }
});

describe("W0-C2 fleet — explicit inbound root survives unchanged (game / social / ai)", () => {
  const inbound = deriveRequestLineage({
    [HEADER_CORRELATION_ID]: "root-op-fleet-001",
    [HEADER_TRACEPARENT]: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    [HEADER_TRACESTATE]: "vendorA=x,vendorB=y",
  });

  for (const c of CASES.filter((x) => x.supportsExplicitLineage)) {
    it(`${c.name}-client: propagates the root correlation unchanged, child span per hop`, async () => {
      lastHeaders = {};
      await c.call(inbound);

      expect(lastHeaders[HEADER_CORRELATION_ID]).toBe("root-op-fleet-001"); // unchanged
      expect(lastHeaders[HEADER_CAUSATION_ID]).toBe(inbound.requestId); // we are the cause
      expect(lastHeaders[HEADER_CAUSATION_ID]).not.toBe(lastHeaders[HEADER_CORRELATION_ID]);

      const forwarded = parseTraceparent(String(lastHeaders[HEADER_TRACEPARENT]));
      expect(forwarded?.traceId).toBe("4bf92f3577b34da6a3ce929d0e0e4736"); // same trace
      expect(forwarded?.parentId).not.toBe("00f067aa0ba902b7"); // our span, not the caller's
      expect(lastHeaders[HEADER_TRACESTATE]).toBe("vendorA=x,vendorB=y"); // sanitized passthrough
    });
  }
});

describe("W0-C2 fleet — malformed inbound values do not propagate", () => {
  it("garbage inbound correlation / traceparent are replaced with valid ones", async () => {
    const fromGarbage = deriveRequestLineage({
      [HEADER_CORRELATION_ID]: "not a valid id — spaces & symbols!",
      [HEADER_TRACEPARENT]: "totally-not-a-traceparent",
      [HEADER_CAUSATION_ID]: "also bad!!",
    });
    lastHeaders = {};
    await new GameServiceClient({ baseUrl }).getMeta({ lineage: fromGarbage });

    expect(lastHeaders[HEADER_CORRELATION_ID]).not.toContain("spaces");
    expect(lastHeaders[HEADER_CORRELATION_ID]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(String(lastHeaders[HEADER_TRACEPARENT])).toMatch(TRACEPARENT_RE);
    // Outbound x-causation-id is exactly this operation's requestId (a freshly
    // minted UUID because the inbound "also bad!!" causation was rejected as
    // malformed) — the garbage does not propagate. Asserting equality is
    // deterministic; asserting the absence of an arbitrary hex substring is not.
    expect(lastHeaders[HEADER_CAUSATION_ID]).toBe(fromGarbage.requestId);
    expect(lastHeaders[HEADER_CAUSATION_ID]).not.toBe("also bad!!");
  });
});
