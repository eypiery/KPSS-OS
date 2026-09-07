/**
 * @fileoverview Focused adversarial regressions for the SECOND Codex M9.2
 * remediation (MIGRATION_ROADMAP §M9.2). Closes four MEDIUM findings:
 *
 *   M1  the tolerant reader / legacy adapter still accepted a non-null
 *       `causationId` equal to the event's own `eventId` (self-causation).
 *   M2  the neutral IR could not classify an OPTIONAL / referenced numeric
 *       scalar, nor a TRUE-nullable primitive ref, and had no fail-closed guard
 *       for non-composable `$ref` siblings.
 *   M3  the canonical `tracestate` JSON Schema and the Node validator accepted
 *       different domains, and `sanitizeTracestate` silently trimmed.
 *   M4  the earlier remediation tests did not exercise these exact paths.
 *
 * Hermetic: no network, no DB, synthetic identifiers only. Every non-printable
 * test vector is built with `String.fromCharCode` so the file stays plain text.
 */

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";

import { bundleSchema } from "../../../../contracts/codegen/bundle.mjs";
import { buildIR } from "../../../../contracts/codegen/ir.mjs";
import { emitNeutralTargets } from "../../../../contracts/codegen/emit.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import type { EventEnvelope } from "../events.js";
import {
  createEnrichedEventEnvelope,
  createEventEnvelope,
  isEnrichedEventEnvelope,
  upgradeLegacyEventEnvelope,
  validateEventEnvelope,
} from "../events.js";
import { isValidTracestate, sanitizeTracestate } from "../trace.js";

// ---------------------------------------------------------------------------
// shared fixtures
// ---------------------------------------------------------------------------

const EVENT_ID = "00000000-0000-4000-8000-0000000000a1";
const CORR_ID = "corr-root-1";
const legacy: EventEnvelope = {
  eventId: EVENT_ID,
  type: "study.session.completed",
  version: "1.0.0",
  occurredAt: "2026-09-07T12:00:00.000Z",
  traceId: "req-root-abc123",
  producer: "kpss-core",
  payload: { studySessionId: EVENT_ID, userId: EVENT_ID, subjectId: EVENT_ID, topicId: null },
};

const ch = (code: number) => String.fromCharCode(code);
const CH = {
  TAB: ch(0x09),
  LF: ch(0x0a),
  CR: ch(0x0d),
  NUL: ch(0x00),
  BEL: ch(0x07),
  DEL: ch(0x7f),
  NEL: ch(0x85), // C1 control
  NBSP: ch(0xa0),
  ZWSP: ch(0x200b), // zero-width space (non-ASCII)
  ACCENT_E: ch(0xe9), // "é"
} as const;

/** Build a one-off IR from synthetic scalar defs + `Sample` object props (attack fixtures, never business). */
function ir(scalarDefs: Record<string, unknown>, sampleProps: Record<string, unknown>, sampleRequired: string[] = []) {
  return buildIR({
    $schema: "x",
    $id: "x",
    title: "T",
    description: "d",
    type: "object",
    properties: {},
    required: [],
    $defs: {
      ...scalarDefs,
      Sample: { title: "Sample", type: "object", properties: sampleProps, required: sampleRequired },
    },
  });
}

type IrField = { name: string; type: Record<string, unknown>; required: boolean; nullable: boolean };
function sampleFields(built: ReturnType<typeof buildIR>): Record<string, IrField> {
  const s = built.types.find((t: { name: string }) => t.name === "Sample") as { fields: IrField[] };
  return Object.fromEntries(s.fields.map((f) => [f.name, f]));
}
function targetsOf(built: ReturnType<typeof buildIR>) {
  const files = emitNeutralTargets(built, { block: "/* b */", line: "// b" });
  return {
    java: [...files].find(([k]) => k.endsWith("Sample.java"))![1],
    kotlin: [...files].find(([k]) => k.endsWith("Contracts.kt"))![1],
    go: [...files].find(([k]) => k.endsWith("contracts.go"))![1],
  };
}
const javaOf = (built: ReturnType<typeof buildIR>) => targetsOf(built).java;

// ===========================================================================
// M1 — self-causation in the tolerant reader + legacy adapter
// ===========================================================================

describe("M1 — self-causation is rejected by the tolerant reader and the legacy adapter", () => {
  it("validateEventEnvelope REJECTS a non-null causationId equal to eventId", () => {
    // reproduction: before the fix this returned `true`.
    expect(validateEventEnvelope({ ...legacy, causationId: EVENT_ID })).toBe(false);
    // rejected whether or not correlationId is present
    expect(validateEventEnvelope({ ...legacy, correlationId: CORR_ID, causationId: EVENT_ID })).toBe(false);
  });

  it("validateEventEnvelope still REJECTS causationId === correlationId (§O10 retained)", () => {
    expect(validateEventEnvelope({ ...legacy, correlationId: "same", causationId: "same" })).toBe(false);
  });

  it("legacy compatibility is unchanged: absent causationId and causationId=null stay valid", () => {
    expect(validateEventEnvelope(legacy)).toBe(true); // no causationId key at all
    expect(validateEventEnvelope({ ...legacy, causationId: null })).toBe(true);
    expect(validateEventEnvelope({ ...legacy, correlationId: legacy.traceId, causationId: null })).toBe(true);
    expect(validateEventEnvelope({ ...legacy, causationId: "some-other-parent" })).toBe(true);
  });

  it("upgradeLegacyEventEnvelope THROWS on a self-caused input — never returns a NormalizedEventEnvelope", () => {
    const attack = { ...legacy, causationId: EVENT_ID };
    expect(() => upgradeLegacyEventEnvelope(attack as EventEnvelope)).toThrow(/not a valid EventEnvelope/);
  });

  it("upgradeLegacyEventEnvelope normal legacy fallback is UNCHANGED (no sanitization)", () => {
    const frozen = Object.freeze({ ...legacy, traceId: "legacy:trace value/123" });
    const up = upgradeLegacyEventEnvelope(frozen);
    expect(up.correlationId).toBe("legacy:trace value/123"); // traceId verbatim
    expect(up.causationId).toBe(null);
    expect(up).not.toHaveProperty("aggregateType");
    expect(validateEventEnvelope(up)).toBe(true);
    const withParent = upgradeLegacyEventEnvelope({ ...legacy, causationId: "explicit-parent" });
    expect(withParent.causationId).toBe("explicit-parent");
  });

  it("isEnrichedEventEnvelope + strict factory also reject self-causation (unchanged)", () => {
    const enriched = { ...legacy, correlationId: CORR_ID, causationId: null, aggregateType: "study_session", aggregateId: EVENT_ID };
    expect(isEnrichedEventEnvelope(enriched)).toBe(true);
    expect(isEnrichedEventEnvelope({ ...enriched, causationId: EVENT_ID })).toBe(false);
    expect(() =>
      createEnrichedEventEnvelope({
        eventId: EVENT_ID, type: "x.y.z", traceId: "t", producer: "p", payload: {},
        aggregateType: "a", aggregateId: "b", correlationId: CORR_ID, causationId: EVENT_ID,
      }),
    ).toThrow();
  });
});

