import { and, asc, eq, gt, ne, or, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialReports } from "@/db/schema/legacy";
import { causeChainIncludes, DomainError } from "@/application/safe-error";
import { decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";
import {
  isValidReportStatusTransition,
  type ReportReason,
  type ReportStatus,
  type ReportTargetType,
} from "@/domain/social/reports";

/**
 * SOCIAL-S9A — abuse report / moderation foundation.
 *
 * `createSocialReportCore` normal kullanıcı akışıdır: `reportSocialContent`
 * (`actions/social/reports.ts`) → `withRlsDb` → burası. `getPendingSocialReportsCore`/
 * `getSocialReportByIdCore`/`transitionSocialReportStatusCore` İSE
 * `application/outbox.ts`in (DB-SCALE-B) BİREBİR AYNI ilkesiyle İÇ/GÜVENİLİR
 * fonksiyonlardır: HİÇBİR "use server" action bunları import ETMEZ, hiçbir
 * tarayıcı erişim yolu yoktur. Yetkilendirme iki bağımsız katmanla sağlanır:
 * (1) DB — `social_reports` üzerinde `authenticated`e UPDATE/DELETE için
 * HİÇBİR RLS politikası yok (tablo-seviyeli grant AYRICA kaldırılmış);
 * SELECT için TEK politika (`select_own_report`, `reporter_user_id =
 * auth.uid()`) + yalnızca 5 kolonluk dar bir grant vardır (migration 0046,
 * Postgres'in `INSERT ... RETURNING` için SELECT ayrıcalığı gerektirmesinin
 * bir sonucu — `createSocialReportCore` aşağıda bunu KULLANIR). Ne bu dar
 * SELECT yolu ne UPDATE/DELETE yokluğu, `getPendingSocialReportsCore`/
 * `getSocialReportByIdCore`/`transitionSocialReportStatusCore`e gerçek bir
 * kullanıcı oturumuyla ulaşılabileceği anlamına gelmez — bu üçü asla
 * `withRlsDb`/`withRlsReadDb` ile çağrılmaz; (2) çağrı yeri — bu üç fonksiyon yalnızca service-role
 * `db.transaction()` ile, güvenilir bir sunucu bağlamından (gelecekteki
 * admin/staff yüzeyi veya doğrudan bu fazın entegrasyon testleri)
 * çağrılmalıdır. Bu proje şu an genel bir "app role" (admin/moderator)
 * KAVRAMI TAŞIMIYOR (bkz. `db/schema/profiles.ts`ün P2-A yorumu) — yeni bir
 * client-controlled/DB rol sütunu İCAT ETMEK yerine mevcut "service-role =
 * güvenilir" sınırı reuse edilir (spec §9 "Do NOT invent a new client-
 * controlled admin flag").
 */

export type SocialReport = typeof socialReports.$inferSelect;
export type SocialReportPage = ListPage<SocialReport>;

const REPORT_QUEUE_DEFAULT_LIMIT = 50;
const REPORT_QUEUE_MAX_LIMIT = 200;

function clampReportQueueLimit(limit: number | undefined): number {
  if (!limit || limit < 1) return REPORT_QUEUE_DEFAULT_LIMIT;
  return Math.min(Math.trunc(limit), REPORT_QUEUE_MAX_LIMIT);
}

/** `bookmarkPostCore`in (S7B) AYNI anti-oracle deseni — hedef gizli/yok/desteklenmeyen türde olsun, TEK jenerik mesaj (hangi dalın başarısız olduğunu SIZDIRMAZ). */
function isHiddenOrMissingTargetError(err: unknown): boolean {
  return causeChainIncludes(err, "row-level security policy");
}

export type CreateSocialReportInput = {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string | null;
};

/**
 * §5/§7/§8 — hedef görünürlüğü DB'de (RLS `insert_own_report`, migration
 * 0046) transitively uygulanır, burada YİNELENMEZ. §7 yinelenen-aktif-rapor
 * bastırması `on conflict ... where ... do nothing` ile SESSİZCE (hata
 * FIRLATMADAN) çözülür — bu BİLİNÇLİ bir tercih: bir Postgres hatası
 * fırlatıp yakalamak aynı transaction'ı ABORT EDER (savepoint olmadan
 * içinde başka sorgu çalıştırılamaz); `on conflict` ise hiç hata üretmez,
 * bu yüzden aynı transaction içinde güvenle "var olan aktif raporu" geri
 * okuyabiliriz (test 27/28 "same transaction" gereksinimiyle de tutarlı —
 * tek bir statement, tek bir outcome).
 *
 * Dönüş TEK KOLONA (`id`) sınırlıdır — `authenticated` rolü bu tabloda
 * yalnızca `id/reporter_user_id/target_type/target_id/status` için SELECT
 * ayrıcalığına sahiptir (migration 0046, "least-privilege column grant"),
 * `reason`/`details`/`reviewed_at`/`reviewed_by` bu rol için hiç GRANT
 * edilmedi — burada `.returning()`/`.select()` TÜM kolonları istese bile
 * "permission denied" alırdı. `reportSocialContent` (actions/social/
 * reports.ts) zaten yalnızca `{id}` döndürür; bu tip daralması o sözleşmeyi
 * DB seviyesinde de tutarlı kılar.
 */
export async function createSocialReportCore(
  tx: RlsTx,
  actorUserId: string,
  input: CreateSocialReportInput,
): Promise<{ id: string }> {
  try {
    const [inserted] = await tx
      .insert(socialReports)
      .values({
        reporterUserId: actorUserId,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details ?? null,
      })
      .onConflictDoNothing({
        target: [socialReports.reporterUserId, socialReports.targetType, socialReports.targetId],
        where: sql`${socialReports.status} = 'pending' or ${socialReports.status} = 'reviewing'`,
      })
      .returning({ id: socialReports.id });

    if (inserted) return inserted;

    const [existingActive] = await tx
      .select({ id: socialReports.id })
      .from(socialReports)
      .where(
        and(
          eq(socialReports.reporterUserId, actorUserId),
          eq(socialReports.targetType, input.targetType),
          eq(socialReports.targetId, input.targetId),
          or(eq(socialReports.status, "pending"), eq(socialReports.status, "reviewing")),
        ),
      )
      .limit(1);
    if (existingActive) return existingActive;

    throw new DomainError("Bildirim oluşturulamadı.");
  } catch (err) {
    if (isHiddenOrMissingTargetError(err)) throw new DomainError("Bu içerik bildirilemiyor.");
    throw err;
  }
}

/**
 * §9 — İÇ/GÜVENİLİR: bekleyen moderasyon kuyruğu. `(created_at, id)` ARTAN
 * (§14 "choose one stable queue convention" — en eski rapor önce, klasik
 * FIFO abuse-kuyruğu). Varsayılan 50, azami 200 (§14) — `clampLimit`
 * (pagination.ts, varsayılan 20/azami 50) BİLEREK reuse EDİLMEZ: bu farklı
 * bir sınır sözleşmesidir, paylaşılan sabiti değiştirmek TÜM diğer
 * çağıranları (bookmarks/feed/discovery/comments) etkilerdi.
 */
export async function getPendingSocialReportsCore(
  tx: RlsTx,
  opts: { cursor?: string; limit?: number } = {},
): Promise<SocialReportPage> {
  const limit = clampReportQueueLimit(opts.limit);
  const conditions = [eq(socialReports.status, "pending")];
  if (opts.cursor) {
    const cursor = decodeCreatedAtIdCursor(opts.cursor);
    // `encodeCreatedAtIdCursor` (pagination.ts) `Date.toISOString()` ile
    // MİLİSANİYEYE yuvarlar (Postgres `timestamptz` mikrosaniye hassasiyeti
    // taşır). Bu, paylaşılan modülün TÜM diğer çağıranlarında (DESC + `lt`)
    // ZARARSIZDIR — aşağı yuvarlama `lt` için güvenli taraftadır. AMA bu
    // kuyruk ASC + `gt` kullanır: sınır satırının kendi GERÇEK (kayıp
    // hassasiyetli) createdAt'i, kendi YUVARLANMIŞ imlecinden `gt` ile HER
    // ZAMAN "büyük" görünür, bu yüzden imleç satırı bir SONRAKİ sayfada
    // KENDİSİYLE tekrar eşleşir (ampirik olarak keşfedildi — bkz. sonraki
    // sayfada imleç satırının tekrarı). `id` (kayıpsız, benzersiz) üzerinden
    // AÇIK bir hariç tutma bu asimetriyi kuyruk tarafında, paylaşılan
    // modülü DEĞİŞTİRMEDEN düzeltir — ondan SONRA gelen hiçbir satır
    // etkilenmez (imleç satırından "önce" sıralanan hiçbir satır zaten
    // ÖNCEKİ sayfada döndürülmüş olurdu).
    conditions.push(
      and(
        or(
          gt(socialReports.createdAt, cursor.createdAt),
          and(eq(socialReports.createdAt, cursor.createdAt), gt(socialReports.id, cursor.id)),
        )!,
        ne(socialReports.id, cursor.id),
      )!,
    );
  }

  const rows = await tx
    .select()
    .from(socialReports)
    .where(and(...conditions))
    .orderBy(asc(socialReports.createdAt), asc(socialReports.id))
    .limit(limit + 1);

  return paginateByCreatedAtId(rows, limit);
}

/** §9 — İÇ/GÜVENİLİR: tekil rapor detayı (durumdan bağımsız — kuyruk dışı `reviewing` bir raporun detayına da erişim gerekir). */
export async function getSocialReportByIdCore(tx: RlsTx, reportId: string): Promise<SocialReport | null> {
  const [row] = await tx.select().from(socialReports).where(eq(socialReports.id, reportId)).limit(1);
  return row ?? null;
}

/**
 * §10 — İÇ/GÜVENİLİR: durum geçişi. `moderatorUserId` HER ZAMAN çağıranın
 * (güvenilir sunucu bağlamı) sağladığı bir kimliktir, asla istemci girdisi
 * DEĞİLDİR (§10 "moderator identity must be server-derived"). Geçersiz
 * geçiş (`isValidReportStatusTransition`, `domain/social/reports.ts`) VEYA
 * yok-olan rapor `DomainError` fırlatır — otomatik moderasyon/içerik
 * müdahalesi bu fonksiyonun KAPSAMI DIŞINDADIR (§11), yalnızca rapor
 * satırının KENDİ durumu değişir.
 */
export async function transitionSocialReportStatusCore(
  tx: RlsTx,
  moderatorUserId: string,
  reportId: string,
  nextStatus: ReportStatus,
): Promise<SocialReport> {
  const current = await getSocialReportByIdCore(tx, reportId);
  if (!current) throw new DomainError("Rapor bulunamadı.");
  if (!isValidReportStatusTransition(current.status, nextStatus)) {
    throw new DomainError("Geçersiz durum geçişi.");
  }

  const [updated] = await tx
    .update(socialReports)
    .set({ status: nextStatus, reviewedAt: sql`now()`, reviewedBy: moderatorUserId })
    .where(eq(socialReports.id, reportId))
    .returning();
  return updated;
}
