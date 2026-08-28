import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import {
  dailyMetrics,
  examSubjectResults,
  exams,
  socialPostBookmarks,
  socialPostLikes,
  socialPosts,
  socialProfiles,
  studySessions,
  topics,
  userTopicProgress,
} from "@/db/schema/legacy";


import { causeChainIncludes, DomainError } from "@/application/safe-error";
import { MAX_CAPTION_LENGTH } from "@/application/input-limits";
import { clampLimit, decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";
import { persistSocialMentionsCore } from "@/application/social/mentions";

export type PostType = "manual" | "study_session" | "topic_completed" | "exam_result" | "streak";
export type PostVisibility = "public" | "followers" | "private";

export type StudySessionSnapshot = {
  subjectId: string;
  topicId: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  date: string;
};
export type TopicCompletedSnapshot = { topicId: string; subjectId: string };
export type ExamResultSnapshot = {
  examId: string;
  examName: string;
  examType: string;
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalBlank: number;
  totalNet: number;
};
export type StreakSnapshot = { streakDays: number; asOfDate: string };
export type VerifiedSnapshot = StudySessionSnapshot | TopicCompletedSnapshot | ExamResultSnapshot | StreakSnapshot;

/**
 * SOCIAL-S2 §13/§25 — safe read projection. `verified` bir DB kolonu DEĞİL:
 * `postType !== 'manual'`den TÜRETİLİR (bkz. `db/schema/social/post.ts`
 * dosya-üstü yorumu) — istemcinin sahteleyebileceği bir alan yoktur çünkü
 * yazılabilir bir alan olarak hiç YOK.
 */
export type SocialPost = {
  id: string;
  postType: PostType;
  verified: boolean;
  caption: string | null;
  visibility: PostVisibility;
  verifiedSnapshot: VerifiedSnapshot | null;
  // SOCIAL-S11A §2/§13 — güvenli, SUNUCU-TÜRETİLİ keşif projeksiyonu.
  // `subjects`/`topics` GLOBAL/herkese-açık kataloglardır — bu iki alanı
  // dışa aktarmak hiçbir özel/sahiplik-bağlı veri sızdırmaz (bkz. `db/schema/
  // social/post.ts` dosya-üstü yorumu). `manual`/`exam_result`/`streak`
  // post'larında her zaman `null`dır (DB CHECK bunu zorlar).
  subjectId: string | null;
  topicId: string | null;
  createdAt: Date;
  likesCount: number;
  commentsCount: number;
  viewerHasLiked: boolean;
  // SOCIAL-FREEZE-PATCH-01 — `viewerHasLiked`in AYNI deseni:
  // `social_post_bookmarks`e karşı tek satırlık EXISTS alt sorgusu, ayrı bir
  // sorgu/N+1 YOK. Görüntüleyene-özeldir — başka bir kullanıcının bu postu
  // bookmark'layıp bookmark'lamadığı burada asla İFADE EDİLEMEZ (yalnızca
  // `viewerUserId` parametreye göre hesaplanır).
  viewerHasBookmarked: boolean;
  author: {
    userId: string;
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  };
};

export function toSocialPost(row: {
  id: string;
  postType: PostType;
  caption: string | null;
  visibility: PostVisibility;
  verifiedSnapshot: unknown;
  subjectId: string | null;
  topicId: string | null;
  createdAt: Date;
  likesCount: number;
  commentsCount: number;
  viewerHasLiked: boolean;
  viewerHasBookmarked: boolean;
  authorUserId: string;
  authorUsername: string | null;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
}): SocialPost {
  return {
    id: row.id,
    postType: row.postType,
    verified: row.postType !== "manual",
    caption: row.caption,
    visibility: row.visibility,
    verifiedSnapshot: (row.verifiedSnapshot as VerifiedSnapshot | null) ?? null,
    subjectId: row.subjectId,
    topicId: row.topicId,
    createdAt: row.createdAt,
    likesCount: row.likesCount,
    commentsCount: row.commentsCount,
    viewerHasLiked: row.viewerHasLiked,
    viewerHasBookmarked: row.viewerHasBookmarked,
    author: {
      userId: row.authorUserId,
      username: row.authorUsername,
      displayName: row.authorDisplayName,
      avatarUrl: row.authorAvatarUrl,
    },
  };
}

/**
 * SOCIAL-S4 §18 — `likesCount`/`commentsCount` doğrudan `social_posts`in
 * otoriter sayaç kolonlarından (COUNT/aggregate YOK — trigger'lar zaten
 * tutuyor). `viewerHasLiked` tek satırlık bir EXISTS alt sorgusu — `post_id`
 * PK'sinin öncelikli kolonu üzerinden O(1) index lookup, per-post ayrı bir
 * sorgu DEĞİL (aynı SELECT'in bir parçası, §18 "feed query count must
 * remain 1"). `viewerUserId` her çağrıda AÇIKÇA verilir — profil okumasında
 * (hedef ≠ görüntüleyen olabilir) ile akış okumasında (görüntüleyen zaten
 * hedeftir) farklı olabileceğinden fonksiyona parametre olarak geçer.
 */
export function buildPostSelectColumns(viewerUserId: string) {
  return {
    id: socialPosts.id,
    postType: socialPosts.postType,
    caption: socialPosts.caption,
    visibility: socialPosts.visibility,
    verifiedSnapshot: socialPosts.verifiedSnapshot,
    subjectId: socialPosts.subjectId,
    topicId: socialPosts.topicId,
    createdAt: socialPosts.createdAt,
    likesCount: socialPosts.likesCount,
    commentsCount: socialPosts.commentsCount,
    authorUserId: socialPosts.userId,
    authorUsername: socialProfiles.username,
    authorDisplayName: socialProfiles.displayName,
    authorAvatarUrl: socialProfiles.avatarUrl,
    viewerHasLiked: sql<boolean>`exists (
      select 1 from ${socialPostLikes}
      where ${socialPostLikes.postId} = ${socialPosts.id} and ${socialPostLikes.userId} = ${viewerUserId}
    )`,
    // SOCIAL-FREEZE-PATCH-01 §3 — `viewerHasLiked`in BİREBİR AYNI deseni:
    // `social_post_bookmarks_post_id_user_id_pk` (composite PK, migration
    // 0045) üzerinden O(1) index lookup, aynı SELECT'in bir parçası (§4 —
    // hiçbir çağıranın sorgu sayısını ARTIRMAZ).
    viewerHasBookmarked: sql<boolean>`exists (
      select 1 from ${socialPostBookmarks}
      where ${socialPostBookmarks.postId} = ${socialPosts.id} and ${socialPostBookmarks.userId} = ${viewerUserId}
    )`,
  } as const;
}

/** Boş/yalnızca-boşluk metni `null`e indirger; aşırı uzun metni açık bir domain hatasıyla reddeder (sessizce kırpmaz). */
function normalizeCaption(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > MAX_CAPTION_LENGTH) {
    throw new DomainError(`Not en fazla ${MAX_CAPTION_LENGTH} karakter olabilir.`);
  }
  return trimmed;
}

