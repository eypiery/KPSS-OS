import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { BlockId, ConceptId, EdgeId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type {
  BlockConcept,
  BlockFactRef,
  BlockLearningObjective,
  Concept,
  ConceptAlias,
  ConceptLifecycleEvent,
  ConceptRedirect,
  Edge,
  FactNode,
  FactNodeVersion,
  GlossaryEntry,
  LearningObjective,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { GlossaryRepository } from "@/repositories/knowledge-engine/glossary.repository";
import type { LearningObjectiveRepository } from "@/repositories/knowledge-engine/learning-objective.repository";
import type { EdgeRepository } from "@/repositories/knowledge-engine/edge.repository";
import type { OwnershipTarget } from "@/repositories/knowledge-engine/ownership";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { DrizzleConceptLifecycleService } from "../concept.service";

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

/**
 * P2-E — `DrizzleConceptLifecycleService.merge`in saf birim testleri.
 * Gerçek DB'ye HİÇ dokunmaz (`test:unit`) — `governance.service.unit.
 * test.ts` ile AYNI teknik: `@/db/client`in `db.transaction()`ı ince bir
 * pass-through'a MOCK'lanır (callback İÇİNDE bir hata fırlatılırsa çağrı
 * da reddedilir — gerçek Drizzle rollback→reject semantiğini taklit eder),
 * tüm repository'ler bellek-içi sahte gerçeklemelerdir. Gerçek Postgres
 * ROLLBACK/SERIALIZABLE/eşzamanlılık kanıtı BURADA DEĞİL,
 * `concept.service.integration.test.ts`teki DB-seviyesi testlerdedir.
 */
vi.mock("@/db/client", () => ({
  db: {
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  },
}));

// W5-D1: merge now runs through `runKeAuthoringOp` (stream LOCK TABLE + fact INSERT via `db.execute`). These unit tests
// prove only the merge logic against in-memory fakes, so the fact producer is a pass-through (no-op recorder); the real
// fact emission is proven against PostgreSQL in `ke-fact-emission.graph.integration.test.ts`.
vi.mock("@/application/ke-authoring-facts", () => {
  const recorder = {
    touch: () => {},
    touchWhere: async () => {},
    touchWrittenInTx: () => {},
    carryValidationResults: () => {},
    prior: () => {},
    note: () => {},
    publish: () => {},
  };
  return {
    runKeAuthoringOp: async (
      spec: { retry?: <R>(attempt: () => Promise<R>) => Promise<R> },
      body: (r: typeof recorder) => Promise<unknown>,
    ) => (spec.retry ? spec.retry(() => body(recorder)) : body(recorder)),
    mapKeDeadlockToRetryable: <T>(attempt: () => Promise<T>) => attempt(),
  };
});

class NoopLogger implements Logger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
  child(): Logger {
    return this;
  }
}

class FakeConceptRepository implements ConceptRepository {
  readonly concepts = new Map<string, Concept>();
  readonly redirects = new Map<string, ConceptRedirect>();
  readonly lifecycleEvents: ConceptLifecycleEvent[] = [];
  readonly aliases: ConceptAlias[] = [];
  /** Failure-injection: true iken `updateStatusIfCurrent` her zaman `false` döner (CAS başarısız senaryosu). */
  forceStaleStatus = false;

  async findById(id: ConceptId) {
    return this.concepts.get(id) ?? null;
  }
  async findByCanonicalName(name: string) {
    return [...this.concepts.values()].find((c) => c.canonicalName === name) ?? null;
  }
  async listAliases(conceptId: ConceptId) {
    return this.aliases.filter((a) => a.conceptId === conceptId);
  }
  async listLifecycleEvents(conceptId: ConceptId) {
    return this.lifecycleEvents.filter((e) => e.conceptId === conceptId);
  }
  async resolveRedirect(conceptId: ConceptId) {
    return this.redirects.get(conceptId) ?? null;
  }
  async insert(concept: Concept) {
    this.concepts.set(concept.id, concept);
  }
  async insertAlias(alias: ConceptAlias) {
    this.aliases.push(alias);
  }
  async appendLifecycleEvent(event: ConceptLifecycleEvent) {
    this.lifecycleEvents.push(event);
  }
  async upsertRedirect(redirect: ConceptRedirect) {
    this.redirects.set(redirect.fromConceptId, redirect);
  }
  async updateCanonicalNameIfCurrent(id: ConceptId, expected: string, next: string) {
    const c = this.concepts.get(id);
    if (!c || c.canonicalName !== expected) return false;
    this.concepts.set(id, { ...c, canonicalName: next });
    return true;
  }
  async updateStatusIfCurrent(id: ConceptId, expectedStatus: KeStatus, newStatus: KeStatus) {
    if (this.forceStaleStatus) return false;
    const c = this.concepts.get(id);
    if (!c || c.lifecycleStatus !== expectedStatus) return false;
    this.concepts.set(id, { ...c, lifecycleStatus: newStatus });
    return true;
  }
  async transferOwnershipIfCurrent(id: ConceptId, target: OwnershipTarget, expectedFromOwnerId: string, toOwnerId: string) {
    const c = this.concepts.get(id);
    if (!c) return false;
    const updated = applyOwnershipTransfer(c, target, expectedFromOwnerId, toOwnerId);
    if (!updated) return false;
    this.concepts.set(id, updated);
    return true;
  }
}

class FakeFactNodeRepository implements FactNodeRepository {
  readonly nodes = new Map<string, FactNode>();
  repointCalls: { losing: ConceptId; winning: ConceptId }[] = [];

  async findById(id: FactNodeId) {
    return this.nodes.get(id) ?? null;
  }
  async findByConceptId(conceptId: ConceptId) {
    return [...this.nodes.values()].filter((n) => n.conceptId === conceptId);
  }
  async findVersion(): Promise<FactNodeVersion | null> {
    return null;
  }
  async listVersions(): Promise<readonly FactNodeVersion[]> {
    return [];
  }
  async dependentsOf(): Promise<readonly BlockId[]> {
    return [];
  }
  async insert(entity: FactNode) {
    this.nodes.set(entity.id, entity);
  }
  async insertVersion(): Promise<void> {}
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId) {
    this.repointCalls.push({ losing: losingConceptId, winning: winningConceptId });
    for (const [id, node] of this.nodes) {
      if (node.conceptId === losingConceptId) this.nodes.set(id, { ...node, conceptId: winningConceptId });
    }
  }
  async transferOwnershipIfCurrent(id: FactNodeId, target: OwnershipTarget, expectedFromOwnerId: string, toOwnerId: string) {
    const n = this.nodes.get(id);
    if (!n) return false;
    const updated = applyOwnershipTransfer(n, target, expectedFromOwnerId, toOwnerId);
    if (!updated) return false;
    this.nodes.set(id, updated);
    return true;
  }
  async promoteExactVersionIfCurrent(): Promise<boolean> {
    return true;
  }
}

