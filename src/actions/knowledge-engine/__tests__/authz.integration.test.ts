import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockVersion, concept, conceptAlias, conceptLifecycleEvent, edge, factNode, factNodeVersion, page, profiles, rfc } from "@/db/schema";
import { withRlsDb } from "@/db/rls-client";
import { createTestAuthUser, deleteTestAuthUser } from "@/db/__tests__/test-db";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { resolveKeRoleForUser } from "../auth";
import { createBlockCore, createBlockVersionCore } from "../blocks.core";
import { createConceptCore, renameConceptCore } from "../concepts.core";
import { proposeEdgeCore } from "../edges.core";
import { createFactNodeCore, createFactNodeVersionCore } from "../facts.core";
import { proposeRfcCore } from "../governance.core";
import { composePageCore } from "../pages.core";

/**
 * P2-A (AUTHZ-02 / C-16) — Bölüm 12. İZOLE TEST Supabase projesine karşı
 * (bkz. C-07, `test:integration`) — PRODUCTION'a asla dokunmaz, guard bunu
 * `vitest-setup.integration.ts` seviyesinde zaten garanti eder. Disposable
 * kullanıcılar: A = normal (rolsüz), B = privileged (test-scope'lu
 * `governance_board`). Hiçbiri persistent/gerçek değildir — `afterAll`de
 * silinir.
 *
 * `requireKeRole()`ün KENDİSİ (cookie-bağlı `requireAuthenticatedUser`
 * yüzünden) Next.js istek bağlamı dışında çağrılamaz — bu yüzden burada
 * `resolveKeRoleForUser` (saf DB-rol çözümlemesi, bkz. `auth.ts` yorumu)
 * test edilir. Kimlik doğrulamanın kendisi (JWT sahteciliği mümkün mü)
 * bu suite'in kapsamı DIŞINDADIR — Supabase Auth'un GERÇEK oturum
 * doğrulamasına (getClaims/JWKS) dayanır, halihazırda AUTH-01/AUTH-03'te
 * kanıtlanmıştır.
 */
