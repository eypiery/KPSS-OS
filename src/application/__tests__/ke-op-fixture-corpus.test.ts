import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keAuthoringRowKey, type KeLegacyMutationRecordedEvent } from "@kpss/contracts";
import { keAuthoringRowHash } from "@/lib/knowledge-engine/content-hash";
import {
  CORPUS_G2_PATH,
  CORPUS_PATH,
  KE_G2_OPS,
  KE_GRAPH_OPS,
  KE_ROLE_UNGATED_OPS,
  checkKeOpFixtureCorpus,
  renderCorpus,
  type KeOpFixtureCorpus,
} from "../../../services/spring-platform/scripts/generate-ke-op-fixture-corpus";

/**
 * W5-G1 — freshness of the Knowledge Engine graph-op fixture corpus the Spring shadow apply is held to
 * (services/spring-platform/platform-knowledge-engine/src/test/resources/w5g1/ke-op-fixture-corpus.json; the Spring
 * GraphApplyCorpusIT replays it). The corpus is REAL Core output recorded by the generator against a fresh local
 * PostgreSQL 17 (ids and clocks are Core's, so it is committed data, not re-derivable without a database); this test
 * re-validates EVERY fact against the CURRENT W5-C contract (strict runtime predicate + admission check), the gapless
 * sequence, the closed graph-op coverage, the actor bindings and the canonical seed / final rows — so a contract change
 * that the recorded facts no longer satisfy fails here until the corpus is re-recorded. Re-record with:
 *   DATABASE_URL=postgres://...@127.0.0.1:<port>/core_ke_test_g1 \
 *     npx tsx --conditions=react-server services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts
 */
const text = readFileSync(CORPUS_PATH, "utf8").replace(/\r\n/g, "\n");
const corpus = JSON.parse(text) as KeOpFixtureCorpus;

describe("ke-op-fixture-corpus (W5-G1)", () => {
  it("is valid against the current contract and closed op set (no problem reported)", () => {
    expect(checkKeOpFixtureCorpus(corpus)).toEqual([]);
  });

  it("is in the generator's exact rendering", () => {
    expect(renderCorpus(corpus)).toBe(text);
  });

  it("covers every one of the 18 graph ops, with all three publishing paths and a rejected promotion", () => {
    const ops = new Set(corpus.facts.map((f) => f.payload.op));
    expect([...ops].sort()).toEqual([...KE_GRAPH_OPS].sort());
    const publications = corpus.facts.filter((f) => f.payload.publication !== undefined).map((f) => `${f.payload.op}:${f.payload.publication!.kind}`);
    expect(publications).toEqual(
      expect.arrayContaining([
        "lifecycle.transition:concept",
        "lifecycle.transition:block",
        "lifecycle.transition:page",
        "fact_node.promote_version:fact_node",
        "block.promote_update_version:block",
      ]),
    );
    const rejectedPromotion = corpus.facts.find(
      (f) => f.payload.op === "block.promote_update_version" && f.payload.publication === undefined,
    ) as KeLegacyMutationRecordedEvent | undefined;
    expect(rejectedPromotion?.payload.effects.every((e) => e.table === "validation_result")).toBe(true);
  });

  it("records the merge repoints, including the block_concept and edge collision deletes", () => {
    const merge = corpus.facts.find((f) => f.payload.op === "concept.merge")!;
    const deleted = merge.payload.effects.filter((e) => e.postStateHash === null).map((e) => e.table);
    expect(deleted).toEqual(expect.arrayContaining(["block_concept", "edge"]));
    const tables = new Set(merge.payload.effects.map((e) => e.table));
    for (const t of ["concept", "concept_redirect", "concept_lifecycle_event", "learning_objective", "glossary_entry", "edge", "block_concept"]) {
      expect(tables.has(t as never)).toBe(true);
    }
  });

  it("keys every seed row and keeps the final row hashes consistent with the seed for rows no fact touched", () => {
    const touched = new Set(corpus.facts.flatMap((f) => f.payload.effects.map((e) => `${e.table}\u0000${e.key}`)));
    const finals = new Map(corpus.finalRows.map((r) => [`${r.table}\u0000${r.key}`, r.hash]));
    let untouchedSeedRows = 0;
    for (const s of corpus.seed) {
      const id = `${s.table}\u0000${keAuthoringRowKey(s.table, s.row as Record<string, string | number>)}`;
      if (touched.has(id) || s.table === "stale_dependency_queue") continue;
      untouchedSeedRows += 1;
      expect(finals.get(id), id).toBe(keAuthoringRowHash(s.row));
    }
    expect(untouchedSeedRows).toBeGreaterThan(5);
  });
});

