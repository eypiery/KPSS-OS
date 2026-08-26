import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialNotifications, socialProfiles } from "@/db/schema";
import { clampLimit, decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";

export type NotificationType = "follow" | "follow_request" | "follow_accepted" | "post_liked" | "post_commented";

/**
 * SOCIAL-S5 §3/§19 — safe read projection. Satırlar YALNIZCA migration
 * 0042'nin trigger'larından doğar (bkz. `db/schema/social/notification.ts`
 * dosya-üstü yorumu) — istemcinin yazabileceği bir INSERT/genel UPDATE yolu
 * hiç yok. Aktör alanları (username/displayName/avatarUrl) ANLIK olarak
 * `social_profiles`ten JOIN'lenir (§3 "current actor/profile data can be
 * joined safely at read-time" — bir "aktör anlık görüntüsü" YOK, S2'nin
 * verified-snapshot'ından FARKLI: bildirimin "doğruluğu" olayın kendisi,
 * aktörün O ANKİ görünen adı değil).
 */
export type SafeNotification = {
  id: string;
  type: NotificationType;
  createdAt: Date;
  readAt: Date | null;
  postId: string | null;
  commentId: string | null;
  actor: {
    userId: string;
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  };
};

const NOTIFICATION_SELECT_COLUMNS = {
  id: socialNotifications.id,
  type: socialNotifications.notificationType,
  createdAt: socialNotifications.createdAt,
  readAt: socialNotifications.readAt,
  postId: socialNotifications.postId,
  commentId: socialNotifications.commentId,
  actorUserId: socialNotifications.actorUserId,
  actorUsername: socialProfiles.username,
  actorDisplayName: socialProfiles.displayName,
  actorAvatarUrl: socialProfiles.avatarUrl,
} as const;

function toSafeNotification(row: {
  id: string;
  type: NotificationType;
  createdAt: Date;
  readAt: Date | null;
  postId: string | null;
  commentId: string | null;
  actorUserId: string;
  actorUsername: string | null;
  actorDisplayName: string | null;
  actorAvatarUrl: string | null;
}): SafeNotification {
  return {
    id: row.id,
    type: row.type,
    createdAt: row.createdAt,
    readAt: row.readAt,
    postId: row.postId,
    commentId: row.commentId,
    actor: {
      userId: row.actorUserId,
      username: row.actorUsername,
      displayName: row.actorDisplayName,
      avatarUrl: row.actorAvatarUrl,
    },
  };
}

export type NotificationPage = ListPage<SafeNotification>;

/**
 * §18 — hedef kullanıcı parametresi YOK, aktör her zaman oturumdur (`viewerUserId`
 * çağıranın KENDİ kimliği). §29 "no per-row profile/source lookup" — tek
 * sorgu, `social_profiles` JOIN'li. Görünürlük (engelleme) BURADA tekrar
 * uygulanmaz — `select_own_visible` RLS politikası (migration 0042) satır
 * bazında zaten uygular; `WHERE recipient_user_id = ?` yine de eklenir
 * (RLS'in YERİNE değil ÖNÜNE, S3/S4'teki AYNI performans gerekçesiyle —
 * planlayıcının recipient index'ini doğrudan kullanmasını sağlar).
 */
export async function getNotificationsCore(
  tx: RlsTx,
  viewerUserId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<NotificationPage> {
  const limit = clampLimit(opts.limit);
  const conditions = [eq(socialNotifications.recipientUserId, viewerUserId)];
  if (opts.cursor) {
    const cursor = decodeCreatedAtIdCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialNotifications.createdAt, cursor.createdAt),
        and(eq(socialNotifications.createdAt, cursor.createdAt), lt(socialNotifications.id, cursor.id)),
      )!,
    );
  }

  const rows = await tx
    .select(NOTIFICATION_SELECT_COLUMNS)
    .from(socialNotifications)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialNotifications.actorUserId))
    .where(and(...conditions))
    .orderBy(desc(socialNotifications.createdAt), desc(socialNotifications.id))
    .limit(limit + 1);

  return paginateByCreatedAtId(rows.map(toSafeNotification), limit);
}

/** §21 — istemci sayacına asla güvenilmez; her çağrı gerçek bir COUNT sorgusudur (denormalize edilmiş bir sütun YOK). */
export async function getUnreadNotificationCountCore(tx: RlsTx, viewerUserId: string): Promise<number> {
  const [row] = await tx
    .select({ value: sql<number>`count(*)`.mapWith(Number) })
    .from(socialNotifications)
    .where(and(eq(socialNotifications.recipientUserId, viewerUserId), isNull(socialNotifications.readAt)));
  return row.value;
}

/**
 * §16 — idempotent: zaten okunmuşsa `read_at` yeniden YAZILMAZ (ilk okunma
 * anını korur, gereksiz yazımı da önler). RLS `update_own_read_state`
 * politikası zaten `recipient_user_id = auth.uid()` dışındaki satırları
 * filtreler — burada AYRICA bir "bulunamadı" hatası fırlatılmaz (unlike/
 * unfollow ile AYNI idempotent-no-throw felsefesi, §16 bunu "mark as read"
 * için bir hata durumu olarak tanımlamıyor).
 */
export async function markNotificationReadCore(tx: RlsTx, actorUserId: string, notificationId: string): Promise<void> {
  await tx
    .update(socialNotifications)
    .set({ readAt: sql`now()` })
    .where(
      and(
        eq(socialNotifications.id, notificationId),
        eq(socialNotifications.recipientUserId, actorUserId),
        isNull(socialNotifications.readAt),
      ),
    );
}

/** §23 — TEK sınırlı UPDATE, ID listesi çekip döngüye girme YOK. */
export async function markAllNotificationsReadCore(tx: RlsTx, actorUserId: string): Promise<void> {
  await tx
    .update(socialNotifications)
    .set({ readAt: sql`now()` })
    .where(and(eq(socialNotifications.recipientUserId, actorUserId), isNull(socialNotifications.readAt)));
}
