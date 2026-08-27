import type {
  AiProvider,
  AiProviderInput,
  AiProviderResponse,
} from "@/application/ai/types";

export type FakeAiProviderOptions = {
  defaultResponse?: string;
  simulatedError?: Error;
  simulatedLatencyMs?: number;
  simulatedTokens?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  modelName?: string;
  /** AI-COACH-MODEL-STACK-CLOSE-A — testlerde "reasoning_content asla kullanıcıya sızmaz" garantisini doğrulamak için. */
  reasoningContent?: string;
};

/**
 * AI-COACH-BACKEND-A — Deterministik, Çevrimdışı Test AI Sağlayıcısı.
 * Birim ve entegrasyon testlerinde gerçek LLM çağrısı yapmadan güvenle kullanılır.
 */
export class FakeAiProvider implements AiProvider {
  readonly provider = "fake";
  readonly model: string;
  private defaultResponse: string;
  private simulatedError?: Error;
  private simulatedLatencyMs: number;
  private simulatedTokens?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  private reasoningContent?: string;

  /** Test kontrolleri için çağrı geçmişi */
  public calls: AiProviderInput[] = [];

  constructor(options: FakeAiProviderOptions = {}) {
    this.model = options.modelName ?? "fake-nemotron-30b";
    this.reasoningContent = options.reasoningContent;
    this.defaultResponse =
      options.defaultResponse ??
      "Merhaba! KPSS hazırlık verilerini inceledim. Bugün öncelikle birikmiş 3 Türkçe tekrarını tamamlamanı ve ardından Matematik Problemler testine odaklanmanı öneriyorum.";
    this.simulatedError = options.simulatedError;
    this.simulatedLatencyMs = options.simulatedLatencyMs ?? 20;
    this.simulatedTokens = options.simulatedTokens ?? {
      inputTokens: 150,
      outputTokens: 85,
      totalTokens: 235,
    };
  }

  setResponse(response: string) {
    this.defaultResponse = response;
  }

  setError(error?: Error) {
    this.simulatedError = error;
  }

  setTokens(tokens?: { inputTokens: number; outputTokens: number; totalTokens: number }) {
    this.simulatedTokens = tokens;
  }

  clearCalls() {
    this.calls = [];
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    this.calls.push(input);

    if (this.simulatedLatencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.simulatedLatencyMs));
    }

    if (this.simulatedError) {
      throw this.simulatedError;
    }

    return {
      content: this.defaultResponse,
      provider: this.provider,
      model: this.model,
      usage: this.simulatedTokens,
      latencyMs: this.simulatedLatencyMs,
      reasoningContent: this.reasoningContent,
    };
  }
}
