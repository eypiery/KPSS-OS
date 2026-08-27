/**
 * @fileoverview NVIDIA Vision Provider for standalone AI Service.
 */

import type {
  MultimodalProvider,
  MultimodalProviderInput,
  AiProviderResponse,
} from "../domain/types.js";
import { callNvidiaChatCompletions, streamNvidiaChatCompletion } from "./nvidia-chat-client.js";

export interface NvidiaVisionProviderOptions {
  apiKey?: string;
  baseUrl?: string;
  model: string;
  timeoutMs: number;
}

export class NvidiaVisionProvider implements MultimodalProvider {
  readonly provider = "nvidia_nim";
  readonly capability = "vision";
  readonly model: string;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaVisionProviderOptions) {
    this.apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
    this.baseUrl = (options.baseUrl ?? process.env.NVIDIA_NIM_BASE_URL ?? "https://integrate.api.nvidia.com/v1").replace(/\/+$/, "");
    this.model = options.model;
    this.timeoutMs = options.timeoutMs;
  }

  private buildMultimodalMessages(input: MultimodalProviderInput) {
    const prior = input.messages.slice(0, -1).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const lastUserMessage = input.messages[input.messages.length - 1];
    const userText = lastUserMessage ? lastUserMessage.content : "";

    const userContent: Array<Record<string, unknown>> = [
      { type: "text", text: userText },
      { type: "image_url", image_url: { url: input.imageDataUrl } },
    ];

    return [
      { role: "system", content: input.systemPrompt },
      ...prior,
      { role: "user", content: userContent },
    ];
  }

  async generateFromImage(input: MultimodalProviderInput): Promise<AiProviderResponse> {
    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
      },
      {
        messages: this.buildMultimodalMessages(input),
        maxTokens: input.maxTokens ?? 2048,
        temperature: input.temperature ?? 0.95,
        signal: input.signal,
      }
    );

    return {
      content: result.content,
      provider: this.provider,
      model: this.model,
      latencyMs: result.latencyMs,
      usage: result.usage,
    };
  }

  async generateFromImageStream(
    input: MultimodalProviderInput,
    onToken: (delta: string) => void
  ): Promise<AiProviderResponse> {
    const result = await streamNvidiaChatCompletion(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
      },
      {
        messages: this.buildMultimodalMessages(input),
        maxTokens: input.maxTokens ?? 2048,
        temperature: input.temperature ?? 0.95,
        signal: input.signal,
      },
      onToken
    );

    return {
      content: result.content,
      provider: this.provider,
      model: this.model,
      latencyMs: result.latencyMs,
      usage: result.usage,
    };
  }
}