/** `block_concept` bileşik PK (block_id, concept_id) semantiğini gerçekçi taklit eder — dedup denetimi için. */
class FakeBlockRepository implements BlockRepository {
  /** `blockId -> conceptId` çiftleri kümesi (`"${blockId}::${conceptId}"`). */
  readonly blockConceptPairs = new Set<string>();
  repointCalls: { losing: ConceptId; winning: ConceptId }[] = [];
  throwOnRepoint: Error | null = null;

  async findById(): Promise<null> {
    return null;
  }
  async updateStatusIfCurrent(): Promise<boolean> {
    return true;
  }
  async publishLatestVersionIfCurrent(): Promise<boolean> {
    return true;
  }
  async promoteExactVersionIfCurrent(): Promise<boolean> {
    return true;
  }
  async findByTypeAndStatus() {
    return [];
  }
  async findBySubjectAndStatus() {
    return [];
  }
  async findVersion() {
    return null;
  }
  async listLearningObjectives(): Promise<readonly BlockLearningObjective[]> {
    return [];
  }
  async listConcepts(id: BlockId): Promise<readonly BlockConcept[]> {
    const out: BlockConcept[] = [];
    for (const pair of this.blockConceptPairs) {
      const [blockId, conceptId] = pair.split("::");
      if (blockId === id) out.push({ blockId: BlockId(blockId!), conceptId: ConceptId(conceptId!) });
    }
    return out;
  }
  async listFactRefs(): Promise<readonly BlockFactRef[]> {
    return [];
  }
  async insert(): Promise<void> {}
  async insertVersion(): Promise<void> {}
  async linkLearningObjective(): Promise<void> {}
  async linkConcept(link: BlockConcept) {
    this.blockConceptPairs.add(`${link.blockId}::${link.conceptId}`);
  }
  async linkFactRef(): Promise<void> {}
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId) {
    this.repointCalls.push({ losing: losingConceptId, winning: winningConceptId });
    if (this.throwOnRepoint) throw this.throwOnRepoint;
    const loserPairs = [...this.blockConceptPairs].filter((p) => p.endsWith(`::${losingConceptId}`));
    for (const pair of loserPairs) {
      const blockId = pair.split("::")[0]!;
      const winnerAlreadyHas = this.blockConceptPairs.has(`${blockId}::${winningConceptId}`);
      this.blockConceptPairs.delete(pair);
      if (!winnerAlreadyHas) {
        this.blockConceptPairs.add(`${blockId}::${winningConceptId}`);
      }
      // winnerAlreadyHas === true ⇒ dedup: kaybedenin satırı silinir, kazananınki zaten var, mükerrer YOK.
    }
  }
  async transferOwnershipIfCurrent(): Promise<boolean> {
    return true;
  }
}

