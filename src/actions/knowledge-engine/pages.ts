"use server";

import type { Page } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { PageCompositionRejected } from "@/services/knowledge-engine/page.service";
import { requireAuthenticatedUser } from "./auth";
import { appendBlockToPageCore, composePageCore } from "./pages.core";
import type { AppendBlockToPageActionInput, ComposePageActionInput } from "./pages.schema";

/**
 * `pages.*` — Architecture §7: "compose/reorder pages". Authority gate:
 * "Author; validation `M-03`" — B-1 nedeniyle rol KONTROL EDİLEMEZ;
 * `M-03` (çelişkili blokların birlikte yayınlanamaması) zaten
 * `PageService.appendBlock` içinde (Sprint 3) gerçekten denetlenir.
 *
 * Çekirdek mantık `pages.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function composePage(input: ComposePageActionInput): Promise<Page> {
  await requireAuthenticatedUser();
  return composePageCore(input);
}

export async function appendBlockToPage(
  input: AppendBlockToPageActionInput,
): Promise<Result<void, PageCompositionRejected>> {
  await requireAuthenticatedUser();
  return appendBlockToPageCore(input);
}
