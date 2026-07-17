import type { ValidationInput, ValidationRuleFn } from "../types";
import { asSnapshot } from "../snapshot";
import { isPublishableStatus } from "../../lifecycle-invariants";

/** Block Types §5.1 — LO'yu devralan destekleyici blok tipleri (Sprint 0 frozen mimari not, Architecture §5.1). */
const SUPPORTING_BLOCK_TYPES = new Set(["reference", "tip", "warning", "visual_note", "summary"]);

function outcome(valId: string, passed: boolean, locus: string) {
  return { valId, passed, locus };
}

function passthrough(valId: string, input: ValidationInput) {
  return outcome(valId, true, input.entityRef);
}

/** PLN-01: Meta-Content Plane bloğu bilgi-bağı zorunluluğundan muaf (bu kural yalnızca muafiyeti ONAYLAR, ihlal üretmez — kompozisyon-içi bağ denetimi quiz_assessment verisi gerektirir, bu snapshot'ta yok). */
export const btPln01: ValidationRuleFn = (input: ValidationInput) => passthrough("BT · PLN-01", input);

/** PLN-02: Control Plane bloğu Data Plane bilgi kompozisyonuna düğüm olarak katılamaz. */
export const btPln02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.plane !== "meta_content") return passthrough("BT · PLN-02", input);
  const participatesInKnowledge = snapshot.conceptIds.length > 0 || snapshot.factRefs.length > 0;
  return outcome("BT · PLN-02", !participatesInKnowledge, `${input.entityRef}#plane`);
};

/** PRJ-01/02: Projection Type (`prerequisite`) özgün içerik taşıyamaz VE materyalize edilmez — Block Types §5.15 gereği bu tipte bir Block'un VAR OLMASININ KENDİSİ ihlaldir. */
export const btPrj01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return passthrough("BT · PRJ-01", input);
  return outcome("BT · PRJ-01", snapshot.block.type !== "prerequisite", input.entityRef);
};

export const btPrj02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return passthrough("BT · PRJ-02", input);
  return outcome("BT · PRJ-02", snapshot.block.type !== "prerequisite", input.entityRef);
};

/**
 * `BT · nesting`: bir blok başka bloğu gömemez. Sprint 1 şeması bir blok
 * gövdesinde başka bir bloğu TEMSİL EDECEK bir kolon/yapı TANIMLAMAZ
 * (`block_version.body` serbest JSON'dır, Content Spec §1.4); gömme,
 * yapısal olarak temsil edilemeyeceğinden bu denetim mevcut snapshot
 * şeklinde yapılamaz — yapısal olarak `true` (belgelenmiş sınırlama).
 */
export const btNesting: ValidationRuleFn = (input: ValidationInput) => passthrough("BT · nesting", input);

/** SUP-01: Destekleyici blok geçerli `supports_ref` taşır. */
export const btSup01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || !SUPPORTING_BLOCK_TYPES.has(snapshot.block.type)) {
    return passthrough("BT · SUP-01", input);
  }
  return outcome("BT · SUP-01", snapshot.block.supportsRef !== null, `${input.entityRef}#supportsRef`);
};

/** SUP-02: `supports_ref` var olan published/approved hedefe işaret eder. */
export const btSup02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.supportsRef === null) return passthrough("BT · SUP-02", input);
  const targetOk = snapshot.supportsRefTargetStatus !== null && isPublishableStatus(snapshot.supportsRefTargetStatus);
  return outcome("BT · SUP-02", targetOk, `${input.entityRef}#supportsRef`);
};

/**
 * DUP-01/02: Duplicate Prevention Check — Sprint 3 `DuplicateChecker`
 * kapısından geçmeden bir Block persist edilemez (yapısal öncül DOĞRU).
 *
 * Full Red Team Finding 6 ile AYNI gerekçe (bkz. `m-rules.ts` `mRule10`
 * yorumu, ayrıntılı gerekçe orada): enjekte edilen tek gerçekleme
 * `NoopDuplicateChecker`dir, kapı GERÇEK bir tekrar tespiti YAPMAZ. `true`
 * bilinçli olarak korunur (throw etmek L4_REFERENCE'ın TAMAMINI, bu iki
 * kuralla ilgisiz 9 kural dahil, orantısız biçimde bloke ederdi); boşluk
 * burada dürüstçe belgelenir.
 */
export const btDup01: ValidationRuleFn = (input: ValidationInput) => passthrough("BT · DUP-01", input);
export const btDup02: ValidationRuleFn = (input: ValidationInput) => passthrough("BT · DUP-02", input);

/**
 * DRV-01: Derived Block (`summary`) kaynak-bağımlılık listesi taşır.
 * IMPLEMENTATION BLOCKED (dar kapsam): `derived_source` verisi bu
 * snapshot şeklinde YOKTUR (assembly bu sprintin kapsamındaki servis
 * değişikliği gerektirir, servis DEĞİŞTİRİLEMEZ). `summary` DIŞI
 * bloklar için kural uygulanmaz (`true`); `summary` için doğrulanamaz —
 * açık hata fırlatır (uydurma "geçti" ÜRETİLMEZ).
 */
export const btDrv01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.type !== "summary") return passthrough("BT · DRV-01", input);
  throw new Error(
    `BT · DRV-01 (${input.entityRef}): IMPLEMENTATION BLOCKED — derived_source verisi snapshot'ta yok ` +
      "(bkz. Sprint 4 teslim raporu §8).",
  );
};

/** REF-02: `reference` bloğu ≥1 Fact Node bağı taşır (yetim referans yasak). */
export const btRef02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.type !== "reference") return passthrough("BT · REF-02", input);
  return outcome("BT · REF-02", snapshot.factRefs.length > 0, `${input.entityRef}#factRefs`);
};

/** REF-01: Kaynak kimliği eksiksiz (ad+otorite+tarih) — bu alanların yapılandırılmış biçimi `body` JSON'ında yaşar (Content Spec §1.4, biçim serbest); yalnızca metin varlığı ile zayıf bir vekil denetim yapılabilir. */
export const btRef01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.type !== "reference") return passthrough("BT · REF-01", input);
  return outcome("BT · REF-01", Boolean(snapshot.bodyText && snapshot.bodyText.trim().length > 0), `${input.entityRef}#sourceIdentity`);
};

/**
 * REF-03/04: telif doğrulaması ve kaynak erişilebilirliği — insan
 * doğrulaması / harici erişim gerektirir (Manual düzlem, §3.2 tablosu);
 * saf domain katmanında ASLA otomatik onaylanamaz. Deterministik ve
 * dürüst: her zaman insan teyidine muhtaç sayılır (`false`), sessizce
 * PASS ÜRETİLMEZ.
 */
export const btRef03: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || snapshot.block.type !== "reference") return passthrough("BT · REF-03", input);
  return outcome("BT · REF-03", false, `${input.entityRef}#copyrightVerification`);
};
export const btRef04: ValidationRuleFn = (input: ValidationInput) => passthrough("BT · REF-04", input);

export const BT_RULES: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ["BT · PLN-01", btPln01],
  ["BT · PLN-02", btPln02],
  ["BT · PRJ-01", btPrj01],
  ["BT · PRJ-02", btPrj02],
  ["BT · nesting", btNesting],
  ["BT · SUP-01", btSup01],
  ["BT · SUP-02", btSup02],
  ["BT · DUP-01", btDup01],
  ["BT · DUP-02", btDup02],
  ["BT · DRV-01", btDrv01],
  ["BT · REF-01", btRef01],
  ["BT · REF-02", btRef02],
  ["BT · REF-03", btRef03],
  ["BT · REF-04", btRef04],
]);
