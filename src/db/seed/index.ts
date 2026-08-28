import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { settings, subjects } from "../schema/legacy";

/**
 * S0 asgari seed: `subjects` (Bölüm 3.1, 6 ders — seed sonrası sabit, RT2-20)
 * + tek satır `settings` (varsayılanlar). v3 program seed'i (program_days,
 * topics, tasks) S1'e aittir; burada YAZILMAZ.
 *
 * P1-B: `subjects` artık GLOBAL KATALOG (Phase1_Multiuser_Migration_Plan.md
 * §6, §14) — `user_id` YOK, bu seed tek seferlik ve tüm platform içindir
 * (herhangi bir kullanıcıya özel değil). `settings` hâlâ user-owned
 * olduğundan `OWNER_USER_ID` yalnızca O kısım için gereklidir.
 */

const SUBJECTS_SEED = [
  { name: "Türkçe", category: "gy" as const, examQuestionCount: 30, color: "blue", sortOrder: 1 },
  { name: "Matematik", category: "gy" as const, examQuestionCount: 30, color: "violet", sortOrder: 2 },
  { name: "Tarih", category: "gk" as const, examQuestionCount: 27, color: "amber", sortOrder: 3 },
  { name: "Coğrafya", category: "gk" as const, examQuestionCount: 18, color: "emerald", sortOrder: 4 },
  { name: "Vatandaşlık", category: "gk" as const, examQuestionCount: 9, color: "rose", sortOrder: 5 },
  { name: "Güncel Bilgiler", category: "gk" as const, examQuestionCount: 6, color: "cyan", sortOrder: 6 },
];

// Toplam soru sayısına (120) oranlı, düzenlenebilir başlangıç hedefi (V7 —
// puan tahmini yapılmaz; bu yalnızca Ayarlar'dan değiştirilecek bir varsayılandır).
const TARGET_NET_TOTAL = "90.00";

async function main() {
  // Next.js .env.local'ı otomatik yükler; bağımsız script'lerde elle yapıyoruz.
  config({ path: ".env.local" });
  config({ path: ".env" });

  const ownerUserId = process.env.OWNER_USER_ID;
  const databaseUrl = process.env.DATABASE_URL;

  if (!ownerUserId) {
    throw new Error("OWNER_USER_ID tanımlı değil (.env.local kontrol edin).");
  }
  if (!databaseUrl) {
    throw new Error("DATABASE_URL tanımlı değil (.env.local kontrol edin).");
  }

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(client);

  console.log("Seed başlıyor: subjects (global katalog) + settings...");

  // P1-B: subjects global — kullanıcı parametresi yok, tek seferlik platform
  // seed'i. `unique(name)` (Phase1 plan §6) hedeflenir.
  await db
    .insert(subjects)
    .values(
      SUBJECTS_SEED.map((s) => ({
        name: s.name,
        category: s.category,
        examQuestionCount: s.examQuestionCount,
        color: s.color,
        sortOrder: s.sortOrder,
      })),
    )
    .onConflictDoNothing({ target: subjects.name });

  // Az önce eklendi ya da zaten mevcuttu — target_nets hesabı için her iki
  // durumda da güncel satırları tekrar okuruz (idempotent re-run güvenliği).
  const currentSubjects = await db
    .select({ id: subjects.id, examQuestionCount: subjects.examQuestionCount })
    .from(subjects);

  console.log(`  subjects: ${currentSubjects.length} satır mevcut.`);

  const targetNets: Record<string, string> = {};
  for (const subject of currentSubjects) {
    const share = (subject.examQuestionCount / 120) * Number(TARGET_NET_TOTAL);
    targetNets[subject.id] = share.toFixed(2);
  }

  await db
    .insert(settings)
    .values({
      userId: ownerUserId,
      examDate: "2026-10-04",
      targetNetTotal: TARGET_NET_TOTAL,
      targetNets,
      dailyReviewCap: 40,
      srDebtThreshold: 15,
      theme: "dark",
    })
    .onConflictDoNothing({ target: settings.userId });

  console.log("  settings: tek satır eklendi (veya zaten mevcuttu).");
  console.log("Seed tamamlandı.");

  await client.end();
}

main().catch((err) => {
  console.error("Seed hatası:", err);
  process.exit(1);
});
