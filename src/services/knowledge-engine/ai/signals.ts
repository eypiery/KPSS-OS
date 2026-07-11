import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { AiFailure } from "./types";

/**
 * `SignalEmitter` — Architecture §9.1 `signals.ts`; AI Contract §21.
 *
 * Başarısızlık YALNIZCA kapalı sinyal kümesinden biriyle ifade edilir;
 * serbest-metin hata YASAKTIR (AI Contract §21.1). Aynı kök neden asla
 * bazen çıktı bazen sinyal olarak sunulamaz (§21.2, determinism).
 */
export interface SignalEmitter {
  emit(signal: AiSignal, detail: string): AiFailure;
}
