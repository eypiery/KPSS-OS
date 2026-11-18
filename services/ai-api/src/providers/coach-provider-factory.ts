/**
 * @fileoverview W10-A1 — provider resolution for the coach orchestration (port of Core `src/lib/ai/provider-factory.ts`
 * onto ai-api's existing NIM transport; "provider unchanged", D-W10-14).
 *
 * Per role, exactly as Core configures it:
 *  - model id and timeout from the catalog (`domain/models.ts`), max tokens from the role entry;
 *  - Core's fixed per-role generation config ({@link getCoachRoleGenerationConfig});
 *  - Core's default temperature 0.6 for text roles;
 *  - vision via `NvidiaCoachVisionProvider` (Core's request: image part first, `reasoning_effort: "low"`, `top_p` 1.0),
 *    safety via the `classify` port of Core's safety provider;
 *  - streamed text calls request and return usage (`stream_options.include_usage`), as Core does.
 * Fake mode (`fakeAiEnabled`) returns deterministic offline fakes and makes no network call.
 *
 * Every NIM-backed provider is wrapped so its failures carry Core's error SEMANTICS: ai-api's transport throws
 * `ServiceError`s (and a raw `TypeError` on a network failure, and accepts an empty completion), whereas Core throws
 * `AiProviderUnavailableError` / `AiProviderTimeoutError` / `AiRateLimitedError` / `AiProviderNotConfiguredError` /
 * `AiProviderInvalidResponseError`. The wrapper maps the former onto the latter, so the single bounded fallback fires
 * on exactly the conditions it fires on in Core. The safety provider's errors are mapped the same way (so a timeout is
 * recorded as `timeout`, as in Core); its empty-completion rule lives in the classify provider itself.
 */

import type { AiApiConfig } from "../config.js";
import { getModelCatalogEntry, resolveModelId, resolveTimeoutMs } from "../domain/models.js";
import type { AiModelRole } from "../domain/types.js";
import type {
  MultimodalGenerateInput,
  MultimodalGenerateResponse,
  MultimodalProvider,
  SafetyCheckRequest,
  SafetyCheckResponse,
  SafetyProvider,
} from "../orchestration/capabilities.js";
import type { CoachProviderSet } from "../orchestration/coach-service.js";
import { AI_COACH_DEFAULT_TEMPERATURE } from "../orchestration/coach-config.js";
import {
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
} from "../orchestration/errors.js";
import type { AiProvider, AiProviderInput, AiProviderResponse } from "../orchestration/types.js";
import { FakeClassifySafetyProvider } from "./fake-capability-providers.js";
import { FakeAiProvider, FakeMultimodalProvider } from "./fake-ai-provider.js";
import { NvidiaClassifySafetyProvider } from "./nvidia-classify-safety-provider.js";
import { NvidiaCoachVisionProvider } from "./nvidia-coach-vision-provider.js";
import { NvidiaNimProvider } from "./nvidia-nim-provider.js";

const DEFAULT_NIM_BASE_URL = "https://integrate.api.nvidia.com/v1";

