"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  createManualPostCore,
  deletePostCore,
  getSocialPostCore,
  getUserPostsCore,
  shareCurrentStreakCore,
  shareExamResultCore,
  shareStudySessionCore,
  shareTopicCompletionCore,
  type CreateManualPostInput,
  type PostPage,
  type PostVisibility,
  type ShareOptions,
  type SocialPost,
} from "@/application/social/posts";
import type { ActionResult } from "@/actions/study-sessions";

export type { CreateManualPostInput, PostPage, PostVisibility, ShareOptions, SocialPost };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const visibilitySchema = z.enum(["public", "followers", "private"]);
const shareOptionsSchema = z.object({
  caption: z.string().max(2000, "Not çok uzun.").nullable().optional(),
  visibility: visibilitySchema.optional(),
});
const idSchema = z.string().uuid("Geçersiz kimlik.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

/**
 * §14 — bu üç `share*`/`createManualPost` fonksiyonu BİLEREK `withRlsDb`
 * DEĞİL `db.transaction` (service-role, `application/cron.ts`nin AYNI
 * deseni) kullanır: doğrulanmış alanlar `authenticated` bağlamından asla
 * yazılamaz (migration 0039 — insert policy'si yok), tek meşru yazma yolu
 * budur. `userId` HER ZAMAN çerezden çözülen oturumdan gelir — asla
 * parametre olarak istemciden kabul edilmez (actor identity server-derived).
 */
export async function shareStudySession(studySessionId: string, opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(studySessionId);
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz çalışma kaydı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek." };

  try {
    const userId = await getAuthenticatedUserId();
    const post = await db.transaction((tx) => shareStudySessionCore(tx, userId, parsedId.data, parsedOpts.data));
    return { ok: true, data: post };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Paylaşım başarısız.", "shareStudySession") };
  }
}

export async function shareTopicCompletion(topicId: string, opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(topicId);
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz konu." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek." };

  try {
    const userId = await getAuthenticatedUserId();
    const post = await db.transaction((tx) => shareTopicCompletionCore(tx, userId, parsedId.data, parsedOpts.data));
    return { ok: true, data: post };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Paylaşım başarısız.", "shareTopicCompletion") };
  }
}

export async function shareExamResult(examId: string, opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(examId);
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz deneme." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek." };

  try {
    const userId = await getAuthenticatedUserId();
    const post = await db.transaction((tx) => shareExamResultCore(tx, userId, parsedId.data, parsedOpts.data));
    return { ok: true, data: post };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Paylaşım başarısız.", "shareExamResult") };
  }
}

export async function shareCurrentStreak(opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek." };

  try {
    const userId = await getAuthenticatedUserId();
    const post = await db.transaction((tx) => shareCurrentStreakCore(tx, userId, parsedOpts.data));
    return { ok: true, data: post };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Paylaşım başarısız.", "shareCurrentStreak") };
  }
}

const createManualPostSchema = z.object({
  caption: z.string().min(1, "Metin gerekli.").max(2000, "Not çok uzun."),
  visibility: visibilitySchema,
});

export async function createManualPost(input: CreateManualPostInput): Promise<ActionResult<SocialPost>> {
  const parsed = createManualPostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };

  try {
    const userId = await getAuthenticatedUserId();
    const post = await db.transaction((tx) => createManualPostCore(tx, userId, parsed.data));
    return { ok: true, data: post };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderi oluşturulamadı.", "createManualPost") };
  }
}

/** Okuma/silme normal RLS-bağlamlı yoldan gider — bu iki işlemde sahtelenebilecek bir "doğrulanmış alan" yok. */
export async function deletePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deletePostCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderi silinemedi.", "deletePost") };
  }
}

/** DB-SCALE-A — saf okuma, replica-capable yol. */
export async function getUserPosts(targetUserId: string, opts: z.infer<typeof pageOptionsSchema> = {}): Promise<ActionResult<PostPage>> {
  const parsedTarget = idSchema.safeParse(targetUserId);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedTarget.success) return { ok: false, error: "Geçersiz kullanıcı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => getUserPostsCore(tx, userId, parsedTarget.data, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderiler alınamadı.", "getUserPosts") };
  }
}

/** DB-SCALE-A — saf okuma, replica-capable yol. SOCIAL-S7A canonical post detail. */
export async function getSocialPost(postId: string): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(postId);
  if (!parsedId.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const userId = await getAuthenticatedUserId();
    const post = await withRlsReadDb(userId, (tx) => getSocialPostCore(tx, userId, parsedId.data));
    return { ok: true, data: post };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderi alınamadı.", "getSocialPost") };
  }
}