// ===========================================================================
// M3 — one exact, non-mutating tracestate domain; Node vs resolved schema parity
// ===========================================================================

describe("M3 — tracestate: one exact NON-MUTATING domain, Node vs resolved JSON Schema", () => {
  const VECTORS: [string, boolean][] = [
    // valid — opaque, leading/trailing U+0020 spaces tolerated + preserved
    ["vendor=value", true],
    ["a=b,c=d", true],
    ["rojo=00f067aa0ba902b7,congo=t61rcWkgMzE", true],
    [" leading", true],
    ["trailing ", true],
    [" both ", true],
    ["x".repeat(512), true],
    // invalid — empty / whitespace-only
    ["", false],
    [" ", false],
    ["     ", false],
    // invalid — tab / newline / carriage return (incl. embedded)
    [CH.TAB, false],
    [CH.LF, false],
    [CH.CR, false],
    [`a${CH.TAB}b`, false],
    [`a${CH.LF}b`, false],
    [`a${CH.CR}b`, false],
    // invalid — C0 / C1 controls, DEL, NBSP
    [CH.NUL, false],
    [`a${CH.NUL}b`, false],
    [CH.BEL, false],
    [CH.DEL, false],
    [`a${CH.DEL}b`, false],
    [CH.NEL, false],
    [`a${CH.NEL}b`, false],
    [CH.NBSP, false],
    [`a${CH.NBSP}b`, false],
    // invalid — non-ASCII (incl. zero-width)
    [CH.ACCENT_E, false],
    ["中文", false],
    [CH.ZWSP, false],
    [`a${CH.ZWSP}b`, false],
    // invalid — raw length overflow
    ["x".repeat(513), false],
  ];

  it("isValidTracestate matches the documented domain for every vector", () => {
    for (const [v, want] of VECTORS) {
      expect(isValidTracestate(v), `isValidTracestate(${JSON.stringify(v)})`).toBe(want);
    }
  });

  it("PARITY MATRIX — the RESOLVED JSON Schema gives the SAME verdict as Node for every vector", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    let agree = 0;
    for (const [v, want] of VECTORS) {
      const nodeVerdict = isValidTracestate(v);
      const schemaVerdict = envelope({ ...legacy, tracestate: v }) as boolean;
      expect(nodeVerdict, `node ${JSON.stringify(v)}`).toBe(want);
      expect(schemaVerdict, `resolved-schema ${JSON.stringify(v)}`).toBe(want);
      expect(schemaVerdict, `PARITY ${JSON.stringify(v)}`).toBe(nodeVerdict);
      if (schemaVerdict === nodeVerdict) agree++;
    }
    expect(agree).toBe(VECTORS.length); // X / X agree
  });

  it("whitespace-only, control-char, non-ASCII and raw-length ATTACKS are rejected by BOTH", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const attacks = [
      "   ", CH.TAB, CH.LF, CH.CR, `a${CH.TAB}b`, `a${CH.LF}b`, CH.NUL, CH.DEL, CH.NEL, CH.ZWSP,
      CH.ACCENT_E, "中文", "x".repeat(513),
    ];
    for (const a of attacks) {
      expect(isValidTracestate(a), `node ${JSON.stringify(a)}`).toBe(false);
      expect(envelope({ ...legacy, tracestate: a }), `schema ${JSON.stringify(a)}`).toBe(false);
    }
  });

  it("sanitizeTracestate is NON-MUTATING — an accepted value comes back character-for-character", () => {
    for (const v of ["vendor=value", " leading", "trailing ", " both ", "  x  ", "a=b, c=d"]) {
      expect(sanitizeTracestate(v)).toBe(v); // identical string, not trimmed / folded
    }
    expect(sanitizeTracestate(` foo${CH.TAB} `)).toBe(null); // rejected -> null, never a mutated string
    expect(sanitizeTracestate("   ")).toBe(null);
    expect(sanitizeTracestate(undefined)).toBe(null);
  });

  it("the envelope factories carry an accepted tracestate through UNCHANGED (no trim)", () => {
    const spaced = " vendor=xyz ";
    const tolerant = createEventEnvelope({
      eventId: EVENT_ID, type: "x.y.z", traceId: "t", producer: "p", payload: {}, tracestate: spaced,
    });
    expect(tolerant.tracestate).toBe(spaced);
    const strict = createEnrichedEventEnvelope({
      eventId: EVENT_ID, type: "x.y.z", traceId: "t", producer: "p", payload: {},
      aggregateType: "a", aggregateId: "b", correlationId: CORR_ID, causationId: null, tracestate: spaced,
    });
    expect(strict.tracestate).toBe(spaced);
    expect(validateEventEnvelope({ ...legacy, tracestate: spaced })).toBe(true);
  });

  it("createEnrichedEventEnvelope REJECTS an out-of-domain tracestate with a tracestate-specific error", () => {
    expect(() =>
      createEnrichedEventEnvelope({
        eventId: EVENT_ID, type: "x.y.z", traceId: "t", producer: "p", payload: {},
        aggregateType: "a", aggregateId: "b", correlationId: CORR_ID, causationId: null, tracestate: `bad${CH.TAB}value`,
      }),
    ).toThrow(/tracestate/);
  });

  it("the canonical Tracestate scalar and the bundled envelope field share ONE pattern", async () => {
    const bundled = (await bundleSchema()) as unknown as {
      $defs: Record<string, { properties: Record<string, { pattern?: string; minLength?: number; maxLength?: number }> }>;
    };
    const ts = bundled.$defs.EventEnvelope.properties.tracestate;
    expect(ts.pattern).toBe("^[ -~]*[!-~][ -~]*$");
    expect(ts.minLength).toBe(1);
    expect(ts.maxLength).toBe(512);
  });
});

