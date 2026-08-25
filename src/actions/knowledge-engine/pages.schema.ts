import { z } from "zod";
import { RESOLUTION_MODE_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * `pages.*` Server Action girdi şemaları — Architecture §7 tablosu.
 *
 * P2-Q (final backend sweep, B-1 kapatma) — `blocks.schema.ts`teki DOĞRU
 * iki-katman deseni: `*CoreSchema` (`pages.core.ts`nin iç sözleşmesi,
 * kimlik/yetki alanını İÇERİR) vs `*ActionSchema` (gerçek client-facing
 * girdi, kimlik/yetki alanı YOK — `pages.ts` bunları `requireKeRole()`den
 * doldurur). Öncesinde bu iki şema `actingAs`i client-facing kabul eden
 * eski, tek-katmanlı deseni kullanıyordu.
 */
const composePageCoreFields = {
  scope: z.string().trim().min(1, "scope zorunlu."),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
};
export const composePageCoreSchema = z.object({ ...composePageCoreFields, actingAs: z.enum(ROLE_VALUES) });
export type ComposePageCoreInput = z.infer<typeof composePageCoreSchema>;
export const composePageActionSchema = z.object(composePageCoreFields);
export type ComposePageActionInput = z.infer<typeof composePageActionSchema>;

const appendBlockToPageCoreFields = {
  pageId: z.string().uuid("Geçersiz pageId."),
  blockId: z.string().uuid("Geçersiz blockId."),
  blockVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  position: z.number().int().min(0, "position negatif olamaz."),
  resolutionMode: z.enum(RESOLUTION_MODE_VALUES),
};
export const appendBlockToPageCoreSchema = z.object({ ...appendBlockToPageCoreFields, actingAs: z.enum(ROLE_VALUES) });
export type AppendBlockToPageCoreInput = z.infer<typeof appendBlockToPageCoreSchema>;
export const appendBlockToPageActionSchema = z.object(appendBlockToPageCoreFields);
export type AppendBlockToPageActionInput = z.infer<typeof appendBlockToPageActionSchema>;
