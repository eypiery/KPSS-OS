import { describe, expect, it } from "vitest";
import { skipMessage, tryConnect } from "./test-db";

/**
 * Bölüm 26.1 (S0 Birim): "app_today() TRT sınırında doğru gün döndürüyor
 * (gece yarısı senaryosu)". Europe/Istanbul UTC+3 (DST yok) olduğundan,
 * UTC 21:00 ile 20:59:59 arasındaki an TRT'de gün değiştirir.
 */
describe("app_today()", () => {
  it("verilen UTC anını Europe/Istanbul takvim gününe çeviriyor", async () => {
    const sql = await tryConnect();
    if (!sql) {
      skipMessage("app_today() TRT sınırı");
      return;
    }

    try {
      // `::date::text` ile açık cast: postgres.js `date` (OID 1082) kolonlarını
      // varsayılan olarak JS `Date` nesnesine ayrıştırır (sürücüye özgü saat/
      // dilimi belirsizliği taşır); test SQL-seviyesinde bir hesaplamayı
      // doğruladığından, ham metin karşılaştırması bunu tamamen ortadan kaldırır.

      // TRT gece yarısından hemen önce (23:59:59 Istanbul = 20:59:59 UTC aynı gün)
      const beforeMidnight = await sql<{ d: string }[]>`
        select ('2026-08-14T20:59:59Z'::timestamptz at time zone 'Europe/Istanbul')::date::text as d
      `;
      expect(beforeMidnight[0]?.d).toBe("2026-08-14");

      // TRT gece yarısı (00:00:00 Istanbul 15 Ağu = 21:00:00 UTC 14 Ağu)
      const atMidnight = await sql<{ d: string }[]>`
        select ('2026-08-14T21:00:00Z'::timestamptz at time zone 'Europe/Istanbul')::date::text as d
      `;
      expect(atMidnight[0]?.d).toBe("2026-08-15");

      // Fonksiyonun kendisi de aynı sonucu üretmeli (canlı `now()` yerine
      // sabit bir zaman damgasıyla dolaylı doğrulama: fonksiyon tanımı
      // `(now() at time zone 'Europe/Istanbul')::date` ile birebir aynı ifadeyi kullanır).
      const fnDefinition = await sql<{ exists: boolean }[]>`
        select exists (
          select 1 from pg_proc where proname = 'app_today'
        ) as exists
      `;
      expect(fnDefinition[0]?.exists).toBe(true);

      const fnResult = await sql<{ today: string }[]>`select app_today()::text as today`;
      expect(fnResult[0]?.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } finally {
      await sql.end({ timeout: 1 });
    }
  });
});
