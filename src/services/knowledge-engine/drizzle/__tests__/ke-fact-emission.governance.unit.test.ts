import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KeAuthoringOpRecorder, KeAuthoringOpSpec } from "@/application/ke-authoring-facts";

/**
 * W5-D2 — pure unit tests (no database; `@/db/client` and the fact producer are mocked) of the review / validation /
 * governance op WIRING: which op each method runs as, what it declares, which best-effort steps run in savepoints, and
 * the PERSISTENCE CHECK (over in-memory doubles the services never reach the fact producer — that is what keeps the W5-B
 * differential corpus and `governance.service.unit.test.ts` database-free). The real-PostgreSQL proof is
 * `ke-fact-emission.governance.integration.test.ts`.
 */

vi.mock("@/db/client", () => ({ db: {} }));

interface Call {
  readonly spec: KeAuthoringOpSpec;
  readonly touched: unknown[][];
  readonly validationWrites: string[];
  readonly priors: Record<string, unknown>;
  readonly notes: Record<string, unknown>;
}
const calls: Call[] = [];
let savepoints = 0;

vi.mock("@/application/ke-authoring-facts", () => {
  const recorderFor = (call: Call): KeAuthoringOpRecorder => ({
    touch: (...args: unknown[]) => void call.touched.push(args),
    touchWhere: async () => {},
    touchWrittenInTx: () => {},
    carryValidationResults: () => {},
    recordValidationResultWrites: async (entityRef: string, write: () => Promise<void>) => {
      call.validationWrites.push(entityRef);
      await write();
    },
    prior: (name: string, value: unknown) => void (call.priors[name] = value),
    note: (name: string, value: unknown) => void (call.notes[name] = value),
    publish: () => {},
  });
  const noFact = {
    touch: () => {},
    touchWhere: async () => {},
    touchWrittenInTx: () => {},
    carryValidationResults: () => {},
    recordValidationResultWrites: async (_r: string, write: () => Promise<void>) => write(),
    prior: () => {},
    note: () => {},
    publish: () => {},
  };
  return {
    KE_NO_FACT_RECORDER: noFact,
    runKeAuthoringOp: async (spec: KeAuthoringOpSpec, body: (r: KeAuthoringOpRecorder) => Promise<unknown>) => {
      const call: Call = { spec, touched: [], validationWrites: [], priors: {}, notes: {} };
      calls.push(call);
      return body(recorderFor(call));
    },
    withKeAuthoringSavepoint: async <T>(fn: () => Promise<T>) => {
      savepoints += 1;
      return fn();
    },
  };
});

const { DrizzleReviewService } = await import("../review.service");
const { DrizzleValidationService } = await import("../validation.service");
const { DrizzleGovernanceService } = await import("../governance.service");
const { DrizzleGovernanceRepository } = await import("@/repositories/knowledge-engine/drizzle/governance.repository");
const { StaticRuleLoader } = await import("@/domain/knowledge-engine/validation/loader");

const registry = new StaticRuleLoader().load();
const silent = { debug() {}, info() {}, warn() {}, error() {}, child() { return silent; } };
const AUTHOR = randomUUID();
const REVIEWER = randomUUID();
const BLOCK_REF = `block:${randomUUID()}`;

function fakes() {
  const appended: unknown[] = [];
  const reviewRepo = { listForContent: async () => [], append: async (r: unknown) => void appended.push(r), findById: async () => null };
  const blockRepo = {
    findById: async () => ({ latestPublishedVersion: "1.0.0", status: "published" }),
    findVersion: async () => ({ createdBy: AUTHOR }),
    listLearningObjectives: async () => [],
    listConcepts: async () => [],
    listFactRefs: async () => [],
  };
  return { appended, reviewRepo, blockRepo };
}

const passingRun = { kind: "pass" as const, violations: [], notEvaluated: [], registryVersion: registry.version };

/** A real `DrizzleValidationService` instance (the persistence signal) whose runs are stubbed. */
function stubbedDrizzleValidationService(persisted: string[]) {
  const service = new DrizzleValidationService(
    { run: () => passingRun },
    registry,
    {} as never,
    {} as never,
    fakes().blockRepo as never,
    {} as never,
    { outgoing: async () => [], incoming: async () => [] } as never,
    {} as never,
    fakes().reviewRepo as never,
    {
      persist: async (ref: string) => void persisted.push(ref),
      persistForVersion: async (ref: string) => void persisted.push(ref),
    } as never,
    silent,
  );
  return service;
}

beforeEach(() => {
  calls.length = 0;
  savepoints = 0;
});