// ===========================================================================
// M2 — referenced numeric scalars, TRUE nullability, false-nullable, fail-closed
// ===========================================================================

describe("M2 — the neutral IR classifies referenced primitive scalars generically", () => {
  const NUMERIC_SCALARS = {
    IntScalar: { title: "IntScalar", type: "integer" },
    NumScalar: { title: "NumScalar", type: "number" },
    BoolScalar: { title: "BoolScalar", type: "boolean" },
  };

  it("OPTIONAL primitive refs classify + BOX in Java (absence must stay representable)", () => {
    const built = ir(
      NUMERIC_SCALARS,
      {
        reqInt: { $ref: "#/$defs/IntScalar" },
        optInt: { $ref: "#/$defs/IntScalar" },
        optNum: { $ref: "#/$defs/NumScalar" },
        optBool: { $ref: "#/$defs/BoolScalar" },
      },
      ["reqInt"],
    );
    const f = sampleFields(built);
    // IR metadata: required?, nullable?, resolved primitive kind
    expect(f.optInt).toMatchObject({ required: false, nullable: false, type: { int: true } });
    expect(f.optNum).toMatchObject({ required: false, nullable: false, type: { number: true } });
    expect(f.optBool).toMatchObject({ required: false, nullable: false, type: { bool: true } });
    expect(f.reqInt).toMatchObject({ required: true, nullable: false, type: { int: true } });

    const { java, kotlin, go } = targetsOf(built);
    expect(java).toMatch(/private long reqInt;/); // required non-null -> primitive
    expect(java).toMatch(/private Long optInt;/);
    expect(java).toMatch(/private Double optNum;/);
    expect(java).toMatch(/private Boolean optBool;/);
    expect(java).toMatch(/public Long getOptInt\(\)/);
    expect(java).toMatch(/public void setOptInt\(Long optInt\)/);
    expect(kotlin).toMatch(/val optInt: Long\? = null/);
    expect(kotlin).toMatch(/val reqInt: Long,/);
    expect(go).toMatch(/OptInt\s+\*int64\s+`json:"optInt,omitempty"`/);
    expect(go).toMatch(/ReqInt\s+int64\s+`json:"reqInt"`/);
  });

  it("Java ABSENT vs ZERO — an optional numeric ref is boxed so null (absent) != 0", () => {
    const built = ir(NUMERIC_SCALARS, { optCount: { $ref: "#/$defs/IntScalar" } }, []);
    expect(sampleFields(built).optCount).toMatchObject({ required: false, nullable: false });
    expect(javaOf(built)).toMatch(/private Long optCount;/);
    expect(javaOf(built)).not.toMatch(/private long optCount;/);
  });

  it("TRUE nullable primitive refs (integer / number / boolean) classify + box even when REQUIRED", () => {
    const built = ir(
      {
        NullableInt: { title: "NullableInt", type: ["integer", "null"] },
        NullableNum: { title: "NullableNum", type: ["number", "null"] },
        NullableBool: { title: "NullableBool", type: ["boolean", "null"] },
      },
      {
        n1: { $ref: "#/$defs/NullableInt" },
        n2: { $ref: "#/$defs/NullableNum" },
        n3: { $ref: "#/$defs/NullableBool" },
      },
      ["n1", "n2", "n3"],
    );
    const f = sampleFields(built);
    expect(f.n1).toMatchObject({ required: true, nullable: true, type: { int: true } });
    expect(f.n2).toMatchObject({ required: true, nullable: true, type: { number: true } });
    expect(f.n3).toMatchObject({ required: true, nullable: true, type: { bool: true } });
    const java = javaOf(built);
    expect(java).toMatch(/private Long n1;/);
    expect(java).toMatch(/private Double n2;/);
    expect(java).toMatch(/private Boolean n3;/);
  });

  it("TRUE nullable integer ENUM (`null` in the enum) is presence-capable / boxed", () => {
    const built = ir(
      { NullableIntEnum: { title: "NullableIntEnum", type: ["integer", "null"], enum: [0, 1, null] } },
      {
        reqEnum: { $ref: "#/$defs/NullableIntEnum" },
        optEnum: { $ref: "#/$defs/NullableIntEnum" },
      },
      ["reqEnum"],
    );
    const f = sampleFields(built);
    expect(f.reqEnum).toMatchObject({ required: true, nullable: true });
    expect(f.optEnum).toMatchObject({ required: false, nullable: true });
    const java = javaOf(built);
    expect(java).toMatch(/private Long reqEnum;/); // boxed — presence + null both representable
    expect(java).toMatch(/private Long optEnum;/);
  });

  it("FALSE-nullable fixtures are NOT widened into validity", () => {
    // `type: ["integer","null"]` + `enum: [0,1]` — `null` not in enum => NOT nullable.
    const enumFixture = ir(
      { FalseNullableIntEnum: { title: "FalseNullableIntEnum", type: ["integer", "null"], enum: [0, 1] } },
      {
        reqBad: { $ref: "#/$defs/FalseNullableIntEnum" },
        optBad: { $ref: "#/$defs/FalseNullableIntEnum" },
      },
      ["reqBad"],
    );
    const ef = sampleFields(enumFixture);
    expect(ef.reqBad.nullable).toBe(false); // recognized as NON-NULLABLE
    expect(javaOf(enumFixture)).toMatch(/private long reqBad;/); // required + non-null -> primitive
    expect(javaOf(enumFixture)).toMatch(/private Long optBad;/); // optional boxes for PRESENCE, not nullability

    // `$ref` to `type:"integer"` + sibling `type: ["integer","null"]` — conjunctive.
    const siblingFixture = ir(
      { IntScalar: { title: "IntScalar", type: "integer" } },
      { widened: { $ref: "#/$defs/IntScalar", type: ["integer", "null"] } },
      ["widened"],
    );
    expect(sampleFields(siblingFixture).widened.nullable).toBe(false);
    expect(javaOf(siblingFixture)).toMatch(/private long widened;/);
  });

  it("$REF SIBLING CONJUNCTION — the RESOLVED schema keeps `null` invalid; the IR agrees", () => {
    const ajv = new Ajv2020({ strict: false });
    addFormats(ajv);
    const widened = ajv.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: { f: { $ref: "#/$defs/IntScalar", type: ["integer", "null"] } },
      required: ["f"],
      $defs: { IntScalar: { type: "integer" } },
    });
    expect(widened({ f: 7 })).toBe(true);
    expect(widened({ f: null })).toBe(false); // NOT widened by the sibling

    const narrowed = ajv.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: { f: { $ref: "#/$defs/NullableInt", type: "integer" } },
      required: ["f"],
      $defs: { NullableInt: { type: ["integer", "null"] } },
    });
    expect(narrowed({ f: 7 })).toBe(true);
    expect(narrowed({ f: null })).toBe(false);

    const built = ir(
      {
        IntScalar: { title: "IntScalar", type: "integer" },
        NullableInt: { title: "NullableInt", type: ["integer", "null"] },
      },
      {
        widened: { $ref: "#/$defs/IntScalar", type: ["integer", "null"] },
        narrowed: { $ref: "#/$defs/NullableInt", type: "integer" },
      },
      ["widened", "narrowed"],
    );
    const f = sampleFields(built);
    expect(f.widened.nullable).toBe(false);
    expect(f.narrowed.nullable).toBe(false);
  });

  it("FAIL CLOSED — an unsupported constraining `$ref` sibling makes buildIR throw (it does not guess)", () => {
    expect(() =>
      ir(
        { IntScalar: { title: "IntScalar", type: "integer" } },
        { f: { $ref: "#/$defs/IntScalar", minimum: 5 } },
        [],
      ),
    ).toThrow(/unsupported constraining sibling|fail closed/i);

    expect(() =>
      ir(
        { IntScalar: { title: "IntScalar", type: "integer" } },
        { f: { $ref: "#/$defs/IntScalar", type: "string" } },
        [],
      ),
    ).toThrow(/disagrees with referenced|fail closed/i);
  });

  it("REQUIRED non-null numeric refs (integer / number / boolean) stay primitive — no semantic loss", () => {
    const built = ir(
      {
        IntScalar: { title: "IntScalar", type: "integer" },
        NumScalar: { title: "NumScalar", type: "number" },
        BoolScalar: { title: "BoolScalar", type: "boolean" },
      },
      {
        i: { $ref: "#/$defs/IntScalar" },
        n: { $ref: "#/$defs/NumScalar" },
        b: { $ref: "#/$defs/BoolScalar" },
      },
      ["i", "n", "b"],
    );
    const { java, kotlin, go } = targetsOf(built);
    expect(java).toMatch(/private long i;/);
    expect(java).toMatch(/private double n;/);
    expect(java).toMatch(/private boolean b;/);
    expect(kotlin).toMatch(/val i: Long[,\n]/); // non-nullable (no `?`)
    expect(kotlin).toMatch(/val n: Double[,\n]/);
    expect(kotlin).toMatch(/val b: Boolean[ ,\n]/);
    expect(kotlin).not.toMatch(/val [inb]: (Long|Double|Boolean)\?/);
    expect(go).toMatch(/I\s+int64\s+`json:"i"`/);
    expect(go).toMatch(/N\s+float64\s+`json:"n"`/);
    expect(go).toMatch(/B\s+bool\s+`json:"b"`/);
  });
});

