/**
 * Bölüm 22 — Insight Engine: R1–R8 kural tabanlı çekirdek. Her fonksiyon saf
 * bir "koşul → sinyal" değerlendiricisidir; hiçbir DB erişimi yapmaz (Bölüm 19
 * katman kuralı). Orkestrasyon (sorgular, `dedupe_key` üretimi için tarih/hafta
 * bağlamı, insert/resolve) `actions/cron.ts`'in adım 5'inde yapılır.
 *
 * **R6 (Süre) bilinçli olarak uygulanmamıştır:** Architecture Final v1.0
 * Bölüm 22, R6 için yalnızca "Son 2 genel denemede süre aşımı/dengesizliği"
 * der; ne "aşım" için sayısal bir eşik ne de "dengesizlik" için bir formül
 * tanımlar. Ayrıca "dengesizlik" ders bazlı süre kırılımı gerektirir, ama
 * şema (`exams.duration_min`) yalnızca denemenin TOPLAM süresini tutar — ders
 * bazlı süre hiç modellenmemiştir (Bölüm 10.10/10.11). Yeni bir sayısal eşik
 * icat etmek "yeni business rule icat etme" kısıtını ihlal eder; bu nedenle
 * R6 kullanıcı onayıyla kapsam dışı bırakılmıştır (S4-A Final QA Report'ta
 * belgelenmiştir).
 *
 * **R7 "kritik" şiddeti de bilinçli olarak hiç üretilmez:** Bölüm 22 "yalnızca
 * kalıcı büyük sapmada kritik" der ama "büyük" (kaç puan) ve "kalıcı" (kaç
 * gün) için sayısal bir tanım vermez. Implementation Plan'ın S4 test kriteri
 * (Bölüm 26.1) yalnızca "Temel fazda kritik üretmediği" ve "kümülatif plan
 * hedefine göre ölçtüğü" şartlarını arar — 'kritik'in fiilen üretilmesini
 * şart koşmaz. Bu yüzden yalnızca 'bilgi' (Temel) / 'uyari' (Gelişim ve
 * sonrası) üretilir; 'kritik' dalı sayısal eşik icat edilmeden bırakılmıştır.
 */

export type InsightSeverity = "bilgi" | "uyari" | "kritik";

export type InsightType =
  | "zayif_konu"
  | "dusus_trendi"
  | "yukselis_trendi"
  | "tekrar_birikimi"
  | "davranissal"
  | "agirlik_sapmasi"
  | "devir_tikanmasi";

export type InsightRuleKey = "R1" | "R2" | "R3" | "R4" | "R5" | "R7" | "R8";

export type ProgramPhase = "temel" | "gelisim" | "deneme" | "taper" | "sinav";

export type InsightSignal = {
  ruleKey: InsightRuleKey;
  type: InsightType;
  severity: InsightSeverity;
  title: string;
  body: string;
  subjectId: string | null;
  topicId: string | null;
  dedupeKey: string;
};

/** Dedupe key'lerin hafta bileşeni için ISO 8601 hafta string'i (ör. "2026-W28"). */
export function getIsoWeekString(date: Date): string {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNumber = target.getUTCDay() || 7; // Pazartesi=1 .. Pazar=7
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNumber = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNumber).padStart(2, "0")}`;
}

const R1_MIN_QUESTIONS = 20;
const R1_ACCURACY_THRESHOLD_PCT = 60;

/** R1 — Zayıf konu: son 50 soruda doğruluk < %60 (min 20 soru). */
export function evaluateWeakTopicRule(input: {
  subjectId: string;
  subjectName: string;
  topicId: string;
  topicName: string;
  accumulatedQuestions: number;
  last50AccuracyPct: number;
  isoWeek: string;
}): InsightSignal | null {
  if (input.accumulatedQuestions < R1_MIN_QUESTIONS) return null;
  if (input.last50AccuracyPct >= R1_ACCURACY_THRESHOLD_PCT) return null;

  return {
    ruleKey: "R1",
    type: "zayif_konu",
    severity: "uyari",
    title: `${input.subjectName} · ${input.topicName}: hedefli set gerekiyor`,
    body: `Son ${input.accumulatedQuestions} soruda doğruluk %${Math.round(input.last50AccuracyPct)} — %${R1_ACCURACY_THRESHOLD_PCT} eşiğinin altında. Bu konuya hedefli bir soru seti çöz.`,
    subjectId: input.subjectId,
    topicId: input.topicId,
    dedupeKey: `R1:topic:${input.topicId}:${input.isoWeek}`,
  };
}

const TREND_WINDOW = 3;

/** R2/R3 — Derste son 3 genel deneme neti ardışık düşüşte/yükselişte. */
export function evaluateExamTrendRule(input: {
  subjectId: string;
  subjectName: string;
  lastThreeNetsChronological: number[]; // eskiden yeniye sıralı, uzunluk tam 3 olmalı
  latestExamId: string;
}): InsightSignal | null {
  const nets = input.lastThreeNetsChronological;
  if (nets.length < TREND_WINDOW) return null;
  const [oldest, middle, newest] = nets;

  if (oldest > middle && middle > newest) {
    return {
      ruleKey: "R2",
      type: "dusus_trendi",
      severity: "kritik",
      title: `${input.subjectName}'de 3 denemedir düşüş`,
      body: `Son 3 genel denemede net art arda düştü: ${oldest} → ${middle} → ${newest}. Bu dersi öncelikli çalışma listene al.`,
      subjectId: input.subjectId,
      topicId: null,
      dedupeKey: `R2:subject:${input.subjectId}:${input.latestExamId}`,
    };
  }

  if (oldest < middle && middle < newest) {
    return {
      ruleKey: "R3",
      type: "yukselis_trendi",
      severity: "bilgi",
      title: `${input.subjectName}'de yükseliş sürüyor`,
      body: `Son 3 genel denemede net art arda yükseldi: ${oldest} → ${middle} → ${newest}. Bu tempoyu koru.`,
      subjectId: input.subjectId,
      topicId: null,
      dedupeKey: `R3:subject:${input.subjectId}:${input.latestExamId}`,
    };
  }

  return null;
}

