/**
 * @fileoverview W0-C2 fleet completion + W0-X3 MEDIUM-3 — `currentRequestLineage()`
 * outside a request scope must synthesize a valid root, never throw, and never
 * hand two independent background invocations the SAME synthetic root.
 */
import { describe, expect, it } from "vitest";
import { currentRequestLineage } from "../next-lineage";
import { deriveRequestLineage, lineageToHeaders } from "../request-lineage";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-9a-f]$/;

describe("currentRequestLineage — no inbound request (test / cron / background)", () => {
  it("returns a valid synthetic root lineage without throwing", async () => {
    const lineage = await currentRequestLineage();
    expect(lineage.correlationId).toMatch(UUID);
    expect(lineage.causationId).toBeNull();
    expect(lineage.requestId).toMatch(UUID);
    expect(lineage.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(lineage.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(lineage.traceparent).toMatch(TRACEPARENT);
    expect(lineage.tracestate).toBeNull();
  });

  it("does not leak a token / user id / secret into the lineage", async () => {
    const dump = JSON.stringify(await currentRequestLineage());
    expect(dump.toLowerCase()).not.toContain("bearer");
    expect(dump).not.toMatch(/authorization/i);
  });

  it("MEDIUM-3: two independent background invocations get DISTINCT synthetic roots", async () => {
    // The synthetic fallback is minted OUTSIDE React cache() — so a cron tick, a
    // background job, and a test each start their own request-lineage root and
    // can never be cross-linked by a shared memoized correlation_id.
    const [a, b, c] = await Promise.all([
      currentRequestLineage(),
      currentRequestLineage(),
      currentRequestLineage(),
    ]);

    const correlations = [a.correlationId, b.correlationId, c.correlationId];
    expect(new Set(correlations).size).toBe(3); // all distinct
    for (const id of correlations) expect(id).toMatch(UUID);

    // trace ids and per-op request ids are independent too
    expect(new Set([a.traceId, b.traceId, c.traceId]).size).toBe(3);
    expect(new Set([a.requestId, b.requestId, c.requestId]).size).toBe(3);
  });

  it("MEDIUM-3: distinctness holds across sequential (not just concurrent) calls", async () => {
    const first = await currentRequestLineage();
    const second = await currentRequestLineage();
    expect(first.correlationId).not.toBe(second.correlationId);
  });
});

describe("request-scoped lineage — one inbound request, one root for all its hops", () => {
  it("the same inbound BFF request headers derive ONE stable root correlation for every outbound hop", () => {
    // In a real Next request `currentRequestLineage()` memoizes the request-backed
    // derivation via React cache(); the invariant it upholds is that every hop
    // derived from the SAME inbound headers shares the SAME root correlation and
    // trace id, with only a fresh per-hop x-request-id. That primitive-level
    // guarantee is asserted here directly.
    const inbound = {
      "x-correlation-id": "root-op-x3-0001",
      traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    };
    const lineage = deriveRequestLineage(inbound);

    const hop1 = lineageToHeaders(lineage);
    const hop2 = lineageToHeaders(lineage);
    const hop3 = lineageToHeaders(lineage);

    // root correlation is propagated UNCHANGED to every hop
    expect(hop1["x-correlation-id"]).toBe("root-op-x3-0001");
    expect(hop2["x-correlation-id"]).toBe("root-op-x3-0001");
    expect(hop3["x-correlation-id"]).toBe("root-op-x3-0001");

    // same inbound trace id on every hop's traceparent
    for (const hop of [hop1, hop2, hop3]) {
      expect(hop.traceparent).toMatch(/^00-4bf92f3577b34da6a3ce929d0e0e4736-[0-9a-f]{16}-0[0-9a-f]$/);
    }

    // but each hop still mints its own x-request-id (unchanged edge-client behaviour)
    expect(new Set([hop1["x-request-id"], hop2["x-request-id"], hop3["x-request-id"]]).size).toBe(3);
  });
});
