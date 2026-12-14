/**
 * @fileoverview Parity + hardening harness for the language-neutral contract
 * pipeline (roadmap §M9.1 / §M11 deliverable 1), including the full Codex
 * remediation coverage (H1–H3, M1–M5).
 *
 * Runtime companion to the compile-time lock in `../neutral-parity.ts`.
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, cp, readdir, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  loadRegistry,
  assertRegistryCoverage,
  SCHEMA_ROOT,
} from "../../../../contracts/codegen/registry.mjs";
import { bundleSchema } from "../../../../contracts/codegen/bundle.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { buildIR } from "../../../../contracts/codegen/ir.mjs";
import { emitNeutralTargets } from "../../../../contracts/codegen/emit.mjs";
import { javaStringLiteral, kotlinStringLiteral, goStringLiteral } from "../../../../contracts/codegen/strings.mjs";
import { auditGenerated, generateAll, generateRelative, normalise, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { generated } from "../index.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import type {
  DueReviewsSummaryDto,
  SrItemDto,
  SubmitSrReviewRequest,
  SubmitSrReviewResponse,
} from "../progress.js";
import type { EventEnvelope } from "../events.js";
import {
  createEnrichedEventEnvelope,
  createEventEnvelope,
  isEnrichedEventEnvelope,
  upgradeLegacyEventEnvelope,
  validateEventEnvelope,
} from "../events.js";
import { isValidTraceparent, parseTraceparent } from "../trace.js";
import {
  validateStudySessionCompletedV2Event,
  isStudySessionCompletedV2Payload,
  isStudySessionCurriculumKey,
  STUDY_SESSION_COMPLETED_V2_EVENT_VERSION,
} from "../study-session-events.js";

// --- helpers ----------------------------------------------------------------

const UUID_A = "00000000-0000-4000-8000-000000000001";
const UUID_B = "00000000-0000-4000-8000-000000000002";
const UUID_C = "00000000-0000-4000-8000-000000000003";

const tmpDirs: string[] = [];
async function schemaSandbox(mutate: (root: string) => Promise<void>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "kpss-contracts-"));
  tmpDirs.push(dir);
  const root = path.join(dir, "schema");
  await cp(SCHEMA_ROOT, root, { recursive: true });
  await mutate(root);
  return root;
}
afterAll(async () => {
  await Promise.all(tmpDirs.map((d) => rm(d, { recursive: true, force: true })));
});

async function expectSchemaThrows(mutate: (root: string) => Promise<void>, matcher: RegExp) {
  const root = await schemaSandbox(mutate);
  let err: unknown;
  try {
    await bundleSchema(root);
  } catch (e) {
    err = e;
  }
  expect(err, "expected the pipeline to fail closed").toBeDefined();
  expect(String((err as Error).message)).toMatch(matcher);
}

// legacy-typed synthetic fixtures ------------------------------------------------

const legacySrItem: SrItemDto = {
  id: UUID_A,
  userId: UUID_B,
  refType: "konu",
  topicId: UUID_A,
  wrongAnswerId: null,
  currentStep: 7,
  nextReviewDate: "2026-09-07",
  status: "aktif",
  lapseCount: 0,
  createdAt: "2026-09-07T12:00:00.000Z",
};
const legacyEvent: EventEnvelope<{ studySessionId: string; userId: string; subjectId: string; topicId: string | null }> = {
  eventId: UUID_A,
  type: "study.session.completed",
  version: "1.0.0",
  occurredAt: "2026-09-07T12:00:00.000Z",
  traceId: "trace-synthetic",
  producer: "kpss-core",
  payload: { studySessionId: UUID_A, userId: UUID_B, subjectId: UUID_C, topicId: null },
};
// study.session.completed v2 — the CURRENT authoritative Progress producer shape:
// strict enriched envelope, `producer: kpss-progress-api`, version 2.x, and a
// payload whose subject/topic ids are canonical `@kpss/curriculum` string keys
// (CURRICULUM-IDENTITY-NORMALIZE-A), NOT the Core UUIDs v1 modelled.
const v2ProgressEvent = {
  eventId: UUID_A,
  type: "study.session.completed",
  version: "2.0.0",
  occurredAt: "2026-09-07T12:00:00.000Z",
  traceId: "req-root-progress-1",
  producer: "kpss-progress-api",
  payload: { studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik", topicId: "paragraf" },
  correlationId: "req-root-progress-1",
  causationId: null,
  aggregateType: "study_session",
  aggregateId: UUID_A,
};
// the same real Progress payload — used to prove it FAILS v1 and PASSES v2.
const progressCurriculumPayload = { studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik", topicId: "paragraf" };
const legacySubmitReq: SubmitSrReviewRequest = { srItemId: UUID_A, result: "hatirladim" };
const legacySubmitRes: SubmitSrReviewResponse = {
  srItemId: UUID_A,
  stepBefore: 3,
  stepAfter: 7,
  statusAfter: "aktif",
  nextReviewDate: "2026-09-21",
};
const legacyDueSummary: DueReviewsSummaryDto = {
  dueTodayCount: 1,
  overdueCount: 0,
  totalActiveCount: 1,
  items: [legacySrItem],
};

// ===========================================================================

describe("neutral contract pipeline — canonical source & standards resolution (H1)", () => {
  it("every module has a canonical $id that matches its path", async () => {
    const reg = await loadRegistry();
    for (const m of reg.modules) {
      expect(m.id).toBe(`https://contracts.kpss-os.dev/schema/${m.relpath}`);
      expect(m.doc.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    }
  });

  it("the COMPLETE graph resolves under a standards-compliant Draft 2020-12 resolver (no bundler)", async () => {
    const { validateAggregate, ajv } = await resolveGraph();
    expect(typeof validateAggregate).toBe("function");
    // A standards resolver can dereference every cross-resource $id.
    const ev = ajv.getSchema(
      "https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json#/$defs/StudySessionCompletedEvent",
    )!;
    expect(ev(legacyEvent)).toBe(true);
  });

  it("rejects a cross-resource $ref to a FOREIGN / unregistered resource (fail closed)", async () => {
    await expectSchemaThrows(async (root) => {
      const p = path.join(root, "shared/sr-item.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem.properties.id = { $ref: "https://evil.example.com/attacker.json#/$defs/Uuid" };
      await writeFile(p, JSON.stringify(doc, null, 2));
    }, /FOREIGN|foreign|unregistered/);
  });

  it("rejects a cross-resource $ref to an unknown resource path under the canonical base", async () => {
    await expectSchemaThrows(async (root) => {
      const p = path.join(root, "shared/sr-item.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem.properties.id = {
        $ref: "https://contracts.kpss-os.dev/schema/shared/does-not-exist.v1.json#/$defs/Uuid",
      };
      await writeFile(p, JSON.stringify(doc, null, 2));
    }, /unregistered|foreign|does-not-exist/);
  });

  it("rejects a $ref to an unknown $defs name in a registered resource", async () => {
    await expectSchemaThrows(async (root) => {
      const p = path.join(root, "shared/sr-item.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem.properties.status = {
        $ref: "https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/NoSuchDef",
      };
      await writeFile(p, JSON.stringify(doc, null, 2));
    }, /no \$defs\/NoSuchDef|no such definition/i);
  });

  it("rejects a duplicate $defs name across two resources (fail closed)", async () => {
    await expectSchemaThrows(async (root) => {
      const p = path.join(root, "shared/scalars.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem = { title: "SrItem", type: "string" };
      await writeFile(p, JSON.stringify(doc, null, 2));
    }, /duplicate \$defs name/);
  });

  it("keeps $ref sibling semantics CONJUNCTIVE — a sibling cannot override the referenced target", async () => {
    // sr-item.status refs SrItemStatus (enum). Add a sibling `minLength` — 2020-12
    // conjunction means the value must satisfy BOTH the enum AND minLength, it
    // must NOT silently become a plain string.
    const root = await schemaSandbox(async (r) => {
      const p = path.join(r, "shared/sr-item.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem.properties.status = {
        $ref: "#/$defs/SrItemStatus",
        description: "with a sibling annotation",
      };
      await writeFile(p, JSON.stringify(doc, null, 2));
    });
    const bundled = (await bundleSchema(root)) as unknown as {
      $defs: Record<string, { properties: Record<string, { $ref?: string; description?: string }> }>;
    };
    const statusSchema = bundled.$defs.SrItem.properties.status;
    // the bundled node still carries the $ref (not merged / flattened away)
    expect(statusSchema.$ref).toBe("#/$defs/SrItemStatus");
    expect(statusSchema.description).toBe("with a sibling annotation");
    // and validation is still the enum's — "bogus" fails.
    const ajv = new Ajv2020({ strict: false });
    addFormats(ajv);
    const v = ajv.compile(bundled);
    expect(v({ ...bundledAggregateFixture(), srItem: { ...legacySrItem, status: "bogus" } })).toBe(false);
  });

  it("rejects an inlined-scalar $ref that carries a CONSTRAINING (non-annotation) sibling", async () => {
    await expectSchemaThrows(async (root) => {
      const p = path.join(root, "shared/sr-item.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem.properties.id = {
        $ref: "https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/Uuid",
        maxLength: 4,
      };
      await writeFile(p, JSON.stringify(doc, null, 2));
    }, /non-annotation sibling/);
  });
});

function bundledAggregateFixture() {
  return {
    eventEnvelope: legacyEvent,
    srItem: legacySrItem,
    studySessionCompletedEvent: legacyEvent,
    studySessionCompletedEventV2: v2ProgressEvent,
    submitSrReviewRequest: legacySubmitReq,
    submitSrReviewResponse: legacySubmitRes,
    getDueReviewsSummaryRequest: {},
    getDueReviewsSummaryResponse: legacyDueSummary,
  };
}

describe("neutral contract pipeline — registry coverage (M1)", () => {
  it("discovered resources === resources reachable from index.json", async () => {
    const reg = await loadRegistry();
    const cov = assertRegistryCoverage(reg);
    expect(cov.resourceCount).toBe(reg.modules.length);
  });

  it("an UNREGISTERED canonical schema (not reachable from index.json) fails coverage", async () => {
    const root = await schemaSandbox(async (r) => {
      await writeFile(
        path.join(r, "shared/orphan.v1.json"),
        JSON.stringify(
          {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            $id: "https://contracts.kpss-os.dev/schema/shared/orphan.v1.json",
            $defs: { Orphan: { title: "Orphan", type: "string" } },
          },
          null,
          2,
        ),
      );
    });
    const reg = await loadRegistry(root);
    expect(() => assertRegistryCoverage(reg)).toThrow(/orphan canonical schema/i);
  });

  it("a canonical schema whose $id does not match its path fails registration", async () => {
    const root = await schemaSandbox(async (r) => {
      const p = path.join(r, "shared/scalars.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$id = "https://contracts.kpss-os.dev/schema/shared/scalars-WRONG.v1.json";
      await writeFile(p, JSON.stringify(doc, null, 2));
    });
    await expect(loadRegistry(root)).rejects.toThrow(/unregistered or misplaced schema/i);
  });

  it("index.json referencing a missing resource fails coverage", async () => {
    const root = await schemaSandbox(async (r) => {
      const p = path.join(r, "index.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.properties.ghost = { $ref: "https://contracts.kpss-os.dev/schema/shared/ghost.v1.json#/$defs/Ghost" };
      doc.required.push("ghost");
      await writeFile(p, JSON.stringify(doc, null, 2));
    });
    const reg = await loadRegistry(root);
    expect(() => assertRegistryCoverage(reg)).toThrow(/unregistered|foreign|ghost/i);
  });
});

describe("neutral contract pipeline — codegen freshness, determinism, orphans (M1/PART14)", () => {
  let files: Map<string, string>;
  beforeAll(async () => {
    files = await generateAll();
  });

  it("committed generated output is present + current (no stale)", async () => {
    const bad: string[] = [];
    for (const [absPath, want] of files) {
      let got: string | null = null;
      try {
        got = normalise(await readFile(absPath, "utf8"));
      } catch {
        got = null;
      }
      if (got !== want) bad.push(path.relative(REPO_ROOT, absPath).replace(/\\/g, "/"));
    }
    expect(bad, `run \`npm run contracts:generate\`: ${bad.join(", ")}`).toEqual([]);
  });

  it("is byte-identical across two clean generations", async () => {
    const a = await generateAll();
    const b = await generateAll();
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    for (const [k, v] of a) expect(b.get(k)).toBe(v);
  });

  it("emits a target for every runtime the roadmap names", () => {
    const rels = [...files.keys()].map((p) => path.relative(REPO_ROOT, p).replace(/\\/g, "/"));
    expect(rels).toEqual(
      expect.arrayContaining([
        "packages/contracts/src/generated/contracts.ts",
        "contracts/generated/java/dev/kpssos/contracts/generated/SrItem.java",
        "contracts/generated/kotlin/Contracts.kt",
        "contracts/generated/go/contracts.go",
      ]),
    );
  });

  it("no output contains an absolute path / username / CRLF; determinism is proven above", () => {
    for (const [p, content] of files) {
      expect(content, p).not.toMatch(/[A-Za-z]:[\\/]Users[\\/]|\/home\/[a-z]+\/|\/Users\/[a-z]+\//i);
      expect(content, p).not.toContain("\r\n");
      expect(content.endsWith("\n"), p).toBe(true);
    }
  });
});

describe("neutral contract pipeline — contracts:check fails closed in isolation (PART 15)", () => {
  let expected: Map<string, string>;
  const GEN_SUBTREES = ["contracts/generated", "packages/contracts/src/generated"];

  beforeAll(async () => {
    expected = await generateRelative();
  });

  async function sandbox(): Promise<string> {
    const base = await mkdtemp(path.join(os.tmpdir(), "kpss-check-"));
    tmpDirs.push(base);
    for (const sub of GEN_SUBTREES) {
      await cp(path.join(REPO_ROOT, sub), path.join(base, sub), { recursive: true });
    }
    return base;
  }

  it("clean copy → no problems, and the audit performs ZERO writes", async () => {
    const base = await sandbox();
    const hashBefore = createSubtreeHash(base);
    expect(await auditGenerated(expected, base)).toEqual([]);
    expect(await createSubtreeHash(base)).toBe(await hashBefore);
  });

  it("stale (modified) generated output → FAIL", async () => {
    const base = await sandbox();
    const f = path.join(base, "contracts/generated/go/contracts.go");
    await writeFile(f, (await readFile(f, "utf8")) + "\n// tampered\n");
    expect((await auditGenerated(expected, base)).join("\n")).toMatch(/STALE\s+contracts\/generated\/go\/contracts\.go/);
  });

  it("missing expected generated output → FAIL", async () => {
    const base = await sandbox();
    await rm(path.join(base, "packages/contracts/src/generated/manifest.ts"));
    expect((await auditGenerated(expected, base)).join("\n")).toMatch(/MISSING\s+packages\/contracts\/src\/generated\/manifest\.ts/);
  });

  it("orphan generated output → FAIL", async () => {
    const base = await sandbox();
    await writeFile(path.join(base, "packages/contracts/src/generated/orphan.ts"), "export const junk = 1;\n");
    await writeFile(path.join(base, "contracts/generated/java/dev/kpssos/contracts/generated/Orphan.java"), "package x;\n");
    const out = (await auditGenerated(expected, base)).join("\n");
    expect(out).toMatch(/ORPHAN\s+packages\/contracts\/src\/generated\/orphan\.ts/);
    expect(out).toMatch(/ORPHAN\s+contracts\/generated\/java\/.*Orphan\.java/);
  });

  it("a canonical schema change without regeneration → the audit reports STALE against the committed tree", async () => {
    const schemaRoot = await schemaSandbox(async (r) => {
      const p = path.join(r, "shared/sr-item.v1.json");
      const doc = JSON.parse(await readFile(p, "utf8"));
      doc.$defs.SrItem.properties.extraNote = { type: "string", description: "new optional field" };
      await writeFile(p, JSON.stringify(doc, null, 2));
    });
    const mutatedExpected = await generateRelative(schemaRoot);
    expect(mutatedExpected.get("contracts/generated/kotlin/Contracts.kt")).toContain("extraNote");
    const problems = (await auditGenerated(mutatedExpected, REPO_ROOT)).join("\n");
    expect(problems).toMatch(/STALE\s+contracts\/generated\/kotlin\/Contracts\.kt/);
    expect(problems).toMatch(/STALE\s+packages\/contracts\/src\/generated\/contracts\.ts/);
  });
});

async function createSubtreeHash(base: string): Promise<string> {
  const h = createHash("sha256");
  const walk = async (d: string) => {
    for (const e of (await readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else h.update(path.relative(base, p)).update(await readFile(p));
    }
  };
  await walk(base);
  return h.digest("hex");
}

describe("neutral contract pipeline — legacy ↔ generated data parity (M4)", () => {
  let g: Awaited<ReturnType<typeof resolveGraph>>;
  beforeAll(async () => {
    g = await resolveGraph();
  });
  const def = (rel: string, name: string) => g.def(rel, name);

  it("a legacy-typed value validates against the neutral schema (no field loss)", () => {
    expect(def("shared/sr-item.v1.json", "SrItem")(legacySrItem)).toBe(true);
    expect(def("events/study-session-completed.v1.json", "StudySessionCompletedEvent")(legacyEvent)).toBe(true);
    expect(def("commands/progress.submit-sr-review.v1.json", "SubmitSrReviewRequest")(legacySubmitReq)).toBe(true);
    expect(def("commands/progress.submit-sr-review.v1.json", "SubmitSrReviewResponse")(legacySubmitRes)).toBe(true);
    expect(def("queries/progress.get-due-reviews-summary.v1.json", "GetDueReviewsSummaryResponse")(legacyDueSummary)).toBe(true);
  });

  it("preserves required vs optional semantics", () => {
    const srItem = def("shared/sr-item.v1.json", "SrItem");
    const without = (k: keyof SrItemDto) => {
      const c: Record<string, unknown> = { ...legacySrItem };
      delete c[k];
      return c;
    };
    expect(srItem(without("id"))).toBe(false);
    expect(srItem(without("topicId"))).toBe(true);
    expect(def("commands/progress.submit-sr-review.v1.json", "SubmitSrReviewRequest")({ srItemId: UUID_A })).toBe(false);
  });

  it("preserves enum + discriminant + const wire values", () => {
    const srItem = def("shared/sr-item.v1.json", "SrItem");
    expect(srItem({ ...legacySrItem, refType: "bogus" })).toBe(false);
    expect(srItem({ ...legacySrItem, currentStep: 5 })).toBe(false);
    expect(def("commands/progress.submit-sr-review.v1.json", "SubmitSrReviewRequest")({ srItemId: UUID_A, result: "maybe" })).toBe(false);
    expect(
      def("events/study-session-completed.v1.json", "StudySessionCompletedEvent")({ ...legacyEvent, type: "study.session.other" }),
    ).toBe(false);
  });

  it("is a tolerant reader — unknown additive fields do not fail validation", () => {
    expect(def("shared/sr-item.v1.json", "SrItem")({ ...legacySrItem, futureV1_1Field: "ok" })).toBe(true);
  });
});

describe("neutral contract pipeline — M3: contract major ↔ envelope semver major", () => {
  let ev: (v: unknown) => boolean;
  beforeAll(async () => {
    const g = await resolveGraph();
    const validate = g.def("events/study-session-completed.v1.json", "StudySessionCompletedEvent");
    ev = (version: unknown) => validate({ ...legacyEvent, version }) as boolean;
  });

  it("the schema mechanically pins the envelope MAJOR to x-contract.version", async () => {
    const reg = await loadRegistry();
    const evt = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json")!;
    const major = evt.xContract.version;
    const pat = evt.doc.$defs.StudySessionCompletedEnvelopeVersion.pattern;
    expect(pat).toBe(`^${major}\\.\\d+\\.\\d+$`);
    expect(evt.xContract.envelopeMajor).toBe(major);
  });

  it("v1 + 1.0.0 → PASS, v1 + 1.7.3 → PASS", () => {
    expect(ev("1.0.0")).toBe(true);
    expect(ev("1.7.3")).toBe(true);
  });

  it("v1 + 2.0.0 → FAIL, v1 + 999.0.0 → FAIL", () => {
    expect(ev("2.0.0")).toBe(false);
    expect(ev("999.0.0")).toBe(false);
    expect(ev("1.0")).toBe(false);
  });
});

describe("neutral contract pipeline — M4: real study.session.completed outbox fact", () => {
  // Hermetic proof against the ACTUAL trigger definition (migration 0043) — the
  // source of truth for what the runtime persists. A DB-backed conformance check
  // is added to src/db/__tests__/domain-outbox.integration.test.ts (28).
  let triggerSql: string;
  let studySessionsSchema: string;
  beforeAll(async () => {
    triggerSql = await readFile(path.join(REPO_ROOT, "src/db/migrations/0043_domain_outbox.sql"), "utf8");
    studySessionsSchema = await readFile(path.join(REPO_ROOT, "src/db/schema/study-sessions.ts"), "utf8");
  });

  it("the trigger emits exactly the canonical event_type", async () => {
    const reg = await loadRegistry();
    const evt = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json")!;
    const fn = triggerSql.match(/trg_study_sessions_outbox_insert\(\)[\s\S]*?\$\$;/)![0];
    expect(fn).toContain(`'${evt.xContract.eventType}'`);
    expect(evt.xContract.eventType).toBe("study.session.completed");
  });

  it("the trigger payload keys match StudySessionCompletedPayload exactly", async () => {
    const g = await resolveGraph();
    const fn = triggerSql.match(/trg_study_sessions_outbox_insert\(\)[\s\S]*?\$\$;/)![0];
    const jsonb = fn.match(/jsonb_build_object\(([\s\S]*?)\)\s*\)/)![1];
    const triggerKeys = [...jsonb.matchAll(/'([a-zA-Z]+)'\s*,/g)].map((m) => m[1]).sort();

    const reg = await loadRegistry();
    const payloadDef = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json")!.doc.$defs
      .StudySessionCompletedPayload;
    expect(triggerKeys).toEqual(Object.keys(payloadDef.properties).sort());
    expect(triggerKeys).toEqual(payloadDef.required.slice().sort());

    // and the actual mapped columns validate
    const validate = g.def("events/study-session-completed.v1.json", "StudySessionCompletedPayload");
    expect(validate({ studySessionId: UUID_A, userId: UUID_B, subjectId: UUID_C, topicId: UUID_A })).toBe(true);
    expect(validate({ studySessionId: UUID_A, userId: UUID_B, subjectId: UUID_C, topicId: null })).toBe(true); // nullable
  });

  it("topicId nullability matches the study_sessions.topic_id column (nullable)", () => {
    // subject_id is .notNull(); topic_id is NOT — matches topicId: ["string","null"].
    expect(studySessionsSchema).toMatch(/subjectId:\s*uuid\("subject_id"\)\s*\.notNull\(\)/);
    expect(studySessionsSchema).toMatch(/topicId:\s*uuid\("topic_id"\)\.references/);
    expect(studySessionsSchema).not.toMatch(/topicId:\s*uuid\("topic_id"\)[\s\S]{0,40}\.notNull\(\)/);
  });
});

describe("neutral contract pipeline — M5: Java/Kotlin/Go semantic gates", () => {
  const GEN = path.join(REPO_ROOT, "contracts/generated");
  let java: Record<string, string>;
  let kotlin: string;
  let go: string;
  let ir: ReturnType<typeof buildIR>;

  beforeAll(async () => {
    const jdir = path.join(GEN, "java/dev/kpssos/contracts/generated");
    java = {};
    for (const name of [
      "EventEnvelope",
      "SrItem",
      "SrRefType",
      "SrStep",
      "SrReviewResult",
      "StudySessionCompletedEventType",
      "StudySessionCompletedPayload",
      "SubmitSrReviewResponse",
    ]) {
      java[name] = await readFile(path.join(jdir, `${name}.java`), "utf8");
    }
    kotlin = await readFile(path.join(GEN, "kotlin/Contracts.kt"), "utf8");
    go = await readFile(path.join(GEN, "go/contracts.go"), "utf8");
    ir = buildIR(await bundleSchema());
  });

  it("Java is a valid source layout — one public top-level type per file, one package decl", () => {
    for (const [name, src] of Object.entries(java)) {
      expect(src.match(/^package /gm) ?? [], name).toHaveLength(1);
      const publicTop = src.match(/^public (final class|enum|class|interface) (\w+)/gm) ?? [];
      expect(publicTop, name).toHaveLength(1);
      expect(publicTop[0], name).toContain(name);
      expect(src, name).toMatch(/^package dev\.kpssos\.contracts\.generated;$/m);
    }
  });

  it("Kotlin + Java enums preserve EXACT schema wire literals with a reversible mapping (H3)", () => {
    for (const wire of ["unuttum", "kismen", "hatirladim", "aktif", "kalici", "donduruldu", "konu", "yanlis"]) {
      expect(kotlin, `kotlin missing wire "${wire}"`).toContain(`("${wire}")`);
      expect(go, `go missing wire "${wire}"`).toContain(`= "${wire}"`);
    }
    expect(java.SrReviewResult).toContain('Unuttum("unuttum")');
    expect(java.SrReviewResult).toContain('return v;'); // fromWire mapping present
    expect(kotlin).toContain("fun fromWire(value: String): SrReviewResult");
    expect(kotlin).toMatch(/enum class SrReviewResult\(val wireValue: String\)/);
    // discriminant const literal exact
    expect(kotlin).toContain('StudySessionCompleted("study.session.completed")');
    expect(go).toContain('StudySessionCompletedEventType = "study.session.completed"');
    expect(java.StudySessionCompletedEventType).toContain('("study.session.completed")');
  });

  it("integer enum exposes its exact allowed value set in every target", () => {
    expect(java.SrStep).toContain("ALLOWED = { 1, 3, 7, 14, 30 }");
    expect(kotlin).toContain("longArrayOf(1, 3, 7, 14, 30)");
    expect(go).toContain("SrStepAllowed = []int64{1, 3, 7, 14, 30}");
  });

  it("required / optional / nullable is machine-readable + consistent with the IR", () => {
    type IrField = { name: string; required: boolean; nullable: boolean };
    const srItem = ir.types.find((t: { name: string }) => t.name === "SrItem") as { fields: IrField[] };
    const byName: Record<string, IrField> = Object.fromEntries(srItem.fields.map((f) => [f.name, f]));
    // required non-null
    expect(byName.id.required && !byName.id.nullable).toBe(true);
    expect(go).toMatch(/ID\s+string\s+`json:"id"`\s+\/\/ required/);
    expect(kotlin).toMatch(/val id: String, \/\/ required/);
    // optional + nullable
    expect(!byName.topicId.required && byName.topicId.nullable).toBe(true);
    expect(go).toMatch(/TopicID\s+\*string\s+`json:"topicId,omitempty"`\s+\/\/ optional, nullable/);
    expect(kotlin).toMatch(/val topicId: String\? = null, \/\/ optional, nullable/);
    // required + nullable (event payload topicId)
    expect(go).toMatch(/TopicID\s+\*string\s+`json:"topicId"`\s+\/\/ required, nullable/);
    expect(kotlin).toMatch(/val topicId: String\? \/\/ required, nullable/);
  });

  it("numeric fields stay numeric; the open payload slot stays open", () => {
    expect(go).toMatch(/LapseCount\s+int64/);
    expect(kotlin).toMatch(/val lapseCount: Long/);
    expect(java.SubmitSrReviewResponse).toMatch(/private long stepBefore;/);
    expect(go).toMatch(/Payload\s+interface\{\}\s+`json:"payload"`/);
    expect(kotlin).toMatch(/val payload: Any\?,? \/\/ required/);
    expect(java.EventEnvelope).toMatch(/private Object payload;/);
  });

  it("UUID / date fields use the wire representation (string) uniformly", () => {
    expect(go).toMatch(/CreatedAt\s+string/);
    expect(kotlin).toMatch(/val createdAt: String/);
    expect(java.SrItem).toMatch(/private String createdAt;/);
  });

  it("opportunistic native compile (javac / kotlinc / go) — skips cleanly when the toolchain is absent", async () => {
    const onPath = (cmd: string) =>
      spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" }).status === 0;

    const javaFiles: string[] = [];
    const collect = async (d: string) => {
      for (const e of await readdir(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) await collect(p);
        else if (e.name.endsWith(".java")) javaFiles.push(p);
      }
    };
    await collect(path.join(GEN, "java"));
    expect(javaFiles.length).toBeGreaterThan(10);

    if (onPath("javac")) {
      const out = await mkdtemp(path.join(os.tmpdir(), "kpss-javac-"));
      tmpDirs.push(out);
      // @argfile: the absolute paths of 300+ generated files exceed the Windows 32 767-char command line (W11-C, 2026-11-18)
      const argFile = path.join(out, "javac-sources.txt");
      await writeFile(argFile, javaFiles.map((f) => `"${f.split(path.sep).join("/")}"`).join("\n"), "utf8");
      const res = spawnSync("javac", ["-d", out, `@${argFile}`], { encoding: "utf8" });
      expect(res.status, `javac:\n${res.stderr}`).toBe(0);
    }
    if (onPath("go")) {
      const res = spawnSync("go", ["vet", path.join(GEN, "go/contracts.go")], { encoding: "utf8" });
      expect(res.status, `go vet:\n${res.stderr}`).toBe(0);
    } else if (process.env.W12_GO_REQUIRED === "1") {
      throw new Error("go toolchain required (W12-HUM-GO)");
    }
    // No native toolchain in this environment -> the structural gates above are
    // the enforcement (Codex M5 explicitly permits this; availability is reported).
  });

  it("the M5 semantic gates are fail-closed — each mutation trips its assertion", () => {
    const fails = (fn: () => void) => {
      let threw = false;
      try {
        fn();
      } catch {
        threw = true;
      }
      return threw;
    };
    // 1. removed Kotlin wireValue mapping
    expect(fails(() => expect(kotlin.replace(/val wireValue: String/g, "")).toMatch(/enum class SrReviewResult\(val wireValue: String\)/))).toBe(true);
    // 2. changed Java wire literal
    expect(fails(() => expect(java.SrReviewResult.replace('"unuttum"', '"UNUTTUM"')).toContain('Unuttum("unuttum")'))).toBe(true);
    // 3. removed Go typed constant
    expect(fails(() => expect(go.replace(/SrReviewResultHatirladim.*\n/, "")).toContain('SrReviewResultHatirladim SrReviewResult = "hatirladim"'))).toBe(true);
    // 4. broken optional/nullable marker — applied to EVERY occurrence (`g`): since W4-N the flat
    //    `ReviewItemState` record also renders an optional nullable `topicId`, so a first-match-only
    //    mutation would leave a matching line behind and the gate would no longer bite.
    expect(fails(() => expect(go.replace(/(TopicID\s+\*string\s+`json:"topicId,omitempty"`\s+\/\/ optional), nullable/g, "$1")).toMatch(/TopicID\s+\*string\s+`json:"topicId,omitempty"`\s+\/\/ optional, nullable/))).toBe(true);
    // 5. broken integer allowed set
    expect(fails(() => expect(java.SrStep.replace("{ 1, 3, 7, 14, 30 }", "{ 1, 3, 7 }")).toContain("ALLOWED = { 1, 3, 7, 14, 30 }"))).toBe(true);
  });
});

describe("neutral contract pipeline — generic enum wire emission (2nd Codex audit)", () => {
  // Synthetic attack enum — NOT a real business contract. Covers identifier
  // collisions, reserved words, and every literal-escaping hazard.
  const ATTACK = [
    "foo-bar",
    "foo_bar",
    "Foo Bar",
    "value.with.dot",
    "class",
    "type",
    "when",
    'quote"value',
    "back\\slash",
    "dollar$value",
    "line\nbreak",
    "carriage\rret",
    "tab\there",
    "UPPER_CASE",
    "nul byte",
    "astral\u{1F4A5}plosion",
    "",
  ];
  const attackIr = () =>
    buildIR({
      $schema: "x",
      $id: "x",
      title: "T",
      description: "d",
      type: "object",
      properties: {},
      required: [],
      $defs: { Attack: { title: "Attack", type: "string", enum: ATTACK, description: "synthetic attack enum" } },
    });

  type Member = { constName: string; wire: string };
  const members = (): Member[] => (attackIr().types.find((t: { name: string }) => t.name === "Attack") as { members: Member[] }).members;

  // spec-correct inverse of the emitters, for a real byte-for-byte round trip
  const unhex = (h: string) => String.fromCodePoint(parseInt(h, 16));
  const parseJavaOrKotlin = (lit: string) => {
    const body = lit.slice(1, -1);
    let out = "";
    for (let i = 0; i < body.length; i++) {
      if (body[i] !== "\\") {
        out += body[i];
        continue;
      }
      const n = body[++i];
      if (n === "u") {
        out += unhex(body.slice(i + 1, i + 5));
        i += 4;
      } else out += { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", '"': '"', "\\": "\\", $: "$" }[n] ?? n;
    }
    return out;
  };
  const parseGo = (lit: string) => {
    const body = lit.slice(1, -1);
    let out = "";
    for (let i = 0; i < body.length; i++) {
      if (body[i] !== "\\") {
        out += body[i];
        continue;
      }
      const n = body[++i];
      if (n === "x") {
        out += unhex(body.slice(i + 1, i + 3));
        i += 2;
      } else if (n === "u") {
        out += unhex(body.slice(i + 1, i + 5));
        i += 4;
      } else if (n === "U") {
        out += unhex(body.slice(i + 1, i + 9));
        i += 8;
      } else out += { a: "\x07", b: "\b", t: "\t", n: "\n", v: "\v", f: "\f", r: "\r", '"': '"', "\\": "\\" }[n] ?? n;
    }
    return out;
  };

  it("(collision) distinct wire literals never collapse to the same identifier — deterministic + order-free", () => {
    const ms = members();
    const names = ms.map((m) => m.constName);
    expect(new Set(names).size, names.join(",")).toBe(names.length);
    // foo-bar / foo_bar / Foo Bar collide on base -> all three get a hash suffix
    const collided = ms.filter((m) => ["foo-bar", "foo_bar", "Foo Bar"].includes(m.wire)).map((m) => m.constName);
    expect(new Set(collided).size).toBe(3);
    expect(collided.every((n) => /^FooBar_h[0-9a-f]{8}$/.test(n))).toBe(true);
    // order-independence: reversing the enum reverses order but keeps identifiers
    const rev = buildIR({
      $schema: "x", $id: "x", title: "T", description: "d", type: "object", properties: {}, required: [],
      $defs: { Attack: { title: "Attack", type: "string", enum: [...ATTACK].reverse() } },
    });
    const revNames = new Set(((rev.types.find((t: { name: string }) => t.name === "Attack") as { members: Member[] }).members).map((m) => m.constName));
    expect(revNames).toEqual(new Set(names));
  });

  it("(keywords) a wire literal that normalises to a reserved word yields a valid non-keyword identifier", () => {
    const byWire = Object.fromEntries(members().map((m) => [m.wire, m.constName]));
    for (const kw of ["class", "type", "when"]) {
      expect(byWire[kw]).toBe(`${kw[0].toUpperCase()}${kw.slice(1)}_`);
      expect(/^[A-Za-z][A-Za-z0-9_]*$/.test(byWire[kw])).toBe(true);
    }
  });

  it("(java escaping) every generated Java string literal is valid + round-trips byte-for-byte", () => {
    for (const m of members()) {
      const lit = javaStringLiteral(m.wire);
      expect(lit.startsWith('"') && lit.endsWith('"')).toBe(true);
      expect(lit.slice(1, -1)).not.toMatch(/(^|[^\\])(\\\\)*"/); // no unescaped quote
      expect(lit.slice(1, -1)).not.toMatch(/[\n\r]/); // no raw newline
      expect(parseJavaOrKotlin(lit)).toBe(m.wire);
    }
  });

  it("(kotlin escaping) valid literal, no live $-interpolation, round-trips byte-for-byte", () => {
    for (const m of members()) {
      const lit = kotlinStringLiteral(m.wire);
      expect(lit.slice(1, -1)).not.toMatch(/(^|[^\\])(\\\\)*\$/); // $ always escaped
      expect(lit.slice(1, -1)).not.toMatch(/[\n\r]/);
      expect(parseJavaOrKotlin(lit)).toBe(m.wire);
    }
  });

  it("(go escaping) valid interpreted literal, round-trips byte-for-byte", () => {
    for (const m of members()) {
      const lit = goStringLiteral(m.wire);
      expect(lit.slice(1, -1)).not.toMatch(/(^|[^\\])(\\\\)*"/);
      expect(lit.slice(1, -1)).not.toMatch(/[\n\r]/);
      expect(parseGo(lit)).toBe(m.wire);
    }
  });

  it("(emitted source) the attack enum produces syntactically-safe declarations in all three targets", () => {
    const files = emitNeutralTargets(attackIr(), { block: "/* b */", line: "// b" });
    const java = [...files].find(([k]) => k.endsWith("Attack.java"))![1];
    const kt = [...files].find(([k]) => k.endsWith("Contracts.kt"))![1];
    const go = [...files].find(([k]) => k.endsWith("contracts.go"))![1];

    const MEMBER = /^ {4}([A-Za-z_]\w*)\((?:"(?:[^"\\]|\\.)*")\)[,;]$/gm;
    // Java: exactly ATTACK.length distinct enum constants, each a valid literal
    const javaConsts = [...java.matchAll(MEMBER)].map((x) => x[1]);
    expect(new Set(javaConsts).size).toBe(javaConsts.length);
    expect(javaConsts.length).toBe(ATTACK.length);
    // Kotlin: same
    const ktConsts = [...kt.matchAll(MEMBER)].map((x) => x[1]);
    expect(new Set(ktConsts).size).toBe(ktConsts.length);
    expect(ktConsts.length).toBe(ATTACK.length);
    // Go: distinct typed consts, one per wire value
    const goConsts = [...go.matchAll(/^\tAttack(\w+)\s+Attack = "(?:[^"\\]|\\.)*"$/gm)].map((x) => x[1]);
    expect(new Set(goConsts).size).toBe(goConsts.length);
    expect(goConsts.length).toBe(ATTACK.length);
  });

  it("(no regression) current business enum wire literals are unchanged + exact", async () => {
    const ir = buildIR(await bundleSchema());
    const wanted: Record<string, string[]> = {
      SrReviewResult: ["unuttum", "kismen", "hatirladim"],
      SrRefType: ["konu", "yanlis"],
      SrItemStatus: ["aktif", "kalici", "donduruldu"],
      StudySessionCompletedEventType: ["study.session.completed"],
    };
    for (const [name, wires] of Object.entries(wanted)) {
      const t = ir.types.find((x: { name: string }) => x.name === name) as { members: Member[] };
      expect(t.members.map((m) => m.wire)).toEqual(wires);
      // bare PascalCase identifier, no hash suffix, no trailing underscore
      for (const m of t.members) expect(m.constName).toMatch(/^[A-Z][A-Za-z0-9]*$/);
    }
    // and the committed generated output already reflects this (check passed with no regen)
    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toContain('SrReviewResultHatirladim SrReviewResult = "hatirladim"');
  });

  it("(determinism) two independent emissions of the attack fixture are byte-identical", () => {
    const a = emitNeutralTargets(attackIr(), { block: "/* b */", line: "// b" });
    const b = emitNeutralTargets(attackIr(), { block: "/* b */", line: "// b" });
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    for (const [k, v] of a) expect(b.get(k)).toBe(v);
  });

  it("opportunistic javac / go compile of the attack fixture — skips when the toolchain is absent", async () => {
    const onPath = (cmd: string) =>
      spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" }).status === 0;
    const files = emitNeutralTargets(attackIr(), {
      block: "/*\n * AUTO-GENERATED — DO NOT EDIT.\n */",
      line: "// AUTO-GENERATED — DO NOT EDIT.",
    });
    const dir = await mkdtemp(path.join(os.tmpdir(), "kpss-enum-"));
    tmpDirs.push(dir);
    for (const [rel, body] of files) {
      const abs = path.join(dir, rel);
      await rm(abs, { force: true }).catch(() => {});
      await (await import("node:fs/promises")).mkdir(path.dirname(abs), { recursive: true });
      await writeFile(abs, body, "utf8");
    }
    if (onPath("javac")) {
      const javaFiles = [...files.keys()].filter((k) => k.endsWith(".java")).map((k) => path.join(dir, k));
      const res = spawnSync("javac", ["-d", path.join(dir, "out"), ...javaFiles], { encoding: "utf8" });
      expect(res.status, res.stderr).toBe(0);
    }
    if (onPath("go")) {
      const res = spawnSync("go", ["vet", path.join(dir, "go/contracts.go")], { encoding: "utf8" });
      expect(res.status, res.stderr).toBe(0);
    } else if (process.env.W12_GO_REQUIRED === "1") {
      throw new Error("go toolchain required (W12-HUM-GO)");
    }
    expect([...files.keys()].some((k) => k.endsWith(".java"))).toBe(true);
  });
});

