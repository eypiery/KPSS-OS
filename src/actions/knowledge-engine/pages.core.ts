import type { Page } from "@/domain/knowledge-engine/shared/entities";
import { BlockId, PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { PageCompositionRejected } from "@/services/knowledge-engine/page.service";
import { keServices } from "./wiring";
import {
  appendBlockToPageCoreSchema,
  composePageCoreSchema,
  type AppendBlockToPageCoreInput,
  type ComposePageCoreInput,
} from "./pages.schema";

/**
 * `pages.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler.
 */

export async function composePageCore(input: ComposePageCoreInput): Promise<Page> {
  const parsed = composePageCoreSchema.parse(input);
  return keServices.pageService.compose(
    { scope: parsed.scope, unitOwnerId: UserId(parsed.unitOwnerId), domainOwnerId: UserId(parsed.domainOwnerId) },
    parsed.actingAs,
  );
}

export async function appendBlockToPageCore(
  input: AppendBlockToPageCoreInput,
): Promise<Result<void, PageCompositionRejected>> {
  const parsed = appendBlockToPageCoreSchema.parse(input);
  return keServices.pageService.appendBlock(
    PageId(parsed.pageId),
    BlockId(parsed.blockId),
    parsed.blockVersion,
    parsed.position,
    parsed.resolutionMode,
    parsed.actingAs,
  );
}
