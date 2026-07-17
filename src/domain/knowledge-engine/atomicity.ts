/**
 * Atomiklik testi determinantı — Content Spec §4.2 (A1–A5) birebir
 * transkripsiyonu (Architecture §15 domain modülü `atomicity.ts`, §18.1
 * "Atomicity test A1–A5").
 *
 * Saf/IO'suz. §4.2 beş ölçütlü OBJEKTİF bir testtir, ancak ölçütlerin
 * doğası farklıdır (bkz. Sprint 5 teslim raporu §6):
 *   - A1 (kaç bağımsız olgu?), A2 (bölününce değer kaybı?), A5 (tek Quiz ile
 *     test edilebilir mi?) → İÇERİĞİN ANLAMINI çözmeyi gerektiren SEMANTİK
 *     yargılardır; saf domain (yapısal sayım) bunları deterministik
 *     üretemez → `human_judgment` olarak dürüstçe işaretlenir (uydurma
 *     "geçti"/"kaldı" ÜRETİLMEZ).
 *   - A3 (tek bir Learning Objective'e bağlanabiliyor mu?), A4 (tek bir
 *     kanonik kaynağa dayanıyor mu?) → YAPISAL sayımlarla (LO sayısı,
 *     kanonik kaynak sayısı) DETERMİNİSTİK olarak değerlendirilebilir
 *     (§4.4: her atom tek Concept'e bağlanır ve bir kanonik kaynağa dayanır).
 *
 * Bu modül bir validation KURALI değildir (S/M/P registry'sinde yer almaz);
 * yazım/review zamanı için saf bir determinant kütüphanesidir (§15).
 */

export type AtomicityCriterion = "A1" | "A2" | "A3" | "A4" | "A5";

export type CriterionOutcome =
  | { readonly criterion: AtomicityCriterion; readonly kind: "pass" }
  | { readonly criterion: AtomicityCriterion; readonly kind: "fail" }
  /** Semantik/insan yargısı gerektiren, saf katmanda deterministik olmayan ölçüt. */
  | { readonly criterion: AtomicityCriterion; readonly kind: "human_judgment" };

/** §4.2'nin her ölçütünün özet sorusu (denetim/UI yüzeyi için). */
export const ATOMICITY_QUESTIONS: Readonly<Record<AtomicityCriterion, string>> = {
  A1: "Kaç bağımsız olgu içeriyor? (tam olarak 1)",
  A2: "İkiye bölündüğünde her parça hâlâ öğrenme değeri taşıyor mu? (hayır)",
  A3: "Tek bir Learning Objective'e bağlanabiliyor mu? (evet)",
  A4: "Tek bir kanonik kaynağa dayanıyor mu? (evet)",
  A5: "Tek bir Quiz sorusuyla test edilebilir mi? (evet)",
};

/** A3/A4'ün deterministik değerlendirilmesi için gereken yapısal sayımlar. */
export interface AtomicityStructuralInput {
  /** Bloğa bağlı Learning Objective sayısı (§4.2 A3 / §4.4 tek Concept ilkesi). */
  readonly learningObjectiveCount: number;
  /** Bloğun dayandığı ayrık kanonik kaynak (Fact Node) sayısı (§4.2 A4). */
  readonly canonicalSourceCount: number;
}

/**
 * §4.2 testini uygular: A3/A4 yapısal sayımdan deterministik; A1/A2/A5
 * `human_judgment`. Tüm beş ölçütü sırayla döner (eksiksiz checklist).
 */
export function evaluateAtomicity(input: AtomicityStructuralInput): readonly CriterionOutcome[] {
  return [
    { criterion: "A1", kind: "human_judgment" },
    { criterion: "A2", kind: "human_judgment" },
    { criterion: "A3", kind: input.learningObjectiveCount === 1 ? "pass" : "fail" },
    { criterion: "A4", kind: input.canonicalSourceCount === 1 ? "pass" : "fail" },
    { criterion: "A5", kind: "human_judgment" },
  ];
}

/**
 * §4.2 machine-checkable alt-kümesi (A3 ∧ A4). `true` = yapısal olarak
 * atomik ADAYI (semantik A1/A2/A5 insan teyidi hâlâ gerekir; §4.2 "herhangi
 * bir madde başarısızsa atomik değildir" — bu yüzden bu, atomikliğin
 * GEREK koşuludur, YETER koşulu değildir).
 */
export function isStructurallyAtomic(input: AtomicityStructuralInput): boolean {
  return input.learningObjectiveCount === 1 && input.canonicalSourceCount === 1;
}

/** İnsan yargısı bekleyen ölçütler (UI'ın reviewer'a soracakları). */
export function pendingHumanJudgment(input: AtomicityStructuralInput): readonly AtomicityCriterion[] {
  return evaluateAtomicity(input)
    .filter((o) => o.kind === "human_judgment")
    .map((o) => o.criterion);
}
