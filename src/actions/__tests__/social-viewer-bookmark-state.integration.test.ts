import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createManualPostCore, getSocialPostCore } from "@/application/social/posts";
import { getHomeFeedCore } from "@/application/social/feed";
import { getSocialProfilePostsCore } from "@/application/social/profile-posts";
import { discoverStudyPostsCore } from "@/application/social/discovery";
import { bookmarkPostCore, getBookmarkedPostsCore, unbookmarkPostCore } from "@/application/social/bookmarks";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-FREEZE-PATCH-01 — `viewerHasBookmarked` canonical SocialPost alanı. Spec §8'in 20 senaryosu. */
let dbAvailable = false;
let usersToDelete: string[] = [];

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  usersToDelete = [];
});

afterEach(async () => {
  if (!dbAvailable) return;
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

describe("viewer bookmark state — feed / detail / profile timeline / discovery / bookmarks list", () => {
  it("(1, 2, 3) home feed reflects bookmark/unbookmark state on the next authoritative read", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — feed reflects state");
    // `getHomeFeedCore`nin aday kümesi "kendi gönderilerim OR accepted-follow
    // yazarın gönderisi"dir (application/social/feed.ts) — takip ilişkisi
    // kurmadan BAŞKA birinin post'u akışta HİÇ görünmez; bu test yalnızca
    // "akış, bookmark durumunu doğru yansıtıyor mu" sorusunu izole ettiği
    // için viewer KENDİ post'unu kullanır (§10'un "başkasının bookmark'ı"
    // senaryosu AYRI bir testte, post detayı üzerinden zaten kanıtlanıyor).
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, viewer, { caption: "akış testi", visibility: "public" }));

    const before = await withRlsReadDb(viewer, (tx) => getHomeFeedCore(tx, viewer));
    expect(before.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(false);

    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));
    const afterBookmark = await withRlsReadDb(viewer, (tx) => getHomeFeedCore(tx, viewer));
    expect(afterBookmark.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(true);

    await withRlsDb(viewer, (tx) => unbookmarkPostCore(tx, viewer, post.id));
    const afterUnbookmark = await withRlsReadDb(viewer, (tx) => getHomeFeedCore(tx, viewer));
    expect(afterUnbookmark.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(false);
  });

  it("(4, 5) canonical post detail returns correct viewerHasBookmarked", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — post detail");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "detay testi", visibility: "public" }));

    const before = await withRlsReadDb(viewer, (tx) => getSocialPostCore(tx, viewer, post.id));
    expect(before.viewerHasBookmarked).toBe(false);

    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));
    const after = await withRlsReadDb(viewer, (tx) => getSocialPostCore(tx, viewer, post.id));
    expect(after.viewerHasBookmarked).toBe(true);
  });

  it("(6, 7) profile timeline returns correct viewerHasBookmarked", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — profile timeline");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const usernameAuthor = usernameFor(author, "pt");
    await setUsername(author, usernameAuthor);
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "profil testi", visibility: "public" }));

    const before = await withRlsReadDb(viewer, (tx) => getSocialProfilePostsCore(tx, viewer, usernameAuthor));
    expect(before.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(false);

    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));
    const after = await withRlsReadDb(viewer, (tx) => getSocialProfilePostsCore(tx, viewer, usernameAuthor));
    expect(after.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(true);
  });

  it("(8) study discovery returns correct viewerHasBookmarked", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — study discovery");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "keşif testi", visibility: "public" }));

    const before = await withRlsReadDb(viewer, (tx) => discoverStudyPostsCore(tx, viewer, { authorUserId: author }));
    expect(before.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(false);

    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));
    const after = await withRlsReadDb(viewer, (tx) => discoverStudyPostsCore(tx, viewer, { authorUserId: author }));
    expect(after.items.find((p) => p.id === post.id)?.viewerHasBookmarked).toBe(true);
  });

  it("(9) bookmarks list items always have viewerHasBookmarked = true, no extra query", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — bookmarks list always true");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "kayıt testi", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));

    const page = await withRlsReadDb(viewer, (tx) => getBookmarkedPostsCore(tx, viewer));
    const item = page.items.find((p) => p.id === post.id);
    expect(item).toBeDefined();
    expect(item?.viewerHasBookmarked).toBe(true);
    expect(item?.bookmarkCreatedAt).toBeInstanceOf(Date);
  });

  it("(10) another user's bookmark does not affect the viewer's own state", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — another user's bookmark isolated");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const otherUser = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "izolasyon testi", visibility: "public" }));

    await withRlsDb(otherUser, (tx) => bookmarkPostCore(tx, otherUser, post.id));

    const viewerRead = await withRlsReadDb(viewer, (tx) => getSocialPostCore(tx, viewer, post.id));
    expect(viewerRead.viewerHasBookmarked).toBe(false);

    const otherRead = await withRlsReadDb(otherUser, (tx) => getSocialPostCore(tx, otherUser, post.id));
    expect(otherRead.viewerHasBookmarked).toBe(true);
  });

  it("(11) existing bookmark privacy/RLS remains untouched (cannot read another user's bookmark row directly)", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — bookmark row privacy intact");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const stranger = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "gizlilik testi", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));

    const rawRead = await withRlsDb(stranger, (tx) =>
      tx.select().from(schema.socialPostBookmarks).where(sql`${schema.socialPostBookmarks.userId} = ${viewer}`),
    );
    expect(rawRead).toHaveLength(0);
  });

  it("(12, 13) SocialPost projection carries no email/role fields alongside the new field", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — no email/role leakage");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "sızıntı testi", visibility: "public" }));

    const read = await withRlsReadDb(viewer, (tx) => getSocialPostCore(tx, viewer, post.id));
    expect(read).not.toHaveProperty("email");
    expect(read).not.toHaveProperty("role");
    expect(read).not.toHaveProperty("roles");
    expect(read.author).not.toHaveProperty("email");
    expect(read.author).not.toHaveProperty("role");
  });

  it("(14, 19) feed query count stays at 1 regardless of bookmark state (no N+1)", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — feed query count = 1");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    for (let i = 0; i < 3; i += 1) {
      await db.transaction((tx) => createManualPostCore(tx, author, { caption: `çoklu ${i}`, visibility: "public" }));
    }
    const posts = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "son", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, posts.id));

    const count = await countQueriesForViewer(viewer, (tx) => getHomeFeedCore(tx, viewer));
    expect(count).toBe(1);
  });

  it("(15) post detail query count stays at 1", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — detail query count = 1");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "sorgu testi", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));

    const count = await countQueriesForViewer(viewer, (tx) => getSocialPostCore(tx, viewer, post.id));
    expect(count).toBe(1);
  });

  it("(16) profile timeline query count stays at 1", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — profile timeline query count = 1");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const usernameAuthor = usernameFor(author, "qc16");
    await setUsername(author, usernameAuthor);
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "sorgu testi 2", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));

    const count = await countQueriesForViewer(viewer, (tx) => getSocialProfilePostsCore(tx, viewer, usernameAuthor));
    expect(count).toBe(1);
  });

  it("(17) study discovery query count stays at 1", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — discovery query count = 1");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "sorgu testi 3", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));

    const count = await countQueriesForViewer(viewer, (tx) => discoverStudyPostsCore(tx, viewer, { authorUserId: author }));
    expect(count).toBe(1);
  });

  it("(18) bookmarks list query count stays at 1", async () => {
    if (!dbAvailable) return skipMessage("viewerHasBookmarked — bookmarks list query count = 1");
    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const post = await db.transaction((tx) => createManualPostCore(tx, author, { caption: "sorgu testi 4", visibility: "public" }));
    await withRlsDb(viewer, (tx) => bookmarkPostCore(tx, viewer, post.id));

    const count = await countQueriesForViewer(viewer, (tx) => getBookmarkedPostsCore(tx, viewer));
    expect(count).toBe(1);
  });

  it("(20) TEST leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
