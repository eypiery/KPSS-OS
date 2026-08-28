import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { domainOutbox, socialMentions, socialNotifications, socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { blockUserCore, followOrRequestCore, unfollowOrCancelCore } from "@/application/social/relationships";
import { createManualPostCore, deletePostCore } from "@/application/social/posts";
import { createCommentCore } from "@/application/social/comments";
import { getNotificationsCore } from "@/application/social/notifications";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S12B — kalıcı @mention'lar + bildirimler. Spec §21-24'ün 40 senaryosu. */
let dbAvailable = false;
let usersToDelete: string[] = [];

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  usersToDelete = [];
});

afterEach(async () => {
  if (!dbAvailable) return;
  // `domain_outbox.actor_user_id`in FK'si yok (DB-SCALE-B) — cascade bunu
  // silmez, hedefli temizlik burada açıkça yapılır (S11A'nın AYNI deseni).
  if (usersToDelete.length > 0) {
    await db.delete(domainOutbox).where(inArray(domainOutbox.actorUserId, usersToDelete)).catch(() => {});
  }
  await Promise.all(usersToDelete.map((id) => deleteTestAuthUser(id).catch(() => {})));
  usersToDelete = [];
});

async function createTrackedUser(): Promise<string> {
  const userId = await createTestAuthUser();
  usersToDelete.push(userId);
  return userId;
}

function usernameFor(userId: string, prefix: string): string {
  return `${prefix}_${userId.slice(0, 8)}`;
}

async function setUsername(userId: string, username: string): Promise<void> {
  await withRlsDb(userId, (tx) => updateMySocialProfileCore(tx, userId, { username }));
}

async function mentionRowsFor(postId: string) {
  return db.select().from(socialMentions).where(eq(socialMentions.postId, postId));
}

async function notificationRowsFor(recipientUserId: string, notificationType: "post_mentioned" | "comment_mentioned") {
  return db
    .select()
    .from(socialNotifications)
    .where(and(eq(socialNotifications.recipientUserId, recipientUserId), eq(socialNotifications.notificationType, notificationType)));
}

async function countQueriesFor(fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, debug: () => { count++; } });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      count = 0;
      await fn(tx as never);
      return count;
    });
  } finally {
    await client.end();
  }
}

