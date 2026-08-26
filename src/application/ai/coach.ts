import { and, desc, eq, lt, or } from "drizzle-orm";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { db } from "@/db/client";
import { aiCoachMessages, aiCoachThreads } from "@/db/schema/ai-coach";
import { MAX_AI_MESSAGE_LENGTH, MAX_AI_THREAD_TITLE_LENGTH } from "@/application/input-limits";
import {
  AI_COACH_HISTORY_MESSAGE_LIMIT,
} from "./config";
import { buildAiCoachContext } from "./context";
import {
  AiInvalidMessageError,
  AiProviderTimeoutError,
  AiThreadNotFoundError,
} from "./errors";
import { buildCoachSystemPrompt } from "./prompts";
import { assertAiRateLimit } from "./rate-limit";
import { recordAiCoachUsage } from "./usage";
import { getAiProvider } from "@/lib/ai/provider-factory";
import type {
  AiCoachMessage,
  AiCoachThread,
  AiConversationMessage,
  AiProvider,
  AskAiCoachInput,
  AskAiCoachResult,
} from "./types";

/**
 * AI-COACH-BACKEND-A — AI Koç Soru Sorma ve Yanıt Üretme Ana Kullanım Senaryosu.
 * 1. Oturum doğrulaması & hız sınırı kontrolü
 * 2. Konuşma dizisi (thread) çözümleme veya oluşturma
 * 3. Kullanıcı mesajını güvenle kaydetme
 * 4. Kişiselleştirilmiş KPSS bağlamını derleme (Salt Okunur)
 * 5. Bounded geçmişle LLM sağlayıcısına istek atma
 * 6. Başarılı yanıtta asistan mesajını ve kullanım günlüğünü kaydetme
 * 7. Başarısızlıkta asla sahte asistan mesajı üretmeme
 */
export async function askAiCoachCore(
  userId: string,
  input: AskAiCoachInput,
  providerOverride?: AiProvider,
): Promise<AskAiCoachResult> {
  const trimmedMessage = input.message ? input.message.trim() : "";
  if (!trimmedMessage || trimmedMessage.length > MAX_AI_MESSAGE_LENGTH) {
    throw new AiInvalidMessageError();
  }

  // 1. Hız sınırını doğrula
  await assertAiRateLimit(userId);

  // 2. Thread doğrula veya oluştur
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

  // 3. Kullanıcı mesajını kaydet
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

  // 4. Sınırlandırılmış son konuşma geçmişini getir (en fazla 10 mesaj)
  const recentMessagesRows = await withRlsReadDb(userId, async (tx) => {
    return tx
      .select({
        role: aiCoachMessages.role,
        content: aiCoachMessages.content,
        createdAt: aiCoachMessages.createdAt,
      })
      .from(aiCoachMessages)
      .where(and(eq(aiCoachMessages.threadId, threadId!), eq(aiCoachMessages.userId, userId)))
      .orderBy(desc(aiCoachMessages.createdAt), desc(aiCoachMessages.id))
      .limit(AI_COACH_HISTORY_MESSAGE_LIMIT);
  });

  // Kronolojik sıraya çevir
  const historyMessages: AiConversationMessage[] = recentMessagesRows
    .reverse()
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  // 5. Kişiselleştirilmiş öğrenci KPSS çalışma bağlamını derle
  const context = await buildAiCoachContext(userId);
  const systemPrompt = buildCoachSystemPrompt(context);

  // 6. AI Sağlayıcısını çağır
  const provider = getAiProvider(providerOverride);
  const startTime = Date.now();

  try {
    const response = await provider.generateText({
      systemPrompt,
      messages: historyMessages,
    });

    // 7. Başarılı yanıtta asistan mesajını sunucu-yetkili (service-role) olarak kaydet
    const [assistantRow] = await db
      .insert(aiCoachMessages)
      .values({
        threadId: threadId!,
        userId,
        role: "assistant",
        content: response.content,
      })
      .returning();

    // Thread güncellenme tarihini güncelle
    await db
      .update(aiCoachThreads)
      .set({ updatedAt: new Date() })
      .where(eq(aiCoachThreads.id, threadId!));

    // Kullanım günlüğünü kaydet
    await recordAiCoachUsage({
      userId,
      threadId,
      provider: response.provider,
      model: response.model,
      latencyMs: response.latencyMs,
      status: "success",
      inputTokens: response.usage?.inputTokens,
      outputTokens: response.usage?.outputTokens,
      totalTokens: response.usage?.totalTokens,
    });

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
      usage: response.usage ? { totalTokens: response.usage.totalTokens } : undefined,
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - startTime;
    const isTimeout = err instanceof AiProviderTimeoutError;
    const providerName = (provider as { provider?: string }).provider ?? "unknown";
    const modelName = (provider as { model?: string }).model ?? "unknown";

    // Hata durumunu kullanım tablosuna kaydet (sahte asistan mesajı ASLA üretilmez)
    await recordAiCoachUsage({
      userId,
      threadId,
      provider: providerName,
      model: modelName,
      latencyMs,
      status: isTimeout ? "timeout" : "provider_error",
      errorMessage: err instanceof Error ? err.message : String(err),
    });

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