function duplicateSourceMessage(postType: PostType): string {
  switch (postType) {
    case "study_session":
      return "Bu çalışma oturumu zaten paylaşılmış.";
    case "topic_completed":
      return "Bu konu tamamlanma bilgisi zaten paylaşılmış.";
    case "exam_result":
      return "Bu deneme sonucu zaten paylaşılmış.";
    case "streak":
      return "Bu seri zaten paylaşılmış.";
    default:
      return "Bu içerik zaten paylaşılmış.";
  }
}

type ProvenanceColumns = {
  studySessionId?: string;
  topicProgressId?: string;
  examId?: string;
  dailyMetricsId?: string;
};

/**
 * SOCIAL-S11A §2/§6 — keşif projeksiyonu. `insertPost`nin ÇAĞIRANLARI
 * (`shareStudySessionCore`/`shareTopicCompletionCore`) BUNU KENDİ ZATEN
 * doğruladıkları kaynak satırından (aynı sorgu, ek round-trip YOK) türetir;
 * `shareExamResultCore`/`shareCurrentStreakCore` hiç geçirmez (§1 audit:
 * exams/daily_metrics'in tek bir ders/konuyla kanıtlanmış bir ilişkisi yok)
 * — `undefined` her ikisi de `null` yazılacağı anlamına gelir.
 */
