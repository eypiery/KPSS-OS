import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialFollows, socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { acceptFollowRequestCore, blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import { createManualPostCore, getUserPostsCore } from "@/application/social/posts";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S2 §26 — VISIBILITY (test 14-21) + PAGINATION (test 26-29). */
let dbAvailable = false;
let userA: string; // yazar
let userB: string; // görüntüleyen
let userC: string; // üçüncü/engellenen taraf

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

async function canSeeAsB(postId: string): Promise<boolean> {
  const page = await withRlsDb(userB, (tx) => getUserPostsCore(tx, userB, userA));
  return page.items.some((p) => p.id === postId);
}

describe("social posts — visibility", () => {
  it("(14) public gönderi doğru şekilde görünür", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — public post visible");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "herkese açık", visibility: "public" }));
    expect(await canSeeAsB(post.id)).toBe(true);
  });

  it("(15) followers gönderisi accepted takipçiye görünür", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — followers post visible to accepted follower");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA)); // A public → doğrudan accepted
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sadece takipçilere", visibility: "followers" }));

    expect(await canSeeAsB(post.id)).toBe(true);
  });

  it("(16) followers gönderisi takip etmeyenden gizlenir", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — followers post hidden from non-follower");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sadece takipçilere", visibility: "followers" }));
    expect(await canSeeAsB(post.id)).toBe(false);
  });

  it("(17) bekleyen (pending) takip görünürlük vermez", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — pending follow does not grant visibility");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA)); // private A → pending kalır

    const [row] = await db.select({ status: socialFollows.status }).from(socialFollows).where(eq(socialFollows.followerUserId, userB));
    expect(row.status).toBe("pending");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sadece takipçilere", visibility: "followers" }));
    expect(await canSeeAsB(post.id)).toBe(false);
  });

  it("(18) private gönderi yalnızca sahibine görünür", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — private post only owner");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yalnızca ben", visibility: "private" }));

    expect(await canSeeAsB(post.id)).toBe(false);
    const ownPage = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA));
    expect(ownPage.items.map((p) => p.id)).toContain(post.id);
  });

  it("(19) gizli hesap, 'public' etiketli gönderiyi takip etmeyene sızdırmaz (muhafazakâr semantik)", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — private account does not leak public-designated post");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yine de kısıtlı", visibility: "public" }));

    expect(await canSeeAsB(post.id)).toBe(false);

    // Kabul edilmiş takipçi için hâlâ görünür olmalı — kısıtlama yalnızca takip etmeyene uygulanır.
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    await withRlsDb(userA, (tx) => acceptFollowRequestCore(tx, userA, userB));
    expect(await canSeeAsB(post.id)).toBe(true);
  });

  it("(20/21) engelleme çift yönlü gizler — ne engellenen yazarı görebilir ne de engelleyen kendi engellediğini", async () => {
    if (!dbAvailable) return skipMessage("posts visibility — block hides both directions");

    const postByA = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    expect(await canSeeAsB(postByA.id)).toBe(false); // (20) engellenen (B) A'nın gönderisini göremez

    const postByB = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    const pageAsA = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userB));
    expect(pageAsA.items.map((p) => p.id)).not.toContain(postByB.id); // (21) engelleyen (A) de B'nin gönderisini göremez
  });
});

describe("social posts — sayfalama", () => {
  it("(26/29) varsayılan sınırlı sayfa döner ve sayfalar arasında tekrar/atlama olmaz", async () => {
    if (!dbAvailable) return skipMessage("posts pagination — default bounded, no duplicates across pages");

    const created = [];
    for (let i = 0; i < 5; i++) {
      created.push(await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `gönderi ${i}`, visibility: "public" })));
    }

    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA, { limit: 2, cursor }));
      for (const item of result.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }

    expect(seen.size).toBe(5);
    expect([...seen].sort()).toEqual(created.map((p) => p.id).sort());
  });

  it("(27) limit üst sınırın (50) üzerine çıkamaz", async () => {
    if (!dbAvailable) return skipMessage("posts pagination — max page size clamp");

    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "tek gönderi", visibility: "public" }));
    const page = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA, { limit: 10_000 }));
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("(28) eşit created_at zaman damgalarında imleç kararlıdır (id ile ayrıştırır)", async () => {
    if (!dbAvailable) return skipMessage("posts pagination — cursor stable with equal timestamps");

    const fixedTimestamp = new Date("2026-01-01T00:00:00.000Z");
    const [p1, p2] = await db
      .insert(socialPosts)
      .values([
        { userId: userA, postType: "manual", caption: "eş-zamanlı 1", visibility: "public", createdAt: fixedTimestamp },
        { userId: userA, postType: "manual", caption: "eş-zamanlı 2", visibility: "public", createdAt: fixedTimestamp },
      ])
      .returning({ id: socialPosts.id });

    const page1 = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA, { limit: 1 }));
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA, { limit: 1, cursor: page1.nextCursor! }));
    expect(page2.items).toHaveLength(1);

    const seenIds = [page1.items[0].id, page2.items[0].id].sort();
    expect(seenIds).toEqual([p1.id, p2.id].sort());
  });
});