// ===========================================================================
// THIRD REMEDIATION — fail-closed JSON Schema $ref composition
//
// Codex re-audit MEDIUM: ir.mjs silently lost value/nullability semantics for
// $ref-sibling enum/const and for referenced primitive targets containing
// not / oneOf / anyOf / allOf. The smallest correct fix is FAIL CLOSED — the IR
// throws before emission whenever it cannot represent the COMPLETE effective
// semantics of a referenced primitive composition.
// ===========================================================================

describe("REF-COMPOSITION — the IR fails closed on composition it cannot represent", () => {
  const ajv2020 = () => {
    const a = new Ajv2020({ strict: false });
    addFormats(a);
    return a;
  };

  // Each entry: the actual Draft 2020-12 accepted set differs from what a plain
  // "nullable integer" IR field would encode → the IR MUST throw, not approximate.
  const SIBLING_ATTACKS: Array<{
    name: string;
    target: Record<string, unknown>;
    prop: Record<string, unknown>;
    probes: Array<[unknown, boolean]>;
    err: RegExp;
  }> = [
    {
      name: "$ref sibling enum [1, null] (target nullable integer)",
      target: { type: ["integer", "null"] },
      prop: { $ref: "#/$defs/Target", enum: [1, null] },
      probes: [
        [1, true],
        [null, true],
        [2, false], // <- a plain nullable-integer IR field would wrongly accept this
      ],
      err: /unsupported constraining sibling.*\[enum\]|fail closed/i,
    },
    {
      name: "$ref sibling const 1 (target nullable integer)",
      target: { type: ["integer", "null"] },
      prop: { $ref: "#/$defs/Target", const: 1 },
      probes: [
        [1, true],
        [null, false],
        [2, false],
      ],
      err: /unsupported constraining sibling.*\[const\]|fail closed/i,
    },
    {
      name: "$ref sibling incompatible enum ['wrong', null] (accepted set becomes {null})",
      target: { type: ["integer", "null"] },
      prop: { $ref: "#/$defs/Target", enum: ["wrong", null] },
      probes: [
        [1, false],
        [null, true],
        ["wrong", false],
      ],
      err: /unsupported constraining sibling.*\[enum\]|fail closed/i,
    },
  ];

  const TARGET_COMPOSITION_ATTACKS: Array<{
    name: string;
    target: Record<string, unknown>;
    probes: Array<[unknown, boolean]>;
    err: RegExp;
  }> = [
    {
      name: "target integer|null + not {type:null} (null rejected)",
      target: { type: ["integer", "null"], not: { type: "null" } },
      probes: [
        [1, true],
        [null, false],
      ],
      err: /unsupported composition keyword.*\[not\]|fail closed/i,
    },
    {
      name: "target integer|null + oneOf [integer] (null rejected)",
      target: { type: ["integer", "null"], oneOf: [{ type: "integer" }] },
      probes: [
        [1, true],
        [null, false],
      ],
      err: /unsupported composition keyword.*\[oneOf\]|fail closed/i,
    },
    {
      name: "target integer|null + anyOf [integer] (null rejected)",
      target: { type: ["integer", "null"], anyOf: [{ type: "integer" }] },
      probes: [
        [1, true],
        [null, false],
      ],
      err: /unsupported composition keyword.*\[anyOf\]|fail closed/i,
    },
    {
      name: "target integer|null + allOf [integer] (null rejected; must NOT misclassify as object)",
      target: { type: ["integer", "null"], allOf: [{ type: "integer" }] },
      probes: [
        [1, true],
        [null, false],
      ],
      err: /unsupported composition keyword.*\[allOf\]|fail closed/i,
    },
    {
      name: "target integer|null + if/then/else (null rejected)",
      target: { type: ["integer", "null"], if: { type: "null" }, then: false, else: { type: "integer" } },
      probes: [
        [1, true],
        [null, false],
      ],
      err: /unsupported composition keyword.*\b(if|then|else)\b|fail closed/i,
    },
  ];

  it("PROOF — every attack schema has Draft 2020-12 semantics a nullable-primitive IR field cannot encode", () => {
    for (const c of SIBLING_ATTACKS) {
      const v = ajv2020().compile({
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        properties: { f: c.prop },
        required: ["f"],
        $defs: { Target: c.target },
      });
      for (const [val, want] of c.probes) {
        expect(v({ f: val }), `${c.name} :: ${JSON.stringify(val)}`).toBe(want);
      }
    }
    for (const c of TARGET_COMPOSITION_ATTACKS) {
      const v = ajv2020().compile({
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        properties: { f: { $ref: "#/$defs/Target" } },
        required: ["f"],
        $defs: { Target: c.target },
      });
      for (const [val, want] of c.probes) {
        expect(v({ f: val }), `${c.name} :: ${JSON.stringify(val)}`).toBe(want);
      }
      // sanity: the "nullable integer" approximation the IR would otherwise emit
      // disagrees with the real schema on `null`.
      expect(v({ f: null })).toBe(false);
    }
  });

  it("$REF SIBLING ENUM — buildIR throws", () => {
    expect(() =>
      ir({ Target: { title: "Target", type: ["integer", "null"] } }, { f: { $ref: "#/$defs/Target", enum: [1, null] } }, ["f"]),
    ).toThrow(SIBLING_ATTACKS[0].err);
  });

  it("$REF SIBLING CONST — buildIR throws", () => {
    expect(() =>
      ir({ Target: { title: "Target", type: ["integer", "null"] } }, { f: { $ref: "#/$defs/Target", const: 1 } }, ["f"]),
    ).toThrow(SIBLING_ATTACKS[1].err);
  });

  it("$REF SIBLING INCOMPATIBLE ENUM — buildIR throws", () => {
    expect(() =>
      ir({ Target: { title: "Target", type: ["integer", "null"] } }, { f: { $ref: "#/$defs/Target", enum: ["wrong", null] } }, ["f"]),
    ).toThrow(SIBLING_ATTACKS[2].err);
  });

  it("TARGET PRIMITIVE COMPOSITION (not / oneOf / anyOf / allOf / if-then-else) — buildIR throws", () => {
    for (const c of TARGET_COMPOSITION_ATTACKS) {
      expect(
        () => ir({ Target: { title: "Target", ...c.target } }, { f: { $ref: "#/$defs/Target" } }, ["f"]),
        c.name,
      ).toThrow(c.err);
    }
  });

  it("MISCLASSIFICATION GUARD — a primitive alias that also carries `allOf` is NOT treated as an object", () => {
    // before the fix this landed in the `object` bucket and crashed the emitter.
    expect(() =>
      ir({ Target: { title: "Target", type: ["integer", "null"], allOf: [{ type: "integer" }] } }, { f: { $ref: "#/$defs/Target" } }, ["f"]),
    ).toThrow(/unsupported composition keyword.*\[allOf\]|fail closed/i);
    // it never reaches emission and never produces an empty `Target` object type
    let built: ReturnType<typeof buildIR> | null = null;
    try {
      built = ir({ Target: { title: "Target", type: "integer", allOf: [{ minimum: 0 }] } }, { f: { $ref: "#/$defs/Target" } }, ["f"]);
    } catch {
      built = null;
    }
    expect(built).toBe(null);
  });

  it("a standalone (unreferenced) primitive-alias with composition ALSO fails closed", () => {
    expect(() =>
      buildIR({
        $schema: "x", $id: "x", title: "T", description: "d", type: "object", properties: {}, required: [],
        $defs: { Lonely: { title: "Lonely", type: ["number", "null"], not: { type: "null" } } },
      }),
    ).toThrow(/unsupported composition keyword.*\[not\]|fail closed/i);
  });

  // ---- SUPPORTED subset must keep working -----------------------------------

  it("TYPE-SIBLING CONJUNCTION regression — the supported type-only narrowing still works", () => {
    // A. target integer, sibling ["integer","null"] — sibling cannot WIDEN null in
    const a = ir(
      { T: { title: "T", type: "integer" } },
      { f: { $ref: "#/$defs/T", type: ["integer", "null"] } },
      ["f"],
    );
    expect(sampleFields(a).f).toMatchObject({ nullable: false, type: { int: true } });

    // B. target ["integer","null"], sibling "integer" — sibling NARROWS null away
    const b = ir(
      { T: { title: "T", type: ["integer", "null"] } },
      { f: { $ref: "#/$defs/T", type: "integer" } },
      ["f"],
    );
    expect(sampleFields(b).f).toMatchObject({ nullable: false, type: { int: true } });

    // C. simple nullable target, no constraining sibling — stays nullable
    const c = ir(
      { T: { title: "T", type: ["integer", "null"] } },
      { f: { $ref: "#/$defs/T" } },
      ["f"],
    );
    expect(sampleFields(c).f).toMatchObject({ nullable: true, type: { int: true } });

    // …and the actual schema agrees on A and B (null invalid)
    const av = ajv2020();
    const va = av.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object", properties: { f: { $ref: "#/$defs/T", type: ["integer", "null"] } }, required: ["f"],
      $defs: { T: { type: "integer" } },
    });
    expect(va({ f: 1 })).toBe(true);
    expect(va({ f: null })).toBe(false);
  });

  it("annotation-only `$ref` siblings (description / title / $comment) remain supported", () => {
    const built = ir(
      { T: { title: "T", type: "integer" } },
      { f: { $ref: "#/$defs/T", description: "a doc", title: "F", $comment: "note" } },
      ["f"],
    );
    expect(sampleFields(built).f).toMatchObject({ nullable: false, type: { int: true }, required: true });
  });

  it("SIMPLE primitive-alias constraints (pattern / format / minLength / minimum) still build", () => {
    const built = ir(
      {
        Patterned: { title: "Patterned", type: "string", pattern: "^x+$", minLength: 1, maxLength: 4 },
        Ranged: { title: "Ranged", type: "integer", minimum: 0, maximum: 9 },
        Formatted: { title: "Formatted", type: "string", format: "uuid" },
      },
      {
        p: { $ref: "#/$defs/Patterned" },
        r: { $ref: "#/$defs/Ranged" },
        u: { $ref: "#/$defs/Formatted" },
      },
      ["p", "r", "u"],
    );
    const f = sampleFields(built);
    expect(f.p).toMatchObject({ type: { scalar: "string" }, nullable: false });
    expect(f.r).toMatchObject({ type: { int: true }, nullable: false });
    expect(f.u).toMatchObject({ type: { scalar: "string" }, nullable: false });
  });

  it("TARGET integer ENUM definitions are NOT rejected (enum on the target, not a $ref sibling)", () => {
    // false-nullable target enum: null not in enum -> nullable false
    const falseNullable = ir(
      { E: { title: "E", type: ["integer", "null"], enum: [0, 1] } },
      { req: { $ref: "#/$defs/E" }, opt: { $ref: "#/$defs/E" } },
      ["req"],
    );
    expect(sampleFields(falseNullable).req.nullable).toBe(false);
    expect(javaOf(falseNullable)).toMatch(/private long req;/);
    expect(javaOf(falseNullable)).toMatch(/private Long opt;/); // boxed for presence only

    // true-nullable target enum: null in enum -> nullable true, presence-capable
    const trueNullable = ir(
      { E: { title: "E", type: ["integer", "null"], enum: [0, 1, null] } },
      { req: { $ref: "#/$defs/E" }, opt: { $ref: "#/$defs/E" } },
      ["req"],
    );
    expect(sampleFields(trueNullable).req).toMatchObject({ required: true, nullable: true });
    expect(sampleFields(trueNullable).opt).toMatchObject({ required: false, nullable: true });
    expect(javaOf(trueNullable)).toMatch(/private Long req;/);
    expect(javaOf(trueNullable)).toMatch(/private Long opt;/);
  });

  it("the canonical corpus IR builds unchanged (no schema uses a newly-rejected path)", async () => {
    const built = buildIR(await bundleSchema());
    // spot-check a scalar-ref, an int-enum ref, a const ref, an optional numeric
    const ee = built.types.find((t: { name: string }) => t.name === "EventEnvelope") as { fields: IrField[] };
    expect(ee.fields.find((f) => f.name === "aggregateVersion")).toMatchObject({ required: false, nullable: false, type: { int: true } });
    const sr = built.types.find((t: { name: string }) => t.name === "SrItem") as { fields: IrField[] };
    expect(sr.fields.find((f) => f.name === "currentStep")).toMatchObject({ required: true, nullable: false });
  });
});

