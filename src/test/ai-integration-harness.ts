/**
 * @fileoverview Test harness for AI Coach integration tests.
 * Boots in-process Standalone AI API with InMemoryAiPersistenceRepository.
 */

import { TestTokenVerifier } from "@kpss/service-core";
import { createAiApp, type AiAppInstance } from "../../services/ai-api/src/app.js";
import { InMemoryAiPersistenceRepository } from "../../services/ai-api/src/adapters/in-memory-ai-persistence-repository.js";

const AI_SECRET = "synthetic-core-to-ai-harness-credential";

export interface AiHarness {
  baseUrl: string;
  secret: string;
  repo: InMemoryAiPersistenceRepository;
  token: (userId: string) => string;
  close: () => Promise<void>;
}

export async function startAiTestHarness(): Promise<AiHarness> {
  const verifier = new TestTokenVerifier();
  const repo = new InMemoryAiPersistenceRepository();

  const aiApp: AiAppInstance = createAiApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-ai-test-harness",
      serviceAuthCallersJson: JSON.stringify({ core: AI_SECRET }),
    },
    verifier,
    repo,
  });

  const { port } = await aiApp.server.listen(0);
  const baseUrl = `http://127.0.0.1:${port}`;

  process.env.AI_API_BASE_URL = baseUrl;
  process.env.AI_SERVICE_SECRET = AI_SECRET;

  return {
    baseUrl,
    secret: AI_SECRET,
    repo,
    token: (userId: string) => {
      const t = `test-jwt-${userId}`;
      verifier.registerMockToken(t, {
        sub: userId,
        email: `${userId}@kpss-os.test`,
        role: "authenticated",
      });
      return t;
    },
    close: async () => {
      await aiApp.close();
      delete process.env.AI_API_BASE_URL;
      delete process.env.AI_SERVICE_SECRET;
    },
  };
}