describe("DrizzleReviewService — persistence check", () => {
  it("over in-memory doubles (the W5-B corpus shape) no op, no savepoint: behaviour exactly as before W5-D2", async () => {
    const { appended, reviewRepo, blockRepo } = fakes();
    const validationService = { runForPhase: async () => passingRun, runForVersion: async () => passingRun };
    const service = new DrizzleReviewService(reviewRepo as never, blockRepo as never, validationService as never, registry, silent);
    const outcome = await service.submitOutcome(
      { contentRef: BLOCK_REF, contentVersion: "1.0.0", reviewerId: REVIEWER as never, outcome: "approve", violatedCodes: [], ruleVersions: "x" },
      "reviewer",
    );
    expect(outcome.ok).toBe(true);
    await service.assertExit(BLOCK_REF);
    await service.assertExitForVersion(BLOCK_REF, "1.0.0", "update");
    await service.approveFactNodeVersion({ contentRef: "fact_node:x", contentVersion: "1.0.0", reviewerId: REVIEWER as never }, "reviewer");
    expect(appended).toHaveLength(2);
    expect(calls).toHaveLength(0);
    expect(savepoints).toBe(0);
  });

  it("on the PostgreSQL stack: submit_outcome / approve_version / assert_exit ops, ids declared by key, best-effort steps in savepoints", async () => {
    const { reviewRepo, blockRepo } = fakes();
    const persisted: string[] = [];
    const service = new DrizzleReviewService(reviewRepo as never, blockRepo as never, stubbedDrizzleValidationService(persisted), registry, silent);

    const outcome = await service.submitOutcome(
      { contentRef: BLOCK_REF, contentVersion: "1.0.0", reviewerId: REVIEWER as never, outcome: "reject", violatedCodes: [], ruleVersions: "x" },
      "reviewer",
    );
    if (!outcome.ok) throw new Error("rejected");
    expect(calls.map((c) => c.spec.op)).toEqual(["review.submit_outcome"]);
    expect(calls[0]!.spec.actor).toEqual({ userId: REVIEWER, role: "reviewer" });
    expect(calls[0]!.touched).toEqual([["review_record", { id: outcome.value.id }]]);
    expect(savepoints).toBe(1); // the four-eyes author lookup

    calls.length = 0;
    savepoints = 0;
    const rejected = await service.submitOutcome(
      { contentRef: BLOCK_REF, contentVersion: "1.0.0", reviewerId: AUTHOR as never, outcome: "approve", violatedCodes: [], ruleVersions: "x" },
      "reviewer",
    );
    expect(rejected).toEqual({ ok: false, error: { reason: "reviewer_is_author" } });
    expect(calls[0]!.touched).toEqual([]); // nothing written → the real producer emits no fact

    calls.length = 0;
    const record = await service.approveFactNodeVersion({ contentRef: "fact_node:x", contentVersion: "1.0.0", reviewerId: REVIEWER as never }, "reviewer");
    expect(calls.map((c) => c.spec.op)).toEqual(["fact_node.approve_version"]);
    expect(calls[0]!.touched).toEqual([["review_record", { id: record.id }]]);

    calls.length = 0;
    savepoints = 0;
    await service.assertExit(BLOCK_REF);
    // review.assert_exit with its nested validation.run (the run declares its row through recordValidationResultWrites)
    expect(calls.map((c) => c.spec.op)).toEqual(["review.assert_exit", "validation.run"]);
    expect(calls[0]!.spec.input).toEqual({ contentRef: BLOCK_REF });
    expect(calls[1]!.spec.input).toEqual({ entityRef: BLOCK_REF, phase: "review" });
    expect(calls[1]!.validationWrites).toEqual([BLOCK_REF]);
    expect(persisted).toEqual([BLOCK_REF]);
    expect(savepoints).toBe(2); // the validation run + the current-state approval read

    calls.length = 0;
    savepoints = 0;
    await service.assertExitForVersion(BLOCK_REF, "1.1.0", "update");
    // not an op of its own: only the nested (or root) validation.run
    expect(calls.map((c) => [c.spec.op, c.spec.input])).toEqual([["validation.run", { entityRef: BLOCK_REF, version: "1.1.0", phase: "update" }]]);
    expect(savepoints).toBe(2); // the validation run + the exact-version approval read
  });
});

