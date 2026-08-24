import { describe, expect, it } from "vitest";
import {
  createBlockActionSchema,
  createBlockVersionActionSchema,
  submitBlockForReviewActionSchema,
} from "../blocks.schema";
import {
  advanceRfcStageActionSchema,
  grantExceptionActionSchema,
  grantOverrideActionSchema,
  proposeRfcActionSchema,
  recordAdrActionSchema,
  recordAuditLogActionSchema,
  transferOwnershipActionSchema,
} from "../governance.schema";
import {
  addConceptAliasSchema,
  createConceptSchema,
  deprecateConceptSchema,
  mergeConceptsSchema,
  redirectConceptSchema,
  renameConceptSchema,
  splitConceptSchema,
} from "../concepts.schema";
import { openSourceDefectEscalationActionSchema, submitReviewOutcomeActionSchema } from "../review.schema";

/**
 * P2-A (AUTHZ-02 / C-16) — Bölüm 11 (C, D) kanıtı. Gerçek Supabase'e hiç
 * dokunmaz (birim suite, `test:unit`). `requireKeRole()`ün DB-bağımlı
 * fail-closed davranışı (A, B, E) `authz.integration.test.ts`tedir (izole
 * TEST projesine karşı) — bu dosya yalnızca CLIENT-FACING Zod sözleşmesini
 * doğrular: hiçbir Server Action girdi şeması kimlik/yetki alanı KABUL
 * ETMEZ, dolayısıyla bir saldırganın `actingAs`/`approverId`/`reviewerId`/
 * `actorId`/`proposedBy` göndermesinin HİÇBİR ETKİSİ yoktur — alan ya
 * şemada yok (TypeScript zaten reddeder) ya da runtime'da parse sonrası
 * sessizce düşer (Zod'un varsayılan davranışı).
 *
 * P2-D.1 — `blocks.schema.ts`nin üç `*ActionSchema`sı eklendi: Blocks
 * eylem yüzeyi önceden `actingAs`i doğrudan client-facing kabul ediyordu
 * (bkz. P2-D.1 teslim raporu) — bu artık AYNI iki-katman desenine (governance/
 * review) taşındı, bu yüzden aynı kanıt sınıfına tabi.
 *
 * P2-E — `concepts.schema.ts`nin `mergeConceptsSchema`ı (client-facing)
 * eklendi: `mergeConcepts` artık `actor`ı client'tan ASLA almaz.
 *
 * P2-E.1 — `concepts.*`in KALAN altı `*ActionSchema`sı (create/alias/
 * rename/split/deprecate/redirect) eklendi: P2-E yalnızca `merge`i
 * göçürmüştü ("merge secure, rename spoofable" karışıklığı) — bu artık
 * KAPANDI, `concepts.*`in TÜM mutasyon yüzeyi aynı kanıt sınıfına tabi.
 */

const FORBIDDEN_IDENTITY_KEYS = [
  "actingAs",
  "proposedBy",
  "approverId",
  "actorId",
  "reviewerId",
  "createdBy",
  "authorId",
  "actor",
] as const;

const ACTION_SCHEMAS = {
  proposeRfcActionSchema,
  advanceRfcStageActionSchema,
  recordAdrActionSchema,
  grantExceptionActionSchema,
  grantOverrideActionSchema,
  transferOwnershipActionSchema,
  recordAuditLogActionSchema,
  submitReviewOutcomeActionSchema,
  openSourceDefectEscalationActionSchema,
  createBlockActionSchema,
  createBlockVersionActionSchema,
  submitBlockForReviewActionSchema,
  mergeConceptsSchema,
  createConceptSchema,
  addConceptAliasSchema,
  renameConceptSchema,
  splitConceptSchema,
  deprecateConceptSchema,
  redirectConceptSchema,
} as const;

