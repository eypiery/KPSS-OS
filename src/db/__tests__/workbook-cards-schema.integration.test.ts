import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { workbookCards } from "@/db/schema";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "./test-db";

/**
 * Implementation Plan S1 (Kalıcılık Temeli): `workbook_cards` şeması,
 * `owner_all` RLS politikası ve `trg_set_updated_at` bağlanması — henüz
 * hiçbir uygulama kodu bu tabloyu çağırmıyor (DoD, Sprint 1). Data Model
 * FINAL §11 (CN-1..CN-6) kısıt reddi ve §12 (DI-1) referans bütünlüğü burada
 * doğrulanır.
 */
let ownerId: string;
// `strangerId` yalnızca RLS-actor olarak kullanılır (SELECT/UPDATE/DELETE/
// INSERT — hepsi reddedilmesi beklenen denemeler); hiçbir zaman
// `workbookCards.userId` olarak GERÇEKTEN yazılmaz — gerçek auth.users
// satırı gerekmez.
const strangerId = randomUUID();
let dbAvailable = false;
let topicId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  ownerId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(ownerId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  [{ id: topicId }] = await pickTopicFixtures(1);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(workbookCards).where(eq(workbookCards.userId, ownerId));
});

describe("workbook_cards — temel yazma/okuma", () => {
  it("geçerli bir kart oluşturur, id/timestamp default'ları üretir", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards insert");
      return;
    }

    const [card] = await db
      .insert(workbookCards)
      .values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" })
      .returning();

    expect(card.id).toBeTruthy();
    expect(card.createdAt).toBeTruthy();
    expect(card.updatedAt).toBeTruthy();
  });

  it("aynı çıpaya (topic) birden fazla kart izin verir (FS A-1 — tekillik kısıtı yok)", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards duplicate anchor allowed");
      return;
    }

    await db.insert(workbookCards).values({ userId: ownerId, topicId, questionFace: "S1", answerFace: "C1" });
    await db.insert(workbookCards).values({ userId: ownerId, topicId, questionFace: "S2", answerFace: "C2" });

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const rows = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, ownerId)));
    expect(rows).toHaveLength(2);
  });
});

describe("workbook_cards — CN-3..CN-5 kısıt reddi (NOT NULL)", () => {
  it("topic_id NULL iken reddeder (CN-3)", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards CN-3 topic_id not null");
      return;
    }

    await expect(
      db.execute(sql`
        insert into workbook_cards (user_id, topic_id, question_face, answer_face)
        values (${ownerId}, null, 'Soru', 'Cevap')
      `),
    ).rejects.toThrow();
  });

  it("question_face NULL iken reddeder (CN-4)", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards CN-4 question_face not null");
      return;
    }

    await expect(
      db.execute(sql`
        insert into workbook_cards (user_id, topic_id, question_face, answer_face)
        values (${ownerId}, ${topicId}, null, 'Cevap')
      `),
    ).rejects.toThrow();
  });

  it("answer_face NULL iken reddeder (CN-5)", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards CN-5 answer_face not null");
      return;
    }

    await expect(
      db.execute(sql`
        insert into workbook_cards (user_id, topic_id, question_face, answer_face)
        values (${ownerId}, ${topicId}, 'Soru', null)
      `),
    ).rejects.toThrow();
  });
});

describe("workbook_cards — referans bütünlüğü (DI-1)", () => {
  it("var olmayan bir topic_id için reddeder", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards nonexistent topic_id FK");
      return;
    }

    await expect(
      db.insert(workbookCards).values({
        userId: ownerId,
        topicId: randomUUID(),
        questionFace: "Soru",
        answerFace: "Cevap",
      }),
    ).rejects.toThrow();
  });
});

