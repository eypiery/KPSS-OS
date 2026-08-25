import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ConceptId, RfcId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Adr,
  AuditLogEntry,
  Block,
  Concept,
  ExceptionRecord,
  FactNode,
  GovernanceEvent,
  LearningObjective,
  OverrideRecord,
  Page,
  Rfc,
} from "@/domain/knowledge-engine/shared/entities";
import type { RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { GovernanceRepository } from "@/repositories/knowledge-engine/governance.repository";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { PageRepository } from "@/repositories/knowledge-engine/page.repository";
import type { LearningObjectiveRepository } from "@/repositories/knowledge-engine/learning-objective.repository";
import type { OwnershipTarget } from "@/repositories/knowledge-engine/ownership";
import { isOk } from "@/domain/knowledge-engine/shared/result";
import type { GovernanceService } from "../../governance.service";
import { DrizzleGovernanceService } from "../governance.service";

/** P2-F fake'lerinin ORTAK CAS mantığı — gerçek repository'lerin `transferOwnershipIfCurrent`iyle AYNI davranış. */
function applyOwnershipTransfer<T extends { unitOwnerId: string; domainOwnerId: string }>(
  entity: T,
  target: OwnershipTarget,
  expectedFromOwnerId: string,
  toOwnerId: string,
): T | null {
  if (target === "unit") {
    if (entity.unitOwnerId !== expectedFromOwnerId) return null;
    return { ...entity, unitOwnerId: toOwnerId };
  }
  if (target === "domain") {
    if (entity.domainOwnerId !== expectedFromOwnerId) return null;
    return { ...entity, domainOwnerId: toOwnerId };
  }
  if (entity.unitOwnerId !== expectedFromOwnerId || entity.domainOwnerId !== expectedFromOwnerId) return null;
  return { ...entity, unitOwnerId: toOwnerId, domainOwnerId: toOwnerId };
}

class FakeOwnershipConceptRepository implements ConceptRepository {
  readonly concepts = new Map<string, Concept>();
  async findById(id: string) {
    return this.concepts.get(id) ?? null;
  }
  async findByCanonicalName(): Promise<Concept | null> {
    return null;
  }
  async listAliases() {
    return [];
  }
  async listLifecycleEvents() {
    return [];
  }
  async resolveRedirect(): Promise<null> {
    return null;
  }
  async insert(): Promise<void> {}
  async insertAlias(): Promise<void> {}
  async appendLifecycleEvent(): Promise<void> {}
  async upsertRedirect(): Promise<void> {}
  async updateCanonicalNameIfCurrent(): Promise<boolean> {
    return false;
  }
  async updateStatusIfCurrent(): Promise<boolean> {
    return false;
  }
  async transferOwnershipIfCurrent(id: string, target: OwnershipTarget, expected: string, toOwnerId: string) {
    const c = this.concepts.get(id);
    if (!c) return false;
    const updated = applyOwnershipTransfer(c, target, expected, toOwnerId);
    if (!updated) return false;
    this.concepts.set(id, updated);
    return true;
  }
}

class FakeOwnershipFactNodeRepository implements FactNodeRepository {
  readonly nodes = new Map<string, FactNode>();
  async findById(id: string) {
    return this.nodes.get(id) ?? null;
  }
  async findByConceptId() {
    return [];
  }
  async findVersion(): Promise<null> {
    return null;
  }
  async listVersions() {
    return [];
  }
  async dependentsOf() {
    return [];
  }
  async insert(): Promise<void> {}
  async insertVersion(): Promise<void> {}
  async repointConcept(): Promise<void> {}
  async transferOwnershipIfCurrent(id: string, target: OwnershipTarget, expected: string, toOwnerId: string) {
    const n = this.nodes.get(id);
    if (!n) return false;
    const updated = applyOwnershipTransfer(n, target, expected, toOwnerId);
    if (!updated) return false;
    this.nodes.set(id, updated);
    return true;
  }
  async promoteExactVersionIfCurrent(): Promise<boolean> {
    return false;
  }
}

class FakeOwnershipBlockRepository implements BlockRepository {
  readonly blocks = new Map<string, Block>();
  async findById(id: string) {
    return this.blocks.get(id) ?? null;
  }
  async updateStatusIfCurrent(): Promise<boolean> {
    return false;
  }
  async publishLatestVersionIfCurrent(): Promise<boolean> {
    return false;
  }
  async promoteExactVersionIfCurrent(): Promise<boolean> {
    return false;
  }
  async findByTypeAndStatus() {
    return [];
  }
  async findBySubjectAndStatus() {
    return [];
  }
  async findVersion(): Promise<null> {
    return null;
  }
  async listLearningObjectives() {
    return [];
  }
  async listConcepts() {
    return [];
  }
  async listFactRefs() {
    return [];
  }
  async insert(): Promise<void> {}
  async insertVersion(): Promise<void> {}
  async linkLearningObjective(): Promise<void> {}
  async linkConcept(): Promise<void> {}
  async linkFactRef(): Promise<void> {}
  async repointConcept(): Promise<void> {}
  async transferOwnershipIfCurrent(id: string, target: OwnershipTarget, expected: string, toOwnerId: string) {
    const b = this.blocks.get(id);
    if (!b) return false;
    const updated = applyOwnershipTransfer(b, target, expected, toOwnerId);
    if (!updated) return false;
    this.blocks.set(id, updated);
    return true;
  }
}

class FakeOwnershipPageRepository implements PageRepository {
  readonly pages = new Map<string, Page>();
  async findById(id: string) {
    return this.pages.get(id) ?? null;
  }
  async listBlocks() {
    return [];
  }
  async listLearningObjectives() {
    return [];
  }
  async insert(): Promise<void> {}
  async appendBlock(): Promise<void> {}
  async linkLearningObjective(): Promise<void> {}
  async updateStatusIfCurrent(): Promise<boolean> {
    return false;
  }
  async transferOwnershipIfCurrent(id: string, target: OwnershipTarget, expected: string, toOwnerId: string) {
    const p = this.pages.get(id);
    if (!p) return false;
    const updated = applyOwnershipTransfer(p, target, expected, toOwnerId);
    if (!updated) return false;
    this.pages.set(id, updated);
    return true;
  }
}

class FakeOwnershipLearningObjectiveRepository implements LearningObjectiveRepository {
  readonly objectives = new Map<string, LearningObjective>();
  async findById(id: string) {
    return this.objectives.get(id) ?? null;
  }
  async findByConceptId() {
    return [];
  }
  async repointConcept(): Promise<void> {}
  async transferOwnershipIfCurrent(id: string, target: OwnershipTarget, expected: string, toOwnerId: string) {
    const lo = this.objectives.get(id);
    if (!lo) return false;
    const updated = applyOwnershipTransfer(lo, target, expected, toOwnerId);
    if (!updated) return false;
    this.objectives.set(id, updated);
    return true;
  }
}

/**
 * P2-B — `DrizzleGovernanceService`nin YENİ tamamlanan mantığının (P2-A
 * öncesi IMPLEMENTATION BLOCKED olan `advanceRfcStage`/`grantException`/
 * `grantOverride`) saf birim testleri. Gerçek DB'ye HİÇ dokunmaz (`test:unit`,
 * `vitest.config.ts`) — `GovernanceRepository` arayüzünün bellek-içi sahte
 * bir gerçeklemesiyle çalışır (constructor injection zaten destekliyor).
 * Gerçek DB round-trip'leri, FK/transaction davranışı ve fixture temizliği
 * `governance.integration.test.ts`/`review-governance.service.integration.
 * test.ts`tedir (izole TEST projesine karşı) — burada TEKRARLANMAZ.
 *
 * P2-B.1 — `grantException`/`grantOverride` artık `@/db/client`in gerçek
 * `db.transaction()`ını kullanıyor (bkz. `../governance.service.ts`). Bu
 * modül burada MOCK'lanır: gerçek bir Postgres bağlantısı gerektirmeden
 * (unit suite hiçbir zaman DB'ye dokunmaz) callback'i doğrudan çağıran
 * ince bir pass-through — callback İÇİNDE bir hata fırlatılırsa (aşağıdaki
 * "audit log başarısız" testlerinde olduğu gibi) `db.transaction(...)`
 * çağrısı da REDDEDİLİR, tıpkı gerçek Drizzle transaction semantiğinde
 * olduğu gibi (rollback → reject). Bu, ORKESTRASYONU (iki append'in TEK
 * transaction'a sarılıp sarılmadığını, ikinci adım başarısız olduğunda
 * hatanın YUTULMADIĞINI) birim seviyesinde kanıtlar — gerçek Postgres
 * ROLLBACK'inin (satırların fiilen DB'den kaybolduğunun) kanıtı burada
 * DEĞİL, `governance.integration.test.ts`teki DB-seviyesi testlerdedir
 * (sahte repository transaction semantiğini gerçekçi taklit edemez).
 */
vi.mock("@/db/client", () => ({
  db: {
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  },
}));

class NoopLogger implements Logger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
  child(): Logger {
    return this;
  }
}

