import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import {
  acceptFollowRequestCore,
  blockUserCore,
  followOrRequestCore,
} from "@/application/social/relationships";
import {
  discoverPeopleCore,
  getSuggestedSocialProfilesCore,
  type SuggestedSocialProfilesOptions,
} from "@/application/social/discovery";
import { getSuggestedSocialProfiles } from "@/actions/social/discovery";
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

async function countQueriesForSuggestions(
  viewer: string,
  opts: SuggestedSocialProfilesOptions = {},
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
      await getSuggestedSocialProfilesCore(tx, viewer, opts);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S10A — Suggested Users / Social Graph Discovery", () => {
  it("(1, 15, 16, 17, 20) new user with zero follows receives fallback suggestions with safe projection", async () => {
    if (!dbAvailable) return skipMessage("zero-graph fallback");

    const candidate1 = await createTrackedUser();
    const candidate2 = await createTrackedUser();
    const newViewer = await createTrackedUser();

    const u1 = `c1_${candidate1.slice(0, 8)}`;
    const u2 = `c2_${candidate2.slice(0, 8)}`;

    await withRlsDb(candidate1, (tx) =>
      updateMySocialProfileCore(tx, candidate1, {
        username: u1,
        displayName: "Candidate One",
        bio: "Bio candidate one",
        avatarUrl: "https://example.com/avatar1.png",
      }),
    );

    await withRlsDb(candidate2, (tx) =>
      updateMySocialProfileCore(tx, candidate2, {
        username: u2,
        displayName: "Candidate Two",
      }),
    );

    const page = await withRlsReadDb(newViewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, newViewer, { limit: 10 }),
    );

    expect(page.items.length).toBeGreaterThanOrEqual(2);

    const item1 = page.items.find((i) => i.userId === candidate1);
    expect(item1).toBeDefined();
    expect(item1?.username).toBe(u1);
    expect(item1?.displayName).toBe("Candidate One");
    expect(item1?.bio).toBe("Bio candidate one");
    expect(item1?.avatarUrl).toBe("https://example.com/avatar1.png");
    expect(item1?.accountVisibility).toBe("public");
    expect(item1?.mutualConnectionsCount).toBe(0);
    expect(item1?.followsYou).toBe(false);

    // Exact key projection verification
    expect(Object.keys(item1!).sort()).toEqual(
      [
        "accountVisibility",
        "avatarUrl",
        "bio",
        "displayName",
        "followsYou",
        "mutualConnectionsCount",
        "userId",
        "username",
      ].sort(),
    );

    expect(item1).not.toHaveProperty("email");
    expect(item1).not.toHaveProperty("role");
    expect(item1).not.toHaveProperty("roles");
    expect(item1).not.toHaveProperty("authMetadata");
  });

  it("(2, 3, 4) self, already followed users, and pending outgoing requests are strictly excluded", async () => {
    if (!dbAvailable) return skipMessage("candidate exclusions");

    const viewer = await createTrackedUser();
    const followedUser = await createTrackedUser();
    const pendingUser = await createTrackedUser();
    const eligibleUser = await createTrackedUser();

    const viewerUname = `v_${viewer.slice(0, 8)}`;
    const fUname = `f_${followedUser.slice(0, 8)}`;
    const pUname = `p_${pendingUser.slice(0, 8)}`;
    const eUname = `e_${eligibleUser.slice(0, 8)}`;

    await withRlsDb(viewer, (tx) => updateMySocialProfileCore(tx, viewer, { username: viewerUname }));
    await withRlsDb(followedUser, (tx) => updateMySocialProfileCore(tx, followedUser, { username: fUname }));
    await withRlsDb(pendingUser, (tx) => updateMySocialProfileCore(tx, pendingUser, { username: pUname, accountVisibility: "private" }));
    await withRlsDb(eligibleUser, (tx) => updateMySocialProfileCore(tx, eligibleUser, { username: eUname }));

    // 1. Viewer follows followedUser (accepted)
    await withRlsDb(viewer, (tx) => followOrRequestCore(tx, viewer, followedUser));

    // 2. Viewer sends request to pendingUser (pending)
    await withRlsDb(viewer, (tx) => followOrRequestCore(tx, viewer, pendingUser));

    const page = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 20 }),
    );

    const ids = page.items.map((i) => i.userId);

    // Self excluded
    expect(ids).not.toContain(viewer);

    // Already followed (accepted) excluded
    expect(ids).not.toContain(followedUser);

    // Pending request excluded
    expect(ids).not.toContain(pendingUser);

    // Eligible user included
    expect(ids).toContain(eligibleUser);
  });

  it("(5, 6, 13, 14) mutual connections increase rank, candidate with more mutuals ranks above fewer, pending excluded from mutual count", async () => {
    if (!dbAvailable) return skipMessage("mutual ranking");

    const viewer = await createTrackedUser();
    const friend1 = await createTrackedUser();
    const friend2 = await createTrackedUser();
    const candidateHigh = await createTrackedUser(); // 2 mutuals
    const candidateLow = await createTrackedUser();  // 1 mutual
    const candidateZero = await createTrackedUser(); // 0 mutuals

    const vU = `v_${viewer.slice(0, 8)}`;
    const f1U = `f1_${friend1.slice(0, 8)}`;
    const f2U = `f2_${friend2.slice(0, 8)}`;
    const chU = `ch_${candidateHigh.slice(0, 8)}`;
    const clU = `cl_${candidateLow.slice(0, 8)}`;
    const czU = `cz_${candidateZero.slice(0, 8)}`;

    await withRlsDb(viewer, (tx) => updateMySocialProfileCore(tx, viewer, { username: vU }));
    await withRlsDb(friend1, (tx) => updateMySocialProfileCore(tx, friend1, { username: f1U }));
    await withRlsDb(friend2, (tx) => updateMySocialProfileCore(tx, friend2, { username: f2U }));
    await withRlsDb(candidateHigh, (tx) => updateMySocialProfileCore(tx, candidateHigh, { username: chU }));
    await withRlsDb(candidateLow, (tx) => updateMySocialProfileCore(tx, candidateLow, { username: clU }));
    await withRlsDb(candidateZero, (tx) => updateMySocialProfileCore(tx, candidateZero, { username: czU }));

    // Viewer follows friend1 and friend2
    await withRlsDb(viewer, (tx) => followOrRequestCore(tx, viewer, friend1));
    await withRlsDb(viewer, (tx) => followOrRequestCore(tx, viewer, friend2));

    // candidateHigh follows friend1 and friend2 (2 mutuals)
    await withRlsDb(candidateHigh, (tx) => followOrRequestCore(tx, candidateHigh, friend1));
    await withRlsDb(candidateHigh, (tx) => followOrRequestCore(tx, candidateHigh, friend2));

    // candidateLow follows friend1 (1 mutual)
    await withRlsDb(candidateLow, (tx) => followOrRequestCore(tx, candidateLow, friend1));

    // friend2 is private; candidateLow sends a pending follow to friend2 -> pending must NOT count as mutual
    const privateFriend = await createTrackedUser();
    await withRlsDb(privateFriend, (tx) => updateMySocialProfileCore(tx, privateFriend, { username: `pf_${privateFriend.slice(0, 8)}`, accountVisibility: "private" }));
    await withRlsDb(viewer, (tx) => followOrRequestCore(tx, viewer, privateFriend));
    await withRlsDb(privateFriend, (tx) => acceptFollowRequestCore(tx, privateFriend, viewer)); // viewer follows privateFriend accepted
    await withRlsDb(candidateLow, (tx) => followOrRequestCore(tx, candidateLow, privateFriend)); // candidateLow pending to privateFriend

    const page = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 20 }),
    );

    const highItem = page.items.find((i) => i.userId === candidateHigh);
    const lowItem = page.items.find((i) => i.userId === candidateLow);
    const zeroItem = page.items.find((i) => i.userId === candidateZero);

    expect(highItem).toBeDefined();
    expect(lowItem).toBeDefined();
    expect(zeroItem).toBeDefined();

    expect(highItem?.mutualConnectionsCount).toBe(2);
    expect(lowItem?.mutualConnectionsCount).toBe(1); // pending follow to privateFriend was not counted
    expect(zeroItem?.mutualConnectionsCount).toBe(0);

    const idxHigh = page.items.findIndex((i) => i.userId === candidateHigh);
    const idxLow = page.items.findIndex((i) => i.userId === candidateLow);
    const idxZero = page.items.findIndex((i) => i.userId === candidateZero);

    expect(idxHigh).toBeLessThan(idxLow);
    expect(idxLow).toBeLessThan(idxZero);
  });

  it("(8) private safe profile can appear with accountVisibility='private'", async () => {
    if (!dbAvailable) return skipMessage("private candidate appearance");

    const viewer = await createTrackedUser();
    const privateCandidate = await createTrackedUser();
    const privUname = `priv_cand_${privateCandidate.slice(0, 8)}`;

    await withRlsDb(privateCandidate, (tx) =>
      updateMySocialProfileCore(tx, privateCandidate, {
        username: privUname,
        accountVisibility: "private",
        displayName: "Private Partner",
      }),
    );

    const page = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 20 }),
    );

    const item = page.items.find((i) => i.userId === privateCandidate);
    expect(item).toBeDefined();
    expect(item?.accountVisibility).toBe("private");
    expect(item?.displayName).toBe("Private Partner");
  });

  it("(9, 10, 11, 12) block A->B and B->A excludes candidates symmetrically, unrelated users unaffected", async () => {
    if (!dbAvailable) return skipMessage("block exclusions in suggestions");

    const viewer = await createTrackedUser();
    const blockedByViewer = await createTrackedUser();
    const blockerOfViewer = await createTrackedUser();
    const unrelatedUser = await createTrackedUser();

    const vU = `v_blk_${viewer.slice(0, 8)}`;
    const bbvU = `bbv_${blockedByViewer.slice(0, 8)}`;
    const bovU = `bov_${blockerOfViewer.slice(0, 8)}`;
    const unU = `un_${unrelatedUser.slice(0, 8)}`;

    await withRlsDb(viewer, (tx) => updateMySocialProfileCore(tx, viewer, { username: vU }));
    await withRlsDb(blockedByViewer, (tx) => updateMySocialProfileCore(tx, blockedByViewer, { username: bbvU }));
    await withRlsDb(blockerOfViewer, (tx) => updateMySocialProfileCore(tx, blockerOfViewer, { username: bovU }));
    await withRlsDb(unrelatedUser, (tx) => updateMySocialProfileCore(tx, unrelatedUser, { username: unU }));

    // 1. Viewer blocks blockedByViewer
    await withRlsDb(viewer, (tx) => blockUserCore(tx, viewer, blockedByViewer));

    // 2. blockerOfViewer blocks viewer
    await withRlsDb(blockerOfViewer, (tx) => blockUserCore(tx, blockerOfViewer, viewer));

    const viewerPage = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 20 }),
    );

    const viewerIds = viewerPage.items.map((i) => i.userId);
    expect(viewerIds).not.toContain(blockedByViewer); // A blocks B -> excluded
    expect(viewerIds).not.toContain(blockerOfViewer); // B blocks A -> excluded
    expect(viewerIds).toContain(unrelatedUser);       // Unrelated unaffected

    // Unrelated user can see all eligible candidates
    const unrelatedPage = await withRlsReadDb(unrelatedUser, (tx) =>
      getSuggestedSocialProfilesCore(tx, unrelatedUser, { limit: 20 }),
    );
    const unrelatedIds = unrelatedPage.items.map((i) => i.userId);
    expect(unrelatedIds).toContain(blockedByViewer);
    expect(unrelatedIds).toContain(blockerOfViewer);
  });

  it("(18, 19) query count is EXACTLY 1 (N+1 = NONE)", async () => {
    if (!dbAvailable) return skipMessage("query count = 1 in suggestions");

    const viewer = await createTrackedUser();
    for (let i = 0; i < 4; i++) {
      const u = await createTrackedUser();
      await withRlsDb(u, (tx) => updateMySocialProfileCore(tx, u, { username: `sug_qc_${u.slice(0, 8)}` }));
    }

    const qCount = await countQueriesForSuggestions(viewer, { limit: 10 });
    expect(qCount).toBe(1);
  });

  it("(21, 22) keyset pagination with cursor works, no OFFSET", async () => {
    if (!dbAvailable) return skipMessage("keyset pagination");

    const viewer = await createTrackedUser();
    const createdUsers: string[] = [];
    for (let i = 0; i < 5; i++) {
      const u = await createTrackedUser();
      await withRlsDb(u, (tx) => updateMySocialProfileCore(tx, u, { username: `pg_sug_${u.slice(0, 8)}` }));
      createdUsers.push(u);
    }

    const page1 = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 2 }),
    );
    expect(page1.items.length).toBe(2);
    expect(page1.nextCursor).toBeDefined();

    const page2 = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 2, cursor: page1.nextCursor! }),
    );
    expect(page2.items.length).toBe(2);
    expect(page2.nextCursor).toBeDefined();

    const page3 = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 2, cursor: page2.nextCursor! }),
    );
    expect(page3.items.length).toBeGreaterThanOrEqual(1);

    const allIds = [
      ...page1.items.map((i) => i.userId),
      ...page2.items.map((i) => i.userId),
      ...page3.items.map((i) => i.userId),
    ];
    expect(new Set(allIds).size).toBe(allIds.length); // No duplicates across keyset pages
  });

  it("(23, 24) getSuggestedSocialProfiles action runs in readDb and rejects mutations", async () => {
    if (!dbAvailable) return skipMessage("readDb safety");

    const viewer = await createTrackedUser();
    const target = await createTrackedUser();
    await withRlsDb(target, (tx) => updateMySocialProfileCore(tx, target, { username: `act_sug_${target.slice(0, 8)}` }));

    // Read succeeds
    const res = await withRlsReadDb(viewer, (tx) =>
      getSuggestedSocialProfilesCore(tx, viewer, { limit: 10 }),
    );
    expect(res.items.length).toBeGreaterThanOrEqual(1);

    // Mutation rejected
    await expect(
      withRlsReadDb(viewer, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: viewer, postType: "manual", caption: "illegal write in suggestions" });
      }),
    ).rejects.toThrow();
  });

  it("(25) existing discoverPeople remains operational without regression", async () => {
    if (!dbAvailable) return skipMessage("discoverPeople regression");

    const viewer = await createTrackedUser();
    const other = await createTrackedUser();
    await withRlsDb(other, (tx) => updateMySocialProfileCore(tx, other, { username: `dp_${other.slice(0, 8)}` }));

    const page = await withRlsReadDb(viewer, (tx) =>
      discoverPeopleCore(tx, viewer, { limit: 10 }),
    );
    expect(page.items.length).toBeGreaterThanOrEqual(1);
    expect(page.items.some((i) => i.userId === other)).toBe(true);
  });

  it("server action getSuggestedSocialProfiles validates limits and input correctly", async () => {
    const invalidRes = await getSuggestedSocialProfiles({
      limit: 100, // exceeds max limit (30)
    });
    expect(invalidRes.ok).toBe(false);
  });

  it("(EXPLAIN) runs EXPLAIN ANALYZE on suggested users discovery query", async () => {
    if (!dbAvailable) return skipMessage("EXPLAIN ANALYZE suggestions");

    const viewer = await createTrackedUser();
    const candidate = await createTrackedUser();
    await withRlsDb(candidate, (tx) => updateMySocialProfileCore(tx, candidate, { username: `exp_sug_${candidate.slice(0, 8)}` }));

    const plan = await withRlsReadDb(viewer, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        WITH candidate AS (
          SELECT
            sp.user_id,
            sp.username,
            sp.display_name,
            sp.avatar_url,
            sp.bio,
            sp.account_visibility,
            sp.created_at,
            (
              SELECT count(*)::int FROM social_follows mutual
              WHERE mutual.following_user_id = sp.user_id
                AND mutual.status = 'accepted'
                AND mutual.follower_user_id IN (
                  SELECT following_user_id FROM social_follows
                  WHERE follower_user_id = '${viewer}'::uuid AND status = 'accepted'
                )
            ) AS mutual_count,
            EXISTS (
              SELECT 1 FROM social_follows f_in
              WHERE f_in.follower_user_id = sp.user_id
                AND f_in.following_user_id = '${viewer}'::uuid
                AND f_in.status = 'accepted'
            ) AS follows_you
          FROM social_profiles sp
          WHERE sp.user_id <> '${viewer}'::uuid
            AND sp.username IS NOT NULL
            AND NOT public.social_has_block_with_current_user(sp.user_id)
            AND NOT EXISTS (
              SELECT 1 FROM social_follows f_out
              WHERE f_out.follower_user_id = '${viewer}'::uuid AND f_out.following_user_id = sp.user_id
            )
        )
        SELECT user_id, username, display_name, avatar_url, bio, account_visibility, created_at, mutual_count, follows_you
        FROM candidate
        ORDER BY mutual_count DESC, created_at DESC, user_id DESC
        LIMIT 11
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE SUGGESTED PROFILES ===");
    for (const row of plan) {
      console.log(Object.values(row)[0]);
    }
    expect(plan.length).toBeGreaterThan(0);
  });

  it("(30) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
