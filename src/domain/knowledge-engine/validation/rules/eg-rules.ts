import type { ValidationInput, ValidationRuleFn } from "../types";
import { asSnapshot } from "../snapshot";
import {
  containsBlacklistedTerm,
  containsDecorativePunctuation,
  containsDirectAddress,
  containsHedging,
  exclamationCount,
  splitSentences,
  wordCount,
} from "./rule-helpers";

/** Editorial §3.2 istisnası: assessment/quiz yönerge cümleleri ikinci şahıs istisnasına sahiptir. */
const VOICE_EXEMPT_TYPES = new Set(["assessment", "quiz"]);

function outcome(valId: string, passed: boolean, locus: string) {
  return { valId, passed, locus };
}

function passthrough(valId: string, input: ValidationInput) {
  return outcome(valId, true, input.entityRef);
}

function blockText(input: ValidationInput): { text: string | null; type: string | null } {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return { text: null, type: null };
  return { text: snapshot.bodyText, type: snapshot.block.type };
}

/** F1: Dolgu/meta-cümle — Editorial §10 F1 örnekleri. */
const FILLER_PHRASES = ["bu bölümde şunu öğreneceğiz", "çok önemli bir konu", "şimdi geçelim"];
export const egF1: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F1", input);
  return outcome("EG · F1", !containsBlacklistedTerm(text, FILLER_PHRASES), `${input.entityRef}#tone`);
};

/** F2: Öznel değer yargısı — Blacklist çekirdek örnekleri (Editorial §3.4). */
export const egF2: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F2", input);
  return outcome("EG · F2", !containsBlacklistedTerm(text), `${input.entityRef}#tone`);
};

/** F3: Abartı/pekiştirme — Blacklist çekirdek örnekleri. */
export const egF3: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F3", input);
  return outcome("EG · F3", !containsBlacklistedTerm(text, ["asla", "her zaman", "son derece"]), `${input.entityRef}#tone`);
};

/** F4: Doğrudan hitap/birinci şahıs — Editorial §3.2 (assessment/quiz istisnası). */
export const egF4: ValidationRuleFn = (input) => {
  const { text, type } = blockText(input);
  if (!text || (type && VOICE_EXEMPT_TYPES.has(type))) return passthrough("EG · F4", input);
  return outcome("EG · F4", !containsDirectAddress(text), `${input.entityRef}#voice`);
};

/** F5: Belirsizleştirme — Editorial §10 F5. */
export const egF5: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F5", input);
  return outcome("EG · F5", !containsHedging(text), `${input.entityRef}#tone`);
};

/**
 * F6: Uydurma terim/kaynak — Concept Registry/Glossary'ye karşı SÖZCÜKSEL
 * çapraz-denetim gerektirir (IO); saf domain katmanında (bu snapshot
 * şeklinde) mevcut değildir. Diğer F-ailesi üyeleriyle (F1-5/7/9) AYNI
 * uygulanabilirlik eşiğini paylaşır: metin taşımayan bir varlık için bu
 * kural zaten UYGULANAMAZ (denetlenecek bir şey yok) — o durumda yapısal
 * geçiş. Metin VARSA denetim IMPLEMENTATION BLOCKED'dır (uydurma "geçti" ÜRETİLMEZ).
 */
export const egF6: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F6", input);
  throw new Error(`EG · F6 (${input.entityRef}): IMPLEMENTATION BLOCKED — Glossary/Concept çapraz-denetimi snapshot'ta yok (bkz. Sprint 4 teslim raporu §8).`);
};

/** F7: Duygusal/korkutucu çerçeveleme — Blacklist çekirdek örnekleri. */
export const egF7: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F7", input);
  return outcome("EG · F7", !containsBlacklistedTerm(text, ["maalesef", "korkunç"]), `${input.entityRef}#tone`);
};