type DiscoveryProjection = { subjectId?: string | null; topicId?: string | null };

/**
 * Tek, paylaşılan INSERT yolu — her `shareX`Core fonksiyonu kaynağı KENDİSİ
 * sorgulayıp doğruladıktan (§14 "server re-derives the truth") SONRA burayı
 * çağırır. `unique(*_id)` ihlalini (§6 duplicate-source) buradan tek yerden
 * yakalayıp domain hatasına çevirir.
 */
async function insertPost(
  tx: RlsTx,
  actorUserId: string,
  postType: Exclude<PostType, "manual">,
  provenance: ProvenanceColumns,
  verifiedSnapshot: VerifiedSnapshot,
  caption: string | null,
  visibility: PostVisibility,
  discovery: DiscoveryProjection = {},
): Promise<SocialPost> {
  let inserted: { id: string } | undefined;
  try {
    [inserted] = await tx
      .insert(socialPosts)
      .values({
        userId: actorUserId,
        postType,
        caption,
        visibility,
        studySessionId: provenance.studySessionId ?? null,
        topicProgressId: provenance.topicProgressId ?? null,
        examId: provenance.examId ?? null,
        dailyMetricsId: provenance.dailyMetricsId ?? null,
        subjectId: discovery.subjectId ?? null,
        topicId: discovery.topicId ?? null,
        verifiedSnapshot,
      })
      .returning({ id: socialPosts.id });
  } catch (err) {
    if (
      causeChainIncludes(err, "social_posts_study_session_id_key") ||
      causeChainIncludes(err, "social_posts_topic_progress_id_key") ||
      causeChainIncludes(err, "social_posts_exam_id_key") ||
      causeChainIncludes(err, "social_posts_daily_metrics_id_key")
    ) {
      throw new DomainError(duplicateSourceMessage(postType));
    }
    throw err;
  }

  // SOCIAL-S12B §2/§8 — caption metnindeki @mention'lar, kaynak INSERT ile
  // AYNI transaction'da kalıcılaştırılır (atomiklik). Post türünden BAĞIMSIZ:
  // caption HER post_type için serbest metindir (verified snapshot ALANLARI
  // DEĞİL) — mention'lar yalnızca "verified" post'larda ANLAMSIZ bir kısıtlama
  // olurdu.
  await persistSocialMentionsCore(tx, actorUserId, inserted.id, null, caption);

  return getSocialPostCore(tx, actorUserId, inserted.id);
}

/**
 * SOCIAL-S7A — Canonical single-post read model. Tek SQL sorgusu (N+1 yok),
 * `social_profiles` JOIN'li ve `social_post_likes` EXISTS alt-sorgulu
 * (`viewerHasLiked`). RLS `select_visible` politikası görünürlüğü
 * satır bazında denetler — gizli/engellenmiş gönderiler için "Gönderi
 * bulunamadı." döner (anti-oracle/IDOR koruması).
 */
export async function getSocialPostCore(tx: RlsTx, viewerUserId: string, postId: string): Promise<SocialPost> {
  const [row] = await tx
    .select(buildPostSelectColumns(viewerUserId))
    .from(socialPosts)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPosts.userId))
    .where(eq(socialPosts.id, postId));
  if (!row) throw new DomainError("Gönderi bulunamadı.");
  return toSocialPost(row);
}

export type ShareOptions = { caption?: string | null; visibility?: PostVisibility };

/**
 * §11/§20 — kaynak `study_sessions` satırı actor'a AİT OLARAK yeniden
 * sorgulanır (`and(id, userId)`) — bu, service-role bağlamında RLS'in
 * YAPMADIĞI sahiplik kontrolünü BURADA açıkça yapar (bkz. dosya-üstü genel
 * yorum, `application/social/posts.ts` service-role gerekçesi).
 */
