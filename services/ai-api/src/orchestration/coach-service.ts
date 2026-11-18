/**
 * @fileoverview W10-A1 — the coach orchestration service: a behaviour-parity port of Core `askAiCoachCore`
 * (`src/application/ai/coach.ts`, the production reference, D-W10-4) running inside ai-api.
 *
 * Same sequence, same rules, same posture:
 *  1. message validation (trim, ≤ 1 000 chars) and photo validation;
 *  2. exactly ONE rate-limit consume per ask (5/min, 30/h);
 *  3. the server-side keyword router (`router.ts`);
 *  4. thread check or creation;
 *  5. user message persisted, then the route's bounded history window read — in parallel with the learner context
 *     (the route's profile) and, only with `AI_RETRIEVAL_ENABLED`, a published-plane retrieval search;
 *  6. generation: vision; fast (fallback → deep); deep (fallback → fast, degraded notice); deep_with_critic (Ultra →
 *     critic → synthesis, then Core's FAIL-OPEN safety gate on the critic path only, D-W10-14 /
 *     W10-HUM-COACH-SAFETY-MODE). Every fallback is a single bounded attempt; streamed tokens never switch provider;
 *  7. the assistant message is persisted only on success (no assistant row on failure), then one usage record per model
 *     invocation (success or failure) — usage-record failures never fail the ask.
 *
 * Differences from Core are confined to the boundary (C1/C7/C8, D-W10-7): persistence and rate limiting go through
 * ai-api's own repository in-process (no HTTP to itself), the context comes from a {@link LearnerContextSource} on the
 * Europe/Istanbul "today" computed here, and the failure semantics of Core's HTTP client are reproduced exactly
 * (an unreachable rate limiter allows the ask; an unreadable thread is "not found"; an unreadable history is empty).
 */

import type { AiModelRole, IAiPersistenceRepository } from "../domain/types.js";
import type { MultimodalProvider, SafetyProvider } from "./capabilities.js";
import { supportsStreaming } from "./capabilities.js";
import {
  AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT,
  AI_COACH_FAST_HISTORY_MESSAGE_LIMIT,
  AI_RATE_LIMIT_PER_HOUR,
  AI_RATE_LIMIT_PER_MINUTE,
  AI_RETRIEVAL_SNIPPET_LIMIT,
  MAX_AI_MESSAGE_LENGTH,
  MAX_AI_THREAD_TITLE_LENGTH,
} from "./coach-config.js";
import { runCriticPipeline, toFailedInvocationRecord, toInvocationRecord, type ModelInvocationRecord } from "./critic-pipeline.js";
import { AiInvalidMessageError, AiRateLimitedError, AiThreadNotFoundError, isFallbackTriggerError } from "./errors.js";
import { validateAiImageDataUrl } from "./image-input.js";
import { istanbulDate, systemClock, type Clock } from "./istanbul-clock.js";
import { NULL_RETRIEVAL_PORT, type LearnerContextSource, type LoadedLearnerContext, type RetrievalHit, type RetrievalPort } from "./ports.js";
import { buildCoachSystemPrompt, buildFastCoachSystemPrompt } from "./prompts.js";
import { routeAiCoachRequest, type AiRoute } from "./router.js";
import type {
  AiCoachMessage,
  AiConversationMessage,
  AiProvider,
  AiProviderResponse,
  AskAiCoachInput,
  AskAiCoachResult,
} from "./types.js";

/** The repository surface the coach uses (ai-api's own persistence, in-process). */
export type CoachRepository = Pick<
  IAiPersistenceRepository,
  "checkAndConsumeRateLimit" | "getThreadById" | "createThread" | "appendMessage" | "listMessages" | "recordUsage"
>;

/** Providers per capability, resolved lazily per call (Core resolves per role at use time). */
export interface CoachProviderSet {
  readonly text: (role: AiModelRole) => AiProvider;
  readonly vision: () => MultimodalProvider;
  readonly safety: () => SafetyProvider;
}

export interface CoachServiceDeps {
  readonly repo: CoachRepository;
  readonly contextSource: LearnerContextSource;
  readonly providers: CoachProviderSet;
  /** Published-plane retrieval (W10-D). Defaults to the null port. */
  readonly retrieval?: RetrievalPort;
  /** `AI_RETRIEVAL_ENABLED`. Off by default: with it off the port is never called and nothing is inserted. */
  readonly retrievalEnabled?: boolean;
  readonly clock?: Clock;
  /** Diagnostics hook for a swallowed usage-record failure (Core logs and continues). */
  readonly onUsageRecordError?: (err: unknown) => void;
}

