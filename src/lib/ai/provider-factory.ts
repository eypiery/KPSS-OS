import type { AiProvider } from "@/application/ai/types";
import { FakeAiProvider } from "./fake-ai-provider";
import { NvidiaNimProvider } from "./nvidia-nim-provider";

let defaultProviderInstance: AiProvider | null = null;

/**
 * AI-COACH-BACKEND-A — AI Sağlayıcı Fabrikası.
 * Ortama ve yapılandırmaya göre doğru AiProvider uygulamasını döner.
 */
export function getAiProvider(override?: AiProvider): AiProvider {
  if (override) return override;

  if (process.env.AI_PROVIDER === "fake" || process.env.NODE_ENV === "test") {
    return new FakeAiProvider();
  }

  if (!defaultProviderInstance) {
    defaultProviderInstance = new NvidiaNimProvider();
  }

  return defaultProviderInstance;
}

/** Testlerde sağlayıcı örneğini sıfırlamak için kullanılır */
export function resetAiProviderInstance(): void {
  defaultProviderInstance = null;
}