class FakeGlossaryRepository implements GlossaryRepository {
  readonly entries = new Map<string, GlossaryEntry>();
  repointCalls: { losing: ConceptId; winning: ConceptId }[] = [];

  async resolve(): Promise<GlossaryEntry | null> {
    return null;
  }
  async listByConceptId(conceptId: ConceptId) {
    return [...this.entries.values()].filter((e) => e.conceptRef === conceptId);
  }
  async insert(entry: GlossaryEntry) {
    this.entries.set(entry.id, entry);
  }
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId) {
    this.repointCalls.push({ losing: losingConceptId, winning: winningConceptId });
    for (const [id, entry] of this.entries) {
      if (entry.conceptRef === losingConceptId) this.entries.set(id, { ...entry, conceptRef: winningConceptId });
    }
  }
}

class FakeLearningObjectiveRepository implements LearningObjectiveRepository {
  readonly objectives = new Map<string, LearningObjective>();
  repointCalls: { losing: ConceptId; winning: ConceptId }[] = [];

  async findById(id: string) {
    return this.objectives.get(id) ?? null;
  }
  async findByConceptId(conceptId: ConceptId) {
    return [...this.objectives.values()].filter((lo) => lo.conceptId === conceptId);
  }
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId) {
    this.repointCalls.push({ losing: losingConceptId, winning: winningConceptId });
    for (const [id, lo] of this.objectives) {
      if (lo.conceptId === losingConceptId) this.objectives.set(id, { ...lo, conceptId: winningConceptId });
    }
  }
  async transferOwnershipIfCurrent(id: string, target: OwnershipTarget, expectedFromOwnerId: string, toOwnerId: string) {
    const lo = this.objectives.get(id);
    if (!lo) return false;
    const updated = applyOwnershipTransfer(lo, target, expectedFromOwnerId, toOwnerId);
    if (!updated) return false;
    this.objectives.set(id, updated);
    return true;
  }
}

/** `edge` tekillik kısıtı `(from_id, to_id, edge_type)` semantiğini gerçekçi taklit eder — dedup denetimi için. */
class FakeEdgeRepository implements EdgeRepository {
  readonly edges: Edge[] = [];
  repointCalls: { losing: ConceptId; winning: ConceptId }[] = [];

