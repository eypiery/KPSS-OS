import { MAX_AI_MESSAGE_LENGTH, MAX_AI_THREAD_TITLE_LENGTH } from "@/application/input-limits";
import { AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT, AI_COACH_FAST_HISTORY_MESSAGE_LIMIT } from "./config";
import { buildAiCoachContext, buildFastAiCoachContext } from "./context";
import {
  AiInvalidMessageError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
  AiThreadNotFoundError,
} from "./errors";
import { buildCoachSystemPrompt, buildFastCoachSystemPrompt } from "./prompts";
import { assertAiRateLimit } from "./rate-limit";
import { recordAiCoachUsage } from "./usage";
import { validateAiImageDataUrl } from "./image-input";
import { routeAiCoachRequest, type AiRoute } from "./router";
import { runCriticPipeline, type ModelInvocationRecord } from "./critic-pipeline";
import type { AiModelRole } from "./models";
import { supportsStreaming, type MultimodalProvider, type SafetyProvider } from "./capabilities";
import {
  getSafetyProvider as getSafetyProviderFromFactory,
  getTextGenerationProviderForRole,
  getVisionProvider as getVisionProviderFromFactory,
} from "@/lib/ai/provider-factory";
import { aiServiceClient } from "@/lib/api-edge/ai-client";
import type {
  AiCoachContext,
  AiCoachMessage,
  AiCoachThread,
  AiConversationMessage,
  AiProvider,
  AiProviderResponse,
  AskAiCoachInput,
  AskAiCoachResult,
  FastAiCoachContext,
} from "./types";

/**
 * AI-COACH-LATENCY-A — akış tüketicisine (Route Handler) iletilecek isteğe
 * bağlı geri çağırım. YALNIZCA öğrenci-yüzü metin parçalarıyla çağrılır —
 * `reasoning_content`, Ultra adayı veya eleştirmen çıktısı ASLA buraya
 * ulaşmaz (bkz. `generateWithFallback` ve aşağıdaki rota dallanması).
 * Verilmezse davranış TAMAMEN eskisi gibi akışsızdır (bkz. §10 fallback).
 */
export type AskAiCoachStreamOptions = {
  onToken?: (delta: string) => void;
};

/**
 * AI-COACH-MULTI-MODEL-A — `askAiCoachCore`e enjekte edilebilen bağımlılıklar.
 * Testler gerçek NVIDIA çağrısı yapmadan her rolü/yeteneği sahteleyebilir.
 * `providerOverride` (3. pozisyonel parametre) geriye dönük uyumluluk için
 * korunur ve `providers.fastCoach` kısayoludur.
 */
export type AskAiCoachDeps = {
  providers?: Partial<Record<AiModelRole, AiProvider>>;
  visionProvider?: MultimodalProvider;
  safetyProvider?: SafetyProvider;
};

const FALLBACK_TRIGGER_ERRORS = [AiProviderUnavailableError, AiProviderTimeoutError, AiRateLimitedError];

function isFallbackTriggerError(err: unknown): boolean {
  return FALLBACK_TRIGGER_ERRORS.some((ErrorClass) => err instanceof ErrorClass);
}