describe("Knowledge Engine — rol-kimlik izolasyonu (P2-A / C-16, izole TEST projesi)", () => {
  let dbAvailable = false;
  let userA = "";
  let userB = "";
  const createdRfcIds: string[] = [];
  const createdBlockIds: string[] = [];
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];
  const createdEdgeIds: string[] = [];
  const createdPageIds: string[] = [];

  beforeAll(async () => {
    dbAvailable = await keDbAvailable();
    if (!dbAvailable) return;
    userA = await createTestAuthUser();
    userB = await createTestAuthUser();
    // Yalnızca test fixture kurulumu — gerçek uygulama kodu `profiles`e asla
    // UPDATE yapmaz (bkz. migration 0034 yorumu). Service-role `db` burada
    // meşru: test-scope'lu bir rol ataması, "gerçek" bir bootstrap DEĞİL.
    await db.update(profiles).set({ keRole: "governance_board" }).where(eq(profiles.userId, userB));
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    if (createdRfcIds.length > 0) {
      await db.delete(rfc).where(eq(rfc.proposedBy, userB));
      createdRfcIds.length = 0;
    }
    if (createdBlockIds.length > 0) {
      // block_version -> block restrict FK (Full Red Team Finding 7) — child önce.
      await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
    if (createdFactNodeIds.length > 0) {
      await db.delete(factNodeVersion).where(inArray(factNodeVersion.factNodeId, createdFactNodeIds));
      await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
      createdFactNodeIds.length = 0;
    }
    if (createdEdgeIds.length > 0) {
      await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
      createdEdgeIds.length = 0;
    }
    if (createdPageIds.length > 0) {
      await db.delete(page).where(inArray(page.id, createdPageIds));
      createdPageIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(conceptAlias).where(inArray(conceptAlias.conceptId, createdConceptIds));
      await db.delete(conceptLifecycleEvent).where(inArray(conceptLifecycleEvent.conceptId, createdConceptIds));
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
    if (userA) await deleteTestAuthUser(userA);
    if (userB) await deleteTestAuthUser(userB);
  });

  it("(A) rolsüz normal kullanıcı — resolveKeRoleForUser NULL döner (fail-closed varsayılan)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const role = await resolveKeRoleForUser(userA);
    expect(role).toBeNull();
  });

  it("(B) DB'de rol atanmış kullanıcı — resolveKeRoleForUser gerçek rolü döner", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const role = await resolveKeRoleForUser(userB);
    expect(role).toBe("governance_board");
  });

  it("(D) cross-user izolasyon — A'nın RLS bağlamı altında B'nin rol satırı ASLA okunamaz (DB seviyesinde savunma derinliği)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    // A'nın kendi kimliğiyle (auth.uid() = A) B'nin satırını sorgulamaya
    // ÇALIŞMAK bile RLS `select_own` (migration 0022) nedeniyle 0 satır
    // döner — application kodunda hangi userId'nin sorgulandığına dair bir
    // hata olsa BİLE, DB kendi başına B'nin rolünü A'ya ASLA sızdırmaz.
    const rows = await withRlsDb(userA, (tx) =>
      tx.select({ role: profiles.keRole }).from(profiles).where(eq(profiles.userId, userB)),
    );
    expect(rows).toHaveLength(0);
  });

  it("(E) profil satırı olmayan/bilinmeyen bir kullanıcı — resolveKeRoleForUser NULL döner (fail-closed)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    // Gerçek bir auth.users satırına karşılık gelmeyen rastgele bir UUID —
    // RLS bağlamı kurulsa bile eşleşen profil satırı yok.
    const role = await resolveKeRoleForUser("00000000-0000-4000-8000-000000000000");
    expect(role).toBeNull();
  });

  it("(F) B, DB-türetilmiş kendi rolüyle izin verilen governance işlemini gerçekleştirebilir", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const roleForB = await resolveKeRoleForUser(userB);
    expect(roleForB).not.toBeNull();
    const created = await proposeRfcCore({ proposedBy: userB, actingAs: roleForB! });
    createdRfcIds.push(created.id);
    expect(created.stage).toBe("draft");
    expect(created.proposedBy).toBe(userB);
  });

  /**
   * (G) — P2-D.1. `blocks.ts` artık `governance.ts`/`review.ts` ile AYNI
   * `requireKeRole()` primitive'ini kullanır (bkz. `blocks.ts` P2-D.1 notu);
   * bu testin AMACI o primitive'in fail-closed davranışını (A/B/D/E'de
   * ZATEN kanıtlı) Blocks için TEKRAR kanıtlamak DEĞİLDİR (Section 11: "do
   * not reopen P2-A generically") — yalnızca DB'den GERÇEKTEN çözülen bir
   * rolün (`resolveKeRoleForUser`), `blocks.core.ts` üzerinden doğru şekilde
   * `actingAs`/`createdBy` olarak AKTIĞINI (client'tan DEĞİL) kanıtlar —
   * (F)'nin governance için yaptığının Blocks karşılığı.
   */
  it("(G) B, DB-türetilmiş kendi rolü + kimliğiyle bir Block ve sürümünü oluşturabilir (createdBy=B, actingAs client'tan DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const roleForB = await resolveKeRoleForUser(userB);
    expect(roleForB).not.toBeNull();

    const created = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: userB,
      domainOwnerId: userB,
      actingAs: roleForB!,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdBlockIds.push(created.value.id);

    const version = await createBlockVersionCore({
      blockId: created.value.id,
      version: "1.0.0",
      body: { text: "authz (G)" },
      createdBy: userB,
      actingAs: roleForB!,
    });
    expect(version.createdBy).toBe(userB);
  });

  /**
   * (H) — P2-E.1. `concepts.ts`nin TÜM altı kalan operasyonu (P2-E yalnızca
   * `merge`i kapatmıştı) artık `requireKeRole()` kullanır. Aynı gerekçeyle
   * (G) — `requireKeRole()`ün fail-closed davranışını TEKRAR kanıtlamaz
   * (Section 11), yalnızca DB'den GERÇEKTEN çözülen bir rolün `concepts.
   * core.ts` üzerinden doğru şekilde `actingAs`/`actor` olarak AKTIĞINI
   * (client'tan DEĞİL) kanıtlar — create (`actingAs`) + rename (`actor`)
   * ikisi birden, iki farklı kimlik-parametre biçimini kapsayacak şekilde.
   */
  it("(H) B, DB-türetilmiş kendi rolü + kimliğiyle bir Concept oluşturabilir VE yeniden adlandırabilir (actingAs/actor client'tan DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const roleForB = await resolveKeRoleForUser(userB);
    expect(roleForB).not.toBeNull();

    const created = await createConceptCore({
      canonicalName: `authz (H) ${userB}`,
      shortDefinition: "test",
      subject: "matematik",
      unitOwnerId: userB,
      domainOwnerId: userB,
      actingAs: roleForB!,
    });
    createdConceptIds.push(created.id);
    expect(created.lifecycleStatus).toBe("draft");

    const renamed = await renameConceptCore({
      conceptId: created.id,
      newCanonicalName: `authz (H) yeniden adlandırıldı ${userB}`,
      actor: userB,
      reason: "authz (H)",
    });
    expect(renamed.canonicalName).toBe(`authz (H) yeniden adlandırıldı ${userB}`);
    const events = await db
      .select({ actor: conceptLifecycleEvent.actor })
      .from(conceptLifecycleEvent)
      .where(eq(conceptLifecycleEvent.conceptId, created.id));
    expect(events).toHaveLength(1);
    expect(events[0]?.actor).toBe(userB);
  });

  /**
   * (I) — P2-Q (final backend sweep). `facts.ts`nin `createFactNode`/
   * `createFactNodeVersion`i ÖNCEDEN (P2-P'nin bulup kapsamı dışında
   * bıraktığı B-1 boşluğu) `requireAuthenticatedUser()` + client-facing
   * `actingAs` kullanıyordu; final sweep'te `blocks.ts`/`concepts.ts` ile
   * AYNI `requireKeRole()` desenine geçirildi. (G)/(H) ile AYNI gerekçeyle
   * — `requireKeRole()`ün fail-closed davranışını TEKRAR kanıtlamaz
   * (Section 11), yalnızca DB'den GERÇEKTEN çözülen bir rolün `facts.
   * core.ts` üzerinden doğru şekilde `actingAs` olarak AKTIĞINI (client'tan
   * DEĞİL) kanıtlar.
   */
  it("(I) B, DB-türetilmiş kendi rolüyle bir FactNode ve sürümünü oluşturabilir (actingAs client'tan DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const roleForB = await resolveKeRoleForUser(userB);
    expect(roleForB).not.toBeNull();

    const conceptId = crypto.randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: userB,
      domainOwnerId: userB,
      canonicalName: `authz (I) ${userB}`,
      shortDefinition: "test",
      subject: "matematik",
      lifecycleStatus: "draft",
    });

    const created = await createFactNodeCore({
      conceptId,
      volatilityTier: "stable",
      unitOwnerId: userB,
      domainOwnerId: userB,
      actingAs: roleForB!,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdFactNodeIds.push(created.value.id);

    const version = await createFactNodeVersionCore({
      factNodeId: created.value.id,
      version: "1.0.0",
      canonicalValue: "authz (I) olgu",
      actingAs: roleForB!,
    });
    expect(version.canonicalValue).toBe("authz (I) olgu");
  });

  /**
   * (J) — P2-Q (final backend sweep). `edges.ts`nin `proposeEdge`i ÖNCEDEN
   * (facts.ts'in P2-P'de bulduğu boşlukla AYNI kalıp, sweep'te AYRICA
   * burada da tespit edildi) `requireAuthenticatedUser()` + client-facing
   * `actingAs` kullanıyordu; final sweep'te `blocks.ts` ile AYNI
   * `requireKeRole()` desenine geçirildi. (G)/(H)/(I) ile AYNI gerekçeyle
   * yalnızca DB'den GERÇEKTEN çözülen bir rolün `edges.core.ts` üzerinden
   * doğru şekilde `actingAs` olarak AKTIĞINI kanıtlar (`fromId`/`toId`
   * polimorfik/FK'sız olduğundan gerçek Block/Concept fixture'ı gerekmez).
   */
  it("(J) B, DB-türetilmiş kendi rolüyle bir edge önerebilir (actingAs client'tan DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const roleForB = await resolveKeRoleForUser(userB);
    expect(roleForB).not.toBeNull();

    const result = await proposeEdgeCore({
      fromId: crypto.randomUUID(),
      toId: crypto.randomUUID(),
      edgeType: "relatedTo",
      taxonomyTier: "core",
      actingAs: roleForB!,
    });
    expect(result.ok).toBe(true);
    if (result.ok) createdEdgeIds.push(result.edge.id);
  });

  /**
   * (K) — P2-Q (final backend sweep). `pages.ts`nin `composePage`i ÖNCEDEN
   * AYNI boşluğu taşıyordu; final sweep'te `blocks.ts` ile AYNI
   * `requireKeRole()` desenine geçirildi. (G)/(H)/(I)/(J) ile AYNI
   * gerekçeyle yalnızca DB'den GERÇEKTEN çözülen bir rolün `pages.core.ts`
   * üzerinden doğru şekilde `actingAs` olarak AKTIĞINI kanıtlar.
   */
  it("(K) B, DB-türetilmiş kendi rolüyle bir Page oluşturabilir (actingAs client'tan DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("authz — DB yok");
    const roleForB = await resolveKeRoleForUser(userB);
    expect(roleForB).not.toBeNull();

    const created = await composePageCore({
      scope: "KPSS/tr-TR",
      unitOwnerId: userB,
      domainOwnerId: userB,
      actingAs: roleForB!,
    });
    createdPageIds.push(created.id);
    expect(created.scope).toBe("KPSS/tr-TR");
  });
});
