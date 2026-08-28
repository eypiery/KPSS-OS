import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialPostLikes, socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import { createManualPostCore } from "@/application/social/posts";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import { causeChainIncludes } from "@/application/safe-error";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S4 §26 — LIKE (test 1-14) + forged user_id (36) + direct counter
 * mutation rejected (38). Görünürlük her yerde `insert_own_like`nın RLS-
 * transitive `social_posts` alt sorgusuna bırakılır — burada AYRICA
 * uygulanmaz (§4).
 */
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

async function likeCount(postId: string): Promise<number> {
  const rows = await db.select().from(socialPostLikes).where(eq(socialPostLikes.postId, postId));
  return rows.length;
}

async function counterValue(postId: string): Promise<number> {
  const [row] = await db.select({ likesCount: socialPosts.likesCount }).from(socialPosts).where(eq(socialPosts.id, postId));
  return row.likesCount;
}

/**
 * Toplu oluşturma kısmen başarısız olsa bile BAŞARILI olanları döner —
 * `Promise.all` kullanılsaydı bir tekil red, önceden oluşturulmuş TEST
 * kullanıcılarının hiç izlenmemesine (ve temizlenmemesine) yol açardı;
 * bu tam olarak ampirik olarak görülen bir leftover kaynağıydı.
 */
async function createDisposableUsers(count: number): Promise<string[]> {
  const results = await Promise.allSettled(Array.from({ length: count }, () => createTestAuthUser()));
  return results.filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled").map((r) => r.value);
}

describe("likes — temel davranış", () => {
  it("(1) görünür bir gönderi beğenilebilir", async () => {
    if (!dbAvailable) return skipMessage("likes — visible post can be liked");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));

    expect(await likeCount(post.id)).toBe(1);
    expect(await counterValue(post.id)).toBe(1);
  });

  it("(2) gizli bir gönderi beğenilemez", async () => {
    if (!dbAvailable) return skipMessage("likes — hidden post cannot be liked");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "gizli", visibility: "private" }));
    await expect(withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id))).rejects.toThrow(/beğenilemiyor/);

    expect(await likeCount(post.id)).toBe(0);
  });

  it("(3) kendi gönderisi beğenilebilir", async () => {
    if (!dbAvailable) return skipMessage("likes — own post can be liked");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "private" }));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));

    expect(await likeCount(post.id)).toBe(1);
  });

  it("(4) yinelenen beğeni idempotent — tek satır, sayaç bir kez artar", async () => {
    if (!dbAvailable) return skipMessage("likes — duplicate like idempotent");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));

    expect(await likeCount(post.id)).toBe(1);
    expect(await counterValue(post.id)).toBe(1);
  });

  it("(5) unlike çalışır", async () => {
    if (!dbAvailable) return skipMessage("likes — unlike works");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));
    await withRlsDb(userA, (tx) => unlikePostCore(tx, userA, post.id));

    expect(await likeCount(post.id)).toBe(0);
    expect(await counterValue(post.id)).toBe(0);
  });

  it("(6) yinelenen unlike idempotent", async () => {
    if (!dbAvailable) return skipMessage("likes — repeated unlike idempotent");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));
    await withRlsDb(userA, (tx) => unlikePostCore(tx, userA, post.id));
    await withRlsDb(userA, (tx) => unlikePostCore(tx, userA, post.id));

    expect(await likeCount(post.id)).toBe(0);
    expect(await counterValue(post.id)).toBe(0);
  });

  it("(7) ilgisiz kullanıcı başkasının beğenisini silemez", async () => {
    if (!dbAvailable) return skipMessage("likes — unrelated user cannot delete another like");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));

    const rawDelete = await withRlsDb(userC, (tx) =>
      tx.delete(socialPostLikes).where(and(eq(socialPostLikes.postId, post.id), eq(socialPostLikes.userId, userA))).returning(),
    );
    expect(rawDelete).toHaveLength(0);
    expect(await likeCount(post.id)).toBe(1);
  });

  it("(8) bekleyen (pending) ilişki, gizli hesabın followers gönderisini beğenmeye izin vermez", async () => {
    if (!dbAvailable) return skipMessage("likes — pending relationship cannot like hidden followers post");

    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB)); // pending kalır
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "takipçilere", visibility: "followers" }));

    await expect(withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id))).rejects.toThrow(/beğenilemiyor/);
    expect(await likeCount(post.id)).toBe(0);
  });

  it("(9) engelleme yeni beğeniyi engeller", async () => {
    if (!dbAvailable) return skipMessage("likes — block prevents new like");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    await expect(withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id))).rejects.toThrow(/beğenilemiyor/);
    expect(await likeCount(post.id)).toBe(0);
  });

  it("(36) sahte liker user_id doğrudan INSERT ile reddedilir", async () => {
    if (!dbAvailable) return skipMessage("likes — forged liker user_id rejected");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));

    await expect(
      withRlsDb(userA, (tx) => tx.insert(socialPostLikes).values({ postId: post.id, userId: userC })),
    ).rejects.toThrow();
    expect(await likeCount(post.id)).toBe(0);
  });

  it("(11/38) authenticated likes_count'u doğrudan güncelleyemez", async () => {
    if (!dbAvailable) return skipMessage("likes — direct counter/like-row update rejected");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsDb(userA, (tx) => tx.update(socialPosts).set({ likesCount: 999 }).where(eq(socialPosts.id, post.id)));
    } catch (err) {
      caught = err;
    }
    expect(caught, "likes_count UPDATE'i reddedilmeliydi").toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
    expect(await counterValue(post.id)).toBe(0);
  });
});

describe("likes — eşzamanlılık", () => {
  it("(12) aynı kullanıcının eşzamanlı yinelenen beğenileri tek satır/sayaç=1 üretir", async () => {
    if (!dbAvailable) return skipMessage("likes — same-user concurrent likes produce count=1");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));

    await Promise.allSettled(
      Array.from({ length: 6 }, () => withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id))),
    );

    expect(await likeCount(post.id)).toBe(1);
    expect(await counterValue(post.id)).toBe(1);
  });

  it("(13) çoklu kullanıcı eşzamanlı beğenileri tam olarak satır sayısıyla eşleşir", async () => {
    if (!dbAvailable) return skipMessage("likes — multi-user concurrent likes exactly match row count");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const likers = await createDisposableUsers(6);

    try {
      expect(likers.length).toBe(6);
      await Promise.all(likers.map((liker) => withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id))));

      const rowCount = await likeCount(post.id);
      expect(rowCount).toBe(likers.length);
      expect(await counterValue(post.id)).toBe(rowCount);
    } finally {
      await Promise.all(likers.map((id) => deleteTestAuthUser(id).catch(() => {})));
    }
  });

  it("(14) eşzamanlı unlike'lar asla negatif sayaç üretmez", async () => {
    if (!dbAvailable) return skipMessage("likes — concurrent unlikes never produce negative count");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const likers = await createDisposableUsers(5);

    try {
      expect(likers.length).toBe(5);
      for (const liker of likers) {
        await withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id));
      }
      expect(await counterValue(post.id)).toBe(likers.length);

      await Promise.all(likers.map((liker) => withRlsDb(liker, (tx) => unlikePostCore(tx, liker, post.id))));

      expect(await likeCount(post.id)).toBe(0);
      const finalCount = await counterValue(post.id);
      expect(finalCount).toBe(0);
      expect(finalCount).toBeGreaterThanOrEqual(0);
    } finally {
      await Promise.all(likers.map((id) => deleteTestAuthUser(id).catch(() => {})));
    }
  });
});
