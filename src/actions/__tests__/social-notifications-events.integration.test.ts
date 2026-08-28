import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialNotifications, socialPostComments, socialPostLikes } from "@/db/schema/legacy";
import {
  acceptFollowRequestCore,
  followOrRequestCore,
  rejectFollowRequestCore,
  unfollowOrCancelCore,
} from "@/application/social/relationships";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createManualPostCore } from "@/application/social/posts";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import { createCommentCore, deleteCommentCore } from "@/application/social/comments";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S5 §28 — LIKE (1-9) + COMMENT (10-15) + FOLLOW (16-22) bildirim
 * ÜRETİM testleri. `social_notifications` her zaman servis-rolüyle (`db`)
 * doğrudan sorgulanır — bunun nedeni RLS'i atlamak değil, testlerin
 * "gerçekte ne yazıldı"yı A'nın oturumundan BAĞIMSIZ doğrulamasıdır (A'nın
 * KENDİ okuma yolu ayrı dosyada, `social-notifications-read`, test edilir).
 */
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

async function notificationsFor(recipientId: string, type?: string) {
  const conditions = [eq(socialNotifications.recipientUserId, recipientId)];
  if (type) conditions.push(eq(socialNotifications.notificationType, type as never));
  return db.select().from(socialNotifications).where(and(...conditions));
}

describe("bildirimler — beğeni olayları", () => {
  it("(1-4) B, A'nın gönderisini beğenirse A bildirim alır (actor/recipient/postId doğru)", async () => {
    if (!dbAvailable) return skipMessage("notifications — like generates notification with correct fields");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));

    const notifs = await notificationsFor(userA, "post_liked");
    expect(notifs).toHaveLength(1);
    expect(notifs[0].actorUserId).toBe(userB); // (2)
    expect(notifs[0].recipientUserId).toBe(userA); // (3)
    expect(notifs[0].postId).toBe(post.id); // (4)
    expect(notifs[0].commentId).toBeNull();
  });

  it("(5) B kendi gönderisini beğenirse kendine bildirim ÜRETİLMEZ", async () => {
    if (!dbAvailable) return skipMessage("notifications — self-like produces no notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));

    expect(await notificationsFor(userB, "post_liked")).toHaveLength(0);
  });

  it("(6) yinelenen beğeni tek bir bildirim üretir", async () => {
    if (!dbAvailable) return skipMessage("notifications — duplicate like produces one notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));

    expect(await notificationsFor(userA, "post_liked")).toHaveLength(1);
  });

  it("(7/8) unlike bildirimi kaldırır; yeniden beğenme taze bir bildirim üretir", async () => {
    if (!dbAvailable) return skipMessage("notifications — unlike removes, re-like creates fresh notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    expect(await notificationsFor(userA, "post_liked")).toHaveLength(1);

    await withRlsDb(userB, (tx) => unlikePostCore(tx, userB, post.id));
    expect(await notificationsFor(userA, "post_liked")).toHaveLength(0); // (7)

    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    expect(await notificationsFor(userA, "post_liked")).toHaveLength(1); // (8)
  });

  it("(9) doğrudan Data API/RLS beğenisi de bildirim üretir (trigger, Server Action'a bağımlı değil)", async () => {
    if (!dbAvailable) return skipMessage("notifications — direct RLS-path like also triggers notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    // `likePostCore` ÇAĞRILMADAN, doğrudan INSERT — gerçek bir PostgREST/Data API isteğiyle AYNI RLS yolu.
    await withRlsDb(userB, (tx) => tx.insert(socialPostLikes).values({ postId: post.id, userId: userB }));

    expect(await notificationsFor(userA, "post_liked")).toHaveLength(1);
  });
});

describe("bildirimler — yorum olayları", () => {
  it("(10-12) B, A'nın gönderisine yorum yaparsa A bildirim alır (commentId/postId doğru)", async () => {
    if (!dbAvailable) return skipMessage("notifications — comment generates notification with correct fields");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    const comment = await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "güzel gönderi"));

    const notifs = await notificationsFor(userA, "post_commented");
    expect(notifs).toHaveLength(1);
    expect(notifs[0].actorUserId).toBe(userB);
    expect(notifs[0].commentId).toBe(comment.id); // (11)
    expect(notifs[0].postId).toBe(post.id); // (12)
  });

  it("(13) kendi gönderisine yorum yapmak kendine bildirim ÜRETMEZ", async () => {
    if (!dbAvailable) return skipMessage("notifications — self-comment produces no notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "kendi yorumum"));

    expect(await notificationsFor(userB, "post_commented")).toHaveLength(0);
  });

  it("(14) yorumu silmek bildirimi kaldırır (comment_id ON DELETE CASCADE)", async () => {
    if (!dbAvailable) return skipMessage("notifications — comment delete cascades notification removal");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    const comment = await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "yorum"));
    expect(await notificationsFor(userA, "post_commented")).toHaveLength(1);

    await withRlsDb(userB, (tx) => deleteCommentCore(tx, comment.id));
    expect(await notificationsFor(userA, "post_commented")).toHaveLength(0);
  });

  it("(15) doğrudan Data API/RLS yorumu da bildirim üretir", async () => {
    if (!dbAvailable) return skipMessage("notifications — direct RLS-path comment also triggers notification");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userB, (tx) => tx.insert(socialPostComments).values({ postId: post.id, userId: userB, body: "doğrudan yorum" }));

    expect(await notificationsFor(userA, "post_commented")).toHaveLength(1);
  });
});

