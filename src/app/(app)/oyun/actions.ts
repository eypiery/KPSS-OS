"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import type { ActionResult } from "@/actions/study-sessions";
import { countScopeItems, describeScope, getQuestionPool } from "./content-source";
import { materializeRun } from "./engine/pool";
import type { RunBlueprint, RunScope } from "./engine/types";
import { RUN_LENGTH } from "./engine/types";

/**
 * TUR BAŞLATMA — SORU DAĞITIMI (persistence DEĞİL).
 *
 * ══ MİMARİ KONUMU (v2 servis sınırlarından SONRA güncellendi) ══════════
 *
 * Bu action, dağıtık mimarideki rolü NET olacak şekilde okunmalıdır:
 *
 *   • CORE, eğitim sorularının KANONİK sahibidir
 *     (`docs/architecture/game-service-contract.md` §4). Bu dosya CORE'un
 *     kendi içeriğinden (yazılmış ders içeriği) soru DAĞITIR — yaptığı iş
 *     budur ve mimariye uygundur.
 *
 *   • KALICI / REKABETÇİ oyun durumu (game_sessions, game_answers,
 *     game_results, sunucu-otoriter skor) bu dosyaya AİT DEĞİLDİR. O,
 *     `services/game-api` + ayrık Game DB'nindir ve oraya
 *     `src/lib/api-edge/game-client.ts` üzerinden gidilir. Bu action hiçbir
 *     şey YAZMAZ; hiçbir tabloya dokunmaz. Dolayısıyla "eski Server
 *     Action'ın kalıcı otorite olması" durumu OLUŞMAZ.
 *
 *   • Oyun akışı henüz Game API'ye BAĞLANMAMIŞTIR ve bu BİLİNÇLİDİR:
 *     Game API'nin tek üretim `QuestionProvider` bağlantısı şu an
 *     `MockQuestionProvider(SAMPLE_GAME_QUESTIONS)`tir (10 elle yazılmış
 *     örnek soru). Oyunu oraya bağlamak, öğrenciye CORE'un gerçek ders
 *     içeriği yerine mock soru göstermek olurdu. Gerçek CORE → Game
 *     QuestionProvider köprüsü kurulana kadar soru dağıtımı BURADA kalır.
 *     Bkz. final rapor: "CORE QUESTION PROVIDER BRIDGE REQUIRED".
 *
 * GÜVEN SINIRI (bu fazın açık sözleşmesi):
 *
 *  • Kimlik SUNUCUDAN türetilir (`getAuthenticatedUser`). İstemci hiçbir
 *    zaman `userId` göndermez ve gönderse de okunmaz — girdi şeması yalnızca
 *    kapsam alanlarını kabul eder, fazlası `zod` tarafından atılır.
 *  • `runId` SUNUCUDA üretilir ve turun karıştırma TOHUMUDUR. Aynı `runId`
 *    her zaman aynı 10 soruyu ve aynı şık sırasını üretir (bkz. `rng.ts`).
 *  • Bu fazda hiçbir SKOR KALICI DEĞİLDİR; dolayısıyla istemcinin puan
 *    hesabı yalnızca GÖSTERİM amaçlıdır ve hiçbir ödülü, sıralamayı veya
 *    XP'yi etkilemez. Kalıcı skor eklendiğinde sunucu, istemcinin gönderdiği
 *    puanı DEĞİL, `runId` + cevap indeksleri günlüğünü alıp turu yeniden
 *    kurarak puanı `engine/scoring.ts` ile kendisi hesaplayacaktır.
 *    Gerekli sözleşme final raporda "GAME PERSISTENCE CONTRACT REQUIRED"
 *    başlığı altında listelenmiştir — bu fazda migration YAZILMAZ.
 *  • Sorular TEK seferde, sınırlı bir yığın (10) hâlinde döner. Oyun
 *    döngüsü sırasında ağ isteği YOKTUR; AI/NVIDIA çağrısı da YOKTUR.
 */

const scopeSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("karisik") }),
  z.object({ mode: z.literal("ders"), subjectSlug: z.string().regex(/^[a-z0-9-]{1,64}$/) }),
  z.object({
    mode: z.literal("konu"),
    subjectSlug: z.string().regex(/^[a-z0-9-]{1,64}$/),
    topicSlug: z.string().regex(/^[A-Za-z0-9-]{1,96}$/),
  }),
]);

export async function startRun(input: unknown): Promise<ActionResult<RunBlueprint>> {
  const parsed = scopeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz oyun kapsamı." };

  try {
    const user = await getAuthenticatedUser();
    if (!user) return { ok: false, error: "Oturum bulunamadı." };

    const scope: RunScope = parsed.data;
    const available = countScopeItems(scope);
    if (available < RUN_LENGTH) {
      return {
        ok: false,
        error:
          available === 0
            ? "Bu kapsamda oynanabilir soru bulunamadı."
            : `Bu kapsamda tur için yeterli soru yok (${available}/${RUN_LENGTH}).`,
      };
    }

    return {
      ok: true,
      data: materializeRun(getQuestionPool(), scope, describeScope(scope), randomUUID()),
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Tur başlatılamadı.", "startRun") };
  }
}