  async findById(id: string) {
    return this.edges.find((e) => e.id === id) ?? null;
  }
  async outgoing(fromId: string, edgeType?: string) {
    return this.edges.filter((e) => e.fromId === fromId && (!edgeType || e.edgeType === edgeType));
  }
  async incoming(toId: string, edgeType?: string) {
    return this.edges.filter((e) => e.toId === toId && (!edgeType || e.edgeType === edgeType));
  }
  async insert(edge: Edge) {
    this.edges.push(edge);
  }
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId) {
    this.repointCalls.push({ losing: losingConceptId, winning: winningConceptId });

    // Outgoing (from_id = losing) — winner'ın zaten sahip olduğu (to_id, edge_type) ile çakışanlar silinir.
    const winnerOutgoingKeys = new Set(
      this.edges.filter((e) => e.fromId === winningConceptId).map((e) => `${e.toId}::${e.edgeType}`),
    );
    for (let i = this.edges.length - 1; i >= 0; i--) {
      const e = this.edges[i]!;
      if (e.fromId !== losingConceptId) continue;
      if (winnerOutgoingKeys.has(`${e.toId}::${e.edgeType}`)) {
        this.edges.splice(i, 1);
      } else {
        this.edges[i] = { ...e, fromId: winningConceptId };
      }
    }

    // Incoming (to_id = losing) — winner'ın zaten sahip olduğu (from_id, edge_type) ile çakışanlar silinir.
    const winnerIncomingKeys = new Set(
      this.edges.filter((e) => e.toId === winningConceptId).map((e) => `${e.fromId}::${e.edgeType}`),
    );
    for (let i = this.edges.length - 1; i >= 0; i--) {
      const e = this.edges[i]!;
      if (e.toId !== losingConceptId) continue;
      if (winnerIncomingKeys.has(`${e.fromId}::${e.edgeType}`)) {
        this.edges.splice(i, 1);
      } else {
        this.edges[i] = { ...e, toId: winningConceptId };
      }
    }
  }
}

