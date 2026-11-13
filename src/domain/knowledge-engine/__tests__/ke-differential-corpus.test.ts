import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CORPUS_PATH,
  FUNCTIONS,
  SEED,
  buildCorpus,
  renderCorpus,
} from "../../../../services/spring-platform/scripts/generate-ke-differential-corpus.mjs";

/**
 * Wave 5 W5-B — freshness and determinism of the Knowledge Engine domain differential corpus.
 * The Spring KeDomainDifferentialParityTest replays this committed file against the Java port of
 * `src/domain/knowledge-engine`; this test makes sure the file is exactly what the live Core TS
 * domain (and the real DrizzleReviewService over fakes) produces, so a Core rule change cannot
 * leave the Java port silently behind. Regenerate with:
 *   npx tsx services/spring-platform/scripts/generate-ke-differential-corpus.mjs
 *
 * The header records the generating engine (`node`, `icu`, `unicode`). On that same engine the
 * file must be byte-identical to a fresh build; on another engine (CI runs Node 22) every byte
 * except those three provenance fields must still be identical — the cases themselves may not
 * depend on the engine.
 */
type Corpus = Awaited<ReturnType<typeof buildCorpus>>;

const committedText = readFileSync(CORPUS_PATH, "utf8");
const committed = JSON.parse(committedText) as Corpus;

function sameEngine(corpus: Corpus): boolean {
  return corpus.node === process.version && corpus.icu === (process.versions.icu ?? null) && corpus.unicode === (process.versions.unicode ?? null);
}

describe("ke-differential-corpus", () => {
  it("is byte-identical to the corpus generated from the live Core TS domain", async () => {
    const rebuilt = await buildCorpus();
    if (sameEngine(committed)) {
      expect(committedText).toBe(renderCorpus(rebuilt));
    } else {
      const withCommittedProvenance = { ...rebuilt, node: committed.node, icu: committed.icu, unicode: committed.unicode };
      expect(committedText).toBe(renderCorpus(withCommittedProvenance));
    }
  });

  it("is deterministic: built twice, byte-identical", async () => {
    expect(renderCorpus(await buildCorpus())).toBe(renderCorpus(await buildCorpus()));
  });

  it("has the documented header and file shape (compact JSON, no trailing newline)", () => {
    expect(committedText.endsWith("\n")).toBe(false);
    expect(committedText).toBe(JSON.stringify(committed, null, 0));
    expect(Object.keys(committed).slice(0, 6)).toEqual(["generatedBy", "node", "icu", "unicode", "seed", "count"]);
    expect(committed.seed).toBe(SEED);
    expect(committed.count).toBe(committed.cases.length);
    expect(committed.cases.length).toBeGreaterThanOrEqual(7000);
  });

  it("uses only the closed fn list, and every case is { ok } or { throws: true }", () => {
    const fns = new Set(Object.keys(FUNCTIONS));
    for (const c of committed.cases) {
      expect(fns.has(c.fn)).toBe(true);
      const keys = Object.keys(c.expected);
      expect(keys).toHaveLength(1);
      if (keys[0] === "throws") expect(c.expected).toEqual({ throws: true });
      else expect(keys[0]).toBe("ok");
    }
    expect(new Set(committed.cases.map((c) => c.fn))).toEqual(fns);
  });

  it("covers every group the W5-B brief requires", () => {
    const groups = new Set(committed.cases.map((c) => c.group));
    for (const g of ["es-padding", "turkish-casing", "meta-learning-boundary", "semver", "redirect-graphs", "edge-graphs", "review-entry", "review-exit", "four-eyes"]) {
      expect(groups.has(g)).toBe(true);
    }
  });
});
