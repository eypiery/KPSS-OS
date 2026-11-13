import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keAuthoringRowKey, type KeLegacyMutationRecordedEvent } from "@kpss/contracts";
import { keAuthoringRowHash } from "@/lib/knowledge-engine/content-hash";
import {
  CORPUS_PATH,
  KE_GRAPH_OPS,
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
