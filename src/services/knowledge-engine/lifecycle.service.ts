import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `LifecycleService` — Technical Architecture §6.
 *
 * İş sorumluluğu: içerik yaşam döngüsü geçişleri (durum makinesi,
 * Content Spec §17.1), deprecation politikası (§19.3), revalidation
 * kadansı kuyruklama (§19.5).
 *
 * Server Actions §7 kural 1: durum makinesi atlama YASAKTIR
 * (AP-26) — bir taslak doğrudan `published`'a sıçrayamaz.
 *
 * P2-C — `stale_state` eklendi: `transition` `from`i çağırandan PARAMETRE
 * olarak alır (kendi okumaz) — iki eşzamanlı istek AYNI `from` varsayımına
 * göre geçerli bir geçiş doğrulayabilir, ama yalnızca BİRİ gerçekten
 * kalıcı kılabilir (repository'nin koşullu `updateStatusIfCurrent`i, bkz.
 * `drizzle/lifecycle.service.ts`; `GovernanceRepository.updateRfcStage`,
 * P2-B.1 ile AYNI desen). Diğeri bu tipli reddi alır.
 */
export type InvalidTransition =
  | { readonly reason: "state_skip_forbidden"; readonly from: KeStatus; readonly to: KeStatus }
  | { readonly reason: "stale_state"; readonly expectedFrom: KeStatus; readonly to: KeStatus };

export interface LifecycleService {
  transition(entityRef: string, from: KeStatus, to: KeStatus, actingAs: Role): Promise<Result<KeStatus, InvalidTransition>>;
}
