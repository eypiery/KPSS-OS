import { and, desc, eq, lt, or } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialBlocks, socialFollows, socialProfiles } from "@/db/schema";
import { DomainError } from "@/application/safe-error";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

function clampLimit(limit: number | undefined): number {
  if (!limit || limit < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.trunc(limit), MAX_PAGE_SIZE);
}

export type ListPage<T> = { items: T[]; nextCursor: string | null };

function encodeCursor(createdAt: Date, userId: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${userId}`, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { createdAt: Date; userId: string } {
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }
  const [iso, userId] = decoded.split("|");
  const createdAt = iso ? new Date(iso) : null;
  if (!userId || !createdAt || Number.isNaN(createdAt.getTime())) {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }
  return { createdAt, userId };
}

function toPage<T>(rows: T[], limit: number, cursorOf: (row: T) => string): ListPage<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? cursorOf(items[items.length - 1]) : null;
  return { items, nextCursor };
}

/** referential-integrity.test.ts'in aynı deseni — postgres-js hatası `.cause` zincirinde yaşar, üst seviye Error.message'ta değil. */
function causeChainIncludes(err: unknown, needle: string): boolean {
  let current: unknown = err;
  while (current instanceof Error) {
    if (current.message.includes(needle)) return true;
    current = current.cause;
  }
  return false;
}

async function assertNotBlockedByActor(tx: RlsTx, actorUserId: string, targetUserId: string): Promise<void> {
  const [row] = await tx
    .select({ blockedUserId: socialBlocks.blockedUserId })
    .from(socialBlocks)
    .where(and(eq(socialBlocks.blockerUserId, actorUserId), eq(socialBlocks.blockedUserId, targetUserId)));
  if (row) {
    throw new DomainError("Bu kullanıcıyı engellediniz. Takip etmek için önce engeli kaldırın.");
  }
}

/**
 * S1 §9/§10 — hedefin kendisini engellediği yön RLS gereği bu oturumdan
 * SELECT edilemez (bkz. `db/schema/social/block.ts` dosya-üstü yorumu); o
 * yön yalnızca migration 0038'in SECURITY DEFINER guard trigger'ı tarafından
 * INSERT anında reddedilir. Buradaki mesaj BİLİNÇLİ OLARAK jenerik — "sizi
 * engellediler" bilgisini engellenen tarafa sızdırmaz.
 */
function isBlockGuardViolation(err: unknown): boolean {
  return causeChainIncludes(err, "taraflar arasında bir engelleme mevcut");
}

export type FollowState = { status: "pending" | "accepted" };

export async function followOrRequestCore(tx: RlsTx, actorUserId: string, targetUserId: string): Promise<FollowState> {
  if (actorUserId === targetUserId) throw new DomainError("Kendinizi takip edemezsiniz.");

  const [target] = await tx
    .select({ visibility: socialProfiles.accountVisibility })
    .from(socialProfiles)
    .where(eq(socialProfiles.userId, targetUserId));
  if (!target) throw new DomainError("Kullanıcı bulunamadı.");

  await assertNotBlockedByActor(tx, actorUserId, targetUserId);

  const initialStatus: "pending" | "accepted" = target.visibility === "private" ? "pending" : "accepted";

  let inserted: { status: "pending" | "accepted" } | undefined;
  try {
    [inserted] = await tx
      .insert(socialFollows)
      .values({ followerUserId: actorUserId, followingUserId: targetUserId, status: initialStatus })
      .onConflictDoNothing()
      .returning({ status: socialFollows.status });
  } catch (err) {
    if (isBlockGuardViolation(err)) throw new DomainError("Bu işlem şu anda gerçekleştirilemiyor.");
    throw err;
  }

  if (inserted) return inserted;

  // Çakışma — S1 §5/§8 "duplicate follow idempotent": zaten var olan satırın
  // GÜNCEL durumu döner, yeni bir satır oluşturulmaz/hata verilmez.
  const [existing] = await tx
    .select({ status: socialFollows.status })
    .from(socialFollows)
    .where(and(eq(socialFollows.followerUserId, actorUserId), eq(socialFollows.followingUserId, targetUserId)));
  return existing;
}

/** unfollow VE cancel aynı işlemdir (S1 §9/§11 `unfollowOrCancel`) — durum ne olursa olsun kendi giden ilişkini silme. İdempotent: satır yoksa sessizce başarılı sayılır. */
export async function unfollowOrCancelCore(tx: RlsTx, actorUserId: string, targetUserId: string): Promise<void> {
  await tx
    .delete(socialFollows)
    .where(and(eq(socialFollows.followerUserId, actorUserId), eq(socialFollows.followingUserId, targetUserId)));
}

export async function acceptFollowRequestCore(tx: RlsTx, actorUserId: string, followerUserId: string): Promise<void> {
  const [updated] = await tx
    .update(socialFollows)
    .set({ status: "accepted" })
    .where(
      and(
        eq(socialFollows.followerUserId, followerUserId),
        eq(socialFollows.followingUserId, actorUserId),
        eq(socialFollows.status, "pending"),
      ),
    )
    .returning({ followerUserId: socialFollows.followerUserId });
  if (!updated) throw new DomainError("Bekleyen bir takip isteği bulunamadı.");
}

export async function rejectFollowRequestCore(tx: RlsTx, actorUserId: string, followerUserId: string): Promise<void> {
  const [deleted] = await tx
    .delete(socialFollows)
    .where(
      and(
        eq(socialFollows.followerUserId, followerUserId),
        eq(socialFollows.followingUserId, actorUserId),
        eq(socialFollows.status, "pending"),
      ),
    )
    .returning({ followerUserId: socialFollows.followerUserId });
  if (!deleted) throw new DomainError("Bekleyen bir takip isteği bulunamadı.");
}

export async function blockUserCore(tx: RlsTx, actorUserId: string, targetUserId: string): Promise<void> {
  if (actorUserId === targetUserId) throw new DomainError("Kendinizi engelleyemezsiniz.");

  // S1 §10 "on block: remove follow A→B, remove follow B→A, remove pending
  // requests in both directions" — tek, koşulsuz (durum filtresiz) DELETE
  // her üç gereksinimi de aynı anda karşılar (bu tabloda accepted/pending
  // AYNI satır uzayını paylaşıyor, bkz. follow.ts dosya-üstü yorumu).
  await tx
    .delete(socialFollows)
    .where(
      or(
        and(eq(socialFollows.followerUserId, actorUserId), eq(socialFollows.followingUserId, targetUserId)),
        and(eq(socialFollows.followerUserId, targetUserId), eq(socialFollows.followingUserId, actorUserId)),
      ),
    );

  await tx
    .insert(socialBlocks)
    .values({ blockerUserId: actorUserId, blockedUserId: targetUserId })
    .onConflictDoNothing();
}

export async function unblockUserCore(tx: RlsTx, actorUserId: string, targetUserId: string): Promise<void> {
  await tx
    .delete(socialBlocks)
    .where(and(eq(socialBlocks.blockerUserId, actorUserId), eq(socialBlocks.blockedUserId, targetUserId)));
}

export type RelationListItem = {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  since: Date;
};

async function assertListViewable(tx: RlsTx, viewerUserId: string, targetUserId: string): Promise<void> {
  if (viewerUserId === targetUserId) return;
  const [target] = await tx
    .select({ visibility: socialProfiles.accountVisibility })
    .from(socialProfiles)
    .where(eq(socialProfiles.userId, targetUserId));
  if (!target) throw new DomainError("Kullanıcı bulunamadı.");
  if (target.visibility === "private") {
    throw new DomainError("Bu hesap gizli; takipçi/takip listesini yalnızca hesap sahibi görebilir.");
  }
}

export type PageOptions = { cursor?: string; limit?: number };

/** S1 §16 "followers: WHERE following_user_id = ?" — `social_follows_following_idx`i kullanır. */
export async function getFollowersCore(
  tx: RlsTx,
  viewerUserId: string,
  targetUserId: string,
  opts: PageOptions = {},
): Promise<ListPage<RelationListItem>> {
  await assertListViewable(tx, viewerUserId, targetUserId);
  const limit = clampLimit(opts.limit);

  const conditions = [eq(socialFollows.followingUserId, targetUserId), eq(socialFollows.status, "accepted")];
  if (opts.cursor) {
    const cursor = decodeCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialFollows.createdAt, cursor.createdAt),
        and(eq(socialFollows.createdAt, cursor.createdAt), lt(socialFollows.followerUserId, cursor.userId)),
      )!,
    );
  }

  const rows = await tx
    .select({
      userId: socialFollows.followerUserId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      avatarUrl: socialProfiles.avatarUrl,
      since: socialFollows.createdAt,
    })
    .from(socialFollows)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialFollows.followerUserId))
    .where(and(...conditions))
    .orderBy(desc(socialFollows.createdAt), desc(socialFollows.followerUserId))
    .limit(limit + 1);

  return toPage(rows, limit, (row) => encodeCursor(row.since, row.userId));
}

/** S1 §16 "following: WHERE follower_user_id = ?" — `social_follows_follower_idx`i kullanır. */
export async function getFollowingCore(
  tx: RlsTx,
  viewerUserId: string,
  targetUserId: string,
  opts: PageOptions = {},
): Promise<ListPage<RelationListItem>> {
  await assertListViewable(tx, viewerUserId, targetUserId);
  const limit = clampLimit(opts.limit);

  const conditions = [eq(socialFollows.followerUserId, targetUserId), eq(socialFollows.status, "accepted")];
  if (opts.cursor) {
    const cursor = decodeCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialFollows.createdAt, cursor.createdAt),
        and(eq(socialFollows.createdAt, cursor.createdAt), lt(socialFollows.followingUserId, cursor.userId)),
      )!,
    );
  }

  const rows = await tx
    .select({
      userId: socialFollows.followingUserId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      avatarUrl: socialProfiles.avatarUrl,
      since: socialFollows.createdAt,
    })
    .from(socialFollows)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialFollows.followingUserId))
    .where(and(...conditions))
    .orderBy(desc(socialFollows.createdAt), desc(socialFollows.followingUserId))
    .limit(limit + 1);

  return toPage(rows, limit, (row) => encodeCursor(row.since, row.userId));
}

export type PendingDirection = "incoming" | "outgoing";

/**
 * S1 §16 "pending requests addressed to user" (incoming) + "outgoing pending
 * requests" — her ikisi de aynı iki index'ten (`social_follows_following_idx`
 * / `social_follows_follower_idx`) karşılanır, yön yalnızca hangi kolonun
 * sabitlendiğini belirler. Her zaman ARAYANIN KENDİ istekleri — bir hedef
 * parametresi YOK (S1 §12 "actor identity server-derived").
 */
export async function getPendingFollowRequestsCore(
  tx: RlsTx,
  actorUserId: string,
  direction: PendingDirection,
  opts: PageOptions = {},
): Promise<ListPage<RelationListItem>> {
  const limit = clampLimit(opts.limit);
  const otherUserCol = direction === "incoming" ? socialFollows.followerUserId : socialFollows.followingUserId;
  const fixedCol = direction === "incoming" ? socialFollows.followingUserId : socialFollows.followerUserId;

  const conditions = [eq(fixedCol, actorUserId), eq(socialFollows.status, "pending")];
  if (opts.cursor) {
    const cursor = decodeCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialFollows.createdAt, cursor.createdAt),
        and(eq(socialFollows.createdAt, cursor.createdAt), lt(otherUserCol, cursor.userId)),
      )!,
    );
  }

  const rows = await tx
    .select({
      userId: otherUserCol,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      avatarUrl: socialProfiles.avatarUrl,
      since: socialFollows.createdAt,
    })
    .from(socialFollows)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, otherUserCol))
    .where(and(...conditions))
    .orderBy(desc(socialFollows.createdAt), desc(otherUserCol))
    .limit(limit + 1);

  return toPage(rows, limit, (row) => encodeCursor(row.since, row.userId));
}