describe("bildirimler — takip olayları", () => {
  it("(16/17) B, public A'yı takip ederse A 'follow' alır; takipten çıkma bayat bildirimi kaldırır", async () => {
    if (!dbAvailable) return skipMessage("notifications — public follow + unfollow cleanup");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    expect(await notificationsFor(userA, "follow")).toHaveLength(1); // (16)

    await withRlsDb(userB, (tx) => unfollowOrCancelCore(tx, userB, userA));
    expect(await notificationsFor(userA, "follow")).toHaveLength(0); // (17)
  });

  it("(18/19) B, gizli A'ya istek gönderirse A 'follow_request' alır; iptal bildirimi kaldırır", async () => {
    if (!dbAvailable) return skipMessage("notifications — private follow_request + cancel cleanup");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    expect(await notificationsFor(userA, "follow_request")).toHaveLength(1); // (18)

    await withRlsDb(userB, (tx) => unfollowOrCancelCore(tx, userB, userA));
    expect(await notificationsFor(userA, "follow_request")).toHaveLength(0); // (19)
  });

  it("(20) reddetme follow_request bildirimini kaldırır", async () => {
    if (!dbAvailable) return skipMessage("notifications — reject cleans up follow_request");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    expect(await notificationsFor(userA, "follow_request")).toHaveLength(1);

    await withRlsDb(userA, (tx) => rejectFollowRequestCore(tx, userA, userB));
    expect(await notificationsFor(userA, "follow_request")).toHaveLength(0);
  });

  it("(21/22) A kabul ederse B 'follow_accepted' alır; istek→kabul geçişi yinelenen bildirim üretmez", async () => {
    if (!dbAvailable) return skipMessage("notifications — accept produces follow_accepted, no duplicate transition");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    await withRlsDb(userA, (tx) => acceptFollowRequestCore(tx, userA, userB));

    const accepted = await notificationsFor(userB, "follow_accepted");
    expect(accepted).toHaveLength(1); // (21)
    expect(accepted[0].actorUserId).toBe(userA);
    expect(accepted[0].recipientUserId).toBe(userB);

    expect(await notificationsFor(userA, "follow_request")).toHaveLength(0); // (22) istek tüketildi, yinelenmedi
    expect(await notificationsFor(userA, "follow_accepted")).toHaveLength(0); // A'ya değil B'ye gider
  });
});
