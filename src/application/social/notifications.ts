import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialNotifications, socialPostComments, socialPosts, socialProfiles } from "@/db/schema/legacy";
import { clampLimit, decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";

export type NotificationType =
  | "follow"
  | "follow_request"
  | "follow_accepted"
  | "post_liked"
  | "post_commented"
  | "post_mentioned"
  | "comment_mentioned";

/**
 * SOCIAL-S11B — Typed deep-link target model.
 * Bildirimin neye ait olduğunu, nereye yönlendireceğini ve hedefin
 * şu an güvenle erişilebilir olup olmadığını bildirir.
 */
export type NotificationTarget =
  | {
      kind: "profile";
      username: string;
    }
  | {
      kind: "post";
      postId: string;
    }
  | {
      kind: "comment";
      postId: string;
      commentId: string;
    }
  | null;

/**
 * SOCIAL-S5 §3/§19 + SOCIAL-S11B — safe read projection + deep-link target.
 * Satırlar YALNIZCA migration 0042'nin trigger'larından doğar (bkz. `db/schema/social/notification.ts`
 * dosya-üstü yorumu) — istemcinin yazabileceği bir INSERT/genel UPDATE yolu
 * hiç yok. Aktör alanları (username/displayName/avatarUrl) ANLIK olarak
 * `social_profiles`ten JOIN'lenir.
 *
 * `target` ve `targetAvailable`: Anlık görünürlük, silinme ve engelleme durumuna
 * göre TEK SQL sorgusunda inline hesaplanır (N+1 = 0).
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
  target: NotificationTarget;
  targetAvailable: boolean;
};

type NotificationRow = {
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
  isActorAvailable: boolean;
  isPostVisible: boolean;
  isCommentVisible: boolean;
};

function toSafeNotification(row: NotificationRow): SafeNotification {
  let target: NotificationTarget = null;
  let targetAvailable = false;

  switch (row.type) {
    case "follow":
    case "follow_request":
    case "follow_accepted": {
      if (row.isActorAvailable && row.actorUsername) {
        target = {
          kind: "profile",
          username: row.actorUsername,
        };
        targetAvailable = true;
      }
      break;
    }
    case "post_liked": {
      if (row.postId && row.isPostVisible) {
        target = {
          kind: "post",
          postId: row.postId,
        };
        targetAvailable = true;
      }
      break;
    }
    case "post_commented": {
      if (row.postId && row.commentId && row.isPostVisible && row.isCommentVisible) {
        target = {
          kind: "comment",
          postId: row.postId,
          commentId: row.commentId,
        };
        targetAvailable = true;
      }
      break;
    }
    // SOCIAL-S12B §15 — `post_liked`/`post_commented` ile AYNI hedef şekli
    // ve AYNI "current visibility" ilkesi (`isPostVisible`/`isCommentVisible`
    // ZATEN post_type'tan bağımsız, genel EXISTS alt sorgularıdır — burada
    // YENİ bir SQL dalı GEREKMEDİ, yalnızca bu switch genişletildi). Post/
    // yorum silinirse (CASCADE, migration 0048) ya da sonradan blok/görünürlük
    // kaybolursa hedef otomatik olarak kullanılamaz hale gelir — geçmiş bir
    // bildirim asla bir yetkilendirmeye DÖNÜŞMEZ (§15 "do not turn historical
    // notification into authorization").
    case "post_mentioned": {
      if (row.postId && row.isPostVisible) {
        target = {
          kind: "post",
          postId: row.postId,
        };
        targetAvailable = true;
      }
      break;
    }
    case "comment_mentioned": {
      if (row.postId && row.commentId && row.isPostVisible && row.isCommentVisible) {
        target = {
          kind: "comment",
          postId: row.postId,
          commentId: row.commentId,
        };
        targetAvailable = true;
      }
      break;
    }
  }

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
    target,
    targetAvailable,
  };
}

export type NotificationPage = ListPage<SafeNotification>;

/**
 * §18 — hedef kullanıcı parametresi YOK, aktör her zaman oturumdur (`viewerUserId`
 * çağıranın KENDİ kimliği).
 *
 * SOCIAL-S11B (TEK SORGU): Aktör profili JOIN'i ile birlikte, hedef gönderinin
 * ve yorumun anlık görünürlüğü (RLS/block/delete) tek sorguda `EXISTS` subquery'leri
 * ile çözülür. N+1 = 0.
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
    .select({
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

      isActorAvailable: sql<boolean>`(
        ${socialProfiles.username} is not null
        and not public.social_has_block_with_current_user(${socialNotifications.actorUserId})
      )`,

      isPostVisible: sql<boolean>`(
        case when ${socialNotifications.postId} is null then false
        else exists (
          select 1 from ${socialPosts} p
          where p.id = ${socialNotifications.postId}
        ) end
      )`,

      isCommentVisible: sql<boolean>`(
        case when ${socialNotifications.commentId} is null then false
        else exists (
          select 1 from ${socialPostComments} c
          where c.id = ${socialNotifications.commentId}
        ) end
      )`,
    })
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
