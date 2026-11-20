"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import {
  askAiCoachCore,
  createAiThreadCore,
  deleteAiThreadCore,
  getAiThreadMessagesCore,
  listAiThreadsCore,
} from "@/application/ai/coach";
import {
  MAX_AI_MESSAGE_LENGTH,
  MAX_AI_THREAD_TITLE_LENGTH,
} from "@/application/input-limits";
import type {
  AiCoachMessage,
  AiCoachThread,
  AskAiCoachInput,
  AskAiCoachResult,
} from "@/application/ai/types";
import type { ActionResult } from "@/actions/study-sessions";
import { askAiCoachViaAiApi, isCoachOrchestrationInAiApiEnabled } from "@/lib/api-edge/ai-client";

export type { AiCoachMessage, AiCoachThread, AskAiCoachInput, AskAiCoachResult };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const askAiCoachSchema = z.object({
  threadId: z.string().uuid("Geçersiz konuşma kimliği.").optional(),
  message: z
    .string()
    .min(1, "Mesaj boş olamaz.")
    .max(MAX_AI_MESSAGE_LENGTH, `Mesaj en fazla ${MAX_AI_MESSAGE_LENGTH} karakter olabilir.`),
  // AI-COACH-MULTI-MODEL-A — yalnızca kullanıcı NİYETİ (soru fotoğrafı).
  // Format/boyut/imza doğrulaması `application/ai/image-input.ts`te yapılır.
  // Model/sağlayıcı/route seçimi İSTEMCİDEN ASLA ALINMAZ.
  imageDataUrl: z.string().min(1).optional(),
});

const createThreadSchema = z.object({
  title: z
    .string()
    .max(MAX_AI_THREAD_TITLE_LENGTH, `Başlık en fazla ${MAX_AI_THREAD_TITLE_LENGTH} karakter olabilir.`)
    .optional(),
});

const threadIdSchema = z.string().uuid("Geçersiz konuşma kimliği.");

const getMessagesOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

/**
 * AI-COACH-BACKEND-A — AI Koç Soru Sorma Server Action.
 *
 * W10-B — `AI_COACH_ORCHESTRATION_IN_AI_API` açıkken soru ai-api'ye iletilir
 * (`askAiCoachViaAiApi`, oturum `userId`'si); kapalıyken (varsayılan) bugünkü
 * Core yolu birebir aynıdır. Thread CRUD action'ları değişmez.
 */
export async function askAiCoach(
  input: AskAiCoachInput,
): Promise<ActionResult<AskAiCoachResult>> {
  const parsed = askAiCoachSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz mesaj.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    // PUBLIC-WRITE-RATE-LIMIT-A — BFF kötüye-kullanım katmanı. `askAiCoachCore`
    // ayrıca AI servisinin KENDİ alan kotasını (`assertAiRateLimit`, dakika+saat
    // pencereleri, AI DB) uygular — bu ikisi FARKLI amaçlıdır (BFF: istek
    // seli / kaba kuvvet; AI kotası: sağlayıcı harcaması), aynı kotayı iki kez
    // tüketmez. Streaming uç noktası (`/api/ai-coach/ask`) aynı politikayı kullanır.
    await assertWriteRateLimit(userId, "ai_thread_mutation");
    const result = isCoachOrchestrationInAiApiEnabled()
      ? await askAiCoachViaAiApi(userId, parsed.data)
      : await askAiCoachCore(userId, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    return toActionResultError(err, "AI koç yanıt veremedi.", "askAiCoach");
  }
}

/**
 * Yeni AI konuşma dizisi oluşturma.
 */
export async function createAiThread(
  title?: string,
): Promise<ActionResult<AiCoachThread>> {
  const parsed = createThreadSchema.safeParse({ title });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz başlık.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "ai_thread_mutation");
    const thread = await createAiThreadCore(userId, parsed.data.title);
    return { ok: true, data: thread };
  } catch (err) {
    return toActionResultError(err, "Konuşma oluşturulamadı.", "createAiThread");
  }
}

/**
 * Kullanıcının AI konuşma dizilerini listeleme.
 */
export async function listAiThreads(): Promise<ActionResult<AiCoachThread[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const threads = await listAiThreadsCore(userId);
    return { ok: true, data: threads };
  } catch (err) {
    return toActionResultError(err, "Konuşmalar alınamadı.", "listAiThreads");
  }
}

/**
 * Bir konuşma dizisinin mesajlarını getirme.
 */
export async function getAiThreadMessages(
  threadId: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<ActionResult<{ items: AiCoachMessage[]; nextCursor: string | null }>> {
  const parsedId = threadIdSchema.safeParse(threadId);
  if (!parsedId.success) {
    return { ok: false, error: "Geçersiz konuşma kimliği.", code: "VALIDATION_ERROR" };
  }

  const parsedOpts = getMessagesOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) {
    return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await getAiThreadMessagesCore(userId, parsedId.data, parsedOpts.data);
    return { ok: true, data: result };
  } catch (err) {
    return toActionResultError(err, "Mesajlar alınamadı.", "getAiThreadMessages");
  }
}

/**
 * Bir konuşma dizisini silme.
 */
export async function deleteAiThread(
  threadId: string,
): Promise<ActionResult<null>> {
  const parsedId = threadIdSchema.safeParse(threadId);
  if (!parsedId.success) {
    return { ok: false, error: "Geçersiz konuşma kimliği.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "ai_thread_mutation");
    await deleteAiThreadCore(userId, parsedId.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Konuşma silinemedi.", "deleteAiThread");
  }
}
