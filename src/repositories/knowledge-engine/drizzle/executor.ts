import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "@/db/client";
import type { KeTransaction } from "../transaction";

/**
 * Knowledge Engine repository'leri için Drizzle çalıştırıcı çözümlemesi.
 *
 * `transaction.ts` (Sprint 0, bu sprintte FROZEN) kasıtlı olarak
 * `KeTransaction = unknown` bırakılmıştı — kendi yorumu bunun "DB şeması
 * sprintinde gerçek Drizzle tutamacıyla değiştirileceğini" belirtiyordu.
 * Sprint 0/1 bu sprintte dondurulduğu için o dosyaya DOKUNULMADI; bunun
 * yerine gerçek tipe çözümleme tek, iyi belgelenmiş bir noktada
 * (burada) yapılır. Frozen arayüzler `tx?: KeTransaction` imzasını
 * olduğu gibi korur.
 *
 * Knowledge Engine içerik tabloları öğrenci-kapsamlı değildir (RLS
 * `auth.uid()` tabanlı değildir, Architecture §12.3) ve Sprint 1
 * migration'ı bu tablolar için RLS politikası içermez (rol-tabanlı model
 * B-1 ile bloklu); bu yüzden `withRlsDb` (auth.uid()'ye özgü) burada
 * KULLANILMAZ — düz service-role `db` istemcisi doğru seçimdir.
 *
 * Repository'ler kendi üst-seviye transaction'larını AÇMAZ (Architecture
 * §5: "Repositories never open their own top-level transaction"); yalnızca
 * çağıran taraftan gelen bir `tx`'i kullanır, yoksa paylaşılan `db`'ye düşer.
 *
 * W5-D1a (Wave 5 brief, T3) — AMBIENT KE TRANSACTION.
 * Frozen servis arayüzlerinin HİÇBİRİ `tx` almaz (brief C5); bu yüzden bir
 * servis başka bir servisi çağırdığında (ör. `FactNodeService.promoteVersion`
 * → `ReviewService.hasApprovedVersion` → `ReviewRepository`) dış
 * transaction aşağıya taşınamıyordu. Çözüm, imzaları DEĞİŞTİRMEDEN, bir
 * `AsyncLocalStorage` deposudur: `runKeOp` (bkz. `ke-op.ts`) tek bir
 * `db.transaction` açar ve onu bu depoya bağlar; `resolveExecutor(tx?)`
 * şu sırayla çözümler:
 *
 *   1. açıkça verilen `tx` (her zaman kazanır — mevcut çağıranlar aynen çalışır);
 *   2. yoksa etkin ambient transaction;
 *   3. yoksa paylaşılan `db` (bugünkü davranış — ambient yoksa HİÇBİR şey değişmez).
 *
 * Depo, async bağlam başına izoledir: eşzamanlı iki `runKeOp` birbirinin
 * transaction'ını ASLA görmez. Bir transaction bittikten sonra (commit ya
 * da rollback) o bağlamdan sızmış bir promise `resolveExecutor()`u
 * çağırırsa, kapanmış bir tutamaca sessizce yazmak yerine açık bir hata
 * fırlatılır (fail-closed).
 */

type KeDb = typeof db;
export type KeTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type KeExecutor = KeDb | KeTx;
export type KeIsolationLevel = "read uncommitted" | "read committed" | "repeatable read" | "serializable";

/** Bir en dış transaction'ın TÜM frame'lerinin (savepoint'ler dahil) paylaştığı sayaçlar. */
interface AmbientKeTxCounters {
  /** Bu transaction içinde şimdiye kadar açılmış `withKeSavepoint` sayısı. */
  savepoints: number;
}

interface AmbientKeFrame {
  readonly tx: KeTx;
  /** Bu frame'i açan en dıştaki transaction'ın izolasyonu (savepoint'ler bunu devralır). */
  readonly isolation: KeIsolationLevel | undefined;
  /** En dıştaki transaction'ın sayaçları (savepoint frame'leri aynı nesneyi paylaşır). */
  readonly counters: AmbientKeTxCounters;
  /** W5-D1 — bu frame bir `withKeSavepoint` savepoint'i mi (en dıştaki transaction değil)? */
  readonly isSavepoint: boolean;
  active: boolean;
}

const ambientStore = new AsyncLocalStorage<AmbientKeFrame>();

/** Kapanmış bir ambient transaction'a erişim — sızmış (await edilmemiş) bir promise'in işaretidir. */
export class AmbientKeTransactionClosedError extends Error {
  constructor() {
    super(
      "Ambient Knowledge Engine transaction'ı zaten kapandı (commit/rollback). " +
        "Bir KE operasyonunun içinden başlatılan bir promise operasyon bittikten sonra çalışmaya devam ediyor — await edilmemiş bir çağrı var.",
    );
    this.name = "AmbientKeTransactionClosedError";
  }
}

