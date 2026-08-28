import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialPosts, studySessions } from "@/db/schema/legacy";
import { createManualPostCore, deletePostCore, shareStudySessionCore } from "@/application/social/posts";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S2 §26 — POST (test 9-13) + RLS/DIRECT DB (test 22-25).
 *
 * `createManualPostCore`/`shareStudySessionCore` BİLEREK `db.transaction`
 * (service-role) ile çağrılır, `withRlsDb` İLE DEĞİL — `authenticated`
 * rolünün `social_posts` üzerinde hiç INSERT policy'si/grant'ı yok
 * (migration 0039, §14). Yalnızca okuma (`getUserPostsCore` — başka
 * dosyada) ve silme (`deletePostCore`, aşağısı) normal RLS yolundan gider.
 */
let dbAvailable = false;
let userA: string;
let userB: string;
let topicFixture: { id: string; subjectId: string };

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
  [topicFixture] = await pickTopicFixtures(1);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

async function insertStudySession(userId: string) {
  const [row] = await db
    .insert(studySessions)
    .values({ userId, subjectId: topicFixture.subjectId, topicId: topicFixture.id, questionCount: 10, correct: 8, wrong: 1, blank: 1 })
    .returning({ id: studySessions.id });
  return row.id;
}

describe("social posts — CRUD", () => {
  it("(9) geçerli bir manuel gönderi oluşturulabilir", async () => {
    if (!dbAvailable) return skipMessage("posts crud — create valid manual post");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "Bugün 3 saat çalıştım.", visibility: "public" }));
    expect(post.postType).toBe("manual");
    expect(post.caption).toBe("Bugün 3 saat çalıştım.");
    expect(post.verified).toBe(false);
  });

  it("(10) geçerli bir doğrulanmış çalışma-oturumu gönderisi oluşturulabilir", async () => {
    if (!dbAvailable) return skipMessage("posts crud — create valid verified study-session post");

    const sessionId = await insertStudySession(userA);
    const post = await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));
    expect(post.postType).toBe("study_session");
    expect(post.verified).toBe(true);
    expect(post.verifiedSnapshot).not.toBeNull();
  });

  it("(11) aynı kaynağın ikinci kez paylaşılması reddedilir (duplicate-source semantics)", async () => {
    if (!dbAvailable) return skipMessage("posts crud — duplicate verified-source rejected");

    const sessionId = await insertStudySession(userA);
    await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));

    await expect(db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId))).rejects.toThrow(/zaten paylaşılmış/);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.studySessionId, sessionId))).toHaveLength(1);
  });

  it("(11b) gönderi silinip aynı kaynak tekrar paylaşılabilir (delete + reshare)", async () => {
    if (!dbAvailable) return skipMessage("posts crud — delete then reshare same source");

    const sessionId = await insertStudySession(userA);
    const first = await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));
    await withRlsDb(userA, (tx) => deletePostCore(tx, userA, first.id));

    const second = await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));
    expect(second.id).not.toBe(first.id);
  });

  it("(12) sahip kendi gönderisini silebilir", async () => {
    if (!dbAvailable) return skipMessage("posts crud — owner can delete post");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinecek", visibility: "public" }));
    await withRlsDb(userA, (tx) => deletePostCore(tx, userA, post.id));

    expect(await db.select().from(socialPosts).where(eq(socialPosts.id, post.id))).toHaveLength(0);
  });

  it("(13/24) ilgisiz kullanıcı başka birinin gönderisini silemez", async () => {
    if (!dbAvailable) return skipMessage("posts crud — unrelated user cannot delete post");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A'nın gönderisi", visibility: "public" }));

    await expect(withRlsDb(userB, (tx) => deletePostCore(tx, userB, post.id))).rejects.toThrow(/Gönderi bulunamadı/);

    const rawDelete = await withRlsDb(userB, (tx) => tx.delete(socialPosts).where(eq(socialPosts.id, post.id)).returning());
    expect(rawDelete).toHaveLength(0);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.id, post.id))).toHaveLength(1);
  });

  it("(23) doğrudan INSERT ile verified kaynak/payload sahtelenemez — sahiplik doğru olsa bile INSERT policy'si hiç yok", async () => {
    if (!dbAvailable) return skipMessage("posts crud — direct INSERT cannot manufacture verified payload");

    const sessionId = await insertStudySession(userA);
    await expect(
      withRlsDb(userA, (tx) =>
        tx.insert(socialPosts).values({
          userId: userA,
          postType: "study_session",
          studySessionId: sessionId,
          verifiedSnapshot: { subjectId: topicFixture.subjectId, topicId: null, questionCount: 99999, correct: 99999, wrong: 0, blank: 0, date: "2026-01-01" },
          visibility: "public",
        }),
      ),
    ).rejects.toThrow();

    expect(await db.select().from(socialPosts).where(eq(socialPosts.studySessionId, sessionId))).toHaveLength(0);
  });

  it("(25) yasak okuma RLS tarafından gizlenir — ilgisiz kullanıcı private gönderiyi ham sorguda da göremez", async () => {
    if (!dbAvailable) return skipMessage("posts crud — forbidden read hidden by RLS");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizli", visibility: "private" }));

    const seenByB = await withRlsDb(userB, (tx) => tx.select().from(socialPosts).where(eq(socialPosts.id, post.id)));
    expect(seenByB).toHaveLength(0);
  });
});
