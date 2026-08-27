import { sql } from "drizzle-orm";
import { AppShell } from "@/components/shell/app-shell";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { closeYesterdayIfNeeded } from "@/application/cron";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { ensureUserProvisioned } from "@/lib/provisioning-orchestration";
import { buildExamConfig, type ExamConfig } from "@/lib/exam-countdown";
import { getActiveInsight, getProgramStartInfo } from "./dashboard-data";

export type TopBarContext = {
  examConfig: ExamConfig | null;
  phase: string | null;
  disciplineScore: number | null;
  userEmail: string | null;
};

const EMPTY_TOP_BAR_CONTEXT: TopBarContext = { examConfig: null, phase: null, disciplineScore: null, userEmail: null };

/**
 * Bölüm 1.4 / 14.2: sınav yapılandırması = settings.exam_date (ham tarih;
 * ad/saat/dilim şemada henüz yok, `buildExamConfig` varsayılanlarla tamamlar
 * — bkz. `exam-countdown.ts`). Kalan süre artık TopBar'da istemci tarafında
 * saniyelik canlı geri sayım olarak hesaplanıyor, çünkü `exam_date -
 * app_today()` salt takvim-günü farkı üretiyordu ve sınavın saatini hiç
 * hesaba katmadan TRT gece yarısına kadar bir gün fazla gösteriyordu. Şemaya
 * `exam_name`/`exam_time`/`exam_time_zone` eklendiğinde tek değişiklik yeri:
 * aşağıdaki select'e bu kolonları eklemek ve `buildExamConfig`'e 2. argüman
 * olarak geçmek (bkz. `buildExamConfig` doc'u) — `ExamCountdown` ve
 * `AppShell`/`TopBar` tipleri hiç değişmez. Bugünün fazı = program_days.phase
 * (S1'den beri dolu); disiplin skoru = en güncel daily_metrics.discipline_score
 * (S2'den beri dolu; ana Dashboard'daki büyük halkayla aynı kaynak — bkz.
 * `dashboard-data.ts`). Kullanıcı oturumuna bağlı RLS'li okuma (Bölüm 8 ilke
 * 3, 12.5). DB/seed henüz hazır değilse (ör. ilk kurulum) sessizce null'a
 * düşer — üst çubuk bu durumda "—" gösterir (boş/hata durumu, Bölüm 26.2).
 */
async function getTopBarContext(): Promise<TopBarContext> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return EMPTY_TOP_BAR_CONTEXT;

    const token = await getAuthenticatedUserToken();

    const [settingsRes, disciplineRow, plannerToday] = await Promise.all([
      token ? settingsServiceClient.getSettings(token) : Promise.resolve(null),
      withRlsDb(user.id, async (tx) => {
        const [r] = await tx.execute<{ disciplineScore: number | null }>(sql`
          select discipline_score as "disciplineScore"
          from daily_metrics where user_id = ${user.id}
          order by date desc limit 1
        `);
        return r;
      }),
      token ? plannerServiceClient.getToday(token).catch(() => null) : Promise.resolve(null),
    ]);

    return {
      examConfig: buildExamConfig(settingsRes?.examDate ?? null),
      phase: plannerToday?.programDay?.phase ?? null,
      disciplineScore: disciplineRow?.disciplineScore ?? null,
      userEmail: user.email ?? null,
    };
  } catch {
    return EMPTY_TOP_BAR_CONTEXT;
  }
}

/**
 * Bölüm 6.2/21.1 (RT2-02) — telafi: her sabah ilk sayfa yüklemesinde "dün
 * kapandı mı?" kontrolü. Hata durumunda sayfa yüklemesini asla engellemez
 * (Bölüm 23.3).
 */
async function runTelafiIfNeeded(): Promise<void> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return;

    await closeYesterdayIfNeeded(user.id);
  } catch {
    // Sessizce yut.
  }
}

/**
 * P1-F/P1-Eb — RECOVERY/self-healing path. PRIMARY (`auth/confirm/route.ts`,
 * P1-Eb) artık var ve normal akışta provisioning'i BURAYA hiç bırakmadan
 * kendi içinde tamamlar; bu fonksiyon yalnızca güvenlik ağı olarak kalır
 * (PRIMARY'nin sessizce yuttuğu nadir hatalar, bu akıştan önce var olmuş
 * hesaplar). `runTelafiIfNeeded` ile aynı desen: fırsatçı, hataya toleranslı,
 * sayfa yüklemesini asla engellemez. Çekirdek idempotent olduğundan iki
 * çağrı noktası (burası + confirm route) asla çakışmaz.
 *
 * Perf (P1-Eb) — `isProvisioningComplete` ile hafif bir ön-kontrol: PRIMARY
 * artık NORMAL yolda zaten tamamlamış olduğundan, aynı-oturumdaki HER
 * render'da tam çekirdeği (advisory lock + yazma-yeteneği olan check)
 * çağırmak gereksiz. Ön-kontrol `false` dönerse (gerçekten eksik/bozuk
 * hesap) çekirdek normal şekilde çağrılır — hiçbir garanti zayıflamaz,
 * yalnızca zaten-tamam olan çoğunluk render'da maliyet düşer (bkz. final
 * rapor "Recovery Performance Result" — ölçülmüş sonuç).
 */
async function ensureProgramProvisionedIfNeeded(): Promise<void> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return;
    const token = await getAuthenticatedUserToken();
    if (!token) return;
    await ensureUserProvisioned(token);
  } catch {
    // Sessizce yut — recovery path, sayfa yüklemesini engellemez.
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // P1-F recovery invariant: aynı render içindeki downstream sorgular
  // (TopBar/insight/programStart burada; nested page.tsx'in kendi sorguları
  // Next'in bu async layout fonksiyonunun tamamlanmasını bekleyen ağaç
  // yapısı sayesinde) provisioning SONRASI state'i görmeli. Bu yüzden
  // `Promise.all` İÇİNDE değil, ondan ÖNCE, tek başına await edilir —
  // aksi halde fresh/recovery kullanıcıda TopBar/insight/programStart'ın
  // provisioning'le YARIŞMASI (ve boş dönmesi) mümkündü.
  await ensureProgramProvisionedIfNeeded();

  const [topBar, activeInsight, programStartInfo] = await Promise.all([
    getTopBarContext(),
    getActiveInsight(),
    getProgramStartInfo(),
    runTelafiIfNeeded(),
  ]);

  return (
    <AppShell
      examConfig={topBar.examConfig}
      phase={topBar.phase}
      disciplineScore={topBar.disciplineScore}
      userEmail={topBar.userEmail}
      activeInsight={activeInsight}
      programStartInfo={programStartInfo}
    >
      {children}
    </AppShell>
  );
}
