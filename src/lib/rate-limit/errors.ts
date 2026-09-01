import { DomainError } from "@/application/safe-error";

export type RateLimitCode = "RATE_LIMITED";

/**
 * Structured rate-limited error. Extends DomainError for safe domain error handling.
 */
export class RateLimitedError extends DomainError {
  readonly code: RateLimitCode = "RATE_LIMITED";
  readonly retryAfterSeconds: number;

  constructor(
    retryAfterSeconds = 60,
    message = "Çok fazla istek gönderildi. Lütfen bir süre sonra tekrar deneyin."
  ) {
    super(message);
    this.name = "RateLimitedError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isRateLimitedError(err: unknown): err is RateLimitedError {
  // Yapısal kontrol (bkz. `isDomainError` — aynı modülün iki ayrı kopyası
  // `instanceof`'u sessizce başarısız kılabilir).
  return err instanceof Error && (err as { code?: unknown }).code === "RATE_LIMITED";
}
