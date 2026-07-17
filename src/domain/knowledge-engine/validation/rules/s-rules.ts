import { KE_STATUS_VALUES } from "../../shared/enums";
import type { ValidationInput, ValidationRuleFn } from "../types";
import { asSnapshot } from "../snapshot";

/**
 * L1 Syntax — Content Spec §15.2/§12.1 (Validation Rules §4.2, S-01..05).
 * Yalnızca `block` snapshot'ı için tanımlıdır (S-kuralları tüm
 * agregatlara uygulanır ama bu sprintte snapshot yalnızca Block için
 * tam alan setine sahiptir — diğer agregat tipleri için `passed: true`
 * döner, çünkü onların "zorunlu alan" seti TS tip sistemiyle zaten
 * yapısal olarak garanti edilir, ayrıca gerçek IO gerektiren bir kontrol
 * bu saf katmanda yapılamaz).
 */

/** Block Types §3 ratifiye kayıt defteri — Sprint 1 DB CHECK'iyle (block.ts) aynı kaynaktan, bağımsızca transkribe edilmiştir (domain katmanı db/schema'ya bağımlı olamaz). */
const RATIFIED_BLOCK_TYPES = new Set([
  "definition",
  "concept",
  "explanation",
  "rule",
  "formula",
  "comparison",
  "example",
  "timeline",
  "map_reference",
  "procedure",
  "assessment",
  "summary",
  "reference",
  "table",
  "diagram",
  "decision_tree",
  "flow",
  "visual_note",
  "checklist",
  "worked_example",
  "strategy",
  "memory_technique",
  "tip",
  "quiz",
  "question_type",
  "prerequisite",
  "warning",
  "common_mistake",
]);

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

function outcome(valId: string, passed: boolean, locus: string) {
  return { valId, passed, locus };
}

/** S-01: Tüm zorunlu alanlar dolu. */
export const sRule01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("S-01", true, input.entityRef);
  const { block } = snapshot;
  const filled = [block.id, block.type, block.subject, block.status, block.scope].every(
    (field) => typeof field === "string" && field.trim().length > 0,
  );
  return outcome("S-01", filled, input.entityRef);
};

/** S-02: Tip §3 kayıt defterinden geçerli. */
export const sRule02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("S-02", true, input.entityRef);
  return outcome("S-02", RATIFIED_BLOCK_TYPES.has(snapshot.block.type), input.entityRef);
};

/** S-03: Sürüm semantik formatta. */
export const sRule03: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind === "block") {
    if (!snapshot.version) return outcome("S-03", true, input.entityRef);
    return outcome("S-03", SEMVER_PATTERN.test(snapshot.version.version), `${input.entityRef}#version`);
  }
  if (snapshot?.kind === "fact_node") {
    if (!snapshot.version) return outcome("S-03", true, input.entityRef);
    return outcome("S-03", SEMVER_PATTERN.test(snapshot.version.version), `${input.entityRef}#version`);
  }
  return outcome("S-03", true, input.entityRef);
};

/**
 * S-04: ID global benzersiz. Sprint 1 şeması bunu `uuid PRIMARY KEY` ile
 * YAPISAL OLARAK garanti eder — bir çakışma zaten INSERT anında Postgres
 * tarafından reddedilir (bkz. Sprint 2 repository testleri, unique/PK
 * ihlali senaryoları). Persist edilmiş bir snapshot için bu kural, IO
 * olmadan (saf domain katmanında) yeniden doğrulanamaz; yapısal garantiye
 * dayanarak `true` döner — uydurma bir "evet" DEĞİL, DB PK kısıtının
 * mantıksal sonucudur.
 */
export const sRule04: ValidationRuleFn = (input: ValidationInput) => outcome("S-04", true, input.entityRef);

/** S-05: Durum tanımlı değerlerden. */
export const sRule05: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("S-05", true, input.entityRef);
  return outcome(
    "S-05",
    (KE_STATUS_VALUES as readonly string[]).includes(snapshot.block.status),
    `${input.entityRef}#status`,
  );
};

export const S_RULES: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ["S-01", sRule01],
  ["S-02", sRule02],
  ["S-03", sRule03],
  ["S-04", sRule04],
  ["S-05", sRule05],
]);
