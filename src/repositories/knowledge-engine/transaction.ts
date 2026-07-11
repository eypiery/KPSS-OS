/**
 * Placeholder işlem tutamacı.
 *
 * Technical Architecture §5: "repositories accept a transaction handle so
 * a service can wrap multiple repository calls in one transaction
 * (`withRlsDb` / `db.transaction`, mirroring `src/db/rls-client.ts`)."
 * Gerçek tip, DB şeması sprintinde Drizzle'ın `db.transaction()` tutamacı
 * ile değiştirilecektir (bkz. `src/db/rls-client.ts` `RlsTx`). Bu sprintte
 * hiçbir DB tablosu/migration oluşturulmadığından (madde 20–21) burada
 * yalnızca arayüzleri tipleyebilecek kadar opak bir yer tutucu vardır —
 * hiçbir repository implementasyonu bu tipi çözümlemez.
 */
export type KeTransaction = unknown;
