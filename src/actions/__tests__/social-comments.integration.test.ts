import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPostComments, socialPosts } from "@/db/schema/legacy";
import { blockUserCore } from "@/application/social/relationships";
import { createManualPostCore } from "@/application/social/posts";
import { createCommentCore, deleteCommentCore, getPostCommentsCore } from "@/application/social/comments";
import { causeChainIncludes } from "@/application/safe-error";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S4 §26 — COMMENTS (test 15-28) + forged user_id (37) + direct update rejected (39). */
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

async function commentCount(postId: string): Promise<number> {
  const rows = await db.select().from(socialPostComments).where(eq(socialPostComments.postId, postId));
  return rows.length;
}

async function counterValue(postId: string): Promise<number> {
  const [row] = await db.select({ commentsCount: socialPosts.commentsCount }).from(socialPosts).where(eq(socialPosts.id, postId));
  return row.commentsCount;
}

/** `social-likes.integration.test.ts`teki AYNI gerekçe — kısmi başarı bile izlenip temizlenmeli. */
async function createDisposableUsers(count: number): Promise<string[]> {
  const results = await Promise.allSettled(Array.from({ length: count }, () => createTestAuthUser()));
  return results.filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled").map((r) => r.value);
}

/** S3'ün AYNI tekniği — ayrı, `debug` kancalı bir bağlantı, kalıcı log YOK. */
async function countQueriesForComments(postId: string): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, debug: () => { count++; } });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: userA, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      count = 0;
      await getPostCommentsCore(tx, postId);
      return count;
    });
  } finally {
    await client.end();
  }
}

describe("comments — temel davranış", () => {
  it("(15) görünür bir gönderiye yorum yapılabilir", async () => {
    if (!dbAvailable) return skipMessage("comments — visible post can be commented");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "Harika bir gönderi!"));

    expect(comment.body).toBe("Harika bir gönderi!");
    expect(comment.author.userId).toBe(userA);
    expect(await commentCount(post.id)).toBe(1);
    expect(await counterValue(post.id)).toBe(1);
  });

  it("(16) gizli bir gönderiye yorum yapılamaz", async () => {
    if (!dbAvailable) return skipMessage("comments — hidden post cannot be commented");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "gizli", visibility: "private" }));
    await expect(withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "merhaba"))).rejects.toThrow(/yorum yapılamıyor/);
    expect(await commentCount(post.id)).toBe(0);
  });

  it("(17) boş gövde reddedilir", async () => {
    if (!dbAvailable) return skipMessage("comments — empty body rejected");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await expect(withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "   "))).rejects.toThrow(/1-500 karakter/);
  });

  it("(18) 500 karakterden uzun gövde reddedilir", async () => {
    if (!dbAvailable) return skipMessage("comments — over 500 chars rejected");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await expect(withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "a".repeat(501)))).rejects.toThrow(/1-500 karakter/);
  });

  it("(19) yorum sahibi kendi yorumunu silebilir", async () => {
    if (!dbAvailable) return skipMessage("comments — comment author can delete own comment");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "merhaba"));

    await withRlsDb(userA, (tx) => deleteCommentCore(tx, comment.id));
    expect(await commentCount(post.id)).toBe(0);
    expect(await counterValue(post.id)).toBe(0);
  });

  it("(20) ilgisiz kullanıcı silemez", async () => {
    if (!dbAvailable) return skipMessage("comments — unrelated user cannot delete");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "merhaba"));

    await expect(withRlsDb(userC, (tx) => deleteCommentCore(tx, comment.id))).rejects.toThrow(/Yorum bulunamadı/);
    expect(await commentCount(post.id)).toBe(1);
  });

  it("(21) gönderi sahibi kendi gönderisindeki yorumu silebilir (V1 moderasyon kuralı)", async () => {
    if (!dbAvailable) return skipMessage("comments — post owner can delete comment (moderation)");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "istenmeyen yorum"));

    await withRlsDb(userB, (tx) => deleteCommentCore(tx, comment.id));
    expect(await commentCount(post.id)).toBe(0);
  });

  it("(22) engelleme yeni yorumu engeller", async () => {
    if (!dbAvailable) return skipMessage("comments — block prevents new comment");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    await expect(withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "merhaba"))).rejects.toThrow(/yorum yapılamıyor/);
  });

  it("(23) engellenen yorum yazarı görüntüleyenden gizlenir", async () => {
    if (!dbAvailable) return skipMessage("comments — blocked comment author hidden from viewer");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "B'nin yorumu"));
    await withRlsDb(userC, (tx) => createCommentCore(tx, userC, post.id, "C'nin yorumu"));

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const page = await withRlsDb(userA, (tx) => getPostCommentsCore(tx, post.id));
    const authorIds = page.items.map((c) => c.author.userId);
    expect(authorIds).not.toContain(userB);
    expect(authorIds).toContain(userC);
  });

  it("(37) sahte yorumcu user_id doğrudan INSERT ile reddedilir", async () => {
    if (!dbAvailable) return skipMessage("comments — forged comment user_id rejected");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));

    await expect(
      withRlsDb(userA, (tx) => tx.insert(socialPostComments).values({ postId: post.id, userId: userC, body: "sahte" })),
    ).rejects.toThrow();
    expect(await commentCount(post.id)).toBe(0);
  });

  it("(39) authenticated bir yorumu doğrudan güncelleyemez", async () => {
    if (!dbAvailable) return skipMessage("comments — direct comment update rejected");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const comment = await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "orijinal"));

    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) => tx.update(socialPostComments).set({ body: "değiştirildi" }).where(eq(socialPostComments.id, comment.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught, "yorum UPDATE'i reddedilmeliydi").toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });
});

