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
 * Servis katmanı henüz yok (bu sprintin kapsamı dışında); bu yüzden
 * pratikte hiçbir çağıran şu an `tx` geçmiyor — repository'ler varsayılan
 * olarak paylaşılan service-role bağlantısını (`@/db/client`) kullanır.
 * Knowledge Engine içerik tabloları öğrenci-kapsamlı değildir (RLS
 * `auth.uid()` tabanlı değildir, Architecture §12.3) ve Sprint 1
 * migration'ı bu tablolar için RLS politikası içermez (rol-tabanlı model
 * B-1 ile bloklu); bu yüzden `withRlsDb` (auth.uid()'ye özgü) burada
 * KULLANILMAZ — düz service-role `db` istemcisi doğru seçimdir.
 *
 * Repository'ler kendi üst-seviye transaction'larını AÇMAZ (Architecture
 * §5: "Repositories never open their own top-level transaction"); yalnızca
 * çağıran taraftan (gelecekteki servis katmanı) gelen bir `tx`'i kullanır,
 * yoksa paylaşılan `db`'ye düşer.
 */

type KeDb = typeof db;
export type KeTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type KeExecutor = KeDb | KeTx;

export function resolveExecutor(tx?: KeTransaction): KeExecutor {
  return tx === undefined ? db : (tx as KeExecutor);
}

export { db };
