import { sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { programDays, settings, subjects, tasks, topics } from "@/db/schema/legacy";
// P1-F prod-packaging düzeltmesi: `fs.readFileSync(process.cwd() + ...)`
// yerine STATİK import. Next'in file-tracing analizi (`.next/server/**/*.
// nft.json`) yalnızca statik import grafiğini izler — runtime `readFileSync`
// çağrılarını (dinamik path olmasa bile) GÖRMEZ. Kanıt: build sonrası
// `gunluk/page.js.nft.json` bu iki dosyayı hiç içermiyordu (0 eşleşme) —
// gerçek Vercel deployment'ında `ENOENT` verirdi, recovery path'in sessiz
// try/catch'i bunu sonsuza kadar gizlerdi. Statik import, webpack/Next
// derleyicisi tarafından JS bundle'ına GÖMÜLÜR — tracing'e hiç bağımlı değil.
import { CANONICAL_MASTER_PROGRAM } from "@kpss/planner-program";
import topicsJson from "../../docs/master-program/KPSS_OS_topics_v1_0.json";

/**
 * @deprecated LEGACY (PLANNER-CUTOVER-A). The normal runtime provisions via
 * `ensureUserProvisioned` (src/lib/provisioning-orchestration.ts) → Settings API
 * + Planner API. `ensureProgramProvisioned` / `ensureProgramProvisionedCore` /
 * `isProvisioningComplete` / `generateProgramSlice` here write Core
 * `program_days` / `tasks` and are retained ONLY as rollback / data-migration
 * debt and for gated integration coverage — NOT reachable from a runtime entry.
 *
 * `readMasterProgramJson` / `readTopicsJson` / `computeTargetNets` and the
 * `EXAM_DATE` / `PROGRAM_FIRST_DATE` constants remain in use by `db/seed/*`.
 */

/**
 * P1-F (Seçenek C — Phase1_Multiuser_Migration_Plan.md, "fixed exam date +
 * calendar slice"). KPSS 2026'nın gerçek sınav tarihi TÜM kullanıcılar için
 * sabittir; `@kpss/planner-program` bu tarihte biten, sabit takvimli
 * (mutlak `date` alanlı) 82 günlük bir şablondur. Geç kaydolan kullanıcı,
 * şablonun TAMAMINI değil, `[max(provisioningDate, ilk gün), examDate]`
 * aralığındaki ALT KÜMESİNİ alır — tarihler JSON'dan birebir korunur,
 * yeniden hesaplanmaz/sıkıştırılmaz, geçmiş gün asla üretilmez.
 */
export const EXAM_DATE = "2026-10-04";
export const PROGRAM_FIRST_DATE = "2026-07-15";
const TARGET_NET_TOTAL = "90.00"; // db/seed/index.ts ile aynı platform varsayılanı

export type MasterProgramTask = {
  sortOrder: number;
  type: "konu_calisma" | "soru_cozumu" | "tekrar" | "deneme" | "deneme_analizi" | "yanlis_analizi";
  subjectName: string | null;
  topicKey: string | null;
  title: string;
  targetQuestions: number | null;
};

export type MasterProgramDay = {
  dayNumber: number;
  date: string;
  phase: "temel" | "gelisim" | "deneme" | "taper" | "sinav";
  isBuffer: boolean;
  isExamDay: boolean;
  note: string | null;
  tasks: MasterProgramTask[];
};

export type MasterProgramJson = { days: MasterProgramDay[] };

export type TopicsJson = {
  subjects: Array<{ key: string; name: string }>;
  topics: Array<{ subject: string; key: string; name: string; sort_order: number }>;
};

/**
 * `db/seed/program.ts` (S1 admin script) ile PAYLAŞILAN, tek canonical
 * kaynak — iki ayrı algoritma değil, aynı `@kpss/planner-program` şablonunun
 * iki farklı `provisioningDate`'le (S1: `PROGRAM_FIRST_DATE`, P1-F: gerçek
 * kayıt günü) çağrılan tek kopyası.
 */
export function readMasterProgramJson(): MasterProgramJson {
  return CANONICAL_MASTER_PROGRAM as unknown as MasterProgramJson;
}

export function readTopicsJson(): TopicsJson {
  return topicsJson as TopicsJson;
}

/** `db/seed/index.ts`'teki TARGET_NET_TOTAL/oran formülüyle birebir aynı, saf fonksiyon. */
export function computeTargetNets(
  subjectRows: { id: string; examQuestionCount: number }[],
  targetNetTotal: string,
): Record<string, string> {
  const targetNets: Record<string, string> = {};
  for (const s of subjectRows) {
    targetNets[s.id] = ((s.examQuestionCount / 120) * Number(targetNetTotal)).toFixed(2);
  }
  return targetNets;
}

export type ProvisioningStatus =
  | "provisioned"
  | "already_provisioned"
  | "existing_program_preserved"
  | "outside_exam_window";

/**
 * `program_days`/`tasks` FK açısından tutarsız bir durum (görev var ama gün
 * yok) tespit edildiğinde fırlatılır — transaction'ı geri alır (rollback),
 * hiçbir sessiz onarım yapılmaz. Çağıran, `.status` alanını log/observability
 * için okuyabilir.
 */
export class ProvisioningIntegrityError extends Error {
  readonly status = "invalid_existing_state" as const;
  constructor(userId: string) {
    super(`Provisioning integrity ihlali: kullanıcı ${userId} için tasks var ama program_days yok.`);
  }
}

/**
 * Bölüm P1-F — tek, idempotent, transaction-safe provisioning çekirdeği.
 * P1-Eb'nin PRIMARY (explicit, authenticated confirm akışı) ve bu sprintin
 * RECOVERY (AppLayout fırsatçı self-healing) çağrı noktalarının İKİSİ de bu
 * fonksiyonu çağırır — iki ayrı implementasyon yoktur.
 *
 * MEVCUT VERİYİ ASLA EZMEZ:
 * - `settings` zaten varsa dokunulmaz (import/manuel düzenleme olabilir).
 * - `program_days > 0` ise "kullanıcı/import sahipli" kabul edilir; master
 *   programdan HİÇBİR gün/görev eklenmez (eksikleri otomatik tamamlama YOK
 *   — bilinçli karar, bkz. tasarım raporu).
 * - Yalnızca `program_days === 0 && initial tasks === 0` (gerçek fresh
 *   hesap) ise Seçenek C slice'ı üretilir.
 *
 * `provisioningDate` çağıran tarafından SAĞLANIR — bu fonksiyon `app_today()`
 * bilmez (test edilebilirlik); production wrapper'ı (`ensureProgramProvisioned`)
 * bu değeri DB'nin kendi `app_today()`'inden alır, client'tan asla almaz.
 */
export async function ensureProgramProvisionedCore(
  tx: RlsTx,
  userId: string,
  provisioningDate: string,
): Promise<ProvisioningStatus> {
  // Aynı kullanıcı için eşzamanlı çağrıları serileştirir. BİLEREK AYRI bir
  // statement — Postgres tek bir SELECT target list'indeki bağımsız
  // ifadelerin (advisory lock çağrısı + aşağıdaki 3 alt sorgu) değerlendirme
  // SIRASINI garanti ETMEZ; lock'u aynı sorguya gömmek (ilk denemede
  // yapıldı, concurrency testinde YAKALANDI: iki eşzamanlı çağrı da
  // "provisioned" döndü) lock tam alınmadan okumaların çalışabilmesine
  // izin verip serileştirmeyi fiilen iptal ediyordu. `await` burada
  // round-trip'in TAMAMLANDIĞINI (lock'un gerçekten alındığını) garanti eder.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"program-provisioning:" + userId}, 0))`);

  // Perf (getTopBarContext'teki aynı desen, layout.tsx): lock'tan SONRA,
  // 3 ayrı sıralı tx.execute() yerine TEK sorguda 3 skaler alt sorgu — her
  // round-trip uzak DB'ye ~75-90ms (ölçüldü). Bu fonksiyon artık her
  // authenticated sayfa yüklemesinde (recovery path) çalıştığından, no-op
  // ("already_provisioned") maliyeti kritik: ayrık sorgularla ~660ms,
  // yalnızca lock ayrılıp geri kalanı birleştirilince ~310ms ölçüldü.
  const [check] = await tx.execute<{ hasSettings: boolean; programDaysCount: number; initialTasksCount: number }>(sql`
    select
      exists(select 1 from settings where user_id = ${userId}) as "hasSettings",
      (select count(*)::int from program_days where user_id = ${userId}) as "programDaysCount",
      (select count(*)::int from tasks where user_id = ${userId} and carried_from_task_id is null) as "initialTasksCount"
  `);
  const existingSettings = check.hasSettings ? { id: userId } : undefined;
  const { programDaysCount, initialTasksCount } = check;

  // FK açısından anormal durum: görev var ama hiç program günü yok. Sessizce
  // onarmaya ÇALIŞMAZ — transaction'ı geri alır (throw → rollback).
  if (programDaysCount === 0 && initialTasksCount > 0) {
    throw new ProvisioningIntegrityError(userId);
  }

  if (programDaysCount > 0) {
    // Mevcut program (kullanıcı/import sahipli) — asla dokunulmaz.
    if (!existingSettings) {
      await createDefaultSettings(tx, userId);
      return "existing_program_preserved";
    }
    return "already_provisioned";
  }

  // programDaysCount === 0 && initialTasksCount === 0 — gerçek fresh hesap.
  if (!existingSettings) {
    await createDefaultSettings(tx, userId);
  }

  const startDate = provisioningDate < PROGRAM_FIRST_DATE ? PROGRAM_FIRST_DATE : provisioningDate;
  if (startDate > EXAM_DATE) {
    return "outside_exam_window";
  }

  await generateProgramSlice(tx, userId, startDate);
  return "provisioned";
}

/** Production giriş noktası — tarihi her zaman DB'nin `app_today()`'inden alır. */
export async function ensureProgramProvisioned(tx: RlsTx, userId: string): Promise<ProvisioningStatus> {
  const [{ today }] = await tx.execute<{ today: string }>(sql`select app_today()::text as today`);
  return ensureProgramProvisionedCore(tx, userId, today);
}

/**
 * P1-Eb — RECOVERY yol için hafif ön-kontrol (AppLayout). `ensureProgramProvisionedCore`'un
 * KENDİSİYLE kanıtlanabilir şekilde eşdeğerdir: çekirdek yalnızca
 * `programDaysCount > 0 && existingSettings` durumunda hiçbir yazma
 * yapmadan "already_provisioned" döner (kodun tüm dallarına bakılarak
 * doğrulandı — diğer HER dal ya settings ya da program/tasks'a yazar ya da
 * throw eder). Bu fonksiyon TAM OLARAK bu iki koşulu (varlık kontrolü,
 * `count` değil `exists` — daha ucuz) kontrol eder; `true` dönerse çekirdeği
 * çağırmak kesin olarak no-op olurdu.
 *
 * BİLEREK advisory lock YOK: yalnızca OKUMA yapar, hiçbir zaman yazmaz —
 * serileştirme gereksinimi yok. Concurrency güvenliği bozulmaz: bu fonksiyon
 * `false` döndürüp çekirdek çağrılırsa, çekirdek KENDİ lock'unu kendi içinde
 * alır (aynı P1-F concurrency garantisi) — bu fonksiyon yalnızca "hiç
 * çağırmaya gerek var mı" sorusuna hızlı bir ön-cevap verir, asla lock'un
 * yerini almaz.
 */
export async function isProvisioningComplete(tx: RlsTx, userId: string): Promise<boolean> {
  const [row] = await tx.execute<{ complete: boolean }>(sql`
    select
      exists(select 1 from settings where user_id = ${userId})
      and exists(select 1 from program_days where user_id = ${userId})
      as "complete"
  `);
  return row?.complete ?? false;
}

async function createDefaultSettings(tx: RlsTx, userId: string): Promise<void> {
  const subjectRows = await tx.select({ id: subjects.id, examQuestionCount: subjects.examQuestionCount }).from(subjects);
  const targetNets = computeTargetNets(subjectRows, TARGET_NET_TOTAL);
  await tx
    .insert(settings)
    .values({
      userId,
      examDate: EXAM_DATE,
      targetNetTotal: TARGET_NET_TOTAL,
      targetNets,
      dailyReviewCap: 40,
      srDebtThreshold: 15,
      theme: "dark",
    })
    .onConflictDoNothing({ target: settings.userId });
}

async function generateProgramSlice(tx: RlsTx, userId: string, startDate: string): Promise<void> {
  const topicsData = readTopicsJson();
  const programData = readMasterProgramJson();
  const slice = programData.days.filter((d) => d.date >= startDate && d.date <= EXAM_DATE);
  if (slice.length === 0) return;

  const subjectRows = await tx.select({ id: subjects.id, name: subjects.name }).from(subjects);
  const subjectIdByName = new Map(subjectRows.map((s) => [s.name, s.id]));

  const topicRows = await tx.select({ id: topics.id, name: topics.name, subjectId: topics.subjectId }).from(topics);
  const subjectNameById = new Map(subjectRows.map((s) => [s.id, s.name]));
  const subjectKeyToName = new Map(topicsData.subjects.map((s) => [s.key, s.name]));
  const topicIdByKey = new Map<string, string>(); // "subjectName::topicKey" -> topic id
  for (const t of topicsData.topics) {
    const subjectName = subjectKeyToName.get(t.subject);
    const topicRow = topicRows.find(
      (row) => row.name === t.name && subjectNameById.get(row.subjectId) === subjectName,
    );
    if (subjectName && topicRow) topicIdByKey.set(`${subjectName}::${t.key}`, topicRow.id);
  }

  // program_days — JSON'daki `date` BİREBİR korunur (yeniden hesaplanmaz).
  await tx
    .insert(programDays)
    .values(
      slice.map((d) => ({
        userId,
        date: d.date,
        dayNumber: d.dayNumber,
        phase: d.phase,
        isBuffer: d.isBuffer,
        isExamDay: d.isExamDay,
        note: d.note,
      })),
    )
    .onConflictDoNothing({ target: [programDays.userId, programDays.date] });

  const insertedDays = await tx
    .select({ id: programDays.id, date: programDays.date })
    .from(programDays)
    .where(sql`${programDays.userId} = ${userId} and ${programDays.date} >= ${startDate} and ${programDays.date} <= ${EXAM_DATE}`);
  const dayIdByDate = new Map(insertedDays.map((d) => [d.date, d.id]));

  const taskRows = slice.flatMap((d) => {
    const dayId = dayIdByDate.get(d.date);
    if (!dayId) return [];
    return d.tasks.map((t) => ({
      userId,
      programDayId: dayId,
      subjectId: t.subjectName ? (subjectIdByName.get(t.subjectName) ?? null) : null,
      topicId: t.subjectName && t.topicKey ? (topicIdByKey.get(`${t.subjectName}::${t.topicKey}`) ?? null) : null,
      type: t.type,
      title: t.title,
      targetQuestions: t.targetQuestions,
      sortOrder: t.sortOrder,
    }));
  });

  if (taskRows.length > 0) {
    // Partial unique index (0024, `tasks_initial_uniqueness`,
    // WHERE carried_from_task_id IS NULL) — `where` OLMADAN Postgres index'i
    // infer edemez ("there is no unique or exclusion constraint matching the
    // ON CONFLICT specification", canlı DB'de ampirik doğrulandı). `target`
    // TEK BAŞINA YETERSİZ.
    await tx
      .insert(tasks)
      .values(taskRows)
      .onConflictDoNothing({
        target: [tasks.userId, tasks.programDayId, tasks.sortOrder],
        where: sql`${tasks.carriedFromTaskId} is null`,
      });
  }
}
