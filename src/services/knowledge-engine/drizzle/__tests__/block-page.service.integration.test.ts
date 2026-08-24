import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockVersion, edge, page, pageBlock } from "@/db/schema";
import { EdgeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdBlockIds: string[] = [];
const createdPageIds: string[] = [];
const createdEdgeIds: string[] = [];

function ownerCols() {
  return { unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) };
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdEdgeIds.length > 0) {
    await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
    createdEdgeIds.length = 0;
  }
  if (createdPageIds.length > 0) {
    await db.delete(pageBlock).where(inArray(pageBlock.pageId, createdPageIds));
    await db.delete(page).where(inArray(page.id, createdPageIds));
    createdPageIds.length = 0;
  }
  if (createdBlockIds.length > 0) {
    await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
});

describe("DrizzleBlockService", () => {
  it("create: supports_ref YOK ise doğrudan geçer", async () => {
    if (!dbAvailable) return skipMessage("BlockService.create no supports_ref");
    const result = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    expect(isOk(result)).toBe(true);
    if (isOk(result)) createdBlockIds.push(result.value.id);
  });

  it("create: supports_ref bir 'draft' bloğa işaret ediyorsa reddedilir (SUP-02)", async () => {
    if (!dbAvailable) return skipMessage("BlockService.create supports_ref invalid");
    const draftTarget = await wiring.services.blockService.create(
      { type: "explanation", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(draftTarget)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(draftTarget.value.id);

    const result = await wiring.services.blockService.create(
      { type: "tip", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: draftTarget.value.id, ...ownerCols() },
      "author",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("supports_ref_invalid");
  });

  it("create: supports_ref 'published' bir bloğa işaret ediyorsa kabul edilir", async () => {
    if (!dbAvailable) return skipMessage("BlockService.create supports_ref valid");
    const publishedTarget = await wiring.services.blockService.create(
      { type: "explanation", plane: "knowledge", subject: "matematik", status: "published", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(publishedTarget)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(publishedTarget.value.id);

    const result = await wiring.services.blockService.create(
      { type: "tip", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: publishedTarget.value.id, ...ownerCols() },
      "author",
    );
    expect(isOk(result)).toBe(true);
    if (isOk(result)) createdBlockIds.push(result.value.id);
  });

  it("createVersion: immutable body (jsonb)", async () => {
    if (!dbAvailable) return skipMessage("BlockService.createVersion");
    const created = await wiring.services.blockService.create(
      { type: "formula", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(created)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(created.value.id);

    const version = await wiring.services.blockService.createVersion(
      created.value.id,
      { blockId: created.value.id, version: "1.0.0", body: { formula: "a+b" }, createdBy: UserId(randomUUID()) },
      "author",
    );
    expect(version.body).toEqual({ formula: "a+b" });
  });

  it("createVersion: P2-D.1 çalışma-zamanı koruması — createdBy null/undefined ile YENİ sürüm oluşturulamaz (TS tipi bypass edilse bile)", async () => {
    if (!dbAvailable) return skipMessage("BlockService.createVersion null createdBy guard");
    const created = await wiring.services.blockService.create(
      { type: "formula", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(created)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(created.value.id);

    // `as never` — yalnızca TS'in engellediği bir çağrıyı test amaçlı taklit
    // eder (niteliksiz/JS bir çağıranın veya tip zorlamasının senaryosu);
    // gerçek client kodu bu şekli asla üretemez zaten (CreateBlockVersionInput
    // `createdBy: UserId`i zorunlu kılar).
    const maliciousInput = { blockId: created.value.id, version: "1.0.0", body: { formula: "x" }, createdBy: null } as never;
    await expect(wiring.services.blockService.createVersion(created.value.id, maliciousInput, "author")).rejects.toThrow(
      /createdBy zorunlu/,
    );
  });
});

describe("DrizzlePageService", () => {
  it("compose + appendBlock: yayınlanmamış blok reddedilir (block_not_publishable)", async () => {
    if (!dbAvailable) return skipMessage("PageService.appendBlock not publishable");
    const p = await wiring.services.pageService.compose({ scope: "KPSS/tr-TR", ...ownerCols() }, "author");
    createdPageIds.push(p.id);

    const draftBlock = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "draft", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(draftBlock)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(draftBlock.value.id);

    const result = await wiring.services.pageService.appendBlock(p.id, draftBlock.value.id, "1.0.0", 0, "pinned", "author");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("block_not_publishable");
  });

  it("compose + appendBlock: contradicts ilişkili iki blok aynı Page'e eklenemez (M-03)", async () => {
    if (!dbAvailable) return skipMessage("PageService.appendBlock contradicts");
    const p = await wiring.services.pageService.compose({ scope: "KPSS/tr-TR", ...ownerCols() }, "author");
    createdPageIds.push(p.id);

    const blockA = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "published", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    const blockB = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "published", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(blockA) || !isOk(blockB)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(blockA.value.id, blockB.value.id);

    const contradictsEdge = { id: EdgeId(randomUUID()), fromId: blockA.value.id, toId: blockB.value.id, edgeType: "contradicts" as const, taxonomyTier: "core" as const };
    createdEdgeIds.push(contradictsEdge.id);
    await wiring.repos.edgeRepo.insert(contradictsEdge);

    const firstAppend = await wiring.services.pageService.appendBlock(p.id, blockA.value.id, "1.0.0", 0, "pinned", "author");
    expect(isOk(firstAppend)).toBe(true);

    const secondAppend = await wiring.services.pageService.appendBlock(p.id, blockB.value.id, "1.0.0", 1, "pinned", "author");
    expect(isErr(secondAppend)).toBe(true);
    if (isErr(secondAppend)) expect(secondAppend.error.reason).toBe("contradicts_conflict");
  });

  it("compose + appendBlock: EŞZAMANLI iki contradicts çağrısı — en fazla biri kalıcı olur (Full Red Team Finding 5)", async () => {
    if (!dbAvailable) return skipMessage("PageService.appendBlock concurrent contradicts");
    const p = await wiring.services.pageService.compose({ scope: "KPSS/tr-TR", ...ownerCols() }, "author");
    createdPageIds.push(p.id);

    const blockA = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "published", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    const blockB = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "published", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(blockA) || !isOk(blockB)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(blockA.value.id, blockB.value.id);

    const contradictsEdge = { id: EdgeId(randomUUID()), fromId: blockA.value.id, toId: blockB.value.id, edgeType: "contradicts" as const, taxonomyTier: "core" as const };
    createdEdgeIds.push(contradictsEdge.id);
    await wiring.repos.edgeRepo.insert(contradictsEdge);

    // Sıralı DEĞİL, GERÇEKTEN eşzamanlı: iki ayrı DB bağlantısı üzerinden
    // aynı anda başlatılır. Transaction'sız eski kodda ikisi de "çakışma
    // yok" görüp İKİSİ de eklenebilirdi (M-03 ihlali). `serializable`
    // izolasyon, ikisinden BİRİNİ (hangisi olduğu belirsiz — reddedilen
    // ya throw eder ya da `contradicts_conflict` döner) iptal etmeye
    // zorlar; önemli olan NİHAİ DB durumunun asla ikisini BİRDEN içermemesidir.
    const settled = await Promise.allSettled([
      wiring.services.pageService.appendBlock(p.id, blockA.value.id, "1.0.0", 0, "pinned", "author"),
      wiring.services.pageService.appendBlock(p.id, blockB.value.id, "1.0.0", 1, "pinned", "author"),
    ]);

    const succeeded = settled.filter((s) => s.status === "fulfilled" && isOk(s.value));
    expect(succeeded.length).toBeLessThanOrEqual(1);

    const finalBlocks = await wiring.repos.pageRepo.listBlocks(p.id);
    const finalBlockIds = new Set(finalBlocks.map((b) => b.blockId));
    const bothPresent = finalBlockIds.has(blockA.value.id) && finalBlockIds.has(blockB.value.id);
    expect(bothPresent).toBe(false);
  });

  it("compose + appendBlock: published blok + çakışma yoksa başarıyla eklenir, sırayla listelenir", async () => {
    if (!dbAvailable) return skipMessage("PageService.appendBlock success");
    const p = await wiring.services.pageService.compose({ scope: "KPSS/tr-TR", ...ownerCols() }, "author");
    createdPageIds.push(p.id);

    const blockA = await wiring.services.blockService.create(
      { type: "definition", plane: "knowledge", subject: "matematik", status: "published", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    const blockB = await wiring.services.blockService.create(
      { type: "formula", plane: "knowledge", subject: "matematik", status: "approved", scope: "KPSS/tr-TR", supportsRef: null, ...ownerCols() },
      "author",
    );
    if (!isOk(blockA) || !isOk(blockB)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(blockA.value.id, blockB.value.id);

    await wiring.services.pageService.appendBlock(p.id, blockB.value.id, "1.0.0", 1, "pinned", "author");
    await wiring.services.pageService.appendBlock(p.id, blockA.value.id, "1.0.0", 0, "pinned", "author");

    const blocks = await wiring.repos.pageRepo.listBlocks(p.id);
    expect(blocks.map((b) => b.blockId)).toEqual([blockA.value.id, blockB.value.id]);
  });
});