// ===========================================================================
// M4 — non-regression of everything the four findings touch
// ===========================================================================

describe("M4 — non-regression: business output, legacy correlation domain, strict producer", () => {
  it("aggregateVersion is still Long (boxed optional) in every business type", async () => {
    const built = buildIR(await bundleSchema());
    for (const name of ["EventEnvelope", "EnrichedEventEnvelope", "StudySessionCompletedEvent"]) {
      const t = built.types.find((x: { name: string }) => x.name === name) as { fields: IrField[] };
      const av = t.fields.find((x) => x.name === "aggregateVersion")!;
      expect(av, name).toMatchObject({ required: false, type: { int: true } });
    }
  });

  it("required non-null business numeric fields stay primitive (`long`) — unchanged", async () => {
    const built = buildIR(await bundleSchema());
    const files = emitNeutralTargets(built, { block: "/* b */", line: "// b" });
    const srItem = [...files].find(([k]) => k.endsWith("SrItem.java"))![1];
    const submitRes = [...files].find(([k]) => k.endsWith("SubmitSrReviewResponse.java"))![1];
    expect(srItem).toMatch(/private long lapseCount;/);
    expect(srItem).toMatch(/private long currentStep;/); // required int-enum ref stays primitive
    expect(submitRes).toMatch(/private long stepBefore;/);
  });

  it("LEGACY CORRELATION domain is UNCHANGED — historically-valid values still validate", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const oldValid = [
      CH.ACCENT_E,
      "中文",
      "x",
      `${CH.ZWSP}x`,
      "a b",
      `${CH.TAB}lead${CH.TAB}`,
      `a${CH.LF}b`,
      "legacy:trace:1",
      "trace value",
    ];
    for (const c of oldValid) {
      expect(validateEventEnvelope({ ...legacy, correlationId: c }), `node correlationId ${JSON.stringify(c)}`).toBe(true);
      expect(envelope({ ...legacy, correlationId: c }), `schema correlationId ${JSON.stringify(c)}`).toBe(true);
      const up = upgradeLegacyEventEnvelope({ ...legacy, traceId: c });
      expect(up.correlationId).toBe(c); // character-for-character
    }
    expect(validateEventEnvelope({ ...legacy, correlationId: "   " })).toBe(false);
    expect(envelope({ ...legacy, correlationId: "   " })).toBe(false);
  });

  it("ACTUAL RESOLVED-SCHEMA traceparent parity is still green (not just a raw RegExp)", async () => {
    const { def } = await resolveGraph();
    const envelope = def("shared/event-envelope.v1.json", "EventEnvelope");
    const vectors: [string, boolean][] = [
      ["00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", true],
      ["00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01", false],
      ["ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", false],
      ["00-00000000000000000000000000000000-00f067aa0ba902b7-01", false],
      ["00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01-extra", false],
      ["02-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01-vendorstuff", true],
    ];
    for (const [v, want] of vectors) {
      expect(envelope({ ...legacy, traceparent: v }), `resolved-schema traceparent ${v}`).toBe(want);
    }
  });

  it("strict enriched factory + tolerant factory remain strict where they were", () => {
    const ok = {
      eventId: EVENT_ID, type: "x.y.z", traceId: "t", producer: "p", payload: {},
      aggregateType: "study_session", aggregateId: "b", correlationId: CORR_ID,
    } as const;
    expect(() => createEnrichedEventEnvelope({ ...ok, causationId: EVENT_ID })).toThrow(); // self-causation
    expect(() => createEnrichedEventEnvelope({ ...ok, causationId: CORR_ID })).toThrow(); // corr == causation
    expect(() => createEnrichedEventEnvelope({ ...ok, traceparent: "garbage" })).toThrow(/traceparent/);
    expect(() => createEnrichedEventEnvelope({ ...ok, aggregateVersion: -1 })).toThrow(/aggregateVersion/);
    const env = createEnrichedEventEnvelope({ ...ok, causationId: null });
    expect(isEnrichedEventEnvelope(env)).toBe(true);
  });
});

