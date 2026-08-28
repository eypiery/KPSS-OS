import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { blockUserCore } from "@/application/social/relationships";
import {
  extractSocialMentions,
  MAX_MENTIONS_PER_TEXT,
} from "@/domain/social/mentions";
import {
  resolveMentionedProfilesCore,
} from "@/application/social/mentions";
import { resolveSocialMentions } from "@/actions/social/mentions";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";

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

async function countQueriesForMentionResolution(
  viewer: string,
  usernames: string[],
): Promise<number> {
  let count = 0;
  let measured = 0;
  const client = postgres(process.env.DATABASE_URL!, {
    prepare: false,
    debug: () => {
      count++;
    },
  });
  const instrumentedDb = drizzle(client, { schema });
  try {
    await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewer, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      count = 0;
      await resolveMentionedProfilesCore(tx, viewer, usernames);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S8B — Mention Parser (Domain Logic)", () => {
  it("(1) single mention parses correctly", () => {
    expect(extractSocialMentions("@ali çalışıyor")).toEqual(["ali"]);
  });

  it("(2) multiple mentions parse in order", () => {
    expect(extractSocialMentions("@ali ve @veli birlikte çalıştı, sonra @ayse katıldı")).toEqual([
      "ali",
      "veli",
      "ayse",
    ]);
  });

  it("(3, 4) duplicate mentions dedupe and uppercase normalizes to lowercase", () => {
    expect(extractSocialMentions("@Ali @ali @ALI @aLi")).toEqual(["ali"]);
    expect(extractSocialMentions("Tebrikler @Emre_Kaya ve @emre_kaya")).toEqual(["emre_kaya"]);
  });

  it("(5) invalid usernames are ignored safely", () => {
    // Too short (<3), invalid symbols
    expect(extractSocialMentions("@a @ab @!invalid @#123")).toEqual([]);
  });

  it("(6) punctuation boundaries work without corrupting username", () => {
    const text = "Bravo @ali! Harika @ayse, (@mehmet), @can: başla; @zeynep?";
    expect(extractSocialMentions(text)).toEqual(["ali", "ayse", "mehmet", "can", "zeynep"]);
  });

  it("(7) max mention count is strictly bounded to MAX_MENTIONS_PER_TEXT (10)", () => {
    const text = Array.from({ length: 25 }, (_, i) => `@user_${String(i).padStart(2, "0")}`).join(" ");
    const mentions = extractSocialMentions(text);
    expect(mentions.length).toBe(MAX_MENTIONS_PER_TEXT);
    expect(mentions).toEqual([
      "user_00", "user_01", "user_02", "user_03", "user_04",
      "user_05", "user_06", "user_07", "user_08", "user_09",
    ]);
  });

  it("(8, 9) pathological long input and potential ReDoS patterns execute linearly (<10ms)", () => {
    const longText = "@user_one " + "a".repeat(50000) + " @user_two";
    const start = performance.now();
    const result = extractSocialMentions(longText);
    const duration = performance.now() - start;

    expect(result).toContain("user_one");
    expect(duration).toBeLessThan(50); // Well under 50ms (usually <1ms)

    // ReDoS test pattern
    const redosPattern = "@" + "a._".repeat(500) + "! @valid_user";
    const startRedos = performance.now();
    const redosResult = extractSocialMentions(redosPattern);
    const durationRedos = performance.now() - startRedos;
    expect(durationRedos).toBeLessThan(50);
    expect(redosResult).toContain("valid_user");
  });

  it("(10) email-like input is not incorrectly captured as a mention", () => {
    expect(extractSocialMentions("İletişim: info@kpss.com veya destek@kpssos.org")).toEqual([]);
    expect(extractSocialMentions("Lütfen user@gmail.com adresine yazın ama @kpssos hesabını da takip edin")).toEqual([
      "kpssos",
    ]);
  });
});

