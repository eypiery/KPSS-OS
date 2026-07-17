import { z } from "zod";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
import { VALIDATION_PHASE_VALUES } from "@/domain/knowledge-engine/validation/types";
import { keServices } from "./wiring";

/**
 * `validation.run` çekirdek mantığı — auth çözümlemesinden AYRI bir
 * dosyada (`"use server"` YOK). Full Red Team Finding 10 (bkz.
 * `blocks.core.ts` doc-comment, ayrıntılı gerekçe orada): bu ayrım,
 * `runValidationCore`nin kendi başına çağrılabilir bir Server Action RPC
 * uç noktası haline gelmesini önler.
 *
 * `ValidationService.runForPhase` (Sprint 3/4/6) motoru gerçekten çalıştırır
 * ve sonucu kalıcı kılmaya çalışır; `ValidationResultRepository.persist`in
 * Sprint 2'den devralınan IMPLEMENTATION BLOCKED'ı (`version` NOT NULL,
 * veri kaynağı yok) burada GİZLENMEZ — servis neyi fırlatıyorsa bu aksiyon
 * da onu fırlatır.
 */
export const runValidationSchema = z.object({
  entityRef: z.string().min(1, "entityRef zorunlu."),
  phase: z.enum(VALIDATION_PHASE_VALUES),
});

export async function runValidationCore(input: z.infer<typeof runValidationSchema>): Promise<ValidationRunResult> {
  const { entityRef, phase } = runValidationSchema.parse(input);
  return keServices.validationService.runForPhase(entityRef, phase);
}
