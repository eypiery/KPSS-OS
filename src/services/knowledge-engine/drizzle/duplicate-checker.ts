import type { DuplicateCheckOutcome } from "@/domain/knowledge-engine/shared/enums";

/**
 * Duplicate Prevention Check çağrı noktası (Content Spec §17.6, M-10;
 * Block Types §5.14). Benzerlik/eşleşme ALGORİTMASI Validation Engine'in
 * sorumluluğundadır (bu sprintte kapsam dışı — "Validation Engine
 * implementasyonu YOK"). `FactNodeService`/`BlockService` bu portu
 * constructor'dan enjekte edilmiş bir bağımlılık olarak alır.
 */
/**
 * `create()` çağrı noktalarında elde edilebilen alanlarla sınırlıdır:
 * hem Fact Node hem Block için gerçek içerik (kanonik değer / gövde)
 * henüz yoktur (o `createVersion`de gelir) — yalnızca başlık alanları
 * (concept bağı / tip) mevcuttur.
 */
export type DuplicateCheckCandidate =
  | { readonly kind: "fact_node"; readonly conceptId: string }
  | { readonly kind: "block"; readonly type: string };

export interface DuplicateChecker {
  check(candidate: DuplicateCheckCandidate): Promise<DuplicateCheckOutcome>;
}

/**
 * IMPLEMENTATION BLOCKED (bu sprintin kapsamı: "AI generation YOK",
 * "Validation Engine implementasyonu YOK"): gerçek bir tekrar tespiti
 * yapmaz, her zaman `"none"` (tekrar yok) döner. Yalnızca çağrı noktasını
 * (hook) canlı tutmak içindir; Validation Engine sprint'inde gerçek bir
 * `DuplicateChecker` ile DEĞİŞTİRİLMELİDİR. Bu, `FactNodeCreationRejected`/
 * `BlockCreationRejected`in `duplicate_prevention_check_failed` yolunu asla
 * tetiklemez — mevcut haliyle tüm oluşturma istekleri bu kapıdan geçer.
 */
export class NoopDuplicateChecker implements DuplicateChecker {
  async check(): Promise<DuplicateCheckOutcome> {
    return "none";
  }
}