describe("neutral contract pipeline — version metadata + exposure", () => {
  it("the generated manifest preserves each contract's canonical version metadata", async () => {
    const reg = await loadRegistry();
    for (const m of reg.modules) {
      if (!m.xContract) continue;
      const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.schemaId === m.id);
      expect(entry, m.relpath).toBeDefined();
      expect(entry?.kind).toBe(m.xContract.kind);
      expect(entry?.name).toBe(m.xContract.name);
      expect(entry?.version).toBe(m.xContract.version);
    }
  });

  it("the submitSrReview contract does NOT claim retry/idempotency safety (H2)", async () => {
    const reg = await loadRegistry();
    const cmd = reg.byId.get("https://contracts.kpss-os.dev/schema/commands/progress.submit-sr-review.v1.json")!;
    const xc = JSON.stringify(cmd.xContract);
    expect(xc).not.toMatch(/retries are safe|idempoten(t|cy)"|safe re-appl/i);
    expect(cmd.xContract.retrySafety).toMatch(/NOT GUARANTEED/);
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "progress.submitSrReview")!;
    expect(entry.retrySafety).toMatch(/NOT GUARANTEED/);
  });

  it("the generated target is reachable through @kpss/contracts", () => {
    // M9.1/M9.2: eventEnvelope + srItem(shared) + study.session.completed v1/v2 + submitSrReview + getDueReviewsSummary.
    // W2-A (§M12.4 Stage 1): + account.standing(shared) + account.registered / account.status.changed /
    // account.deletion_requested (events) + requestAccountDeletion / suspendAccount / reactivateAccount (commands).
    // W3-A (§M13, neutral contracts only): + examCatalog.examVersion / curriculum.curriculumVersion /
    // preparation.preparation (shared) + examVersionPublished / curriculumVersionPublished / preparationCreated
    // (events) + publishExamVersion / publishCurriculumVersion / createPreparation (commands) +
    // getExamVersion / getCurriculumVersion / getPreparation (queries).
    // W3-F (§M13.4, contract-only): + preparation.getSelectedPreparation (query).
    // W4-A (§M14 Step 1): + study.session.changed (event) + progress.getStudySessionSnapshot (query).
    // W4-C (§M13.4): + preparation.getMigratedBaselinePreparation (query) — owner-side internal GET; no consumer yet.
    // W4-G (§M40.1): + account.getMaterializationEligibility (query) — owner-side internal GET; no consumer yet.
    // W4-L (W4L_PLANNER_SOURCE §2): + planner.day.changed (event) + planner.getDaySnapshot (query).
    // W4-M (W4M_ASSESSMENT_SOURCE §2): + assessment.exam.changed (event) + assessment.getExamSnapshot (query).
    // W4-N (W4N_REMAINING_TILE_SOURCES §1/§2): + review.item.changed / insight.changed (events)
    // + progress.getReviewItemSnapshot / analytics.getInsightSnapshot (queries).
    // W4-O (W4O_TO_W4T_READ_PATH "W4-O"): + readApi.getLearnerHome (query) — the LearnerHome read model (internal, caller core).
    // W3-N1 (§M13.4): + migration.getLegacyLearnerStateEvidence (query) — learner-state evidence served by the three legacy owners.
    // W2-OWN-1 / W2-OWN-2 (decided 2026-11-11 by delegated owner authority): + account.deletion_cancelled /
    // account.restrictions.changed (events) — the transition-matrix cancellation and the restriction vocabulary.
    // W5-C (WAVE5_EXECUTION_BRIEF §4): + knowledgeEngine.publishedArtifact (shared) + knowledge_engine.legacy.mutation_recorded /
    // knowledge_engine.content_version.published (events) + knowledgeEngine.getAuthoringSnapshot / getConceptUsability (queries).
    // W5-L (WAVE5_EXECUTION_BRIEF §4): + questionBank.createQuestion / reviseQuestion / submitQuestionForReview / reviewQuestion /
    // publishQuestion (commands, transport NOT BOUND) + question_bank.question_version.published (event).
    // W5-M (WAVE5_EXECUTION_BRIEF §4): + questionBank.questionDelivery (shared) — the derived learner / attempt / grading
    // artifacts and the KE assessment learner projection (no transport bound).
    // W6-C (WAVE6_EXECUTION_BRIEF §4): + knowledgeEngine.deliveryProjection / contentDelivery.generation (shared) +
    // knowledgeEngine.getContentVersionDelivery / questionBank.getLearnerQuestionArtifact (queries, internal GET, off by default).
    // W11-C (WAVE11_EXECUTION_BRIEF §4): + gameCore.finalizeSession (command, internal route off by default) +
    // game.session.completed / notification.created (events, platform_event_backbone, relays off by default).
    // W7-C (WAVE7_EXECUTION_BRIEF §4): + progress.learningLegacyValues (shared) + topic.progress.changed / wrong.answer.changed /
    // sr.review.recorded / study.session.state.changed / sr.item.state.changed (events, learner_learning_facts stream) +
    // progress.getLearningBaseline (query, internal GET, caller platform-learning only).
    // W8-C (WAVE8_EXECUTION_BRIEF §4): + planner.program-day.state.changed / planner.task.state.changed (events, learner_planner_facts
    // stream) + planner.getPlannerBaseline (query, internal GET, caller platform-planner only).
    // W10-C (WAVE10_EXECUTION_BRIEF §4): + ai.toolInvocation (shared, no transport bound) + readApi.getAiLearnerContext (query,
    // internal GET, caller ai-api only, off by default).
    // W9-C (WAVE9_EXECUTION_BRIEF §4): + examCatalog.scoringPolicy / assessment.learnerViews (shared) + assessment.attempt.completed
    // (event, assessment platform_outbox, relay off) + assessment.getHistoricalResultsBaseline (query, internal GET, caller platform-assessment only).
    // W12-C (WAVE12_EXECUTION_BRIEF §4): + realtimeGame.protocol (shared) + gameCore.reserveRealtimeSession (command, internal route off by default).
    expect(generated.NEUTRAL_CONTRACT_MANIFEST.length).toBe(79);
    expect(NEUTRAL_CONTRACT_MANIFEST.map((e) => e.kind).sort()).toEqual([
      "command", // progress.submitSrReview
      "command", // account.requestAccountDeletion
      "command", // account.suspendAccount
      "command", // account.reactivateAccount
      "command", // examCatalog.publishExamVersion
      "command", // curriculum.publishCurriculumVersion
      "command", // preparation.createPreparation
      "command", // questionBank.createQuestion (W5-L) — transport NOT BOUND (in-process Spring QB port)
      "command", // questionBank.reviseQuestion (W5-L)
      "command", // questionBank.submitQuestionForReview (W5-L)
      "command", // questionBank.reviewQuestion (W5-L) — four-eyes
      "command", // questionBank.publishQuestion (W5-L) — immutable QuestionVersion + secret + outbox in one tx
      "command", // gameCore.finalizeSession (W11-C) — transactional, idempotent FinalizeGameSession; internal route off by default
      "command", // gameCore.reserveRealtimeSession (W12-C)
      "event", // study.session.completed v1 (historical Core)
      "event", // study.session.completed v2 (Progress) — one eventType, two contract majors
      "event", // study.session.changed v1 (W4-A) — a distinct semantic fact on an ordered learner stream
      "event", // account.registered
      "event", // account.status.changed
      "event", // account.deletion_requested
      "event", // account.deletion_cancelled (W2-OWN-1, 2026-11-11)
      "event", // account.restrictions.changed (W2-OWN-2, 2026-11-11)
      "event", // examCatalog.examVersionPublished
      "event", // curriculum.curriculumVersionPublished
      "event", // preparation.preparationCreated
      "event", // planner.day.changed v1 (W4-L) — ordered learner planner stream, one event per changed program day
      "event", // assessment.exam.changed v1 (W4-M) — ordered learner exams stream, one event per changed exam (tombstone on delete)
      "event", // review.item.changed v1 (W4-N) — ordered learner review-item stream (Progress), one event per changed SR item (tombstone on removal)
      "event", // insight.changed v1 (W4-N) — ordered learner insight stream (Analytics), one event per changed insight (live state or tombstone)
      "event", // knowledge_engine.legacy.mutation_recorded v1 (W5-C) — the Core KE fact on the one global authoring stream
      "event", // knowledge_engine.content_version.published v1 (W5-C) — Spring ContentVersion identity + hash, no body
      "event", // question_bank.question_version.published v1 (W5-L) — identity + learner-safe fields, closed, no answer key
      "event", // game.session.completed v1 (W11-C) — after the FinalizeGameSession commit, via the game outbox
      "event", // notification.created v1 (W11-C) — Social outbox → platform_event_backbone → Notifications
      "event", // topic.progress.changed v1 (W7-C) — learner_learning_facts stream, full user_topic_progress row state
      "event", // wrong.answer.changed v1 (W7-C) — learner_learning_facts stream, wrong_answers row state, free text by digest
      "event", // sr.review.recorded v1 (W7-C) — learner_learning_facts stream, one sr_reviews row recorded / removed
      "event", // study.session.state.changed v1 (W7-C) — learner_learning_facts stream, full study_sessions row state
      "event", // sr.item.state.changed v1 (W7-C) — learner_learning_facts stream, full sr_items row state
      "event", // planner.program-day.state.changed v1 (W8-C) — learner_planner_facts stream, full program_days row state
      "event", // planner.task.state.changed v1 (W8-C) — learner_planner_facts stream, full tasks row state + recorded inputs
      "event", // assessment.attempt.completed v1 (W9-C) — graded attempt, assessment platform_outbox (relay off), per question only {questionVersionId, outcome}
      "event-envelope",
      "query", // progress.getDueReviewsSummary
      "query", // examCatalog.getExamVersion
      "query", // curriculum.getCurriculumVersion
      "query", // preparation.getPreparation
      "query", // preparation.getSelectedPreparation (W3-F)
      "query", // progress.getStudySessionSnapshot (W4-A)
      "query", // preparation.getMigratedBaselinePreparation (W4-C)
      "query", // account.getMaterializationEligibility (W4-G)
      "query", // planner.getDaySnapshot (W4-L)
      "query", // assessment.getExamSnapshot (W4-M)
      "query", // progress.getReviewItemSnapshot (W4-N)
      "query", // analytics.getInsightSnapshot (W4-N)
      "query", // readApi.getLearnerHome (W4-O)
      "query", // migration.getLegacyLearnerStateEvidence (W3-N1)
      "query", // knowledgeEngine.getAuthoringSnapshot (W5-C) — snapshot page format, transport NOT BOUND
      "query", // knowledgeEngine.getConceptUsability (W5-C) — transport NOT BOUND
      "query", // knowledgeEngine.getContentVersionDelivery (W6-C) — owner-fetch internal GET, caller content-api only (W6-S)
      "query", // questionBank.getLearnerQuestionArtifact (W6-C) — owner-fetch internal GET, caller content-api only (W6-T)
      "query", // progress.getLearningBaseline (W7-C) — combined Learning baseline page, internal GET, caller platform-learning only
      "query", // planner.getPlannerBaseline (W8-C) — combined Planner baseline page, internal GET, caller platform-planner only
      "query", // readApi.getAiLearnerContext (W10-C) — AI learner-context read model, internal GET, caller ai-api only, off by default
      "query", // assessment.getHistoricalResultsBaseline (W9-C) — exams-api historical results baseline page, internal GET, caller platform-assessment only
      "shared", // progress.srItem
      "shared", // account.standing
      "shared", // examCatalog.examVersion
      "shared", // curriculum.curriculumVersion
      "shared", // preparation.preparation
      "shared", // knowledgeEngine.publishedArtifact (W5-C)
      "shared", // questionBank.questionDelivery (W5-M) — derived learner / attempt / grading artifacts + KE learner projection
      "shared", // knowledgeEngine.deliveryProjection (W6-C) — ke-delivery-v1 learner-safe bodies
      "shared", // contentDelivery.generation (W6-C) — generation manifest, pointer and artifact bodies
      "shared", // progress.learningLegacyValues (W7-C) — T19 digests + T22 lossless legacy value types
      "shared", // ai.toolInvocation (W10-C) — the ai-api tool gateway's owner-Command invocation document (no transport bound)
      "shared", // examCatalog.scoringPolicy (W9-C) — the immutable Exam Catalog scoring policy (W9-K)
      "shared", // assessment.learnerViews (W9-C) — Assessment learner views + attempt request bodies (W9-E / W9-P)
      "shared", // realtimeGame.protocol (W12-C)
    ]);
  });

  it("the manifest carries BOTH study.session.completed majors under one eventType (not a collision)", () => {
    const sessionEvents = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.eventType === "study.session.completed");
    expect(sessionEvents.map((e) => e.version).sort()).toEqual([1, 2]);
    // identical semantic event type, distinct schema module + contract major
    expect(new Set(sessionEvents.map((e) => e.name))).toEqual(new Set(["study.session.completed"]));
    expect(new Set(sessionEvents.map((e) => e.schemaId)).size).toBe(2);
    expect(sessionEvents.map((e) => e.envelopeMajor).sort()).toEqual([1, 2]);
  });

  it("manifest.json on disk matches the exported manifest", async () => {
    const onDisk = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/generated/manifest.json"), "utf8"));
    expect(onDisk.contracts).toEqual(JSON.parse(JSON.stringify(NEUTRAL_CONTRACT_MANIFEST)));
  });
});

