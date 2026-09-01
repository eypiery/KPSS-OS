"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSafeNotification } from "./converter";
import type {
  NotificationPage,
  NotificationTarget,
  NotificationType,
  SafeNotification,
} from "@/application/social/notifications";
import type { ActionResult } from "@/actions/study-sessions";

export type { NotificationPage, NotificationTarget, NotificationType, SafeNotification };

const idSchema = z.string().uuid("Geçersiz kimlik.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

export async function getNotifications(opts: PageOptionsInput = {}): Promise<ActionResult<NotificationPage>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const res = await socialServiceClient.getNotifications(token, parsedOpts.data.limit);
    if (!res) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    return {
      ok: true,
      data: {
        items: res.items.map((n) => dtoToSafeNotification(n)),
        nextCursor: null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bildirimler alınamadı.", "getNotifications") };
  }
}

export async function getUnreadNotificationCount(): Promise<ActionResult<number>> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: true, data: 0 };

    const res = await socialServiceClient.getNotifications(token, 1);
    return { ok: true, data: res?.unreadCount ?? 0 };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Okunmamış sayısı alınamadı.", "getUnreadNotificationCount") };
  }
}

export async function markNotificationRead(notificationId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(notificationId);
  if (!parsed.success) return { ok: false, error: "Geçersiz bildirim.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.markNotificationRead(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Bildirim güncellenemedi.", "markNotificationRead");
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult<null>> {
  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Bildirimler güncellenemedi.", "markAllNotificationsRead");
  }
}