/** Optional streaming callback: called ONLY with learner-facing text (never reasoning, a candidate or a critique). */
export type AskCoachStreamOptions = {
  onToken?: (delta: string) => void;
};

export interface CoachService {
  ask(userId: string, input: AskAiCoachInput, streamOptions?: AskCoachStreamOptions): Promise<AskAiCoachResult>;
}

/** Core's fixed refusal text when the safety classifier answers `unsafe` or `unknown`. */
export const COACH_SAFETY_REFUSAL_TEXT =
  "Bu konuda şu anda net bir öneri paylaşamıyorum. Lütfen bu konuyu öğretmenin veya çalışma danışmanınla birlikte değerlendir.";

function withDegradedNotice(content: string): string {
  return `_(Not: Gelişmiş analiz modeline şu anda erişilemiyor, bu yanıt hızlı modda üretildi.)_\n\n${content}`;
}

function resolveHistoryLimit(route: AiRoute): number {
  return route === "fast" || route === "vision" ? AI_COACH_FAST_HISTORY_MESSAGE_LIMIT : AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT;
}

function buildSystemPromptForRoute(loaded: LoadedLearnerContext, snippets: readonly RetrievalHit[]): string {
  if (loaded.profile === "fast") return buildFastCoachSystemPrompt(loaded.context, snippets);
  return buildCoachSystemPrompt(loaded.context, snippets);
}

async function generateMaybeStreaming(
  provider: AiProvider,
  input: { systemPrompt: string; messages: AiConversationMessage[] },
  onToken?: (delta: string) => void,
): Promise<AiProviderResponse> {
  if (onToken && supportsStreaming(provider)) {
    return provider.generateTextStream(input, onToken);
  }
  return provider.generateText(input);
}

/**
 * One role with at most ONE bounded fallback (≤ 2 calls). Only the primary attempt streams; the fallback is never
 * streamed. If the primary already streamed a token and then fails, no fallback is tried (the learner must never see
 * two half answers) and the error propagates.
 */
async function generateWithFallback(params: {
  role: AiModelRole;
  fallbackRole?: AiModelRole;
  provider: AiProvider;
  fallbackProvider?: AiProvider;
  systemPrompt: string;
  messages: AiConversationMessage[];
  invocations: ModelInvocationRecord[];
  onToken?: (delta: string) => void;
}): Promise<{ response: AiProviderResponse; degraded: boolean; wasStreamed: boolean }> {
  const start = Date.now();
  let emittedAnyToken = false;
  const wrappedOnToken = params.onToken
    ? (delta: string) => {
        emittedAnyToken = true;
        params.onToken!(delta);
      }
    : undefined;

  try {
    const response = await generateMaybeStreaming(
      params.provider,
      { systemPrompt: params.systemPrompt, messages: params.messages },
      wrappedOnToken,
    );
    params.invocations.push(toInvocationRecord(params.role, response));
    return { response, degraded: false, wasStreamed: emittedAnyToken };
  } catch (err) {
    params.invocations.push(toFailedInvocationRecord(params.role, params.provider, Date.now() - start, err));

    if (emittedAnyToken) throw err;
    if (!params.fallbackRole || !params.fallbackProvider || !isFallbackTriggerError(err)) throw err;

    const fallbackResponse = await params.fallbackProvider.generateText({
      systemPrompt: params.systemPrompt,
      messages: params.messages,
    });
    params.invocations.push(toInvocationRecord(params.fallbackRole, fallbackResponse));

    // Only a deep → fast fall is a quality loss the learner is told about; fast → deep is an upgrade.
    const degraded = params.role !== "fastCoach";
    return { response: fallbackResponse, degraded, wasStreamed: false };
  }
}

/**
 * Core's `applySafetyGate`, verbatim: runs on the critic path only, FAIL-OPEN on an infrastructure failure (the
 * attempt is still recorded), and a fixed refusal on an `unsafe` or `unknown` response verdict.
 */
async function applySafetyGate(params: {
  content: string;
  userText: string;
  safetyProvider: SafetyProvider;
  invocations: ModelInvocationRecord[];
}): Promise<string> {
  const start = Date.now();
  try {
    const verdict = await params.safetyProvider.classify({
      userText: params.userText,
      responseText: params.content,
    });
    params.invocations.push({
      role: "safety",
      provider: verdict.provider,
      model: verdict.model,
      status: "success",
      latencyMs: verdict.latencyMs,
    });
    if (verdict.responseSafety === "unsafe" || verdict.responseSafety === "unknown") {
      return COACH_SAFETY_REFUSAL_TEXT;
    }
    return params.content;
  } catch (err) {
    params.invocations.push(
      toFailedInvocationRecord("safety", params.safetyProvider as { provider?: string; model?: string }, Date.now() - start, err),
    );
    return params.content;
  }
}