/**
 * F8: Olgu-yorum karışımı — anlamsal ayrım gerektirir, makineyle metinden
 * deterministik ÇIKARILAMAZ (§10; Validation §6.1: "Mandatory ⇒ makine
 * deterministik PASS/FAIL verebilmeli" — metin-analiziyle bu asla
 * sağlanamaz, bu yüzden KOŞULSUZ `false` §6.1'i ihlal ederdi).
 *
 * P2-O.1 — Editorial §11.2 ER-7 ("Yasaklı ifade | PASS ölçütü: F1–F10 yok")
 * + §12 ED-10 ("Editoryal reviewer (ER-1…8) onayı alındı") + Review_Workflow
 * §19.1 ("APPROVE = tüm Exit Criteria/checklist geçti") zinciri: F8'in
 * yargı katmanı, reviewer'ın GERÇEK exact-version onayıyla — ED-10'un P2-M'de
 * ZATEN okuduğu `hasHumanEditorialApproval` alanıyla — deterministik olarak
 * karşılanır. Bu YENİ/ikinci bir onay İCAT ETMEZ: TEK reviewer kararı
 * editoryal checklist'in (ER-1..8, dolayısıyla ER-7/F1-F10) TAMAMINI
 * kapsar (Review_Workflow §19.1 "tüm Exit Criteria"). Block olmayan bir
 * snapshot için ED-10 ile AYNI fail-closed davranış korunur.
 */
export const egF8: ValidationRuleFn = (input) => {
  const snapshot = asSnapshot(input.entityData);
  const approved = snapshot?.kind === "block" && snapshot.hasHumanEditorialApproval;
  return outcome("EG · F8", approved, `${input.entityRef}#factOpinionMix`);
};

/** F9: Süsleme noktalama — çoklu ünlem/soru işareti. */
export const egF9: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · F9", input);
  return outcome("EG · F9", !containsDecorativePunctuation(text), `${input.entityRef}#punctuation`);
};

/**
 * F10: Yanlışı pekiştiren ifade — `common_mistake` tipi için deterministik
 * yapısal istisna KORUNUR (DEĞİŞMEDİ). Diğer tüm tipler için yargı katmanı
 * F8 ile AYNI kanıt zincirini (ER-7 → ED-10 → APPROVE) kullanır — AYNI
 * `hasHumanEditorialApproval` alanı okunur, ikinci bir onay İCAT EDİLMEZ
 * (P2-O.1, bkz. `egF8` doc'u).
 */
export const egF10: ValidationRuleFn = (input) => {
  const { type } = blockText(input);
  if (type === "common_mistake") return passthrough("EG · F10", input);
  const snapshot = asSnapshot(input.entityData);
  const approved = snapshot?.kind === "block" && snapshot.hasHumanEditorialApproval;
  return outcome("EG · F10", approved, `${input.entityRef}#misconceptionReinforcement`);
};

/** BLACKLIST: Editoryal Blacklist eşleşmesi = 0 (deterministik, §3.4). */
export const egBlacklist: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · BLACKLIST", input);
  return outcome("EG · BLACKLIST", !containsBlacklistedTerm(text), `${input.entityRef}#blacklist`);
};

/** TONE — yalnızca deterministik alt-katman (ünlem=0, cümle≤35 kelime); yargı katmanı otomatikleştirilmez (§3.3.3, tek kimlik). */
export const egTone: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · TONE", input);
  if (exclamationCount(text) > 0) return outcome("EG · TONE", false, `${input.entityRef}#exclamation`);
  const tooLong = splitSentences(text).some((s) => wordCount(s) > 35);
  return outcome("EG · TONE", !tooLong, `${input.entityRef}#sentenceLength`);
};

/** VOICE: kişisiz/edilgen; ikinci/birinci şahıs yok (soru-yönergesi istisnası). */
export const egVoice: ValidationRuleFn = (input) => {
  const { text, type } = blockText(input);
  if (!text || (type && VOICE_EXEMPT_TYPES.has(type))) return passthrough("EG · VOICE", input);
  return outcome("EG · VOICE", !containsDirectAddress(text), `${input.entityRef}#voice`);
};

/**
 * SPELLING: Pinlenmiş TDK imlası. Governance-sahipli `spelling_authority`
 * register'ının şeması B-3 (Sprint 1) ile IMPLEMENTATION BLOCKED'dır —
 * hiçbir frozen belge bu register'ın kolon yapısını tanımlamaz. Metin
 * taşımayan bir varlık için imla denetimi zaten UYGULANAMAZ (F6 ile aynı
 * eşik); metin VARSA IMPLEMENTATION BLOCKED (uydurma imla denetimi YAPILMAZ).
 */