describe("KE Server Action şemaları — kimlik/yetki alanı YOK (C-16 Bölüm 11 C/D)", () => {
  for (const [name, schema] of Object.entries(ACTION_SCHEMAS)) {
    it(`${name}: şemanın alan kümesi hiçbir kimlik/yetki anahtarı içermez`, () => {
      const shapeKeys = Object.keys(schema.shape);
      for (const forbidden of FORBIDDEN_IDENTITY_KEYS) {
        expect(shapeKeys).not.toContain(forbidden);
      }
    });
  }

  it("(C) client sahte actingAs/rol göndersin — parse sonrası sessizce düşer, çekirdeğe ASLA ulaşmaz", () => {
    const malicious = { actingAs: "governance_board", role: "admin", isAdmin: true };
    const parsed = proposeRfcActionSchema.parse(malicious);
    expect(parsed).not.toHaveProperty("actingAs");
    expect(parsed).not.toHaveProperty("role");
    expect(parsed).not.toHaveProperty("isAdmin");
    expect(parsed).toEqual({});
  });

  it("(D) client başka bir kullanıcının approverId/reviewerId'sini göndersin — şemada böyle bir alan yok, parse sonrası düşer", () => {
    const spoofedApprover = {
      rule: "VAL-1001",
      scope: "block:x",
      reason: "test",
      reviewDate: new Date().toISOString(),
      approverId: "11111111-2222-4333-8444-555555555555",
    };
    const parsed = grantExceptionActionSchema.parse(spoofedApprover);
    expect(parsed).not.toHaveProperty("approverId");

    const spoofedReviewer = {
      contentRef: "block:x",
      contentVersion: "1.0.0",
      outcome: "approve",
      ruleVersions: "v1",
      reviewerId: "22222222-3333-4444-8888-999999999999",
    };
    const parsedReview = submitReviewOutcomeActionSchema.parse(spoofedReviewer);
    expect(parsedReview).not.toHaveProperty("reviewerId");
  });

  it("(P2-D.1) createBlockVersion: client sahte createdBy/authorId/actingAs göndersin — parse sonrası sessizce düşer, çekirdeğe ASLA ulaşmaz", () => {
    const malicious = {
      blockId: "11111111-2222-4333-8444-555555555555",
      version: "1.0.0",
      body: { text: "x" },
      createdBy: "22222222-3333-4444-8888-999999999999",
      authorId: "33333333-4444-5555-8888-999999999999",
      actingAs: "governance_board",
    };
    const parsed = createBlockVersionActionSchema.parse(malicious);
    expect(parsed).not.toHaveProperty("createdBy");
    expect(parsed).not.toHaveProperty("authorId");
    expect(parsed).not.toHaveProperty("actingAs");
    expect(parsed).toEqual({ blockId: malicious.blockId, version: "1.0.0", body: { text: "x" } });
  });

  it("(P2-D.1) createBlock/submitBlockForReview: client sahte actingAs göndersin — parse sonrası sessizce düşer", () => {
    const parsedCreate = createBlockActionSchema.parse({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: "11111111-2222-4333-8444-555555555555",
      domainOwnerId: "11111111-2222-4333-8444-555555555555",
      actingAs: "governance_board",
    });
    expect(parsedCreate).not.toHaveProperty("actingAs");

    const parsedSubmit = submitBlockForReviewActionSchema.parse({
      blockId: "11111111-2222-4333-8444-555555555555",
      actingAs: "governance_board",
    });
    expect(parsedSubmit).not.toHaveProperty("actingAs");
  });

  it("(P2-E) mergeConcepts: client sahte actor göndersin — parse sonrası sessizce düşer, çekirdeğe ASLA ulaşmaz", () => {
    const malicious = {
      losingConceptId: "11111111-2222-4333-8444-555555555555",
      winningConceptId: "22222222-3333-4444-8888-999999999999",
      reason: "y",
      actor: "33333333-4444-5555-8888-999999999999",
    };
    const parsed = mergeConceptsSchema.parse(malicious);
    expect(parsed).not.toHaveProperty("actor");
    expect(parsed).toEqual({
      losingConceptId: malicious.losingConceptId,
      winningConceptId: malicious.winningConceptId,
      reason: "y",
    });
  });

  it("(P2-E.1) createConcept/addConceptAlias: client sahte actingAs göndersin — parse sonrası sessizce düşer, çekirdeğe ASLA ulaşmaz", () => {
    const parsedCreate = createConceptSchema.parse({
      canonicalName: "Test Kavram",
      shortDefinition: "x",
      subject: "matematik",
      unitOwnerId: "11111111-2222-4333-8444-555555555555",
      domainOwnerId: "11111111-2222-4333-8444-555555555555",
      actingAs: "governance_board",
    });
    expect(parsedCreate).not.toHaveProperty("actingAs");

    const parsedAlias = addConceptAliasSchema.parse({
      conceptId: "11111111-2222-4333-8444-555555555555",
      alias: "eş anlamlı",
      actingAs: "governance_board",
    });
    expect(parsedAlias).not.toHaveProperty("actingAs");
  });

  it("(P2-E.1) rename/split/deprecate/redirect: client sahte actor göndersin — parse sonrası sessizce düşer, çekirdeğe ASLA ulaşmaz", () => {
    const spoofedActor = "33333333-4444-5555-8888-999999999999";

    const parsedRename = renameConceptSchema.parse({
      conceptId: "11111111-2222-4333-8444-555555555555",
      newCanonicalName: "Yeni Ad",
      reason: "y",
      actor: spoofedActor,
    });
    expect(parsedRename).not.toHaveProperty("actor");

    const parsedSplit = splitConceptSchema.parse({
      conceptId: "11111111-2222-4333-8444-555555555555",
      reason: "y",
      actor: spoofedActor,
    });
    expect(parsedSplit).not.toHaveProperty("actor");

    const parsedDeprecate = deprecateConceptSchema.parse({
      conceptId: "11111111-2222-4333-8444-555555555555",
      reason: "y",
      actor: spoofedActor,
    });
    expect(parsedDeprecate).not.toHaveProperty("actor");

    const parsedRedirect = redirectConceptSchema.parse({
      fromConceptId: "11111111-2222-4333-8444-555555555555",
      toConceptId: "22222222-3333-4444-8888-999999999999",
      reason: "y",
      actor: spoofedActor,
    });
    expect(parsedRedirect).not.toHaveProperty("actor");
  });

  it("transferOwnership: fromOwnerId/toOwnerId BİLİNÇLİ OLARAK kalır (sıradan varlık referansı, kimlik DEĞİL)", () => {
    const shapeKeys = Object.keys(transferOwnershipActionSchema.shape);
    expect(shapeKeys).toContain("fromOwnerId");
    expect(shapeKeys).toContain("toOwnerId");
  });
});
