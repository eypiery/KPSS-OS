/**
 * @fileoverview W0-C2 — synchronous request lineage.
 *
 * Proves: a root operation receives an appropriate correlation identity ·
 * valid inbound lineage is propagated, not silently replaced · correlation is
 * propagated UNCHANGED across a hop · causation is the immediate parent, never
 * confused with correlation · W3C traceparent parses / propagates correctly.
 */

import { describe, expect, it } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  HEADER_REQUEST_ID,
  HEADER_TRACEPARENT,
  parseTraceparent,
} from "@kpss/contracts";
import {
  correlationHeadersFor,
  deriveChildLineage,
  deriveRequestLineage,
  lineageToHeaders,
} from "../request-lineage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACEPARENT_RE = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-9a-f]$/;

describe("deriveRequestLineage — root operation", () => {
  it("mints a fresh correlation identity and no causation parent at a true root", () => {
    const lineage = deriveRequestLineage(undefined);
    expect(lineage.correlationId).toMatch(UUID_RE);
    expect(lineage.causationId).toBeNull();
    expect(lineage.requestId).toMatch(UUID_RE);
    expect(lineage.traceparent).toMatch(TRACEPARENT_RE);
    expect(lineage.tracestate).toBeNull();
  });

  it("adopts a declared non-HTTP trigger as the causation parent (cron / webhook root)", () => {
    const lineage = deriveRequestLineage(undefined, { rootCauseId: "cron-nightly-2026-09-02" });
    expect(lineage.causationId).toBe("cron-nightly-2026-09-02");
    // still its own root correlation
    expect(lineage.correlationId).toMatch(UUID_RE);
    expect(lineage.correlationId).not.toBe(lineage.causationId);
  });
});

describe("deriveRequestLineage — inbound propagation", () => {
  it("propagates a valid inbound correlation id UNCHANGED", () => {
    const lineage = deriveRequestLineage({ [HEADER_CORRELATION_ID]: "root-op-abc123" });
    expect(lineage.correlationId).toBe("root-op-abc123");
  });

  it("replaces an unsafe / malformed inbound correlation id with a fresh one", () => {
    const lineage = deriveRequestLineage({ [HEADER_CORRELATION_ID]: "bad id with spaces & symbols!" });
    expect(lineage.correlationId).not.toBe("bad id with spaces & symbols!");
    expect(lineage.correlationId).toMatch(UUID_RE);
  });

  it("honours a forkCorrelation policy (untrusted edge) by minting fresh", () => {
    const lineage = deriveRequestLineage(
      { [HEADER_CORRELATION_ID]: "attacker-supplied" },
      { forkCorrelation: true },
    );
    expect(lineage.correlationId).not.toBe("attacker-supplied");
  });

  it("keeps an inbound causation id distinct from the correlation id", () => {
    const lineage = deriveRequestLineage({
      [HEADER_CORRELATION_ID]: "corr-root-1",
      [HEADER_CAUSATION_ID]: "cause-parent-1",
    });
    expect(lineage.correlationId).toBe("corr-root-1");
    expect(lineage.causationId).toBe("cause-parent-1");
    expect(lineage.causationId).not.toBe(lineage.correlationId);
  });

  it("works with a Headers-like reader (Fetch API / Next.js request headers)", () => {
    const headers = new Headers({ [HEADER_CORRELATION_ID]: "from-headers-obj" });
    const lineage = deriveRequestLineage(headers);
    expect(lineage.correlationId).toBe("from-headers-obj");
  });

  it("inherits the trace id from a valid inbound traceparent, with its own span id", () => {
    const inboundTrace = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
    const lineage = deriveRequestLineage({ [HEADER_TRACEPARENT]: inboundTrace });
    const parsed = parseTraceparent(lineage.traceparent);
    expect(parsed?.traceId).toBe("0af7651916cd43dd8448eb211c80319c");
    expect(parsed?.parentId).not.toBe("b7ad6b7169203331"); // our span, not the caller's
    expect(lineage.traceId).toBe("0af7651916cd43dd8448eb211c80319c");
  });

  it("mints a fresh trace when the inbound traceparent is malformed", () => {
    const lineage = deriveRequestLineage({ [HEADER_TRACEPARENT]: "garbage" });
    expect(lineage.traceparent).toMatch(TRACEPARENT_RE);
  });
});

