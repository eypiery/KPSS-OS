import { z } from "zod";
import { RESOLUTION_MODE_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/** `pages.*` Server Action girdi şemaları — Architecture §7 tablosu. */
export const composePageSchema = z.object({
  scope: z.string().trim().min(1, "scope zorunlu."),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type ComposePageActionInput = z.infer<typeof composePageSchema>;

export const appendBlockToPageSchema = z.object({
  pageId: z.string().uuid("Geçersiz pageId."),
  blockId: z.string().uuid("Geçersiz blockId."),
  blockVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  position: z.number().int().min(0, "position negatif olamaz."),
  resolutionMode: z.enum(RESOLUTION_MODE_VALUES),
  actingAs: z.enum(ROLE_VALUES),
});
export type AppendBlockToPageActionInput = z.infer<typeof appendBlockToPageSchema>;