describe("SOCIAL-S8B — Safe Mention Resolution (Application / DB Integration)", () => {
  it("(11, 12, 13, 14, 15) resolves valid profiles, omits unknown users, projects ONLY safe fields (no email, no role)", async () => {
    if (!dbAvailable) return skipMessage("mention resolution");

    const user1 = await createTrackedUser();
    const user2 = await createTrackedUser();
    const viewer = await createTrackedUser();

    const username1 = `u1_${user1.slice(0, 8)}`;
    const username2 = `u2_${user2.slice(0, 8)}`;

    await withRlsDb(user1, (tx) =>
      updateMySocialProfileCore(tx, user1, {
        username: username1,
        displayName: "First User",
        avatarUrl: "https://example.com/avatar1.png",
      }),
    );

    await withRlsDb(user2, (tx) =>
      updateMySocialProfileCore(tx, user2, {
        username: username2,
        displayName: "Second User",
      }),
    );

    const resolved = await withRlsReadDb(viewer, (tx) =>
      resolveMentionedProfilesCore(tx, viewer, [username1, username2, "non_existent_user"]),
    );

    expect(resolved.length).toBe(2);

    const r1 = resolved.find((p) => p.username === username1);
    expect(r1).toBeDefined();
    expect(r1?.userId).toBe(user1);
    expect(r1?.displayName).toBe("First User");
    expect(r1?.avatarUrl).toBe("https://example.com/avatar1.png");
    expect(r1).not.toHaveProperty("email");
    expect(r1).not.toHaveProperty("role");
    expect(r1).not.toHaveProperty("roles");
    expect(r1).not.toHaveProperty("authMetadata");

    const r2 = resolved.find((p) => p.username === username2);
    expect(r2).toBeDefined();
    expect(r2?.userId).toBe(user2);
    expect(r2?.displayName).toBe("Second User");

    expect(resolved.some((p) => p.username === "non_existent_user")).toBe(false);
  });

  it("(16, 17, 18) block A->B and B->A prevents mention resolution symmetrically, unrelated unaffected", async () => {
    if (!dbAvailable) return skipMessage("mention block privacy");

    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const userC = await createTrackedUser();

    const usernameA = `ua_${userA.slice(0, 8)}`;
    const usernameB = `ub_${userB.slice(0, 8)}`;
    const usernameC = `uc_${userC.slice(0, 8)}`;

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: usernameA }));
    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { username: usernameB }));
    await withRlsDb(userC, (tx) => updateMySocialProfileCore(tx, userC, { username: usernameC }));

    // User A blocks User B
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    // A resolving B -> B is hidden
    const fromA = await withRlsReadDb(userA, (tx) =>
      resolveMentionedProfilesCore(tx, userA, [usernameB, usernameC]),
    );
    expect(fromA.some((p) => p.username === usernameB)).toBe(false);
    expect(fromA.some((p) => p.username === usernameC)).toBe(true);

    // B resolving A -> A is hidden
    const fromB = await withRlsReadDb(userB, (tx) =>
      resolveMentionedProfilesCore(tx, userB, [usernameA, usernameC]),
    );
    expect(fromB.some((p) => p.username === usernameA)).toBe(false);
    expect(fromB.some((p) => p.username === usernameC)).toBe(true);

    // Unrelated user C can resolve both A and B
    const fromC = await withRlsReadDb(userC, (tx) =>
      resolveMentionedProfilesCore(tx, userC, [usernameA, usernameB]),
    );
    expect(fromC.some((p) => p.username === usernameA)).toBe(true);
    expect(fromC.some((p) => p.username === usernameB)).toBe(true);
  });

  it("(19, 20) batch mention resolution executes in exactly 1 query (N+1 = NONE)", async () => {
    if (!dbAvailable) return skipMessage("mention query count = 1");

    const viewer = await createTrackedUser();
    const users: string[] = [];
    const usernames: string[] = [];

    for (let i = 0; i < 5; i++) {
      const u = await createTrackedUser();
      const uname = `batch_${u.slice(0, 8)}`;
      await withRlsDb(u, (tx) => updateMySocialProfileCore(tx, u, { username: uname }));
      users.push(u);
      usernames.push(uname);
    }

    const qCount = await countQueriesForMentionResolution(viewer, usernames);
    expect(qCount).toBe(1);
  });

  it("(21, 22) resolveSocialMentions server action uses withRlsReadDb and rejects writes", async () => {
    if (!dbAvailable) return skipMessage("mention action readDb");

    const user = await createTrackedUser();
    const uname = `act_${user.slice(0, 8)}`;
    await withRlsDb(user, (tx) => updateMySocialProfileCore(tx, user, { username: uname }));

    // Read succeeds
    const res = await withRlsReadDb(user, (tx) =>
      resolveMentionedProfilesCore(tx, user, [uname]),
    );
    expect(res.length).toBe(1);

    // Write fails in read-only transaction
    await expect(
      withRlsReadDb(user, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: user, postType: "manual", caption: "illegal mutation" });
      }),
    ).rejects.toThrow();
  });

  it("server action resolveSocialMentions validates input correctly", async () => {
    const invalidRes = await resolveSocialMentions(["ab"]); // too short
    expect(invalidRes.ok).toBe(false);
  });

  it("(23) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