const R4_OVERDUE_THRESHOLD = 10;

/** R4 — Tekrar birikimi: vadesi geçmiş aktif SR maddesi sayısı > 10. */
export function evaluateReviewBacklogRule(input: {
  overdueCount: number;
  isoWeek: string;
}): InsightSignal | null {
  if (input.overdueCount <= R4_OVERDUE_THRESHOLD) return null;

  return {
    ruleKey: "R4",
    type: "tekrar_birikimi",
    severity: "uyari",
    title: "Tekrar borcu birikiyor",
    body: `Vadesi geçmiş ${input.overdueCount} aktif tekrar maddesi var (eşik: ${R4_OVERDUE_THRESHOLD}). Tekrar kuyruğunu bugün öncelikli çalış.`,
    subjectId: null,
    topicId: null,
    dedupeKey: `R4:global:${input.isoWeek}`,
  };
}

const R5_MIN_WRONG = 8;
const R5_DOMINANT_SHARE_THRESHOLD_PCT = 50;

/** R5 — Davranışsal: derste son 14 gün yanlışlarında tek neden ≥ %50 (min 8). */
export function evaluateBehavioralRule(input: {
  subjectId: string;
  subjectName: string;
  reasonCounts: Record<string, number>;
  isoWeek: string;
}): InsightSignal | null {
  const total = Object.values(input.reasonCounts).reduce((sum, n) => sum + n, 0);
  if (total < R5_MIN_WRONG) return null;

  let dominantReason: string | null = null;
  let dominantCount = 0;
  for (const [reason, count] of Object.entries(input.reasonCounts)) {
    if (count > dominantCount) {
      dominantReason = reason;
      dominantCount = count;
    }
  }
  if (!dominantReason) return null;

  const sharePct = (100 * dominantCount) / total;
  if (sharePct < R5_DOMINANT_SHARE_THRESHOLD_PCT) return null;

  return {
    ruleKey: "R5",
    type: "davranissal",
    severity: "uyari",
    title: `${input.subjectName}'de tekrarlayan hata nedeni`,
    body: `Son 14 günde ${input.subjectName} yanlışlarının %${Math.round(sharePct)}'i "${dominantReason}" nedeniyle (toplam ${total} yanlış). Bu nedene özel çalışma yöntemini gözden geçir.`,
    subjectId: input.subjectId,
    topicId: null,
    dedupeKey: `R5:subject:${input.subjectId}:${input.isoWeek}`,
  };
}

const R7_DEVIATION_THRESHOLD_PCT = 6;

/**
 * R7 — Ağırlık sapması (RT2-08): çalışma payı, kümülatif plan hedefinden > 6
 * puan sapıyorsa. Referans **kümülatif plan hedefi**dir, çıplak sınav ağırlığı
 * değil (Bölüm 3.1/6.4) — v3 programını sabote etmemek için. Temel fazda
 * yalnızca 'bilgi'; Gelişim ve sonrasında 'uyari'. 'Kritik' hiç üretilmez
 * (bkz. dosya başı not).
 */
export function evaluateWeightDeviationRule(input: {
  subjectId: string;
  subjectName: string;
  cumulativeTargetSharePct: number;
  actualSharePct: number;
  phase: ProgramPhase;
  isoWeek: string;
}): InsightSignal | null {
  const deviation = input.actualSharePct - input.cumulativeTargetSharePct;
  if (Math.abs(deviation) <= R7_DEVIATION_THRESHOLD_PCT) return null;

  const severity: InsightSeverity = input.phase === "temel" ? "bilgi" : "uyari";
  const sign = deviation > 0 ? "+" : "";

  return {
    ruleKey: "R7",
    type: "agirlik_sapmasi",
    severity,
    title: `${input.subjectName} çalışma payı plandan sapıyor`,
    body: `Plan bugüne kadar %${Math.round(input.cumulativeTargetSharePct)} ${input.subjectName} dedi, sen %${Math.round(input.actualSharePct)} yaptın (sapma ${sign}${Math.round(deviation)} puan).`,
    subjectId: input.subjectId,
    topicId: null,
    dedupeKey: `R7:subject:${input.subjectId}:${input.isoWeek}`,
  };
}

/**
 * R8 — Devir tıkanması: görev 2. kez devretti (Bölüm 6.6). Koşulun kendisi
 * (`carryCount >= 2` iken hâlâ `bekliyor`) `domain/carryover.ts`teki
 * `decideTaskCarry`nin `carry_blocked` sonucudur — burada tekrar
 * uygulanmaz; çağıran taraf yalnızca zaten `carry_blocked` kararı verilmiş
 * görevler için bu sinyali üretir.
 */
export function evaluateCarryBlockedRule(input: {
  taskId: string;
  taskTitle: string;
  subjectId: string | null;
  topicId: string | null;
}): InsightSignal {
  return {
    ruleKey: "R8",
    type: "devir_tikanmasi",
    severity: "uyari",
    title: `Görev tıkandı: ${input.taskTitle}`,
    body: "Bu görev 2 kez devretti ve hâlâ tamamlanmadı. Görevi böl veya iptal et.",
    subjectId: input.subjectId,
    topicId: input.topicId,
    dedupeKey: `R8:task:${input.taskId}`,
  };
}
