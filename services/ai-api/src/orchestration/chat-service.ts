/**
 * @fileoverview W10-A2 — the `/v1/chat` re-host (WAVE10 D-W10-4): the stateless chat service, now running over the
 * MERGED orchestration modules (Core's router `router.ts`, Core's critic pipeline `critic-pipeline.ts`, Core's photo
 * validation `image-input.ts`, the model catalog `domain/models.ts` and ai-api's provider bundle). It replaces the
 * deleted `StandaloneAiService` (`domain/ai-service.ts`) and the old `domain/{router,critic-pipeline,image-input}.ts`.
 *
 * The CONTRACT of `/v1/chat` is kept (removal is Wave 13): same request/response shapes, user bearer only, NO owner
 * context (only the body's `systemPrompt` / `messages` / `message` / `imageDataUrl`), NO thread persistence, NO usage or
 * rate-limit record. The SAFETY POSTURE is kept exactly: FAIL-CLOSED, ai-api's own `checkSafety` (D-W10-14):
 *  - input: EVERY client-supplied text that reaches a model is classified, one classifier call per distinct text, in
 *    order: `message`, the body's `systemPrompt` (when given) and the `content` of every `messages` entry (any role,
 *    since the client authors all of them); unsafe → 400, any classifier failure → 503. A malformed `systemPrompt` or
 *    `messages` is 400 before any classifier or model call;
 *  - output: a high-impact answer is buffered, checked, and only then emitted; unsafe → 400, any classifier failure
 *    (timeout, provider error, malformed result) → 503; ZERO candidate / critic / synthesis tokens leak before approval.
 *
 * Because Core's router replaces the old 66-line one, a role choice can differ (recorded deltas, WAVE10 §7). So that no
 * message LOSES the output gate it had before, the gate applies when the merged router answers `deep_with_critic` or
 * `deep`, OR when the message matches one of the old router's high-impact signals ({@link LEGACY_HIGH_IMPACT_SIGNALS},
 * carried verbatim) — the gated set is a superset of the old one, never a subset. The router only ever sees
 * `message`, so a request that also carries client conversation context (a `systemPrompt`, or a `messages` entry whose
 * text differs from `message`) is ALWAYS gated on the text routes: the routing signals of that context are unknown, so
 * it is never streamed unverified ({@link clientContextTexts}). Vision is never gated (unchanged), but its input is
 * classified like every other route's.
 */

import {
  createBadRequestError,
  createForbiddenError,
  createServiceUnavailableError,
  type AiChatRequest,
  type AiChatResponse,
  type AiConversationMessageDto,
  type AiModelInvocationDto,
  type AiUsageDto,
} from "@kpss/contracts";
import type { AiModelRole, AiProvider, AiProviderResponse, SafetyCheckResult } from "../domain/types.js";
import type { ProviderBundle } from "../providers/provider-factory.js";
import { runCriticPipeline, type ModelInvocationRecord as CriticInvocationRecord } from "./critic-pipeline.js";
import { AiCoachDomainError } from "./errors.js";
import { validateAiImageDataUrl } from "./image-input.js";
import { routeAiCoachRequest } from "./router.js";
import type { AiProviderUsage } from "./types.js";

/** The default system prompt of `/v1/chat` (unchanged; the body's `systemPrompt` replaces it). */
export const CHAT_DEFAULT_SYSTEM_PROMPT =
  "Sen KPSS (Kamu Personel Seçme Sınavı) hazırlık sürecindeki adaylara rehberlik eden pedagojik ve motive edici bir KPSS Koçusun. Açık, net ve eyleme dönük tavsiyeler ver.";

/**
 * The old router's deep-intent patterns (the deleted `domain/router.ts`, verbatim). Every message that matched one of
 * them went through the fail-closed output gate before W10-A2; it still does.
 */
export const LEGACY_HIGH_IMPACT_SIGNALS: readonly RegExp[] = Object.freeze([
  /plan/i,
  /program/i,
  /strateji/i,
  /haftal[ıi]k/i,
  /ayl[ıi]k/i,
  /analiz/i,
  /neden\s+yanl[ıi][sş]/i,
  /net\s+art/i,
  /deneme\s+de[gğ]erlendir/i,
  /nas[ıi]l\s+çal[ıi][sş]/i,
  /hedef/i,
]);

