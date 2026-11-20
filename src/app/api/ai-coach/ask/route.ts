import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { askAiCoachCore } from "@/application/ai/coach";
import { MAX_AI_MESSAGE_LENGTH } from "@/application/input-limits";
import { toSafeError } from "@/application/safe-error";
import { checkWriteRateLimit } from "@/lib/rate-limit";
import { instrumentRouteHandler } from "@/lib/observability";
import { askAiCoachViaAiApi, isCoachOrchestrationInAiApiEnabled } from "@/lib/api-edge/ai-client";

/**
 * AI-COACH-LATENCY-A — AI Koç için akış (streaming) uç noktası.
 *
 * Server Action'lar Next.js'te token-bazlı ilerlemeli yanıt AKITAMAZ (RSC
 * tel protokolü tek bir serileştirilmiş sonuç bekler) — bu yüzden akış
 * özellikle bir Route Handler + Web Streams API (`ReadableStream`)
 * gerektirir. Mevcut `askAiCoach` Server Action'ı (`src/actions/ai-coach.ts`)
 * DEĞİŞTİRİLMEDİ — istemci akış başarısız olursa ona düşer (§10).
 *
 * Protokol: gövde satır-satır JSON (NDJSON), her satır tam olarak şu
 * şekillerden biri:
 *   {"type":"token","text":"..."}                                 — sıfır veya daha fazla kez
 *   {"type":"done","threadId":"...","message":{...},"usage":{...}} — TAM OLARAK bir kez (başarı)
 *   {"type":"error","message":"..."}                              — TAM OLARAK bir kez (başarısızlık, `done` YERİNE)
 *
 * `threadId` yalnızca `done` ile birlikte gelir — `askAiCoachCore` thread
 * çözümlemesini ayrı bir gözlemlenebilir olay olarak DIŞARI VERMEZ; istemci
 * yeni/aktif thread bilgisini (mevcut akışsız Server Action'la BİREBİR AYNI
 * sırayla) yalnızca nihai sonuçtan öğrenir.
 *
 * Kimlik/rota/model/bağlam-profili/token-bütçesi TAMAMEN sunucu tarafından
 * belirlenir — istemciden yalnızca `threadId`(opsiyonel)/`message`/
 * `imageDataUrl`(opsiyonel) okunur (bkz. `askAiCoachSchema` ile birebir aynı
 * doğrulama, `src/actions/ai-coach.ts`teki "use server" kısıtlaması
 * yüzünden BURADA ayrıca tanımlanır — mantık ayrışmasını önlemek için iki
 * şemanın alanları KASITLI OLARAK birebir aynı tutulur).
 *
 * W10-B (WAVE10 §4 "W10-B") — `AI_COACH_ORCHESTRATION_IN_AI_API` kapalıyken
 * (varsayılan) davranış bugünküyle birebir aynıdır. Açıkken aynı kimlik, BFF
 * hız sınırı ve gövde doğrulamasından sonra soru `askAiCoachViaAiApi` ile
 * ai-api'ye (`POST /v1/internal/ai/coach/ask`, servis kimliği `core`, oturum
 * `userId`'si) iletilir; ai-api NDJSON'u bu akışa birebir eşlenir ve Core'un
 * bağlam / AI kotası / kullanım / thread kodu ÇAĞRILMAZ.
 */

const askAiCoachStreamSchema = z.object({
  threadId: z.string().uuid("Geçersiz konuşma kimliği.").optional(),
  message: z
    .string()
    .min(1, "Mesaj boş olamaz.")
    .max(MAX_AI_MESSAGE_LENGTH, `Mesaj en fazla ${MAX_AI_MESSAGE_LENGTH} karakter olabilir.`),
  imageDataUrl: z.string().min(1).optional(),
});

function ndjsonLine(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(payload)}\n`);
}

async function handlePost(request: Request): Promise<Response> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return Response.json({ error: "Oturum bulunamadı." }, { status: 401 });
  }

  const rateLimit = await checkWriteRateLimit(user.id, "ai_thread_mutation");
  if (!rateLimit.allowed) {
    return Response.json(
      { error: "Çok fazla istek gönderildi. Lütfen bir süre sonra tekrar deneyin.", code: "RATE_LIMITED" },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds ?? 60),
        },
      },
    );
  }

  let rawInput: unknown;
  try {
    rawInput = await request.json();
  } catch {
    return Response.json({ error: "Geçersiz istek gövdesi." }, { status: 400 });
  }

  const parsed = askAiCoachStreamSchema.safeParse(rawInput);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Geçersiz mesaj." },
      { status: 400 },
    );
  }

  const userId = user.id;
  const input = parsed.data;
  const forwardToAiApi = isCoachOrchestrationInAiApiEnabled();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(ndjsonLine(payload));
        } catch {
          // İstemci bağlantıyı zaten kapatmış olabilir — sessizce yok say.
        }
      };

      try {
        const onToken = (delta: string) => safeEnqueue({ type: "token", text: delta });
        const result = forwardToAiApi
          ? await askAiCoachViaAiApi(userId, input, onToken)
          : await askAiCoachCore(userId, input, undefined, {}, { onToken });

        safeEnqueue({
          type: "done",
          threadId: result.threadId,
          message: result.message,
          usage: result.usage,
        });
      } catch (err) {
        // AI-COACH-LATENCY-A §8 — akış başarısız olursa sahte başarılı bir
        // asistan mesajı ASLA üretilmez; `askAiCoachCore` zaten hiçbir mesaj
        // KAYDETMEMİŞTİR (bkz. o dosyadaki catch bloğu). Burada yalnızca
        // istemciye GÜVENLİ bir hata sinyali gönderilir.
        safeEnqueue({ type: "error", message: toSafeError(err, "AI koç yanıt veremedi.", "askAiCoachStream") });
      } finally {
        closed = true;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const POST = instrumentRouteHandler(
  {
    service: "core-bff",
    operation: "/api/ai-coach/ask",
    method: "POST",
  },
  handlePost,
);