function activeFrame(): AmbientKeFrame | undefined {
  const frame = ambientStore.getStore();
  if (frame === undefined) return undefined;
  if (!frame.active) throw new AmbientKeTransactionClosedError();
  return frame;
}

export function resolveExecutor(tx?: KeTransaction): KeExecutor {
  if (tx !== undefined) return tx as KeExecutor;
  return activeFrame()?.tx ?? db;
}

/** Etkin ambient KE transaction'ı (yoksa `undefined`). */
export function currentAmbientKeTx(): KeTx | undefined {
  return activeFrame()?.tx;
}

/** Etkin ambient KE transaction'ın izolasyonu; ambient yoksa ya da varsayılan izolasyonla açıldıysa `undefined`. */
export function currentAmbientKeIsolation(): KeIsolationLevel | undefined {
  return activeFrame()?.isolation;
}

/**
 * W5-D1 — etkin ambient KE transaction'ında (en dış transaction ve onun
 * bütün savepoint'leri birlikte) şimdiye kadar açılmış savepoint sayısı;
 * ambient yoksa 0. `ke-authoring-facts.ts` bunu, `xmin` taramasının
 * (`touchWrittenInTx` / `carryValidationResults`) bir savepoint içinde
 * yazılmış satırları GÖREMEYECEĞİ durumu fail-closed yakalamak için kullanır
 * (savepoint içindeki satırların `xmin`i alt-transaction xid'idir).
 */
export function ambientKeSavepointCount(): number {
  return activeFrame()?.counters.savepoints ?? 0;
}

/**
 * W5-D1 — etkin ambient frame bir savepoint mi? (ambient yoksa `false`.) `xmin`
 * taraması yalnızca EN DIŞTAKİ transaction'ın xid'ini görür; bir authoring op'u
 * bir savepoint frame'i içinde BAŞLARSA (ör. `withKeSavepoint(() => op())`) onun
 * kendi tutamacı da savepoint'tir — `ke-authoring-facts.ts` bunu tutamaç
 * karşılaştırmasıyla değil bu bayrakla yakalar.
 */
export function isAmbientKeSavepointFrame(): boolean {
  return activeFrame()?.isSavepoint ?? false;
}

/**
 * `fn`'i, `tx` ambient KE transaction olarak bağlıyken çalıştırır. `fn`
 * döndükten (ya da fırlattıktan) sonra frame kapatılır; sızmış bir
 * devam `resolveExecutor()`da `AmbientKeTransactionClosedError` alır.
 *
 * Yalnızca transaction'ı AÇAN taraf (`runKeOp`, `withKeSavepoint`) çağırmalıdır.
 */
export async function runWithAmbientKeTx<T>(
  tx: KeTx,
  fn: () => Promise<T>,
  isolation?: KeIsolationLevel,
  counters: AmbientKeTxCounters = { savepoints: 0 },
  isSavepoint = false,
): Promise<T> {
  const frame: AmbientKeFrame = { tx, isolation, counters, isSavepoint, active: true };
  try {
    return await ambientStore.run(frame, fn);
  } finally {
    frame.active = false;
  }
}

/**
 * Hata yutan (best-effort) bir yolu bir SAVEPOINT içinde çalıştırır
 * (Drizzle iç içe `tx.transaction` → postgres.js `savepoint`).
 *
 * Neden: PostgreSQL'de bir transaction içinde başarısız olan TEK bir ifade
 * bütün transaction'ı "aborted" durumuna sokar (SQLSTATE 25P02); hatayı
 * JavaScript'te yakalamak bunu düzeltmez — sonraki her ifade ve COMMIT
 * reddedilir. `promoteVersion` fan-out'u ve `proposeEdge` CHECK ihlali
 * hatayı bilerek yutar; ambient bir transaction altında çalıştıklarında
 * başarısız adım yalnızca kendi savepoint'ine geri alınır ve dış işlem
 * (ör. pointer CAS) commit edilebilir kalır.
 *
 * Ambient transaction YOKSA `fn` doğrudan çalışır — bugünkü davranış
 * birebir korunur (W5-D1a: davranış değişikliği yok).
 *
 * Savepoint'ler aynı transaction içinde SIRAYLA kullanılmalıdır; aynı
 * transaction'da eşzamanlı (Promise.all) iki savepoint açılmamalıdır.
 */
export async function withKeSavepoint<T>(fn: () => Promise<T>): Promise<T> {
  const frame = activeFrame();
  if (frame === undefined) return fn();
  frame.counters.savepoints += 1;
  return frame.tx.transaction((savepoint) => runWithAmbientKeTx(savepoint, fn, frame.isolation, frame.counters, true));
}

export { db };