export async function shareStudySessionCore(
  tx: RlsTx,
  actorUserId: string,
  studySessionId: string,
  opts: ShareOptions = {},
): Promise<SocialPost> {
  const [session] = await tx
    .select({
      subjectId: studySessions.subjectId,
      topicId: studySessions.topicId,
      questionCount: studySessions.questionCount,
      correct: studySessions.correct,
      wrong: studySessions.wrong,
      blank: studySessions.blank,
      date: studySessions.date,
    })
    .from(studySessions)
    .where(and(eq(studySessions.id, studySessionId), eq(studySessions.userId, actorUserId)));
  if (!session) throw new DomainError("Çalışma kaydı bulunamadı.");

  const snapshot: StudySessionSnapshot = { ...session };
  const caption = normalizeCaption(opts.caption);

  return insertPost(
    tx,
    actorUserId,
    "study_session",
    { studySessionId },
    snapshot,
    caption,
    opts.visibility ?? "public",
    { subjectId: session.subjectId, topicId: session.topicId },
  );
}

/** §11/§21 — tamamlanma doğruluğu SADECE `user_topic_progress.is_completed`ten okunur (§21 "do not use a stale/deprecated field"). */
export async function shareTopicCompletionCore(
  tx: RlsTx,
  actorUserId: string,
  topicId: string,
  opts: ShareOptions = {},
): Promise<SocialPost> {
  const [progress] = await tx
    .select({ id: userTopicProgress.id, isCompleted: userTopicProgress.isCompleted, subjectId: topics.subjectId })
    .from(userTopicProgress)
    .innerJoin(topics, eq(topics.id, userTopicProgress.topicId))
    .where(and(eq(userTopicProgress.topicId, topicId), eq(userTopicProgress.userId, actorUserId)));
  if (!progress) throw new DomainError("Konu ilerlemesi bulunamadı.");
  if (!progress.isCompleted) throw new DomainError("Bu konu henüz tamamlanmadı.");

  const snapshot: TopicCompletedSnapshot = { topicId, subjectId: progress.subjectId };
  const caption = normalizeCaption(opts.caption);

  return insertPost(
    tx,
    actorUserId,
    "topic_completed",
    { topicProgressId: progress.id },
    snapshot,
    caption,
    opts.visibility ?? "public",
    { subjectId: progress.subjectId, topicId },
  );
}

/**
 * §11/§22 — net BURADA yeniden hesaplanmaz; `exam_subject_results.net`
 * (DB generated column, `domain/net.ts`teki AYNI formül) toplanır — "ikinci
 * bir net formülü yok" (§22).
 */
export async function shareExamResultCore(
  tx: RlsTx,
  actorUserId: string,
  examId: string,
  opts: ShareOptions = {},
): Promise<SocialPost> {
  const [exam] = await tx
    .select({ name: exams.name, type: exams.type, totalQuestions: exams.totalQuestions })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.userId, actorUserId)));
  if (!exam) throw new DomainError("Deneme bulunamadı.");

  const [agg] = await tx
    .select({
      totalCorrect: sql<number>`coalesce(sum(${examSubjectResults.correct}), 0)`.mapWith(Number),
      totalWrong: sql<number>`coalesce(sum(${examSubjectResults.wrong}), 0)`.mapWith(Number),
      totalBlank: sql<number>`coalesce(sum(${examSubjectResults.blank}), 0)`.mapWith(Number),
      totalNet: sql<number>`coalesce(sum(${examSubjectResults.net}), 0)`.mapWith(Number),
    })
    .from(examSubjectResults)
    .where(eq(examSubjectResults.examId, examId));

  const snapshot: ExamResultSnapshot = {
    examId,
    examName: exam.name,
    examType: exam.type,
    totalQuestions: exam.totalQuestions,
    totalCorrect: agg.totalCorrect,
    totalWrong: agg.totalWrong,
    totalBlank: agg.totalBlank,
    totalNet: agg.totalNet,
  };
  const caption = normalizeCaption(opts.caption);

  return insertPost(tx, actorUserId, "exam_result", { examId }, snapshot, caption, opts.visibility ?? "public");
}

/**
 * §11/§23 — seri, `daily_metrics.streak`ten (nightly `report.ts`nin
 * kanonik `computeStreakEndingAt` çıktısı) okunur; burada YENİDEN
 * HESAPLANMAZ. En güncel (en yeni tarihli) satır "mevcut seri" kabul edilir.
 */
