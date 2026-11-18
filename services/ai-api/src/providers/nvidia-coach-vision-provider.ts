/**
 * @fileoverview W10-A1 — the coach's vision provider: Core `src/lib/ai/nvidia-vision-provider.ts` ported onto ai-api's
 * existing NIM transport ("provider unchanged", D-W10-14).
 *
 * It does NOT replace ai-api's `NvidiaVisionProvider` (which keeps serving `/v1/chat` unchanged). Core's request is
 * carried exactly:
 *  - the image part BEFORE the text part in the last user message;
 *  - `reasoning_effort: "low"` at the body root — muse-glimmer's default is `"high"`, whose reasoning trace shares the
 *    `max_tokens` budget and returned empty content in Core's live smoke test;
 *  - `top_p: 1.0`, `max_tokens` 2048 and temperature 0.95 unless the caller sets them.
 * Every option is explicit (no environment read). Core's empty-content rule and error classes are applied by the
 * wrapper in `coach-provider-factory.ts`.
 */

import type { MultimodalGenerateInput, MultimodalGenerateResponse, MultimodalProvider } from "../orchestration/capabilities.js";
import { callNvidiaChatCompletions } from "./nvidia-chat-client.js";

export type CoachVisionReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "max";

export interface NvidiaCoachVisionProviderOptions {
  apiKey?: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  /** Core default `"low"`. */
  reasoningEffort?: CoachVisionReasoningEffort;
}

export const COACH_VISION_DEFAULT_MAX_TOKENS = 2048;
export const COACH_VISION_DEFAULT_TEMPERATURE = 0.95;
export const COACH_VISION_DEFAULT_TOP_P = 1.0;
export const COACH_VISION_DEFAULT_REASONING_EFFORT: CoachVisionReasoningEffort = "low";

export class NvidiaCoachVisionProvider implements MultimodalProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly reasoningEffort: CoachVisionReasoningEffort;

  constructor(options: NvidiaCoachVisionProviderOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.model = options.model;
    this.timeoutMs = options.timeoutMs;
    this.reasoningEffort = options.reasoningEffort ?? COACH_VISION_DEFAULT_REASONING_EFFORT;
  }

  async generateFromImage(input: MultimodalGenerateInput): Promise<MultimodalGenerateResponse> {
    const priorMessages = input.messages.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
    const lastUserMessage = input.messages[input.messages.length - 1];

    const messages = [
      { role: "system", content: input.systemPrompt },
      ...priorMessages,
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: input.imageDataUrl } },
          { type: "text", text: lastUserMessage?.content ?? "" },
        ],
      },
    ];

    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        topLevelExtra: { reasoning_effort: this.reasoningEffort },
      },
      {
        messages,
        maxTokens: input.maxTokens ?? COACH_VISION_DEFAULT_MAX_TOKENS,
        temperature: input.temperature ?? COACH_VISION_DEFAULT_TEMPERATURE,
        topP: COACH_VISION_DEFAULT_TOP_P,
        signal: input.signal,
      },
    );

    return {
      content: result.content,
      provider: this.provider,
      model: this.model,
      usage: result.usage,
      latencyMs: result.latencyMs,
    };
  }
}