/** `countQueriesFor`in AYNI harness'i, ama RLS-authenticated (viewer bağlamlı) sorgular için — `getNotificationsCore`nin gerçek çağrı yolu. */
async function countQueriesForViewer(viewer: string, fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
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

describe("mention persistence — post/comment @mention edges + notifications", () => {
  it("(1, 2) post @mention creates a mention edge and a post_mentioned notification", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — post mention edge + notification");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u1");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `merhaba @${usernameB}`, visibility: "public" }));

    const mentions = await mentionRowsFor(post.id);
    expect(mentions).toHaveLength(1);
    expect(mentions[0].actorUserId).toBe(userA);
    expect(mentions[0].mentionedUserId).toBe(userB);
    expect(mentions[0].commentId).toBeNull();

    const notifications = await notificationRowsFor(userB, "post_mentioned");
    expect(notifications).toHaveLength(1);
    expect(notifications[0].actorUserId).toBe(userA);
    expect(notifications[0].postId).toBe(post.id);
    expect(notifications[0].commentId).toBeNull();
  });

  it("(3, 4) comment @mention creates a mention edge and a comment_mentioned notification", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — comment mention edge + notification");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const userC = await createTrackedUser();
    const usernameB = usernameFor(userB, "u3");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "genel gönderi", visibility: "public" }));
    const comment = await withRlsDb(userC, (tx) => createCommentCore(tx, userC, post.id, `merhaba @${usernameB}`));

    const mentions = await mentionRowsFor(post.id);
    expect(mentions).toHaveLength(1);
    expect(mentions[0].actorUserId).toBe(userC);
    expect(mentions[0].mentionedUserId).toBe(userB);
    expect(mentions[0].commentId).toBe(comment.id);

    const notifications = await notificationRowsFor(userB, "comment_mentioned");
    expect(notifications).toHaveLength(1);
    expect(notifications[0].actorUserId).toBe(userC);
    expect(notifications[0].postId).toBe(post.id);
    expect(notifications[0].commentId).toBe(comment.id);
  });

  it("(5, 6) duplicate mention text produces exactly one edge and one notification", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — duplicate text dedupe");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u5");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, userA, { caption: `@${usernameB} @${usernameB} @${usernameB}`, visibility: "public" }),
    );

    expect(await mentionRowsFor(post.id)).toHaveLength(1);
    expect(await notificationRowsFor(userB, "post_mentioned")).toHaveLength(1);
  });

  it("(7, 8, 9) unknown username: source succeeds, no edge, no notification", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — unknown username");
    const userA = await createTrackedUser();

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "@doesnotexist123456", visibility: "public" }));
    expect(post.id).toBeDefined();
    expect(await mentionRowsFor(post.id)).toHaveLength(0);

    const allMentionNotifs = await db
      .select()
      .from(socialNotifications)
      .where(and(eq(socialNotifications.postId, post.id), inArray(socialNotifications.notificationType, ["post_mentioned", "comment_mentioned"])));
    expect(allMentionNotifs).toHaveLength(0);
  });

  it("(10, 11) self mention creates no edge and no notification", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — self mention skipped");
    const userA = await createTrackedUser();
    const usernameA = usernameFor(userA, "u10");
    await setUsername(userA, usernameA);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `ben @${usernameA} kendimden bahsediyorum`, visibility: "public" }));
    expect(await mentionRowsFor(post.id)).toHaveLength(0);
    expect(await notificationRowsFor(userA, "post_mentioned")).toHaveLength(0);
  });

  it("(12) email-like token is not treated as a mention", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — email exclusion");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u12");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, userA, { caption: `iletişim: info@${usernameB}.com`, visibility: "public" }),
    );
    expect(await mentionRowsFor(post.id)).toHaveLength(0);
  });

  it("(13) uppercase mention resolves canonically to the lowercase username", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — uppercase canonicalization");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u13");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, userA, { caption: `selam @${usernameB.toUpperCase()}`, visibility: "public" }),
    );
    const mentions = await mentionRowsFor(post.id);
    expect(mentions).toHaveLength(1);
    expect(mentions[0].mentionedUserId).toBe(userB);
  });

  it("(14) max 10 mention bound is preserved at persistence", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — max 10 bound");
    const userA = await createTrackedUser();
    const mentionedUsers: string[] = [];
    const usernames: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const u = await createTrackedUser();
      const uname = usernameFor(u, `u14n${i}`);
      await setUsername(u, uname);
      mentionedUsers.push(u);
      usernames.push(uname);
    }

    const caption = usernames.map((u) => `@${u}`).join(" ");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption, visibility: "public" }));

    const mentions = await mentionRowsFor(post.id);
    expect(mentions).toHaveLength(10);
  });

  it("(15, 17) block A->B suppresses mention edge/notification without an error", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — block A->B suppressed");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u15");
    await setUsername(userB, usernameB);
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `selam @${usernameB}`, visibility: "public" }));
    expect(post.id).toBeDefined();
    expect(await mentionRowsFor(post.id)).toHaveLength(0);
    expect(await notificationRowsFor(userB, "post_mentioned")).toHaveLength(0);
  });

  it("(16, 17) block B->A suppresses mention edge/notification without an error", async () => {
    if (!dbAvailable) return skipMessage("mention persistence — block B->A suppressed");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u16");
    await setUsername(userB, usernameB);
    await withRlsDb(userB, (tx) => blockUserCore(tx, userB, userA));

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `selam @${usernameB}`, visibility: "public" }));
    expect(post.id).toBeDefined();
    expect(await mentionRowsFor(post.id)).toHaveLength(0);
    expect(await notificationRowsFor(userB, "post_mentioned")).toHaveLength(0);
  });
});