const INPUT_REJECTED_TEXT = "Mesajınız topluluk kurallarına ve KPSS çalışma ortamına uygun bulunmadı.";
const INPUT_SAFETY_UNAVAILABLE_TEXT = "Güvenlik denetim servisi şu anda yanıt veremiyor. Lütfen daha sonra tekrar deneyin.";
const OUTPUT_SAFETY_UNAVAILABLE_TEXT = "Güvenlik onay servisi şu anda yanıt veremiyor. Lütfen daha sonra tekrar deneyin.";
const OUTPUT_REJECTED_TEXT = "Üretilen yanıt pedagojik ve güvenlik kurallarına uygun bulunmadığı için engellendi.";

type ChatInvocationRecord = {
  role: AiModelRole;
  provider: string;
  model: string;
  status: AiModelInvocationDto["status"];
  latencyMs: number;
  usage?: AiUsageDto;
  errorMessage?: string;
};

const MESSAGE_ROLES: ReadonlySet<string> = new Set(["user", "assistant", "system"]);

/**
 * True when the message must pass the fail-closed output gate before any token is emitted. `contextTexts` are the
 * client conversation texts the router never saw ({@link clientContextTexts}); any of them gates the text routes.
 */
export function requiresOutputSafetyGate(
  message: string,
  route: ReturnType<typeof routeAiCoachRequest>["route"],
  contextTexts: readonly string[] = [],
): boolean {
  if (route === "vision") return false;
  if (route === "deep_with_critic" || route === "deep") return true;
  if (contextTexts.length > 0) return true;
  return LEGACY_HIGH_IMPACT_SIGNALS.some((pattern) => pattern.test(message.trim()));
}

/** 400 unless `systemPrompt` is absent or a string and `messages` is absent or an array of `{ role, content: string }`. */
function assertWellFormedContext(request: AiChatRequest, requestId?: string): void {
  if (request.systemPrompt !== undefined && typeof request.systemPrompt !== "string") {
    throw createBadRequestError("Invalid systemPrompt.", undefined, requestId);
  }
  if (request.messages === undefined) return;
  const valid =
    Array.isArray(request.messages) &&
    request.messages.every(
      (entry: unknown) =>
        typeof entry === "object" &&
        entry !== null &&
        MESSAGE_ROLES.has((entry as { role?: unknown }).role as string) &&
        typeof (entry as { content?: unknown }).content === "string",
    );
  if (!valid) throw createBadRequestError("Invalid messages.", undefined, requestId);
}

/**
 * The client-authored conversation texts other than `message` that reach a model: the body's `systemPrompt` and every
 * `messages` entry, distinct and non-blank, in order, without `message` itself (and without the server default prompt).
 */
export function clientContextTexts(request: Pick<AiChatRequest, "message" | "systemPrompt" | "messages">): string[] {
  const texts: string[] = [];
  const seen = new Set<string>([request.message]);
  const add = (text: string | undefined) => {
    if (text === undefined || text.trim().length === 0 || seen.has(text)) return;
    seen.add(text);
    texts.push(text);
  };
  add(request.systemPrompt);
  for (const entry of request.messages ?? []) add(entry.content);
  return texts;
}

/** A complete usage DTO only; a partial provider usage is omitted, never padded. */
function toUsageDto(usage: AiProviderUsage | AiUsageDto | undefined): AiUsageDto | undefined {
  if (!usage) return undefined;
  const { promptTokens, completionTokens, totalTokens } = usage as AiProviderUsage;
  if (typeof promptTokens !== "number" || typeof completionTokens !== "number" || typeof totalTokens !== "number") {
    return undefined;
  }
  return { promptTokens, completionTokens, totalTokens };
}

