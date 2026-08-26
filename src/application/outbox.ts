import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { domainOutbox } from "@/db/schema";

/**
 * DB-SCALE-B — transactional outbox işleme API'si. SUNUCU/worker-ONLY:
 * hiçbir Server Action bu modülü import ETMEZ, tarayıcıya asla erişim
 * yolu yoktur (§9/§12 — RLS zaten `authenticated`/`anon`i engeller, bu
 * modül AYRICA hiçbir "use server" kabuğuna sarılmaz).
 *
 * §13/§16 — çağıran HER ZAMAN service-role `db.transaction()` (PRIMARY,
 * `db/client.ts`) kullanmalıdır — `withRlsReadDb` (DB-SCALE-A) ASLA. Bu
 * modülün kendisi hangi bağlantıyı kullandığını zorlamaz (Core fonksiyonları
 * gibi bir `tx` alır) — çağıranın disiplinidir; bkz. gelecekteki worker
 * entegrasyonu ve bu fazın entegrasyon testleri (yalnızca `db.transaction`
 * ile çağrılır, hiçbir yerde `withRlsReadDb` ile DEĞİL).
 */

const DEFAULT_BATCH_SIZE = 50;
const MAX_BATCH_SIZE = 200;
/** §11 — sınırlı, temizlenmiş hata metni; stack trace/sır asla saklanmaz. */
const MAX_LAST_ERROR_LENGTH = 500;

function clampBatchSize(limit: number | undefined): number {
  if (!limit || limit < 1) return DEFAULT_BATCH_SIZE;
  return Math.min(Math.trunc(limit), MAX_BATCH_SIZE);
}

export type OutboxEvent = typeof domainOutbox.$inferSelect;

/**
 * §9/§10 — sınırlı batch (varsayılan 50, azami 200, sınırsız SELECT YOK),
 * `FOR UPDATE SKIP LOCKED` ile güvenli claim: paralel bir worker ZATEN
 * kilitli bir satırı BEKLEMEZ, atlar — iki worker aynı olayı asla eşzamanlı
 * claim edemez (§10, entegrasyon testinde kanıtlanmıştır). Sıralama yalnızca
 * `created_at, id` (§8 — global sıralama sözü YOK, yalnızca bu).
 */
export async function claimOutboxBatch(tx: RlsTx, opts: { limit?: number } = {}): Promise<OutboxEvent[]> {
  const limit = clampBatchSize(opts.limit);
  return tx
    .select()
    .from(domainOutbox)
    .where(isNull(domainOutbox.processedAt))
    .orderBy(asc(domainOutbox.createdAt), asc(domainOutbox.id))
    .limit(limit)
    .for("update", { skipLocked: true });
}

/** İdempotent — zaten işlenmiş bir olay için `processed_at` YENİDEN YAZILMAZ (ilk işlenme anını korur, S5'in `markNotificationReadCore`iyle AYNI ilke). */
export async function markOutboxProcessed(tx: RlsTx, eventId: string): Promise<void> {
  await tx
    .update(domainOutbox)
    .set({ processedAt: sql`now()` })
    .where(and(eq(domainOutbox.id, eventId), isNull(domainOutbox.processedAt)));
}

function sanitizeOutboxError(rawError: string): string {
  return rawError.replace(/\s+/g, " ").trim().slice(0, MAX_LAST_ERROR_LENGTH);
}

/** §11 — `processed_at` NULL kalır (gelecekteki bir retry worker'ı yeniden claim edebilir), `attempt_count` artar, `last_error` sınırlı/temizlenmiş metin. Bu fazda otomatik/sonsuz retry döngüsü YOK. */
export async function markOutboxFailed(tx: RlsTx, eventId: string, errorMessage: string): Promise<void> {
  await tx
    .update(domainOutbox)
    .set({ attemptCount: sql`${domainOutbox.attemptCount} + 1`, lastError: sanitizeOutboxError(errorMessage) })
    .where(eq(domainOutbox.id, eventId));
}
