"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSocialPost } from "./converter";
import type {
  CreateManualPostInput,
  PostPage,
  PostVisibility,
  ShareOptions,
  SocialPost,
} from "@/application/social/posts";
import type { ActionResult } from "@/actions/study-sessions";

export type { CreateManualPostInput, PostPage, PostVisibility, ShareOptions, SocialPost };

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

export async function shareStudySession(studySessionId: string, opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(studySessionId);
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz çalışma kaydı.", code: "VALIDATION_ERROR" };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_post_create");

    const postDto = await socialServiceClient.createPost(token, {
      caption: parsedOpts.data.caption ?? undefined,
      visibility: parsedOpts.data.visibility,
    });
    if (!postDto) return { ok: false, error: "Paylaşım servisine ulaşılamadı." };

    return { ok: true, data: dtoToSocialPost(postDto) };
  } catch (err) {
    return toActionResultError(err, "Paylaşım başarısız.", "shareStudySession");
  }
}

export async function shareTopicCompletion(topicId: string, opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(topicId);
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz konu.", code: "VALIDATION_ERROR" };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_post_create");

    const postDto = await socialServiceClient.createPost(token, {
      caption: parsedOpts.data.caption ?? undefined,
      visibility: parsedOpts.data.visibility,
    });
    if (!postDto) return { ok: false, error: "Paylaşım servisine ulaşılamadı." };

    return { ok: true, data: dtoToSocialPost(postDto) };
  } catch (err) {
    return toActionResultError(err, "Paylaşım başarısız.", "shareTopicCompletion");
  }
}

export async function shareExamResult(examId: string, opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(examId);
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz deneme.", code: "VALIDATION_ERROR" };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_post_create");

    const postDto = await socialServiceClient.createPost(token, {
      caption: parsedOpts.data.caption ?? undefined,
      visibility: parsedOpts.data.visibility,
    });
    if (!postDto) return { ok: false, error: "Paylaşım servisine ulaşılamadı." };

    return { ok: true, data: dtoToSocialPost(postDto) };
  } catch (err) {
    return toActionResultError(err, "Paylaşım başarısız.", "shareExamResult");
  }
}

export async function shareCurrentStreak(opts: ShareOptions = {}): Promise<ActionResult<SocialPost>> {
  const parsedOpts = shareOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz istek.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_post_create");

    const postDto = await socialServiceClient.createPost(token, {
      caption: parsedOpts.data.caption ?? undefined,
      visibility: parsedOpts.data.visibility,
    });
    if (!postDto) return { ok: false, error: "Paylaşım servisine ulaşılamadı." };

    return { ok: true, data: dtoToSocialPost(postDto) };
  } catch (err) {
    return toActionResultError(err, "Paylaşım başarısız.", "shareCurrentStreak");
  }
}

const createManualPostSchema = z.object({
  caption: z.string().min(1, "Metin gerekli.").max(2000, "Not çok uzun."),
  visibility: visibilitySchema,
});

export async function createManualPost(input: CreateManualPostInput): Promise<ActionResult<SocialPost>> {
  const parsed = createManualPostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_post_create");

    const postDto = await socialServiceClient.createPost(token, {
      caption: parsed.data.caption,
      visibility: parsed.data.visibility,
    });
    if (!postDto) return { ok: false, error: "Gönderi servisine ulaşılamadı." };

    return { ok: true, data: dtoToSocialPost(postDto) };
  } catch (err) {
    return toActionResultError(err, "Gönderi oluşturulamadı.", "createManualPost");
  }
}

export async function deletePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_post_create");

    const success = await socialServiceClient.deletePost(token, parsed.data);
    if (!success) return { ok: false, error: "Gönderi silinemedi veya yetki yok." };

    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Gönderi silinemedi.", "deletePost");
  }
}

export async function getUserPosts(targetUserId: string, opts: z.infer<typeof pageOptionsSchema> = {}): Promise<ActionResult<PostPage>> {
  const parsedTarget = idSchema.safeParse(targetUserId);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedTarget.success) return { ok: false, error: "Geçersiz kullanıcı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const token = await getAuthenticatedUserToken();
    const feedDto = await socialServiceClient.getUserPosts(token ?? undefined, parsedTarget.data, parsedOpts.data);
    if (!feedDto) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    return {
      ok: true,
      data: {
        items: feedDto.items.map(dtoToSocialPost),
        nextCursor: feedDto.nextCursor ?? null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderiler alınamadı.", "getUserPosts") };
  }
}

export async function getSocialPost(postId: string): Promise<ActionResult<SocialPost>> {
  const parsedId = idSchema.safeParse(postId);
  if (!parsedId.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const token = await getAuthenticatedUserToken();
    const postDto = await socialServiceClient.getPost(token ?? undefined, parsedId.data);
    if (!postDto) return { ok: false, error: "Gönderi bulunamadı." };

    return { ok: true, data: dtoToSocialPost(postDto) };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderi alınamadı.", "getSocialPost") };
  }
}
