import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import type { RlsTx } from "@/db/rls-client";
import { withRlsDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialNotifications, socialPosts } from "@/db/schema/legacy";
import { blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import { createManualPostCore, deletePostCore } from "@/application/social/posts";
import { likePostCore } from "@/application/social/likes";
import { createCommentCore, deleteCommentCore } from "@/application/social/comments";
import {
  getNotificationsCore,
  getUnreadNotificationCountCore,
  markAllNotificationsReadCore,
  markNotificationReadCore,
} from "@/application/social/notifications";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S5 §28 — READ APIs (36-42) + UNREAD (43-48) + LIFECYCLE (49-52) + sorgu sayısı (§29). */
let dbAvailable = false;
let userA: string;
let userB: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

/**
 * Toplu sahte `post_liked` bildirimleri üretir. `notification_type = 'post_liked'`
 * CHECK kısıtı (`social_notifications_source_consistency_check`) `post_id NOT NULL`
 * ister, ve partial dedupe unique index'i `(actor_user_id, post_id)` üzerindedir —
 * bu yüzden her satır GERÇEK, BİRBİRİNDEN FARKLI bir `post_id`ye ihtiyaç duyar
 * (aksi halde ya CHECK ihlali ya da unique çakışması olur). `actor_user_id` sabit
 * kalabilir (tek gerçek kullanıcı yeterli, FK zaten onu zorunlu kılar) çünkü
 * ayrım `post_id` üzerinden sağlanır. Gönderiler `recipientId`e ait — gerçek
 * "birisi SENİN gönderini beğendi" semantiğiyle tutarlı, service-role'le tek
 * bulk INSERT (döngüde N ayrı sorgu YOK).
 */
async function createDummyLikeNotifications(
  recipientId: string,
  actorId: string,
  count: number,
  opts: { createdAt?: (i: number) => Date } = {},
) {
  const posts = await db
    .insert(socialPosts)
    .values(Array.from({ length: count }, () => ({ userId: recipientId, postType: "manual" as const, visibility: "public" as const })))
    .returning({ id: socialPosts.id });

  const rows = posts.map((p, i) => ({
    recipientUserId: recipientId,
    actorUserId: actorId,
    notificationType: "post_liked" as const,
    postId: p.id,
    commentId: null,
    ...(opts.createdAt ? { createdAt: opts.createdAt(i) } : {}),
  }));
  return db.insert(socialNotifications).values(rows).returning({ id: socialNotifications.id });
}

/** S3/S4'ün AYNI tekniği — ayrı, `debug` kancalı bağlantı, kalıcı log YOK. */
async function countQueries(viewer: string, fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, debug: () => { count++; } });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewer, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      count = 0;
      await fn(tx);
      return count;
    });
  } finally {
    await client.end();
  }
}

describe("bildirimler — okuma API'leri", () => {
  it("(36) en yeni önce", async () => {
    if (!dbAvailable) return skipMessage("notifications — newest first");

    const postX = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "X", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, postX.id));
    await new Promise((r) => setTimeout(r, 20));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const page = await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA));
    expect(page.items[0].type).toBe("follow"); // en son olan
    expect(page.items[1].type).toBe("post_liked");
  });

  it("(37) varsayılan sayfa boyutu 20", async () => {
    if (!dbAvailable) return skipMessage("notifications — default page size 20");

    await createDummyLikeNotifications(userA, userB, 25);

    const page = await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA));
    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).not.toBeNull();
  });

  it("(38) limit 50'nin üzerine çıkamaz", async () => {
    if (!dbAvailable) return skipMessage("notifications — max page size clamp");

    await createDummyLikeNotifications(userA, userB, 55);

    const page = await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA, { limit: 10_000 }));
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("(39/40) imleçli sayfalar kararlı, tekrar üretmez", async () => {
    if (!dbAvailable) return skipMessage("notifications — stable cursor, no duplicates across pages");

    const inserted = await createDummyLikeNotifications(userA, userB, 5, {
      createdAt: (i) => new Date(Date.now() - i * 1000),
    });

    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA, { limit: 2, cursor }));
      for (const item of result.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }

    expect(seen.size).toBe(5);
    expect([...seen].sort()).toEqual(inserted.map((r) => r.id).sort());
  });

  it("(41/42) aktör profili aynı sorguda yüklenir, hassas alan yok", async () => {
    if (!dbAvailable) return skipMessage("notifications — actor profile in same query, no sensitive fields");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const page = await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA));
    const notif = page.items[0];

    expect(notif.actor.userId).toBe(userB);
    expect(Object.keys(notif).sort()).toEqual(["actor", "commentId", "createdAt", "id", "postId", "readAt", "target", "targetAvailable", "type"].sort());
    expect(Object.keys(notif.actor).sort()).toEqual(["avatarUrl", "displayName", "userId", "username"].sort());
    expect(notif).not.toHaveProperty("email");
    expect(notif.actor).not.toHaveProperty("email");
  });

  it("(§29a) liste sorgu sayısı sayfa boyutuyla ölçeklenmez", async () => {
    if (!dbAvailable) return skipMessage("notifications — list query count does not scale with page size");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const countWithOne = await countQueries(userA, (tx) => getNotificationsCore(tx, userA));

    await createDummyLikeNotifications(userA, userB, 19);
    const countWithTwenty = await countQueries(userA, (tx) => getNotificationsCore(tx, userA));

    expect(countWithOne).toBe(1);
    expect(countWithTwenty).toBe(countWithOne);
  });
});

