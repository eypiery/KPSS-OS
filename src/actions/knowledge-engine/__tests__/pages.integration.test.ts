import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, page, pageBlock } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { appendBlockToPageCore, composePageCore } from "../pages.core";

describe("actions/knowledge-engine/pages (Architecture §7 'pages.*')", () => {
  let dbAvailable = false;
  const createdPageIds: string[] = [];
  const createdBlockIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdPageIds.length > 0) {
      await db.delete(pageBlock).where(inArray(pageBlock.pageId, createdPageIds));
      await db.delete(page).where(inArray(page.id, createdPageIds));
      createdPageIds.length = 0;
    }
    if (createdBlockIds.length > 0) {
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
  });

  it("Zod: geçersiz resolutionMode reddedilir", async () => {
    await expect(
      appendBlockToPageCore({
        pageId: randomUUID(),
        blockId: randomUUID(),
        blockVersion: "1.0.0",
        position: 0,
        resolutionMode: "invalid" as never,
        actingAs: "author",
      }),
    ).rejects.toThrow();
  });

  it("gerçek DB: Page oluşturur", async () => {
    if (!dbAvailable) return skipMessage("pages action — DB yok");
    const created = await composePageCore({
      scope: "tr-9",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    createdPageIds.push(created.id);
    expect(created.status).toBe("draft");
  });

  it("appendBlock: draft durumundaki blok reddedilir (§10.3 yayınlanabilirlik)", async () => {
    if (!dbAvailable) return skipMessage("pages action — DB yok");
    const createdPage = await composePageCore({
      scope: "tr-9",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    createdPageIds.push(createdPage.id);

    const result = await appendBlockToPageCore({
      pageId: createdPage.id,
      blockId: randomUUID(),
      blockVersion: "1.0.0",
      position: 0,
      resolutionMode: "pinned",
      actingAs: "author",
    });
    expect(result).toEqual({ ok: false, error: { reason: "block_not_publishable" } });
  });

  it("appendBlock: published bir blok başarıyla eklenir", async () => {
    if (!dbAvailable) return skipMessage("pages action — DB yok");
    const blockId = randomUUID();
    createdBlockIds.push(blockId);
    await db.insert(block).values({
      id: blockId,
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "published",
      scope: "tr-9",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
    });

    const createdPage = await composePageCore({
      scope: "tr-9",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    createdPageIds.push(createdPage.id);

    const result = await appendBlockToPageCore({
      pageId: createdPage.id,
      blockId,
      blockVersion: "1.0.0",
      position: 0,
      resolutionMode: "pinned",
      actingAs: "author",
    });
    expect(result).toEqual({ ok: true, value: undefined });
  });
});
