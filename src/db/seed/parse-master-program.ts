import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * v3 → JSON dönüştürme + doğrulama mantığı (Implementation Plan S1,
 * "Seed (kritik)"). Kaynak: docs/master-program/KPSS_OS_Master_Program_v1_1.md
 * (onaylı 82 günlük program — mimarinin "v3 dokümanı" olarak tanımladığı tek
 * doğruluk kaynağı, bkz. Architecture V6) + docs/master-program/KPSS_OS_topics_v1_0.json
 * (kilitli 104 konu listesi).
 *
 * Bu dosya yan etkisizdir (dosyaya yazmaz) — hem CLI script'i
 * (`build-master-program.ts`) hem de Vitest entegrasyon testi
 * `parseAndValidateMasterProgram()`'ı doğrudan çağırır.
 */

const SOURCE_MD = join(process.cwd(), "docs/master-program/KPSS_OS_Master_Program_v1_1.md");
const TOPICS_JSON = join(process.cwd(), "docs/master-program/KPSS_OS_topics_v1_0.json");

type TaskType =
  | "konu_calisma"
  | "soru_cozumu"
  | "tekrar"
  | "deneme"
  | "deneme_analizi"
  | "yanlis_analizi";

type ParsedTask = {
  sortOrder: number;
  type: TaskType;
  subjectName: string | null;
  topicKey: string | null;
  title: string;
  targetQuestions: number | null;
};

type ParsedDay = {
  dayNumber: number;
  date: string;
  phase: "temel" | "gelisim" | "deneme" | "taper" | "sinav";
  isBuffer: boolean;
  isExamDay: boolean;
  note: string | null;
  statedTargetQuestions: number;
  subjectBreakdown: Record<string, number>;
  tasks: ParsedTask[];
};

const PHASE_MAP: Record<string, ParsedDay["phase"]> = {
  TEMEL: "temel",
  GELİŞİM: "gelisim",
  DENEME: "deneme",
  TAPER: "taper",
  SINAV: "sinav",
};

const BREAKDOWN_SUBJECT_MAP: Record<string, string> = {
  Tar: "Tarih",
  Coğ: "Coğrafya",
  Vat: "Vatandaşlık",
  Gün: "Güncel Bilgiler",
  T: "Türkçe",
  M: "Matematik",
};

type TopicsJson = {
  _meta: { toplam_konu: number };
  subjects: Array<{ key: string; name: string; category: string }>;
  topics: Array<{ subject: string; key: string; name: string; sort_order: number }>;
};

function fail(message: string): never {
  throw new Error(`Doğrulama hatası: ${message}`);
}

function parseTaskLine(line: string, sortOrder: number): ParsedTask {
  const match = /^`(\w+)`\s*·\s*(.+)$/.exec(line.trim());
  if (!match) fail(`Görev satırı ayrıştırılamadı: "${line}"`);
  const [, type, rest] = match as unknown as [string, TaskType, string];

  if (type === "konu_calisma") {
    const m = /^(.+?)\s*·\s*`([a-z0-9-]+)`\s*—/.exec(rest);
    if (!m) fail(`konu_calisma satırı ayrıştırılamadı: "${line}"`);
    const [, subjectName, topicKey] = m as unknown as [string, string, string];
    return {
      sortOrder,
      type,
      subjectName: subjectName.trim(),
      topicKey,
      title: `${topicKey}__PENDING_NAME__ — konu bitirme`,
      targetQuestions: null,
    };
  }

  if (type === "soru_cozumu") {
    const m = /^(.+?)\s*·\s*`([a-z0-9-]+)`\s*—\s*(\d+)\s*soru/.exec(rest);
    if (!m) fail(`soru_cozumu satırı ayrıştırılamadı: "${line}"`);
    const [, subjectName, topicKey, count] = m as unknown as [string, string, string, string];
    return {
      sortOrder,
      type,
      subjectName: subjectName.trim(),
      topicKey,
      title: `${topicKey}__PENDING_NAME__ — ${count} soru`,
      targetQuestions: Number(count),
    };
  }

  if (type === "tekrar") {
    return {
      sortOrder,
      type,
      subjectName: null,
      topicKey: null,
      title: "Günün SR tekrarları",
      targetQuestions: null,
    };
  }

  if (type === "yanlis_analizi") {
    return {
      sortOrder,
      type,
      subjectName: null,
      topicKey: null,
      title: "Yanlış defteri turu",
      targetQuestions: null,
    };
  }

  if (type === "deneme_analizi") {
    return {
      sortOrder,
      type,
      subjectName: null,
      topicKey: null,
      title: "Deneme analizi + yanlış aktarımı",
      targetQuestions: null,
    };
  }

  if (type === "deneme") {
    return {
      sortOrder,
      type,
      subjectName: null,
      topicKey: null,
      title: rest.trim(),
      targetQuestions: null,
    };
  }

  fail(`Bilinmeyen görev tipi: "${type}" ("${line}")`);
}

