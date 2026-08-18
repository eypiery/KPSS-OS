import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import {
  decideNightlyRunStatus,
  getPendingWorkItems,
  PER_USER_CATCHUP_LIMIT,
  processRefreshCandidates,
  processWorkItems,
} from "@/application/cron";

/**
 * Bölüm 21.1 — tek cron rotası: gece kapanışı. `CRON_SECRET` header
 * doğrulaması olmadan çalışmaz (Vercel Cron'un otomatik gönderdiği
 * `Authorization: Bearer <CRON_SECRET>` standart başlığı).
 *
 * P1-G — çok-kullanıcılı, bounded/fair invocation. `env.OWNER_USER_ID`'in
 * TEK ÇAĞRISI kaldırıldı (RT2-07'nin "user_id her zaman açıkça verilir"
 * ilkesi artık `getPendingWorkItems`/`getRefreshCandidates`'ten gelen gerçek
 * kullanıcı kimlikleriyle karşılanıyor — `env.OWNER_USER_ID` hâlâ seed
 * script'leri için `lib/env.ts`'te zorunlu, ama bu route artık onu
 * KULLANMIYOR, bkz. P1-G final rapor "Exact Commit").
 *
 * P1-G Exit Gate #3 — eski koşulsuz/sınırsız `getActiveUserIds()` refresh
 * döngüsü kaldırıldı (`processRefreshCandidates` yerine geçti, bkz.
 * cron.ts). Route artık iki bounded/fair akışı SIRALI çalıştırır: önce
 * close-backlog (`processWorkItems`), sonra refresh (`processRefreshCandidates`)
 * — `routeStartMs` her ikisinin PAYLAŞTIĞI tek referans noktasıdır, close
 * fazının ne kadar bütçe tükettiği refresh'in soft-deadline kontrolüne
 * otomatik yansır (final audit "Time Budget" — "Soft deadline route
 * başlangıcından itibaren ölçülmeli, refresh loop başlangıcından değil").
 *
 * `maxDuration`: `TOTAL_BATCH_LIMIT` bu bütçeye göre muhafazakâr seçilmiştir
 * (bkz. cron.ts `getPendingWorkItems` yorumu + final rapor "Batch Limit").
 * `REFRESH_SOFT_DEADLINE_MS` (cron.ts) aynı 60sn'lik bütçeyi paylaşır.
 */
export const maxDuration = 60;

/**
 * P1-G Faz 11 — operational tuning constant, correctness'a bağlı DEĞİL.
 * Gerçek Supabase üzerinde canlı OWNER verisini mutate etmeden ölçüm
 * altyapısı kurulamadığından (kısıt: "canlı OWNER verisini mutate ederek
 * benchmark yapma"), kesin bir per-work-item/per-refresh süresi bu turda
 * ÖLÇÜLMEDİ — uydurma bir precision (ör. "büyük ölçekte X00 kullanıcıya
 * kadar güvenli") iddia edilmiyor. Bunun yerine muhafazakâr, küçük bir
 * başlangıç sabiti seçildi: entegrasyon testlerinde (`cron.integration.
 * test.ts`, `insights-cron.integration.test.ts`) gerçek Supabase'e karşı
 * gözlemlenen round-trip gecikmesi, TEK bir tam `runFullNightlyClosing`
 * koşusu için 45s güvenlik payı gerektirecek kadar yüksek olabiliyor — ve
 * `closeSingleDay` (yalnız devir+snapshot+mühür) bunun küçük bir alt
 * kümesidir. `maxDuration=60`'a karşı güvenli bir pay bırakmak için 10
 * work item ile başlanıyor. Bu sayı P1-G'nin correctness'ına bağlı DEĞİL —
 * yalnızca tek invocation'ın ne kadar backlog yakalayacağını sınırlar;
 * düşük kalırsa yakınsama daha çok gece sürer, yüksek kalırsa invocation
 * zaman aşımına yaklaşır. Gerçek trafik altında ölçülüp ayarlanmalıdır
 * (bkz. plan §9'un "kontrollü evrim tetikleyicisi" felsefesi).
 */
const TOTAL_BATCH_LIMIT = 10;

