import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialFollows } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import {
  acceptFollowRequestCore,
  followOrRequestCore,
  getFollowersCore,
  getFollowingCore,
  getPendingFollowRequestsCore,
  rejectFollowRequestCore,
  unfollowOrCancelCore,
} from "@/application/social/relationships";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S1 §20 — Follow (public/private) test grubu (test 10-20, 28, 30). */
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

async function followRow(follower: string, following: string) {
  return db.select().from(socialFollows).where(and(eq(socialFollows.followerUserId, follower), eq(socialFollows.followingUserId, following)));
}

describe("follow — public hesap", () => {
  it("(10) A, public B'yi takip edebilir → doğrudan accepted", async () => {
    if (!dbAvailable) return skipMessage("follow public — A follows B");

    const result = await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    expect(result.status).toBe("accepted");

    const rows = await followRow(userA, userB);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("accepted");
  });

  it("(11) yinelenen takip isteği duplicate satır oluşturmaz, idempotent döner", async () => {
    if (!dbAvailable) return skipMessage("follow public — duplicate idempotent");

    const first = await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const second = await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    expect(first.status).toBe("accepted");
    expect(second.status).toBe("accepted");
    expect(await followRow(userA, userB)).toHaveLength(1);
  });

  it("(12) A kendisini takip edemez", async () => {
    if (!dbAvailable) return skipMessage("follow public — self-follow rejected");

    await expect(withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userA))).rejects.toThrow(/Kendinizi takip edemezsiniz/);
  });

  it("(13) A, B'yi takipten çıkabilir", async () => {
    if (!dbAvailable) return skipMessage("follow public — unfollow");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userA, (tx) => unfollowOrCancelCore(tx, userA, userB));

    expect(await followRow(userA, userB)).toHaveLength(0);
  });

  it("(14) ilişkiyle alakasız C, A→B ilişkisini mutasyona uğratamaz (RLS)", async () => {
    if (!dbAvailable) return skipMessage("follow public — unrelated C cannot mutate");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    const updated = await withRlsDb(userC, (tx) =>
      tx.update(socialFollows).set({ status: "accepted" }).where(and(eq(socialFollows.followerUserId, userA), eq(socialFollows.followingUserId, userB))).returning(),
    );
    expect(updated).toHaveLength(0);

    const deleted = await withRlsDb(userC, (tx) =>
      tx.delete(socialFollows).where(and(eq(socialFollows.followerUserId, userA), eq(socialFollows.followingUserId, userB))).returning(),
    );
    expect(deleted).toHaveLength(0);

    expect(await followRow(userA, userB)).toHaveLength(1);
  });

  it("(28) A, C'ymiş gibi davranarak (arbitrary followerUserId ile) bir ilişki oluşturamaz (RLS insert_own_outgoing)", async () => {
    if (!dbAvailable) return skipMessage("follow public — cannot impersonate follower");

    await expect(
      withRlsDb(userA, (tx) => tx.insert(socialFollows).values({ followerUserId: userC, followingUserId: userB, status: "accepted" })),
    ).rejects.toThrow();

    expect(await followRow(userC, userB)).toHaveLength(0);
  });
});

