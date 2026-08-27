/**
 * @fileoverview Provider Factory in standalone AI service.
 * Resolves Nvidia NIM / Vision / Safety / Fake providers based on configuration.
 */

import type { AiModelRole, AiProvider, MultimodalProvider, SafetyProvider } from "../domain/types.js";
import { resolveModelId, resolveTimeoutMs, getModelCatalogEntry } from "../domain/models.js";
import { NvidiaNimProvider } from "./nvidia-nim-provider.js";
import { NvidiaVisionProvider } from "./nvidia-vision-provider.js";
import { NvidiaSafetyProvider } from "./nvidia-safety-provider.js";
import { FakeAiProvider, FakeMultimodalProvider, FakeSafetyProvider } from "./fake-ai-provider.js";
import type { AiApiConfig } from "../config.js";

export interface ProviderBundle {
  providers: Record<AiModelRole, AiProvider>;
  visionProvider: MultimodalProvider;
  safetyProvider: SafetyProvider;
}

export function createProviderBundle(config: AiApiConfig): ProviderBundle {
  if (config.fakeAiEnabled) {
    return {
      providers: {
        fastCoach: new FakeAiProvider({ model: "fake-fast-coach" }),
        deepReasoning: new FakeAiProvider({ model: "fake-deep-reasoning" }),
        critic: new FakeAiProvider({ model: "fake-critic" }),
        vision: new FakeAiProvider({ model: "fake-vision" }),
        embedding: new FakeAiProvider({ model: "fake-embedding" }),
        safety: new FakeAiProvider({ model: "fake-safety" }),
      },
      visionProvider: new FakeMultimodalProvider(),
      safetyProvider: new FakeSafetyProvider(),
    };
  }

  const createNimForRole = (role: AiModelRole): AiProvider => {
    const entry = getModelCatalogEntry(role);
    const model = resolveModelId(role);
    const timeoutMs = resolveTimeoutMs(role);

    return new NvidiaNimProvider({
      apiKey: config.nvidiaApiKey,
      baseUrl: config.nvidiaBaseUrl,
      model,
      timeoutMs,
      defaultMaxTokens: entry.maxOutputTokens,
    });
  };

  const visionProvider = new NvidiaVisionProvider({
    apiKey: config.nvidiaApiKey,
    baseUrl: config.nvidiaBaseUrl,
    model: resolveModelId("vision"),
    timeoutMs: resolveTimeoutMs("vision"),
  });

  const safetyProvider = new NvidiaSafetyProvider({
    apiKey: config.nvidiaApiKey,
    baseUrl: config.nvidiaBaseUrl,
    model: resolveModelId("safety"),
    timeoutMs: resolveTimeoutMs("safety"),
  });

  return {
    providers: {
      fastCoach: createNimForRole("fastCoach"),
      deepReasoning: createNimForRole("deepReasoning"),
      critic: createNimForRole("critic"),
      vision: createNimForRole("vision"),
      embedding: createNimForRole("embedding"),
      safety: createNimForRole("safety"),
    },
    visionProvider,
    safetyProvider,
  };
}
