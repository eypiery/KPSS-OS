/**
 * @fileoverview NVIDIA NIM Text Generation Provider for standalone AI Service.
 */

import type { AiProvider, AiProviderInput, AiProviderResponse } from "../domain/types.js";
import { callNvidiaChatCompletions, streamNvidiaChatCompletion } from "./nvidia-chat-client.js";

export interface NvidiaNimProviderOptions {
  apiKey?: string;
  baseUrl?: string;
  model: string;
  timeoutMs: number;
  chatTemplateKwargs?: Record<string, unknown>;
  topLevelExtra?: Record<string, unknown>;
  defaultMaxTokens?: number;
  /** W10-A1 — optional default temperature (Core's coach providers use 0.6); unset keeps the transport default. */
  defaultTemperature?: number;
  /** W10-A1 — request and return streamed usage (Core's coach behaviour); unset keeps the original stream call. */
  includeStreamUsage?: boolean;
}

export class NvidiaNimProvider implements AiProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly chatTemplateKwargs?: Record<string, unknown>;
  private readonly topLevelExtra?: Record<string, unknown>;
  private readonly defaultMaxTokens?: number;
  private readonly defaultTemperature?: number;
  private readonly includeStreamUsage?: boolean;

  constructor(options: NvidiaNimProviderOptions) {
    this.apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
    this.baseUrl = (options.baseUrl ?? process.env.NVIDIA_NIM_BASE_URL ?? "https://integrate.api.nvidia.com/v1").replace(/\/+$/, "");
    this.model = options.model;
    this.timeoutMs = options.timeoutMs;
    this.chatTemplateKwargs = options.chatTemplateKwargs;
    this.topLevelExtra = options.topLevelExtra;
    this.defaultMaxTokens = options.defaultMaxTokens;
    this.defaultTemperature = options.defaultTemperature;
    this.includeStreamUsage = options.includeStreamUsage;
  }

  private buildMessages(input: AiProviderInput) {
    return [
      { role: "system" as const, content: input.systemPrompt },
      ...input.messages.map((m) => ({ role: m.role, content: m.content })),
    ];
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: this.chatTemplateKwargs,
        topLevelExtra: this.topLevelExtra,
      },
      {
        messages: this.buildMessages(input),
        maxTokens: input.maxTokens ?? this.defaultMaxTokens,
        temperature: input.temperature ?? this.defaultTemperature,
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

  async generateTextStream(
    input: AiProviderInput,
    onToken: (delta: string) => void
  ): Promise<AiProviderResponse> {
    const result = await streamNvidiaChatCompletion(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: this.chatTemplateKwargs,
        topLevelExtra: this.topLevelExtra,
        ...(this.includeStreamUsage ? { includeStreamUsage: true } : {}),
      },
      {
        messages: this.buildMessages(input),
        maxTokens: input.maxTokens ?? this.defaultMaxTokens,
        temperature: input.temperature ?? this.defaultTemperature,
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