describe("neutral contract pipeline — M9.2 event envelope normalization", () => {
  const UUID_E = "00000000-0000-4000-8000-0000000000e1";
  const legacy: EventEnvelope = {
    eventId: UUID_E,
    type: "study.session.completed",
    version: "1.0.0",
    occurredAt: "2026-09-07T12:00:00.000Z",
    traceId: "req-root-abc123",
    producer: "kpss-core",
    payload: { studySessionId: UUID_A, userId: UUID_B, subjectId: UUID_C, topicId: null },
  };
  const goodTraceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

  // --- schema-level (Draft 2020-12) ---------------------------------------------

  it("the canonical schema accepts a legacy envelope AND an enriched one (tolerant reader)", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const enriched = def("shared/event-envelope.v1.json", "EnrichedEventEnvelope");

    expect(envelope(legacy)).toBe(true); // legacy, no M9.2 fields
    const full = {
      ...legacy,
      correlationId: "req-root-abc123",
      causationId: null,
      aggregateType: "study_session",
      aggregateId: UUID_A,
      traceparent: goodTraceparent,
    };
    expect(envelope(full)).toBe(true);
    expect(enriched(full)).toBe(true);
    // enriched REQUIRES correlationId + causationId + aggregateType + aggregateId
    expect(enriched(legacy), JSON.stringify(enriched.errors)).toBe(false);
    expect(enriched({ ...full, aggregateId: undefined })).toBe(false);
  });

  it("the schema rejects malformed M9.2 metadata; absent ordered-stream metadata is allowed", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const enriched = def("shared/event-envelope.v1.json", "EnrichedEventEnvelope");
    expect(envelope({ ...legacy, aggregateVersion: -1 })).toBe(false);
    expect(envelope({ ...legacy, aggregateVersion: 1.5 })).toBe(false);
    expect(envelope({ ...legacy, traceparent: "not-a-traceparent" })).toBe(false);
    // TOLERANT correlationId accepts a legacy-compatible value; STRICT enriched does not.
    expect(envelope({ ...legacy, correlationId: "has spaces" })).toBe(true);
    expect(envelope({ ...legacy, correlationId: "   " })).toBe(false); // whitespace-only rejected
    expect(envelope({ ...legacy, correlationId: "" })).toBe(false);
    const full = { ...legacy, correlationId: "has spaces", causationId: null, aggregateType: "study_session", aggregateId: UUID_A };
    expect(enriched(full)).toBe(false); // strict LineageId rejects the space
    expect(enriched({ ...full, correlationId: "root_op-1" })).toBe(true);
    // aggregateVersion / streamSequence absent -> fine (no current ordered stream)
    expect(envelope(legacy)).toBe(true);
    expect(envelope({ ...legacy, aggregateVersion: 0 })).toBe(true);
  });

  it("M9.1 concrete-event envelope-major invariant still holds after M9.2", async () => {
    const { def } = await resolveGraph();
    const ev = def("events/study-session-completed.v1.json", "StudySessionCompletedEvent");
    expect(ev({ ...legacy, version: "1.9.9" })).toBe(true);
    expect(ev({ ...legacy, version: "2.0.0" })).toBe(false);
    // and a legacy-shaped study.session.completed still validates (tolerant)
    expect(ev(legacy)).toBe(true);
  });

  // --- Node tolerant reader ----------------------------------------------------

  it("validateEventEnvelope is a tolerant reader (legacy + enriched accepted; malformed rejected)", () => {
    expect(validateEventEnvelope(legacy)).toBe(true);
    expect(
      validateEventEnvelope({ ...legacy, correlationId: "c-1", causationId: "p-1", aggregateType: "study_session", aggregateId: UUID_A }),
    ).toBe(true);
    expect(validateEventEnvelope({ ...legacy, unknownFutureField: "tolerated" })).toBe(true); // §C12.1
    expect(validateEventEnvelope({ ...legacy, aggregateVersion: -3 })).toBe(false);
    expect(validateEventEnvelope({ ...legacy, causationId: 42 })).toBe(false);
    expect(validateEventEnvelope({ ...legacy, traceparent: "ff-" + "0".repeat(32) + "-" + "0".repeat(16) + "-00" })).toBe(false);
    // correlation and causation must not be the same value (§O10)
    expect(validateEventEnvelope({ ...legacy, correlationId: "same", causationId: "same" })).toBe(false);
  });

  it("isEnrichedEventEnvelope requires the full M9.2 lineage + aggregate identity", () => {
    expect(isEnrichedEventEnvelope(legacy)).toBe(false);
    const enriched = { ...legacy, correlationId: "c-1", causationId: null, aggregateType: "study_session", aggregateId: UUID_A };
    expect(isEnrichedEventEnvelope(enriched)).toBe(true);
    expect(isEnrichedEventEnvelope({ ...enriched, aggregateType: "" })).toBe(false);
    // a causation id that equals this event's own id is never legitimate
    expect(isEnrichedEventEnvelope({ ...enriched, causationId: legacy.eventId })).toBe(false);
  });

  // --- legacy adapter (Phase 17) ---------------------------------------------

  it("upgradeLegacyEventEnvelope: correlation = traceId, causation = null; input not mutated; no fabrication", () => {
    const frozen = Object.freeze({ ...legacy });
    const up = upgradeLegacyEventEnvelope(frozen);
    expect(up.correlationId).toBe(legacy.traceId);
    expect(up.causationId).toBe(null);
    // no aggregate / sequence / trace context invented
    expect(up).not.toHaveProperty("aggregateType");
    expect(up).not.toHaveProperty("aggregateId");
    expect(up).not.toHaveProperty("aggregateVersion");
    expect(up).not.toHaveProperty("traceparent");
    // input untouched, deterministic
    expect(frozen).not.toHaveProperty("correlationId");
    expect(upgradeLegacyEventEnvelope(frozen)).toEqual(up);
  });

  it("upgradeLegacyEventEnvelope does NOT overwrite an existing correlationId / causationId", () => {
    const partial = { ...legacy, correlationId: "explicit-root", causationId: "explicit-parent" };
    const up = upgradeLegacyEventEnvelope(partial);
    expect(up.correlationId).toBe("explicit-root");
    expect(up.causationId).toBe("explicit-parent");
    expect(up.correlationId).not.toBe(legacy.traceId);
  });

  // --- lineage integration (Phase 7 / 8) -----------------------------------------

  it("createEventEnvelope maps a resolved operation lineage; requestId is NOT the correlationId", () => {
    // structurally a `RequestLineage` (correlationId != requestId, causationId explicit)
    const lineage = {
      correlationId: "corr-root-1",
      causationId: "caused-by-2",
      traceId: "aabbccddeeff00112233445566778899",
      traceparent: goodTraceparent,
      tracestate: "vendor=xyz",
    };
    const env = createEventEnvelope({
      eventId: UUID_E,
      type: "study.session.completed",
      traceId: lineage.traceId,
      producer: "kpss-core",
      payload: { ok: true },
      aggregateType: "study_session",
      aggregateId: UUID_A,
      lineage,
    });
    expect(env.correlationId).toBe("corr-root-1");
    expect(env.causationId).toBe("caused-by-2");
    expect(env.traceparent).toBe(goodTraceparent);
    expect(env.tracestate).toBe("vendor=xyz");
    expect(env.correlationId).not.toBe(env.causationId); // §O10 not conflated
    expect(isEnrichedEventEnvelope(env)).toBe(true);
  });

  it("createEventEnvelope at a genuine root: causationId is null, correlationId falls back to traceId", () => {
    const env = createEventEnvelope({
      eventId: UUID_E,
      type: "study.session.completed",
      traceId: "root-op-xyz",
      producer: "kpss-core",
      payload: {},
    });
    expect(env.correlationId).toBe("root-op-xyz");
    expect(env.causationId).toBe(null);
    expect(validateEventEnvelope(env)).toBe(true);
  });

  it("createEventEnvelope preserves aggregateType/aggregateId exactly and never fabricates a sequence", () => {
    const env = createEventEnvelope({
      eventId: UUID_E, type: "study.session.completed", traceId: "t", producer: "kpss-core",
      payload: {}, aggregateType: "study_session", aggregateId: "sess-42:v3",
    });
    expect(env.aggregateType).toBe("study_session");
    expect(env.aggregateId).toBe("sess-42:v3");
    expect(env).not.toHaveProperty("aggregateVersion");
  });

  it("valid traceparent is preserved; an invalid one is rejected by the factory", () => {
    const ok = createEventEnvelope({
      eventId: UUID_E, type: "x.y.z", traceId: "t", producer: "p", payload: {}, traceparent: goodTraceparent,
    });
    expect(ok.traceparent).toBe(goodTraceparent);
    expect(() =>
      createEventEnvelope({ eventId: UUID_E, type: "x.y.z", traceId: "t", producer: "p", payload: {}, traceparent: "garbage" }),
    ).toThrow();
  });

  // --- rolling deploy compatibility (Phase 19) --------------------------------

  it("OLD producer -> NEW consumer: a legacy envelope upgrades and reads cleanly", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    expect(envelope(legacy)).toBe(true); // a NEW tolerant consumer accepts the legacy wire shape
    const normalized = upgradeLegacyEventEnvelope(legacy); // the adapter brings it forward
    expect(normalized.correlationId).toBe("req-root-abc123");
    expect(normalized.causationId).toBe(null);
    expect(validateEventEnvelope(normalized)).toBe(true);
  });

  it("NEW producer -> NEW consumer, and NEW producer -> tolerant current Node path", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const enriched = createEventEnvelope({
      eventId: UUID_E, type: "study.session.completed", traceId: "t", producer: "kpss-core",
      payload: {}, correlationId: "c", causationId: null, aggregateType: "study_session", aggregateId: UUID_A,
      traceparent: goodTraceparent,
    });
    // NEW consumer
    expect(isEnrichedEventEnvelope(enriched)).toBe(true);
    // tolerant CURRENT Node path — additive fields do not break the reader
    expect(validateEventEnvelope(enriched)).toBe(true);
    // schema-level tolerant reader accepts it too (no lockstep deploy)
    expect(envelope(enriched)).toBe(true);
  });

  // --- roadmap wire-name check ------------------------------------------------

  it("wire names follow the M9.1 camelCase envelope convention (not snake_case)", async () => {
    const { registry } = await resolveGraph();
    const props = Object.keys(
      registry.byId.get("https://contracts.kpss-os.dev/schema/shared/event-envelope.v1.json")!.doc.$defs.EventEnvelope
        .properties,
    );
    expect(props).toEqual(
      expect.arrayContaining([
        "correlationId",
        "causationId",
        "aggregateType",
        "aggregateId",
        "aggregateVersion",
        "traceparent",
        "tracestate",
      ]),
    );
    expect(props.some((p) => p.includes("_"))).toBe(false);
  });
});

