import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { validationRule } from "@/db/schema";
import { candidateValId, createTestValidationRule, keDbAvailable, skipMessage } from "./ke-test-db";

/**
 * P2-B.2 — `createTestValidationRule`in KENDİ testi: DB sınırında
 * rezervasyonun gerçekten Postgres tekilliğini (`ON CONFLICT DO NOTHING
 * RETURNING`) kullandığını, "üret ve umut et" değil, ÇARPIŞMAYI
 * deterministik olarak (rastgele şansa güvenmeden) zorlayıp kanıtlar.
 */
describe("createTestValidationRule (P2-B.2 — allocator'ın kendi testi)", () => {
  let dbAvailable = false;
  const createdValIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdValIds.length > 0) {
      await db.delete(validationRule).where(inArray(validationRule.valId, createdValIds));
      createdValIds.length = 0;
    }
  });

  it("normal yol: bir VAL-9xxx rezerve eder, DB'de gerçekten var olur", async () => {
    if (!dbAvailable) return skipMessage("createTestValidationRule normal reservation");
    const valId = await createTestValidationRule({ overridable: true });
    createdValIds.push(valId);

    expect(valId).toMatch(/^VAL-9\d{3}$/);
    const rows = await db.select().from(validationRule).where(eq(validationRule.valId, valId)).limit(1);
    expect(rows[0]?.overridable).toBe(true);
    expect(rows[0]?.sourceCode).toBe("TEST-FIXTURE");
  });

  it("çarpışma kurtarma (deterministik, rastgele şansa DAYANMAZ): A zaten rezerve edilmişken ilk aday A'ya çarpar, helper A'nın ÜZERİNE YAZMADAN B'yi rezerve eder (P2-B.2)", async () => {
    if (!dbAvailable) return skipMessage("createTestValidationRule collision recovery");

    // A: gerçek, önceden rezerve edilmiş bir satır (overridable: true).
    const existingId = await createTestValidationRule({ overridable: true });
    createdValIds.push(existingId);

    // Aday üretecini KASITLI OLARAK ele geçiriyoruz: ilk çağrı A'nın
    // val_id'sini döndürür (GERÇEK bir PK çakışmasını zorlar — rastgele
    // şans DEĞİL), ikinci çağrı gerçek üretece (`candidateValId`) düşer.
    let calls = 0;
    const forcedCollisionThenReal = (): string => {
      calls += 1;
      return calls === 1 ? existingId : candidateValId();
    };

    const reservedId = await createTestValidationRule({ overridable: false }, forcedCollisionThenReal);
    createdValIds.push(reservedId);

    // Retry GERÇEKTEN gerçekleşti (en az 2 deneme) ve B, A'dan FARKLI.
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(reservedId).not.toBe(existingId);

    // A'nın ÜZERİNE YAZILMADI — orijinal overridable:true DEĞİŞMEDİ
    // (`ON CONFLICT DO NOTHING`, `DO UPDATE` DEĞİL).
    const stillA = await db.select().from(validationRule).where(eq(validationRule.valId, existingId)).limit(1);
    expect(stillA[0]?.overridable).toBe(true);

    // B gerçekten rezerve edildi.
    const reservedRow = await db.select().from(validationRule).where(eq(validationRule.valId, reservedId)).limit(1);
    expect(reservedRow[0]?.overridable).toBe(false);
  });

  it("bounded retry: sürekli çakışan bir üretici MAX_RESERVATION_ATTEMPTS sonrası açıkça throw eder (sonsuz döngü yok)", async () => {
    if (!dbAvailable) return skipMessage("createTestValidationRule bounded retry exhaustion");
    const existingId = await createTestValidationRule({ overridable: true });
    createdValIds.push(existingId);

    // Her zaman AYNI (zaten alınmış) adayı döndüren bir üretici — asla
    // gerçek bir boş adaya düşmez, bu yüzden rezervasyon asla başarılı olmaz.
    const alwaysCollide = (): string => existingId;

    await expect(createTestValidationRule({ overridable: false }, alwaysCollide)).rejects.toThrow(
      /çakışmasız bir VAL-9xxx rezerve edilemedi/,
    );
  });
});
