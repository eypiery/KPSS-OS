/**
 * Knowledge Engine — jenerik Result deseni.
 *
 * Bu, Technical Architecture §17'nin *kendi* belirttiği doğrulama
 * (`ValidationRunResult`, bkz. `validation-report.ts`) ve AI
 * (`AiSignal`, bkz. `ai-signals.ts`) sonuç şekillerinin yerini almaz —
 * o iki şekil dondurulmuş belgelerden birebir gelir ve burada
 * tekrarlanmaz. `Result<T, E>`, servis/repository katmanlarındaki genel
 * amaçlı, iş kuralı taşımayan başarı/hata akışları için jenerik bir
 * mühendislik yardımcısıdır (ör. bir repository sorgusunun altyapısal
 * nedenlerle başarısız olması).
 */

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function isOk<T, E>(result: Result<T, E>): result is { ok: true; value: T } {
  return result.ok;
}

export function isErr<T, E>(result: Result<T, E>): result is { ok: false; error: E } {
  return !result.ok;
}

export function mapResult<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result;
}

export function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) {
    throw result.error instanceof Error ? result.error : new Error(String(result.error));
  }
  return result.value;
}
