import {
  currentAmbientKeIsolation,
  currentAmbientKeTx,
  db,
  runWithAmbientKeTx,
  type KeIsolationLevel,
  type KeTx,
} from "./executor";

/**
 * W5-D1a (Wave 5 brief, T3) — `runKeOp`: bir Knowledge Engine yazma
 * operasyonunun TEK transaction sınırı.
 *
 * `runKeOp(fn, options)`:
 * - tek bir `db.transaction` açar (istenirse `isolation` ile);
 * - onu ambient KE transaction olarak bağlar (bkz. `executor.ts`), böylece
 *   `fn` içinden çağrılan HER repository — servisler arası çağrılar dahil,
 *   hiçbiri `tx` geçmese de — aynı transaction'da çalışır;
 * - `fn`'e aynı tutamacı ayrıca açık parametre olarak da verir.
 *
 * Retry: `options.retry` verilirse bütün transaction (yeni `db.transaction`
 * + yeni ambient frame + `fn`'in tamamı) HER denemede SIFIRDAN çalışır.
 * Bu, deneme başına ayrılması gereken her şeyin (W5-D1: fact sequence'ı)
 * deneme içinde ayrılmasını garanti eder — iptal edilen deneme kalıcı
 * hiçbir şey bırakmaz. `retry` bir çalıştırıcıdır (ör. servis katmanındaki
 * `withSerializationRetry`i saran bir closure); repository katmanı servis
 * katmanına bağımlı olmasın diye buraya enjekte edilir. Çalıştırıcının
 * sözleşmesi `withSerializationRetry`inkiyle aynıdır: verilen `attempt`i
 * yalnızca yeniden-denenebilir hatalarda tekrar çağırmalıdır.
 *
 * İç içe çağrı: ambient bir KE transaction zaten etkinken `runKeOp`
 * çağrılırsa YENİ transaction AÇILMAZ — `fn` dıştaki transaction'a katılır
 * (atomiklik dış operasyonundur). Dıştaki transaction'ı değiştiremeyeceği
 * için içteki `retry` yok sayılır (retry yalnızca en dışta anlamlıdır:
 * 40001 bütün transaction'ı iptal eder). İçteki çağrı dıştakinden FARKLI
 * bir `isolation` isterse sessizce zayıflatmak yerine hata fırlatılır.
 *
 * W5-D1a kapsamı: davranış değişikliği yoktu. W5-D1 itibarıyla üretim
 * servisleri bunu doğrudan değil, `src/application/ke-authoring-facts.ts`
 * `runKeAuthoringOp` üzerinden çağırır: o, aynı transaction'ın SON
 * ifadeleri olarak stream sequence'ını ayırır ve fact'i INSERT eder;
 * SERIALIZABLE bir op ilk ifadesi olarak stream tablo kilidini alır.
 */

export interface KeOpOptions {
  /** `db.transaction` izolasyonu; verilmezse veritabanı varsayılanı (read committed). */
  readonly isolation?: KeIsolationLevel;
  /**
   * Retry çalıştırıcısı. `attempt` her çağrıldığında taze bir transaction
   * açar. Örn: `retry: (attempt) => withSerializationRetry(logger, ctx, attempt)`.
   */
  readonly retry?: <R>(attempt: () => Promise<R>) => Promise<R>;
}

export class KeOpIsolationMismatchError extends Error {
  constructor(outer: KeIsolationLevel | undefined, inner: KeIsolationLevel) {
    super(
      `İç içe runKeOp '${inner}' izolasyonu istedi, ancak dıştaki KE transaction'ı '${outer ?? "varsayılan"}' ile açıldı. ` +
        "İç operasyon dış transaction'a katılır ve onun izolasyonunu değiştiremez.",
    );
    this.name = "KeOpIsolationMismatchError";
  }
}

export async function runKeOp<T>(fn: (tx: KeTx) => Promise<T>, options: KeOpOptions = {}): Promise<T> {
  const { isolation, retry } = options;

  const outer = currentAmbientKeTx();
  if (outer !== undefined) {
    const outerIsolation = currentAmbientKeIsolation();
    if (isolation !== undefined && isolation !== outerIsolation) {
      throw new KeOpIsolationMismatchError(outerIsolation, isolation);
    }
    return fn(outer);
  }

  const attempt = (): Promise<T> =>
    db.transaction(
      (tx) => runWithAmbientKeTx(tx, () => fn(tx), isolation),
      isolation === undefined ? undefined : { isolationLevel: isolation },
    );

  return retry === undefined ? attempt() : retry(attempt);
}
