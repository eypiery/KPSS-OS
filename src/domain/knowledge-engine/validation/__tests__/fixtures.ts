import type { Block, Edge } from "../../shared/entities";
import { BlockId, EdgeId, UserId } from "../../shared/ids";
import type { BlockSnapshot, ConceptSnapshot, LearningObjectiveSnapshot, PageSnapshot } from "../snapshot";
import type { Concept, LearningObjective, Page, PageBlock } from "../../shared/entities";
import { ConceptId, LearningObjectiveId, PageId } from "../../shared/ids";

/** Sprint 4 test sabitleri — gerçek entity şekillerini kullanan, saf (IO'suz) fixture kurucular. */
const OWNER = UserId("00000000-0000-0000-0000-000000000001");
const NOW = new Date("2026-01-01T00:00:00.000Z");

export function makeBlock(overrides: Partial<Block> = {}): Block {
  return {
    id: BlockId("10000000-0000-0000-0000-000000000001"),
    type: "definition",
    plane: "knowledge",
    subject: "matematik",
    status: "draft",
    scope: "tr-9",
    latestPublishedVersion: null,
    supportsRef: null,
    unitOwnerId: OWNER,
    domainOwnerId: OWNER,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeEdge(overrides: Partial<Edge> = {}): Edge {
  return {
    id: EdgeId("20000000-0000-0000-0000-000000000001"),
    fromId: "block:10000000-0000-0000-0000-000000000001",
    toId: "block:10000000-0000-0000-0000-000000000002",
    edgeType: "relatedTo",
    taxonomyTier: "core",
    ...overrides,
  };
}

/** Tüm mandatory L1/L2/L3/L4/L5/L6 kurallarını geçen, L7 için METİNSİZ (bodyText: null) — bu yüzden L7 F6/SPELLING/TERM'e ÇARPMADAN da geçebilen bir Block snapshot'ı. */
export function makeBlockSnapshot(overrides: Partial<BlockSnapshot> = {}): BlockSnapshot {
  return {
    kind: "block",
    block: makeBlock(),
    version: null,
    bodyText: null,
    stepCount: null,
    learningObjectiveIds: ["lo-1"],
    conceptIds: ["concept-1"],
    factRefs: [],
    supportsRefTargetStatus: null,
    outgoingEdges: [makeEdge()],
    incomingEdges: [],
    isAiGenerated: false,
    hasHumanEditorialApproval: false,
    ...overrides,
  };
}

/** `bodyText` taşıyan (L7 F6/SPELLING/TERM'in gerçek editoryal metin karşısında IMPLEMENTATION BLOCKED atacağı) bir varyant. */
export function makeBlockSnapshotWithText(overrides: Partial<BlockSnapshot> = {}): BlockSnapshot {
  return makeBlockSnapshot({
    bodyText: "Bu kısa ve öz bir tanımdır.",
    ...overrides,
  });
}

export function makeConcept(overrides: Partial<Concept> = {}): Concept {
  return {
    id: ConceptId("30000000-0000-0000-0000-000000000001"),
    canonicalName: "Test Kavramı",
    shortDefinition: "Kısa tanım.",
    subject: "matematik",
    lifecycleStatus: "draft",
    unitOwnerId: OWNER,
    domainOwnerId: OWNER,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeConceptSnapshot(overrides: Partial<ConceptSnapshot> = {}): ConceptSnapshot {
  return {
    kind: "concept",
    concept: makeConcept(),
    ...overrides,
  };
}

export function makeLearningObjective(overrides: Partial<LearningObjective> = {}): LearningObjective {
  return {
    id: LearningObjectiveId("40000000-0000-0000-0000-000000000001"),
    actionVerb: "hesaplar",
    conceptId: ConceptId("30000000-0000-0000-0000-000000000001"),
    condition: null,
    criterion: "doğru sonuç",
    unitOwnerId: OWNER,
    domainOwnerId: OWNER,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeLearningObjectiveSnapshot(
  overrides: Partial<LearningObjectiveSnapshot> = {},
): LearningObjectiveSnapshot {
  return {
    kind: "learning_objective",
    learningObjective: makeLearningObjective(),
    ...overrides,
  };
}

export function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: PageId("50000000-0000-0000-0000-000000000001"),
    status: "draft",
    scope: "tr-9",
    unitOwnerId: OWNER,
    domainOwnerId: OWNER,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makePageBlock(overrides: Partial<PageBlock> = {}): PageBlock {
  return {
    pageId: PageId("50000000-0000-0000-0000-000000000001"),
    blockId: BlockId("10000000-0000-0000-0000-000000000001"),
    blockVersion: "1.0.0",
    position: 0,
    resolutionMode: "pinned",
    ...overrides,
  };
}

export function makePageSnapshot(overrides: Partial<PageSnapshot> = {}): PageSnapshot {
  return {
    kind: "page",
    page: makePage(),
    blocks: [makePageBlock()],
    blockStatuses: new Map([["10000000-0000-0000-0000-000000000001", "draft"]]),
    contradictsPairs: new Set(),
    ...overrides,
  };
}