describe("workbook_cards — RLS owner_all politikası", () => {
  it("yalnızca kendi user_id'sine ait satırları görünür kılar", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards RLS owner_all");
      return;
    }

    await db.insert(workbookCards).values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" });

    const asOwner = await withRlsDb(ownerId, (tx) =>
      tx.select().from(workbookCards).where(eq(workbookCards.userId, ownerId)),
    );
    expect(asOwner).toHaveLength(1);

    const asStranger = await withRlsDb(strangerId, (tx) =>
      tx.select().from(workbookCards).where(eq(workbookCards.userId, ownerId)),
    );
    expect(asStranger).toHaveLength(0);
  });

  it("bir kullanıcının başkasının kartını güncellemesini/silmesini engeller", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards RLS cross-user write");
      return;
    }

    const [card] = await db
      .insert(workbookCards)
      .values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" })
      .returning();

    await withRlsDb(strangerId, (tx) =>
      tx.update(workbookCards).set({ questionFace: "Ele geçirildi" }).where(eq(workbookCards.id, card.id)),
    );

    const [unchanged] = await db.select().from(workbookCards).where(eq(workbookCards.id, card.id));
    expect(unchanged.questionFace).toBe("Soru");
  });

  it("INSERT — with check: başkası adına satır eklemeyi reddeder", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards RLS INSERT with check");
      return;
    }

    await expect(
      withRlsDb(strangerId, (tx) =>
        tx.insert(workbookCards).values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" }),
      ),
    ).rejects.toThrow();

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const rows = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, ownerId)));
    expect(rows).toHaveLength(0);
  });

  it("INSERT — kendi adına satır eklemeyi izin verir", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards RLS INSERT own row");
      return;
    }

    await withRlsDb(ownerId, (tx) =>
      tx.insert(workbookCards).values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const rows = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, ownerId)));
    expect(rows).toHaveLength(1);
  });

  it("DELETE — başkasının kartını silemez (0 satır etkilenir)", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards RLS DELETE cross-user");
      return;
    }

    const [card] = await db
      .insert(workbookCards)
      .values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" })
      .returning();

    const deletedByStranger = await withRlsDb(strangerId, (tx) =>
      tx.delete(workbookCards).where(eq(workbookCards.id, card.id)).returning(),
    );
    expect(deletedByStranger).toHaveLength(0);

    const [stillThere] = await db.select().from(workbookCards).where(eq(workbookCards.id, card.id));
    expect(stillThere).toBeTruthy();

    const deletedByOwner = await withRlsDb(ownerId, (tx) =>
      tx.delete(workbookCards).where(eq(workbookCards.id, card.id)).returning(),
    );
    expect(deletedByOwner).toHaveLength(1);
  });

  it("UPDATE ... RETURNING — yalnızca kendi satırını döner", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards RLS UPDATE RETURNING");
      return;
    }

    const [card] = await db
      .insert(workbookCards)
      .values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" })
      .returning();

    const strangerResult = await withRlsDb(strangerId, (tx) =>
      tx.update(workbookCards).set({ questionFace: "Ele geçirildi" }).where(eq(workbookCards.id, card.id)).returning(),
    );
    expect(strangerResult).toHaveLength(0);

    const ownerResult = await withRlsDb(ownerId, (tx) =>
      tx.update(workbookCards).set({ questionFace: "Düzenlendi" }).where(eq(workbookCards.id, card.id)).returning(),
    );
    expect(ownerResult).toHaveLength(1);
    expect(ownerResult[0].questionFace).toBe("Düzenlendi");
  });
});

describe("workbook_cards — AP-1 performans (Tech Arch §15 — indeks kullanımı)", () => {
  it("(user_id, topic_id) sorgusu workbook_cards_user_topic_idx'i kullanır (EXPLAIN ANALYZE)", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards AP-1 index usage");
      return;
    }

    // Planlayıcının seq scan yerine indeksi seçmesi için gerçekçi bir hacim
    // tohumla. P1-B: `topics` global katalog — 60 sahte konu INSERT ETMEK
    // yerine (bu paylaşılan kataloğu kirletirdi), global kataloğun kendi
    // gerçek konularından 61 tanesi kullanılır (104 konu mevcut, yeterli).
    const realTopics = await pickTopicFixtures(61);
    const allTopicIds = realTopics.map((t) => t.id);

    await db.insert(workbookCards).values(
      allTopicIds.flatMap((tId) =>
        Array.from({ length: 20 }, (_, i) => ({
          userId: ownerId,
          topicId: tId,
          questionFace: `Soru ${i}`,
          answerFace: `Cevap ${i}`,
        })),
      ),
    );

    await db.execute(sql`analyze workbook_cards`);

    const targetTopicId = allTopicIds[30];
    const result = await db.execute(
      sql`explain (analyze, format json) select * from workbook_cards where user_id = ${ownerId} and topic_id = ${targetTopicId}`,
    );
    const rows = Array.isArray(result) ? result : (result as unknown as { rows: unknown[] }).rows;
    const plan = (rows[0] as Record<string, unknown>)["QUERY PLAN"] as Array<{ Plan: Record<string, unknown> }>;
    const rootPlan = plan[0].Plan;

    console.log("--- EXPLAIN ANALYZE (workbook_cards, AP-1: user_id + topic_id) ---");
    console.log(JSON.stringify(rootPlan, null, 2));

    function findIndexScan(node: Record<string, unknown>): string | undefined {
      if (node["Index Name"]) return node["Index Name"] as string;
      const children = (node.Plans as Array<Record<string, unknown>>) ?? [];
      for (const child of children) {
        const found = findIndexScan(child);
        if (found) return found;
      }
      return undefined;
    }

    const usedIndex = findIndexScan(rootPlan);
    expect(usedIndex).toBe("workbook_cards_user_topic_idx");
  });
});

describe("workbook_cards — trg_set_updated_at", () => {
  it("güncelleme sonrası updated_at'i otomatik ilerletir", async () => {
    if (!dbAvailable) {
      skipMessage("workbook_cards trg_set_updated_at");
      return;
    }

    const [card] = await db
      .insert(workbookCards)
      .values({ userId: ownerId, topicId, questionFace: "Soru", answerFace: "Cevap" })
      .returning();

    await new Promise((resolve) => setTimeout(resolve, 10));
    await db.update(workbookCards).set({ questionFace: "Güncellendi" }).where(eq(workbookCards.id, card.id));

    const [updated] = await db.select().from(workbookCards).where(eq(workbookCards.id, card.id));
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(new Date(card.updatedAt).getTime());
  });
});
