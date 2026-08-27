/**
 * @fileoverview Critic Pipeline for High-Impact / Deep Planning AI Invocations.
 * Evaluates candidate draft and produces refined output without leaking intermediate critique.
 */

import type {
  AiProvider,
  AiProviderInput,
  AiProviderResponse,
  ModelInvocationRecord,
} from "./types.js";

export interface CriticPipelineOptions {
  primaryProvider: AiProvider;
  criticProvider: AiProvider;
  synthesisProvider: AiProvider;
}

export interface CriticPipelineResult {
  finalResponse: AiProviderResponse;
  invocations: ModelInvocationRecord[];
}

export async function runCriticPipeline(
  options: CriticPipelineOptions,
  input: AiProviderInput,
  onToken?: (delta: string) => void
): Promise<CriticPipelineResult> {
  const invocations: ModelInvocationRecord[] = [];

  // Step 1: Generate initial draft candidate with Deep Reasoning provider
  const candidateRes = await options.primaryProvider.generateText(input);
  invocations.push({
    role: "deepReasoning",
    provider: candidateRes.provider,
    model: candidateRes.model,
    status: "success",
    latencyMs: candidateRes.latencyMs,
    usage: candidateRes.usage,
  });

  try {
    // Step 2: Critic review prompt
    const criticPrompt = `Sen bir KPSS Pedagoji ve Rehberlik Eleştirmenisin. Aşağıdaki öğrenci sorusu ve koç taslak yanıtını incele. Eksik veya geliştirilmesi gereken 2-3 somut noktayı kısaca listele.
Soru: ${input.messages[input.messages.length - 1]?.content ?? ""}
Taslak Yanıt: ${candidateRes.content}`;

    const criticRes = await options.criticProvider.generateText({
      systemPrompt: "Sen KPSS hazırlık uzmanısın. Kısa ve net pedagojik eleştiri yap.",
      messages: [{ role: "user", content: criticPrompt }],
      maxTokens: 512,
    });

    invocations.push({
      role: "critic",
      provider: criticRes.provider,
      model: criticRes.model,
      status: "success",
      latencyMs: criticRes.latencyMs,
      usage: criticRes.usage,
    });

    // Step 3: Synthesis of final student-facing response (streamed to client if onToken provided)
    const synthesisSystemPrompt = `${input.systemPrompt}\n\nEleştirmen Notları:\n${criticRes.content}\n\nYukarıdaki eleştiri notlarını dikkate alarak öğrenciye en net, motive edici ve eyleme dönük nihai yanıtı ver.`;

    let finalRes: AiProviderResponse;
    if (onToken && options.synthesisProvider.generateTextStream) {
      finalRes = await options.synthesisProvider.generateTextStream(
        {
          systemPrompt: synthesisSystemPrompt,
          messages: input.messages,
          maxTokens: 1024,
        },
        onToken
      );
    } else {
      finalRes = await options.synthesisProvider.generateText({
        systemPrompt: synthesisSystemPrompt,
        messages: input.messages,
        maxTokens: 1024,
      });
      if (onToken) {
        onToken(finalRes.content);
      }
    }

    invocations.push({
      role: "deepReasoning",
      provider: finalRes.provider,
      model: finalRes.model,
      status: "success",
      latencyMs: finalRes.latencyMs,
      usage: finalRes.usage,
    });

    return { finalResponse: finalRes, invocations };
  } catch {
    // Fallback: If critic or synthesis fails, return the valid candidate response directly
    if (onToken) {
      onToken(candidateRes.content);
    }
    return { finalResponse: candidateRes, invocations };
  }
}