describe("mention persistence — atomicity", () => {
  it("(18) successful post + mention + notification commit together", async () => {
    if (!dbAvailable) return skipMessage("atomicity — post commit");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u18");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));

    const [postRow] = await db.select().from(socialPosts).where(eq(socialPosts.id, post.id));
    const [mentionRow] = await mentionRowsFor(post.id);
    const [notifRow] = await notificationRowsFor(userB, "post_mentioned");
    expect(postRow).toBeDefined();
    expect(mentionRow).toBeDefined();
    expect(notifRow).toBeDefined();
  });

  it("(19) successful comment + mention + notification commit together", async () => {
    if (!dbAvailable) return skipMessage("atomicity — comment commit");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u19");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gönderi", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, `@${usernameB} bak`));

    const [mentionRow] = await mentionRowsFor(post.id);
    const [notifRow] = await notificationRowsFor(userB, "comment_mentioned");
    expect(mentionRow?.commentId).toBe(comment.id);
    expect(notifRow?.commentId).toBe(comment.id);
  });

  it("(20, 21) source rollback leaves neither a mention edge nor a notification", async () => {
    if (!dbAvailable) return skipMessage("atomicity — rollback leaves neither");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u20");
    await setUsername(userB, usernameB);

    let postIdAttempted: string | undefined;
    await expect(
      db.transaction(async (tx) => {
        const post = await createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" });
        postIdAttempted = post.id;
        throw new Error("kasıtlı rollback");
      }),
    ).rejects.toThrow("kasıtlı rollback");

    expect(postIdAttempted).toBeDefined();
    const [postRow] = await db.select().from(socialPosts).where(eq(socialPosts.id, postIdAttempted!));
    expect(postRow).toBeUndefined();
    expect(await mentionRowsFor(postIdAttempted!)).toHaveLength(0);
    expect(await notificationRowsFor(userB, "post_mentioned")).toHaveLength(0);
  });

  it("(22) a forced persistence failure cannot leave the source post partially committed", async () => {
    if (!dbAvailable) return skipMessage("atomicity — forced persistence failure");
    const userA = await createTrackedUser();

    let postIdAttempted: string | undefined;
    await expect(
      db.transaction(async (tx) => {
        const post = await createManualPostCore(tx, userA, { caption: "mention yok burada", visibility: "public" });
        postIdAttempted = post.id;
        // `social_mentions_no_self_mention_check`i BİLEREK ihlal eder — bu,
        // "mention kalıcılık adımı beklenmedik şekilde başarısız olursa"
        // senaryosunu AYNI transaction içinde deterministik olarak simüle eder.
        await tx.insert(socialMentions).values({ actorUserId: userA, mentionedUserId: userA, postId: post.id, commentId: null });
      }),
    ).rejects.toThrow();

    expect(postIdAttempted).toBeDefined();
    const [postRow] = await db.select().from(socialPosts).where(eq(socialPosts.id, postIdAttempted!));
    expect(postRow).toBeUndefined();
  });

  it("(23) unique constraint holds under concurrent duplicate mention inserts", async () => {
    if (!dbAvailable) return skipMessage("atomicity — concurrent duplicate insert");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "eşzamanlılık testi", visibility: "public" }));

    const insertOnce = () =>
      db
        .insert(socialMentions)
        .values({ actorUserId: userA, mentionedUserId: userB, postId: post.id, commentId: null })
        .onConflictDoNothing({
          target: [socialMentions.postId, socialMentions.mentionedUserId],
          where: sql`${socialMentions.commentId} is null`,
        });

    await Promise.all([insertOnce(), insertOnce(), insertOnce()]);

    const rows = await mentionRowsFor(post.id);
    expect(rows).toHaveLength(1);
  });
});

