import { describe, it, expect } from "vitest";
import { JsonLogger, redactSensitiveData, type LogEntry } from "../logging.js";

describe("Service Core: Structured Logging & Redaction", () => {
  it("formats structured JSON log entries correctly", () => {
    const entries: LogEntry[] = [];
    const logger = new JsonLogger({
      serviceName: "kpss-test-service",
      outputStream: (entry) => entries.push(entry),
    });

    logger.info("user_action", { action: "submit_answer" }, "User answered question");

    expect(entries).toHaveLength(1);
    const entry = entries[0];
    expect(entry.service).toBe("kpss-test-service");
    expect(entry.level).toBe("info");
    expect(entry.event).toBe("user_action");
    expect(entry.message).toBe("User answered question");
    expect(entry.metadata?.action).toBe("submit_answer");
    expect(entry.timestamp).toBeDefined();
  });

  it("strictly redacts sensitive keys: authorization, password, secret, token, apiKey", () => {
    const rawData = {
      userId: "u-123",
      authorization: "Bearer eyJhbGciOi...",
      auth: "Basic secret123",
      password: "SuperSecretPassword123!",
      user_password: "AnotherPassword",
      apiKey: "sk-proj-xyz123456",
      oauth_code: "oauth-code-value",
      "x-service-auth": "synthetic-pair-credential-that-must-not-leak",
      serviceAuthCallersJson: '{"core":"synthetic-registry-credential"}',
      nested: {
        token: "refresh-token-val",
        client_secret: "prod-secret-999",
        studentPrivateContext: "Private medical/personal student notes",
        safeField: "safe value",
      },
    };

    const sanitized = redactSensitiveData(rawData) as Record<string, unknown> & {
      userId: string;
      authorization: string;
      auth: string;
      password: string;
      user_password: string;
      apiKey: string;
      oauth_code: string;
      "x-service-auth": string;
      serviceAuthCallersJson: string;
      nested: {
        token: string;
        client_secret: string;
        studentPrivateContext: string;
        safeField: string;
      };
    };

    expect(sanitized.userId).toBe("u-123");
    expect(sanitized.authorization).toBe("[REDACTED]");
    expect(sanitized.auth).toBe("[REDACTED]");
    expect(sanitized.password).toBe("[REDACTED]");
    expect(sanitized.user_password).toBe("[REDACTED]");
    expect(sanitized.apiKey).toBe("[REDACTED]");
    expect(sanitized.oauth_code).toBe("[REDACTED]");
    expect(sanitized["x-service-auth"]).toBe("[REDACTED]");
    expect(sanitized.serviceAuthCallersJson).toBe("[REDACTED]");
    expect(sanitized.nested.token).toBe("[REDACTED]");
    expect(sanitized.nested.client_secret).toBe("[REDACTED]");
    expect(sanitized.nested.studentPrivateContext).toBe("[REDACTED]");
    expect(sanitized.nested.safeField).toBe("safe value");
  });

  it("redacts bearer tokens embedded inside strings", () => {
    const text = "Error calling endpoint with header: Bearer abcdef123456789";
    const redacted = redactSensitiveData(text);
    expect(redacted).toBe("Error calling endpoint with header: Bearer [REDACTED]");
  });

  it("child logger inherits context and requestId", () => {
    const entries: LogEntry[] = [];
    const parentLogger = new JsonLogger({
      serviceName: "kpss-test-service",
      defaultContext: { env: "test" },
      outputStream: (entry) => entries.push(entry),
    });

    const childLogger = parentLogger.child({ requestId: "req-999", domain: "game" });
    childLogger.warn("cache_miss", { key: "game:session:1" });

    expect(entries).toHaveLength(1);
    const entry = entries[0];
    expect(entry.requestId).toBe("req-999");
    expect(entry.metadata?.env).toBe("test");
    expect(entry.metadata?.domain).toBe("game");
    expect(entry.metadata?.key).toBe("game:session:1");
  });
});