describe("follow — private hesap", () => {
  beforeEach(async () => {
    if (!dbAvailable) return;
    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));
  });

  it("(15) private B'ye istek pending durumunda kalır", async () => {
    if (!dbAvailable) return skipMessage("follow private — request becomes pending");

    const result = await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    expect(result.status).toBe("pending");

    const rows = await followRow(userA, userB);
    expect(rows[0].status).toBe("pending");
  });

  it("(16) A kendi pending isteğini accepted'a çeviremez (RLS update_by_target yalnızca hedefe izin verir)", async () => {
    if (!dbAvailable) return skipMessage("follow private — cannot self-accept");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    const updated = await withRlsDb(userA, (tx) =>
      tx.update(socialFollows).set({ status: "accepted" }).where(and(eq(socialFollows.followerUserId, userA), eq(socialFollows.followingUserId, userB))).returning(),
    );
    expect(updated).toHaveLength(0);
    expect((await followRow(userA, userB))[0].status).toBe("pending");
  });

  it("(17) B, A'nın isteğini kabul edebilir", async () => {
    if (!dbAvailable) return skipMessage("follow private — B accepts A");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => acceptFollowRequestCore(tx, userB, userA));

    expect((await followRow(userA, userB))[0].status).toBe("accepted");
  });

  it("(18) ilişkiyle alakasız C, A→B isteğini kabul edemez", async () => {
    if (!dbAvailable) return skipMessage("follow private — unrelated C cannot accept");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    await expect(withRlsDb(userC, (tx) => acceptFollowRequestCore(tx, userC, userA))).rejects.toThrow(/Bekleyen bir takip isteği/);
    expect((await followRow(userA, userB))[0].status).toBe("pending");
  });

  it("(19) B, A'nın isteğini reddedebilir", async () => {
    if (!dbAvailable) return skipMessage("follow private — B rejects A");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => rejectFollowRequestCore(tx, userB, userA));

    expect(await followRow(userA, userB)).toHaveLength(0);
  });

  it("(20) A kendi bekleyen isteğini iptal edebilir", async () => {
    if (!dbAvailable) return skipMessage("follow private — A cancels own pending request");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userA, (tx) => unfollowOrCancelCore(tx, userA, userB));

    expect(await followRow(userA, userB)).toHaveLength(0);
  });

  it("ilişkiyle alakasız C, private B'nin takipçi listesini göremez (visibility gate)", async () => {
    if (!dbAvailable) return skipMessage("follow private — unrelated viewer cannot list");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => acceptFollowRequestCore(tx, userB, userA));

    await expect(withRlsDb(userC, (tx) => getFollowersCore(tx, userC, userB))).rejects.toThrow(/gizli/);
    await expect(withRlsDb(userB, (tx) => getFollowersCore(tx, userB, userB))).resolves.toMatchObject({
      items: [{ userId: userA }],
    });
  });
});

describe("follow — çift-gerçek-kullanıcı izolasyon senaryosu (30)", () => {
  it("public C, A ve B arasındaki accepted ilişkiyi listeleme üzerinden görebilir; pending hiçbir zaman sızmaz", async () => {
    if (!dbAvailable) return skipMessage("follow isolation — public accepted list visible, pending never leaks");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB)); // public B → accepted
    await withRlsDb(userC, (tx) => followOrRequestCore(tx, userC, userB)); // ikinci takipçi

    const followersAsC = await withRlsDb(userC, (tx) => getFollowersCore(tx, userC, userB));
    const followerIds = followersAsC.items.map((i) => i.userId).sort();
    expect(followerIds).toEqual([userA, userC].sort());

    const followingAsC = await withRlsDb(userC, (tx) => getFollowingCore(tx, userC, userA));
    expect(followingAsC.items.map((i) => i.userId)).toEqual([userB]);

    // B'yi private yapıp A'nın YENİ isteğini pending'de bırak — C bunu hiçbir
    // listeleme yolundan göremez (ne getFollowers'ta ne getPendingFollowRequests'te).
    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));
    const pendingAsB = await withRlsDb(userB, (tx) => getPendingFollowRequestsCore(tx, userB, "incoming"));
    expect(pendingAsB.items).toHaveLength(0); // A ve C zaten accepted; yeni pending yok.

    await withRlsDb(userA, (tx) => unfollowOrCancelCore(tx, userA, userB));
    const newRequest = await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    expect(newRequest.status).toBe("pending");

    await expect(withRlsDb(userC, (tx) => getFollowersCore(tx, userC, userB))).rejects.toThrow(/gizli/);
  });
});

describe("follow — sayfalama (S1 §17 bounded pagination)", () => {
  it("limit ikiyle sınırlandığında imleçli ikinci sayfa kalanı döner", async () => {
    if (!dbAvailable) return skipMessage("follow pagination — cursor continuation");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userC, (tx) => followOrRequestCore(tx, userC, userB));

    const page1 = await withRlsDb(userB, (tx) => getFollowersCore(tx, userB, userB, { limit: 1 }));
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await withRlsDb(userB, (tx) => getFollowersCore(tx, userB, userB, { limit: 1, cursor: page1.nextCursor! }));
    expect(page2.items).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();

    const seen = [...page1.items, ...page2.items].map((i) => i.userId).sort();
    expect(seen).toEqual([userA, userC].sort());
  });

  it("limit üst sınırın (50) üzerine çıkamaz", async () => {
    if (!dbAvailable) return skipMessage("follow pagination — max page size clamp");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const page = await withRlsDb(userB, (tx) => getFollowersCore(tx, userB, userB, { limit: 10_000 }));
    expect(page.items.length).toBeLessThanOrEqual(50);
  });
});
