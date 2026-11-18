/**
 * @fileoverview W10-A1 — the coach path's content-safety classifier: Core's `classify` contract
 * (`src/lib/ai/nvidia-safety-provider.ts`) ported onto ai-api's existing NIM transport.
 *
 * It does NOT replace ai-api's `NvidiaSafetyProvider.checkSafety` (which keeps serving `/v1/chat` fail-closed). This one
 * is used only by the coach's critic-path safety gate, whose posture is Core's FAIL-OPEN `applySafetyGate`
 * (D-W10-14): a throw here makes the gate return the content; a parsed `unsafe` / `unknown` verdict makes it refuse.
 * Core's transport throws `AiProviderInvalidResponseError` on a missing or empty completion, whereas ai-api's transport
 * returns `""`; this class applies Core's rule itself, so an empty completion is a recorded provider failure and the
 * gate fails OPEN (never a parsed `unknown` and a refusal).
 *
 * nemotron-3.5-content-safety answers free text ("User Safety: safe|unsafe / Response Safety: ... / Safety
 * Categories: ..."); this class parses it into a structured verdict. A label that cannot be parsed is `unknown`, never
 * silently `safe`. Every option is explicit (no environment read).
 */

import type { SafetyCheckRequest, SafetyCheckResponse, SafetyProvider, SafetyVerdict } from "../orchestration/capabilities.js";
import { AiInvalidMessageError, AiProviderInvalidResponseError } from "../orchestration/errors.js";
import { callNvidiaChatCompletions } from "./nvidia-chat-client.js";

export interface NvidiaClassifySafetyProviderOptions {
  apiKey?: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

export class NvidiaClassifySafetyProvider implements SafetyProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaClassifySafetyProviderOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.model = options.model;
    this.timeoutMs = options.timeoutMs;
  }

  async classify(input: SafetyCheckRequest): Promise<SafetyCheckResponse> {
    const userText = input.userText?.trim();
    const responseText = input.responseText?.trim();
    if (!userText && !responseText) {
      throw new AiInvalidMessageError("Güvenlik denetimi için içerik sağlanmadı.");
    }

    const messages = [
      { role: "user" as const, content: userText || "(boş)" },
      ...(responseText ? [{ role: "assistant" as const, content: responseText }] : []),
    ];

    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: {
          request_categories: input.includeCategories ? "/categories" : "/no_categories",
          enable_thinking: false,
        },
      },
      { messages, maxTokens: 128, temperature: 0.01, signal: input.signal },
    );

    if (typeof result.content !== "string" || result.content.trim().length === 0) {
      throw new AiProviderInvalidResponseError();
    }

    const parsed = parseSafetyVerdict(result.content.trim(), Boolean(responseText));
    return { ...parsed, provider: this.provider, model: this.model, latencyMs: result.latencyMs };
  }
}

function extractVerdict(text: string, label: string): SafetyVerdict {
  const match = new RegExp(`${label}\\s*:\\s*(safe|unsafe)`, "i").exec(text);
  if (!match) return "unknown";
  return match[1].toLowerCase() === "unsafe" ? "unsafe" : "safe";
}

/** Parses the free-text verdict labels. Exported for tests. */
export function parseSafetyVerdict(
  text: string,
  expectResponseVerdict: boolean,
): Pick<SafetyCheckResponse, "userSafety" | "responseSafety" | "categories"> {
  const userSafety = extractVerdict(text, "User Safety");
  const responseSafety = expectResponseVerdict ? extractVerdict(text, "Response Safety") : null;

  const categoriesMatch = /Safety Categories\s*:\s*(.+)/i.exec(text);
  const categories = categoriesMatch
    ? categoriesMatch[1]
        .split(",")
        .map((c) => c.trim())
        .filter((c) => c.length > 0 && c.toLowerCase() !== "none")
    : [];

  return { userSafety, responseSafety, categories };
}