function fromCriticRecord(record: CriticInvocationRecord): ChatInvocationRecord {
  return {
    role: record.role,
    provider: record.provider,
    model: record.model,
    status: record.status,
    latencyMs: record.latencyMs,
    usage: toUsageDto(record.usage),
    errorMessage: record.errorMessage,
  };
}

function successRecord(role: AiModelRole, response: AiProviderResponse): ChatInvocationRecord {
  return {
    role,
    provider: response.provider,
    model: response.model,
    status: "success",
    latencyMs: response.latencyMs,
    usage: toUsageDto(response.usage),
  };
}

/**
 * The stateless, fail-closed chat service behind `/v1/chat`. Constructed from ai-api's provider bundle (the same
 * constructor shape the deleted `StandaloneAiService` had).
 */
export class ChatService {
  constructor(private readonly bundle: ProviderBundle) {}

  public async executeChat(
    userId: string,
    request: AiChatRequest,
    onToken?: (delta: string) => void,
    requestId?: string,
  ): Promise<AiChatResponse> {
    if (!userId || typeof userId !== "string" || userId.trim().length === 0) {
      throw createForbiddenError("Authenticated user identity required.", requestId);
    }

    if (!request.message || typeof request.message !== "string" || request.message.trim().length === 0) {
      throw createBadRequestError("Message cannot be empty.", undefined, requestId);
    }

    // Photo validation (the merged, Core-ported validator: JPEG/PNG only, magic bytes must match the declared type).
    let imageDataUrl: string | undefined;
    if (request.imageDataUrl) {
      try {
        imageDataUrl = validateAiImageDataUrl(request.imageDataUrl);
      } catch (err) {
        const message = err instanceof AiCoachDomainError ? err.message : "Invalid image data URL.";
        throw createBadRequestError(message, undefined, requestId);
      }
    }

    assertWellFormedContext(request, requestId);
    const contextTexts = clientContextTexts(request);

    // Input safety: FAIL-CLOSED, over every client-supplied text the model will see (message first).
    for (const text of [request.message, ...contextTexts]) {
      let inputSafety: SafetyCheckResult;
      try {
        inputSafety = await this.bundle.safetyProvider.checkSafety(text);
      } catch {
        throw createServiceUnavailableError(INPUT_SAFETY_UNAVAILABLE_TEXT, requestId);
      }
      if (!inputSafety.safe) {
        throw createBadRequestError(INPUT_REJECTED_TEXT, undefined, requestId);
      }
    }

    // Server-side routing (the merged router; the client never picks a model).
    const decision = routeAiCoachRequest({ message: request.message, hasImage: Boolean(imageDataUrl) });
    const gated = requiresOutputSafetyGate(request.message, decision.route, contextTexts);

    const systemPrompt = request.systemPrompt ?? CHAT_DEFAULT_SYSTEM_PROMPT;
    const messages: AiConversationMessageDto[] = request.messages ?? [{ role: "user", content: request.message }];

    const invocations: ChatInvocationRecord[] = [];
    let finalResponse: AiProviderResponse;

    try {
      if (decision.route === "vision" && imageDataUrl) {
        // 1. Vision (unchanged: one provider, streamed when possible, no output gate).
        const visionInput = { systemPrompt, messages, imageDataUrl };
        if (onToken && this.bundle.visionProvider.generateFromImageStream) {
          finalResponse = await this.bundle.visionProvider.generateFromImageStream(visionInput, onToken);
        } else {
          finalResponse = await this.bundle.visionProvider.generateFromImage(visionInput);
          onToken?.(finalResponse.content);
        }
        invocations.push(successRecord("vision", finalResponse));
      } else if (decision.route === "deep_with_critic") {
        // 2. High-impact planning: candidate → Core's critic + synthesis (buffered) → fail-closed output gate.
        const candidate = await this.bundle.providers.deepReasoning.generateText({ systemPrompt, messages });
        invocations.push(successRecord("deepReasoning", candidate));

        const critic = await runCriticPipeline({
          studentQuestion: request.message,
          candidate,
          criticProvider: this.bundle.providers.critic,
          synthesisProvider: this.bundle.providers.fastCoach,
        });
        invocations.push(...critic.invocations.map(fromCriticRecord));

        const last = critic.invocations[critic.invocations.length - 1];
        const synthesized = critic.criticApplied && last !== undefined && last.status === "success" && last.role === "fastCoach";
        const unverified: AiProviderResponse = synthesized
          ? {
              content: critic.content,
              provider: last.provider,
              model: last.model,
              latencyMs: last.latencyMs,
              usage: toUsageDto(last.usage),
            }
          : candidate;

        await this.assertOutputSafe(unverified.content, requestId);
        finalResponse = unverified;
        onToken?.(finalResponse.content);
      } else {
        // 3. Single-model routes (fast, deep) with ONE bounded fallback.
        const primaryRole: AiModelRole = decision.primaryRole;
        const fallbackRole: AiModelRole = primaryRole === "fastCoach" ? "deepReasoning" : "fastCoach";
        if (gated) {
          // Buffered: nothing is emitted before the output gate approves.
          const unverified = await this.generateWithFallback(primaryRole, fallbackRole, { systemPrompt, messages }, invocations);
          await this.assertOutputSafe(unverified.content, requestId);
          finalResponse = unverified;
          onToken?.(finalResponse.content);
        } else {
          finalResponse = await this.generateWithFallback(primaryRole, fallbackRole, { systemPrompt, messages }, invocations, onToken);
        }
      }
    } catch (err) {
      if ((err as { statusCode?: number })?.statusCode) {
        throw err;
      }
      throw createServiceUnavailableError(err instanceof Error ? err.message : "AI generation failed.", requestId);
    }

    return {
      content: finalResponse.content,
      provider: finalResponse.provider,
      model: finalResponse.model,
      latencyMs: finalResponse.latencyMs,
      usage: toUsageDto(finalResponse.usage),
      invocations: invocations.map((inv) => ({
        role: inv.role,
        provider: inv.provider,
        model: inv.model,
        status: inv.status,
        latencyMs: inv.latencyMs,
        usage: inv.usage,
        errorMessage: inv.errorMessage,
      })),
    };
  }

