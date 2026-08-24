import type { ValidationEngine, ValidationPhase, ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
import type { SemanticVersion } from "@/domain/knowledge-engine/shared/entities";

/**
 * `ValidationService` — Technical Architecture §6.
 *
 * İş sorumluluğu: entity'nin yaşam döngüsü fazı için Validation Engine'i
 * (§8) çalıştırmak; sonucu kalıcı kılmak (Validation §5). Entity'yi
 * yüklemek (repository) ve saf `ValidationEngine.run`'ı çağırmak bu
 * servisin işidir — motorun kendisi (`domain/knowledge-engine/validation`)
 * IO içermez (§1.2).
 */
export interface ValidationService {
  runForPhase(entityRef: string, phase: ValidationPhase): Promise<ValidationRunResult>;
  /**
   * P2-L (Governance karar paketi P2-K/P2-K.1/P2-K.2) — `runForPhase`in
   * KENDİSİ değiştirilmedi ve dokunulmadı: o hâlâ entity'nin GÜNCEL durumunu
   * doğrular (Block için `latest_published_version`, FactNode için en son
   * oluşturulan sürüm). Bu, AYRI, adı farklı bir metottur — belirli bir ADAY
   * sürümü (henüz yayınlanmamış/tanıtılmamış olabilir) doğrular. `version`
   * KASITLI OLARAK zorunlu (opsiyonel DEĞİL) parametredir — P2-K.2'nin V3
   * kararı gereği: opsiyonel bir parametre, çağıranın onu unutup sessizce
   * `runForPhase`in davrandığı gibi "güncel durumu" doğrulamasına izin
   * verirdi; ayrı bir metot adı bu hatayı DERLEME zamanında imkânsız kılar.
   *
   * Yalnızca sürüm kavramı taşıyan varlıklar (`block`, `fact_node`)
   * desteklenir — `concept`/`page`/`learning_objective` için sürüm kavramı
   * İCAT EDİLMEZ; bu üç tür için gerçekleme fırlatır (bkz. gerçekleme doc'u).
   *
   * Talep edilen sürüm YOKSA fail-closed: entity BULUNAMADI ile AYNI
   * sözleşmeyle fırlatır — asla en son yayınlanan/oluşturulan sürüme
   * SESSİZCE geri düşmez, asla yanıltıcı bir kanıt kalıcı KILMAZ.
   */
  runForVersion(entityRef: string, version: SemanticVersion, phase: ValidationPhase): Promise<ValidationRunResult>;
}

export type { ValidationEngine, ValidationPhase, ValidationRegistry };