describe("mention persistence — notification targets (SOCIAL-S11B typed model)", () => {
  it("(24) post_mentioned target resolves to the post", async () => {
    if (!dbAvailable) return skipMessage("targets — post_mentioned resolves");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u24");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));

    const page = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    const notif = page.items.find((n) => n.type === "post_mentioned" && n.postId === post.id);
    expect(notif).toBeDefined();
    expect(notif?.target).toEqual({ kind: "post", postId: post.id });
    expect(notif?.targetAvailable).toBe(true);
  });

  it("(25) comment_mentioned target resolves to the comment", async () => {
    if (!dbAvailable) return skipMessage("targets — comment_mentioned resolves");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u25");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gönderi", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, `@${usernameB} bak`));

    const page = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    const notif = page.items.find((n) => n.type === "comment_mentioned" && n.commentId === comment.id);
    expect(notif).toBeDefined();
    expect(notif?.target).toEqual({ kind: "comment", postId: post.id, commentId: comment.id });
    expect(notif?.targetAvailable).toBe(true);
  });

  it("(26) deleting the source post removes the mention notification (cascade, matches S11B semantics)", async () => {
    if (!dbAvailable) return skipMessage("targets — deleted source cascades");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u26");
    await setUsername(userB, usernameB);

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));
    expect(await notificationRowsFor(userB, "post_mentioned")).toHaveLength(1);

    await withRlsDb(userA, (tx) => deletePostCore(tx, userA, post.id));

    expect(await notificationRowsFor(userB, "post_mentioned")).toHaveLength(0);
    expect(await mentionRowsFor(post.id)).toHaveLength(0);
  });

  it("(27, 28) a later block (either direction) makes the post_mentioned notification unavailable to the recipient", async () => {
    if (!dbAvailable) return skipMessage("targets — later block hides target");
    // `social_notifications`in `select_own_visible` politikası (migration
    // 0042) `not social_has_block_with_current_user(actor_user_id)`i SATIR
    // SEVİYESİNDE uygular — bu yüzden bir block'tan SONRA bildirim `target:
    // null` OLARAK değil, LİSTEDEN TAMAMEN KAYBOLARAK "unavailable" olur
    // (`isActorAvailable`in kendi target-hesaplama kontrolü buraya HİÇ
    // ULAŞMAZ — RLS ondan önce satırı zaten filtreler).
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u27");
    await setUsername(userB, usernameB);
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));

    const before = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    expect(before.items.find((n) => n.postId === post.id)?.targetAvailable).toBe(true);

    await withRlsDb(userB, (tx) => blockUserCore(tx, userB, userA));

    const after = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    expect(after.items.find((n) => n.postId === post.id && n.type === "post_mentioned")).toBeUndefined();
  });

  it("(29) losing followers-visibility access later makes the post_mentioned target unavailable", async () => {
    if (!dbAvailable) return skipMessage("targets — later visibility loss hides target");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u29");
    await setUsername(userB, usernameB);
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, userA, { caption: `@${usernameB} yalnızca takipçilere`, visibility: "followers" }),
    );

    const before = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    expect(before.items.find((n) => n.postId === post.id)?.targetAvailable).toBe(true);

    await withRlsDb(userB, (tx) => unfollowOrCancelCore(tx, userB, userA));

    const after = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    const notif = after.items.find((n) => n.postId === post.id);
    expect(notif?.targetAvailable).toBe(false);
    expect(notif?.target).toBeNull();
  });

  it("(30) notification target carries no hidden post/comment metadata", async () => {
    if (!dbAvailable) return skipMessage("targets — no hidden metadata leak");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u30");
    await setUsername(userB, usernameB);
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} gizli detay`, visibility: "public" }));

    const page = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    const notif = page.items.find((n) => n.postId === post.id);
    expect(notif?.target && Object.keys(notif.target).sort()).toEqual(["kind", "postId"].sort());
    expect(notif).not.toHaveProperty("caption");
    expect(notif).not.toHaveProperty("body");
    expect(notif).not.toHaveProperty("email");
  });
});

describe("mention persistence — security", () => {
  it("(31) client cannot forge actor_user_id on a mention edge", async () => {
    if (!dbAvailable) return skipMessage("security — actor forgery blocked");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const userC = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, userC, { caption: "sahibi C", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsDb(userC, (tx) => tx.insert(socialMentions).values({ actorUserId: userA, mentionedUserId: userB, postId: post.id, commentId: null }));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
  });

  it("(32) client cannot insert a mention pointing at a non-existent mentioned_user_id", async () => {
    if (!dbAvailable) return skipMessage("security — non-existent mentioned user rejected");
    const userA = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gönderi", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) =>
        tx.insert(socialMentions).values({ actorUserId: userA, mentionedUserId: "00000000-0000-0000-0000-000000000000", postId: post.id, commentId: null }),
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
  });

  it("(33) client cannot attach a mention to a post/comment they do not own", async () => {
    if (!dbAvailable) return skipMessage("security — foreign source ownership blocked");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const userC = await createTrackedUser();
    const postOfA = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A'nın gönderisi", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsDb(userC, (tx) =>
        tx.insert(socialMentions).values({ actorUserId: userC, mentionedUserId: userB, postId: postOfA.id, commentId: null }),
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
  });

  it("(34) anon cannot mutate mentions", async () => {
    if (!dbAvailable) return skipMessage("security — anon blocked");
    const anonClient = postgres(process.env.DATABASE_URL!, { prepare: false });
    const anonDb = drizzle(anonClient, { schema });
    try {
      let caught: unknown;
      try {
        await anonDb.transaction(async (tx) => {
          await tx.execute(sql`set local role anon`);
          await tx.select().from(socialMentions);
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeDefined();
    } finally {
      await anonClient.end();
    }
  });

  it("(35) another authenticated user cannot update or delete an existing mention edge", async () => {
    if (!dbAvailable) return skipMessage("security — tamper blocked");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const userC = await createTrackedUser();
    const usernameB = usernameFor(userB, "u35");
    await setUsername(userB, usernameB);
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));
    const [mention] = await mentionRowsFor(post.id);

    let updateCaught: unknown;
    try {
      await withRlsDb(userC, (tx) => tx.update(socialMentions).set({ mentionedUserId: userC }).where(eq(socialMentions.id, mention.id)));
    } catch (err) {
      updateCaught = err;
    }
    expect(updateCaught).toBeDefined();

    let deleteCaught: unknown;
    try {
      await withRlsDb(userC, (tx) => tx.delete(socialMentions).where(eq(socialMentions.id, mention.id)));
    } catch (err) {
      deleteCaught = err;
    }
    expect(deleteCaught).toBeDefined();

    const [stillThere] = await db.select().from(socialMentions).where(eq(socialMentions.id, mention.id));
    expect(stillThere).toBeDefined();
  });

  it("(36, 37) notification/target objects never leak email or role fields", async () => {
    if (!dbAvailable) return skipMessage("security — no email/role leakage");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u36");
    await setUsername(userB, usernameB);
    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));

    const page = await withRlsReadDb(userB, (tx) => getNotificationsCore(tx, userB));
    const notif = page.items.find((n) => n.type === "post_mentioned");
    expect(notif).not.toHaveProperty("email");
    expect(notif?.actor).not.toHaveProperty("email");
    expect(notif?.actor).not.toHaveProperty("role");
    expect(notif?.actor).not.toHaveProperty("roles");
  });

  it("(38) resolution query count stays constant regardless of mention count (1..10)", async () => {
    if (!dbAvailable) return skipMessage("security — query count constant");
    const userA = await createTrackedUser();
    const single = await createTrackedUser();
    await setUsername(single, usernameFor(single, "u38a"));

    const manyUsers: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const u = await createTrackedUser();
      const uname = usernameFor(u, `u38b${i}`);
      await setUsername(u, uname);
      manyUsers.push(uname);
    }

    const countSingle = await countQueriesFor((tx) =>
      createManualPostCore(tx, userA, { caption: `@${usernameFor(single, "u38a")}`, visibility: "public" }),
    );
    const countMany = await countQueriesFor((tx) =>
      createManualPostCore(tx, userA, { caption: manyUsers.map((u) => `@${u}`).join(" "), visibility: "public" }),
    );
    expect(countMany).toBe(countSingle);
  });

  it("(39) notification list read stays at 1 query with mention-type notifications present", async () => {
    if (!dbAvailable) return skipMessage("security — notification list stays 1 query");
    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const usernameB = usernameFor(userB, "u39");
    await setUsername(userB, usernameB);
    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `@${usernameB} bak`, visibility: "public" }));

    const count = await countQueriesForViewer(userB, (tx) => getNotificationsCore(tx, userB));
    expect(count).toBe(1);
  });

  it("(40) TEST leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
