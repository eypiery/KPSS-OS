import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockVersion } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createBlockCore, createBlockVersionCore, submitBlockForReviewCore } from "../blocks.core";

describe("actions/knowledge-engine/blocks (Architecture §7 'blocks.*')", () => {
  let dbAvailable = false;
  const createdBlockIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable || createdBlockIds.length === 0) return;
    // Full Red Team Finding 7: `block_version.block_id` artık `restrict`
    // (önceden `cascade`) — sürüm önce silinmezse üst satırın silinmesi reddedilir.
    await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  });

  it("Zod: geçersiz plane reddedilir", async () => {
    await expect(
      createBlockCore({
        type: "definition",
        plane: "invalid" as never,
        subject: "matematik",
        status: "draft",
        scope: "tr-9",
        supportsRef: null,
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
        actingAs: "author",
      }),
    ).rejects.toThrow();
  });

  it("Zod: geçersiz rol reddedilir", async () => {
    await expect(
      createBlockCore({
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "tr-9",
        supportsRef: null,
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
        actingAs: "hacker_role" as never,
      }),
    ).rejects.toThrow();
  });

  it("gerçek DB: yeni Block oluşturur (dedup kapısı NoopDuplicateChecker ile geçer)", async () => {
    if (!dbAvailable) return skipMessage("blocks action — DB yok");
    const result = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      createdBlockIds.push(result.value.id);
      expect(result.value.type).toBe("definition");
    }
  });

  it("gerçek DB: Block sürümü oluşturur", async () => {
    if (!dbAvailable) return skipMessage("blocks action — DB yok");
    const created = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdBlockIds.push(created.value.id);

    const createdBy = randomUUID();
    const version = await createBlockVersionCore({
      blockId: created.value.id,
      version: "1.0.0",
      body: { text: "Test tanım." },
      createdBy,
      actingAs: "author",
    });
    expect(version.version).toBe("1.0.0");
    // P2-D — created_by kalıcı kılınır (spoof edilemez, yalnızca sunucudan/requireKeRole'den gelir).
    expect(version.createdBy).toBe(createdBy);
  });

  it("P2-D.1: Core şemasında TANIMSIZ bir authorId alanı enjekte edilse bile SESSİZCE düşer, yalnızca şemanın tanıdığı createdBy kalıcı kılınır", async () => {
    if (!dbAvailable) return skipMessage("blocks action — DB yok");
    const created = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdBlockIds.push(created.value.id);

    const realCreatedBy = randomUUID();
    const spoofedId = randomUUID();
    // `CreateBlockVersionActionInput` (client-facing) tipinde `createdBy`/
    // `authorId` alanı HİÇ YOK — client `blocks.ts`e ulaşamaz zaten çünkü bu
    // dosya `blocks.core.ts`nin (Server Action RPC uç noktası OLMAYAN) iç
    // katmanını test eder. Burada taklit edilen senaryo: `blocks.ts`
    // (`requireKeRole()`ün gerçek `actor.userId`sini `createdBy`ye yazdığı
    // sunucu sınırı) BYPASS edilip Core'a doğrudan (ör. bozuk/gevşek-tipli
    // bir iç çağıran tarafından) `authorId` gibi FAZLADAN, şemada TANIMSIZ
    // bir alan enjekte edilmeye çalışılsa bile Zod'un onu SESSİZCE
    // düşürdüğünü kanıtlar — yalnızca şemanın TANIDIĞI `createdBy` alanı
    // (burada bilinçli olarak `realCreatedBy`ye eşit tutulur, `blocks.ts`nin
    // gerçek davranışını taklit eder) kalıcı kılınır.
    const maliciousInput = {
      blockId: created.value.id,
      version: "1.0.0",
      body: { text: "test" },
      createdBy: realCreatedBy,
      actingAs: "author",
      authorId: spoofedId,
    } as never;

    const version = await createBlockVersionCore(maliciousInput);
    expect(version.createdBy).toBe(realCreatedBy);
    expect(version.createdBy).not.toBe(spoofedId);

    // Bağımsız geri-okuma (yalnızca fonksiyonun kendi döndürdüğü nesneye
    // güvenmez) — DB'ye GERÇEKTEN kalıcı kılınanı doğrular.
    const [persisted] = await db
      .select({ createdBy: blockVersion.createdBy })
      .from(blockVersion)
      .where(and(eq(blockVersion.blockId, created.value.id), eq(blockVersion.version, "1.0.0")));
    expect(persisted?.createdBy).toBe(realCreatedBy);
  });

  it("submit-for-review: gerçek DB — draft->review kalıcı kılınır (P2-C — Sprint 3 boşluğu kapatıldı)", async () => {
    if (!dbAvailable) return skipMessage("blocks action — DB yok");
    const created = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdBlockIds.push(created.value.id);

    const result = await submitBlockForReviewCore({ blockId: created.value.id, actingAs: "author" });
    expect(result).toEqual({ ok: true, value: "review" });
  });

  it("submit-for-review: var olmayan blok için tipli stale_state reddi döner (throw etmez, sessizce başarılı da dönmez)", async () => {
    if (!dbAvailable) return skipMessage("blocks action — DB yok");
    const result = await submitBlockForReviewCore({ blockId: randomUUID(), actingAs: "author" });
    expect(result).toEqual({ ok: false, error: { reason: "stale_state", expectedFrom: "draft", to: "review" } });
  });
});