describe("DrizzleGovernanceService — op per method", () => {
  class InMemoryDrizzleGovernanceRepository extends DrizzleGovernanceRepository {
    readonly rfcs = new Map<string, { id: string; stage: string; proposedBy: string; createdAt: Date }>();
    override async findRfcById(id: string) {
      return (this.rfcs.get(id) ?? null) as never;
    }
    override async appendRfc(rfc: never) {
      const r = rfc as { id: string; stage: string; proposedBy: string; createdAt: Date };
      this.rfcs.set(r.id, r);
    }
    override async updateRfcStage(id: string, expected: string, next: string) {
      const r = this.rfcs.get(id);
      if (!r || r.stage !== expected) return false;
      this.rfcs.set(id, { ...r, stage: next });
      return true;
    }
    override async appendAdr() {}
    override async appendException() {}
    override async appendOverride() {}
    override async appendAuditLog() {}
    override async appendGovernanceEvent() {}
    override async findValidationRuleOverridable(rule: string) {
      return rule === "VAL-9001" ? true : rule === "VAL-1001" ? false : null;
    }
  }

  function service(repo: object) {
    const owner = randomUUID();
    const concept = { id: randomUUID(), unitOwnerId: owner, domainOwnerId: randomUUID() };
    const conceptRepo = { findById: async () => concept, transferOwnershipIfCurrent: async () => true };
    return {
      owner,
      concept,
      service: new DrizzleGovernanceService(repo as never, conceptRepo as never, {} as never, {} as never, {} as never, {} as never, silent),
    };
  }

  it("each of the 7 governance writers runs as its own op and declares its rows by key; rejections declare nothing", async () => {
    const repo = new InMemoryDrizzleGovernanceRepository();
    const { service: svc, owner, concept } = service(repo);
    const actor = randomUUID();

    const rfc = await svc.proposeRfc({ proposedBy: actor as never }, "governance_board");
    await svc.advanceRfcStage(rfc.id, "review", "governance_board");
    await svc.advanceRfcStage(rfc.id, "adr", "governance_board"); // invalid
    const adr = await svc.recordAdr({ rfcId: rfc.id }, "governance_board");
    const ex = await svc.grantException({ rule: "VAL-9001", scope: "s", reason: "r", approverId: actor as never, reviewDate: new Date() }, "governance_board");
    await svc.grantException({ rule: "VAL-1001", scope: "s", reason: "r", approverId: actor as never, reviewDate: new Date() }, "governance_board");
    const ov = await svc.grantOverride({ rule: "VAL-9001", scope: "s", reason: "r", approverId: actor as never, reviewDate: new Date() }, "governance_board");
    await svc.transferOwnership(`concept:${concept.id}`, owner as never, randomUUID() as never, actor as never, "governance_board");
    const log = await svc.recordAuditLog({ ruleRef: "VAL-9001", actorId: actor as never, action: "a" });

    expect(calls.map((c) => c.spec.op)).toEqual([
      "governance.propose_rfc",
      "governance.advance_rfc_stage",
      "governance.advance_rfc_stage",
      "governance.record_adr",
      "governance.grant_exception",
      "governance.grant_exception",
      "governance.grant_override",
      "governance.transfer_ownership",
      "governance.record_audit_log",
    ]);
    const tables = calls.map((c) => c.touched.map((t) => t[0]));
    expect(tables).toEqual([["rfc"], ["rfc"], [], ["adr"], ["exception_record", "audit_log"], [], ["override_record", "audit_log"], ["concept", "governance_event"], ["audit_log"]]);
    expect(calls[0]!.touched[0]![1]).toEqual({ id: rfc.id });
    expect(calls[1]!.priors).toEqual({ stage: "draft" });
    expect(calls[3]!.touched[0]![1]).toEqual({ id: adr.id });
    if (ex.ok) expect(calls[4]!.touched[0]![1]).toEqual({ id: ex.value.id });
    expect(calls[6]!.touched[0]![1]).toEqual({ id: ov.id });
    expect(calls[7]!.priors).toEqual({ unitOwnerId: owner, domainOwnerId: concept.domainOwnerId });
    expect(calls[7]!.notes).toEqual({ ownershipTarget: "unit" });
    expect(calls[8]!.touched[0]![1]).toEqual({ id: log.id });
    expect(calls[7]!.spec.actor).toEqual({ userId: actor, role: "governance_board" });
    expect(calls[8]!.spec.actor).toEqual({ userId: actor });
  });

  it("over an in-memory (non-Drizzle) repository the fact producer is never reached", async () => {
    const repo = new InMemoryDrizzleGovernanceRepository();
    const plain = Object.fromEntries(
      ["findRfcById", "appendRfc", "updateRfcStage", "appendAdr", "appendAuditLog", "findValidationRuleOverridable"].map((m) => [
        m,
        (repo as unknown as Record<string, (...a: unknown[]) => unknown>)[m]!.bind(repo),
      ]),
    );
    const { service: svc } = service(plain);
    const rfc = await svc.proposeRfc({ proposedBy: randomUUID() as never }, "governance_board");
    await svc.advanceRfcStage(rfc.id, "review", "governance_board");
    expect(repo.rfcs.get(rfc.id)?.stage).toBe("review");
    expect(calls).toHaveLength(0);
  });
});
