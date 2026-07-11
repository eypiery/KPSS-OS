import type { DerivationVerdict, DerivedValueCandidate } from "./types";

/**
 * `DeterministicDerivationGuard` — Architecture §9.1 `derivation.ts`; §9.4.
 *
 * AI Contract §8'in İZİN VERDİĞİ TEK çıkarım türü: belirlenimci,
 * doğrulanabilir, gerektirilen ve işaretli türetim (dört koşulun
 * TAMAMI — Block Types §5.12). Ampirik içerik (tarih/isim/kaynak/ölçüm)
 * HİÇBİR KOŞULDA "türetilmiş" sayılamaz (`AI·DERIV`, non-overridable).
 */
export interface DeterministicDerivationGuard {
  evaluate(candidate: DerivedValueCandidate): DerivationVerdict;
}
