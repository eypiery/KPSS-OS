import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { programDays, subjects, tasks, topics } from "../schema";

/**
 * S1 kritik seed: `docs/master-program/KPSS_OS_topics_v1_0.json` (104 konu,
 * kilitli) → `topics` (GLOBAL — P1-B) + `src/db/seed/master-program-v3.json`
 * (82 gün, `npm run db:build-program` ile üretilir/doğrulanır) →
 * `program_days` + `tasks` (kullanıcıya özel, OWNER_USER_ID). S0'ın
 * `subjects`/`settings` seed'ini (index.ts) DEĞİŞTİRMEZ.
 *
 * P1-B: `topics` artık GLOBAL KATALOG (Phase1_Multiuser_Migration_Plan.md
 * §6, §14) — kullanıcı parametresi almaz, tek seferlik platform seed'i.
 * `program_days`/`tasks` HÂLÂ kullanıcıya özeldir (gerçek "plan" verisi);
 * bu script bugün yalnızca mevcut tek sahip (OWNER_USER_ID) için program
 * üretir — yeni kullanıcı provisioning'i (Phase1 plan P1-F) bu scripti
 * genelleştirecek, kapsam dışı.
 *
 * Tek seferlik seed olduğundan idempotency, "program_days zaten doluysa
 * atla" koruması ile sağlanır (tasks'ın doğal bir tekillik kısıtı yoktur;
 * kısmi çift-seed riskini böyle önleriz).
 */

type TopicsJson = {
  subjects: Array<{ key: string; name: string }>;
  topics: Array<{ subject: string; key: string; name: string; sort_order: number }>;
};

type MasterProgramJson = {
  days: Array<{
    dayNumber: number;
    date: string;
    phase: "temel" | "gelisim" | "deneme" | "taper" | "sinav";
    isBuffer: boolean;
    isExamDay: boolean;
    note: string | null;
    tasks: Array<{
      sortOrder: number;
      type: "konu_calisma" | "soru_cozumu" | "tekrar" | "deneme" | "deneme_analizi" | "yanlis_analizi";
      subjectName: string | null;
      topicKey: string | null;
      title: string;
      targetQuestions: number | null;
    }>;
  }>;
};

async function main() {
  config({ path: ".env.local" });
  config({ path: ".env" });

  const ownerUserId = process.env.OWNER_USER_ID;
  const databaseUrl = process.env.DATABASE_URL;
  if (!ownerUserId) throw new Error("OWNER_USER_ID tanımlı değil (.env.local kontrol edin).");
  if (!databaseUrl) throw new Error("DATABASE_URL tanımlı değil (.env.local kontrol edin).");

  const topicsData = JSON.parse(
    readFileSync(join(process.cwd(), "docs/master-program/KPSS_OS_topics_v1_0.json"), "utf-8"),
  ) as TopicsJson;
  const programData = JSON.parse(
    readFileSync(join(process.cwd(), "src/db/seed/master-program-v3.json"), "utf-8"),
  ) as MasterProgramJson;

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(client);

  const existingDays = await db
    .select({ id: programDays.id })
    .from(programDays)
    .where(eq(programDays.userId, ownerUserId));
  if (existingDays.length > 0) {
    console.log(
      `program_days zaten dolu (${existingDays.length} satır) — S1 program seed'i atlandı (idempotent).`,
    );
    await client.end();
    return;
  }

  const subjectRows = await db.select({ id: subjects.id, name: subjects.name }).from(subjects);
  const subjectIdByName = new Map(subjectRows.map((s) => [s.name, s.id]));
  if (subjectIdByName.size !== 6) {
    throw new Error(
      `subjects tablosunda 6 ders bekleniyordu, ${subjectIdByName.size} bulundu — önce "npm run db:seed" çalıştırın.`,
    );
  }

  const subjectKeyToName = new Map(topicsData.subjects.map((s) => [s.key, s.name]));

  console.log("topics seed ediliyor...");
  const topicIdByKey = new Map<string, string>(); // "subjectName::topicKey" -> topic id

  for (const t of topicsData.topics) {
    const subjectName = subjectKeyToName.get(t.subject);
    if (!subjectName) throw new Error(`topics.json: bilinmeyen subject key "${t.subject}"`);
    const subjectId = subjectIdByName.get(subjectName);
    if (!subjectId) throw new Error(`subjects tablosunda "${subjectName}" bulunamadı`);

    const [row] = await db
      .insert(topics)
      .values({
        subjectId,
        name: t.name,
        sortOrder: t.sort_order,
      })
      .onConflictDoNothing({ target: [topics.subjectId, topics.name] })
      .returning({ id: topics.id });

    let topicId = row?.id;
    if (!topicId) {
      const [existing] = await db
        .select({ id: topics.id })
        .from(topics)
        .where(and(eq(topics.subjectId, subjectId), eq(topics.name, t.name)));
      topicId = existing.id;
    }
    topicIdByKey.set(`${subjectName}::${t.key}`, topicId);
  }
  console.log(`  ${topicIdByKey.size} konu seed edildi.`);

  console.log("program_days + tasks seed ediliyor...");
  let totalTasks = 0;

  for (const day of programData.days) {
    const [dayRow] = await db
      .insert(programDays)
      .values({
        userId: ownerUserId,
        date: day.date,
        dayNumber: day.dayNumber,
        phase: day.phase,
        isBuffer: day.isBuffer,
        isExamDay: day.isExamDay,
        note: day.note,
      })
      .returning({ id: programDays.id });

    if (day.tasks.length === 0) continue;

    await db.insert(tasks).values(
      day.tasks.map((t) => {
        const subjectId = t.subjectName ? subjectIdByName.get(t.subjectName) : undefined;
        const topicId =
          t.subjectName && t.topicKey
            ? topicIdByKey.get(`${t.subjectName}::${t.topicKey}`)
            : undefined;

        if (t.subjectName && !subjectId) {
          throw new Error(`Gün ${day.dayNumber}: subject "${t.subjectName}" bulunamadı`);
        }
        if (t.subjectName && t.topicKey && !topicId) {
          throw new Error(`Gün ${day.dayNumber}: topic "${t.subjectName}/${t.topicKey}" bulunamadı`);
        }

        return {
          userId: ownerUserId,
          programDayId: dayRow.id,
          subjectId: subjectId ?? null,
          topicId: topicId ?? null,
          type: t.type,
          title: t.title,
          targetQuestions: t.targetQuestions,
          sortOrder: t.sortOrder,
        };
      }),
    );
    totalTasks += day.tasks.length;
  }

  console.log(`  ${programData.days.length} program günü + ${totalTasks} görev seed edildi.`);
  console.log("S1 program seed tamamlandı.");

  await client.end();
}

main().catch((err) => {
  console.error("Program seed hatası:", err);
  process.exit(1);
});
