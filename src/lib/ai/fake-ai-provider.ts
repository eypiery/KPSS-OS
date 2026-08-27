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
  /** AI-COACH-LATENCY-A — `generateTextStream` bu kelimelere bölünmüş parçalar halinde `onToken`ı çağırır (varsayılan: tek parça). */
  streamChunks?: string[];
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
  private streamChunks?: string[];

  /** Test kontrolleri için çağrı geçmişi */
  public calls: AiProviderInput[] = [];
  /** AI-COACH-LATENCY-A — `generateTextStream` üzerinden yapılan çağrılar (ayrı sayaç — akış-farkında testler bu ikisini ayırt edebilsin). */
  public streamCalls: AiProviderInput[] = [];

  constructor(options: FakeAiProviderOptions = {}) {
    this.model = options.modelName ?? "fake-nemotron-30b";
    this.reasoningContent = options.reasoningContent;
    this.streamChunks = options.streamChunks;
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

  /**
   * AI-COACH-LATENCY-A — çevrimdışı akış sahtesi. `onToken`, YALNIZCA
   * `defaultResponse`in (öğrenci-yüzü) parçalarıyla çağrılır — testler bu
   * sayede "reasoning_content akışa asla sızmaz" garantisini gerçek bir
   * NVIDIA çağrısı yapmadan doğrulayabilir.
   */
  async generateTextStream(
    input: AiProviderInput,
    onToken: (delta: string) => void,
  ): Promise<AiProviderResponse> {
    this.calls.push(input);
    this.streamCalls.push(input);

    if (this.simulatedLatencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.simulatedLatencyMs));
    }

    if (this.simulatedError) {
      throw this.simulatedError;
    }

    const chunks = this.streamChunks ?? [this.defaultResponse];
    for (const chunk of chunks) {
      onToken(chunk);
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