function toInvocationRecord(role: AiModelRole, response: AiProviderResponse): ModelInvocationRecord {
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

/**
 * Verilen sağlayıcıyı çağırır — `onToken` verilmişse VE sağlayıcı akışı
 * destekliyorsa (`supportsStreaming`) `generateTextStream` kullanır, aksi
 * halde mevcut akışsız `generateText`e düşer (§10 fallback). Akış
 * destekleyen bir sağlayıcıya `onToken` olmadan çağrı yapmak da tamamen
 * güvenlidir (akışsız davranışla aynı sonucu üretir).
 */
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
 * Bir rolü, gerekirse TEK bir sınırlı fallback denemesiyle çağırır.
 * Sonsuz döngü/tekrar YOK — en fazla 2 çağrı (birincil + tek fallback).
 * `fallbackRole` verilmezse hata doğrudan yukarı fırlatılır.
 *
 * AI-COACH-LATENCY-A — `onToken` verilirse YALNIZCA BİRİNCİL deneme akış
 * olarak üretilir. Fallback denemesi KASITLI OLARAK asla akış olarak
 * gönderilmez — çağıran taraf (`askAiCoachCore`) fallback içeriğine bir
 * "düşürülmüş yanıt" notu EKLEYEBİLİR (bkz. `withDegradedNotice`); eğer
 * fallback token'ları önceden akıtılmış olsaydı, son kalıcı içerikle
 * (not eklenmiş haliyle) UYUŞMAZLIK oluşurdu (§12: "final persisted assistant
 * message equals final visible content"). Dönüşteki `wasStreamed=false`
 * olduğunda çağıran taraf `finalContent`i TEK bir parça olarak akışa
 * kendisi yazmalıdır.
 *
 * GÜVENLİK KURALI: birincil deneme EN AZ BİR parça kullanıcıya akıttıktan
 * SONRA başarısız olursa, fallback ASLA denenmez — kullanıcı zaten bir
 * şeyler görmüş olabilir; farklı bir sağlayıcıya sessizce geçmek, iki farklı
 * yarım yanıtı art arda göstermek anlamına gelir. Bu durumda hata olduğu
 * gibi yukarı fırlatılır (§8: sahte başarılı asistan mesajı üretilmez).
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

    if (emittedAnyToken) {
      throw err;
    }

    if (!params.fallbackRole || !params.fallbackProvider || !isFallbackTriggerError(err)) {
      throw err;
    }

    // Fallback her zaman AKIŞSIZ çağrılır — yukarıdaki dosya-üstü açıklamaya bakın.
    const fallbackResponse = await params.fallbackProvider.generateText({
      systemPrompt: params.systemPrompt,
      messages: params.messages,
    });
    params.invocations.push(toInvocationRecord(params.fallbackRole, fallbackResponse));

    // Yalnızca "derin" bir rolden "hızlı" role düşüş DEĞERLENDİRME KALİTESİ
    // kaybı sayılır (kullanıcıya açıkça belirtilmelidir). Fast→Ultra
    // yönündeki fallback bir YÜKSELTMEDİR, bozulma değildir.
    const degraded = params.role !== "fastCoach";
    return { response: fallbackResponse, degraded, wasStreamed: false };
  }
}

function withDegradedNotice(content: string): string {
  return `_(Not: Gelişmiş analiz modeline şu anda erişilemiyor, bu yanıt hızlı modda üretildi.)_\n\n${content}`;
}

/**
 * Yalnızca yüksek-etkili eleştiri hattının NİHAİ çıktısında uygulanan orantılı
 * güvenlik denetimi (rutin sohbet yanıtlarında ÇALIŞTIRILMAZ — gereksiz
 * gecikme eklenmez). Güvenlik altyapısı kullanılamıyorsa FAIL-OPEN: bir
 * altyapı arızası, zaten üretilmiş güvenli bir koçluk yanıtını
 * engellememelidir; deneme yine de `invocations`e kaydedilir.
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
    // AI-COACH-NVIDIA-COMPAT-A — "unknown" (etiket ayrıştırılamadı) SESSİZCE
    // "safe" sayılmaz: bu, bir altyapı hatası DEĞİL, BAŞARILI bir sınıflandırma
    // çağrısının belirsiz/beklenmeyen bir metin döndürdüğü anlamına gelir —
    // fail-open yalnızca çağrının kendisi BAŞARISIZ olduğunda (catch bloğu)
    // uygulanır, ayrıştırılamayan bir yanıt için DEĞİL.
    if (verdict.responseSafety === "unsafe" || verdict.responseSafety === "unknown") {
      return "Bu konuda şu anda net bir öneri paylaşamıyorum. Lütfen bu konuyu öğretmenin veya çalışma danışmanınla birlikte değerlendir.";
    }
    return params.content;
  } catch (err) {
    params.invocations.push(
      toFailedInvocationRecord("safety", params.safetyProvider as unknown as AiProvider, Date.now() - start, err),
    );
    return params.content;
  }
}

/** Rota → geçmiş penceresi (§6: rutin istekler daha küçük, derin/eleştirmen biraz daha geniş — ikisi de SINIRLI). */
function resolveHistoryLimit(route: AiRoute): number {
  return route === "fast" || route === "vision" ? AI_COACH_FAST_HISTORY_MESSAGE_LIMIT : AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT;
}

