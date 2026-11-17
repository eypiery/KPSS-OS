/**
 * W6-M — the DELIVERY_READY rule v1 (WAVE6_EXECUTION_BRIEF §2 T5, §4 W6-M "Tests: delivery-ready.test.ts"):
 * a page without its block is held until the block arrives; a per-artifact sequence gap is held (not skipped) and
 * released when the missing version arrives; an owner NOT_DELIVERABLE answer is held and never served.
 */

import { describe, expect, it } from "vitest";
import {
  HELD_REASON_MAX_LENGTH,
  decideDeliveryReady,
  formatHeldReason,
  parseHeldReason,
  type DeliveryCandidate,
} from "../materializer/delivery-ready";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const hash = (n: number) => String(n).padStart(64, "a").slice(-64).replace(/[^0-9a-f]/g, "a");

function ke(versionN: number, artifactN: number, seq: number, extra: Partial<DeliveryCandidate> = {}): DeliveryCandidate {
  return {
    artifactKind: "ke_content_version",
    versionId: uuid(versionN),
    artifactId: uuid(1000 + artifactN),
    publishSequence: seq,
    contentHash: hash(versionN),
    artifactKey: hash(5000 + versionN),
    notDeliverableReason: null,
    requiredContentVersionIds: [],
    ...extra,
  };
}

function qb(versionN: number, questionN: number, seq: number): DeliveryCandidate {
  return {
    artifactKind: "learner_question",
    versionId: uuid(versionN),
    artifactId: uuid(2000 + questionN),
    publishSequence: seq,
    contentHash: hash(versionN),
    artifactKey: hash(6000 + versionN),
    notDeliverableReason: null,
    requiredContentVersionIds: [],
  };
}

const statusOf = (decisions: ReturnType<typeof decideDeliveryReady>, versionId: string) =>
  decisions.find((d) => d.candidate.versionId === versionId)!;

