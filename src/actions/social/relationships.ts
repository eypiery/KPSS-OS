"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  acceptFollowRequestCore,
  blockUserCore,
  followOrRequestCore,
  getFollowersCore,
  getFollowingCore,
  getPendingFollowRequestsCore,
  rejectFollowRequestCore,
  unblockUserCore,
  unfollowOrCancelCore,
  type FollowState,
  type ListPage,
  type PendingDirection,
  type RelationListItem,
} from "@/application/social/relationships";
import { resolveSocialUserIdCore } from "@/application/social/profile";
import type { ActionResult } from "@/actions/study-sessions";

export type { FollowState, ListPage, PendingDirection, RelationListItem };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const targetUserIdSchema = z.string().uuid("Geçersiz kullanıcı kimliği.");
/** SOCIAL-S6 §6 — `getFollowers`/`getFollowing` username VEYA userId kabul eder (bkz. `resolveSocialUserIdCore`). Üst sınır 36 — UUID biçimi (tire dahil) username'in kendi üst sınırından (30) uzundur. */
const targetIdentifierSchema = z.string().min(1, "Geçersiz kullanıcı.").max(36, "Geçersiz kullanıcı.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export async function followOrRequest(targetUserId: string): Promise<ActionResult<FollowState>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı." };

  try {
    const userId = await getAuthenticatedUserId();
    const state = await withRlsDb(userId, (tx) => followOrRequestCore(tx, userId, parsed.data));
    return { ok: true, data: state };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Takip işlemi başarısız.", "followOrRequest") };
  }
}

export async function unfollowOrCancel(targetUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => unfollowOrCancelCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Takipten çıkma başarısız.", "unfollowOrCancel") };
  }
}

export async function acceptFollowRequest(followerUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(followerUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => acceptFollowRequestCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İstek kabul edilemedi.", "acceptFollowRequest") };
  }
}

export async function rejectFollowRequest(followerUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(followerUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => rejectFollowRequestCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İstek reddedilemedi.", "rejectFollowRequest") };
  }
}

export async function blockUser(targetUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => blockUserCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Engelleme başarısız.", "blockUser") };
  }
}

export async function unblockUser(targetUserId: string): Promise<ActionResult<null>> {
  const parsed = targetUserIdSchema.safeParse(targetUserId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => unblockUserCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Engel kaldırılamadı.", "unblockUser") };
  }
}

export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

/** DB-SCALE-A — saf okuma, replica-capable yol. SOCIAL-S6 §6 — `targetIdentifier` username VEYA userId olabilir. */
export async function getFollowers(
  targetIdentifier: string,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<RelationListItem>>> {
  const parsedTarget = targetIdentifierSchema.safeParse(targetIdentifier);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedTarget.success) return { ok: false, error: parsedTarget.error.issues[0]?.message ?? "Geçersiz kullanıcı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, async (tx) => {
      const targetUserId = await resolveSocialUserIdCore(tx, parsedTarget.data);
      return getFollowersCore(tx, userId, targetUserId, parsedOpts.data);
    });
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Takipçi listesi alınamadı.", "getFollowers") };
  }
}

/** DB-SCALE-A — saf okuma, replica-capable yol. SOCIAL-S6 §6 — `targetIdentifier` username VEYA userId olabilir. */
export async function getFollowing(
  targetIdentifier: string,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<RelationListItem>>> {
  const parsedTarget = targetIdentifierSchema.safeParse(targetIdentifier);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedTarget.success) return { ok: false, error: parsedTarget.error.issues[0]?.message ?? "Geçersiz kullanıcı." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, async (tx) => {
      const targetUserId = await resolveSocialUserIdCore(tx, parsedTarget.data);
      return getFollowingCore(tx, userId, targetUserId, parsedOpts.data);
    });
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Takip listesi alınamadı.", "getFollowing") };
  }
}

const pendingDirectionSchema = z.enum(["incoming", "outgoing"]);

/** DB-SCALE-A — saf okuma, replica-capable yol. */
export async function getPendingFollowRequests(
  direction: PendingDirection,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<RelationListItem>>> {
  const parsedDirection = pendingDirectionSchema.safeParse(direction);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedDirection.success) return { ok: false, error: "Geçersiz yön." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) =>
      getPendingFollowRequestsCore(tx, userId, parsedDirection.data, parsedOpts.data),
    );
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bekleyen istekler alınamadı.", "getPendingFollowRequests") };
  }
}