function parseDayBlock(block: string): ParsedDay {
  const headerMatch =
    /^\*\*Gün (\d+) — (\d{4}-\d{2}-\d{2}) \S+ · ([A-ZÇĞİÖŞÜ]+)\*\*/.exec(block);
  if (!headerMatch) fail(`Gün başlığı ayrıştırılamadı:\n${block.slice(0, 80)}`);
  const [, dayNumberStr, date, phaseWord] = headerMatch as unknown as [
    string,
    string,
    string,
    string,
  ];

  const phase = PHASE_MAP[phaseWord];
  if (!phase) fail(`Bilinmeyen faz: "${phaseWord}" (Gün ${dayNumberStr})`);

  const isBufferHeader = block.includes("🟦");
  const isExamDayHeader = block.includes("🟥");
  const isSinavHeader = block.includes("🎯");

  const gorevlerMatch = /- \*\*Görevler:\*\*\s*([\s\S]*?)\n- \*\*Hedef soru:\*\*/.exec(block);
  if (!gorevlerMatch) fail(`Görevler bölümü bulunamadı (Gün ${dayNumberStr})`);
  const gorevlerRaw = gorevlerMatch[1].trim();

  let tasks: ParsedTask[] = [];
  let note: string | null = null;

  if (gorevlerRaw.startsWith("—")) {
    // Buffer/sınav günü: "— (parantez içi açıklama)"
    const noteMatch = /\(([^)]+)\)/.exec(gorevlerRaw);
    note = noteMatch ? noteMatch[1] : null;
  } else {
    const lines = gorevlerRaw
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("-"))
      .map((l) => l.replace(/^-\s*/, ""));
    tasks = lines.map((line, index) => parseTaskLine(line, index + 1));
  }

  const hedefSoruMatch = /- \*\*Hedef soru:\*\*\s*\*{0,2}(\d+)\*{0,2}(?:\s*—\s*(.+))?/.exec(block);
  if (!hedefSoruMatch) fail(`Hedef soru bulunamadı (Gün ${dayNumberStr})`);
  const statedTargetQuestions = Number(hedefSoruMatch[1]);
  const breakdownText = hedefSoruMatch[2] ?? "";

  const subjectBreakdown: Record<string, number> = {};
  const breakdownRegex = /(Tar|Coğ|Vat|Gün|T|M)(\d+)/g;
  let bm: RegExpExecArray | null;
  while ((bm = breakdownRegex.exec(breakdownText)) !== null) {
    const subjectName = BREAKDOWN_SUBJECT_MAP[bm[1]];
    subjectBreakdown[subjectName] = (subjectBreakdown[subjectName] ?? 0) + Number(bm[2]);
  }

  const isBuffer = isBufferHeader;
  const isExamDay = tasks.some((t) => t.type === "deneme");

  if (isExamDayHeader !== isExamDay && !isSinavHeader) {
    fail(
      `Gün ${dayNumberStr}: başlıktaki 🟥 işareti ile gerçek deneme görevi varlığı uyuşmuyor.`,
    );
  }

  return {
    dayNumber: Number(dayNumberStr),
    date,
    phase,
    isBuffer,
    isExamDay,
    note,
    statedTargetQuestions,
    subjectBreakdown,
    tasks,
  };
}

/**
 * v3 dokümanını ayrıştırır, tüm sayısal doğrulamaları uygular ve
 * yapılandırılmış çıktıyı döndürür (dosyaya yazmaz). Doğrulama
 * başarısız olursa `Error` fırlatır (R-7 azaltması, Implementation Plan
 * Bölüm 26.1 "seed doğrulama script'i").
 */
