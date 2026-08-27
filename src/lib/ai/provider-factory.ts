import type { AiProvider } from "@/application/ai/types";
import type { EmbeddingProvider, MultimodalProvider, SafetyProvider } from "@/application/ai/capabilities";
import type { AiModelRole } from "@/application/ai/models";
import { resolveModelId } from "@/application/ai/models";
import { FakeAiProvider } from "./fake-ai-provider";
import { FakeEmbeddingProvider, FakeSafetyProvider, FakeVisionProvider } from "./fake-capability-providers";
import { NvidiaNimProvider } from "./nvidia-nim-provider";
import { NvidiaEmbeddingProvider } from "./nvidia-embedding-provider";
import { NvidiaSafetyProvider } from "./nvidia-safety-provider";
import { NvidiaVisionProvider } from "./nvidia-vision-provider";

let defaultProviderInstance: AiProvider | null = null;
const textProvidersByRole = new Map<AiModelRole, AiProvider>();
let embeddingProviderInstance: EmbeddingProvider | null = null;
let safetyProviderInstance: SafetyProvider | null = null;
let visionProviderInstance: MultimodalProvider | null = null;

function isFakeMode(): boolean {
  return process.env.AI_PROVIDER === "fake" || process.env.NODE_ENV === "test";
}

/**
 * AI-COACH-BACKEND-A — AI Sağlayıcı Fabrikası (geriye dönük uyumluluk).
 * Varsayılan (fastCoach) metin sağlayıcısını döner.
 */
export function getAiProvider(override?: AiProvider): AiProvider {
  if (override) return override;

  if (isFakeMode()) {
    return new FakeAiProvider();
  }

  if (!defaultProviderInstance) {
    defaultProviderInstance = new NvidiaNimProvider();
  }

  return defaultProviderInstance;
}

/**
 * AI-COACH-MULTI-MODEL-A — Rol bazında metin üretim sağlayıcısı.
 * Router bu fonksiyonu kullanarak "hangi model" sorusunu asla kendisi
 * çözmez — model id çözümü tamamen `models.ts` kataloğundan gelir.
 */
export function getTextGenerationProviderForRole(
  role: AiModelRole,
  override?: AiProvider,
): AiProvider {
  if (override) return override;

  if (isFakeMode()) {
    return new FakeAiProvider({ modelName: `fake-${role}` });
  }

  const cached = textProvidersByRole.get(role);
  if (cached) return cached;

  const modelId = resolveModelId(role);
  const chatTemplateKwargs = roleChatTemplateKwargs(role);
  const instance = new NvidiaNimProvider({ model: modelId, chatTemplateKwargs });
  textProvidersByRole.set(role, instance);
  return instance;
}

function roleChatTemplateKwargs(role: AiModelRole): Record<string, unknown> | undefined {
  switch (role) {
    case "deepReasoning":
      return { enable_thinking: true };
    case "critic":
      return { thinking: true, reasoning_effort: "high" };
    default:
      return undefined;
  }
}

export function getEmbeddingProvider(override?: EmbeddingProvider): EmbeddingProvider {
  if (override) return override;
  if (isFakeMode()) return new FakeEmbeddingProvider();

  if (!embeddingProviderInstance) {
    embeddingProviderInstance = new NvidiaEmbeddingProvider({ model: resolveModelId("embedding") });
  }
  return embeddingProviderInstance;
}

export function getSafetyProvider(override?: SafetyProvider): SafetyProvider {
  if (override) return override;
  if (isFakeMode()) return new FakeSafetyProvider();

  if (!safetyProviderInstance) {
    safetyProviderInstance = new NvidiaSafetyProvider({ model: resolveModelId("safety") });
  }
  return safetyProviderInstance;
}

export function getVisionProvider(override?: MultimodalProvider): MultimodalProvider {
  if (override) return override;
  if (isFakeMode()) return new FakeVisionProvider();

  if (!visionProviderInstance) {
    visionProviderInstance = new NvidiaVisionProvider({ model: resolveModelId("vision") });
  }
  return visionProviderInstance;
}

/** Testlerde sağlayıcı örneklerini sıfırlamak için kullanılır */
export function resetAiProviderInstance(): void {
  defaultProviderInstance = null;
  textProvidersByRole.clear();
  embeddingProviderInstance = null;
  safetyProviderInstance = null;
  visionProviderInstance = null;
}
