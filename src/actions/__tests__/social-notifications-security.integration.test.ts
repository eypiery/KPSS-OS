import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialNotifications } from "@/db/schema/legacy";
import { blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import { createManualPostCore } from "@/application/social/posts";
import { likePostCore } from "@/application/social/likes";
import { getNotificationsCore, markNotificationReadCore } from "@/application/social/notifications";
import { causeChainIncludes } from "@/application/safe-error";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S5 §28 — SECURITY (23-32) + BLOCK (33-35). */
let dbAvailable = false;
let userA: string;
let userB: string;
let userC: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

describe("bildirimler — güvenlik", () => {
  it("(23) istemci doğrudan bir bildirim INSERT edemez", async () => {
    if (!dbAvailable) return skipMessage("notifications — client cannot directly insert notification");

    await expect(
      withRlsDb(userA, (tx) =>
        tx.insert(socialNotifications).values({ recipientUserId: userA, actorUserId: userB, notificationType: "follow" }),
      ),
    ).rejects.toThrow();
  });

  it("(24) kullanıcı başka bir alıcının bildirimlerini okuyamaz", async () => {
    if (!dbAvailable) return skipMessage("notifications — cannot read another recipient's notifications");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA)); // A 'follow' bildirimi alır
    const page = await withRlsDb(userC, (tx) => getNotificationsCore(tx, userC));
    expect(page.items).toHaveLength(0);

    const rawRead = await withRlsDb(userC, (tx) => tx.select().from(socialNotifications).where(eq(socialNotifications.recipientUserId, userA)));
    expect(rawRead).toHaveLength(0);
  });

  it("(25/26/27/30) authenticated actor/recipient/type/created_at güncelleyemez — yalnızca read_at yazılabilir", async () => {
    if (!dbAvailable) return skipMessage("notifications — only read_at is writable");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const [notif] = await db.select().from(socialNotifications).where(eq(socialNotifications.recipientUserId, userA));

    for (const patch of [
      { actorUserId: userC },
      { recipientUserId: userC },
      { notificationType: "post_liked" as const },
      { createdAt: new Date("2020-01-01") },
    ]) {
      let caught: unknown;
      try {
        await withRlsDb(userA, (tx) => tx.update(socialNotifications).set(patch).where(eq(socialNotifications.id, notif.id)));
      } catch (err) {
        caught = err;
      }
      expect(caught, `${Object.keys(patch)[0]} güncellemesi reddedilmeliydi`).toBeDefined();
      expect(causeChainIncludes(caught, "permission denied")).toBe(true);
    }

    const [unchanged] = await db.select().from(socialNotifications).where(eq(socialNotifications.id, notif.id));
    expect(unchanged.actorUserId).toBe(userB);
    expect(unchanged.recipientUserId).toBe(userA);
    expect(unchanged.notificationType).toBe("follow");
  });

  it("(28) kullanıcı kendi bildirimini okundu işaretleyebilir", async () => {
    if (!dbAvailable) return skipMessage("notifications — user may mark own notification read");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const [notif] = await db.select().from(socialNotifications).where(eq(socialNotifications.recipientUserId, userA));

    await withRlsDb(userA, (tx) => markNotificationReadCore(tx, userA, notif.id));

    const [updated] = await db.select().from(socialNotifications).where(eq(socialNotifications.id, notif.id));
    expect(updated.readAt).not.toBeNull();
  });

  it("(29) kullanıcı başkasının bildirimini okundu işaretleyemez", async () => {
    if (!dbAvailable) return skipMessage("notifications — user cannot mark another user's notification read");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const [notif] = await db.select().from(socialNotifications).where(eq(socialNotifications.recipientUserId, userA));

    await withRlsDb(userC, (tx) => markNotificationReadCore(tx, userC, notif.id)); // idempotent no-op, hata yok

    const [unchanged] = await db.select().from(socialNotifications).where(eq(socialNotifications.id, notif.id));
    expect(unchanged.readAt).toBeNull();
  });

  it("(31) anon bildirimleri okuyamaz", async () => {
    if (!dbAvailable) return skipMessage("notifications — anon cannot read notifications");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    // `select_own_visible` politikası `TO authenticated` kapsamlıdır — `anon`
    // rolü için HİÇBİR politika eşleşmez, bu yüzden sonuç bir "permission
    // denied" hatası DEĞİL (tablo-seviyeli SELECT grant'ı Supabase'in
    // varsayılanıyla zaten var), RLS'in tüm satırları filtrelediği BOŞ bir
    // sonuç kümesidir — güvenlik açısından eşdeğer (veri sızmaz), yalnızca
    // farklı bir mekanizmayla.
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql`set local role anon`);
      return tx.execute(sql`select * from social_notifications`);
    });
    expect(rows).toHaveLength(0);
  });

  it("(32) anon bildirim trigger fonksiyonlarını çalıştıramaz", async () => {
    if (!dbAvailable) return skipMessage("notifications — anon cannot execute trigger functions");

    for (const fn of [
      "trg_social_follows_notify_insert",
      "trg_social_follows_notify_accept",
      "trg_social_follows_notify_delete",
      "trg_social_post_likes_notify_insert",
      "trg_social_post_likes_notify_delete",
      "trg_social_post_comments_notify_insert",
    ]) {
      let caught: unknown;
      try {
        await db.transaction(async (tx) => {
          await tx.execute(sql`set local role anon`);
          return tx.execute(sql.raw(`select public.${fn}()`));
        });
      } catch (err) {
        caught = err;
      }
      expect(caught, `${fn} anon tarafından çalıştırılabilmemeliydi`).toBeDefined();
    }
  });
});

describe("bildirimler — engelleme", () => {
  it("(33) engellenen aktörün bildirimi gizlenir", async () => {
    if (!dbAvailable) return skipMessage("notifications — blocked actor notification hidden");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    expect((await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA))).items).toHaveLength(1);

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));
    expect((await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA))).items).toHaveLength(0);
  });

  it("(34) ters yönlü engelleme de bildirimi gizler (B, A'yı engellese bile)", async () => {
    if (!dbAvailable) return skipMessage("notifications — opposite-direction block also hides notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));

    await withRlsDb(userB, (tx) => blockUserCore(tx, userB, userA));
    expect((await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA))).items).toHaveLength(0);
  });

  it("(35) ilgisiz aktörün bildirimi engellemeden etkilenmeden görünür kalır", async () => {
    if (!dbAvailable) return skipMessage("notifications — unrelated actor notification remains visible");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    await withRlsDb(userC, (tx) => likePostCore(tx, userC, post.id));

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const page = await withRlsDb(userA, (tx) => getNotificationsCore(tx, userA));
    const actorIds = page.items.map((n) => n.actor.userId);
    expect(actorIds).not.toContain(userB);
    expect(actorIds).toContain(userC);
  });
});