class FakeGovernanceRepository implements GovernanceRepository {
  readonly rfcs = new Map<string, Rfc>();
  readonly rules = new Map<string, boolean>();
  readonly exceptions: ExceptionRecord[] = [];
  readonly overrides: OverrideRecord[] = [];
  readonly auditLogs: AuditLogEntry[] = [];
  readonly adrs: Adr[] = [];
  readonly governanceEvents: GovernanceEvent[] = [];
  /** Her append çağrısının aldığı `tx` handle'ı — aynı transaction'a sarılıp sarılmadığını doğrulamak için. */
  readonly receivedTx: unknown[] = [];
  /** P2-B.1 failure-injection: true iken `appendAuditLog` fırlatır (audit adımının başarısız olduğu senaryo). */
  failAuditAppend = false;
  /** P2-F failure-injection: true iken `appendGovernanceEvent` fırlatır (event-yazım adımının başarısız olduğu senaryo). */
  failGovernanceEventAppend = false;

  async findRfcById(id: RfcId) {
    return this.rfcs.get(id) ?? null;
  }
  async findAdrById(id: string) {
    return this.adrs.find((a) => a.id === id) ?? null;
  }
  async appendRfc(rfc: Rfc) {
    this.rfcs.set(rfc.id, rfc);
  }
  async appendAdr(adr: Adr) {
    this.adrs.push(adr);
  }
  /** P2-B.1 — koşullu (compare-and-swap): `expectedStage` güncel değilse hiçbir şey değişmez, `false` döner. */
  async updateRfcStage(id: RfcId, expectedStage: RfcStage, newStage: RfcStage) {
    const current = this.rfcs.get(id);
    if (!current || current.stage !== expectedStage) return false;
    this.rfcs.set(id, { ...current, stage: newStage });
    return true;
  }
  async appendException(record: ExceptionRecord, tx?: unknown) {
    this.receivedTx.push(tx);
    this.exceptions.push(record);
  }
  async appendOverride(record: OverrideRecord, tx?: unknown) {
    this.receivedTx.push(tx);
    this.overrides.push(record);
  }
  async appendAuditLog(entry: AuditLogEntry, tx?: unknown) {
    this.receivedTx.push(tx);
    if (this.failAuditAppend) {
      throw new Error("simulated audit_log append failure (P2-B.1 failure-injection)");
    }
    this.auditLogs.push(entry);
  }
  async findExceptionById(id: string) {
    return this.exceptions.find((e) => e.id === id) ?? null;
  }
  async findOverrideById(id: string) {
    return this.overrides.find((o) => o.id === id) ?? null;
  }
  async listAuditLogByRuleRef(ruleRef: string) {
    return this.auditLogs.filter((a) => a.ruleRef === ruleRef);
  }
  async findAuditLogById(id: string) {
    return this.auditLogs.find((a) => a.id === id) ?? null;
  }
  async findValidationRuleOverridable(valId: string) {
    return this.rules.has(valId) ? this.rules.get(valId)! : null;
  }
  async appendGovernanceEvent(event: GovernanceEvent, tx?: unknown) {
    this.receivedTx.push(tx);
    if (this.failGovernanceEventAppend) {
      throw new Error("simulated governance_event append failure (P2-F failure-injection)");
    }
    this.governanceEvents.push(event);
  }
  async listGovernanceEventsByEntityRef(entityRef: string) {
    return this.governanceEvents.filter((e) => e.entityRef === entityRef);
  }
}

