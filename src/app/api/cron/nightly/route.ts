import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { runFullNightlyClosing } from "@/application/cron";

/**
 * Bölüm 21.1 — tek cron rotası: gece kapanışı. `CRON_SECRET` header
 * doğrulaması olmadan çalışmaz (Vercel Cron'un otomatik gönderdiği
 * `Authorization: Bearer <CRON_SECRET>` standart başlığı). Tüm
 * INSERT/UPDATE'ler `env.OWNER_USER_ID` ile yazılır (RT2-07).
 *
 * `maxDuration`: adım 3 (hakimiyet) her konu için ayrı sorgular çalıştırır;
 * Vercel'in varsayılan fonksiyon zaman aşımı bu ağır adım için yetersiz
 * kalabilir (Bölüm 23.2: "Ağır hakimiyet hesabı yalnızca gerçek cron'da").
 */
export const maxDuration = 60;

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await runFullNightlyClosing(env.OWNER_USER_ID);

  return NextResponse.json({ ok: true });
}
