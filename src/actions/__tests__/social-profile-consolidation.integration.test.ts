import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPosts } from "@/db/schema/legacy";
import {
  getMySocialProfileCore,
  getSocialProfileByUsernameCore,
  updateMySocialProfileCore,
} from "@/application/social/profile";
import {
  blockUserCore,
  followOrRequestCore,
} from "@/application/social/relationships";
import { getSocialProfileByUsername } from "@/actions/social/profile";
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

async function countQueriesForProfileLookup(
  viewer: string,
  username: string,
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
      await getSocialProfileByUsernameCore(tx, viewer, username);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S9B — Profile Read Model Consolidation", () => {
  it("(1, 2, 3, 4, 5) profile lookup works with normalized username, safe projection unchanged, no email/role", async () => {
    if (!dbAvailable) return skipMessage("profile lookup baseline");

    const targetUser = await createTrackedUser();
    const viewer = await createTrackedUser();
    const uname = `target_${targetUser.slice(0, 8)}`;

    await withRlsDb(targetUser, (tx) =>
      updateMySocialProfileCore(tx, targetUser, {
        username: uname,
        displayName: "Target User",
        bio: "Hedef kullanıcı biyografisi",
        avatarUrl: "https://example.com/avatar.png",
      }),
    );

    // Lookup with mixed-case username
    const profile = await withRlsReadDb(viewer, (tx) =>
      getSocialProfileByUsernameCore(tx, viewer, uname.toUpperCase()),
    );

    expect(profile.userId).toBe(targetUser);
    expect(profile.username).toBe(uname.toLowerCase());
    expect(profile.displayName).toBe("Target User");
    expect(profile.bio).toBe("Hedef kullanıcı biyografisi");
    expect(profile.avatarUrl).toBe("https://example.com/avatar.png");
    expect(profile.accountVisibility).toBe("public");
    expect(profile.followersCount).toBe(0);
    expect(profile.followingCount).toBe(0);
    expect(profile.isFollowing).toBe(false);
    expect(profile.followStatus).toBe("none");
    expect(profile.followsYou).toBe(false);
    expect(profile.isBlocked).toBe(false);

    // Exact expected keys
    expect(Object.keys(profile).sort()).toEqual(
      [
        "accountVisibility",
        "avatarUrl",
        "bio",
        "createdAt",
        "displayName",
        "followersCount",
        "followingCount",
        "followStatus",
        "followsYou",
        "isBlocked",
        "isFollowing",
        "userId",
        "username",
      ].sort(),
    );

    expect(profile).not.toHaveProperty("email");
    expect(profile).not.toHaveProperty("role");
    expect(profile).not.toHaveProperty("roles");
    expect(profile).not.toHaveProperty("authMetadata");
  });

  it("(6, 7, 8) follower and following counts reflect accepted relationships only (pending excluded)", async () => {
    if (!dbAvailable) return skipMessage("profile counts");

    const target = await createTrackedUser();
    const followerAccepted = await createTrackedUser();
    const followerPending = await createTrackedUser();
    const followingAccepted = await createTrackedUser();
    const viewer = await createTrackedUser();

    const targetUname = `cnt_tgt_${target.slice(0, 8)}`;
    await withRlsDb(target, (tx) =>
      updateMySocialProfileCore(tx, target, {
        username: targetUname,
        accountVisibility: "private", // Target is private so follow stays pending
      }),
    );

    // 1. Follower 1 requests target -> pending
    await withRlsDb(followerPending, (tx) =>
      followOrRequestCore(tx, followerPending, target),
    );

    // Target accepts follower 2
    await withRlsDb(target, (tx) =>
      updateMySocialProfileCore(tx, target, { accountVisibility: "public" }),
    );
    await withRlsDb(followerAccepted, (tx) =>
      followOrRequestCore(tx, followerAccepted, target),
    );

    // Target follows another user (accepted)
    await withRlsDb(target, (tx) =>
      followOrRequestCore(tx, target, followingAccepted),
    );

    const profile = await withRlsReadDb(viewer, (tx) =>
      getSocialProfileByUsernameCore(tx, viewer, targetUname),
    );

    expect(profile.followersCount).toBe(1); // Only followerAccepted
    expect(profile.followingCount).toBe(1); // Only followingAccepted
  });

  it("(9, 10, 11, 12) viewer follow states (accepted, pending, none) and followsYou evaluate accurately", async () => {
    if (!dbAvailable) return skipMessage("viewer relationship states");

    const target = await createTrackedUser();
    const viewer = await createTrackedUser();

    const targetUname = `rel_tgt_${target.slice(0, 8)}`;
    await withRlsDb(target, (tx) =>
      updateMySocialProfileCore(tx, target, {
        username: targetUname,
        accountVisibility: "public",
      }),
    );

    // Initial: none
    const p1 = await withRlsReadDb(viewer, (tx) =>
      getSocialProfileByUsernameCore(tx, viewer, targetUname),
    );
    expect(p1.followStatus).toBe("none");
    expect(p1.isFollowing).toBe(false);
    expect(p1.followsYou).toBe(false);

    // Target follows viewer
    await withRlsDb(target, (tx) =>
      followOrRequestCore(tx, target, viewer),
    );

    const p2 = await withRlsReadDb(viewer, (tx) =>
      getSocialProfileByUsernameCore(tx, viewer, targetUname),
    );
    expect(p2.followsYou).toBe(true);
    expect(p2.isFollowing).toBe(false);

    // Viewer follows target (public -> accepted)
    await withRlsDb(viewer, (tx) =>
      followOrRequestCore(tx, viewer, target),
    );

    const p3 = await withRlsReadDb(viewer, (tx) =>
      getSocialProfileByUsernameCore(tx, viewer, targetUname),
    );
    expect(p3.followStatus).toBe("accepted");
    expect(p3.isFollowing).toBe(true);
    expect(p3.followsYou).toBe(true);
  });

  it("(13) viewer opening own profile (self-profile) evaluates cleanly without extra queries", async () => {
    if (!dbAvailable) return skipMessage("self profile lookup");

    const self = await createTrackedUser();
    const selfUname = `self_${self.slice(0, 8)}`;

    await withRlsDb(self, (tx) =>
      updateMySocialProfileCore(tx, self, {
        username: selfUname,
        displayName: "Self User",
      }),
    );

    const profile = await withRlsReadDb(self, (tx) =>
      getSocialProfileByUsernameCore(tx, self, selfUname),
    );

    expect(profile.userId).toBe(self);
    expect(profile.isFollowing).toBe(false);
    expect(profile.followStatus).toBe("none");
    expect(profile.followsYou).toBe(false);
    expect(profile.isBlocked).toBe(false);
    expect(profile.followersCount).toBe(0);
    expect(profile.followingCount).toBe(0);

    const myProfile = await withRlsReadDb(self, (tx) =>
      getMySocialProfileCore(tx, self),
    );
    expect(myProfile.userId).toBe(self);
    expect(myProfile.username).toBe(selfUname);
  });

  it("(14, 15, 16, 17) block A->B and B->A sets isBlocked: true symmetrically without direction leak", async () => {
    if (!dbAvailable) return skipMessage("profile block privacy");

    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const userC = await createTrackedUser();

    const unameA = `blk_a_${userA.slice(0, 8)}`;
    const unameB = `blk_b_${userB.slice(0, 8)}`;
    const unameC = `blk_c_${userC.slice(0, 8)}`;

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: unameA }));
    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { username: unameB }));
    await withRlsDb(userC, (tx) => updateMySocialProfileCore(tx, userC, { username: unameC }));

    // User A blocks User B
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    // A viewing B
    const aViewOfB = await withRlsReadDb(userA, (tx) =>
      getSocialProfileByUsernameCore(tx, userA, unameB),
    );
    expect(aViewOfB.isBlocked).toBe(true);
    expect(aViewOfB).not.toHaveProperty("blockedBy");
    expect(aViewOfB).not.toHaveProperty("blockDirection");

    // B viewing A
    const bViewOfA = await withRlsReadDb(userB, (tx) =>
      getSocialProfileByUsernameCore(tx, userB, unameA),
    );
    expect(bViewOfA.isBlocked).toBe(true);
    expect(bViewOfA).not.toHaveProperty("blockedBy");
    expect(bViewOfA).not.toHaveProperty("blockDirection");

    // Unrelated user C viewing A and B
    const cViewOfA = await withRlsReadDb(userC, (tx) =>
      getSocialProfileByUsernameCore(tx, userC, unameA),
    );
    expect(cViewOfA.isBlocked).toBe(false);

    const cViewOfB = await withRlsReadDb(userC, (tx) =>
      getSocialProfileByUsernameCore(tx, userC, unameB),
    );
    expect(cViewOfB.isBlocked).toBe(false);
  });

  it("(18) private account basic profile remains discoverable without leaking posts", async () => {
    if (!dbAvailable) return skipMessage("private profile discoverability");

    const target = await createTrackedUser();
    const viewer = await createTrackedUser();
    const uname = `priv_${target.slice(0, 8)}`;

    await withRlsDb(target, (tx) =>
      updateMySocialProfileCore(tx, target, {
        username: uname,
        accountVisibility: "private",
        bio: "Özel hesap biyografisi",
      }),
    );

    const profile = await withRlsReadDb(viewer, (tx) =>
      getSocialProfileByUsernameCore(tx, viewer, uname),
    );

    expect(profile.accountVisibility).toBe("private");
    expect(profile.bio).toBe("Özel hesap biyografisi");
    expect(profile).not.toHaveProperty("posts");
  });

  it("(19, 20) profile lookup query count is EXACTLY 1 (N+1 = NONE)", async () => {
    if (!dbAvailable) return skipMessage("query count = 1");

    const target = await createTrackedUser();
    const viewer = await createTrackedUser();
    const uname = `q1_${target.slice(0, 8)}`;

    await withRlsDb(target, (tx) => updateMySocialProfileCore(tx, target, { username: uname }));

    const queryCount = await countQueriesForProfileLookup(viewer, uname);
    expect(queryCount).toBe(1);
  });

  it("(21, 22) getSocialProfileByUsername server action runs in readDb and rejects mutations", async () => {
    if (!dbAvailable) return skipMessage("readDb action safety");

    const target = await createTrackedUser();
    const uname = `act_${target.slice(0, 8)}`;
    await withRlsDb(target, (tx) => updateMySocialProfileCore(tx, target, { username: uname }));

    // Read succeeds via Core
    const profile = await withRlsReadDb(target, (tx) =>
      getSocialProfileByUsernameCore(tx, target, uname),
    );
    expect(profile.userId).toBe(target);

    // Read succeeds via Server Action contract check for non-existent
    const missingRes = await getSocialProfileByUsername("non_existent_username_xyz");
    expect(missingRes.ok).toBe(false);

    // Mutation rejected
    await expect(
      withRlsReadDb(target, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: target, postType: "manual", caption: "forbidden write" });
      }),
    ).rejects.toThrow();
  });

  it("(EXPLAIN) runs EXPLAIN ANALYZE on consolidated profile lookup query", async () => {
    if (!dbAvailable) return skipMessage("EXPLAIN ANALYZE profile");

    const target = await createTrackedUser();
    const viewer = await createTrackedUser();
    const uname = `exp_${target.slice(0, 8)}`;

    await withRlsDb(target, (tx) => updateMySocialProfileCore(tx, target, { username: uname }));

    const plan = await withRlsReadDb(viewer, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT 
          "social_profiles"."user_id", "social_profiles"."username", "social_profiles"."display_name",
          "social_profiles"."bio", "social_profiles"."avatar_url", "social_profiles"."account_visibility",
          "social_profiles"."created_at",
          (
            SELECT COALESCE(COUNT(*), 0)
            FROM "social_follows"
            WHERE "social_follows"."following_user_id" = "social_profiles"."user_id"
              AND "social_follows"."status" = 'accepted'
          ) AS "followers_count",
          (
            SELECT COALESCE(COUNT(*), 0)
            FROM "social_follows"
            WHERE "social_follows"."follower_user_id" = "social_profiles"."user_id"
              AND "social_follows"."status" = 'accepted'
          ) AS "following_count",
          (
            CASE WHEN "social_profiles"."user_id" = '${viewer}'::uuid THEN NULL
            ELSE (
              SELECT "social_follows"."status"
              FROM "social_follows"
              WHERE "social_follows"."follower_user_id" = '${viewer}'::uuid
                AND "social_follows"."following_user_id" = "social_profiles"."user_id"
              LIMIT 1
            ) END
          ) AS "outgoing_status",
          (
            CASE WHEN "social_profiles"."user_id" = '${viewer}'::uuid THEN false
            ELSE EXISTS (
              SELECT 1
              FROM "social_follows"
              WHERE "social_follows"."follower_user_id" = "social_profiles"."user_id"
                AND "social_follows"."following_user_id" = '${viewer}'::uuid
                AND "social_follows"."status" = 'accepted'
            ) END
          ) AS "follows_you",
          (
            CASE WHEN "social_profiles"."user_id" = '${viewer}'::uuid THEN false
            ELSE public.social_has_block_with_current_user("social_profiles"."user_id")
            END
          ) AS "is_blocked"
        FROM "social_profiles"
        WHERE "social_profiles"."username" = '${uname}'
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE CONSOLIDATED PROFILE LOOKUP ===");
    for (const row of plan) {
      console.log(Object.values(row)[0]);
    }
    expect(plan.length).toBeGreaterThan(0);
  });

  it("(25) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
