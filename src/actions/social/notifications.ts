"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  getNotificationsCore,
  getUnreadNotificationCountCore,
  markAllNotificationsReadCore,
  markNotificationReadCore,
  type NotificationPage,
  type NotificationTarget,
  type NotificationType,
  type SafeNotification,
} from "@/application/social/notifications";
import type { ActionResult } from "@/actions/study-sessions";

export type { NotificationPage, NotificationTarget, NotificationType, SafeNotification };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const idSchema = z.string().uuid("Geçersiz kimlik.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

/**
 * §18 — hedef kullanıcı parametresi BİLEREK yok, her zaman oturumun kendisi.
 * DB-SCALE-A — saf okuma, replica-capable yol.
 */
export async function getNotifications(opts: PageOptionsInput = {}): Promise<ActionResult<NotificationPage>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => getNotificationsCore(tx, userId, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bildirimler alınamadı.", "getNotifications") };
  }
}

/** DB-SCALE-A — saf okuma, replica-capable yol. */
export async function getUnreadNotificationCount(): Promise<ActionResult<number>> {
  try {
    const userId = await getAuthenticatedUserId();
    const count = await withRlsReadDb(userId, (tx) => getUnreadNotificationCountCore(tx, userId));
    return { ok: true, data: count };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Okunmamış sayısı alınamadı.", "getUnreadNotificationCount") };
  }
}

export async function markNotificationRead(notificationId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(notificationId);
  if (!parsed.success) return { ok: false, error: "Geçersiz bildirim." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => markNotificationReadCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bildirim güncellenemedi.", "markNotificationRead") };
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => markAllNotificationsReadCore(tx, userId));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bildirimler güncellenemedi.", "markAllNotificationsRead") };
  }
}