describe("neutral contract pipeline — M9.2 Gemini remediation", () => {
  const EID = "00000000-0000-4000-8000-0000000000f1";
  const legacy = {
    eventId: EID,
    type: "study.session.completed",
    version: "1.0.0",
    occurredAt: "2026-09-07T12:00:00.000Z",
    traceId: "trace-ok",
    producer: "kpss-core",
    payload: {},
  };
  const GOOD_TP = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

  // --- H1 / Phase 2-3: legacy traceId preservation --------------------------

  const LEGACY_TRACE_IDS = [
    "legacy:trace:123",
    "trace.with.dots",
    "trace/with/slash",
    "trace value",
    "x",
    "00000000-0000-4000-8000-000000000009",
    "safe_id-123",
  ];

  it("every historically-valid legacy traceId upgrades with correlationId === traceId EXACTLY", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    for (const t of LEGACY_TRACE_IDS) {
      const ev = { ...legacy, traceId: t };
      expect(validateEventEnvelope(ev), `legacy validate ${t}`).toBe(true);
      expect(envelope(ev), `schema legacy ${t}`).toBe(true);
      const up = upgradeLegacyEventEnvelope(ev);
      expect(up.correlationId, `exact copy ${t}`).toBe(t); // character-for-character
      expect(up.causationId).toBe(null);
      expect(validateEventEnvelope(up), `normalized valid ${t}`).toBe(true);
      expect(envelope(up), `schema normalized ${t}`).toBe(true);
      // it is NOT strict-enriched (no aggregate identity, maybe non-strict correlation)
      expect(isEnrichedEventEnvelope(up)).toBe(false);
    }
  });

  it("upgrade does not mutate input and is deterministic; punctuation is never sanitized", () => {
    const ev = Object.freeze({ ...legacy, traceId: "trace value:with/dots.and-stuff" });
    const a = upgradeLegacyEventEnvelope(ev);
    const b = upgradeLegacyEventEnvelope(ev);
    expect(a).toEqual(b);
    expect(a.correlationId).toBe("trace value:with/dots.and-stuff");
    expect(ev).not.toHaveProperty("correlationId");
  });

  it("tolerant EventEnvelope.correlationId == legacy-compatible; strict Enriched.correlationId == LineageId", async () => {
    const { def, registry } = await resolveGraph();
    const scalars = registry.byId.get("https://contracts.kpss-os.dev/schema/shared/scalars.v1.json")!.doc.$defs;
    expect(scalars.LegacyCompatibleCorrelationId.pattern).toBe("\\S");
    expect(scalars.LineageId.pattern).toBe("^[A-Za-z0-9_-]+$");
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const enriched = def("shared/event-envelope.v1.json", "EnrichedEventEnvelope");
    expect(envelope({ ...legacy, correlationId: "legacy:trace:1" })).toBe(true);
    const e = { ...legacy, correlationId: "legacy:trace:1", causationId: null, aggregateType: "study_session", aggregateId: EID };
    expect(enriched(e)).toBe(false); // ':' not allowed by strict LineageId
    expect(enriched({ ...e, correlationId: "root-op_1" })).toBe(true);
  });

  // --- Phase 5 / 13 / 14: strict factory ------------------------------------

  it("createEnrichedEventEnvelope produces a strict EnrichedEventEnvelope", () => {
    const env = createEnrichedEventEnvelope({
      eventId: EID, type: "study.session.completed", traceId: "t", producer: "kpss-core", payload: {},
      aggregateType: "study_session", aggregateId: EID,
      correlationId: "root-op-1", causationId: "caused-by-2", traceparent: GOOD_TP,
    });
    expect(isEnrichedEventEnvelope(env)).toBe(true);
    expect(env.aggregateType).toBe("study_session");
    expect(env.correlationId).toBe("root-op-1");
    expect(env.traceparent).toBe(GOOD_TP);
  });

  it("createEnrichedEventEnvelope FAILS on missing aggregateType / aggregateId / bad lineage", () => {
    const base = { eventId: EID, type: "x.y.z", traceId: "t", producer: "p", payload: {}, correlationId: "c1" } as const;
    // @ts-expect-error — aggregateType is a required parameter
    expect(() => createEnrichedEventEnvelope({ ...base, aggregateId: EID })).toThrow(/aggregateType/);
    // @ts-expect-error — aggregateId is a required parameter
    expect(() => createEnrichedEventEnvelope({ ...base, aggregateType: "study_session" })).toThrow(/aggregateId/);
    const ok = { ...base, aggregateType: "study_session", aggregateId: EID };
    expect(() => createEnrichedEventEnvelope({ ...ok, correlationId: "has spaces" })).toThrow(/correlationId/);
    expect(() => createEnrichedEventEnvelope({ ...ok, correlationId: undefined })).toThrow(/correlationId/);
    expect(() => createEnrichedEventEnvelope({ ...ok, causationId: "bad space" })).toThrow(/causationId/);
    expect(() => createEnrichedEventEnvelope({ ...ok, causationId: EID })).toThrow(); // causation == eventId
    expect(() => createEnrichedEventEnvelope({ ...ok, causationId: "c1" })).toThrow(); // causation == correlation
    expect(() => createEnrichedEventEnvelope({ ...ok, traceparent: "garbage" })).toThrow(/traceparent/);
    expect(() => createEnrichedEventEnvelope({ ...ok, aggregateVersion: -1 })).toThrow(/aggregateVersion/);
  });

  it("createEventEnvelope (tolerant) can still be non-enriched — it is NOT strict enforcement", () => {
    const env = createEventEnvelope({ eventId: EID, type: "x.y.z", traceId: "t", producer: "p", payload: {} });
    expect(validateEventEnvelope(env)).toBe(true);
    expect(isEnrichedEventEnvelope(env)).toBe(false); // no aggregateType/aggregateId
  });

  // --- Phase 6 / 14: EventPublisher strictness (compile-time) ---------------

  it("EventPublisher accepts only EnrichedEventEnvelope (compile-time negative test)", () => {
    const enriched = createEnrichedEventEnvelope({
      eventId: EID, type: "x.y.z", traceId: "t", producer: "p", payload: {},
      aggregateType: "a", aggregateId: "b", correlationId: "c", causationId: null,
    });
    const legacyEnv = createEventEnvelope({ eventId: EID, type: "x.y.z", traceId: "t", producer: "p", payload: {} });
    const publisher: import("../events.js").EventPublisher = {
      async publish() {},
      async publishBatch() {},
    };
    void publisher.publish(enriched); // OK
    void publisher.publishBatch([enriched]); // OK
    // @ts-expect-error — a tolerant/legacy envelope is not an EnrichedEventEnvelope
    void publisher.publish(legacyEnv);
    // @ts-expect-error — a tolerant/legacy envelope is not an EnrichedEventEnvelope
    void publisher.publishBatch([legacyEnv]);
  });

  // --- Phase 7 / 8: Java boxed optional primitives -------------------------

  it("(java optionality) the GENERIC emitter boxes an OPTIONAL / NULLABLE numeric or boolean", () => {
    const ir = buildIR({
      $schema: "x", $id: "x", title: "T", description: "d", type: "object", properties: {}, required: [],
      $defs: {
        Sample: {
          title: "Sample", type: "object",
          properties: {
            reqInt: { type: "integer" },
            optInt: { type: "integer" },
            nullInt: { type: ["integer", "null"] },
            optBool: { type: "boolean" },
            nullBool: { type: ["boolean", "null"] },
            optNum: { type: "number" },
            reqBool: { type: "boolean" },
          },
          required: ["reqInt", "reqBool"],
        },
      },
    });
    const files = emitNeutralTargets(ir, { block: "/* b */", line: "// b" });
    const java = [...files].find(([k]) => k.endsWith("Sample.java"))![1];
    expect(java).toMatch(/private long reqInt;/);
    expect(java).toMatch(/private boolean reqBool;/);
    expect(java).toMatch(/private Long optInt;/);
    expect(java).toMatch(/private Long nullInt;/);
    expect(java).toMatch(/private Boolean optBool;/);
    expect(java).toMatch(/private Boolean nullBool;/);
    expect(java).toMatch(/private Double optNum;/);
    // getters/setters use the same boxed type
    expect(java).toMatch(/public Long getOptInt\(\)/);
    expect(java).toMatch(/public void setOptInt\(Long optInt\)/);
  });

  it("(java optionality) aggregateVersion is emitted as Long in EventEnvelope + EnrichedEventEnvelope", async () => {
    const jdir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const f of ["EventEnvelope.java", "EnrichedEventEnvelope.java", "StudySessionCompletedEvent.java"]) {
      const src = await readFile(path.join(jdir, f), "utf8");
      expect(src, f).toMatch(/private Long aggregateVersion;/);
      expect(src, f).not.toMatch(/private long aggregateVersion;/);
      expect(src, f).toMatch(/public Long getAggregateVersion\(\)/);
    }
  });

  // --- Phase 9 / 10: W3C traceparent canonical alignment -------------------

  const TP_VECTORS: [string, boolean][] = [
    ["00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", true],
    ["00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01", false],
    ["ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", false],
    ["00-00000000000000000000000000000000-00f067aa0ba902b7-01", false],
    ["00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01", false],
    ["00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01-extra", false],
    ["00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-0", false],
    ["00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-zz", false],
    ["02-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01-vendorstuff", true],
    ["fe-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", true],
  ];

  it("Node and JSON Schema traceparent give the SAME PASS/FAIL for every W3C vector", async () => {
    const { registry } = await resolveGraph();
    const pattern = registry.byId.get("https://contracts.kpss-os.dev/schema/shared/scalars.v1.json")!.doc.$defs
      .W3CTraceparent.pattern as string;
    const re = new RegExp(pattern);
    for (const [v, want] of TP_VECTORS) {
      expect(isValidTraceparent(v), `node ${v}`).toBe(want);
      expect(re.test(v), `schema ${v}`).toBe(want);
      expect(parseTraceparent(v) !== null).toBe(want);
    }
  });

  it("an uppercase traceparent is NOT lower-cased into validity; the envelope schema rejects it too", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const upper = "00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01";
    expect(parseTraceparent(upper)).toBeNull();
    expect(isValidTraceparent(upper)).toBe(false);
    expect(envelope({ ...legacy, traceparent: upper })).toBe(false);
    expect(() =>
      createEnrichedEventEnvelope({ eventId: EID, type: "x.y.z", traceId: "t", producer: "p", payload: {}, aggregateType: "a", aggregateId: "b", correlationId: "c", causationId: null, traceparent: upper }),
    ).toThrow();
  });

  // --- Phase 13: strict/tolerant rolling ----------------------------------

  it("legacy event fails strict EnrichedEventEnvelope; new enriched event passes tolerant reader", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const enriched = def("shared/event-envelope.v1.json", "EnrichedEventEnvelope");
    expect(enriched(legacy)).toBe(false); // legacy -> strict enriched = FAIL (expected)
    const newEnv = createEnrichedEventEnvelope({
      eventId: EID, type: "study.session.completed", traceId: "t", producer: "kpss-core", payload: {},
      aggregateType: "study_session", aggregateId: EID, correlationId: "root-1", causationId: null,
    });
    expect(envelope(newEnv)).toBe(true); // new enriched -> tolerant reader = PASS
    expect(validateEventEnvelope(newEnv)).toBe(true);
  });
});