describe("W6-M delivery-ready rule v1", () => {
  it("marks verified first versions READY (KE and QB)", () => {
    const decisions = decideDeliveryReady([ke(1, 1, 1), qb(2, 1, 1)]);
    expect(decisions.map((d) => d.status)).toEqual(["READY", "READY"]);
    expect(decisions.map((d) => d.heldReason)).toEqual([null, null]);
  });

  it("holds a page whose block has not arrived, and releases it once the block is READY", () => {
    const block = ke(10, 10, 1);
    const page = ke(11, 11, 1, { requiredContentVersionIds: [block.versionId] });

    const before = decideDeliveryReady([page]);
    expect(before[0]!.status).toBe("HELD");
    expect(before[0]!.heldReason).toMatch(/^PAGE_BLOCK_NOT_READY artifact=/);
    expect(before[0]!.heldReason).toContain(block.versionId);

    const after = decideDeliveryReady([page, block]);
    expect(statusOf(after, page.versionId).status).toBe("READY");
    expect(statusOf(after, block.versionId).status).toBe("READY");
  });

  it("keeps a page held while its block is itself held (closure is over READY entries only)", () => {
    const block = ke(20, 20, 1, { artifactKey: null, notDeliverableReason: "worked_example is not deliverable" });
    const page = ke(21, 21, 1, { requiredContentVersionIds: [block.versionId] });
    const decisions = decideDeliveryReady([block, page]);
    expect(statusOf(decisions, block.versionId).status).toBe("HELD");
    expect(statusOf(decisions, page.versionId).status).toBe("HELD");
    expect(statusOf(decisions, page.versionId).heldReason).toMatch(/^PAGE_BLOCK_NOT_READY/);
  });

  it("does not satisfy a page closure with a QB version that happens to share the id", () => {
    const question = qb(30, 30, 1);
    const page = ke(31, 31, 1, { requiredContentVersionIds: [question.versionId] });
    expect(statusOf(decideDeliveryReady([question, page]), page.versionId).status).toBe("HELD");
  });

  it("holds a per-artifact sequence gap (never skips it) and releases it when the missing version arrives", () => {
    const v1 = ke(40, 40, 1);
    const v3 = ke(42, 40, 3);
    const gap = decideDeliveryReady([v1, v3]);
    expect(statusOf(gap, v1.versionId).status).toBe("READY");
    expect(statusOf(gap, v3.versionId).status).toBe("HELD");
    expect(statusOf(gap, v3.versionId).heldReason).toMatch(/^SEQUENCE_GAP artifact=00000000-0000-4000-8000-000000001040 publishSequence=3/);

    const v2 = ke(41, 40, 2);
    const filled = decideDeliveryReady([v1, v3, v2]);
    expect(filled.map((d) => d.status)).toEqual(["READY", "READY", "READY"]);

    // the same rule for QB questions
    expect(decideDeliveryReady([qb(50, 50, 2)])[0]!.status).toBe("HELD");
  });

  it("a gap is transitive: every later version behind it stays HELD until the missing version arrives", () => {
    const v1 = ke(90, 90, 1);
    const v3 = ke(92, 90, 3);
    const v4 = ke(93, 90, 4);
    const gap = decideDeliveryReady([v1, v3, v4]);
    expect(gap.map((d) => d.status)).toEqual(["READY", "HELD", "HELD"]);
    expect(statusOf(gap, v4.versionId).heldReason).toBe(
      `SEQUENCE_GAP artifact=${v4.artifactId} publishSequence=4: sequence 2 not delivered`,
    );
    // the same for QB, and through a NOT_DELIVERABLE version sitting behind the gap
    const q1 = qb(94, 94, 1);
    const q3 = qb(96, 94, 3);
    const q4 = qb(97, 94, 4);
    expect(decideDeliveryReady([q1, q3, q4]).map((d) => d.status)).toEqual(["READY", "HELD", "HELD"]);
    const nd3 = ke(98, 95, 3, { artifactKey: null, notDeliverableReason: "held" });
    const k4 = ke(99, 95, 4);
    expect(statusOf(decideDeliveryReady([ke(100, 95, 1), nd3, k4]), k4.versionId).status).toBe("HELD");

    const v2 = ke(91, 90, 2);
    expect(decideDeliveryReady([v1, v3, v4, v2]).map((d) => d.status)).toEqual(["READY", "READY", "READY", "READY"]);
  });

  it("a held (NOT_DELIVERABLE) predecessor still closes the gap: the event is present", () => {
    const v1 = ke(60, 60, 1, { artifactKey: null, notDeliverableReason: "plane mismatch" });
    const v2 = ke(61, 60, 2);
    const decisions = decideDeliveryReady([v1, v2]);
    expect(statusOf(decisions, v1.versionId).status).toBe("HELD");
    expect(statusOf(decisions, v2.versionId).status).toBe("READY");
  });

  it("holds an owner NOT_DELIVERABLE answer without bytes and never marks it READY", () => {
    const nd = ke(70, 70, 1, { artifactKey: null, notDeliverableReason: "question_type is held until an allow-list is ratified" });
    const [decision] = decideDeliveryReady([nd]);
    expect(decision!.status).toBe("HELD");
    expect(decision!.candidate.artifactKey).toBeNull();
    expect(decision!.heldReason).toBe(
      `NOT_DELIVERABLE artifact=${nd.artifactId} publishSequence=1: question_type is held until an allow-list is ratified`,
    );
  });

  it("refuses duplicate candidates for one version", () => {
    expect(() => decideDeliveryReady([ke(80, 80, 1), ke(80, 80, 1)])).toThrow(/duplicate delivery candidate/);
  });

  it("held reasons are machine-readable, bounded and round-trip", () => {
    const long = formatHeldReason("NOT_DELIVERABLE", uuid(1), 7, "x".repeat(2_000));
    expect(long.length).toBe(HELD_REASON_MAX_LENGTH);
    expect(parseHeldReason(long)).toEqual({ code: "NOT_DELIVERABLE", artifactId: uuid(1), publishSequence: 7 });
    expect(parseHeldReason(formatHeldReason("SEQUENCE_GAP", uuid(2), 3))).toEqual({ code: "SEQUENCE_GAP", artifactId: uuid(2), publishSequence: 3 });
    expect(parseHeldReason("something else")).toBeNull();
    expect(parseHeldReason(null)).toBeNull();
    // non-printable owner text is neutralised
    expect(formatHeldReason("NOT_DELIVERABLE", uuid(3), 1, "a\nb\u0000c")).toBe(`NOT_DELIVERABLE artifact=${uuid(3)} publishSequence=1: a?b?c`);
  });
});