/** Core `getRoleGenerationConfig`: fixed per-role NIM parameters (never client-supplied). */
export function getCoachRoleGenerationConfig(role: AiModelRole): {
  chatTemplateKwargs?: Record<string, unknown>;
  topLevelExtra?: Record<string, unknown>;
} {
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

/** Maps an ai-api transport failure onto Core's provider error classes (identity for anything else). */
export function toCoreProviderError(err: unknown): unknown {
  if (typeof err === "object" && err !== null && (err as { name?: unknown }).name === "ServiceError") {
    const code = (err as { code?: unknown }).code;
    const message = err instanceof Error ? err.message : "";
    if (code === "RATE_LIMITED") return new AiRateLimitedError("AI servisi şu anda yoğun. Lütfen biraz sonra tekrar dene.");
    if (code === "GATEWAY_TIMEOUT") return new AiProviderTimeoutError();
    if (code === "SERVICE_UNAVAILABLE") {
      if (/API key is not configured/.test(message) || /HTTP (401|403)\b/.test(message)) {
        return new AiProviderNotConfiguredError();
      }
      if (/HTTP (408|504)\b/.test(message)) return new AiProviderTimeoutError();
      const status = /HTTP (\d{3})\b/.exec(message);
      return new AiProviderUnavailableError(undefined, status ? Number(status[1]) : undefined);
    }
    if (code === "INTERNAL_ERROR") return new AiProviderInvalidResponseError();
    return err;
  }
  if (err instanceof TypeError) return new AiProviderUnavailableError();
  return err;
}

function requireContent(response: AiProviderResponse): AiProviderResponse {
  if (typeof response.content !== "string" || response.content.trim().length === 0) {
    throw new AiProviderInvalidResponseError();
  }
  return { ...response, content: response.content.trim() };
}

/** A NIM text provider with Core's error semantics and Core's empty-completion rule. */
class CoreSemanticsTextProvider implements AiProvider {
  constructor(private readonly inner: NvidiaNimProvider) {}

  get provider(): string {
    return this.inner.provider;
  }

  get model(): string {
    return this.inner.model;
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    let response: AiProviderResponse;
    try {
      response = await this.inner.generateText(input);
    } catch (err) {
      throw toCoreProviderError(err);
    }
    return requireContent(response);
  }

  async generateTextStream(input: AiProviderInput, onToken: (delta: string) => void): Promise<AiProviderResponse> {
    let response: AiProviderResponse;
    try {
      response = await this.inner.generateTextStream(input, onToken);
    } catch (err) {
      throw toCoreProviderError(err);
    }
    return requireContent(response);
  }
}

class CoreSemanticsVisionProvider implements MultimodalProvider {
  constructor(private readonly inner: NvidiaCoachVisionProvider) {}

  get provider(): string {
    return this.inner.provider;
  }

  get model(): string {
    return this.inner.model;
  }

  async generateFromImage(input: MultimodalGenerateInput): Promise<MultimodalGenerateResponse> {
    let response: MultimodalGenerateResponse;
    try {
      response = await this.inner.generateFromImage(input);
    } catch (err) {
      throw toCoreProviderError(err);
    }
    if (typeof response.content !== "string" || response.content.trim().length === 0) {
      throw new AiProviderInvalidResponseError();
    }
    return { ...response, content: response.content.trim() };
  }
}

/** The classify safety provider with Core's error classes (the gate stays fail-open on any throw). */
class CoreSemanticsSafetyProvider implements SafetyProvider {
  constructor(private readonly inner: NvidiaClassifySafetyProvider) {}

  get provider(): string {
    return this.inner.provider;
  }

  get model(): string {
    return this.inner.model;
  }

  async classify(input: SafetyCheckRequest): Promise<SafetyCheckResponse> {
    try {
      return await this.inner.classify(input);
    } catch (err) {
      throw toCoreProviderError(err);
    }
  }
}

export type CoachProviderConfig = Pick<AiApiConfig, "fakeAiEnabled" | "nvidiaApiKey" | "nvidiaBaseUrl">;

/** The coach's provider set. Providers are created lazily and cached per role. */
export function createCoachProviderSet(config: CoachProviderConfig): CoachProviderSet {
  const baseUrl = config.nvidiaBaseUrl ?? DEFAULT_NIM_BASE_URL;
  const textCache = new Map<AiModelRole, AiProvider>();
  let vision: MultimodalProvider | undefined;
  let safety: SafetyProvider | undefined;

  return {
    text(role: AiModelRole): AiProvider {
      const cached = textCache.get(role);
      if (cached) return cached;
      let created: AiProvider;
      if (config.fakeAiEnabled) {
        created = new FakeAiProvider({ model: `fake-${role}` });
      } else {
        const { chatTemplateKwargs, topLevelExtra } = getCoachRoleGenerationConfig(role);
        created = new CoreSemanticsTextProvider(
          new NvidiaNimProvider({
            apiKey: config.nvidiaApiKey,
            baseUrl,
            model: resolveModelId(role),
            timeoutMs: resolveTimeoutMs(role),
            chatTemplateKwargs,
            topLevelExtra,
            defaultMaxTokens: getModelCatalogEntry(role).maxOutputTokens,
            defaultTemperature: AI_COACH_DEFAULT_TEMPERATURE,
            includeStreamUsage: true,
          }),
        );
      }
      textCache.set(role, created);
      return created;
    },
    vision(): MultimodalProvider {
      if (!vision) {
        vision = config.fakeAiEnabled
          ? new FakeMultimodalProvider()
          : new CoreSemanticsVisionProvider(
              new NvidiaCoachVisionProvider({
                apiKey: config.nvidiaApiKey,
                baseUrl,
                model: resolveModelId("vision"),
                timeoutMs: resolveTimeoutMs("vision"),
              }),
            );
      }
      return vision;
    },
    safety() {
      if (!safety) {
        safety = config.fakeAiEnabled
          ? new FakeClassifySafetyProvider()
          : new CoreSemanticsSafetyProvider(
              new NvidiaClassifySafetyProvider({
                apiKey: config.nvidiaApiKey,
                baseUrl,
                model: resolveModelId("safety"),
                timeoutMs: resolveTimeoutMs("safety"),
              }),
            );
      }
      return safety;
    },
  };
}