// ===========================================================================
// M9.3 prerequisite — study.session.completed v1 (historical Core) / v2 (Progress)
// contract coexistence. ONE semantic eventType, TWO contract MAJOR versions.
// ===========================================================================

describe("neutral contract pipeline — study.session.completed v1/v2 coexistence (M9.3 prerequisite)", () => {
  const V1 = "events/study-session-completed.v1.json";
  const V2 = "events/study-session-completed.v2.json";

  // --- v1 stays the historical Core contract, byte/semantically unchanged ----

  it("v1 still accepts the historical Core-shaped payload (UUID subject, nullable UUID topic)", async () => {
    const { def } = await resolveGraph();
    const v1Payload = def(V1, "StudySessionCompletedPayload");
    expect(v1Payload({ studySessionId: UUID_A, userId: UUID_B, subjectId: UUID_C, topicId: UUID_A })).toBe(true);
    expect(v1Payload({ studySessionId: UUID_A, userId: UUID_B, subjectId: UUID_C, topicId: null })).toBe(true);
    const v1Event = def(V1, "StudySessionCompletedEvent");
    expect(v1Event(legacyEvent)).toBe(true); // producer kpss-core, version 1.0.0, tolerant envelope
  });

  it("v1 metadata is unchanged — producer kpss-core, historical migration-0043 source, envelope major 1", async () => {
    const reg = await loadRegistry();
    const v1 = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json")!;
    expect(v1.xContract.producer).toBe("kpss-core");
    expect(v1.xContract.version).toBe(1);
    expect(v1.xContract.envelopeMajor).toBe(1);
    expect(v1.xContract.eventType).toBe("study.session.completed");
    expect(v1.xContract.source).toMatch(/0043_domain_outbox\.sql.*trg_study_sessions_outbox_insert/);
    // v1 payload identity domain is still the Core UUID shape
    expect(v1.doc.$defs.StudySessionCompletedPayload.properties.subjectId.$ref).toMatch(/scalars\.v1\.json#\/\$defs\/Uuid$/);
    expect(v1.doc.$defs.StudySessionCompletedPayload.properties.topicId.type).toEqual(["string", "null"]);
  });

  it("the real Progress curriculum-key payload is INVALID against v1 (the discovered conflict)", async () => {
    const { def } = await resolveGraph();
    const v1Payload = def(V1, "StudySessionCompletedPayload");
    expect(v1Payload(progressCurriculumPayload)).toBe(false); // "matematik" is not a UUID
    const v1Event = def(V1, "StudySessionCompletedEvent");
    expect(v1Event({ ...v2ProgressEvent, version: "1.0.0" })).toBe(false);
  });

  // --- v2 is the strict enriched Progress producer contract -----------------

  it("v2 accepts the real Progress enriched event (curriculum-key payload, version 2.0.0)", async () => {
    const { def } = await resolveGraph();
    const v2Event = def(V2, "StudySessionCompletedV2Event");
    expect(v2Event(v2ProgressEvent), JSON.stringify(v2Event.errors)).toBe(true);
    const v2Payload = def(V2, "StudySessionCompletedV2Payload");
    expect(v2Payload(progressCurriculumPayload)).toBe(true);
  });

  it("v2 payload attacks — topic/subject are REQUIRED bounded curriculum keys, never null/blank/typo", async () => {
    const { def } = await resolveGraph();
    const v2Payload = def(V2, "StudySessionCompletedV2Payload");
    const base = progressCurriculumPayload;
    expect(v2Payload({ ...base, topicId: null })).toBe(false); // null topic
    expect(v2Payload({ studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik" })).toBe(false); // topic missing
    expect(v2Payload({ studySessionId: UUID_A, userId: UUID_B, topicId: "paragraf" })).toBe(false); // subject missing
    expect(v2Payload({ ...base, subjectId: "" })).toBe(false); // empty subject
    expect(v2Payload({ ...base, subjectId: "Matematik!" })).toBe(false); // invalid key characters
    expect(v2Payload({ ...base, topicId: "1paragraf" })).toBe(false); // must start with a-z
    expect(v2Payload({ ...base, subjectId: "a".repeat(129) })).toBe(false); // > 128 chars
    expect(v2Payload({ ...base, subjectId: UUID_C })).toBe(false); // a UUID is not a curriculum key
  });

  it("v2 envelope-version mechanically accepts 2.x only (rejects 1.x / 3.x)", async () => {
    const { def, registry } = await resolveGraph();
    const v2 = registry.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v2.json")!;
    expect(v2.doc.$defs.StudySessionCompletedV2EnvelopeVersion.pattern).toBe("^2\\.\\d+\\.\\d+$");
    expect(v2.xContract.envelopeMajor).toBe(2);
    const v2Event = def(V2, "StudySessionCompletedV2Event");
    for (const ok of ["2.0.0", "2.1.0", "2.999.7"]) expect(v2Event({ ...v2ProgressEvent, version: ok }), ok).toBe(true);
    for (const bad of ["1.0.0", "3.0.0", "2.0", "20.0.0"]) expect(v2Event({ ...v2ProgressEvent, version: bad }), bad).toBe(false);
  });

  it("v2 keeps the strict new-producer envelope guarantees (correlationId/causationId/aggregate identity)", async () => {
    const { def } = await resolveGraph();
    const v2Event = def(V2, "StudySessionCompletedV2Event");
    expect(v2Event({ ...v2ProgressEvent, correlationId: undefined })).toBe(false); // required
    expect(v2Event({ ...v2ProgressEvent, correlationId: "has spaces" })).toBe(false); // strict LineageId
    expect(v2Event({ ...v2ProgressEvent, causationId: undefined })).toBe(false); // required key
    expect(v2Event({ ...v2ProgressEvent, causationId: "root_op-1" })).toBe(true); // explicit non-null ok
    expect(v2Event({ ...v2ProgressEvent, aggregateType: undefined })).toBe(false);
    expect(v2Event({ ...v2ProgressEvent, aggregateId: undefined })).toBe(false);
    expect(v2Event({ ...v2ProgressEvent, aggregateVersion: 0 })).toBe(true); // optional, present is fine
    expect(v2Event({ ...v2ProgressEvent, aggregateVersion: -1 })).toBe(false);
    // discriminant unchanged across the major bump
    expect(v2Event({ ...v2ProgressEvent, type: "study.session.other" })).toBe(false);
  });

  it("v2 discriminant is exactly study.session.completed (eventType does NOT change on a payload major)", async () => {
    const reg = await loadRegistry();
    const v2 = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v2.json")!;
    expect(v2.xContract.eventType).toBe("study.session.completed");
    expect(v2.doc.$defs.StudySessionCompletedV2EventType.const).toBe("study.session.completed");
    expect(v2.xContract.version).toBe(2);
    expect(v2.xContract.name).toBe("study.session.completed");
  });

  // --- producer / source governance (prevents the stale-authority bug) ------

  it("producer + source authority: v1 = historical Core trigger, v2 = live Progress mutation path", async () => {
    const reg = await loadRegistry();
    const v1 = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json")!;
    const v2 = reg.byId.get("https://contracts.kpss-os.dev/schema/events/study-session-completed.v2.json")!;

    expect(v1.xContract.producer).toBe("kpss-core");
    expect(v2.xContract.producer).toBe("kpss-progress-api");

    expect(v1.xContract.source).toMatch(/migrations\/0043_domain_outbox\.sql/);
    expect(v1.xContract.source).not.toMatch(/progress-api/);

    expect(v2.xContract.source).toMatch(/services\/progress-api\/src\/adapters\/postgres-progress-repository\.ts/);
    expect(v2.xContract.source).toMatch(/createStudySession/);
    // W7-C (WAVE7_EXECUTION_BRIEF §1 C20): the M9.3 Progress outbox exists, so v2 names it truthfully (it carried the stale
    // "does NOT exist yet" claim until W7-C); the producer path above is unchanged
    expect(v2.xContract.source).not.toMatch(/does NOT exist yet/);
    expect(v2.xContract.source).toMatch(/IMPLEMENTED \(M9\.3; LOCAL \/ DEV only\)/);
    expect(v2.xContract.source).toMatch(/domain_outbox/);
    expect(v2.xContract.source).toMatch(/materialize-study-session-completed\.ts/);
  });

  it("both majors are discoverable, covered, and reachable from index.json", async () => {
    const reg = await loadRegistry();
    const cov = assertRegistryCoverage(reg);
    expect(cov.resourceCount).toBe(reg.modules.length);
    const idx = reg.aggregate.doc;
    expect(idx.properties.studySessionCompletedEvent.$ref).toMatch(/study-session-completed\.v1\.json/);
    expect(idx.properties.studySessionCompletedEventV2.$ref).toMatch(/study-session-completed\.v2\.json/);
    expect(idx.required).toEqual(expect.arrayContaining(["studySessionCompletedEvent", "studySessionCompletedEventV2"]));
  });

  it("the generated manifest, TS, and every neutral target expose BOTH majors with the right v2 semantics", async () => {
    // manifest: two entries, one eventType, distinct majors
    const both = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.eventType === "study.session.completed");
    expect(both.map((e) => e.version).sort()).toEqual([1, 2]);

    const ir = buildIR(await bundleSchema());
    const v2Payload = ir.types.find((t: { name: string }) => t.name === "StudySessionCompletedV2Payload") as {
      fields: { name: string; type: unknown; required: boolean; nullable: boolean }[];
    };
    // every v2 payload field is a REQUIRED, NON-NULLABLE string
    for (const f of v2Payload.fields) {
      expect(f, f.name).toMatchObject({ required: true, nullable: false, type: { scalar: "string" } });
    }
    expect(v2Payload.fields.map((f) => f.name).sort()).toEqual(["studySessionId", "subjectId", "topicId", "userId"]);
    // v1 payload is untouched — topicId stays required + nullable
    const v1Payload = ir.types.find((t: { name: string }) => t.name === "StudySessionCompletedPayload") as {
      fields: { name: string; required: boolean; nullable: boolean }[];
    };
    expect(v1Payload.fields.find((f) => f.name === "topicId")).toMatchObject({ required: true, nullable: true });

    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    const v2PayloadBlock = ts.match(/export interface StudySessionCompletedV2Payload \{[\s\S]*?\n\}/)![0];
    expect(v2PayloadBlock).toMatch(/topicId: string;/);
    expect(v2PayloadBlock).not.toMatch(/topicId\??: string \| null/);
    const v1PayloadBlock = ts.match(/export interface StudySessionCompletedPayload \{[\s\S]*?\n\}/)![0];
    expect(v1PayloadBlock).toMatch(/topicId: string \| null;/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/TopicID\s+string\s+`json:"topicId"`\s+\/\/ required\b/);
    expect(go).toContain('StudySessionCompletedV2EventTypeStudySessionCompleted StudySessionCompletedV2EventType = "study.session.completed"');

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    const ktBlock = kt.match(/data class StudySessionCompletedV2Payload\([\s\S]*?\n\)/)![0];
    expect(ktBlock).toMatch(/val topicId: String \/\/ required$/m);
    expect(ktBlock).not.toMatch(/val topicId: String\?/);

    const jPayload = await readFile(
      path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated/StudySessionCompletedV2Payload.java"),
      "utf8",
    );
    expect(jPayload).toMatch(/^\s*\/\/ required — Topic/m);
    expect(jPayload).not.toMatch(/^\s*\/\/ required, nullable/m);
    expect(jPayload).toMatch(/private String topicId;/);
  });

  it("v2 is a genuine EnrichedEventEnvelope shape in TS (assignability proven in neutral-parity.ts)", async () => {
    // Structural spot-check that mirrors the compile-time lock: every strict
    // new-producer key is present + required in the generated TS type.
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    const block = ts.match(/export type StudySessionCompletedV2Event = EventEnvelope & \{[\s\S]*?\n\};/)![0];
    expect(block).toMatch(/correlationId: string;/);
    expect(block).toMatch(/causationId: string \| null;/);
    expect(block).toMatch(/aggregateType: string;/);
    expect(block).toMatch(/aggregateId: string;/);
  });

  it("historical Core outbox integration conformance stays pinned to v1 (not repointed to v2)", async () => {
    const outboxTest = await readFile(path.join(REPO_ROOT, "src/db/__tests__/domain-outbox.integration.test.ts"), "utf8");
    expect(outboxTest).toMatch(/study-session-completed\.v1\.json/);
    expect(outboxTest).not.toMatch(/study-session-completed\.v2\.json/);
  });

  // --- runtime validator ↔ resolved v2 schema parity (M9.3 materializer gate) --

  it("validateStudySessionCompletedV2Event agrees with the RESOLVED v2 schema for every fixture", async () => {
    const { def } = await resolveGraph();
    const schemaValidate = def(V2, "StudySessionCompletedV2Event");
    const base = {
      eventId: UUID_A,
      type: "study.session.completed",
      version: STUDY_SESSION_COMPLETED_V2_EVENT_VERSION,
      occurredAt: "2026-09-08T09:00:00.000Z",
      traceId: "root_op-1",
      producer: "kpss-progress-api",
      payload: { studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik", topicId: "paragraf" },
      correlationId: "root_op-1",
      causationId: null as string | null,
      aggregateType: "study_session",
      aggregateId: UUID_A,
    };
    // structural fixtures — the Node validator and the resolved schema agree exactly.
    const structural: unknown[] = [
      base,
      { ...base, version: "2.7.3" },
      { ...base, causationId: "caused_by-2" },
      { ...base, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01" },
      { ...base, version: "1.0.0" }, // wrong major
      { ...base, version: "3.0.0" },
      { ...base, type: "study.session.other" }, // wrong discriminant
      { ...base, payload: { ...base.payload, topicId: null } }, // null topic
      { ...base, payload: { ...base.payload, topicId: "Paragraf" } }, // uppercase key
      { ...base, payload: { studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik" } }, // topic missing
      { ...base, payload: { ...base.payload, subjectId: UUID_C } }, // uuid is not a curriculum key
      { ...base, correlationId: "has spaces" }, // not a strict LineageId — schema pattern rejects too
      { ...base, aggregateType: "" }, // missing aggregate identity
      { eventId: UUID_A, type: "study.session.completed", version: "2.0.0" }, // legacy 3-field shell
    ];
    for (const f of structural) {
      expect(validateStudySessionCompletedV2Event(f), JSON.stringify(f)).toBe(Boolean(schemaValidate(f)));
    }

    // the Node validator is a SUBSET of the schema for the shared domain — it
    // never accepts anything the schema rejects…
    for (const f of structural) {
      if (validateStudySessionCompletedV2Event(f)) expect(Boolean(schemaValidate(f)), JSON.stringify(f)).toBe(true);
    }
    // …and it additionally enforces the §O10 cross-field rules JSON Schema
    // structurally cannot express (same asymmetry as isEnrichedEventEnvelope).
    const selfCaused = { ...base, causationId: base.eventId };
    expect(validateStudySessionCompletedV2Event(selfCaused)).toBe(false);
    expect(Boolean(schemaValidate(selfCaused))).toBe(true); // schema has no self-causation rule
    expect(validateStudySessionCompletedV2Event({ ...base, causationId: base.correlationId })).toBe(false);

    expect(validateStudySessionCompletedV2Event(base)).toBe(true);
    expect(Boolean(schemaValidate(base))).toBe(true);
  });

  it("isStudySessionCurriculumKey / isStudySessionCompletedV2Payload match the v2 payload domain", () => {
    expect(isStudySessionCurriculumKey("matematik")).toBe(true);
    expect(isStudySessionCurriculumKey("analitik-geometri")).toBe(true);
    expect(isStudySessionCurriculumKey("MAT-01")).toBe(false);
    expect(isStudySessionCurriculumKey("1x")).toBe(false);
    expect(isStudySessionCurriculumKey("")).toBe(false);
    expect(isStudySessionCurriculumKey("a".repeat(129))).toBe(false);
    expect(isStudySessionCompletedV2Payload({ studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik", topicId: "paragraf" })).toBe(true);
    expect(isStudySessionCompletedV2Payload({ studySessionId: UUID_A, userId: UUID_B, subjectId: "matematik", topicId: null })).toBe(false);
    expect(isStudySessionCompletedV2Payload({ studySessionId: "not-a-uuid", userId: UUID_B, subjectId: "matematik", topicId: "paragraf" })).toBe(false);
  });
});

describe("neutral contract pipeline — W3-A domain vocabulary (§M13, contract-only)", () => {
  const EXAM_CATALOG = "shared/exam-catalog.v1.json";
  const CURRICULUM = "shared/curriculum.v1.json";
  const PREPARATION = "shared/preparation.v1.json";

  const examDefinition = { id: UUID_A, code: "kpss", name: "KPSS" };
  const examVersionSection = { curriculumSubjectId: UUID_B, questionCount: 40, categoryGroup: "gy", order: 0 };
  const examVersion = { id: UUID_C, examDefinitionId: UUID_A, publishedAt: "2026-09-07T12:00:00.000Z", sections: [examVersionSection] };

  const curriculumTopic = { id: UUID_A, legacySubjectId: null, legacyTopicId: null, name: "Kesirler", order: 0 };
  const curriculumSubject = { id: UUID_B, legacySubjectId: null, name: "Matematik", order: 0, topics: [curriculumTopic] };
  const curriculumVersion = { id: UUID_C, publishedAt: "2026-09-07T12:00:00.000Z", subjects: [curriculumSubject] };

  const preparation = {
    id: UUID_A,
    userId: UUID_B,
    examVersionId: UUID_C,
    curriculumVersionId: UUID_C,
    origin: "user_created",
    createdAt: "2026-09-07T12:00:00.000Z",
  };

  // --- ExamDefinition / ExamVersion ------------------------------------------

  it("ExamDefinition requires a stable lowercase snake_case code", async () => {
    const { def } = await resolveGraph();
    const examDef = def(EXAM_CATALOG, "ExamDefinition");
    expect(examDef(examDefinition)).toBe(true);
    expect(examDef({ ...examDefinition, code: "KPSS" })).toBe(false); // must be lowercase
    expect(examDef({ ...examDefinition, code: "1kpss" })).toBe(false); // must start a-z
    expect(examDef({ ...examDefinition, code: "" })).toBe(false);
    expect(examDef({ id: UUID_A, code: "kpss" })).toBe(false); // name missing
  });

  it("ExamVersion section layout carries questionCount/categoryGroup/order — relocated off legacy subjects (§M13.1)", async () => {
    const { def } = await resolveGraph();
    const version = def(EXAM_CATALOG, "ExamVersion");
    expect(version(examVersion), JSON.stringify(version.errors)).toBe(true);
    expect(version({ ...examVersion, sections: [] })).toBe(false); // minItems 1
    expect(version({ ...examVersion, sections: undefined })).toBe(false);
    const section = def(EXAM_CATALOG, "ExamVersionSection");
    expect(section({ ...examVersionSection, questionCount: 0 })).toBe(false); // minimum 1
    expect(section({ ...examVersionSection, order: -1 })).toBe(false); // minimum 0
    expect(section({ curriculumSubjectId: UUID_B, questionCount: 1, categoryGroup: "gy" })).toBe(false); // order missing
  });

  it("ExamVersion is immutable-on-publish only — no draft/archived/deprecated lifecycle field exists", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get("https://contracts.kpss-os.dev/schema/shared/exam-catalog.v1.json")!;
    const props = Object.keys(mod.doc.$defs.ExamVersion.properties);
    expect(props.sort()).toEqual(["examDefinitionId", "id", "publishedAt", "sections"].sort());
  });

  // --- CurriculumVersion subject/topic hierarchy -----------------------------

  it("CurriculumVersion models a subject -> topic hierarchy with nullable legacy mapping ids", async () => {
    const { def } = await resolveGraph();
    const version = def(CURRICULUM, "CurriculumVersion");
    expect(version(curriculumVersion), JSON.stringify(version.errors)).toBe(true);
    expect(version({ ...curriculumVersion, subjects: [] })).toBe(false); // minItems 1
    const subject = def(CURRICULUM, "CurriculumSubject");
    expect(subject({ ...curriculumSubject, topics: [] })).toBe(true); // a new subject MAY have zero topics yet
    expect(subject({ ...curriculumSubject, legacySubjectId: UUID_A })).toBe(true); // a migrated subject
    expect(subject({ ...curriculumSubject, legacySubjectId: undefined })).toBe(false); // key required, even though nullable
    const topic = def(CURRICULUM, "CurriculumTopic");
    expect(topic(curriculumTopic)).toBe(true);
    expect(topic({ ...curriculumTopic, legacyTopicId: "not-a-uuid" })).toBe(false);
  });

  it("CurriculumSubject/Topic/Version carry no question-count, category, weight, or Concept reference (§M13.1 ownership boundary)", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get("https://contracts.kpss-os.dev/schema/shared/curriculum.v1.json")!;
    for (const name of ["CurriculumSubject", "CurriculumTopic", "CurriculumVersion"]) {
      const props = Object.keys(mod.doc.$defs[name].properties);
      expect(props, name).not.toContain("questionCount");
      expect(props, name).not.toContain("category");
      expect(props, name).not.toContain("weight");
      expect(props, name).not.toContain("conceptId");
    }
    // Curriculum Registry did NOT absorb Concept ownership — no such resource is registered at all.
    expect(reg.byId.has("https://contracts.kpss-os.dev/schema/shared/concept.v1.json")).toBe(false);
  });

  // --- Preparation: no accidental single-Preparation invariant ---------------

  it("Preparation carries no selected/current/default flag that would imply exactly-one-per-user", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get("https://contracts.kpss-os.dev/schema/shared/preparation.v1.json")!;
    const props = Object.keys(mod.doc.$defs.Preparation.properties);
    for (const forbidden of ["selected", "current", "isDefault", "isSelected", "isCurrent", "active"]) {
      expect(props, forbidden).not.toContain(forbidden);
    }
  });

  it("a user MAY own many Preparation values — two distinct Preparations for the same userId both validate independently", async () => {
    const { def } = await resolveGraph();
    const validate = def(PREPARATION, "Preparation");
    const first = { ...preparation, id: UUID_A, origin: "user_created" };
    const second = { ...preparation, id: UUID_C, origin: "user_created" }; // same userId, different id
    expect(validate(first)).toBe(true);
    expect(validate(second)).toBe(true); // the schema has no notion of `first` at all — proves no singleton coupling
  });

  it("PreparationOrigin is exactly {migration_baseline, user_created} — no other provenance value", async () => {
    const { def } = await resolveGraph();
    const origin = def(PREPARATION, "PreparationOrigin");
    expect(origin("migration_baseline")).toBe(true);
    expect(origin("user_created")).toBe(true);
    expect(origin("admin_created")).toBe(false);
    expect(origin("")).toBe(false);
  });

  it("Preparation requires userId + a pinned ExamVersion + a pinned CurriculumVersion reference", async () => {
    const { def } = await resolveGraph();
    const validate = def(PREPARATION, "Preparation");
    expect(validate({ ...preparation, examVersionId: undefined })).toBe(false);
    expect(validate({ ...preparation, curriculumVersionId: undefined })).toBe(false);
    expect(validate({ ...preparation, userId: undefined })).toBe(false);
  });

  // --- new-producer strict enriched envelope compatibility for the 3 new events

  const W3A_EVENTS = [
    {
      module: "events/exam-version-published.v1.json",
      defName: "ExamVersionPublishedEvent",
      aggregateType: "examVersion",
      eventType: "examCatalog.examVersionPublished",
      payload: { examVersionId: UUID_A, examDefinitionId: UUID_B },
    },
    {
      module: "events/curriculum-version-published.v1.json",
      defName: "CurriculumVersionPublishedEvent",
      aggregateType: "curriculumVersion",
      eventType: "curriculum.curriculumVersionPublished",
      payload: { curriculumVersionId: UUID_A },
    },
    {
      module: "events/preparation-created.v1.json",
      defName: "PreparationCreatedEvent",
      aggregateType: "preparation",
      eventType: "preparation.preparationCreated",
      payload: { preparationId: UUID_A, userId: UUID_B, examVersionId: UUID_C, curriculumVersionId: UUID_A },
    },
  ] as const;

  it.each(W3A_EVENTS)(
    "$eventType is a strict enriched new-producer event (correlationId/causationId/aggregate identity REQUIRED)",
    async ({ module, defName, aggregateType, eventType, payload }) => {
      const { def } = await resolveGraph();
      const validate = def(module, defName);
      const base = {
        eventId: UUID_A,
        type: eventType,
        version: "1.0.0",
        occurredAt: "2026-09-24T12:00:00.000Z",
        traceId: "root-op-1",
        producer: "test-producer",
        payload,
        correlationId: "root-op-1",
        causationId: null as string | null,
        aggregateType,
        aggregateId: UUID_A,
      };
      expect(validate(base), JSON.stringify(validate.errors)).toBe(true);
      expect(validate({ ...base, correlationId: undefined })).toBe(false);
      expect(validate({ ...base, causationId: undefined })).toBe(false); // required KEY; only its VALUE may be null
      expect(validate({ ...base, aggregateType: undefined })).toBe(false);
      expect(validate({ ...base, aggregateType: "wrong" })).toBe(false); // const-pinned per event
      expect(validate({ ...base, aggregateId: undefined })).toBe(false);
      expect(validate({ ...base, correlationId: "has spaces" })).toBe(false); // strict LineageId
      expect(validate({ ...base, type: "wrong.discriminant" })).toBe(false);
      expect(validate({ ...base, version: "2.0.0" })).toBe(false); // MAJOR pinned to 1
    },
  );

  // --- command / query request+response wrappers ------------------------------

  it("PublishExamVersion / PublishCurriculumVersion / CreatePreparation commands validate a full round trip", async () => {
    const { def } = await resolveGraph();
    const publishExam = def("commands/exam-catalog.publish-exam-version.v1.json", "PublishExamVersionRequest");
    expect(publishExam({ id: examVersion.id, examDefinitionId: examVersion.examDefinitionId, sections: examVersion.sections })).toBe(true);
    expect(publishExam({ id: examVersion.id, examDefinitionId: examVersion.examDefinitionId, sections: [] })).toBe(false); // minItems 1
    const publishExamRes = def("commands/exam-catalog.publish-exam-version.v1.json", "PublishExamVersionResponse");
    expect(publishExamRes({ examVersion })).toBe(true);

    const publishCurriculum = def("commands/curriculum.publish-curriculum-version.v1.json", "PublishCurriculumVersionRequest");
    expect(publishCurriculum({ id: curriculumVersion.id, subjects: curriculumVersion.subjects })).toBe(true);
    expect(publishCurriculum({ id: curriculumVersion.id, subjects: [] })).toBe(false); // minItems 1
    const publishCurriculumRes = def("commands/curriculum.publish-curriculum-version.v1.json", "PublishCurriculumVersionResponse");
    expect(publishCurriculumRes({ curriculumVersion })).toBe(true);

    const createPrep = def("commands/preparation.create-preparation.v1.json", "CreatePreparationRequest");
    expect(createPrep({ id: preparation.id, userId: preparation.userId, examVersionId: preparation.examVersionId, curriculumVersionId: preparation.curriculumVersionId, origin: preparation.origin })).toBe(true);
    expect(createPrep({ id: preparation.id, userId: preparation.userId, examVersionId: preparation.examVersionId, curriculumVersionId: preparation.curriculumVersionId, origin: "admin_created" })).toBe(false);
    const createPrepRes = def("commands/preparation.create-preparation.v1.json", "CreatePreparationResponse");
    expect(createPrepRes({ preparation })).toBe(true);
  });

  it("GetExamVersion / GetCurriculumVersion / GetPreparation queries validate an id-only request and a full response", async () => {
    const { def } = await resolveGraph();
    const getExam = def("queries/exam-catalog.get-exam-version.v1.json", "GetExamVersionRequest");
    expect(getExam({ id: examVersion.id })).toBe(true);
    expect(getExam({})).toBe(false);
    const getExamRes = def("queries/exam-catalog.get-exam-version.v1.json", "GetExamVersionResponse");
    expect(getExamRes({ examVersion })).toBe(true);

    const getCurriculum = def("queries/curriculum.get-curriculum-version.v1.json", "GetCurriculumVersionRequest");
    expect(getCurriculum({ id: curriculumVersion.id })).toBe(true);
    const getCurriculumRes = def("queries/curriculum.get-curriculum-version.v1.json", "GetCurriculumVersionResponse");
    expect(getCurriculumRes({ curriculumVersion })).toBe(true);

    const getPrep = def("queries/preparation.get-preparation.v1.json", "GetPreparationRequest");
    expect(getPrep({ id: preparation.id })).toBe(true);
    const getPrepRes = def("queries/preparation.get-preparation.v1.json", "GetPreparationResponse");
    expect(getPrepRes({ preparation })).toBe(true);
  });

  // --- generated-target parity spot-check (TS/Java/Kotlin/Go all carry the new vocabulary)

  it("the new vocabulary is generated into every neutral target (TS/Java/Kotlin/Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of ["ExamDefinition", "ExamVersion", "ExamVersionSection", "CurriculumVersion", "CurriculumSubject", "CurriculumTopic", "Preparation", "PreparationOrigin"]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type ExamVersion struct/);
    expect(go).toMatch(/type CurriculumVersion struct/);
    expect(go).toMatch(/type Preparation struct/);
    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kt).toMatch(/data class ExamVersion\(/);
    expect(kt).toMatch(/data class CurriculumVersion\(/);
    expect(kt).toMatch(/data class Preparation\(/);
    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of ["ExamVersion", "CurriculumVersion", "Preparation", "PreparationCreatedEvent", "ExamVersionPublishedEvent", "CurriculumVersionPublishedEvent"]) {
      const src = await readFile(path.join(javaDir, `${cls}.java`), "utf8");
      expect(src, cls).toMatch(new RegExp(`class ${cls}\\b`));
    }
  });
});

describe("neutral contract pipeline — W12-C target generation", () => {
  const W12C_ENUM_DEFS = [
    "RealtimeGameAnswerShape",
    "RealtimeGameAnswerVerdict",
    "RealtimeGameFinalizeState",
    "RealtimeGameTerminationOutcome",
    "RealtimeGameCheckpointStatus",
    "GameCoreReserveRealtimeSessionFailureCode",
  ] as const;

  const W12C_OBJECT_DEFS = [
    "RealtimeGameHelloStart",
    "RealtimeGameHelloMessage",
    "RealtimeGameResumeMessage",
    "RealtimeGameAnswerMessage",
    "RealtimeGameLeaveMessage",
    "RealtimeGamePingMessage",
    "RealtimeGameWelcomeMessage",
    "RealtimeGameQuestionItem",
    "RealtimeGameQuestionMessage",
    "RealtimeGameAnswerResultMessage",
    "RealtimeGameFinalizeStatusMessage",
    "RealtimeGameTerminatedMessage",
    "RealtimeGameErrorMessage",
    "RealtimeGamePongMessage",
    "RealtimeGameServerItem",
    "RealtimeGameCheckpoint",
    "GameCoreReserveRealtimeSessionRequest",
    "GameCoreReserveRealtimeSessionAnswerKey",
    "GameCoreReserveRealtimeSessionItem",
    "GameCoreReserveRealtimeSessionResponse",
    "GameCoreReserveRealtimeSessionFailure",
  ] as const;

  it("all 27 W12-C $defs are emitted into TS, Go, Kotlin, and Java targets", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of W12C_ENUM_DEFS) {
      expect(ts, `TS enum ${name}`).toMatch(new RegExp(`export type ${name}\\b`));
    }
    for (const name of W12C_OBJECT_DEFS) {
      expect(ts, `TS interface ${name}`).toMatch(new RegExp(`export interface ${name}\\b`));
    }

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    for (const name of W12C_ENUM_DEFS) {
      expect(go, `Go enum ${name}`).toMatch(new RegExp(`type ${name} string\\b`));
    }
    for (const name of W12C_OBJECT_DEFS) {
      expect(go, `Go struct ${name}`).toMatch(new RegExp(`type ${name} struct\\b`));
    }

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    for (const name of W12C_ENUM_DEFS) {
      expect(kt, `Kotlin enum ${name}`).toMatch(new RegExp(`enum class ${name}\\(`));
    }
    for (const name of W12C_OBJECT_DEFS) {
      expect(kt, `Kotlin data class ${name}`).toMatch(new RegExp(`data class ${name}\\(`));
    }

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const name of W12C_ENUM_DEFS) {
      const src = await readFile(path.join(javaDir, `${name}.java`), "utf8");
      expect(src, `Java enum ${name}`).toMatch(new RegExp(`public enum ${name}\\b`));
    }
    for (const name of W12C_OBJECT_DEFS) {
      const src = await readFile(path.join(javaDir, `${name}.java`), "utf8");
      expect(src, `Java class ${name}`).toMatch(new RegExp(`public final class ${name}\\b`));
    }
  });
});
