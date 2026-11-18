/**
 * @fileoverview W10-A1 — the coach orchestration's domain errors, ported from Core `src/application/ai/errors.ts`
 * (same class names, same safe Turkish messages; no raw HTTP, database or provider detail).
 *
 * ai-api's existing NIM transport (`providers/nvidia-chat-client.ts`) throws `ServiceError`s with the codes
 * `SERVICE_UNAVAILABLE` / `RATE_LIMITED` / `GATEWAY_TIMEOUT`; Core's transport throws the classes below. The two
 * classifiers at the end map both families onto Core's semantics, so the single bounded fallback and the
 * timeout/provider_error usage status behave exactly as in Core whichever provider produced the error.
 */

export class AiCoachDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiCoachDomainError";
  }
}

export class AiInvalidMessageError extends AiCoachDomainError {
  constructor(message = "Mesaj metni geçerli değil veya izin verilen sınırı aşıyor.") {
    super(message);
    this.name = "AiInvalidMessageError";
  }
}

export class AiThreadNotFoundError extends AiCoachDomainError {
  constructor(message = "Konuşma bulunamadı.") {
    super(message);
    this.name = "AiThreadNotFoundError";
  }
}

export class AiRateLimitedError extends AiCoachDomainError {
  constructor(message = "Çok hızlı istek gönderiyorsun. Biraz sonra tekrar dene.") {
    super(message);
    this.name = "AiRateLimitedError";
  }
}

export class AiProviderNotConfiguredError extends AiCoachDomainError {
  constructor(message = "AI sağlayıcısı henüz yapılandırılmamış.") {
    super(message);
    this.name = "AiProviderNotConfiguredError";
  }
}

export class AiProviderUnavailableError extends AiCoachDomainError {
  readonly httpStatus?: number;

  constructor(message = "AI servisi şu anda yanıt vermiyor. Lütfen daha sonra tekrar dene.", httpStatus?: number) {
    super(message);
    this.name = "AiProviderUnavailableError";
    this.httpStatus = httpStatus;
  }
}

export class AiProviderTimeoutError extends AiCoachDomainError {
  constructor(message = "AI servisi zaman aşımına uğradı. Lütfen daha sonra tekrar dene.") {
    super(message);
    this.name = "AiProviderTimeoutError";
  }
}

export class AiProviderInvalidResponseError extends AiCoachDomainError {
  constructor(message = "AI servisinden geçersiz yanıt alındı.") {
    super(message);
    this.name = "AiProviderInvalidResponseError";
  }
}

/** Core's fallback trigger classes, matched by NAME so Core-thrown and ai-api-thrown errors classify alike. */
const FALLBACK_TRIGGER_ERROR_NAMES: ReadonlySet<string> = new Set([
  "AiProviderUnavailableError",
  "AiProviderTimeoutError",
  "AiRateLimitedError",
]);

/** ai-api transport `ServiceError` codes with the same meaning as Core's fallback trigger classes. */
const FALLBACK_TRIGGER_SERVICE_CODES: ReadonlySet<string> = new Set([
  "SERVICE_UNAVAILABLE",
  "GATEWAY_TIMEOUT",
  "RATE_LIMITED",
]);

function serviceErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const candidate = err as { name?: unknown; code?: unknown };
  return candidate.name === "ServiceError" && typeof candidate.code === "string" ? candidate.code : undefined;
}

/** Core `isFallbackTriggerError`: provider unavailable, timeout or rate limited. */
export function isFallbackTriggerError(err: unknown): boolean {
  if (err instanceof Error && FALLBACK_TRIGGER_ERROR_NAMES.has(err.name)) return true;
  const code = serviceErrorCode(err);
  return code !== undefined && FALLBACK_TRIGGER_SERVICE_CODES.has(code);
}

/** Core's `err instanceof AiProviderTimeoutError` (usage status `timeout`), extended to the ai-api timeout code. */
export function isTimeoutError(err: unknown): boolean {
  if (err instanceof Error && err.name === "AiProviderTimeoutError") return true;
  return serviceErrorCode(err) === "GATEWAY_TIMEOUT";
}
