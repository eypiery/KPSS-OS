import { buildCriticReviewPrompt, buildSynthesisPrompt } from "./prompts";
import { AI_SYNTHESIS_MAX_OUTPUT_TOKENS } from "./config";
import { AiProviderTimeoutError } from "./errors";
import type { AiProvider, AiProviderResponse, AiProviderUsage } from "./types";
import type { AiModelRole } from "./models";

/**
 * AI-COACH-MULTI-MODEL-A — Eleştiri (critic) hattı.
 *
 * Girdi: Ultra'nın ZATEN ürettiği aday yanıt (çağıran taraf üretir — bu
 * modül birinci çağrıyı YAPMAZ, yalnızca 2. ve 3. adımları yönetir).
 * Toplam pipeline en fazla 3 model çağrısı ile sınırlıdır (Ultra + eleştirmen
 * + sentez). Kritik ASLA sonsuz döngü/tekrar yapmaz — her adım tam olarak
 * BİR kez denenir.
 *
 * Eleştirmen rolü hangi sağlayıcıya bağlı olduğunu bilmez (bkz. `models.ts`
 * `critic` kataloğu) — bu modül yalnızca "critic" rolüyle çalışır, belirli
 * bir sağlayıcı adına asla bağlı değildir. Eleştirmen kullanılamıyorsa:
 * aday yanıt GÜVENLE olduğu gibi döner (kullanıcı asla yanıtsız bırakılmaz).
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
  /** true ise eleştirmen incelemesi gerçekten uygulandı; false ise atlandı (aday olduğu gibi döndü). */
  criticApplied: boolean;
};

function toInvocationRecord(
  role: AiModelRole,
  response: AiProviderResponse,
): ModelInvocationRecord {
  return {
    role,
    provider: response.provider,
    model: response.model,
    status: "success",
    latencyMs: response.latencyMs,
    usage: response.usage,
  };
}

function toFailedInvocationRecord(
  role: AiModelRole,
  provider: AiProvider,
  latencyMs: number,
  err: unknown,
): ModelInvocationRecord {
  const isTimeout = err instanceof AiProviderTimeoutError;
  return {
    role,
    provider: (provider as { provider?: string }).provider ?? "unknown",
    model: (provider as { model?: string }).model ?? "unknown",
    status: isTimeout ? "timeout" : "provider_error",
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

  // Adım 2: eleştirmen incelemesi (tam olarak bir deneme, yeniden deneme yok).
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
    invocations.push(
      toFailedInvocationRecord("critic", params.criticProvider, Date.now() - criticStart, err),
    );
    // Eleştirmen kullanılamıyor — aday yanıt GÜVENLE olduğu gibi döner.
    return { content: params.candidate.content, invocations, criticApplied: false };
  }

  // Adım 3: sentez (tam olarak bir deneme). Başarısız olursa adayı döndür.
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
      // AI-COACH-LATENCY-A — sentez, `fastCoach` sağlayıcısını kullanır ama
      // rutin `fastCoach` yanıtlarından (512) FARKLI, kendi bütçesine
      // sahiptir: iki girdiyi (aday + eleştiri) tek tutarlı yanıta
      // birleştirmek, adayı olduğu gibi yinelemekten daha fazla yer ister.
      maxTokens: AI_SYNTHESIS_MAX_OUTPUT_TOKENS,
    });
    invocations.push(toInvocationRecord("fastCoach", synthesisResponse));
    return { content: synthesisResponse.content, invocations, criticApplied: true };
  } catch (err) {
    invocations.push(
      toFailedInvocationRecord("fastCoach", params.synthesisProvider, Date.now() - synthesisStart, err),
    );
    // Sentez başarısız — zaten iyi bir aday elimizde var, onu döndür.
    return { content: params.candidate.content, invocations, criticApplied: true };
  }
}
