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
 */
export interface InvalidTransition {
  readonly reason: "state_skip_forbidden";
  readonly from: KeStatus;
  readonly to: KeStatus;
}

export interface LifecycleService {
  transition(entityRef: string, from: KeStatus, to: KeStatus, actingAs: Role): Promise<Result<KeStatus, InvalidTransition>>;
}