/**
 * W5-G2 — freshness of the review / validation / governance op corpus
 * (services/spring-platform/platform-knowledge-engine/src/test/resources/w5g2/ke-op-fixture-corpus.json; the Spring
 * ReviewGovernanceApplyCorpusIT replays it). Same rules as above, under the `w5g2` profile: every one of the ten W5-D2
 * ops, the validation_rule registry seeded, and unresolved-actor facts only for the three role-ungated ops (brief §7
 * W3-4). Re-record with a fresh `core_ke_test_g2` database:
 *   DATABASE_URL=postgres://...@127.0.0.1:<port>/core_ke_test_g2 \
 *     npx tsx --conditions=react-server services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts --corpus=w5g2
 */
const g2Text = readFileSync(CORPUS_G2_PATH, "utf8").replace(/\r\n/g, "\n");
const g2 = JSON.parse(g2Text) as KeOpFixtureCorpus;

describe("ke-op-fixture-corpus (W5-G2)", () => {
  it("is valid against the current contract under the w5g2 profile, and the w5g1 profile refuses it", () => {
    expect(checkKeOpFixtureCorpus(g2, "w5g2")).toEqual([]);
    expect(checkKeOpFixtureCorpus(g2, "w5g1").length).toBeGreaterThan(0);
    expect(checkKeOpFixtureCorpus(corpus, "w5g2")).toEqual(expect.arrayContaining([expect.stringContaining("no review.submit_outcome fact")]));
  });

  it("is in the generator's exact rendering", () => {
    expect(renderCorpus(g2)).toBe(g2Text);
  });

  it("covers every review / validation / governance op, with unresolved actors only on the role-ungated ops", () => {
    const ops = new Set(g2.facts.map((f) => f.payload.op));
    for (const op of KE_G2_OPS) expect(ops.has(op), op).toBe(true);
    const unresolved = g2.facts.filter((f) => (f.payload.generated as Record<string, unknown>).actorSource === "unresolved").map((f) => f.payload.op);
    expect([...new Set(unresolved)].sort()).toEqual([...KE_ROLE_UNGATED_OPS].sort());
  });

  it("records the RFC stage CAS, every ownership target and the review outcomes", () => {
    const stages = g2.facts
      .filter((f) => f.payload.op === "governance.advance_rfc_stage")
      .map((f) => `${((f.payload.generated as { prior: { stage: string } }).prior.stage)}->${(f.payload.input as { toStage: string }).toStage}`);
    expect(stages).toEqual(
      expect.arrayContaining(["draft->review", "review->consistency_check", "consistency_check->decision", "decision->adr", "adr->apply_fan_out", "apply_fan_out->release"]),
    );
    const targets = g2.facts
      .filter((f) => f.payload.op === "governance.transfer_ownership")
      .map((f) => (f.payload.generated as { ownershipTarget: string }).ownershipTarget);
    expect(new Set(targets)).toEqual(new Set(["unit", "domain", "both"]));
    const outcomes = g2.facts.filter((f) => f.payload.op === "review.submit_outcome").map((f) => (f.payload.input as { outcome: string }).outcome);
    expect(new Set(outcomes)).toEqual(new Set(["approve", "rework", "reject"]));
    const promotion = g2.facts.find((f) => f.payload.op === "block.promote_update_version");
    expect(promotion?.payload.publication?.kind).toBe("block");
  });

  it("seeds the registry and keeps the final row hashes consistent with the seed for rows no fact touched", () => {
    expect(g2.seed.filter((s) => s.table === "validation_rule").length).toBe(91);
    const touched = new Set(g2.facts.flatMap((f) => f.payload.effects.map((e) => `${e.table}\u0000${e.key}`)));
    const finals = new Map(g2.finalRows.map((r) => [`${r.table}\u0000${r.key}`, r.hash]));
    let untouched = 0;
    for (const s of g2.seed) {
      if (s.table === "validation_rule") continue;
      const id = `${s.table}\u0000${keAuthoringRowKey(s.table, s.row as Record<string, string | number>)}`;
      if (touched.has(id)) continue;
      untouched += 1;
      expect(finals.get(id), id).toBe(keAuthoringRowHash(s.row));
    }
    expect(untouched).toBeGreaterThan(3);
  });
});
