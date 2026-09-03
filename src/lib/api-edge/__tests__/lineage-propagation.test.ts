/**
 * @fileoverview W0-C2 — request lineage survives a real BFF -> edge-client -> service hop.
 *
 * A real `GameServiceClient` makes a real HTTP request to a local server that
 * records what it received. Proves correlation_id / causation_id / traceparent
 * arrive on the wire through the production edge-client transport, and that the
 * legacy `x-request-id`-only call path is unchanged.
 */

import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  HEADER_REQUEST_ID,
  HEADER_TRACEPARENT,
} from "@kpss/contracts";
import { GameServiceClient } from "../game-client.js";
import { deriveRequestLineage } from "@/lib/observability";

let server: Server;
let baseUrl: string;
let lastHeaders: Record<string, string | string[] | undefined> = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    lastHeaders = req.headers;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ service: "kpss-game-api", version: "0.1.0" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

describe("lineage propagation over a real edge-client hop", () => {
  it("forwards correlation_id UNCHANGED and a fresh W3C traceparent", async () => {
    const client = new GameServiceClient({ baseUrl, timeoutMs: 2000 });
    const lineage = deriveRequestLineage({ [HEADER_CORRELATION_ID]: "root-op-int-001" });

    const meta = await client.getMeta({ lineage });
    expect(meta).not.toBeNull();

    expect(lastHeaders[HEADER_CORRELATION_ID]).toBe("root-op-int-001");
    expect(lastHeaders[HEADER_TRACEPARENT]).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-9a-f]$/);
    // downstream's immediate cause is this BFF operation, not the root correlation
    expect(lastHeaders[HEADER_CAUSATION_ID]).toBe(lineage.requestId);
    expect(lastHeaders[HEADER_CAUSATION_ID]).not.toBe(lastHeaders[HEADER_CORRELATION_ID]);
  });

  it("keeps the legacy x-request-id string call path working unchanged", async () => {
    const client = new GameServiceClient({ baseUrl, timeoutMs: 2000 });
    await client.getMeta("req-legacy-int-2");

    expect(lastHeaders[HEADER_REQUEST_ID]).toBe("req-legacy-int-2");
    expect(lastHeaders[HEADER_CORRELATION_ID]).toBeUndefined();
    expect(lastHeaders[HEADER_TRACEPARENT]).toBeUndefined();
  });

  it("propagates an inbound trace id across the hop while taking its own span", async () => {
    const client = new GameServiceClient({ baseUrl, timeoutMs: 2000 });
    const inbound = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const lineage = deriveRequestLineage({ [HEADER_TRACEPARENT]: inbound });

    await client.getMeta({ lineage });

    const forwarded = String(lastHeaders[HEADER_TRACEPARENT]);
    expect(forwarded).toContain("4bf92f3577b34da6a3ce929d0e0e4736"); // same trace
    expect(forwarded).not.toContain("00f067aa0ba902b7"); // new span id
  });
});
