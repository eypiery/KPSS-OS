import type { AiProvider } from "@/application/ai/types";
import type { EmbeddingProvider, MultimodalProvider, SafetyProvider } from "@/application/ai/capabilities";
import type { AiModelRole } from "@/application/ai/models";
import { getModelCatalogEntry, resolveModelId, resolveTimeoutMs } from "@/application/ai/models";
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
  const timeoutMs = resolveTimeoutMs(role);
  const defaultMaxTokens = getModelCatalogEntry(role).maxOutputTokens;
  const { chatTemplateKwargs, topLevelExtra } = getRoleGenerationConfig(role);
  const instance = new NvidiaNimProvider({
    model: modelId,
    timeoutMs,
    chatTemplateKwargs,
    topLevelExtra,
    defaultMaxTokens,
  });
  textProvidersByRole.set(role, instance);
  return instance;
}

/**
 * AI-COACH-NVIDIA-COMPAT-A / AI-COACH-MODEL-STACK-CLOSE-A — role bazında
 * sabit üretim yapılandırması, `docs.api.nvidia.com`daki her modelin kendi
 * `-infer` referans sayfası canlı doğrulanarak belirlenmiştir (bkz. faz
 * raporları):
 *
 * - fastCoach (Lightning): rutin/hızlı yanıt hedeflenir — `enable_thinking:false`
 *   ile varsayılan-açık "thinking" önekini bilinçli olarak KAPATIR (final yanıt,
 *   düşük gecikme, düşük token tüketimi önceliklidir).
 * - deepReasoning (Ultra): resmi DÜZ `reasoning_effort` enum'u, kendi resmi
 *   varsayılanı olan `"high"` (en pahalı `"max"` kademesine ÇIKILMAZ).
 * - critic: yalnızca KISA, bağımsız bir eleştiri üretir — dev bir ikinci
 *   öğrenci yanıtı DEĞİL. `reasoning_effort:"low"` bilinçli olarak seçilmiştir
 *   (modelin kendi resmi varsayılanı `"medium"`dur) — reasoning, nihai
 *   `content` ile AYNI bütçeyi paylaştığından, bir önceki eleştirmenin
 *   (`reasoning_effort:"high"`) küçük/orta bütçelerde boş yanıt ürettiği
 *   canlı bulgudan (AI-COACH-NVIDIA-COMPAT-A) ders çıkarılmıştır.
 */
export function getRoleGenerationConfig(
  role: AiModelRole,
): { chatTemplateKwargs?: Record<string, unknown>; topLevelExtra?: Record<string, unknown> } {
  switch (role) {
    case "fastCoach":
      return { chatTemplateKwargs: { enable_thinking: false } };
    case "deepReasoning":
      return { topLevelExtra: { reasoning_effort: "high" } };
    case "critic":
      return { topLevelExtra: { reasoning_effort: "low" } };
    default:
      return {};
  }
}

export function getEmbeddingProvider(override?: EmbeddingProvider): EmbeddingProvider {
  if (override) return override;
  if (isFakeMode()) return new FakeEmbeddingProvider();

  if (!embeddingProviderInstance) {
    embeddingProviderInstance = new NvidiaEmbeddingProvider({
      model: resolveModelId("embedding"),
      timeoutMs: resolveTimeoutMs("embedding"),
    });
  }
  return embeddingProviderInstance;
}

export function getSafetyProvider(override?: SafetyProvider): SafetyProvider {
  if (override) return override;
  if (isFakeMode()) return new FakeSafetyProvider();

  if (!safetyProviderInstance) {
    safetyProviderInstance = new NvidiaSafetyProvider({
      model: resolveModelId("safety"),
      timeoutMs: resolveTimeoutMs("safety"),
    });
  }
  return safetyProviderInstance;
}

export function getVisionProvider(override?: MultimodalProvider): MultimodalProvider {
  if (override) return override;
  if (isFakeMode()) return new FakeVisionProvider();

  if (!visionProviderInstance) {
    visionProviderInstance = new NvidiaVisionProvider({
      model: resolveModelId("vision"),
      timeoutMs: resolveTimeoutMs("vision"),
    });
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
