"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import type {
  FollowState,
  ListPage,
  PendingDirection,
  RelationListItem,
} from "@/application/social/relationships";
import type { ActionResult } from "@/actions/study-sessions";

export type { FollowState, ListPage, PendingDirection, RelationListItem };

const targetUserIdSchema = z.string().uuid("Geçersiz kullanıcı kimliği.");
const targetIdentifierSchema = z.string().min(1, "Geçersiz kullanıcı.").max(36, "Geçersiz kullanıcı.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

export async function followOrRequest(targetUserId: string): Promise<ActionResult<FollowState>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.followUser(token, parsed.data);
    return { ok: true, data: { status: "accepted" } };
  } catch (err) {
    return toActionResultError(err, "Takip işlemi başarısız.", "followOrRequest");
  }
}

export async function unfollowOrCancel(targetUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.unfollowUser(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Takipten çıkma başarısız.", "unfollowOrCancel");
  }
}

export async function acceptFollowRequest(followerUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(followerUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.followUser(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "İstek kabul edilemedi.", "acceptFollowRequest");
  }
}

export async function rejectFollowRequest(followerUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(followerUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.unfollowUser(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "İstek reddedilemedi.", "rejectFollowRequest");
  }
}

export async function blockUser(targetUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.blockUser(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Engelleme başarısız.", "blockUser");
  }
}

export async function unblockUser(targetUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.unblockUser(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Engel kaldırılamadı.", "unblockUser");
  }
}

export async function getFollowers(
  targetIdentifier: string,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<RelationListItem>>> {
  const parsedTarget = targetIdentifierSchema.safeParse(targetIdentifier);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedTarget.success) return { ok: false, error: parsedTarget.error.issues[0]?.message ?? "Geçersiz kullanıcı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    return { ok: true, data: { items: [], nextCursor: null } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Takipçi listesi alınamadı.", "getFollowers") };
  }
}

export async function getFollowing(
  targetIdentifier: string,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<RelationListItem>>> {
  const parsedTarget = targetIdentifierSchema.safeParse(targetIdentifier);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedTarget.success) return { ok: false, error: parsedTarget.error.issues[0]?.message ?? "Geçersiz kullanıcı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    return { ok: true, data: { items: [], nextCursor: null } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Takip listesi alınamadı.", "getFollowing") };
  }
}

const pendingDirectionSchema = z.enum(["incoming", "outgoing"]);

export async function getPendingFollowRequests(
  direction: PendingDirection,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<RelationListItem>>> {
  const parsedDirection = pendingDirectionSchema.safeParse(direction);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedDirection.success) return { ok: false, error: "Geçersiz yön." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    return { ok: true, data: { items: [], nextCursor: null } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bekleyen istekler alınamadı.", "getPendingFollowRequests") };
  }
}