describe("comments — sayfalama", () => {
  it("(24/25) sayfalama sınırlı, imleçli sayfalar tekrar üretmez", async () => {
    if (!dbAvailable) return skipMessage("comments — pagination bounded, no duplicates");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const created = [];
    for (let i = 0; i < 5; i++) {
      created.push(await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, `yorum ${i}`)));
    }

    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await withRlsDb(userA, (tx) => getPostCommentsCore(tx, post.id, { limit: 2, cursor }));
      for (const item of result.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }

    expect(seen.size).toBe(5);
    expect([...seen].sort()).toEqual(created.map((c) => c.id).sort());
  });

  it("limit 50'nin üzerine çıkamaz", async () => {
    if (!dbAvailable) return skipMessage("comments — max page size clamp");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "tek yorum"));

    const page = await withRlsDb(userA, (tx) => getPostCommentsCore(tx, post.id, { limit: 10_000 }));
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("(26) yazar profili N+1 olmadan yüklenir — birden çok yorum, AYNI sorgu sayısı", async () => {
    if (!dbAvailable) return skipMessage("comments — author profile loaded without N+1");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "B'nin yorumu"));

    const countWithOne = await countQueriesForComments(post.id);

    const commenters = await createDisposableUsers(6);
    try {
      expect(commenters.length).toBe(6);
      for (const [i, commenter] of commenters.entries()) {
        await withRlsDb(commenter, (tx) => createCommentCore(tx, commenter, post.id, `ek yorum ${i}`));
      }
      const countWithSeven = await countQueriesForComments(post.id);

      expect(countWithOne).toBe(1); // tek SELECT — yazar profili JOIN'li, per-yorum ayrı sorgu YOK
      expect(countWithSeven).toBe(countWithOne);
    } finally {
      await Promise.all(commenters.map((id) => deleteTestAuthUser(id).catch(() => {})));
    }

    const page = await withRlsDb(userA, (tx) => getPostCommentsCore(tx, post.id));
    expect(page.items.some((c) => c.author.userId === userB)).toBe(true);
    expect(page.items[0].author).not.toHaveProperty("email");
  });
});

describe("comments — eşzamanlılık", () => {
  it("(27) eşzamanlı yorum eklemeleri sayaçla tam eşleşir", async () => {
    if (!dbAvailable) return skipMessage("comments — concurrent inserts counter exact");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const commenters = await createDisposableUsers(6);

    try {
      expect(commenters.length).toBe(6);
      await Promise.all(
        commenters.map((commenter, i) => withRlsDb(commenter, (tx) => createCommentCore(tx, commenter, post.id, `yorum ${i}`))),
      );

      const rowCount = await commentCount(post.id);
      expect(rowCount).toBe(commenters.length);
      expect(await counterValue(post.id)).toBe(rowCount);
    } finally {
      await Promise.all(commenters.map((id) => deleteTestAuthUser(id).catch(() => {})));
    }
  });

  it("(28) eşzamanlı silmeler sayaçla tam eşleşir, negatif olmaz", async () => {
    if (!dbAvailable) return skipMessage("comments — concurrent deletes counter exact");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const commenters = await createDisposableUsers(5);

    try {
      expect(commenters.length).toBe(5);
      const comments = await Promise.all(
        commenters.map((commenter, i) => withRlsDb(commenter, (tx) => createCommentCore(tx, commenter, post.id, `yorum ${i}`))),
      );
      expect(await counterValue(post.id)).toBe(commenters.length);

      await Promise.all(
        comments.map((c, i) => withRlsDb(commenters[i], (tx) => deleteCommentCore(tx, c.id))),
      );

      expect(await commentCount(post.id)).toBe(0);
      const finalCount = await counterValue(post.id);
      expect(finalCount).toBe(0);
      expect(finalCount).toBeGreaterThanOrEqual(0);
    } finally {
      await Promise.all(commenters.map((id) => deleteTestAuthUser(id).catch(() => {})));
    }
  });
});
