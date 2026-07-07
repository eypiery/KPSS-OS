import { sql } from "drizzle-orm";
import { AppShell } from "@/components/shell/app-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { closeYesterdayIfNeeded } from "@/actions/cron";
import { getActiveInsight } from "./dashboard-data";

/**
 * Bölüm 1.4 / 14.2: "Sınava N gün" = settings.exam_date − app_today().
 * `settings` S1'den önce (S0 seed) zaten var; bu yüzden gerçek veriyle
 * hesaplanır. Kullanıcı oturumuna bağlı RLS'li okuma (Bölüm 8 ilke 3, 12.5).
 * DB/seed henüz hazır değilse (ör. ilk kurulum) sessizce null'a düşer —
 * üst çubuk bu durumda "—" gösterir (boş/hata durumu, Bölüm 26.2).
 */
async function getExamDaysLeft(): Promise<number | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    return await withRlsDb(user.id, async (tx) => {
      const rows = await tx.execute<{ days_left: number }>(
        sql`select (exam_date - app_today())::int as days_left from settings limit 1`,
      );
      const row = rows[0];
      return row ? Number(row.days_left) : null;
    });
  } catch {
    return null;
  }
}

/**
 * Bölüm 6.2/21.1 (RT2-02) — telafi: her sabah ilk sayfa yüklemesinde "dün
 * kapandı mı?" kontrolü. Hata durumunda sayfa yüklemesini asla engellemez
 * (Bölüm 23.3).
 */
async function runTelafiIfNeeded(): Promise<void> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    await closeYesterdayIfNeeded(user.id);
  } catch {
    // Sessizce yut.
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [examDaysLeft, activeInsight] = await Promise.all([
    getExamDaysLeft(),
    getActiveInsight(),
    runTelafiIfNeeded(),
  ]);

  return (
    <AppShell examDaysLeft={examDaysLeft} activeInsight={activeInsight}>
      {children}
    </AppShell>
  );
}
