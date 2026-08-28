import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { examSubjectResults, exams, socialPosts, studySessions } from "@/db/schema/legacy";
import {
  createManualPostCore,
  getUserPostsCore,
  shareExamResultCore,
  shareStudySessionCore,
} from "@/application/social/posts";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S2 §26 — AUTHORITY (test 1-8) + DATA SAFETY (test 30-31). Bu grup
 * "istemci hiçbir doğrulanmış alanı sahteleyemez" iddiasının somut kanıtıdır.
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

async function insertStudySession(userId: string, questionCount = 20, correct = 15, wrong = 4, blank = 1) {
  const [row] = await db
    .insert(studySessions)
    .values({
      userId,
      subjectId: topicFixture.subjectId,
      topicId: topicFixture.id,
      questionCount,
      correct,
      wrong,
      blank,
    })
    .returning({ id: studySessions.id });
  return row.id;
}

async function insertExam(userId: string, correct = 60, wrong = 20, blank = 40) {
  const [exam] = await db
    .insert(exams)
    .values({ userId, name: "Test Denemesi", type: "genel_deneme", totalQuestions: correct + wrong + blank })
    .returning({ id: exams.id });
  await db.insert(examSubjectResults).values({ userId, examId: exam.id, subjectId: topicFixture.subjectId, correct, wrong, blank });
  return exam.id;
}

describe("social posts — authority (client cannot forge verified data)", () => {
  it("(1/22) authenticated istemci, doğrudan INSERT ile BAŞKA kullanıcı adına gönderi oluşturamaz", async () => {
    if (!dbAvailable) return skipMessage("posts authority — cannot create post as another user");

    await expect(
      withRlsDb(userA, (tx) =>
        tx.insert(socialPosts).values({ userId: userB, postType: "manual", caption: "sahte", visibility: "public" }),
      ),
    ).rejects.toThrow();

    expect(await db.select().from(socialPosts).where(eq(socialPosts.userId, userB))).toHaveLength(0);
  });

  it("(2) actor kimliği her zaman server tarafından sağlanan parametreden gelir — share* imzalarında istemciden bir userId alanı YOK", async () => {
    if (!dbAvailable) return skipMessage("posts authority — actor identity server-derived");

    const sessionId = await insertStudySession(userA);
    const post = await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));
    expect(post.author.userId).toBe(userA);

    const [row] = await db.select({ userId: socialPosts.userId }).from(socialPosts).where(eq(socialPosts.id, post.id));
    expect(row.userId).toBe(userA);
  });

  it("(3) kullanıcı başka bir kullanıcının çalışma oturumunu paylaşamaz", async () => {
    if (!dbAvailable) return skipMessage("posts authority — cannot share another user's study session");

    const sessionOfB = await insertStudySession(userB);
    await expect(db.transaction((tx) => shareStudySessionCore(tx, userA, sessionOfB))).rejects.toThrow(/Çalışma kaydı bulunamadı/);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.studySessionId, sessionOfB))).toHaveLength(0);
  });

  it("(4) kullanıcı başka bir kullanıcının denemesini paylaşamaz", async () => {
    if (!dbAvailable) return skipMessage("posts authority — cannot share another user's exam");

    const examOfB = await insertExam(userB);
    await expect(db.transaction((tx) => shareExamResultCore(tx, userA, examOfB))).rejects.toThrow(/Deneme bulunamadı/);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.examId, examOfB))).toHaveLength(0);
  });

  it("(5/8) soru sayısı istemciden sahtelenemez — snapshot her zaman gerçek DB satırından türetilir", async () => {
    if (!dbAvailable) return skipMessage("posts authority — cannot forge question count");

    const sessionId = await insertStudySession(userA, 30, 25, 4, 1);
    const post = await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));

    expect(post.verifiedSnapshot).toMatchObject({ questionCount: 30, correct: 25, wrong: 4, blank: 1 });
  });

  it("(6/8) deneme neti istemciden sahtelenemez — snapshot bağımsız SUM(net) ile eşleşir", async () => {
    if (!dbAvailable) return skipMessage("posts authority — cannot forge exam net");

    const examId = await insertExam(userA, 60, 20, 20); // net = 60 - 20/4 = 55
    const post = await db.transaction((tx) => shareExamResultCore(tx, userA, examId));

    expect(post.verifiedSnapshot).toMatchObject({ totalCorrect: 60, totalWrong: 20, totalBlank: 20, totalNet: 55 });
  });

  it("(7) manuel gönderi asla verified=true olamaz — `verified` istemcinin ayarlayabileceği bir alan değil, postType'tan türetilir", async () => {
    if (!dbAvailable) return skipMessage("posts authority — client cannot mark manual post verified");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "Bugün çok çalıştım", visibility: "public" }));
    expect(post.verified).toBe(false);
    expect(post.verifiedSnapshot).toBeNull();

    const [row] = await db
      .select({ studySessionId: socialPosts.studySessionId, examId: socialPosts.examId, topicProgressId: socialPosts.topicProgressId, dailyMetricsId: socialPosts.dailyMetricsId })
      .from(socialPosts)
      .where(eq(socialPosts.id, post.id));
    expect(row).toMatchObject({ studySessionId: null, examId: null, topicProgressId: null, dailyMetricsId: null });
  });

  it("(30) güvenli gönderi projeksiyonu auth/internal veri taşımaz — dönen tip yalnızca beklenen anahtarları içerir", async () => {
    if (!dbAvailable) return skipMessage("posts authority — safe projection has no leakage");

    const sessionId = await insertStudySession(userA);
    await db.transaction((tx) => shareStudySessionCore(tx, userA, sessionId));

    const page = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA));
    expect(page.items).toHaveLength(1);
    const post = page.items[0];

    expect(Object.keys(post).sort()).toEqual(
      [
        "author",
        "caption",
        "createdAt",
        "id",
        "postType",
        "verified",
        "verifiedSnapshot",
        "visibility",
        "likesCount",
        "commentsCount",
        "viewerHasLiked",
        // SOCIAL-S11A — güvenli, sunucu-türetilmiş keşif projeksiyonu (bkz. `db/schema/social/post.ts`).
        "subjectId",
        "topicId",
        // SOCIAL-FREEZE-PATCH-01 — görüntüleyene özel bookmark durumu.
        "viewerHasBookmarked",
      ].sort(),
    );
    expect(Object.keys(post.author).sort()).toEqual(["avatarUrl", "displayName", "userId", "username"].sort());
    expect(post).not.toHaveProperty("email");
    expect(post.author).not.toHaveProperty("email");
  });

  it("(31) kaynak sahipliği başka bir kullanıcının satırına bağlanamaz (composite ownership FK)", async () => {
    if (!dbAvailable) return skipMessage("posts authority — source ownership enforced at FK level");

    const sessionOfB = await insertStudySession(userB);
    await expect(
      db.insert(socialPosts).values({
        userId: userA,
        postType: "study_session",
        studySessionId: sessionOfB,
        verifiedSnapshot: { subjectId: topicFixture.subjectId, topicId: null, questionCount: 1, correct: 1, wrong: 0, blank: 0, date: "2026-01-01" },
        visibility: "public",
      }),
    ).rejects.toThrow();
  });
});