export function parseAndValidateMasterProgram() {
  const md = readFileSync(SOURCE_MD, "utf-8");
  const topicsData = JSON.parse(readFileSync(TOPICS_JSON, "utf-8")) as TopicsJson;

  const subjectKeyToName = new Map(topicsData.subjects.map((s) => [s.key, s.name]));
  const topicLookup = new Map<string, string>(); // "subjectName::topicKey" -> topic display name
  const topicsBySubject = new Map<string, Set<string>>(); // subjectName -> set of topicKeys
  for (const t of topicsData.topics) {
    const subjectName = subjectKeyToName.get(t.subject);
    if (!subjectName) fail(`topics.json: bilinmeyen subject key "${t.subject}"`);
    topicLookup.set(`${subjectName}::${t.key}`, t.name);
    if (!topicsBySubject.has(subjectName)) topicsBySubject.set(subjectName, new Set());
    topicsBySubject.get(subjectName)!.add(t.key);
  }

  // Gün bloklarına ayır: her blok bir sonraki "**Gün " veya belge sonuna kadar.
  const dayBlocks = md.split(/\n(?=\*\*Gün \d+ —)/).filter((b) => b.trim().startsWith("**Gün"));

  const days = dayBlocks.map(parseDayBlock);

  // ---- Doğrulamalar ----
  if (days.length !== 82) fail(`Gün sayısı 82 değil: ${days.length}`);

  const dayNumbers = days.map((d) => d.dayNumber);
  for (let i = 0; i < 82; i++) {
    if (dayNumbers[i] !== i + 1) fail(`Gün numaraları sıralı/eksiksiz değil (${i + 1} bekleniyordu, ${dayNumbers[i]} bulundu)`);
  }

  const expectedPhaseCounts: Record<ParsedDay["phase"], number> = {
    temel: 40,
    gelisim: 21,
    deneme: 14,
    taper: 6,
    sinav: 1,
  };
  const actualPhaseCounts: Record<string, number> = {};
  for (const d of days) actualPhaseCounts[d.phase] = (actualPhaseCounts[d.phase] ?? 0) + 1;
  for (const [phase, expected] of Object.entries(expectedPhaseCounts)) {
    if (actualPhaseCounts[phase] !== expected) {
      fail(`Faz "${phase}" gün sayısı ${expected} bekleniyordu, ${actualPhaseCounts[phase] ?? 0} bulundu (Bölüm 3.5)`);
    }
  }

  // Tarihler ardışık artmalı.
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(days[i - 1].date);
    const curr = new Date(days[i].date);
    const diffDays = (curr.getTime() - prev.getTime()) / 86_400_000;
    if (diffDays !== 1) fail(`Gün ${days[i].dayNumber}: tarih önceki günden tam 1 gün sonrası değil.`);
  }

  // Buffer günü ⟹ tasks boş (Doğrulama Kancası #4).
  for (const d of days) {
    if (d.isBuffer && d.tasks.length > 0) fail(`Gün ${d.dayNumber}: buffer günü ama görevleri var.`);
  }

  // Gerçek sınav günü: phase=sinav ⟹ is_exam_day=false, tasks=[] (Böl. 3.5, Gorev_Dagitim §9).
  const sinavDay = days.find((d) => d.phase === "sinav");
  if (!sinavDay) fail("Sınav fazında gün bulunamadı.");
  if (sinavDay.isExamDay) fail("Gerçek sınav günü is_exam_day=false olmalı.");
  if (sinavDay.tasks.length > 0) fail("Gerçek sınav gününde görev olmamalı.");

  // Aktif (buffer/sınav olmayan) her günde ≥1 tekrar bloğu (Doğrulama Kancası #6).
  for (const d of days) {
    if (d.isBuffer || d.phase === "sinav") continue;
    if (!d.tasks.some((t) => t.type === "tekrar")) {
      fail(`Gün ${d.dayNumber}: aktif gün ama "tekrar" bloğu yok.`);
    }
  }

  // Yalnız soru_cozumu target_questions taşır (Doğrulama Kancası #8) — yapı gereği true,
  // yine de savunma amaçlı doğrulanır.
  for (const d of days) {
    for (const t of d.tasks) {
      if (t.type !== "soru_cozumu" && t.targetQuestions !== null) {
        fail(`Gün ${d.dayNumber}: "${t.type}" tipi target_questions taşıyor.`);
      }
      if (t.type === "soru_cozumu" && (t.targetQuestions === null || t.targetQuestions <= 0)) {
        fail(`Gün ${d.dayNumber}: soru_cozumu görevi geçersiz target_questions taşıyor.`);
      }
    }
  }

  // Konu/ders slug'ları topics.json'da var mı + isimleri çöz.
  for (const d of days) {
    for (const t of d.tasks) {
      if (!t.topicKey || !t.subjectName) continue;
      const set = topicsBySubject.get(t.subjectName);
      if (!set || !set.has(t.topicKey)) {
        fail(`Gün ${d.dayNumber}: "${t.subjectName} / ${t.topicKey}" topics.json'da yok.`);
      }
      const displayName = topicLookup.get(`${t.subjectName}::${t.topicKey}`)!;
      t.title = t.title.replace("__PENDING_NAME__", ` ${displayName}`).replace(`${t.topicKey} `, "");
    }
  }

  // konu_calisma kapsaması: 98 tamamlanabilir konu tam 1 kez, Güncel'in 6'sı hiç almaz
  // (Doğrulama Kancası #2, Gorev_Dagitim Karar 1).
  const konuCalismaCounts = new Map<string, number>();
  for (const d of days) {
    for (const t of d.tasks) {
      if (t.type !== "konu_calisma" || !t.topicKey || !t.subjectName) continue;
      const key = `${t.subjectName}::${t.topicKey}`;
      konuCalismaCounts.set(key, (konuCalismaCounts.get(key) ?? 0) + 1);
    }
  }
  let completableCount = 0;
  for (const t of topicsData.topics) {
    const subjectName = subjectKeyToName.get(t.subject)!;
    const key = `${subjectName}::${t.key}`;
    const count = konuCalismaCounts.get(key) ?? 0;
    if (subjectName === "Güncel Bilgiler") {
      if (count !== 0) fail(`"${t.name}" (Güncel Bilgiler) bir konu_calisma almış — süreklilik konusu almamalı.`);
    } else {
      completableCount++;
      if (count !== 1) fail(`"${t.name}" tam olarak 1 konu_calisma almalı, ${count} bulundu.`);
    }
  }
  if (completableCount !== 98) fail(`Tamamlanabilir konu sayısı 98 değil: ${completableCount}`);

  // Toplam hedef soru ve ders payı (v3 dokümanının kendi "Program Doğrulaması" ile çapraz kontrol).
  const totalStated = days.reduce((sum, d) => sum + d.statedTargetQuestions, 0);
  if (totalStated !== 8027) fail(`Toplam hedef soru 8027 değil: ${totalStated}`);

  const subjectTotals: Record<string, number> = {};
  for (const d of days) {
    for (const [subject, count] of Object.entries(d.subjectBreakdown)) {
      subjectTotals[subject] = (subjectTotals[subject] ?? 0) + count;
    }
  }
  const targetShare: Record<string, number> = {
    Türkçe: 25,
    Matematik: 24,
    Tarih: 22,
    Coğrafya: 15,
    Vatandaşlık: 8,
    "Güncel Bilgiler": 6,
  };
  const totalBreakdownSum = Object.values(subjectTotals).reduce((a, b) => a + b, 0);
  for (const [subject, target] of Object.entries(targetShare)) {
    const actual = ((subjectTotals[subject] ?? 0) / totalBreakdownSum) * 100;
    const deviation = Math.abs(actual - target);
    if (deviation > 6) {
      fail(
        `"${subject}" ders payı sapması ±6 puanı aşıyor: hedef %${target}, gerçekleşen %${actual.toFixed(1)}`,
      );
    }
  }

  // ---- Çıktı ----
  const output = {
    _meta: {
      kaynak: "docs/master-program/KPSS_OS_Master_Program_v1_1.md",
      uretimTarihi: new Date().toISOString(),
      toplamGun: days.length,
      toplamHedefSoru: totalStated,
      dersPaylari: Object.fromEntries(
        Object.entries(subjectTotals).map(([k, v]) => [k, +((v / totalBreakdownSum) * 100).toFixed(2)]),
      ),
    },
    days: days.map((d) => ({
      dayNumber: d.dayNumber,
      date: d.date,
      phase: d.phase,
      isBuffer: d.isBuffer,
      isExamDay: d.isExamDay,
      note: d.note,
      tasks: d.tasks.map((t) => ({
        sortOrder: t.sortOrder,
        type: t.type,
        subjectName: t.subjectName,
        topicKey: t.topicKey,
        title: t.title,
        targetQuestions: t.targetQuestions,
      })),
    })),
  };

  return { output, actualPhaseCounts, completableCount, totalStated };
}
