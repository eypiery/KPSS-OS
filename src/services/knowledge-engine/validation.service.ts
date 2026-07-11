import type { ValidationEngine, ValidationPhase, ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";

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
}

export type { ValidationEngine, ValidationPhase, ValidationRegistry };