/**
 * AI-COACH-LATENCY-A — Rota → bağlam profili (§2/§3). `fast` ve `vision`
 * HAFİF profili (daha az sorgu, daha az prompt token'ı) paylaşır — ikisi de
 * "bugün ne yapmalıyım/bu görselde ne var" ölçeğinde bir yanıt üretir, tam
 * 14 günlük geçmiş/deneme/ders performansı detayına ihtiyaç duymaz. `deep`
 * ve `deep_with_critic` mevcut TAM (DEEP_CONTEXT) davranışı korur.
 */
async function buildContextForRoute(userId: string, route: AiRoute) {
  if (route === "fast" || route === "vision") {
    return buildFastAiCoachContext(userId);
  }
  return buildAiCoachContext(userId);
}

/**
 * AI-COACH-TTFT-A — rota → sistem istemi oluşturucu. `fast`/`vision` KOMPAKT
 * istemi kullanır (bkz. `buildFastCoachSystemPrompt` — ölçümle doğrulanmış
 * girdi-token tasarrufu); `deep`/`deep_with_critic` TAM istemi (değişmedi)
 * kullanmaya devam eder. `buildContextForRoute` zaten aynı ayrımı bağlam
 * profili için yapıyor — burada TUTARLI şekilde tekrarlanır.
 */
function buildSystemPromptForRoute(route: AiRoute, context: AiCoachContext | FastAiCoachContext): string {
  if (route === "fast" || route === "vision") {
    return buildFastCoachSystemPrompt(context as FastAiCoachContext);
  }
  return buildCoachSystemPrompt(context as AiCoachContext);
}

/**
 * AI-PERSISTENCE-COORDINATED-CUTOVER-A — AI Koç Soru Sorma ve Yanıt Üretme Ana Kullanım Senaryosu.
 * Persistence fully backed by AI API and dedicated AI PostgreSQL database.
 */
export async function askAiCoachCore(
  userId: string,
  input: AskAiCoachInput,
  providerOverride?: AiProvider,
  deps: AskAiCoachDeps = {},
  streamOptions: AskAiCoachStreamOptions = {},
): Promise<AskAiCoachResult> {
  const trimmedMessage = input.message ? input.message.trim() : "";
  if (!trimmedMessage || trimmedMessage.length > MAX_AI_MESSAGE_LENGTH) {
    throw new AiInvalidMessageError();
  }

  const validatedImageDataUrl = input.imageDataUrl ? validateAiImageDataUrl(input.imageDataUrl) : undefined;

  // 1. Hız sınırını doğrula
  await assertAiRateLimit(userId);

  // 2. SUNUCU-TARAFLI rota seçimi
  const decision = routeAiCoachRequest({
    message: trimmedMessage,
    hasImage: Boolean(validatedImageDataUrl),
  });

  // 3. Thread doğrula veya oluştur
  let threadId = input.threadId;
  if (threadId) {
    const existingThread = await aiServiceClient.systemGetThread(userId, threadId);
    if (!existingThread) {
      throw new AiThreadNotFoundError();
    }
  } else {
    const defaultTitle =
      trimmedMessage.slice(0, 40).trim() || "Yeni konuşma";
    const newThread = await createAiThreadCore(userId, defaultTitle);
    threadId = newThread.id;
  }

  // 4. Kullanıcı mesajı kaydı ve geçmiş okuma
  const persistUserMessage = async (): Promise<void> => {
    await aiServiceClient.systemAppendThreadMessage(userId, threadId!, {
      role: "user",
      content: trimmedMessage,
    });
  };

  const historyLimit = resolveHistoryLimit(decision.route);
  const loadRecentHistory = async () => {
    await persistUserMessage();
    const messagesRes = await aiServiceClient.systemGetThreadMessages(userId, threadId!, {
      limit: historyLimit,
    });
    return (messagesRes?.items ?? []).map((m) => ({
      role: m.role,
      content: m.content,
      createdAt: new Date(m.createdAt),
    }));
  };

  // 5. Bağlam profili ve geçmişi paralel oluştur
  const [recentMessagesRows, context] = await Promise.all([
    loadRecentHistory(),
    buildContextForRoute(userId, decision.route),
  ]);

  // Kronolojik gösterim
  const historyMessages: AiConversationMessage[] = recentMessagesRows.map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  const systemPrompt = buildSystemPromptForRoute(decision.route, context);

  const providers: Partial<Record<AiModelRole, AiProvider>> = { ...deps.providers };
  if (providerOverride) providers.fastCoach = providerOverride;

  function resolveProvider(role: AiModelRole): AiProvider {
    return providers[role] ?? getTextGenerationProviderForRole(role);
  }

  const invocations: ModelInvocationRecord[] = [];

  async function persistInvocations(): Promise<void> {
    for (const inv of invocations) {
      await recordAiCoachUsage({
        userId,
        threadId: threadId!,
        provider: inv.provider,
        model: inv.model,
        latencyMs: inv.latencyMs,
        status: inv.status,
        inputTokens: inv.usage?.totalTokens,
        outputTokens: inv.usage?.totalTokens,
        totalTokens: inv.usage?.totalTokens,
        errorMessage: inv.errorMessage,
      });
    }
  }

  try {
    let finalContent: string;

    if (decision.route === "vision") {
      const visionProvider = deps.visionProvider ?? getVisionProviderFromFactory();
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
          toFailedInvocationRecord("vision", visionProvider as unknown as AiProvider, Date.now() - visionStart, err),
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
          safetyProvider: deps.safetyProvider ?? getSafetyProviderFromFactory(),
          invocations,
        });
      }

      streamOptions.onToken?.(finalContent);
    }

    // 7. Başarılı yanıtta asistan mesajını kaydet
    const assistantRow = await aiServiceClient.systemAppendThreadMessage(userId, threadId!, {
      role: "assistant",
      content: finalContent,
    });

    if (!assistantRow) {
      throw new Error("Asistan mesajı kaydedilemedi.");
    }

    await persistInvocations();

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
      threadId: threadId!,
      message: assistantMessage,
      usage: totalTokens > 0 ? { totalTokens } : undefined,
    };
  } catch (err: unknown) {
    await persistInvocations();
    throw err;
  }
}

