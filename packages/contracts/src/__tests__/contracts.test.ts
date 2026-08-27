import { describe, it, expect } from "vitest";
import {
  ServiceError,
  isServiceError,
  createBadRequestError,
  createUnauthorizedError,
  createForbiddenError,
  createNotFoundError,
  createServiceUnavailableError,
  isValidRequestId,
  sanitizeRequestId,
  validateEventEnvelope,
  createEventEnvelope,
  extractBearerToken,
  EVENT_TYPES,
} from "../index.js";

describe("Contracts: Error Hierarchy", () => {
  it("creates a standard ServiceError and converts to JSON", () => {
    const err = new ServiceError({
      code: "BAD_REQUEST",
      message: "Invalid query payload",
      statusCode: 400,
      details: [{ field: "limit", message: "must be positive" }],
      requestId: "req-123",
    });

    expect(isServiceError(err)).toBe(true);
    expect(err.code).toBe("BAD_REQUEST");
    expect(err.statusCode).toBe(400);
    expect(err.requestId).toBe("req-123");

    const json = err.toJSON();
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("BAD_REQUEST");
    expect(json.error.message).toBe("Invalid query payload");
    expect(json.error.details).toHaveLength(1);
    expect(json.error.requestId).toBe("req-123");
    expect(json.error.timestamp).toBeDefined();
  });

  it("factory helpers create corresponding HTTP error codes", () => {
    expect(createBadRequestError("bad").statusCode).toBe(400);
    expect(createUnauthorizedError().statusCode).toBe(401);
    expect(createForbiddenError().statusCode).toBe(403);
    expect(createNotFoundError("not found").statusCode).toBe(404);
    expect(createServiceUnavailableError().statusCode).toBe(503);
  });
});

describe("Contracts: Trace & Request ID Validation", () => {
  it("validates safe request IDs", () => {
    expect(isValidRequestId("abc-123_XYZ")).toBe(true);
    expect(isValidRequestId("a".repeat(64))).toBe(true);
    expect(isValidRequestId("")).toBe(false);
    expect(isValidRequestId("a".repeat(65))).toBe(false);
    expect(isValidRequestId("invalid!char")).toBe(false);
    expect(isValidRequestId("invalid space")).toBe(false);
    expect(isValidRequestId(123)).toBe(false);
    expect(isValidRequestId(null)).toBe(false);
  });

  it("sanitizes valid and invalid request IDs", () => {
    expect(sanitizeRequestId("  valid-req-id  ")).toBe("valid-req-id");
    expect(sanitizeRequestId("invalid<script>")).toBeNull();
    expect(sanitizeRequestId("")).toBeNull();
  });
});

describe("Contracts: EventEnvelope", () => {
  it("validates compliant event envelope", () => {
    const envelope = createEventEnvelope({
      eventId: "e6f9d0c2-3e28-4e89-981f-7b56a31c5e9a",
      type: EVENT_TYPES.GAME_SESSION_COMPLETED,
      version: "1.0.0",
      traceId: "trace-456",
      producer: "kpss-game-api",
      payload: { sessionId: "sess-1", score: 95 },
    });

    expect(validateEventEnvelope(envelope)).toBe(true);
    expect(envelope.type).toBe("game.session.completed");
    expect(envelope.version).toBe("1.0.0");
    expect(envelope.producer).toBe("kpss-game-api");
  });

  it("rejects malformed envelopes", () => {
    expect(validateEventEnvelope(null)).toBe(false);
    expect(validateEventEnvelope({})).toBe(false);
    expect(
      validateEventEnvelope({
        eventId: "",
        type: "game.completed",
        version: "1.0.0",
        occurredAt: new Date().toISOString(),
        traceId: "tr",
        producer: "p",
        payload: {},
      })
    ).toBe(false);
    expect(
      validateEventEnvelope({
        eventId: "e1",
        type: "game.completed",
        version: "invalid-version",
        occurredAt: new Date().toISOString(),
        traceId: "tr",
        producer: "p",
        payload: {},
      })
    ).toBe(false);
  });
});

describe("Contracts: Auth Bearer Extraction", () => {
  it("extracts token from standard Bearer authorization header", () => {
    expect(extractBearerToken("Bearer eyJhbGciOi...")).toBe("eyJhbGciOi...");
    expect(extractBearerToken("bearer secret-token")).toBe("secret-token");
    expect(extractBearerToken("Basic user:pass")).toBeNull();
    expect(extractBearerToken("")).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });
});