/**
 * Red Team Wave 2 — C-09 (CRON-01). Kimlik bilgisi karşılaştırması artık
 * SABİT ZAMANLI. Eski `authHeader !== \`Bearer ${env.CRON_SECRET}\`` bir
 * JS string karşılaştırmasıydı: ilk farklı byte'ta kısa devre yapar, yani
 * teorik olarak gözlemlenebilir bir zaman sızıntısı taşır.
 *
 * `crypto.timingSafeEqual` YALNIZCA eşit uzunluklu Buffer'lar kabul eder ve
 * uzunluk farkında kendisi throw eder — bu da uzunluğu bir yan kanal haline
 * getirir. Bu yüzden her iki taraf ÖNCE SHA-256'dan geçirilir; digest her
 * zaman 32 byte olduğundan karşılaştırma sabit boyutlu iki digest üzerinde
 * çalışır. Node'un yerleşik `node:crypto`su kullanılır — yeni bağımlılık YOK.
 *
 * NE GARANTİ EDİLİR (kesin kapsam):
 *   - Karşılaştırmanın KENDİSİ, secret'ın ön-eki eşleştikçe erken çıkmaz —
 *     yani "ilk N byte doğru" bilgisi zamanlamayla sızmaz.
 *   - Digest uzunlukları her zaman eşit olduğundan `timingSafeEqual`
 *     uzunluk farkı nedeniyle throw edemez.
 *
 * NE GARANTİ EDİLMEZ (bilinçli olarak abartılmıyor):
 *   - Hash'leme süresi saldırgan-kontrollü girdinin UZUNLUĞUNA bağlı
 *     kalmaya devam eder; yani operasyonun TAMAMI "girdi uzunluğundan
 *     bağımsız" DEĞİLDİR. Bu, secret'ın kendisi/ön-eki veya eşitlik
 *     hakkında bilgi vermez (yalnızca isteğin boyutunu yansıtır, ki o
 *     zaten saldırganın bildiği bir şeydir).
 *   - Genel kaynak sınırı burada değil, HTTP/runtime header boyut
 *     limitlerindedir; bu fonksiyon bir rate-limiter DEĞİLDİR.
 *
 * Ne beklenen ne sağlanan kimlik bilgisi (ne de türetilen hash) HİÇBİR
 * ZAMAN loglanmaz.
 */
function isAuthorizedCronRequest(authHeader: string | null): boolean {
  if (!authHeader) return false;
  const expected = createHash("sha256").update(`Bearer ${env.CRON_SECRET}`).digest();
  const provided = createHash("sha256").update(authHeader).digest();
  return timingSafeEqual(expected, provided);
}

export async function GET(request: Request) {
  const routeStartMs = Date.now();
  if (!isAuthorizedCronRequest(request.headers.get("authorization"))) {
    // C-09 gözlemlenebilirlik — yetkisiz cron denemeleri şu ana kadar hiçbir
    // iz bırakmıyordu (Red Team "Observability" tablosu). Minimal, güvenli,
    // yapılandırılmış tek satır: SIEM/rate-limit altyapısı YOK.
    // KASITLI OLARAK loglanmayanlar: Authorization değeri, CRON_SECRET,
    // türetilen hash ve saldırgan-kontrollü diğer header'lar.
    console.error("[cron:nightly] unauthorized", {
      event: "cron_unauthorized",
      route: "/api/cron/nightly",
      at: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let workItems: Awaited<ReturnType<typeof getPendingWorkItems>>;
  try {
    workItems = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, TOTAL_BATCH_LIMIT);
  } catch (err) {
    console.error("[cron:nightly] orchestration setup başarısız:", err);
    return NextResponse.json({ error: "Setup failed" }, { status: 500 });
  }

  // P1-G Faz 9 — aynı kullanıcının D günü not_closed dönerse, D+1 (aynı
  // invocation'da seçilmiş olsa bile) ÇALIŞTIRILMAZ (bkz. `processWorkItems`
  // yorumu, cron.ts) — DİĞER kullanıcılar etkilenmeden işlenmeye devam eder.
  const { closed, failed, skippedDependency } = await processWorkItems(workItems);

  // P1-G Exit Gate #3 — bounded/fair, `routeStartMs`'e göre soft-deadline
  // korumalı refresh (bkz. cron.ts `processRefreshCandidates`).
  const { attempted, succeeded, failed: refreshFailed, skippedDeadline } =
    await processRefreshCandidates(routeStartMs);

  const selected = workItems.length;
  const status = decideNightlyRunStatus({
    selected,
    closeFailed: failed,
    attempted,
    refreshFailed,
    skippedDeadline,
  });

  return NextResponse.json({
    status,
    selected,
    closed,
    failed,
    skippedDependency,
    refreshAttempted: attempted,
    refreshed: succeeded,
    refreshFailed,
    refreshSkippedDeadline: skippedDeadline,
  });
}