function makeConcept(overrides: Partial<Concept> = {}): Concept {
  const now = new Date();
  return {
    id: ConceptId(randomUUID()),
    canonicalName: `Kavram ${randomUUID()}`,
    shortDefinition: "Test.",
    subject: "matematik",
    lifecycleStatus: "draft",
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeHarness() {
  const conceptRepo = new FakeConceptRepository();
  const factNodeRepo = new FakeFactNodeRepository();
  const blockRepo = new FakeBlockRepository();
  const glossaryRepo = new FakeGlossaryRepository();
  const learningObjectiveRepo = new FakeLearningObjectiveRepository();
  const edgeRepo = new FakeEdgeRepository();
  const service = new DrizzleConceptLifecycleService(
    conceptRepo,
    factNodeRepo,
    blockRepo,
    glossaryRepo,
    learningObjectiveRepo,
    edgeRepo,
    new NoopLogger(),
  );
  return { conceptRepo, factNodeRepo, blockRepo, glossaryRepo, learningObjectiveRepo, edgeRepo, service };
}

describe("DrizzleConceptLifecycleService.merge (P2-E, saf birim)", () => {
  it("1) başarılı, çakışmasız merge: kaybeden deprecated olur, redirect yaratılır, merge event kaydedilir, TÜM repoint metotları (edge dahil) çağrılır", async () => {
    const { conceptRepo, factNodeRepo, blockRepo, glossaryRepo, learningObjectiveRepo, edgeRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    const actor = UserId(randomUUID());

    const result = await service.merge(loser.id, winner.id, actor, "test");
    expect(isOk(result)).toBe(true);

    expect(conceptRepo.concepts.get(loser.id)?.lifecycleStatus).toBe("deprecated");
    expect(conceptRepo.redirects.get(loser.id)?.toConceptId).toBe(winner.id);
    const events = conceptRepo.lifecycleEvents.filter((e) => e.conceptId === loser.id);
    expect(events.map((e) => e.op)).toEqual(["merge"]);
    expect(events[0]?.payload).toEqual({ winningConceptId: winner.id });

    expect(factNodeRepo.repointCalls).toEqual([{ losing: loser.id, winning: winner.id }]);
    expect(blockRepo.repointCalls).toEqual([{ losing: loser.id, winning: winner.id }]);
    expect(glossaryRepo.repointCalls).toEqual([{ losing: loser.id, winning: winner.id }]);
    expect(learningObjectiveRepo.repointCalls).toEqual([{ losing: loser.id, winning: winner.id }]);
    expect(edgeRepo.repointCalls).toEqual([{ losing: loser.id, winning: winner.id }]);
  });

  it("2) losing bulunamaz: not_found (which=losing), hiçbir yan etki YOK", async () => {
    const { conceptRepo, factNodeRepo, service } = makeHarness();
    const winner = makeConcept();
    conceptRepo.concepts.set(winner.id, winner);
    const missingLoser = ConceptId(randomUUID());

    const result = await service.merge(missingLoser, winner.id, UserId(randomUUID()), "test");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "not_found", which: "losing" });
    expect(factNodeRepo.repointCalls).toEqual([]);
  });

  it("3) winning bulunamaz: not_found (which=winning), hiçbir yan etki YOK", async () => {
    const { conceptRepo, factNodeRepo, service } = makeHarness();
    const loser = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    const missingWinner = ConceptId(randomUUID());

    const result = await service.merge(loser.id, missingWinner, UserId(randomUUID()), "test");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "not_found", which: "winning" });
    expect(factNodeRepo.repointCalls).toEqual([]);
  });

  it("4) loser === winner: same_concept, DB'ye hiç okuma yapılmadan reddedilir", async () => {
    const { conceptRepo, service } = makeHarness();
    const c = makeConcept();
    conceptRepo.concepts.set(c.id, c);

    const result = await service.merge(c.id, c.id, UserId(randomUUID()), "test");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "same_concept" });
  });

  it("5) invalid_lifecycle: kaybeden VEYA kazanan 'archived' (terminal durum) ise reddedilir", async () => {
    const { conceptRepo, service } = makeHarness();
    const archivedLoser = makeConcept({ lifecycleStatus: "archived" });
    const winner = makeConcept();
    conceptRepo.concepts.set(archivedLoser.id, archivedLoser);
    conceptRepo.concepts.set(winner.id, winner);

    const result1 = await service.merge(archivedLoser.id, winner.id, UserId(randomUUID()), "test");
    expect(isErr(result1)).toBe(true);
    if (isErr(result1)) expect(result1.error).toEqual({ reason: "invalid_lifecycle", conceptId: archivedLoser.id, status: "archived" });

    const loser2 = makeConcept();
    const archivedWinner = makeConcept({ lifecycleStatus: "archived" });
    conceptRepo.concepts.set(loser2.id, loser2);
    conceptRepo.concepts.set(archivedWinner.id, archivedWinner);
    const result2 = await service.merge(loser2.id, archivedWinner.id, UserId(randomUUID()), "test");
    expect(isErr(result2)).toBe(true);
    if (isErr(result2)) {
      expect(result2.error).toEqual({ reason: "invalid_lifecycle", conceptId: archivedWinner.id, status: "archived" });
    }
  });

  it("6) contradicts_conflict: kaybeden/kazanan arasında DOĞRUDAN bir contradicts kenarı varsa (her iki yön) reddedilir, hiçbir repoint çağrılmaz", async () => {
    const { conceptRepo, edgeRepo, factNodeRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    edgeRepo.edges.push({ id: EdgeId(randomUUID()), fromId: loser.id, toId: winner.id, edgeType: "contradicts", taxonomyTier: "core" });

    const result = await service.merge(loser.id, winner.id, UserId(randomUUID()), "test");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "contradicts_conflict" });
    expect(factNodeRepo.repointCalls).toEqual([]);
    expect(conceptRepo.concepts.get(loser.id)?.lifecycleStatus).toBe("draft");

    // Ters yön (winner -> loser) de aynı şekilde yakalanır.
    const loser2 = makeConcept();
    const winner2 = makeConcept();
    conceptRepo.concepts.set(loser2.id, loser2);
    conceptRepo.concepts.set(winner2.id, winner2);
    edgeRepo.edges.push({ id: EdgeId(randomUUID()), fromId: winner2.id, toId: loser2.id, edgeType: "contradicts", taxonomyTier: "core" });
    const result2 = await service.merge(loser2.id, winner2.id, UserId(randomUUID()), "test");
    expect(isErr(result2)).toBe(true);
    if (isErr(result2)) expect(result2.error).toEqual({ reason: "contradicts_conflict" });
  });

  it("7) stale_state: CAS (updateStatusIfCurrent) başarısız olursa reddedilir, hiçbir repoint çağrılmaz", async () => {
    const { conceptRepo, factNodeRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    conceptRepo.forceStaleStatus = true;

    const result = await service.merge(loser.id, winner.id, UserId(randomUUID()), "test");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "stale_state" });
    expect(factNodeRepo.repointCalls).toEqual([]);
  });

  it("8) redirect_conflict: kaybeden ZATEN başka bir hedefe redirect ediyorsa reddedilir; kaybeden ZATEN kazanana redirect ediyorsa (idempotent) İZİN VERİLİR", async () => {
    const { conceptRepo, factNodeRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    const thirdParty = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    conceptRepo.concepts.set(thirdParty.id, thirdParty);
    conceptRepo.redirects.set(loser.id, { fromConceptId: loser.id, toConceptId: thirdParty.id });

    const conflicting = await service.merge(loser.id, winner.id, UserId(randomUUID()), "test");
    expect(isErr(conflicting)).toBe(true);
    if (isErr(conflicting)) expect(conflicting.error).toEqual({ reason: "redirect_conflict" });
    expect(factNodeRepo.repointCalls).toEqual([]);

    // İdempotent durum: kaybeden zaten TAM OLARAK kazanana redirect ediyor — çakışma DEĞİL.
    const loser2 = makeConcept();
    const winner2 = makeConcept();
    conceptRepo.concepts.set(loser2.id, loser2);
    conceptRepo.concepts.set(winner2.id, winner2);
    conceptRepo.redirects.set(loser2.id, { fromConceptId: loser2.id, toConceptId: winner2.id });
    const idempotent = await service.merge(loser2.id, winner2.id, UserId(randomUUID()), "test");
    expect(isOk(idempotent)).toBe(true);
  });

  it("9) mükerrer bağımlı referans: kazanan ZATEN aynı bloğa bağlıysa, kaybedenin satırı SİLİNİR (mükerrer bırakılmaz), kazanan zaten var olan satır bozulmaz", async () => {
    const { conceptRepo, blockRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    const sharedBlockId = BlockId(randomUUID());
    const loserOnlyBlockId = BlockId(randomUUID());
    // Aynı blok HEM kaybedene HEM kazanana bağlı (mantıksal ilişki zaten var).
    blockRepo.blockConceptPairs.add(`${sharedBlockId}::${loser.id}`);
    blockRepo.blockConceptPairs.add(`${sharedBlockId}::${winner.id}`);
    // Yalnızca kaybedene bağlı BAŞKA bir blok — normal taşıma.
    blockRepo.blockConceptPairs.add(`${loserOnlyBlockId}::${loser.id}`);

    const result = await service.merge(loser.id, winner.id, UserId(randomUUID()), "test");
    expect(isOk(result)).toBe(true);

    // Kaybedene bağlı HİÇBİR satır kalmadı.
    expect([...blockRepo.blockConceptPairs].some((p) => p.endsWith(`::${loser.id}`))).toBe(false);
    // Paylaşılan blok İÇİN kazanana TAM OLARAK BİR satır var (mükerrer YOK).
    const sharedPairsForWinner = [...blockRepo.blockConceptPairs].filter((p) => p === `${sharedBlockId}::${winner.id}`);
    expect(sharedPairsForWinner).toHaveLength(1);
    // Yalnızca-kaybedene-bağlı blok da doğru şekilde kazanana taşındı.
    expect(blockRepo.blockConceptPairs.has(`${loserOnlyBlockId}::${winner.id}`)).toBe(true);
  });

  it("11) graph_conflict (P2-E.2): kaybeden/kazanan arasında DOĞRUDAN, contradicts-DIŞI bir kenar varsa (her iki yön) reddedilir — self-edge üretilmez, hiçbir repoint çağrılmaz", async () => {
    const { conceptRepo, edgeRepo, factNodeRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    edgeRepo.edges.push({ id: EdgeId(randomUUID()), fromId: loser.id, toId: winner.id, edgeType: "requires", taxonomyTier: "core" });

    const result = await service.merge(loser.id, winner.id, UserId(randomUUID()), "test");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "graph_conflict" });
    expect(factNodeRepo.repointCalls).toEqual([]);
    expect(edgeRepo.repointCalls).toEqual([]);
    expect(conceptRepo.concepts.get(loser.id)?.lifecycleStatus).toBe("draft");

    // Ters yön (winner -> loser) de aynı şekilde yakalanır.
    const loser2 = makeConcept();
    const winner2 = makeConcept();
    conceptRepo.concepts.set(loser2.id, loser2);
    conceptRepo.concepts.set(winner2.id, winner2);
    edgeRepo.edges.push({ id: EdgeId(randomUUID()), fromId: winner2.id, toId: loser2.id, edgeType: "relatedTo", taxonomyTier: "core" });
    const result2 = await service.merge(loser2.id, winner2.id, UserId(randomUUID()), "test");
    expect(isErr(result2)).toBe(true);
    if (isErr(result2)) expect(result2.error).toEqual({ reason: "graph_conflict" });
  });

  it("12) mükerrer edge (P2-E.2): kazanan ZATEN aynı mantıksal kenara (diğer-uç + tip) sahipse kaybedenin satırı SİLİNİR, kazananınki bozulmaz; ayrık kenar normal taşınır", async () => {
    const { conceptRepo, edgeRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    const externalNode = ConceptId(randomUUID());
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    // Hem kaybeden HEM kazanan AYNI harici düğüme AYNI tipte outgoing kenara sahip — mükerrer aday.
    const loserDupId = EdgeId(randomUUID());
    edgeRepo.edges.push({ id: loserDupId, fromId: loser.id, toId: externalNode, edgeType: "requires", taxonomyTier: "core" });
    const winnerEdgeId = EdgeId(randomUUID());
    edgeRepo.edges.push({ id: winnerEdgeId, fromId: winner.id, toId: externalNode, edgeType: "requires", taxonomyTier: "core" });
    // Yalnızca kaybedene bağlı, AYRIK bir incoming kenar — normal taşınmalı.
    const uniqueLoserEdgeId = EdgeId(randomUUID());
    edgeRepo.edges.push({ id: uniqueLoserEdgeId, fromId: externalNode, toId: loser.id, edgeType: "elaborates", taxonomyTier: "extended" });

    const result = await service.merge(loser.id, winner.id, UserId(randomUUID()), "test");
    expect(isOk(result)).toBe(true);

    // Kaybedenin mükerrer satırı SİLİNDİ (kazananınki hâlâ orada, bozulmadı).
    expect(edgeRepo.edges.some((e) => e.id === loserDupId)).toBe(false);
    expect(edgeRepo.edges.filter((e) => e.fromId === winner.id && e.toId === externalNode && e.edgeType === "requires")).toHaveLength(1);
    expect(edgeRepo.edges.find((e) => e.id === winnerEdgeId)?.fromId).toBe(winner.id);
    // Ayrık kenar normal şekilde kazanana taşındı (silinmedi).
    const movedUnique = edgeRepo.edges.find((e) => e.id === uniqueLoserEdgeId);
    expect(movedUnique?.toId).toBe(winner.id);
    expect(movedUnique?.fromId).toBe(externalNode);
  });

  it("10) repository hatası (repoint sırasında) merge çağrısını REDDEDER — sessizce yutulmaz/başarılı dönmez", async () => {
    const { conceptRepo, blockRepo, service } = makeHarness();
    const loser = makeConcept();
    const winner = makeConcept();
    conceptRepo.concepts.set(loser.id, loser);
    conceptRepo.concepts.set(winner.id, winner);
    blockRepo.throwOnRepoint = new Error("simulated block_concept repoint failure (P2-E failure-injection)");

    await expect(service.merge(loser.id, winner.id, UserId(randomUUID()), "test")).rejects.toThrow(
      /simulated block_concept repoint failure/,
    );
  });
});
