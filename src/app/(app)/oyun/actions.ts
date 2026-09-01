"use server";

import { z } from "zod";
import type {
  FinishGameSessionResponse,
  StartGameSessionResponse,
  SubmitGameAnswerResponse,
} from "@kpss/contracts";
import { gameServiceClient } from "@/lib/api-edge/game-client";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import type { ActionResult } from "@/actions/study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

/**
 * HIZLI TUR — Next sunucu sınırı (API Edge).
 *
 * ══ MİMARİ ════════════════════════════════════════════════════════════
 *
 *   Tarayıcı → (server action) → GameServiceClient → Game API
 *                                                      ├→ Content API
 *                                                      └→ Game DB
 *
 * Bu dosya bir GEÇİŞTİR, iş mantığı DEĞİLDİR. Burada soru üretilmez,
 * doğruluk hesaplanmaz, puan toplanmaz — hepsi Game API'nin işidir.
 *
 * ══ GÜVENLİK ══════════════════════════════════════════════════════════
 *
 *  • KİMLİK: İstemci userId GÖNDERMEZ ve gönderse de okunmaz (şemalar
 *    yalnızca oturum/soru alanlarını kabul eder). Erişim token'ı
 *    `getAuthenticatedUserToken()` ile SUNUCUDA alınır ve Bearer olarak
 *    iletilir; Game API kimliği kriptografik olarak doğrulanmış JWT
 *    `sub` alanından türetir.
 *
 *  • SERVİS ADRESİ: `GAME_API_BASE_URL` yalnızca sunucu ortamındadır.
 *    Tarayıcı Game API'nin adresini bilmez, göremez ve değiştiremez;
 *    ayrıca genel bir proxy endpoint'i AÇILMAZ — taşıma tipli
 *    `GameServiceClient` üzerinden yapılır.
 *
 *  • CEVAP ANAHTARI: Oturum açılışında dönen `items` sözleşme gereği
 *    `correctIndex`/`explanation` İÇERMEZ (bkz. `GameSessionItemDto`).
 *    Doğru şık ancak cevap gönderildikten SONRA, Game API'nin yanıtında
 *    gelir.
 *
 *  • ÇİFT PUANLAMA: `idempotencyKey` her (oturum, soru) çifti için
 *    kararlıdır; ağ tekrarında Game API aynı kaydı yeniden puanlamadan
 *    döndürür.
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

const sessionIdSchema = z.string().uuid();

const answerSchema = z.object({
  sessionId: sessionIdSchema,
  // 64 = `game_answers.item_id VARCHAR(64)`. Sınırı burada da uygulamak,
  // sunucuya asla saklanamayacak bir değer göndermememizi garanti eder.
  itemId: z.string().min(1).max(64),
  /** `null` = süre doldu. Sunucu bunu yanlış olarak değerlendirir. */
  selectedIndex: z.number().int().min(0).max(9).nullable(),
  elapsedMs: z.number().int().min(0).max(10 * 60 * 1000),
});

const SERVICE_DOWN = "Oyun servisine şu an ulaşılamıyor. Birazdan tekrar dene.";

/** Oturum açılmış kullanıcının erişim token'ı — yoksa istek hiç yapılmaz. */
async function requireUserAndToken(): Promise<{ userId: string; token: string } | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const token = await getAuthenticatedUserToken();
  if (!token) return null;
  return { userId: user.id, token };
}

/**
 * Yeni tur başlatır. Sorular Game API üzerinden Content API'den gelir;
 * Content API kullanılamıyorsa oturum AÇILMAZ — mock soruya sessizce
 * düşülmez (bkz. `ContentQuestionProvider`).
 */
export async function startGameSession(input: unknown): Promise<ActionResult<StartGameSessionResponse>> {
  const parsed = scopeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz oyun kapsamı.", code: "VALIDATION_ERROR" };

  try {
    const auth = await requireUserAndToken();
    if (!auth) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(auth.userId, "game_play");

    const session = await gameServiceClient.startSession(auth.token, {
      mode: "hizli-tur",
      scope: parsed.data,
    });

    if (!session) return { ok: false, error: SERVICE_DOWN };
    if (session.items.length === 0) {
      return { ok: false, error: "Bu kapsamda oynanabilir soru bulunamadı." };
    }

    return { ok: true, data: session };
  } catch (err) {
    return toActionResultError(err, SERVICE_DOWN, "startGameSession");
  }
}

/**
 * Cevabı OTORİTEYE gönderir. Dönen `isCorrect`, `correctIndex`,
 * `explanation`, `pointsAwarded`, `comboAfter`, `currentTotalScore`
 * alanlarının tamamı sunucu hesabıdır.
 */
export async function submitGameAnswer(input: unknown): Promise<ActionResult<SubmitGameAnswerResponse>> {
  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz cevap isteği.", code: "VALIDATION_ERROR" };

  try {
    const auth = await requireUserAndToken();
    if (!auth) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(auth.userId, "game_play");

    const { sessionId, itemId, selectedIndex, elapsedMs } = parsed.data;

    const response = await gameServiceClient.submitAnswer(auth.token, sessionId, {
      itemId,
      selectedIndex,
      elapsedMs,
      // Ağ tekrarında AYNI anahtar gider, böylece kayıt ikilenmez.
      //
      // Anahtar KAPSAMI oturumdur, bu yüzden `itemId` tek başına yeterlidir
      // ve `sessionId` ÖNEKLENMEZ: Game DB'de gerçek güvence zaten
      // `uq_game_answer_session_item UNIQUE (session_id, item_id)`
      // kısıtıdır. Ayrıca `idempotency_key` kolonu VARCHAR(64)'tür —
      // `${sessionId}:${itemId}` biçimi 36+1+len(itemId) ile bu sınırı
      // aşıyor ve yazmayı 500 ile düşürüyordu (QA'da yakalandı).
      idempotencyKey: itemId,
    });

    if (!response) return { ok: false, error: SERVICE_DOWN };
    return { ok: true, data: response };
  } catch (err) {
    return toActionResultError(err, SERVICE_DOWN, "submitGameAnswer");
  }
}

/** Turu kapatır ve sunucunun DONDURDUĞU nihai sonucu döndürür. */
export async function finishGameSession(input: unknown): Promise<ActionResult<FinishGameSessionResponse>> {
  const parsed = sessionIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz oturum kimliği.", code: "VALIDATION_ERROR" };

  try {
    const auth = await requireUserAndToken();
    if (!auth) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(auth.userId, "game_play");

    const finished = await gameServiceClient.finishSession(auth.token, parsed.data);
    if (!finished) return { ok: false, error: SERVICE_DOWN };

    return { ok: true, data: finished };
  } catch (err) {
    return toActionResultError(err, SERVICE_DOWN, "finishGameSession");
  }
}