// ===========================================================================
// FOURTH REMEDIATION: prove bare-allOf object shape + object-ref type parity
// ===========================================================================

describe("OBJECT-SHAPE: bare allOf and object-ref type composition fail closed", () => {
  const compileFixture = (
    defs: Record<string, unknown>,
    property: Record<string, unknown> = { $ref: "#/$defs/Target" },
  ) => {
    const validator = new Ajv2020({ strict: false });
    addFormats(validator);
    return validator.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: { f: property },
      required: ["f"],
      $defs: defs,
    });
  };

  const bareAllOfError = /cannot prove.*allOf.*object-shaped|unsupported.*bare allOf.*fail closed/i;

  it("Ajv proves direct bare primitive allOf semantics; buildIR rejects primitive shapes", () => {
    const attacks: Array<{ target: Record<string, unknown>; valid: unknown; invalid: unknown[] }> = [
      { target: { allOf: [{ type: "integer" }, { minimum: 0 }] }, valid: 1, invalid: [-1, "x"] },
      { target: { allOf: [{ type: "string" }] }, valid: "x", invalid: [1, false] },
      { target: { allOf: [{ type: "boolean" }] }, valid: true, invalid: [0, "true"] },
    ];

    for (const attack of attacks) {
      const validate = compileFixture({ Target: attack.target });
      expect(validate({ f: attack.valid }), JSON.stringify(attack.target)).toBe(true);
      for (const value of attack.invalid) {
        expect(validate({ f: value }), JSON.stringify(value)).toBe(false);
      }
      expect(() =>
        ir(
          { Target: { title: "Target", ...attack.target } },
          { f: { $ref: "#/$defs/Target" } },
          ["f"],
        ),
      ).toThrow(bareAllOfError);
    }
  });

  it("Ajv proves a bare allOf ref to an integer is primitive; buildIR rejects it", () => {
    const defs = {
      IntBase: { type: "integer" },
      Target: { allOf: [{ $ref: "#/$defs/IntBase" }] },
    };
    const validate = compileFixture(defs);
    expect(validate({ f: 1 })).toBe(true);
    expect(validate({ f: "x" })).toBe(false);
    expect(() =>
      ir(
        {
          IntBase: { title: "IntBase", type: "integer" },
          Target: { title: "Target", allOf: [{ $ref: "#/$defs/IntBase" }] },
        },
        { f: { $ref: "#/$defs/Target" } },
        ["f"],
      ),
    ).toThrow(bareAllOfError);
  });

  it("standalone and ambiguous bare allOf definitions fail during Pass 1", () => {
    const unsupported = [
      { allOf: [{ type: "integer" }] },
      { allOf: [{ minimum: 0 }] },
      { allOf: [{}] },
    ];

    for (const target of unsupported) {
      const validate = compileFixture({ Target: target });
      expect(typeof validate({ f: 1 })).toBe("boolean");
      expect(() =>
        buildIR({
          $schema: "x",
          $id: "x",
          title: "T",
          type: "object",
          properties: {},
          required: [],
          $defs: { Lonely: { title: "Lonely", ...target } },
        }),
      ).toThrow(bareAllOfError);
    }

    expect(() =>
      ir(
        { Target: { title: "Target", allOf: [{ $ref: "#/$defs/Missing" }] } },
        { f: { $ref: "#/$defs/Target" } },
        ["f"],
      ),
    ).toThrow(bareAllOfError);

    expect(() =>
      buildIR({
        $schema: "x",
        $id: "x",
        title: "T",
        type: "object",
        properties: {},
        required: [],
        $defs: {
          A: { title: "A", allOf: [{ $ref: "#/$defs/B" }] },
          B: { title: "B", allOf: [{ $ref: "#/$defs/A" }] },
        },
      }),
    ).toThrow(bareAllOfError);
  });

  it("Ajv proves object-ref plus primitive sibling types are unsatisfiable; buildIR rejects them", () => {
    const target = {
      type: "object",
      properties: { a: { type: "string" } },
      required: ["a"],
    };

    for (const siblingType of ["string", "integer", "null"] as const) {
      const property = { $ref: "#/$defs/Target", type: siblingType };
      const validate = compileFixture({ Target: target }, property);
      expect(validate({ f: { a: "x" } }), siblingType).toBe(false);
      expect(validate({ f: "x" }), siblingType).toBe(false);
      expect(validate({ f: null }), siblingType).toBe(false);
      expect(() =>
        ir(
          { Target: { title: "Target", ...target } },
          { f: property },
          ["f"],
        ),
      ).toThrow(/ref sibling type.*disagrees with referenced object.*fail closed/i);
    }
  });

  it("object-ref plus object type remains supported and object|null cannot widen nullability", () => {
    const target = {
      type: "object",
      properties: { a: { type: "string" } },
      required: ["a"],
    };

    for (const siblingType of ["object", ["object", "null"]] as const) {
      const property = { $ref: "#/$defs/Target", type: siblingType };
      const validate = compileFixture({ Target: target }, property);
      expect(validate({ f: { a: "x" } })).toBe(true);
      expect(validate({ f: null })).toBe(false);
      const built = ir(
        { Target: { title: "Target", ...target } },
        { f: property },
        ["f"],
      );
      expect(sampleFields(built).f).toMatchObject({
        type: { ref: "Target" },
        required: true,
        nullable: false,
      });
    }
  });

  it("typed and demonstrably object-shaped bare allOf continue to merge fields", () => {
    const base = {
      title: "BaseObject",
      type: "object",
      properties: { a: { type: "string" } },
      required: ["a"],
    };
    const branch = {
      type: "object",
      properties: { b: { type: "integer" } },
      required: ["b"],
    };

    for (const target of [
      { title: "Target", type: "object", allOf: [{ $ref: "#/$defs/BaseObject" }, branch] },
      { title: "Target", allOf: [{ $ref: "#/$defs/BaseObject" }, branch] },
    ]) {
      const validate = compileFixture({ BaseObject: base, Target: target });
      expect(validate({ f: { a: "x", b: 1 } })).toBe(true);
      expect(validate({ f: { a: "x" } })).toBe(false);
      const built = ir(
        { BaseObject: base, Target: target },
        { f: { $ref: "#/$defs/Target" } },
        ["f"],
      );
      const fields = (
        built.types.find((type: { name: string }) => type.name === "Target") as {
          fields: IrField[];
        }
      ).fields;
      expect(fields.map((field) => field.name)).toEqual(["a", "b"]);
      expect(fields.every((field) => field.required)).toBe(true);
    }
  });

  it("standalone target const and true/false nullable integer enums retain Ajv/IR parity", () => {
    const constValidate = compileFixture({
      Target: { type: "string", const: "fixed" },
    });
    expect(constValidate({ f: "fixed" })).toBe(true);
    expect(constValidate({ f: "other" })).toBe(false);
    expect(() =>
      ir(
        { Target: { title: "Target", type: "string", const: "fixed" } },
        { f: { $ref: "#/$defs/Target" } },
        ["f"],
      ),
    ).not.toThrow();

    for (const [values, nullable] of [
      [[0, 1], false],
      [[0, 1, null], true],
    ] as const) {
      const validate = compileFixture({
        Target: { type: ["integer", "null"], enum: values },
      });
      expect(validate({ f: 0 })).toBe(true);
      expect(validate({ f: null })).toBe(nullable);
      const built = ir(
        {
          Target: {
            title: "Target",
            type: ["integer", "null"],
            enum: [...values],
          },
        },
        { f: { $ref: "#/$defs/Target" } },
        ["f"],
      );
      expect(sampleFields(built).f.nullable).toBe(nullable);
    }
  });
});
