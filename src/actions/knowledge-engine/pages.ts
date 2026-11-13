"use server";

import type { Page } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { PageCompositionRejected } from "@/services/knowledge-engine/page.service";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireKeRole } from "./auth";
import { appendBlockToPageCore, composePageCore } from "./pages.core";
import {
  appendBlockToPageActionSchema,
  composePageActionSchema,
  type AppendBlockToPageActionInput,
  type ComposePageActionInput,
} from "./pages.schema";

/**
 * `pages.*` — Architecture §7: "compose/reorder pages". Authority gate:
 * "Author; validation `M-03`" — hiçbir frozen belge bu ikisini TEK bir role
 * DARALTMAZ; `blocks.ts`teki `createBlock` ile AYNI emsal: `requireKeRole()`
 * HERHANGİ geçerli bir KE rolünü kabul eder. `M-03` (çelişkili blokların
 * birlikte yayınlanamaması) zaten `PageService.appendBlock` içinde
 * (Sprint 3) gerçekten denetlenir.
 *
 * P2-Q (final backend sweep, B-1 kapatma) — ÖNCEDEN `requireAuthenticatedUser()`
 * + client-facing `actingAs` kullanıyordu (facts.ts'in P2-P'de bulduğu
 * boşlukla AYNI kalıp, final sweep'te ayrıca burada da tespit edildi).
 * ARTIK `blocks.ts` ile AYNI desen: `requireKeRole()` sunucu-türetilmiş
 * `{userId, role}` döner, `actingAs` client'tan ASLA alınmaz.
 *
 * Çekirdek mantık `pages.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function composePage(input: ComposePageActionInput): Promise<Page> {
  const parsed = composePageActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => composePageCore({ ...parsed, actingAs: actor.role }));
}

export async function appendBlockToPage(
  input: AppendBlockToPageActionInput,
): Promise<Result<void, PageCompositionRejected>> {
  const parsed = appendBlockToPageActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => appendBlockToPageCore({ ...parsed, actingAs: actor.role }));
}