/**
 * Yeni bir AI koç konuşma dizisi oluşturur.
 */
export async function createAiThreadCore(
  userId: string,
  title = "Yeni konuşma",
): Promise<AiCoachThread> {
  const safeTitle = title.trim().slice(0, MAX_AI_THREAD_TITLE_LENGTH) || "Yeni konuşma";
  const thread = await aiServiceClient.systemCreateThread(userId, safeTitle);
  if (!thread) {
    throw new Error("Konuşma dizisi oluşturulamadı.");
  }
  return {
    id: thread.id,
    userId: thread.userId,
    title: thread.title,
    createdAt: new Date(thread.createdAt),
    updatedAt: new Date(thread.updatedAt),
  };
}

/**
 * Kullanıcının kendi konuşma dizilerini listeler.
 */
export async function listAiThreadsCore(
  userId: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<AiCoachThread[]> {
  const threads = await aiServiceClient.systemListThreads(userId, opts);
  if (!threads) return [];
  return threads.map((t) => ({
    id: t.id,
    userId: t.userId,
    title: t.title,
    createdAt: new Date(t.createdAt),
    updatedAt: new Date(t.updatedAt),
  }));
}

/**
 * Belirli bir konuşma dizisindeki mesajları keyset sayfalama ile getirir.
 */
export async function getAiThreadMessagesCore(
  userId: string,
  threadId: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<{ items: AiCoachMessage[]; nextCursor: string | null }> {
  const res = await aiServiceClient.systemGetThreadMessages(userId, threadId, opts);
  if (!res) {
    throw new AiThreadNotFoundError();
  }
  return {
    items: res.items.map((m) => ({
      id: m.id,
      threadId: m.threadId,
      userId: m.userId,
      role: m.role as "user" | "assistant",
      content: m.content,
      createdAt: new Date(m.createdAt),
    })),
    nextCursor: res.nextCursor,
  };
}

/**
 * Konuşma dizisini ve tüm mesajlarını siler.
 */
export async function deleteAiThreadCore(
  userId: string,
  threadId: string,
): Promise<void> {
  const ok = await aiServiceClient.systemDeleteThread(userId, threadId);
  if (!ok) {
    throw new AiThreadNotFoundError();
  }
}