  /** The fail-closed output gate: approve, or throw (400 on a rejection, 503 on any classifier failure). */
  private async assertOutputSafe(content: string, requestId?: string): Promise<void> {
    let outputSafety: SafetyCheckResult;
    try {
      outputSafety = await this.bundle.safetyProvider.checkSafety(content);
    } catch {
      throw createServiceUnavailableError(OUTPUT_SAFETY_UNAVAILABLE_TEXT, requestId);
    }
    if (!outputSafety.safe) {
      throw createBadRequestError(OUTPUT_REJECTED_TEXT, undefined, requestId);
    }
  }

  /**
   * The primary role, streamed when `onToken` is given, with one bounded fallback (never streamed). A primary that
   * already emitted a token and then fails is NOT retried on the fallback (the learner never sees two half answers).
   */
  private async generateWithFallback(
    primaryRole: AiModelRole,
    fallbackRole: AiModelRole,
    input: { systemPrompt: string; messages: AiConversationMessageDto[] },
    invocations: ChatInvocationRecord[],
    onToken?: (delta: string) => void,
  ): Promise<AiProviderResponse> {
    const primary: AiProvider = this.bundle.providers[primaryRole];
    let emitted = false;
    try {
      let response: AiProviderResponse;
      if (onToken && primary.generateTextStream) {
        response = await primary.generateTextStream(input, (delta) => {
          emitted = true;
          onToken(delta);
        });
      } else {
        response = await primary.generateText(input);
        onToken?.(response.content);
      }
      invocations.push(successRecord(primaryRole, response));
      return response;
    } catch (primaryErr) {
      if (emitted) throw primaryErr;
      const fallback: AiProvider = this.bundle.providers[fallbackRole];
      const response = await fallback.generateText(input);
      onToken?.(response.content);
      invocations.push({
        role: primaryRole,
        provider: primary.provider,
        model: primary.model,
        status: "fallback",
        latencyMs: 0,
        errorMessage: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
      });
      invocations.push(successRecord(fallbackRole, response));
      return response;
    }
  }
}
