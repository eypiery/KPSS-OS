import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContentApp } from "../app.js";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import { staticGenerationSource } from "../delivery/generation-store.js";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";
import {
  GOLDEN_APP_CONFIG,
  GOLDEN_UNKNOWN_SUBJECT,
  GOLDEN_UNKNOWN_TOPIC,
  LEGACY_OUTPUT_FIXTURE,
  LEGACY_OUTPUT_REVISION,
  captureLegacyOutput,
  diffLegacyOutput,
  parseLegacyOutput,
  type LegacyOutputCapture,
} from "./support/legacy-output.js";

/**
 * W6-D (WAVE6_EXECUTION_BRIEF §4 W6-D "Tests", Risk 5, Risk 8) — the store-backed content-api reproduces the legacy output
 * captured by W6-A from the UNMODIFIED app (rev-c46701e1): every public path, the 404 samples and the internal-game matrix
 * (fixed runIds; 2xx by digest) are equal byte for byte after A's `LEGACY_NORMALIZATION` (exactly the three C11 rules).
 *
 * Separately: the additive `generationId` sits at `$.contentVersion.generationId` on `/v1/meta` and at `$.generationId` on
 * `/v1/content/version` (the two paths the normalization drops), equals the served generation's id, and `/v1/meta` has
 * no top-level `generationId`.
 */

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
/** A full capture is ~150 sequential loopback requests; never the 30 s default under the window-gate run. */
const CAPTURE_TIMEOUT_MS = 120_000;

async function fixture(): Promise<LegacyOutputCapture> {
  return parseLegacyOutput(await readFile(path.join(REPO_ROOT, LEGACY_OUTPUT_FIXTURE), "utf8"));
}

describe("W6-D legacy parity: the store-backed app equals the W6-A golden (rev-c46701e1)", () => {
  it(
    "the default app (baked generation, no option) reproduces every public path, 404 sample and internal-game case",
    async () => {
      const expected = await fixture();
      expect(expected.revision).toBe(LEGACY_OUTPUT_REVISION);
      const actual = await captureLegacyOutput();
      expect(diffLegacyOutput(expected, actual)).toEqual([]);
      // non-vacuity: the comparison covered the whole surface, with the golden config
      expect(actual.config).toEqual({ serviceName: "kpss-content-api", environment: "w6-golden" });
      expect(actual.public.length).toBe(4 + 5 + 64);
      expect(actual.notFound.length).toBe(3);
      expect(actual.internalGame.length).toBe(expected.internalGame.length);
      expect(actual.internalGame.filter((c) => c.status === 200).length).toBeGreaterThan(60);
    },
    CAPTURE_TIMEOUT_MS,
  );

  it(
    "an explicit `generations` source over the baked g0 reproduces the same output",
    async () => {
      const { view } = await loadCurrentGeneration(BAKED_GENERATIONS_DIR);
      const actual = await captureLegacyOutput({
        createApp: () => createContentApp({ config: { ...GOLDEN_APP_CONFIG }, generations: staticGenerationSource(view) }),
      });
      expect(diffLegacyOutput(await fixture(), actual)).toEqual([]);
    },
    CAPTURE_TIMEOUT_MS,
  );

  it("the unknown-subject and unknown-topic internal-game cases keep the scope-label fallbacks (400, label in the message)", async () => {
    const expected = await fixture();
    const actual = await captureLegacyOutput();
    for (const caseId of ["unknown-subject", "unknown-topic"]) {
      const e = expected.internalGame.find((c) => c.caseId === caseId);
      const a = actual.internalGame.find((c) => c.caseId === caseId);
      expect(e, `fixture has ${caseId}`).toBeDefined();
      expect(a, `capture has ${caseId}`).toBeDefined();
      expect(a!.status).toBe(e!.status);
      expect(a!.body).toEqual(e!.body);
    }
    const unknownSubject = actual.internalGame.find((c) => c.caseId === "unknown-subject")!;
    expect(unknownSubject.request.subjectSlug).toBe(GOLDEN_UNKNOWN_SUBJECT);
    expect(JSON.stringify(unknownSubject.body)).toContain("Karışık");
    const unknownTopic = actual.internalGame.find((c) => c.caseId === "unknown-topic")!;
    expect(unknownTopic.request.topicSlug).toBe(GOLDEN_UNKNOWN_TOPIC);
  }, CAPTURE_TIMEOUT_MS);

  it("generationId: $.contentVersion.generationId on /v1/meta and $.generationId on /v1/content/version = the served generation; no top-level one on /v1/meta", async () => {
    const app = createContentApp({ config: { ...GOLDEN_APP_CONFIG } });
    try {
      const { port } = await app.server.listen(0, "127.0.0.1");
      const base = `http://127.0.0.1:${port}`;
      const served = app.generations.current();
      expect(served, "the baked generation is loaded once the app listens").not.toBeNull();
      const { view } = await loadCurrentGeneration(BAKED_GENERATIONS_DIR);
      expect(served!.generationId).toBe(view.generationId);
      expect(served!.generationId).toMatch(/^g0-[0-9a-f]{12}$/);

      const meta = (await (await fetch(`${base}/v1/meta`)).json()) as Record<string, unknown> & { contentVersion: Record<string, unknown> };
      expect(meta.contentVersion.generationId).toBe(served!.generationId);
      expect(Object.prototype.hasOwnProperty.call(meta, "generationId")).toBe(false);
      expect(meta.contentVersion.revision).toBe(LEGACY_OUTPUT_REVISION);

      const version = (await (await fetch(`${base}/v1/content/version`)).json()) as Record<string, unknown>;
      expect(version.generationId).toBe(served!.generationId);
      expect(version.revision).toBe(LEGACY_OUTPUT_REVISION);
    } finally {
      await app.close();
    }
  });
});
