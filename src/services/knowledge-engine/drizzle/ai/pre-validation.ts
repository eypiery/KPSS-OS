import { PRE_VALIDATION_CHECKS, type PreValidationCode, type PreValidationReport } from "../../ai/types";
import type { GeneratedBlockDraft, GroundingSet } from "../../ai/types";
import type { PreValidator } from "../../ai/pre-validation";

/**
 * `DeterministicPreValidator` — `PreValidator`in (Sprint 0, frozen)
 * gerçeklemesi. AI Contract §19 PRE-1..8 öz-kontrolü; §19.2: "aynı çıktı,
 * aynı kontrolleri her seferinde aynı sonuçla verir" (saf/deterministik).
 *
 * Frozen `GeneratedBlockDraft = {blockType, body: unknown, factNodeRefs}`
 * yalnızca `factNodeRefs`i yapılandırılmış taşır; `body` (Content Spec
 * §1.4 gereği) opak JSON'dır. Bu yüzden:
 *  - **PRE-1/PRE-7** (traceability / referans çözümü): `factNodeRefs`in
 *    `groundingSet.factNodes`e ait olup olmadığı YAPISAL olarak denetlenir
 *    (tek kanıt kaynağı — aynı kontrol, iki normatif adı paylaşır).
 *  - **PRE-2/3/4/5/6/8**: opak `body` üzerinde terim/ton/tip-alan/türetim/
 *    çelişki denetimi, `body`nin GERÇEK şemasını (bir transformer'ın seçtiği
 *    implementasyon kararı, §1.4) veya Concept Registry/Glossary çapraz-
 *    denetimini (Sprint 4'teki `EG · TERM`/`SPELLING` ile aynı kök gerekçe)
 *    gerektirir — hiçbiri bu frozen tip yüzeyinde yok. Uydurma bir "geçti"
 *    ÜRETİLMEZ; dürüstçe `false` döner (Sprint 4/5 "deterministik
 *    conservative fail" deseni — bkz. Sprint 6 teslim raporu §7).
 */
export class DeterministicPreValidator implements PreValidator {
  run(draft: GeneratedBlockDraft, groundingSet: GroundingSet): PreValidationReport {
    const traceable = isFullyTraceable(draft, groundingSet);

    const passedByCode: Readonly<Record<PreValidationCode, boolean>> = {
      "PRE-1": traceable,
      "PRE-2": false,
      "PRE-3": false,
      "PRE-4": false,
      "PRE-5": false,
      "PRE-6": false,
      "PRE-7": traceable,
      "PRE-8": false,
    };

    const results = PRE_VALIDATION_CHECKS.map(({ code }) => ({ code, passed: passedByCode[code] }));
    return { results, passed: results.every((r) => r.passed) };
  }
}

/** PRE-1/PRE-7 ortak kanıtı: taslağın tüm `factNodeRefs`i Grounding Set'te var mı. */
function isFullyTraceable(draft: GeneratedBlockDraft, groundingSet: GroundingSet): boolean {
  if (draft.factNodeRefs.length === 0) return true;
  const groundedIds = new Set(groundingSet.factNodes.map((f) => f.id));
  return draft.factNodeRefs.every((ref) => groundedIds.has(ref));
}