export async function shareCurrentStreakCore(tx: RlsTx, actorUserId: string, opts: ShareOptions = {}): Promise<SocialPost> {
  const [latest] = await tx
    .select({ id: dailyMetrics.id, streak: dailyMetrics.streak, date: dailyMetrics.date })
    .from(dailyMetrics)
    .where(eq(dailyMetrics.userId, actorUserId))
    .orderBy(desc(dailyMetrics.date))
    .limit(1);
  if (!latest) throw new DomainError("Henüz bir seri (streak) kaydı yok.");
  if (latest.streak <= 0) throw new DomainError("Paylaşılacak aktif bir seri yok.");

  const snapshot: StreakSnapshot = { streakDays: latest.streak, asOfDate: latest.date };
  const caption = normalizeCaption(opts.caption);

  return insertPost(tx, actorUserId, "streak", { dailyMetricsId: latest.id }, snapshot, caption, opts.visibility ?? "public");
}

export type CreateManualPostInput = { caption: string; visibility: PostVisibility };

/** §12 — doğrulanmış hiçbir veri TAŞIMAZ (`verified` her zaman false, tüm provenance NULL, DB CHECK bunu zorlar). */
export async function createManualPostCore(tx: RlsTx, actorUserId: string, input: CreateManualPostInput): Promise<SocialPost> {
  const caption = normalizeCaption(input.caption);
  if (!caption) throw new DomainError("Metin gönderisi boş olamaz.");

  const [inserted] = await tx
    .insert(socialPosts)
    .values({ userId: actorUserId, postType: "manual", caption, visibility: input.visibility })
    .returning({ id: socialPosts.id });

  // SOCIAL-S12B §2/§8 — `insertPost`in AYNI mention-kalıcılık adımı; manuel
  // post'lar `insertPost`i KULLANMADIĞINDAN (verified provenance/snapshot
  // taşımaz) burada AYRICA çağrılır.
  await persistSocialMentionsCore(tx, actorUserId, inserted.id, null, caption);

  return getSocialPostCore(tx, actorUserId, inserted.id);
}

export async function deletePostCore(tx: RlsTx, actorUserId: string, postId: string): Promise<void> {
  const [deleted] = await tx
    .delete(socialPosts)
    .where(and(eq(socialPosts.id, postId), eq(socialPosts.userId, actorUserId)))
    .returning({ id: socialPosts.id });
  if (!deleted) throw new DomainError("Gönderi bulunamadı.");
}

export type PostPage = ListPage<SocialPost>;

/**
 * §11/§13/§18/§27 — tek sorgu, `social_profiles` join'li (yazar bilgisi
 * için per-post ayrı sorgu YOK). Görünürlük filtrelemesi BURADA tekrar
 * uygulanmaz — RLS'in `select_visible` politikası (owner/public-public/
 * accepted-follow/block) satır bazında zaten uygular; bu da S1'deki
 * "followers listesi" hesap-seviyeli kapısından FARKLI olarak doğru
 * davranıştır — bir kullanıcının gönderileri KARMA görünürlükte olabilir
 * (bazısı public, bazısı yalnızca-takipçi), tek bir "bu hesap kapalı"
 * hatası yanlış olurdu.
 */
export async function getUserPostsCore(
  tx: RlsTx,
  viewerUserId: string,
  targetUserId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<PostPage> {
  const limit = clampLimit(opts.limit);
  const conditions = [eq(socialPosts.userId, targetUserId)];
  if (opts.cursor) {
    const cursor = decodeCreatedAtIdCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialPosts.createdAt, cursor.createdAt),
        and(eq(socialPosts.createdAt, cursor.createdAt), lt(socialPosts.id, cursor.id)),
      )!,
    );
  }

  const rows = await tx
    .select(buildPostSelectColumns(viewerUserId))
    .from(socialPosts)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPosts.userId))
    .where(and(...conditions))
    .orderBy(desc(socialPosts.createdAt), desc(socialPosts.id))
    .limit(limit + 1);

  return paginateByCreatedAtId(rows.map(toSocialPost), limit);
}