export const egSpelling: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · SPELLING", input);
  throw new Error(`EG · SPELLING (${input.entityRef}): IMPLEMENTATION BLOCKED — spelling_authority register şeması B-3 ile bloklu (bkz. Sprint 1 teslim raporu §7, Sprint 4 teslim raporu §8).`);
};

/** TERM: Kanonik terim (Concept Registry) — Glossary IO gerektirir, snapshot'ta yok. Metin yoksa uygulanamaz (yapısal geçiş); metin varsa IMPLEMENTATION BLOCKED. */
export const egTerm: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · TERM", input);
  throw new Error(`EG · TERM (${input.entityRef}): IMPLEMENTATION BLOCKED — Glossary/Concept Registry çapraz-denetimi snapshot'ta yok (bkz. Sprint 4 teslim raporu §8).`);
};

/** ESCAPE: ≤35 sınırının verbatim/kanonik istisnası — kapsam/işaretleme denetimidir, `bodyText` çıkarımının (çağıran taraf sorumluluğu) escape-işaretli bölümleri zaten dışladığı varsayılır; burada yalnızca kapsamın doğru işaretlendiği ONAYLANIR (yapısal geçiş). */
export const egEscape: ValidationRuleFn = (input) => passthrough("EG · ESCAPE", input);

/** ER-1..8: Editoryal reviewer kontrol listesi — insan-yargısı katmanı (Manual/Informational); motor FAIL üretmez, her zaman "henüz insan tarafından teyit edilmedi" işaretler (§6.3). */
function makeManualReviewerCheck(sourceCode: string): ValidationRuleFn {
  return (input) => outcome(sourceCode, false, `${input.entityRef}#humanReviewPending`);
}
export const egEr1 = makeManualReviewerCheck("EG · ER-1");
export const egEr2 = makeManualReviewerCheck("EG · ER-2");
export const egEr3 = makeManualReviewerCheck("EG · ER-3");
export const egEr4 = makeManualReviewerCheck("EG · ER-4");
export const egEr5 = makeManualReviewerCheck("EG · ER-5");
export const egEr6 = makeManualReviewerCheck("EG · ER-6");
export const egEr7 = makeManualReviewerCheck("EG · ER-7");
export const egEr8 = makeManualReviewerCheck("EG · ER-8");

/** ED-1/2: Ton/Hitap DoD maddeleri — TONE/VOICE'e eşdeğer denetim uygular (bileşik, §12). */
export const egEd1: ValidationRuleFn = (input, registry) => ({ ...egTone(input, registry), valId: "EG · ED-1" });
export const egEd2: ValidationRuleFn = (input, registry) => ({ ...egVoice(input, registry), valId: "EG · ED-2" });

/** ED-3: Terim+imla — TERM/SPELLING'in ikisini de gerektirir; ikisiyle AYNI eşik (metin yoksa uygulanamaz/geçiş, varsa BLOCKED). */
export const egEd3: ValidationRuleFn = (input) => {
  const { text } = blockText(input);
  if (!text) return passthrough("EG · ED-3", input);
  throw new Error(`EG · ED-3 (${input.entityRef}): IMPLEMENTATION BLOCKED — TERM/SPELLING alt-denetimleri bloklu (bkz. Sprint 4 teslim raporu §8).`);
};

/** ED-4: Kanonik olgular birebir — M-06/M-07'nin yapısal garantisiyle aynı gerekçe. */
export const egEd4: ValidationRuleFn = (input) => passthrough("EG · ED-4", input);

/**
 * ED-5/6: Biçim/tutarlılık — sunum/render denetimi (Content Spec §1.4
 * gereği biçim implementasyona bırakılmıştır) ve çapraz-blok tutarlılık
 * (tek-entity snapshot kapsamı dışı, global bir taramaya ihtiyaç duyar).
 * Bu iki madde bu snapshot şekliyle DENETLENEMEZ; yapısal geçiş.
 */
export const egEd5: ValidationRuleFn = (input) => passthrough("EG · ED-5", input);
export const egEd6: ValidationRuleFn = (input) => passthrough("EG · ED-6", input);

