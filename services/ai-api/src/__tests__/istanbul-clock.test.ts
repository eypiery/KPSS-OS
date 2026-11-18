/**
 * W10-A1 — the coach's "today" is the Europe/Istanbul date (D-W10-7), and every progress call sends it as `today=`
 * (C8: progress-api otherwise falls back to the UTC date).
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import { createOwnerContextClients, createOwnerLearnerContextSource } from "../orchestration/context-builder.js";
import { createCoachService } from "../orchestration/coach-service.js";
import { istanbulDate } from "../orchestration/istanbul-clock.js";
import { FakeAiProvider, FakeMultimodalProvider } from "../providers/fake-ai-provider.js";
import { FakeClassifySafetyProvider } from "../providers/fake-capability-providers.js";
import { loadOrchestrationConfig, validateAiOrchestrationConfig } from "../config.js";

interface RecordedRequest {
  readonly path: string;
  readonly query: URLSearchParams;
}

let server: Server;
let baseUrl: string;
const recorded: RecordedRequest[] = [];

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    recorded.push({ path: url.pathname, query: url.searchParams });
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "NOT_FOUND" } }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("W10-A1 Istanbul clock", () => {
  it("2026-01-01T21:30Z is already 2026-01-02 in Istanbul", () => {
    expect(istanbulDate(new Date("2026-01-01T21:30:00Z"))).toBe("2026-01-02");
  });

  it("2026-01-01T20:59Z is still 2026-01-01 in Istanbul", () => {
    expect(istanbulDate(new Date("2026-01-01T20:59:00Z"))).toBe("2026-01-01");
  });

  it("the Istanbul date differs from the UTC date between 21:00 and 24:00 UTC (the C8 window)", () => {
    const instant = new Date("2026-06-30T22:15:00Z");
    expect(instant.toISOString().slice(0, 10)).toBe("2026-06-30");
    expect(istanbulDate(instant)).toBe("2026-07-01");
  });

  it("every progress call of the coach sends today= with the Istanbul date (deep and fast profiles)", async () => {
    const config = validateAiOrchestrationConfig(
      loadOrchestrationConfig({
        AI_API_PROGRESS_BASE_URL: baseUrl,
        AI_API_PROGRESS_SERVICE_SECRET: "progress-pair-secret",
        AI_API_EXAMS_BASE_URL: baseUrl,
        AI_API_EXAMS_SERVICE_SECRET: "exams-pair-secret",
        AI_API_PLANNER_BASE_URL: baseUrl,
        AI_API_PLANNER_SERVICE_SECRET: "planner-pair-secret",
        AI_API_SETTINGS_BASE_URL: baseUrl,
        AI_API_SETTINGS_SERVICE_SECRET: "settings-pair-secret",
      }),
    );
    const service = createCoachService({
      repo: new InMemoryAiPersistenceRepository(),
      contextSource: createOwnerLearnerContextSource(createOwnerContextClients(config)),
      providers: {
        text: (role) => new FakeAiProvider({ model: `fake-${role}`, latencyMs: 0 }),
        vision: () => new FakeMultimodalProvider(),
        safety: () => new FakeClassifySafetyProvider(),
      },
      clock: () => new Date("2026-01-01T21:30:00Z"),
    });

    recorded.length = 0;
    await service.ask("11111111-1111-4111-8111-111111111111", { message: "Bugün ne çalışmalıyım?" }); // fast
    await service.ask("11111111-1111-4111-8111-111111111111", {
      message: "Matematik performansımı detaylı analiz eder misin?",
    }); // deep

    const progressCalls = recorded.filter((r) => r.path === "/v1/internal/progress/ai-context");
    expect(progressCalls).toHaveLength(2);
    for (const call of progressCalls) {
      expect(call.query.get("today")).toBe("2026-01-02");
      expect(call.query.get("userId")).toBe("11111111-1111-4111-8111-111111111111");
    }
  });
});
