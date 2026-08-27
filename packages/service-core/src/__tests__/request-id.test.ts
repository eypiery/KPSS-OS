import { describe, it, expect } from "vitest";
import { resolveRequestId, attachRequestId } from "../request-id.js";
import { HEADER_REQUEST_ID } from "@kpss/contracts";

describe("Service Core: Request ID", () => {
  it("generates a new UUID v4 if request ID header is absent", () => {
    const id = resolveRequestId();
    expect(id).toBeDefined();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("propagates a valid incoming request ID", () => {
    const customId = "trace-client-12345_XYZ";
    const resolved = resolveRequestId(customId);
    expect(resolved).toBe(customId);
  });

  it("handles array header values", () => {
    const customId = "array-req-id";
    const resolved = resolveRequestId([customId, "ignored"]);
    expect(resolved).toBe(customId);
  });

  it("safely generates a new UUID if incoming request ID contains invalid characters", () => {
    const invalidId = "bad<script>alert(1)</script>";
    const resolved = resolveRequestId(invalidId);
    expect(resolved).not.toBe(invalidId);
    expect(resolved).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("safely generates a new UUID if incoming request ID is oversized (>64 chars)", () => {
    const oversizedId = "a".repeat(65);
    const resolved = resolveRequestId(oversizedId);
    expect(resolved).not.toBe(oversizedId);
    expect(resolved).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("attaches request ID to outgoing headers", () => {
    const headers: Record<string, string> = {};
    attachRequestId(headers, "my-trace-id");
    expect(headers[HEADER_REQUEST_ID]).toBe("my-trace-id");
  });
});
