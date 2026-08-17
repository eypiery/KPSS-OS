import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import {
  getActiveUserIds,
  getPendingWorkItems,
  PER_USER_CATCHUP_LIMIT,
  processWorkItems,
  refreshUserState,
} from "@/application/cron";

/**
 * Bölüm 21.1 — tek cron rotası: gece kapanışı. `CRON_SECRET` header
 * doğrulaması olmadan çalışmaz (Vercel Cron'un otomatik gönderdiği
 * `Authorization: Bearer <CRON_SECRET>` standart başlığı).
 *
 * P1-G — çok-kullanıcılı, bounded/fair invocation. `env.OWNER_USER_ID`'in
 * TEK ÇAĞRISI kaldırıldı (RT2-07'nin "user_id her zaman açıkça verilir"
 * ilkesi artık `getPendingWorkItems`/`getActiveUserIds`'ten gelen gerçek
 * kullanıcı kimlikleriyle karşılanıyor — `env.OWNER_USER_ID` hâlâ seed
 * script'leri için `lib/env.ts`'te zorunlu, ama bu route artık onu
 * KULLANMIYOR, bkz. P1-G final rapor "Exact Commit").
 *
 * `maxDuration`: `TOTAL_BATCH_LIMIT` bu bütçeye göre muhafazakâr seçilmiştir
 * (bkz. cron.ts `getPendingWorkItems` yorumu + final rapor "Batch Limit").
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

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let workItems: Awaited<ReturnType<typeof getPendingWorkItems>>;
  let activeUserIds: string[];
  try {
    [workItems, activeUserIds] = await Promise.all([
      getPendingWorkItems(PER_USER_CATCHUP_LIMIT, TOTAL_BATCH_LIMIT),
      getActiveUserIds(),
    ]);
  } catch (err) {
    console.error("[cron:nightly] orchestration setup başarısız:", err);
    return NextResponse.json({ error: "Setup failed" }, { status: 500 });
  }

  // P1-G Faz 9 — aynı kullanıcının D günü not_closed dönerse, D+1 (aynı
  // invocation'da seçilmiş olsa bile) ÇALIŞTIRILMAZ (bkz. `processWorkItems`
  // yorumu, cron.ts) — DİĞER kullanıcılar etkilenmeden işlenmeye devam eder.
  const { closed, failed, skippedDependency } = await processWorkItems(workItems);

  let refreshed = 0;
  let refreshFailed = 0;
  for (const userId of activeUserIds) {
    const { ok } = await refreshUserState(userId);
    if (ok) refreshed++;
    else refreshFailed++;
  }

  const selected = workItems.length;
  const status =
    selected === 0 && activeUserIds.length === 0
      ? "empty"
      : failed > 0 || refreshFailed > 0
        ? "partial"
        : "complete";

  return NextResponse.json({
    status,
    selected,
    closed,
    failed,
    skippedDependency,
    refreshed,
    refreshFailed,
  });
}