describe("lineageToHeaders — outbound hop", () => {
  it("propagates correlation unchanged and sets causation to THIS operation", () => {
    const lineage = deriveRequestLineage({ [HEADER_CORRELATION_ID]: "corr-root-xyz" });
    const headers = lineageToHeaders(lineage);

    expect(headers[HEADER_CORRELATION_ID]).toBe("corr-root-xyz");
    // downstream's immediate cause is us — our request id, NOT the correlation id
    expect(headers[HEADER_CAUSATION_ID]).toBe(lineage.requestId);
    expect(headers[HEADER_CAUSATION_ID]).not.toBe(headers[HEADER_CORRELATION_ID]);
  });

  it("propagates the W3C traceparent representing this span", () => {
    const lineage = deriveRequestLineage(undefined);
    const headers = lineageToHeaders(lineage);
    expect(headers[HEADER_TRACEPARENT]).toBe(lineage.traceparent);
    expect(headers[HEADER_TRACEPARENT]).toMatch(TRACEPARENT_RE);
  });

  it("mints a fresh per-hop x-request-id by default, preserving existing behaviour", () => {
    const lineage = deriveRequestLineage(undefined);
    const headers = lineageToHeaders(lineage);
    expect(headers[HEADER_REQUEST_ID]).toBeDefined();
    expect(headers[HEADER_REQUEST_ID]).not.toBe(lineage.requestId);

    const forwarded = lineageToHeaders(lineage, { freshRequestId: false });
    expect(forwarded[HEADER_REQUEST_ID]).toBe(lineage.requestId);
  });

  it("never emits auth headers, cookies, or business identifiers", () => {
    const headers = lineageToHeaders(deriveRequestLineage(undefined));
    const keys = Object.keys(headers).map((k) => k.toLowerCase());
    expect(keys).not.toContain("authorization");
    expect(keys).not.toContain("cookie");
    expect(keys).not.toContain("x-user-id");
  });
});

describe("deriveChildLineage — causally-linked sub-operation", () => {
  it("keeps the root correlation, sets a new causation, keeps the trace", () => {
    const parent = deriveRequestLineage({ [HEADER_CORRELATION_ID]: "corr-root-parent" });
    const child = deriveChildLineage(parent, "evt-domain-fact-42");

    expect(child.correlationId).toBe("corr-root-parent");
    expect(child.causationId).toBe("evt-domain-fact-42");
    expect(child.traceId).toBe(parent.traceId);
    expect(child.requestId).not.toBe(parent.requestId);
    expect(child.spanId).not.toBe(parent.spanId);
  });
});

describe("correlationHeadersFor — edge-client adapter", () => {
  it("keeps the legacy request-id-string behaviour", () => {
    expect(correlationHeadersFor("req-legacy-1")).toEqual({ [HEADER_REQUEST_ID]: "req-legacy-1" });
  });

  it("returns nothing for an empty context", () => {
    expect(correlationHeadersFor(undefined)).toEqual({});
    expect(correlationHeadersFor(null)).toEqual({});
  });

  it("emits full lineage headers when given a lineage context", () => {
    const lineage = deriveRequestLineage({ [HEADER_CORRELATION_ID]: "corr-edge-1" });
    const headers = correlationHeadersFor({ lineage });
    expect(headers[HEADER_CORRELATION_ID]).toBe("corr-edge-1");
    expect(headers[HEADER_CAUSATION_ID]).toBe(lineage.requestId);
    expect(headers[HEADER_TRACEPARENT]).toBe(lineage.traceparent);
  });
});
