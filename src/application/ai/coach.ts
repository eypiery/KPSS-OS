import { and, desc, eq, lt, or } from "drizzle-orm";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { db } from "@/db/client";
import { aiCoachMessages, aiCoachThreads } from "@/db/schema/ai-coach";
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
 * AI-COACH-MULTI-MODEL-A / AI-COACH-LATENCY-A — AI Koç Soru Sorma ve Yanıt
 * Üretme Ana Kullanım Senaryosu.
 * 1. Oturum doğrulaması & hız sınırı kontrolü
 * 2. `AiModelRouter` ile SUNUCU-TARAFLI, deterministik rota seçimi (fast /
 *    deep / deep+critic / vision) — İSTEMCİ ASLA MODEL/ROTA SEÇEMEZ. Bu adım
 *    BAĞLAM/GEÇMİŞ oluşturulmadan ÖNCE çalışır (§2) — yalnızca rotanın
 *    ihtiyaç duyduğu kadarı inşa edilir.
 * 3. Konuşma dizisi (thread) çözümleme veya oluşturma
 * 4/5. Kullanıcı mesajını güvenle kaydetme + rota-bazlı bağlam profilini
 *    inşa etme PARALEL çalışır (AI-COACH-TTFT-A — birbirinden bağımsız);
 *    rota-bazlı sınırlı geçmiş penceresi mesaj kaydından SONRA okunur
 *    (read-after-write) ama bağlam inşasıyla ÖRTÜŞÜR.
 * 6. Bounded fallback + (gerekiyorsa) eleştiri hattı ile yanıt üretme —
 *    `streamOptions.onToken` verilmişse GÜVENLİ olduğu ölçüde akış olarak
 * 7. Başarılı yanıtta asistan mesajını ve HER dış model çağrısı için ayrı
 *    kullanım günlüğü kaydetme
 * 8. Başarısızlıkta asla sahte asistan mesajı üretmeme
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

  // 2. SUNUCU-TARAFLI rota seçimi — SAF fonksiyon, DB/bağlam gerektirmez.
  // İstemciden hiçbir model/route alanı okunmaz. Bilinçli olarak bağlam ve
  // geçmiş sorgularından ÖNCE çalışır (§2) — bunlar aşağıda ROTAYA göre
  // seçilir, tam tersi DEĞİL.
  const decision = routeAiCoachRequest({
    message: trimmedMessage,
    hasImage: Boolean(validatedImageDataUrl),
  });

  // 3. Thread doğrula veya oluştur
  let threadId = input.threadId;
  if (threadId) {
    const existingThread = await withRlsReadDb(userId, async (tx) => {
      const [row] = await tx
        .select()
        .from(aiCoachThreads)
        .where(and(eq(aiCoachThreads.id, threadId!), eq(aiCoachThreads.userId, userId)));
      return row;
    });

    if (!existingThread) {
      throw new AiThreadNotFoundError();
    }
  } else {
    const defaultTitle =
      trimmedMessage.slice(0, 40).trim() || "Yeni konuşma";
    const newThread = await createAiThreadCore(userId, defaultTitle);
    threadId = newThread.id;
  }

  // AI-COACH-TTFT-A §12 — canlı ölçüm (bkz. faz raporu) her `withRlsDb`/
  // `withRlsReadDb` çağrısının kendi BEGIN+RLS-claim+COMMIT round-trip'ini
  // ödediğini gösterdi (~300-600ms/çağrı, bu ortamda ağırlıklı olarak pooler
  // ağ gecikmesi). Bağlam inşası (`buildContextForRoute`) `aiCoachMessages`e
  // HİÇ dokunmaz — kullanıcı mesajı kaydından TAMAMEN BAĞIMSIZDIR. Geçmiş
  // sorgusu ise az önce kaydedilen mesajı SONUÇTA GÖRMESİ gerektiğinden
  // (read-after-write) kayıttan SONRA çalışmak ZORUNDADIR. Bu yüzden:
  //   - mesaj kaydı VE bağlam inşası PARALEL başlatılır (aralarında bağımlılık YOK)
  //   - geçmiş sorgusu, mesaj kaydı biter bitmez (bağlam inşası hâlâ sürüyor
  //     olsa bile) başlar — üçü de MÜMKÜN OLDUĞUNCA örtüşür.
  // Kalıcılık SIRASI ve doğruluğu DEĞİŞMEDİ: mesaj yine tam olarak bir kez,
  // geçmiş sorgusundan ÖNCE yazılır — yalnızca bağlam inşasıyla ÖRTÜŞÜR.
  const persistUserMessage = async (): Promise<void> => {
    await withRlsDb(userId, async (tx) => {
      const [row] = await tx
        .insert(aiCoachMessages)
        .values({
          threadId: threadId!,
          userId,
          role: "user",
          content: trimmedMessage,
        })
        .returning();
      return row;
    });
  };

  const historyLimit = resolveHistoryLimit(decision.route);
  const loadRecentHistory = async () => {
    await persistUserMessage();
    // 5a. Rota-bazlı SINIRLI geçmiş penceresi (§6 — sınırsız geçmiş YOK,
    // OFFSET sayfalama değişikliği YOK; veritabanındaki geçmiş bundan
    // etkilenmez). Mesaj kaydından SONRA çalışır (yukarıdaki açıklama).
    return withRlsReadDb(userId, async (tx) => {
      return tx
        .select({
          role: aiCoachMessages.role,
          content: aiCoachMessages.content,
          createdAt: aiCoachMessages.createdAt,
        })
        .from(aiCoachMessages)
        .where(and(eq(aiCoachMessages.threadId, threadId!), eq(aiCoachMessages.userId, userId)))
        .orderBy(desc(aiCoachMessages.createdAt), desc(aiCoachMessages.id))
        .limit(historyLimit);
    });
  };

  // 5b. Rota-bazlı bağlam profili (§2/§3) — yalnızca seçilen rotanın ihtiyaç
  // duyduğu veri inşa edilir. Mesaj kaydıyla PARALEL çalışır (yukarıya bakın).
  const [recentMessagesRows, context] = await Promise.all([
    loadRecentHistory(),
    buildContextForRoute(userId, decision.route),
  ]);

  // Kronolojik sıraya çevir
  const historyMessages: AiConversationMessage[] = recentMessagesRows
    .reverse()
    .map((m) => ({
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
        threadId,
        provider: inv.provider,
        model: inv.model,
        latencyMs: inv.latencyMs,
        status: inv.status,
        inputTokens: inv.usage?.inputTokens,
        outputTokens: inv.usage?.outputTokens,
        totalTokens: inv.usage?.totalTokens,
        errorMessage: inv.errorMessage,
      });
    }
  }

  try {
    let finalContent: string;

    if (decision.route === "vision") {
      // Router yalnızca `hasImage=true` iken "vision" döner — `validatedImageDataUrl` burada garantilidir.
      const visionProvider = deps.visionProvider ?? getVisionProviderFromFactory();
      const visionStart = Date.now();
      try {
        const visionResponse = await visionProvider.generateFromImage({
          systemPrompt,
          // `historyMessages` son sırada ZATEN güncel kullanıcı mesajını içerir
          // (3. adımda kaydedilip 4. adımda geri okunur) — burada tekrar eklenmez.
          messages: historyMessages,
          imageDataUrl: validatedImageDataUrl!,
        });
        invocations.push({
          role: "vision",
          provider: visionResponse.provider,
          model: visionResponse.model,
          status: "success",
          latencyMs: visionResponse.latencyMs,
          usage: visionResponse.usage,
        });
        finalContent = visionResponse.content;
        // AI-COACH-LATENCY-A — Muse için akış uygulanmadı (bkz. faz raporu:
        // kasıtlı kapsam kararı); nihai metin TEK parça olarak akışa yazılır
        // ki Route Handler tüm rotalarda AYNI tüketim modelini kullanabilsin.
        streamOptions.onToken?.(finalContent);
      } catch (err) {
        invocations.push(
          toFailedInvocationRecord("vision", visionProvider as unknown as AiProvider, Date.now() - visionStart, err),
        );
        if (err instanceof AiProviderNotConfiguredError) throw err;
        throw new AiProviderUnavailableError(
          "Fotoğraf analizi şu anda kullanılamıyor. Lütfen daha sonra tekrar dene.",
        );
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
      // `degraded` doğruysa `wasStreamed` yapı gereği zaten `false`tur (fallback
      // akışsızdır) — açıklık için ayrıca kontrol edilir.
      if (!wasStreamed || degraded) streamOptions.onToken?.(finalContent);
    } else {
      // "deep_with_critic" — yüksek etkili/çok faktörlü planlama.
      // §7: Ultra ADAYI ve eleştirmen çıktısı ASLA akışa verilmez — bu yüzden
      // `onToken` burada BİLEREK iletilmez.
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
        // Ultra kullanılamadı — eleştiri hattı BİLEREK atlanır (zaten düşürülmüş bir yanıtı eleştirmenin katma değeri yok, sadece gecikme eklerdi).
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

      // Güvenlik kapısından (varsa) geçmiş NİHAİ metin TEK parça olarak
      // akışa yazılır — Ultra adayı/eleştirmen çıktısı hiçbir zaman buraya
      // ulaşmaz, yalnızca bu son, onaylanmış metin.
      streamOptions.onToken?.(finalContent);
    }

    // 7. Başarılı yanıtta asistan mesajını sunucu-yetkili (service-role) olarak kaydet
    const [assistantRow] = await db
      .insert(aiCoachMessages)
      .values({
        threadId: threadId!,
        userId,
        role: "assistant",
        content: finalContent,
      })
      .returning();

    // Thread güncellenme tarihini güncelle
    await db
      .update(aiCoachThreads)
      .set({ updatedAt: new Date() })
      .where(eq(aiCoachThreads.id, threadId!));

    // HER dış model çağrısı için ayrı kullanım günlüğü (critic hattında 3'e kadar satır).
    await persistInvocations();

    const totalTokens = invocations.reduce((sum, inv) => sum + (inv.usage?.totalTokens ?? 0), 0);

    const assistantMessage: AiCoachMessage = {
      id: assistantRow.id,
      threadId: assistantRow.threadId,
      userId: assistantRow.userId,
      role: "assistant",
      content: assistantRow.content,
      createdAt: assistantRow.createdAt,
    };

    return {
      threadId: threadId!,
      message: assistantMessage,
      usage: totalTokens > 0 ? { totalTokens } : undefined,
    };
  } catch (err: unknown) {
    // Zaten denenmiş TÜM dış çağrılar (başarısız olanlar dahil) günlüğe yazılır.
    // Sahte asistan mesajı ASLA üretilmez.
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

  return withRlsDb(userId, async (tx) => {
    const [row] = await tx
      .insert(aiCoachThreads)
      .values({
        userId,
        title: safeTitle,
      })
      .returning();

    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

/**
 * Kullanıcının kendi konuşma dizilerini listeler.
 */
export async function listAiThreadsCore(
  userId: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<AiCoachThread[]> {
  const limit = Math.min(50, Math.max(1, opts.limit ?? 20));

  return withRlsReadDb(userId, async (tx) => {
    const rows = await tx
      .select()
      .from(aiCoachThreads)
      .where(eq(aiCoachThreads.userId, userId))
      .orderBy(desc(aiCoachThreads.updatedAt), desc(aiCoachThreads.id))
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      title: r.title,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  });
}

/**
 * Belirli bir konuşma dizisindeki mesajları keyset sayfalama ile getirir.
 */
export async function getAiThreadMessagesCore(
  userId: string,
  threadId: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<{ items: AiCoachMessage[]; nextCursor: string | null }> {
  const limit = Math.min(50, Math.max(1, opts.limit ?? 30));

  return withRlsReadDb(userId, async (tx) => {
    // Thread sahipliğini doğrula
    const [thread] = await tx
      .select({ id: aiCoachThreads.id })
      .from(aiCoachThreads)
      .where(and(eq(aiCoachThreads.id, threadId), eq(aiCoachThreads.userId, userId)));

    if (!thread) {
      throw new AiThreadNotFoundError();
    }

    let cursorCondition = undefined;
    if (opts.cursor) {
      const [cursorTime, cursorId] = opts.cursor.split("_");
      if (cursorTime && cursorId) {
        const cursorDate = new Date(cursorTime);
        cursorCondition = or(
          lt(aiCoachMessages.createdAt, cursorDate),
          and(eq(aiCoachMessages.createdAt, cursorDate), lt(aiCoachMessages.id, cursorId)),
        );
      }
    }

    const whereClause = cursorCondition
      ? and(
          eq(aiCoachMessages.threadId, threadId),
          eq(aiCoachMessages.userId, userId),
          cursorCondition,
        )
      : and(eq(aiCoachMessages.threadId, threadId), eq(aiCoachMessages.userId, userId));

    const rows = await tx
      .select()
      .from(aiCoachMessages)
      .where(whereClause)
      .orderBy(desc(aiCoachMessages.createdAt), desc(aiCoachMessages.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    let nextCursor: string | null = null;
    if (hasMore && pageRows.length > 0) {
      const last = pageRows[pageRows.length - 1];
      nextCursor = `${last.createdAt.toISOString()}_${last.id}`;
    }

    // Kronolojik gösterim için ters çevir
    const items: AiCoachMessage[] = pageRows.reverse().map((r) => ({
      id: r.id,
      threadId: r.threadId,
      userId: r.userId,
      role: r.role as "user" | "assistant",
      content: r.content,
      createdAt: r.createdAt,
    }));

    return { items, nextCursor };
  });
}

/**
 * Konuşma dizisini ve tüm mesajlarını siler.
 */
export async function deleteAiThreadCore(
  userId: string,
  threadId: string,
): Promise<void> {
  return withRlsDb(userId, async (tx) => {
    const [existing] = await tx
      .select({ id: aiCoachThreads.id })
      .from(aiCoachThreads)
      .where(and(eq(aiCoachThreads.id, threadId), eq(aiCoachThreads.userId, userId)));

    if (!existing) {
      throw new AiThreadNotFoundError();
    }

    await tx
      .delete(aiCoachThreads)
      .where(and(eq(aiCoachThreads.id, threadId), eq(aiCoachThreads.userId, userId)));
  });
}