async function searchSnippets(
  retrieval: RetrievalPort,
  enabled: boolean,
  text: string,
): Promise<readonly RetrievalHit[]> {
  if (!enabled) return [];
  try {
    const result = await retrieval.search({ text, limit: AI_RETRIEVAL_SNIPPET_LIMIT });
    return result.hits ?? [];
  } catch {
    // Retrieval never blocks or fails the coach: no snippets.
    return [];
  }
}

export function createCoachService(deps: CoachServiceDeps): CoachService {
  const retrieval = deps.retrieval ?? NULL_RETRIEVAL_PORT;
  const retrievalEnabled = deps.retrievalEnabled ?? false;
  const clock = deps.clock ?? systemClock;
  const repo = deps.repo;

  async function consumeRateLimit(userId: string): Promise<void> {
    let allowed = true;
    try {
      const result = await repo.checkAndConsumeRateLimit(userId, {
        maxPerMinute: AI_RATE_LIMIT_PER_MINUTE,
        maxPerHour: AI_RATE_LIMIT_PER_HOUR,
      });
      allowed = result.allowed;
    } catch {
      // Core: an unreachable rate limiter lets the request fail gracefully downstream.
      allowed = true;
    }
    if (!allowed) throw new AiRateLimitedError();
  }

  async function threadExists(userId: string, threadId: string): Promise<boolean> {
    try {
      return (await repo.getThreadById(userId, threadId)) !== null;
    } catch {
      return false;
    }
  }

  async function createThread(userId: string, title: string): Promise<string> {
    const safeTitle = title.trim().slice(0, MAX_AI_THREAD_TITLE_LENGTH) || "Yeni konuşma";
    let threadId: string | undefined;
    try {
      threadId = (await repo.createThread(userId, safeTitle)).id;
    } catch {
      threadId = undefined;
    }
    if (!threadId) throw new Error("Konuşma dizisi oluşturulamadı.");
    return threadId;
  }

  async function appendMessage(userId: string, threadId: string, role: "user" | "assistant", content: string) {
    if (content.trim().length === 0) return null; // the persistence route refuses empty content
    try {
      return await repo.appendMessage(userId, threadId, { role, content });
    } catch {
      return null;
    }
  }

  async function recordInvocations(userId: string, threadId: string, invocations: ModelInvocationRecord[]): Promise<void> {
    for (const inv of invocations) {
      try {
        await repo.recordUsage({
          userId,
          threadId,
          provider: inv.provider,
          model: inv.model,
          latencyMs: Math.max(0, inv.latencyMs),
          status: inv.status,
          inputTokens: inv.usage?.totalTokens,
          outputTokens: inv.usage?.totalTokens,
          totalTokens: inv.usage?.totalTokens,
          errorMessage: inv.errorMessage ? inv.errorMessage.slice(0, 500) : undefined,
        });
      } catch (err) {
        deps.onUsageRecordError?.(err);
      }
    }
  }

  return {
    async ask(userId, input, streamOptions = {}) {
      const trimmedMessage = input.message ? input.message.trim() : "";
      if (!trimmedMessage || trimmedMessage.length > MAX_AI_MESSAGE_LENGTH) {
        throw new AiInvalidMessageError();
      }

      const validatedImageDataUrl = input.imageDataUrl ? validateAiImageDataUrl(input.imageDataUrl) : undefined;

      // 1. Rate limit (exactly one consume per ask).
      await consumeRateLimit(userId);

      // 2. Server-side routing.
      const decision = routeAiCoachRequest({ message: trimmedMessage, hasImage: Boolean(validatedImageDataUrl) });

      // 3. Thread check or creation.
      let threadId = input.threadId;
      if (threadId) {
        if (!(await threadExists(userId, threadId))) throw new AiThreadNotFoundError();
      } else {
        const defaultTitle = trimmedMessage.slice(0, 40).trim() || "Yeni konuşma";
        threadId = await createThread(userId, defaultTitle);
      }
      const activeThreadId = threadId;

      // 4. User message, then the bounded history window (the current message is its last row).
      const historyLimit = resolveHistoryLimit(decision.route);
      const loadRecentHistory = async (): Promise<AiConversationMessage[]> => {
        await appendMessage(userId, activeThreadId, "user", trimmedMessage);
        let items: Array<{ role: string; content: string }> = [];
        try {
          items = (await repo.listMessages(userId, activeThreadId, { limit: historyLimit })).items ?? [];
        } catch {
          items = [];
        }
        return items.map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
      };

      // 5. History, context profile and (flag-gated) retrieval in parallel.
      const today = istanbulDate(clock());
      const profile = decision.route === "fast" || decision.route === "vision" ? "fast" : "deep";
      const [historyMessages, loadedContext, snippets] = await Promise.all([
        loadRecentHistory(),
        deps.contextSource.load(userId, today, profile),
        searchSnippets(retrieval, retrievalEnabled, trimmedMessage),
      ]);

      const systemPrompt = buildSystemPromptForRoute(loadedContext, snippets);
      const resolveProvider = (role: AiModelRole): AiProvider => deps.providers.text(role);
      const invocations: ModelInvocationRecord[] = [];

      try {
        let finalContent: string;

        if (decision.route === "vision") {
          const visionProvider = deps.providers.vision();
          const visionStart = Date.now();
          try {
            const response = await visionProvider.generateFromImage({
              systemPrompt,
              messages: historyMessages,
              imageDataUrl: validatedImageDataUrl!,
            });
            invocations.push({
              role: "vision",
              provider: response.provider,
              model: response.model,
              status: "success",
              latencyMs: response.latencyMs,
              usage: response.usage,
            });
            finalContent = response.content;
            streamOptions.onToken?.(finalContent);
          } catch (err) {
            invocations.push(
              toFailedInvocationRecord("vision", visionProvider as { provider?: string; model?: string }, Date.now() - visionStart, err),
            );
            throw err;
          }
        } else if (decision.route === "fast") {
          const { response, wasStreamed } = await generateWithFallback({
            role: "fastCoach",
            fallbackRole: "deepReasoning",
            provider: resolveProvider("fastCoach"),
            fallbackProvider: resolveProvider("deepReasoning"),
            systemPrompt,
            messages: historyMessages,
            invocations,
            onToken: streamOptions.onToken,
          });
          finalContent = response.content;
          if (!wasStreamed) streamOptions.onToken?.(finalContent);
        } else if (decision.route === "deep") {
          const { response, degraded, wasStreamed } = await generateWithFallback({
            role: "deepReasoning",
            fallbackRole: "fastCoach",
            provider: resolveProvider("deepReasoning"),
            fallbackProvider: resolveProvider("fastCoach"),
            systemPrompt,
            messages: historyMessages,
            invocations,
            onToken: streamOptions.onToken,
          });
          finalContent = degraded ? withDegradedNotice(response.content) : response.content;
          if (!wasStreamed || degraded) streamOptions.onToken?.(finalContent);
        } else {
          const { response: candidate, degraded } = await generateWithFallback({
            role: "deepReasoning",
            fallbackRole: "fastCoach",
            provider: resolveProvider("deepReasoning"),
            fallbackProvider: resolveProvider("fastCoach"),
            systemPrompt,
            messages: historyMessages,
            invocations,
          });

          if (degraded) {
            finalContent = withDegradedNotice(candidate.content);
          } else {
            const criticResult = await runCriticPipeline({
              studentQuestion: trimmedMessage,
              candidate,
              criticProvider: resolveProvider("critic"),
              synthesisProvider: resolveProvider("fastCoach"),
            });
            invocations.push(...criticResult.invocations);

            finalContent = await applySafetyGate({
              content: criticResult.content,
              userText: trimmedMessage,
              safetyProvider: deps.providers.safety(),
              invocations,
            });
          }

          streamOptions.onToken?.(finalContent);
        }

        // 6. The assistant message is persisted only on success.
        const assistantRow = await appendMessage(userId, activeThreadId, "assistant", finalContent);
        if (!assistantRow) {
          throw new Error("Asistan mesajı kaydedilemedi.");
        }

        await recordInvocations(userId, activeThreadId, invocations);

        const totalTokens = invocations.reduce((sum, inv) => sum + (inv.usage?.totalTokens ?? 0), 0);

        const assistantMessage: AiCoachMessage = {
          id: assistantRow.id,
          threadId: assistantRow.threadId,
          userId: assistantRow.userId,
          role: "assistant",
          content: assistantRow.content,
          createdAt: new Date(assistantRow.createdAt),
        };

        return {
          threadId: activeThreadId,
          message: assistantMessage,
          usage: totalTokens > 0 ? { totalTokens } : undefined,
        };
      } catch (err: unknown) {
        await recordInvocations(userId, activeThreadId, invocations);
        throw err;
      }
    },
  };
}
