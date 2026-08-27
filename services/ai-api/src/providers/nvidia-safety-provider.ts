/**
 * @fileoverview NVIDIA Content Safety Provider for standalone AI Service.
 */

import type { SafetyProvider, SafetyCheckResult } from "../domain/types.js";
import { callNvidiaChatCompletions } from "./nvidia-chat-client.js";

export interface NvidiaSafetyProviderOptions {
  apiKey?: string;
  baseUrl?: string;
  model: string;
  timeoutMs: number;
}

export class NvidiaSafetyProvider implements SafetyProvider {
  readonly provider = "nvidia_nim";
  readonly capability = "safety";
  readonly model: string;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaSafetyProviderOptions) {
    this.apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
    this.baseUrl = (options.baseUrl ?? process.env.NVIDIA_NIM_BASE_URL ?? "https://integrate.api.nvidia.com/v1").replace(/\/+$/, "");
    this.model = options.model;
    this.timeoutMs = options.timeoutMs;
  }

  async checkSafety(text: string): Promise<SafetyCheckResult> {
    try {
      const result = await callNvidiaChatCompletions(
        {
          apiKey: this.apiKey,
          baseUrl: this.baseUrl,
          model: this.model,
          timeoutMs: this.timeoutMs,
          chatTemplateKwargs: { request_categories: "/categories" },
        },
        {
          messages: [{ role: "user", content: text }],
          maxTokens: 128,
          temperature: 0.01,
        }
      );

      const normalized = result.content.trim().toLowerCase();
      const isUnsafe = normalized.includes("unsafe") || normalized.includes("violates");
      return {
        safe: !isUnsafe,
        categories: { flagged: isUnsafe },
        rawResponse: result.content,
      };
    } catch {
      // Fail-open for safety pipeline timeout/error to avoid blocking student learning on provider hiccups
      return { safe: true, categories: {} };
    }
  }
}