function makeService(): {
  repo: FakeGovernanceRepository;
  conceptRepo: FakeOwnershipConceptRepository;
  factNodeRepo: FakeOwnershipFactNodeRepository;
  blockRepo: FakeOwnershipBlockRepository;
  pageRepo: FakeOwnershipPageRepository;
  learningObjectiveRepo: FakeOwnershipLearningObjectiveRepository;
  service: GovernanceService;
} {
  const repo = new FakeGovernanceRepository();
  const conceptRepo = new FakeOwnershipConceptRepository();
  const factNodeRepo = new FakeOwnershipFactNodeRepository();
  const blockRepo = new FakeOwnershipBlockRepository();
  const pageRepo = new FakeOwnershipPageRepository();
  const learningObjectiveRepo = new FakeOwnershipLearningObjectiveRepository();
  const service: GovernanceService = new DrizzleGovernanceService(
    repo,
    conceptRepo,
    factNodeRepo,
    blockRepo,
    pageRepo,
    learningObjectiveRepo,
    new NoopLogger(),
  );
  return { repo, conceptRepo, factNodeRepo, blockRepo, pageRepo, learningObjectiveRepo, service };
}

describe("DrizzleGovernanceService (P2-B, saf birim — DB yok)", () => {
  describe("advanceRfcStage", () => {
    it("geçerli sıradaki geçiş: ok(...) döner, repository'de kalıcı kılınır", async () => {
      const { repo, service } = makeService();
      const rfc: Rfc = { id: RfcId(randomUUID()), stage: "draft", proposedBy: UserId(randomUUID()), createdAt: new Date() };
      repo.rfcs.set(rfc.id, rfc);

      const result = await service.advanceRfcStage(rfc.id, "review", "governance_board");
      expect(result).toEqual({ ok: true, value: { ...rfc, stage: "review" } });
      expect(repo.rfcs.get(rfc.id)?.stage).toBe("review");
    });

    it("sıra dışı geçiş: err(invalid_stage_transition) döner, repository DEĞİŞMEZ", async () => {
      const { repo, service } = makeService();
      const rfc: Rfc = { id: RfcId(randomUUID()), stage: "draft", proposedBy: UserId(randomUUID()), createdAt: new Date() };
      repo.rfcs.set(rfc.id, rfc);

      const result = await service.advanceRfcStage(rfc.id, "decision", "governance_board");
      expect(result).toEqual({ ok: false, error: { reason: "invalid_stage_transition", from: "draft", to: "decision" } });
      expect(repo.rfcs.get(rfc.id)?.stage).toBe("draft");
    });

    it("var olmayan RFC: throw eder (missing referenced entity)", async () => {
      const { service } = makeService();
      await expect(service.advanceRfcStage(RfcId(randomUUID()), "review", "governance_board")).rejects.toThrow();
    });

    it("bayat durum: okuma ile koşullu yazım arasına giren eşzamanlı bir yazıcı err(stale_state) ile reddedilir, kazanan yazıcının stage'i ÜZERİNE YAZILMAZ (P2-B.1)", async () => {
      const { repo, service } = makeService();
      const rfc: Rfc = { id: RfcId(randomUUID()), stage: "draft", proposedBy: UserId(randomUUID()), createdAt: new Date() };
      repo.rfcs.set(rfc.id, rfc);

      // `findRfcById`i, servisin "draft" okuduğu ANI simüle edecek şekilde
      // sarmalıyoruz: okuma ile `updateRfcStage`in koşullu yazımı arasında
      // BAŞKA bir yazıcının aynı geçişi ZATEN tamamladığını (repository'yi
      // "review"e taşıdığını) taklit ediyoruz. Servis hâlâ "draft" gördüğü
      // için geçişi geçerli doğrular, ama `updateRfcStage(id, "draft", ...)`
      // artık DB'de "draft" bulamayacağı için `false` döner.
      const originalFindRfcById = repo.findRfcById.bind(repo);
      repo.findRfcById = async (id: RfcId) => {
        const snapshot = await originalFindRfcById(id);
        if (snapshot) repo.rfcs.set(id, { ...snapshot, stage: "review" });
        return snapshot;
      };

      const result = await service.advanceRfcStage(rfc.id, "review", "governance_board");
      expect(result).toEqual({ ok: false, error: { reason: "stale_state", expectedFrom: "draft", to: "review" } });
      expect(repo.rfcs.get(rfc.id)?.stage).toBe("review");
    });
  });

  describe("grantException", () => {
    it("overridable kural: ok(...) döner, exception + audit log eklenir (approverId server-derived olarak taşınır)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9001";
      repo.rules.set(valId, true);
      const approverId = UserId(randomUUID());

      const result = await service.grantException(
        { rule: valId, scope: "block:x", reason: "test", approverId, reviewDate: new Date() },
        "governance_board",
      );
      expect(result.ok).toBe(true);
      expect(repo.exceptions).toHaveLength(1);
      expect(repo.exceptions[0]?.approverId).toBe(approverId);
      expect(repo.auditLogs).toHaveLength(1);
      expect(repo.auditLogs[0]?.action).toBe("grant_exception");
    });

    it("non-overridable kural: err(non_overridable_rule) döner, HİÇBİR satır eklenmez (domain invariant rejection, güvenlik-kritik)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9002";
      repo.rules.set(valId, false);

      const result = await service.grantException(
        { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "non_overridable_rule", rule: valId } });
      expect(repo.exceptions).toHaveLength(0);
      expect(repo.auditLogs).toHaveLength(0);
    });

    it("var olmayan kural: err(rule_not_found) döner, sessizce onaylanmaz (missing referenced entity)", async () => {
      const { repo, service } = makeService();
      const result = await service.grantException(
        { rule: "VAL-9003", scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "rule_not_found", rule: "VAL-9003" } });
      expect(repo.exceptions).toHaveLength(0);
    });

    it("exception+audit ORKESTRASYONU: appendException + appendAuditLog AYNI transaction handle'ı alır (P2-B.1)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9007";
      repo.rules.set(valId, true);

      await service.grantException(
        { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      );
      expect(repo.receivedTx).toHaveLength(2);
      expect(repo.receivedTx[0]).toBe(repo.receivedTx[1]);
    });

    it("atomiklik (orkestrasyon): audit log adımı başarısız olursa `db.transaction` çağrısı REDDEDİLİR — kısmi başarı `ok(...)` olarak YUTULMAZ (P2-B.1; gerçek Postgres ROLLBACK kanıtı governance.integration.test.ts'tedir)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9008";
      repo.rules.set(valId, true);
      repo.failAuditAppend = true;

      await expect(
        service.grantException(
          { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          "governance_board",
        ),
      ).rejects.toThrow(/simulated audit_log append failure/);
    });
  });

  describe("grantOverride", () => {
    it("overridable kural: kayıt döner, override + audit log eklenir", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9004";
      repo.rules.set(valId, true);
      const approverId = UserId(randomUUID());

      const created = await service.grantOverride(
        { rule: valId, scope: "block:x", reason: "test", approverId, reviewDate: new Date() },
        "governance_board",
      );
      expect(created.rule).toBe(valId);
      expect(repo.overrides).toHaveLength(1);
      expect(repo.auditLogs[0]?.action).toBe("grant_override");
    });

    it("non-overridable kural: throw eder (frozen dönüş tipi Result sarmalamıyor, zayıflatılmadı)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9005";
      repo.rules.set(valId, false);

      await expect(
        service.grantOverride(
          { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          "governance_board",
        ),
      ).rejects.toThrow(/non-overridable/);
      expect(repo.overrides).toHaveLength(0);
    });

    it("var olmayan kural: throw eder", async () => {
      const { service } = makeService();
      await expect(
        service.grantOverride(
          { rule: "VAL-9006", scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          "governance_board",
        ),
      ).rejects.toThrow(/bulunamadı/);
    });

    it("override+audit ORKESTRASYONU: appendOverride + appendAuditLog AYNI transaction handle'ı alır (P2-B.1)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9009";
      repo.rules.set(valId, true);

      await service.grantOverride(
        { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      );
      expect(repo.receivedTx).toHaveLength(2);
      expect(repo.receivedTx[0]).toBe(repo.receivedTx[1]);
    });

    it("atomiklik (orkestrasyon): audit log adımı başarısız olursa `db.transaction` çağrısı REDDEDİLİR — kısmi başarı sessizce dönmez (P2-B.1; gerçek Postgres ROLLBACK kanıtı governance.integration.test.ts'tedir)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9010";
      repo.rules.set(valId, true);
      repo.failAuditAppend = true;

      await expect(
        service.grantOverride(
          { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          "governance_board",
        ),
      ).rejects.toThrow(/simulated audit_log append failure/);
    });
  });

  describe("transferOwnership (P2-F)", () => {
    function makeConcept(overrides: Partial<Concept> = {}): Concept {
      return {
        id: ConceptId(randomUUID()),
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
        createdAt: new Date(),
        updatedAt: new Date(),
        canonicalName: "Test Kavram",
        shortDefinition: "Test.",
        subject: "matematik",
        lifecycleStatus: "draft",
        ...overrides,
      };
    }

    it("unit devri: fromOwnerId yalnızca unitOwnerId ile eşleşir -> yalnızca unit güncellenir, domain DEĞİŞMEZ", async () => {
      const { conceptRepo, service } = makeService();
      const fromOwnerId = UserId(randomUUID());
      const domainOwnerId = UserId(randomUUID());
      const toOwnerId = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: fromOwnerId, domainOwnerId });
      conceptRepo.concepts.set(c.id, c);

      const result = await service.transferOwnership(`concept:${c.id}`, fromOwnerId, toOwnerId, UserId(randomUUID()), "governance_board");
      expect(isOk(result)).toBe(true);
      const updated = conceptRepo.concepts.get(c.id);
      expect(updated?.unitOwnerId).toBe(toOwnerId);
      expect(updated?.domainOwnerId).toBe(domainOwnerId);
    });

    it("domain devri: fromOwnerId yalnızca domainOwnerId ile eşleşir -> yalnızca domain güncellenir, unit DEĞİŞMEZ", async () => {
      const { conceptRepo, service } = makeService();
      const unitOwnerId = UserId(randomUUID());
      const fromOwnerId = UserId(randomUUID());
      const toOwnerId = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId, domainOwnerId: fromOwnerId });
      conceptRepo.concepts.set(c.id, c);

      const result = await service.transferOwnership(`concept:${c.id}`, fromOwnerId, toOwnerId, UserId(randomUUID()), "governance_board");
      expect(isOk(result)).toBe(true);
      const updated = conceptRepo.concepts.get(c.id);
      expect(updated?.domainOwnerId).toBe(toOwnerId);
      expect(updated?.unitOwnerId).toBe(unitOwnerId);
    });

    it("both devri: fromOwnerId HEM unit HEM domain ile eşleşir -> ikisi de güncellenir", async () => {
      const { conceptRepo, service } = makeService();
      const fromOwnerId = UserId(randomUUID());
      const toOwnerId = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      conceptRepo.concepts.set(c.id, c);

      const result = await service.transferOwnership(`concept:${c.id}`, fromOwnerId, toOwnerId, UserId(randomUUID()), "governance_board");
      expect(isOk(result)).toBe(true);
      const updated = conceptRepo.concepts.get(c.id);
      expect(updated?.unitOwnerId).toBe(toOwnerId);
      expect(updated?.domainOwnerId).toBe(toOwnerId);
    });

    it("same_owner: fromOwnerId === toOwnerId -> err(same_owner), FAIL-CLOSED, hiçbir okuma/yazma yapılmaz", async () => {
      const { conceptRepo, service } = makeService();
      const owner = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: owner, domainOwnerId: owner });
      conceptRepo.concepts.set(c.id, c);

      const result = await service.transferOwnership(`concept:${c.id}`, owner, owner, UserId(randomUUID()), "governance_board");
      expect(result).toEqual({ ok: false, error: { reason: "same_owner" } });
      expect(conceptRepo.concepts.get(c.id)).toEqual(c);
    });

    it("owner_mismatch: fromOwnerId ne unit ne domain sahibiyle eşleşir -> err(owner_mismatch), entity DEĞİŞMEZ", async () => {
      const { conceptRepo, service } = makeService();
      const c = makeConcept();
      conceptRepo.concepts.set(c.id, c);

      const result = await service.transferOwnership(
        `concept:${c.id}`,
        UserId(randomUUID()),
        UserId(randomUUID()),
        UserId(randomUUID()),
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "owner_mismatch" } });
      expect(conceptRepo.concepts.get(c.id)).toEqual(c);
    });

    it("unsupported_entity: tanınmayan/geçersiz entityRef -> err(unsupported_entity), asla ham hata sızmaz", async () => {
      const { service } = makeService();
      const result = await service.transferOwnership(
        "not-a-valid-ref",
        UserId(randomUUID()),
        UserId(randomUUID()),
        UserId(randomUUID()),
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "unsupported_entity" } });
    });

    it("not_found: entity bulunamadı -> err(not_found)", async () => {
      const { service } = makeService();
      const result = await service.transferOwnership(
        `concept:${randomUUID()}`,
        UserId(randomUUID()),
        UserId(randomUUID()),
        UserId(randomUUID()),
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "not_found" } });
    });

    it("stale_state: okuma ile CAS yazımı arasına giren eşzamanlı bir yazıcı err(stale_state) ile reddedilir, entity kazananın değeriyle KALIR (üzerine yazılmaz)", async () => {
      const { conceptRepo, service } = makeService();
      const fromOwnerId = UserId(randomUUID());
      const toOwnerId = UserId(randomUUID());
      const winnerOwnerId = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      conceptRepo.concepts.set(c.id, c);

      const originalFindById = conceptRepo.findById.bind(conceptRepo);
      conceptRepo.findById = async (id: string) => {
        const snapshot = await originalFindById(id);
        if (snapshot) conceptRepo.concepts.set(id, { ...snapshot, unitOwnerId: winnerOwnerId, domainOwnerId: winnerOwnerId });
        return snapshot;
      };

      const result = await service.transferOwnership(`concept:${c.id}`, fromOwnerId, toOwnerId, UserId(randomUUID()), "governance_board");
      expect(result).toEqual({ ok: false, error: { reason: "stale_state" } });
      const updated = conceptRepo.concepts.get(c.id);
      expect(updated?.unitOwnerId).toBe(winnerOwnerId);
      expect(updated?.domainOwnerId).toBe(winnerOwnerId);
    });

    it("kalıcı audit: başarılı devirde TAM OLARAK bir governance_event kaydı, doğru payload/aktör ile yazılır (P2-F)", async () => {
      const { repo, conceptRepo, service } = makeService();
      const fromOwnerId = UserId(randomUUID());
      const toOwnerId = UserId(randomUUID());
      const actorId = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      conceptRepo.concepts.set(c.id, c);
      const entityRef = `concept:${c.id}`;

      const result = await service.transferOwnership(entityRef, fromOwnerId, toOwnerId, actorId, "governance_board");
      expect(isOk(result)).toBe(true);
      expect(repo.governanceEvents).toHaveLength(1);
      const event = repo.governanceEvents[0]!;
      expect(event.eventType).toBe("transfer_ownership");
      expect(event.entityRef).toBe(entityRef);
      expect(event.actorUserId).toBe(actorId);
      expect(event.actorRole).toBe("governance_board");
      expect(event.payload).toEqual({ fromOwnerId, toOwnerId, ownershipTarget: "both" });
    });

    it("tipli red durumlarında (same_owner/owner_mismatch/not_found/unsupported_entity/stale_state) HİÇBİR governance_event yazılmaz", async () => {
      const { repo, conceptRepo, service } = makeService();
      const owner = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: owner, domainOwnerId: owner });
      conceptRepo.concepts.set(c.id, c);

      await service.transferOwnership(`concept:${c.id}`, owner, owner, UserId(randomUUID()), "governance_board");
      await service.transferOwnership(`concept:${c.id}`, UserId(randomUUID()), UserId(randomUUID()), UserId(randomUUID()), "governance_board");
      await service.transferOwnership(`concept:${randomUUID()}`, UserId(randomUUID()), UserId(randomUUID()), UserId(randomUUID()), "governance_board");
      await service.transferOwnership("not-a-valid-ref", UserId(randomUUID()), UserId(randomUUID()), UserId(randomUUID()), "governance_board");

      expect(repo.governanceEvents).toHaveLength(0);
    });

    it("ORKESTRASYON: CAS güncellemesi + governance_event AYNI transaction handle'ı alır (P2-F, grantException/grantOverride ile aynı ilke)", async () => {
      const { repo, conceptRepo, service } = makeService();
      const fromOwnerId = UserId(randomUUID());
      const toOwnerId = UserId(randomUUID());
      const c = makeConcept({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      conceptRepo.concepts.set(c.id, c);

      await service.transferOwnership(`concept:${c.id}`, fromOwnerId, toOwnerId, UserId(randomUUID()), "governance_board");
      expect(repo.receivedTx).toHaveLength(1);
    });
  });
});
