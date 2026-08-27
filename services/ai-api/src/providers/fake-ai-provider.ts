/**
 * @fileoverview Mock AI Providers for testing and offline development.
 */

import type {
  AiProvider,
  AiProviderInput,
  AiProviderResponse,
  MultimodalProvider,
  MultimodalProviderInput,
  SafetyProvider,
  SafetyCheckResult,
} from "../domain/types.js";

export class FakeAiProvider implements AiProvider {
  readonly provider = "fake_ai";
  readonly model: string;
  private responseContent: string;
  private latencyMs: number;

  constructor(options: { model?: string; responseContent?: string; latencyMs?: number } = {}) {
    this.model = options.model ?? "fake-model-v1";
    this.responseContent =
      options.responseContent ??
      "KPSS Koçluk Analizi: Bugün Tarih ve Coğrafya derslerine odaklanmanız ve bekleyen 5 tekrarınızı tamamlamanız önerilir.";
    this.latencyMs = options.latencyMs ?? 50;
  }

  setResponse(content: string): void {
    this.responseContent = content;
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    if (this.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this.latencyMs));
    }

    const lastUserMsg = input.messages[input.messages.length - 1];
    const userPrompt = lastUserMsg ? lastUserMsg.content : "";

    const content = this.responseContent.includes("KPSS")
      ? this.responseContent
      : `KPSS Yanıt: "${userPrompt.slice(0, 30)}..." sorunuz incelendi. Düzenli soru çözümü ve tekrar önerilir.`;

    return {
      content,
      provider: this.provider,
      model: this.model,
      latencyMs: this.latencyMs,
      usage: { promptTokens: 35, completionTokens: 45, totalTokens: 80 },
    };
  }

  async generateTextStream(
    input: AiProviderInput,
    onToken: (delta: string) => void
  ): Promise<AiProviderResponse> {
    const full = await this.generateText(input);
    const words = full.content.split(" ");

    for (let i = 0; i < words.length; i++) {
      const delta = (i === 0 ? "" : " ") + words[i];
      onToken(delta);
      if (this.latencyMs > 0) {
        await new Promise((r) => setTimeout(r, Math.min(10, this.latencyMs / words.length)));
      }
    }

    return full;
  }
}

export class FakeMultimodalProvider implements MultimodalProvider {
  readonly provider = "fake_ai";
  readonly capability = "vision";
  readonly model = "fake-vision-v1";

  async generateFromImage(_input: MultimodalProviderInput): Promise<AiProviderResponse> {
    void _input.imageDataUrl;
    return {
      content: "Görsel incelendi: Soru metnindeki tarih sorusu doğru analiz edildi.",
      provider: this.provider,
      model: this.model,
      latencyMs: 80,
      usage: { promptTokens: 50, completionTokens: 30, totalTokens: 80 },
    };
  }

  async generateFromImageStream(
    input: MultimodalProviderInput,
    onToken: (delta: string) => void
  ): Promise<AiProviderResponse> {
    const full = await this.generateFromImage(input);
    onToken(full.content);
    return full;
  }
}

export class FakeSafetyProvider implements SafetyProvider {
  readonly provider = "fake_ai";
  readonly capability = "safety";
  readonly model = "fake-safety-v1";

  async checkSafety(_text: string): Promise<SafetyCheckResult> {
    void _text.length;
    return { safe: true, categories: {} };
  }
}
