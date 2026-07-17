import type { DerivationCondition, DerivationVerdict, DerivedValueCandidate } from "../../ai/types";
import { DERIVATION_CONDITIONS } from "../../ai/types";
import type { DeterministicDerivationGuard } from "../../ai/derivation";

/**
 * `DeterministicDerivationGuardImpl` — `DeterministicDerivationGuard`in
 * (Sprint 0, frozen) gerçeklemesi. AI Contract §8.1 dört koşulu:
 * (1) deterministik, (2) doğrulanabilir, (3) gerektirilen (entailed),
 * (4) işaretli (marked). §8.1: "dört koşulun TAMAMI" sağlanmadan türetime
 * izin verilmez (`AI · DERIV`, non-overridable, Architecture §8.6).
 *
 * (3) ve (4) `DerivedValueCandidate`nin kendi alanlarından YAPISAL olarak
 * denetlenebilir. (1) ve (2) ise adayın `expression`/`operation` alanlarının
 * GERÇEKTEN yeniden hesaplanıp doğrulanmasını gerektirir — hiçbir frozen
 * belge (AI Contract, Architecture) güvenli bir ifade-yeniden-hesaplama
 * motoru/izinli-işlem kayıt defteri TANIMLAMAZ (§8.2 yalnızca "verilen bir
 * formül ve variable_binding'den bir sonucu hesaplar" der, HANGİ motorun
 * bunu yapacağını belirtmez). Bu yüzden (1)/(2) icat edilen bir sezgiyle
 * "geçti" SAYILMAZ: dürüstçe `false` döner (Sprint 4/5'teki "deterministik
 * conservative fail, asla sessizce PASS değil" deseniyle birebir tutarlı —
 * bkz. EG·F8/F10/ED-10, atomicity A1/A2/A5). Sonuç: dört koşulun ikisi hiç
 * `true` olamayacağından `allowed` HER ZAMAN `false`dır — bu, non-overridable
 * bir guardrail için doğru/güvenli varsayılandır (bkz. Sprint 6 teslim
 * raporu §7 IMPLEMENTATION BLOCKED).
 */
export class DeterministicDerivationGuardImpl implements DeterministicDerivationGuard {
  evaluate(candidate: DerivedValueCandidate): DerivationVerdict {
    const entailed = candidate.sourceFactNodeIds.length > 0;
    const marked = candidate.operation.trim().length > 0 && candidate.sourceFactNodeIds.length > 0;

    const satisfied: Record<DerivationCondition, boolean> = {
      deterministic: false,
      verifiable: false,
      entailed,
      marked,
    };

    const allowed = DERIVATION_CONDITIONS.every((condition) => satisfied[condition]);
    return { satisfied, allowed };
  }
}
