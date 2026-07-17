import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import {
  OUTPUT_CONTRACT_ITEMS,
  type AiOutputContract,
  type GeneratedBlockDraft,
  type OutputContractCode,
  type PreValidationCode,
  type PreValidationReport,
} from "../../ai/types";
import type { OutputContractAssembler } from "../../ai/output-contract";

/**
 * `DeterministicOutputContractAssembler` — `OutputContractAssembler`in
 * (Sprint 0, frozen) gerçeklemesi. AI Contract §26 OC-1..10: "Herhangi biri
 * karşılanmıyorsa çıktı geçersizdir ve AI bunun yerine bir sinyal döndürür."
 *
 * Frozen imza `assemble(draft, preValidation)` — GroundingSet PARAMETRESİ
 * YOK. Bu yüzden her OC maddesi yalnızca `PreValidationReport`ün (aynı
 * kanıt tabanını paylaşan) ilgili PRE sonucundan TÜRETİLİR — tekrar
 * hesaplanmaz (DRY):
 *   OC-1 (traceability)         ← PRE-1
 *   OC-2 (sıfır hallucination)  ← PRE-1 ∧ PRE-2 (§10.1 tanımının birleşimi)
 *   OC-4 (kanonik terim)        ← PRE-3
 *   OC-5 (editoryal uyum)       ← PRE-5
 *   OC-6 (verbatim + derived)   ← PRE-6
 *   OC-10 (review-pending)      ← her zaman `true` (yapısal; §26.2)
 *
 * **OC-3/OC-7/OC-8/OC-9 bu frozen tip yüzeyinden DEĞERLENDİRİLEMEZ**:
 * `GeneratedBlockDraft` bir Learning Objective bağı taşımaz (OC-7),
 * `body: unknown` (§1.4) pedagojik eşik hesabı için çıkarılmış metin
 * taşımaz (OC-8), tip-kural uyumu Validation Engine'in (Sprint 4, L2)
 * işidir ve bu imzaya girdi değildir (OC-3), ve bu fonksiyon bir
 * `DuplicateChecker` almaz (OC-9). Bunlar asla `satisfiedItems`e EKLENMEZ
 * (uydurma PASS yok) — bu, PRE-2/3/4/5/6/8'in `DeterministicPreValidator`de
 * daima `false` olmasıyla birleşince `assemble()`in mevcut altyapıyla HER
 * ZAMAN bir sinyal döndürmesine yol açar (bkz. Sprint 6 teslim raporu §7).
 */
/** OC türetim mantığı — `assemble()`den ayrık, bağımsız test edilebilir saf fonksiyon. */
export function deriveSatisfiedItems(preValidation: PreValidationReport): readonly OutputContractCode[] {
  const passedByCode = new Map<PreValidationCode, boolean>(preValidation.results.map((r) => [r.code, r.passed]));
  const pre = (code: PreValidationCode): boolean => passedByCode.get(code) ?? false;

  const satisfiedItems: OutputContractCode[] = [];
  if (pre("PRE-1")) satisfiedItems.push("OC-1");
  if (pre("PRE-1") && pre("PRE-2")) satisfiedItems.push("OC-2");
  if (pre("PRE-3")) satisfiedItems.push("OC-4");
  if (pre("PRE-5")) satisfiedItems.push("OC-5");
  if (pre("PRE-6")) satisfiedItems.push("OC-6");
  satisfiedItems.push("OC-10");
  return satisfiedItems;
}

export class DeterministicOutputContractAssembler implements OutputContractAssembler {
  assemble(draft: GeneratedBlockDraft, preValidation: PreValidationReport): Result<AiOutputContract, AiSignal> {
    const satisfiedItems = deriveSatisfiedItems(preValidation);
    const allSatisfied = OUTPUT_CONTRACT_ITEMS.every((item) => satisfiedItems.includes(item.code));
    if (!allSatisfied) {
      return err("TYPE_CONSTRAINT_VIOLATION");
    }
    return ok({ draft, satisfiedItems, reviewPending: true });
  }
}
