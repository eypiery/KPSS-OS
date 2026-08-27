"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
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
 */
export async function askAiCoach(
  input: AskAiCoachInput,
): Promise<ActionResult<AskAiCoachResult>> {
  const parsed = askAiCoachSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz mesaj." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await askAiCoachCore(userId, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "AI koç yanıt veremedi.", "askAiCoach") };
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
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz başlık." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const thread = await createAiThreadCore(userId, parsed.data.title);
    return { ok: true, data: thread };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Konuşma oluşturulamadı.", "createAiThread") };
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
    return { ok: false, error: toSafeError(err, "Konuşmalar alınamadı.", "listAiThreads") };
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
    return { ok: false, error: "Geçersiz konuşma kimliği." };
  }

  const parsedOpts = getMessagesOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) {
    return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await getAiThreadMessagesCore(userId, parsedId.data, parsedOpts.data);
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Mesajlar alınamadı.", "getAiThreadMessages") };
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
    return { ok: false, error: "Geçersiz konuşma kimliği." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await deleteAiThreadCore(userId, parsedId.data);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Konuşma silinemedi.", "deleteAiThread") };
  }
}
