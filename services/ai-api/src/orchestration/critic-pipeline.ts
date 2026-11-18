import type { AiModelRole } from "../domain/types.js";
import { AI_SYNTHESIS_MAX_OUTPUT_TOKENS } from "./coach-config.js";
import { isTimeoutError } from "./errors.js";
import { buildCriticReviewPrompt, buildSynthesisPrompt } from "./prompts.js";
import type { AiProvider, AiProviderResponse, AiProviderUsage } from "./types.js";

/**
 * W10-A1 — the critic pipeline, ported from Core `src/application/ai/critic-pipeline.ts` (behaviour parity).
 *
 * Input: the candidate the caller ALREADY produced (Ultra). This module runs steps 2 (critic) and 3 (synthesis) only,
 * each exactly once — the whole pipeline is at most 3 model calls and never loops or retries. A failed critic returns
 * the candidate unchanged; a failed synthesis returns the candidate. The learner is never left without an answer.
 *
 * The old `domain/critic-pipeline.ts` keeps serving `/v1/chat` until W10-A2 re-hosts it.
 */

export type ModelInvocationRecord = {
  role: AiModelRole;
  provider: string;
  model: string;
  status: "success" | "provider_error" | "timeout";
  latencyMs: number;
  usage?: AiProviderUsage;
  errorMessage?: string;
};

export type CriticPipelineResult = {
  content: string;
  invocations: ModelInvocationRecord[];
  /** true when the critic review was really applied; false when it was skipped (candidate returned as-is). */
  criticApplied: boolean;
};

export function toInvocationRecord(role: AiModelRole, response: AiProviderResponse): ModelInvocationRecord {
  return {
    role,
    provider: response.provider,
    model: response.model,
    status: "success",
    latencyMs: response.latencyMs,
    usage: response.usage,
  };
}

export function toFailedInvocationRecord(
  role: AiModelRole,
  provider: { provider?: string; model?: string },
  latencyMs: number,
  err: unknown,
): ModelInvocationRecord {
  return {
    role,
    provider: provider.provider ?? "unknown",
    model: provider.model ?? "unknown",
    status: isTimeoutError(err) ? "timeout" : "provider_error",
    latencyMs,
    errorMessage: err instanceof Error ? err.message : String(err),
  };
}

export async function runCriticPipeline(params: {
  studentQuestion: string;
  candidate: AiProviderResponse;
  criticProvider: AiProvider;
  synthesisProvider: AiProvider;
}): Promise<CriticPipelineResult> {
  const invocations: ModelInvocationRecord[] = [];

  // Step 2: critic review (exactly one attempt, no retry).
  let critique: string | null = null;
  const criticStart = Date.now();
  try {
    const critiqueResponse = await params.criticProvider.generateText({
      systemPrompt: "Sen bağımsız, kısa ve dürüst bir ikinci-görüş değerlendiricisisin.",
      messages: [
        {
          role: "user",
          content: buildCriticReviewPrompt({
            studentQuestion: params.studentQuestion,
            candidateAnswer: params.candidate.content,
          }),
        },
      ],
    });
    invocations.push(toInvocationRecord("critic", critiqueResponse));
    critique = critiqueResponse.content;
  } catch (err) {
    invocations.push(toFailedInvocationRecord("critic", params.criticProvider, Date.now() - criticStart, err));
    // Critic unavailable — the candidate is returned unchanged.
    return { content: params.candidate.content, invocations, criticApplied: false };
  }

  // Step 3: synthesis (exactly one attempt). On failure, return the candidate.
  const synthesisStart = Date.now();
  try {
    const synthesisResponse = await params.synthesisProvider.generateText({
      systemPrompt: "Sen KPSS-OS AI Koçusun. Görevin iki girdiyi tek bir nihai Türkçe yanıta birleştirmek.",
      messages: [
        {
          role: "user",
          content: buildSynthesisPrompt({
            studentQuestion: params.studentQuestion,
            candidateAnswer: params.candidate.content,
            critique,
          }),
        },
      ],
      maxTokens: AI_SYNTHESIS_MAX_OUTPUT_TOKENS,
    });
    invocations.push(toInvocationRecord("fastCoach", synthesisResponse));
    return { content: synthesisResponse.content, invocations, criticApplied: true };
  } catch (err) {
    invocations.push(toFailedInvocationRecord("fastCoach", params.synthesisProvider, Date.now() - synthesisStart, err));
    return { content: params.candidate.content, invocations, criticApplied: true };
  }
}