/** ED-7: Düzleme uygunluk — PLN-02 ile aynı denetim. */
export const egEd7: ValidationRuleFn = (input) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.plane !== "meta_content") return passthrough("EG · ED-7", input);
  const participatesInKnowledge = snapshot.conceptIds.length > 0 || snapshot.factRefs.length > 0;
  return outcome("EG · ED-7", !participatesInKnowledge, `${input.entityRef}#plane`);
};

/** ED-8: Derived yeni olgu içermiyor / Projection yazılmadı — PRJ-01/02 ile örtüşür (Projection tarafı); Derived tarafı DRV-01 gibi snapshot'ta veri eksikliğinden BLOCKED (yalnızca `summary` tipi için). */
export const egEd8: ValidationRuleFn = (input) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return passthrough("EG · ED-8", input);
  if (snapshot.block.type === "prerequisite") return outcome("EG · ED-8", false, `${input.entityRef}#projection`);
  if (snapshot.block.type === "summary") {
    throw new Error(`EG · ED-8 (${input.entityRef}): IMPLEMENTATION BLOCKED — derived_source verisi snapshot'ta yok (bkz. Sprint 4 teslim raporu §8).`);
  }
  return passthrough("EG · ED-8", input);
};

/** ED-9: F1–F10 yasaklı ifade yok — bileşik (tüm F-ailesini VE'ler). */
export const egEd9: ValidationRuleFn = (input, registry) => {
  const checks = [egF1, egF2, egF3, egF4, egF5, egF7, egF9]; // F6/F8/F10 BLOCKED/deterministik-manual, ayrı denetlenir
  for (const check of checks) {
    const result = check(input, registry);
    if (!result.passed) return outcome("EG · ED-9", false, result.locus ?? input.entityRef);
  }
  return outcome("EG · ED-9", true, input.entityRef);
};

/**
 * ED-10: Editoryal reviewer onayı alındı (§6.3; Review Workflow §19.1.1
 * dört-göz). P2-M — snapshot artık GERÇEK kanıt taşır
 * (`BlockSnapshot.hasHumanEditorialApproval`, `DrizzleValidationService`
 * tarafından `review_record`den, TAM sürüm eşleşmesiyle DOLDURULUR — bkz.
 * `snapshot.ts` doc'u). Yalnızca Block için gerçek denetim yapılır; Block
 * OLMAYAN bir snapshot için (ör. concept/page) önceki KOŞULSUZ `false`
 * davranışı DEĞİŞTİRİLMEDİ — bu kural yalnızca Block onayı için kablolanır,
 * kapsam genişletilmez (P2-M Section 12).
 */
export const egEd10: ValidationRuleFn = (input) => {
  const snapshot = asSnapshot(input.entityData);
  const approved = snapshot?.kind === "block" && snapshot.hasHumanEditorialApproval;
  return outcome("EG · ED-10", approved, `${input.entityRef}#reviewerApproval`);
};

export const EG_RULES: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ["EG · F1", egF1],
  ["EG · F2", egF2],
  ["EG · F3", egF3],
  ["EG · F4", egF4],
  ["EG · F5", egF5],
  ["EG · F6", egF6],
  ["EG · F7", egF7],
  ["EG · F8", egF8],
  ["EG · F9", egF9],
  ["EG · F10", egF10],
  ["EG · BLACKLIST", egBlacklist],
  ["EG · TONE", egTone],
  ["EG · VOICE", egVoice],
  ["EG · SPELLING", egSpelling],
  ["EG · TERM", egTerm],
  ["EG · ESCAPE", egEscape],
  ["EG · ER-1", egEr1],
  ["EG · ER-2", egEr2],
  ["EG · ER-3", egEr3],
  ["EG · ER-4", egEr4],
  ["EG · ER-5", egEr5],
  ["EG · ER-6", egEr6],
  ["EG · ER-7", egEr7],
  ["EG · ER-8", egEr8],
  ["EG · ED-1", egEd1],
  ["EG · ED-2", egEd2],
  ["EG · ED-3", egEd3],
  ["EG · ED-4", egEd4],
  ["EG · ED-5", egEd5],
  ["EG · ED-6", egEd6],
  ["EG · ED-7", egEd7],
  ["EG · ED-8", egEd8],
  ["EG · ED-9", egEd9],
  ["EG · ED-10", egEd10],
]);
