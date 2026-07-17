"use server";

import type { z } from "zod";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
import { requireAuthenticatedUser } from "./auth";
import { runValidationCore, runValidationSchema } from "./validation.core";

/**
 * `validation.run` — Architecture §7 tablosu: "run validation for an
 * entity/phase | any producer; result is deterministic". Bu, sekiz eylem
 * grubu arasında TEK istisnadır — bir "Authority gate" TAŞIMAZ (rol
 * kısıtı yok); yalnızca gerçek bir oturum gerektirir.
 *
 * Çekirdek mantık `validation.core.ts`tedir (`"use server"` DEĞİL) — Full
 * Red Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı
 * gerekçe orada).
 */
export async function runValidation(input: z.infer<typeof runValidationSchema>): Promise<ValidationRunResult> {
  await requireAuthenticatedUser();
  return runValidationCore(input);
}
