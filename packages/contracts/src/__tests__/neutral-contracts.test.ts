/**
 * @fileoverview Parity contract harness for the language-neutral contract
 * pipeline (roadmap §M9.1 / §M11 deliverable 1).
 *
 * Runtime companion to the compile-time lock in `../neutral-parity.ts`. Verifies:
 *   - the canonical JSON Schema source is valid Draft 2020-12;
 *   - `contracts:generate` produces exactly what is committed (no stale output);
 *   - two clean generations are byte-identical (determinism, PART 11);
 *   - a value valid under the legacy @kpss/contracts type is valid under the
 *     neutral schema (no accidental field loss, PART 10.3);
 *   - required / optional and enum / discriminant semantics are preserved;
 *   - canonical version metadata survives into the generated manifest;
 *   - the generated target is reachable through `@kpss/contracts`.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { bundleSchema, SCHEMA_MODULES, SCHEMA_ROOT } from "../../../../contracts/codegen/bundle.mjs";
import { generateAll, normalise, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { generated } from "../index.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import type {
  DueReviewsSummaryDto,
  SrItemDto,
  SubmitSrReviewRequest,
  SubmitSrReviewResponse,
} from "../progress.js";
import type { EventEnvelope } from "../events.js";

const SCHEMA_ID = "https://contracts.kpss-os.dev/index";

// Recreates ajv against the bundled canonical schema.
async function buildValidator() {
  const bundled = await bundleSchema();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(bundled, SCHEMA_ID);
  const def = (name: string) => {
    const v = ajv.getSchema(`${SCHEMA_ID}#/$defs/${name}`);
    if (!v) throw new Error(`no compiled schema for ${name}`);
    return v;
  };
  return { bundled, ajv, def };
}

// --- synthetic fixtures (typed to the LEGACY surface) ------------------------

const SYNTHETIC_UUID = "00000000-0000-4000-8000-000000000001";
const SYNTHETIC_UUID_2 = "00000000-0000-4000-8000-000000000002";

const legacySrItem: SrItemDto = {
  id: SYNTHETIC_UUID,
  userId: SYNTHETIC_UUID_2,
  refType: "konu",
  topicId: SYNTHETIC_UUID,
  wrongAnswerId: null,
  currentStep: 7,
  nextReviewDate: "2026-09-07",
  status: "aktif",
  lapseCount: 0,
  createdAt: "2026-09-07T12:00:00.000Z",
};

const legacyStudySessionCompletedEvent: EventEnvelope<{
  studySessionId: string;
  userId: string;
  subjectId: string;
  topicId: string | null;
}> = {
  eventId: SYNTHETIC_UUID,
  type: "study.session.completed",
  version: "1.0.0",
  occurredAt: "2026-09-07T12:00:00.000Z",
  traceId: "trace-synthetic",
  producer: "kpss-core",
  payload: {
    studySessionId: SYNTHETIC_UUID,
    userId: SYNTHETIC_UUID_2,
    subjectId: SYNTHETIC_UUID,
    topicId: null,
  },
};

const legacySubmitReviewRequest: SubmitSrReviewRequest = {
  srItemId: SYNTHETIC_UUID,
  result: "hatirladim",
};

const legacySubmitReviewResponse: SubmitSrReviewResponse = {
  srItemId: SYNTHETIC_UUID,
  stepBefore: 3,
  stepAfter: 7,
  statusAfter: "aktif",
  nextReviewDate: "2026-09-21",
};

const legacyDueReviewsSummary: DueReviewsSummaryDto = {
  dueTodayCount: 1,
  overdueCount: 0,
  totalActiveCount: 1,
  items: [legacySrItem],
};

// ---------------------------------------------------------------------------

describe("neutral contract pipeline — canonical source", () => {
  it("every module is valid JSON Schema Draft 2020-12 with a stable $id", async () => {
    for (const rel of SCHEMA_MODULES) {
      const raw = JSON.parse(await readFile(path.join(SCHEMA_ROOT, rel), "utf8"));
      expect(raw.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
      expect(typeof raw.$id).toBe("string");
      expect(raw.$id).toMatch(/^https:\/\/contracts\.kpss-os\.dev\//);
    }
  });

  it("bundles into one self-contained schema that ajv can compile", async () => {
    const { bundled } = await buildValidator();
    expect(Object.keys(bundled.$defs)).toEqual(
      expect.arrayContaining([
        "EventEnvelope",
        "SrItem",
        "StudySessionCompletedEvent",
        "SubmitSrReviewRequest",
        "SubmitSrReviewResponse",
        "GetDueReviewsSummaryRequest",
        "GetDueReviewsSummaryResponse",
      ]),
    );
    // primitives are inlined, not left as their own named type
    expect(bundled.$defs).not.toHaveProperty("Uuid");
    // no external / dangling refs survive the bundle
    expect(JSON.stringify(bundled)).not.toMatch(/"\$ref":\s*"[^#][^"]*"/);
  });
});

describe("neutral contract pipeline — codegen", () => {
  it("committed generated output is not stale", async () => {
    const files = await generateAll();
    const stale: string[] = [];
    for (const [absPath, expected] of files) {
      let committed: string | null = null;
      try {
        committed = normalise(await readFile(absPath, "utf8"));
      } catch {
        committed = null;
      }
      if (committed !== expected) stale.push(path.relative(REPO_ROOT, absPath).replace(/\\/g, "/"));
    }
    expect(stale, `stale generated files — run \`npm run contracts:generate\`: ${stale.join(", ")}`).toEqual([]);
  });

  it("is deterministic across two clean generations", async () => {
    const a = await generateAll();
    const b = await generateAll();
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    for (const [key, value] of a) expect(b.get(key)).toBe(value);
  });

  it("emits a target for every runtime the roadmap names", async () => {
    const files = [...(await generateAll()).keys()].map((p) => path.relative(REPO_ROOT, p).replace(/\\/g, "/"));
    expect(files).toEqual(
      expect.arrayContaining([
        "packages/contracts/src/generated/contracts.ts",
        "contracts/generated/java/Contracts.java",
        "contracts/generated/kotlin/Contracts.kt",
        "contracts/generated/go/contracts.go",
      ]),
    );
  });
});

describe("neutral contract pipeline — legacy ↔ generated parity (data level)", () => {
  let harness: Awaited<ReturnType<typeof buildValidator>>;
  beforeAll(async () => {
    harness = await buildValidator();
  });

  it("a legacy-typed value validates against the neutral schema (no field loss)", () => {
    expect(harness.def("SrItem")(legacySrItem)).toBe(true);
    expect(harness.def("StudySessionCompletedEvent")(legacyStudySessionCompletedEvent)).toBe(true);
    expect(harness.def("SubmitSrReviewRequest")(legacySubmitReviewRequest)).toBe(true);
    expect(harness.def("SubmitSrReviewResponse")(legacySubmitReviewResponse)).toBe(true);
    expect(harness.def("GetDueReviewsSummaryResponse")(legacyDueReviewsSummary)).toBe(true);
  });

  it("every legacy field name is present in the corresponding schema", () => {
    const defs = harness.bundled.$defs as Record<string, { properties?: Record<string, unknown> }>;
    const props = (name: string) => Object.keys(defs[name].properties ?? {});
    expect(props("SrItem")).toEqual(expect.arrayContaining(Object.keys(legacySrItem)));
    expect(props("SubmitSrReviewResponse")).toEqual(
      expect.arrayContaining(Object.keys(legacySubmitReviewResponse)),
    );
    expect(props("GetDueReviewsSummaryResponse")).toEqual(
      expect.arrayContaining(Object.keys(legacyDueReviewsSummary)),
    );
  });

  it("preserves required vs optional semantics", () => {
    const srItem = harness.def("SrItem");
    const without = (key: keyof SrItemDto) => {
      const clone: Record<string, unknown> = { ...legacySrItem };
      delete clone[key];
      return clone;
    };
    expect(srItem(without("id"))).toBe(false); // id is required
    expect(srItem(without("topicId"))).toBe(true); // topicId is optional

    const req = harness.def("SubmitSrReviewRequest");
    expect(req({ srItemId: SYNTHETIC_UUID })).toBe(false); // result is required
  });

  it("preserves enum and discriminant values", () => {
    expect(harness.def("SrItem")({ ...legacySrItem, refType: "bogus" })).toBe(false);
    expect(harness.def("SrItem")({ ...legacySrItem, currentStep: 5 })).toBe(false);
    expect(harness.def("SubmitSrReviewRequest")({ srItemId: SYNTHETIC_UUID, result: "maybe" })).toBe(false);
    expect(
      harness.def("StudySessionCompletedEvent")({
        ...legacyStudySessionCompletedEvent,
        type: "study.session.other",
      }),
    ).toBe(false);
  });

  it("is a tolerant reader — unknown additive fields do not fail validation", () => {
    expect(harness.def("SrItem")({ ...legacySrItem, futureFieldFromV1_1: "ok" })).toBe(true);
  });
});

describe("neutral contract pipeline — version metadata + exposure", () => {
  it("the generated manifest preserves each contract's canonical version metadata", async () => {
    for (const rel of SCHEMA_MODULES) {
      const raw = JSON.parse(await readFile(path.join(SCHEMA_ROOT, rel), "utf8"));
      const xc = raw["x-contract"];
      if (!xc) continue;
      const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.schemaId === raw.$id);
      expect(entry, `manifest entry for ${rel}`).toBeDefined();
      expect(entry?.kind).toBe(xc.kind);
      expect(entry?.name).toBe(xc.name);
      expect(entry?.version).toBe(xc.version);
    }
  });

  it("manifest.json on disk matches the exported manifest", async () => {
    const onDisk = JSON.parse(
      await readFile(path.join(REPO_ROOT, "contracts/generated/manifest.json"), "utf8"),
    );
    expect(onDisk.contracts).toEqual(JSON.parse(JSON.stringify(NEUTRAL_CONTRACT_MANIFEST)));
  });

  it("the generated target is reachable through @kpss/contracts", () => {
    expect(generated.NEUTRAL_CONTRACT_MANIFEST).toBeDefined();
    expect(generated.NEUTRAL_CONTRACT_MANIFEST.length).toBe(5);
    expect(NEUTRAL_CONTRACT_MANIFEST.map((e) => e.kind).sort()).toEqual([
      "command",
      "event",
      "event-envelope",
      "query",
      "shared",
    ]);
  });
});
