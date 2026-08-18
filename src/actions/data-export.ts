"use server";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { exportDataJsonCore, type ExportedData } from "@/application/data-export";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { ExportedData };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/data-export`'a taşındı — bu dosya artık
 * yalnızca adapter'dır.
 */
export async function exportDataJson(): Promise<ActionResult<ExportedData>> {
  try {
    const userId = await getAuthenticatedUserId();
    const data = await withRlsDb(userId, (tx) => exportDataJsonCore(tx, userId));
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Dışa aktarım başarısız.", "exportDataJson") };
  }
}
