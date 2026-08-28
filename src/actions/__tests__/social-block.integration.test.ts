import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialBlocks, socialFollows } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { blockUserCore, followOrRequestCore, unblockUserCore } from "@/application/social/relationships";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S1 §20 — Block test grubu (test 21-26). */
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

async function blockRow(blocker: string, blocked: string) {
  return db.select().from(socialBlocks).where(and(eq(socialBlocks.blockerUserId, blocker), eq(socialBlocks.blockedUserId, blocked)));
}

describe("block", () => {
  it("(21) A, B'yi engelleyebilir", async () => {
    if (!dbAvailable) return skipMessage("block — A blocks B");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));
    expect(await blockRow(userA, userB)).toHaveLength(1);
  });

  it("(22) engelleme mevcut A↔B takiplerini (her iki yön, accepted) kaldırır", async () => {
    if (!dbAvailable) return skipMessage("block — removes existing accepted follows both directions");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const rows = await db
      .select()
      .from(socialFollows)
      .where(
        and(
          eq(socialFollows.followerUserId, userA),
          eq(socialFollows.followingUserId, userB),
        ),
      );
    expect(rows).toHaveLength(0);
    const reverse = await db
      .select()
      .from(socialFollows)
      .where(and(eq(socialFollows.followerUserId, userB), eq(socialFollows.followingUserId, userA)));
    expect(reverse).toHaveLength(0);
  });

  it("(23) engelleme her iki yöndeki bekleyen istekleri de kaldırır", async () => {
    if (!dbAvailable) return skipMessage("block — removes pending requests both directions");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB)); // pending A→B
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA)); // pending B→A

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const all = await db
      .select()
      .from(socialFollows)
      .where(
        and(
          eq(socialFollows.followerUserId, userA),
          eq(socialFollows.followingUserId, userB),
        ),
      );
    expect(all).toHaveLength(0);
    const reverse = await db.select().from(socialFollows).where(and(eq(socialFollows.followerUserId, userB), eq(socialFollows.followingUserId, userA)));
    expect(reverse).toHaveLength(0);
  });

  it("(24) engellenen çift birbirini takip edemez/isteyemez (her iki yönde de reddedilir)", async () => {
    if (!dbAvailable) return skipMessage("block — blocked pair cannot follow/request");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    // Blocker (A) yönü — app-katmanı önden kontrol eder, açık/bilgilendirici mesaj.
    await expect(withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB))).rejects.toThrow(/engellediniz/);

    // Engellenen (B) yönü — B, A'nın onu engellediğini RLS üzerinden GÖREMEZ
    // (bkz. block.ts dosya-üstü yorumu); guard trigger'ı yine de reddeder,
    // ama mesaj kasıtlı olarak jeneriktir (bilgi sızdırmaz).
    await expect(withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA))).rejects.toThrow(/şu anda gerçekleştirilemiyor/);

    expect(await db.select().from(socialFollows).where(and(eq(socialFollows.followerUserId, userA), eq(socialFollows.followingUserId, userB)))).toHaveLength(0);
    expect(await db.select().from(socialFollows).where(and(eq(socialFollows.followerUserId, userB), eq(socialFollows.followingUserId, userA)))).toHaveLength(0);
  });

  it("(25) B, A'nın koyduğu engeli kaldıramaz; hatta B bu satırı RLS üzerinden hiç göremez", async () => {
    if (!dbAvailable) return skipMessage("block — B cannot remove A's block");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const seenByB = await withRlsDb(userB, (tx) => tx.select().from(socialBlocks).where(eq(socialBlocks.blockerUserId, userA)));
    expect(seenByB).toHaveLength(0);

    const deletedByB = await withRlsDb(userB, (tx) =>
      tx.delete(socialBlocks).where(and(eq(socialBlocks.blockerUserId, userA), eq(socialBlocks.blockedUserId, userB))).returning(),
    );
    expect(deletedByB).toHaveLength(0);

    await withRlsDb(userB, (tx) => unblockUserCore(tx, userB, userA)); // B kendi (var olmayan) blocker satırını hedefler — no-op.
    expect(await blockRow(userA, userB)).toHaveLength(1);
  });

  it("(26) A, B'yi engellemekten vazgeçebilir (unblock)", async () => {
    if (!dbAvailable) return skipMessage("block — A can unblock B");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));
    await withRlsDb(userA, (tx) => unblockUserCore(tx, userA, userB));

    expect(await blockRow(userA, userB)).toHaveLength(0);

    // Engel kalktıktan sonra takip tekrar mümkün olmalı (guard trigger artık eşleşmez).
    const result = await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    expect(result.status).toBe("accepted");
  });
});