describe("bildirimler — okunmamış sayacı", () => {
  it("(43/44/45) yeni bildirim sayacı artırır, tek okuma azaltır, yinelenen okuma idempotenttir", async () => {
    if (!dbAvailable) return skipMessage("notifications — unread count increments/decrements correctly, idempotent");

    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(0);

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(1); // (43)

    const [notif] = await db.select().from(socialNotifications).where(eq(socialNotifications.recipientUserId, userA));
    await withRlsDb(userA, (tx) => markNotificationReadCore(tx, userA, notif.id));
    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(0); // (44)

    await withRlsDb(userA, (tx) => markNotificationReadCore(tx, userA, notif.id)); // (45) yineleme
    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(0);
  });

  it("(46/47) mark-all TEK sınırlı UPDATE'tir ve okunmamış sayacını sıfırlar", async () => {
    if (!dbAvailable) return skipMessage("notifications — mark-all is one bounded update, produces unread=0");

    await createDummyLikeNotifications(userA, userB, 8);
    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(8);

    const updateQueryCount = await countQueries(userA, (tx) => markAllNotificationsReadCore(tx, userA));
    expect(updateQueryCount).toBe(1); // (46)

    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(0); // (47)
  });

  it("(48) engellenen aktörün bildirimi listeden gizlendiği gibi okunmamış sayacından da tutarlı biçimde dışlanır", async () => {
    if (!dbAvailable) return skipMessage("notifications — blocked notification excluded from unread count too");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(1);

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));
    expect(await withRlsDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA))).toBe(0);
  });
});

describe("bildirimler — yaşam döngüsü", () => {
  it("(49) gönderi silme ilgili bildirimleri temizler", async () => {
    if (!dbAvailable) return skipMessage("lifecycle — post delete cleans post notifications");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "yorum"));
    expect(await db.select().from(socialNotifications).where(eq(socialNotifications.postId, post.id))).toHaveLength(2);

    await expect(withRlsDb(userA, (tx) => deletePostCore(tx, userA, post.id))).resolves.not.toThrow();

    expect(await db.select().from(socialNotifications).where(eq(socialNotifications.postId, post.id))).toHaveLength(0);
  });

  it("(50) yorum silme ilgili bildirimi temizler", async () => {
    if (!dbAvailable) return skipMessage("lifecycle — comment delete cleans comment notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    const comment = await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "yorum"));
    expect(await db.select().from(socialNotifications).where(eq(socialNotifications.commentId, comment.id))).toHaveLength(1);

    await withRlsDb(userB, (tx) => deleteCommentCore(tx, comment.id));
    expect(await db.select().from(socialNotifications).where(eq(socialNotifications.commentId, comment.id))).toHaveLength(0);
  });

  it("(51) kullanıcı silme yetim bildirim bırakmaz", async () => {
    if (!dbAvailable) return skipMessage("lifecycle — user delete leaves no orphan notifications");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    expect(await db.select().from(socialNotifications).where(eq(socialNotifications.actorUserId, userB))).toHaveLength(1);

    await deleteTestAuthUser(userB);

    expect(await db.select().from(socialNotifications).where(eq(socialNotifications.actorUserId, userB))).toHaveLength(0);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.id, post.id))).toHaveLength(1); // A'nın gönderisi etkilenmedi
  });
});
