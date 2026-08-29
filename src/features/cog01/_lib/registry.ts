import { cog01 } from "../_content/cog-01-turkiyenin-cografi-konumu";
import type { LessonContent } from "./types";

const registry: Record<string, Record<string, LessonContent>> = {
  cografya: {
    "turkiyenin-cografi-konumu": cog01,
  },
};

export function getLessonV2(dersSlug: string, konuSlug: string): LessonContent | null {
  return registry[dersSlug]?.[konuSlug] ?? null;
}
