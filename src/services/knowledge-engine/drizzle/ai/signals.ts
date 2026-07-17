import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { AiFailure } from "../../ai/types";
import type { SignalEmitter } from "../../ai/signals";

/**
 * `DrizzleSignalEmitter` — `SignalEmitter`in (Sprint 0, frozen) gerçeklemesi.
 *
 * AI Contract §21.1: başarısızlık YALNIZCA kapalı sinyal kümesinden biriyle
 * ifade edilir; serbest-metin hata YASAKTIR. Bu sınıf yeni bir sinyal
 * İCAT ETMEZ — yalnızca çağıranın seçtiği (zaten kapalı kümeden) sinyali,
 * frozen `AiFailure` şekline sarar (§21.2 determinizm: aynı kök neden
 * bazen çıktı bazen sinyal olarak sunulamaz — bu sarmalama saf/yan
 * etkisizdir, IO yoktur).
 */
export class DrizzleSignalEmitter implements SignalEmitter {
  emit(signal: AiSignal, detail: string): AiFailure {
    return { signal, detail };
  }
}
