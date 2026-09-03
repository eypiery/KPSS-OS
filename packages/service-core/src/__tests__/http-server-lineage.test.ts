/**
 * @fileoverview W0-C2 — HttpServer exposes inbound request lineage on
 * RequestContext, tolerant of absence and of malformed values.
 */

import { afterEach, describe, expect, it } from "vitest";
import { HttpServer, type RequestContext } from "../http-server.js";

let server: HttpServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function capture(headers: Record<string, string>): Promise<RequestContext> {
  server = new HttpServer({ serviceName: "kpss-lineage-test" });
  let captured: RequestContext | undefined;
  server.get("/probe", (ctx) => {
    captured = ctx;
    return { ok: true };
  });
  const { port } = await server.listen(0, "127.0.0.1");
  const res = await fetch(`http://127.0.0.1:${port}/probe`, { headers });
  expect(res.status).toBe(200);
  return captured!;
}

describe("HttpServer inbound lineage", () => {
  it("exposes a valid lineage when the caller sends the headers", async () => {
    const ctx = await capture({
      "x-correlation-id": "root-op-abc123",
      "x-causation-id": "cmd-42",
      traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01",
      tracestate: "vendorA=1",
    });
    expect(ctx.lineage).toBeDefined();
    expect(ctx.lineage!.correlationId).toBe("root-op-abc123");
    expect(ctx.lineage!.causationId).toBe("cmd-42");
    expect(ctx.lineage!.traceparent).toBe("00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01");
    expect(ctx.lineage!.tracestate).toBe("vendorA=1");
  });

  it("tolerates an old caller that sends no lineage headers", async () => {
    const ctx = await capture({});
    expect(ctx.lineage).toBeDefined();
    // correlation falls back to the request's own id (it is its own root)
    expect(ctx.lineage!.correlationId).toBe(ctx.requestId);
    expect(ctx.lineage!.causationId).toBeNull();
    expect(ctx.lineage!.traceparent).toBeNull();
    expect(ctx.lineage!.tracestate).toBeNull();
  });

  it("drops malformed inbound values rather than forwarding them", async () => {
    const ctx = await capture({
      "x-correlation-id": "not-a-valid-id-because-it-is-way-too-long-".repeat(4), // > 64 chars
      "x-causation-id": "also$bad@@@", // invalid charset
      traceparent: "garbage",
      tracestate: `over-long=${"x".repeat(600)}`, // > 512 chars
    });
    expect(ctx.lineage!.correlationId).toBe(ctx.requestId); // rejected -> fallback
    expect(ctx.lineage!.causationId).toBeNull();
    expect(ctx.lineage!.traceparent).toBeNull();
    expect(ctx.lineage!.tracestate).toBeNull();
  });

  it("echoes x-correlation-id on the response", async () => {
    server = new HttpServer({ serviceName: "kpss-lineage-echo" });
    server.get("/probe", () => ({ ok: true }));
    const { port } = await server.listen(0, "127.0.0.1");
    const res = await fetch(`http://127.0.0.1:${port}/probe`, { headers: { "x-correlation-id": "corr-echo-1" } });
    expect(res.headers.get("x-correlation-id")).toBe("corr-echo-1");
  });
});
