/**
 * Knowledge Engine servis katmanı — hata eşleme (error mapping) altyapısı.
 *
 * Servisler SQL/Drizzle YAZMAZ (Sprint 3 kuralı); ama repository
 * çağrılarından yükselen ham Postgres hatalarını (ör. CHECK/UNIQUE/FK
 * ihlali) frozen servis arayüzlerinin `Result<T, ERejected>` şekline
 * eşlemek servis katmanının işidir ("Error mapping uygula").
 */

export const PG_UNIQUE_VIOLATION = "23505";
export const PG_FOREIGN_KEY_VIOLATION = "23503";
export const PG_CHECK_VIOLATION = "23514";

export interface PgErrorLike {
  readonly code?: string;
  readonly constraint_name?: string;
  readonly message?: string;
}

export function isPgError(err: unknown): err is PgErrorLike {
  return typeof err === "object" && err !== null && "code" in err;
}

/**
 * postgres.js hatası doğrudan fırlatılabilir VEYA bir sarmalayıcı hatanın
 * (ör. Drizzle) `cause` zincirinde bulunabilir; bu yüzden zincir boyunca
 * arar (sınırlı derinlik — sonsuz döngüye karşı savunma).
 */
export function pgErrorCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (isPgError(current) && typeof current.code === "string") {
      return current.code;
    }
    current = current instanceof Error ? current.cause : undefined;
  }
  return undefined;
}

export function constraintNameIncludes(err: unknown, needle: string): boolean {
  return isPgError(err) && typeof err.constraint_name === "string" && err.constraint_name.includes(needle);
}
