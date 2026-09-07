/**
 * Normalised intermediate representation (IR) for the KPSS-OS neutral contract
 * pipeline (roadmap §M9.1).
 *
 * The bundled Draft 2020-12 schema is reduced to a small, language-agnostic
 * model that the Java / Kotlin / Go emitters render deterministically. The IR
 * carries exactly the cross-language semantics Codex M5 requires:
 *   - required vs optional vs nullable per field;
 *   - string enum EXACT wire values (Codex H3);
 *   - const / discriminant EXACT wire values;
 *   - integer enums with their allowed value set;
 *   - numeric fields;
 *   - the open "any" payload slot.
 */

import { createHash } from "node:crypto";

/**
 * Reserved words across Java / Kotlin / Go. PascalCase member names avoid these
 * in practice, but the guard is applied generically so a wire literal can never
 * normalise to a keyword in any target.
 */
const RESERVED = new Set(
  (
    // Java
    "abstract assert boolean break byte case catch char class const continue default do double else enum extends " +
    "final finally float for goto if implements import instanceof int interface long native new package private " +
    "protected public return short static strictfp super switch synchronized this throw throws transient try void " +
    "volatile while true false null record yield var sealed permits " +
    // Kotlin hard keywords
    "as fun in is object typealias typeof val when " +
    // Go
    "chan defer fallthrough func go map nil range select struct type iota any"
  ).split(/\s+/),
);

/** Generic, deterministic base identifier from an arbitrary wire string. */
function baseIdentifier(wire) {
  const parts = String(wire)
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let name = parts.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  if (name === "") name = "Value";
  if (!/^[A-Za-z]/.test(name)) name = `Value${name}`;
  if (RESERVED.has(name) || RESERVED.has(name.toLowerCase())) name = `${name}_`;
  return name;
}

const shortHash = (wire) => createHash("sha256").update(String(wire), "utf8").digest("hex").slice(0, 8);

/**
 * Allocate a distinct, valid, deterministic identifier for every wire literal in
 * an enum. Order-independent: an identifier is BARE only when its base is unique
 * across the whole enum; otherwise EVERY colliding member is suffixed with a
 * stable hash of its OWN wire value. The exact wire literal is preserved
 * separately (`wire`). Final uniqueness is asserted — a residual collision
 * throws rather than silently collapsing.
 */
function allocateEnumMembers(wires) {
  const bases = wires.map(baseIdentifier);
  const count = new Map();
  for (const b of bases) count.set(b, (count.get(b) ?? 0) + 1);

  const members = wires.map((wire, i) => ({
    constName: count.get(bases[i]) > 1 ? `${bases[i]}_h${shortHash(wire)}` : bases[i],
    wire,
  }));

  const seen = new Set();
  for (const m of members) {
    if (seen.has(m.constName)) {
      throw new Error(`enum identifier collision on ${JSON.stringify(m.constName)} — extend the disambiguation suffix`);
    }
    seen.add(m.constName);
  }
  return members;
}

function isNullableType(type) {
  return Array.isArray(type) && type.includes("null");
}

function baseType(type) {
  return Array.isArray(type) ? type.find((t) => t !== "null") : type;
}

/** The non-`null` base type names a `type` keyword allows, or `null` if unconstrained. */
function baseTypesOf(type) {
  if (type === undefined) return null;
  return (Array.isArray(type) ? type : [type]).filter((t) => t !== "null");
}

/** Does a lone `type` keyword permit the JSON `null` value? (an absent `type` => yes) */
function typePermitsNull(type) {
  if (type === undefined) return true;
  if (type === "null") return true;
  return Array.isArray(type) && type.includes("null");
}

/**
 * Does the COMPLETE (conjunctive) schema node genuinely permit the JSON `null`
 * value? `type` must allow it AND, when present, an `enum` / `const` must also
 * contain it. This is what tells a TRUE nullable (`{"type":["integer","null"]}`)
 * apart from a FALSE one: `{"type":["integer","null"],"enum":[0,1]}` does NOT
 * permit `null` (it is not in the enum), and neither does
 * `{"$ref":"#/$defs/IntegerScalar","type":["integer","null"]}` when the target
 * says `"type":"integer"` (2020-12 `$ref` siblings are conjunctive).
 */
function schemaPermitsNull(schema) {
  if (!schema || typeof schema !== "object") return false;
  if (!typePermitsNull(schema.type)) return false;
  if (Array.isArray(schema.enum)) return schema.enum.includes(null);
  if ("const" in schema) return schema.const === null;
  return true;
}

/**
 * The primitive IR field-type a `$ref` to a scalar-alias def collapses to (the
 * alias is rendered as the underlying primitive at every use site, exactly like
 * a string scalar always has been).
 */
const PRIMITIVE_REF_TYPE = {
  "scalar-string": { scalar: "string" },
  "scalar-integer": { int: true },
  "scalar-number": { number: true },
  "scalar-boolean": { bool: true },
};

/** Base type a `$ref` target's primitive kind expects a sibling `type` to agree with. */
const REF_KIND_BASE = {
  "scalar-string": "string",
  "scalar-integer": "integer",
  "scalar-number": "number",
  "scalar-boolean": "boolean",
  "enum-string": "string",
  "enum-integer": "integer",
  const: "string",
};

/**
 * Keywords that only annotate a `$ref` node — safe to ignore when reasoning about
 * the composed schema. Anything else on a `$ref` node is a CONSTRAINING sibling.
 */
const REF_ANNOTATION_SIBLINGS = new Set([
  "$ref",
  "description",
  "title",
  "$comment",
  "deprecated",
  "examples",
  "default",
  "readOnly",
  "writeOnly",
]);

/**
 * Resolve the nullability of a `$ref` field node under Draft 2020-12 conjunctive
 * `$ref`-sibling semantics.
 *
 *   nullable  <=>  the referenced target permits `null`  AND  every constraining
 *               sibling on the `$ref` node also permits `null`.
 *
 * A sibling `type` / `enum` / `const` that only narrows values is composed; any
 * other constraining sibling, or a sibling `type` whose base type disagrees with
 * the target, is something the IR must NOT guess at — it FAILS CLOSED (throws).
 */
function composeRefNullability(node, targetDef, kind, target, where) {
  const targetNullable = kind === "object" ? false : schemaPermitsNull(targetDef);
  const constraining = Object.keys(node).filter((k) => !REF_ANNOTATION_SIBLINGS.has(k));
  if (constraining.length === 0) return targetNullable;

  const composable = new Set(["type", "enum", "const"]);
  const opaque = constraining.filter((k) => !composable.has(k));
  if (opaque.length) {
    throw new Error(
      `IR ${where}: $ref to ${target} carries non-composable sibling keyword(s) [${opaque.join(", ")}] — ` +
        "Draft 2020-12 $ref siblings are conjunctive; the IR fails closed rather than guess the composed schema",
    );
  }
  if (node.type !== undefined) {
    const want = REF_KIND_BASE[kind];
    const got = baseTypesOf(node.type);
    if (want && got && !got.includes(want)) {
      throw new Error(
        `IR ${where}: $ref sibling type ${JSON.stringify(node.type)} disagrees with referenced ${want} (${target}) — fail closed`,
      );
    }
  }
  return targetNullable && schemaPermitsNull(node);
}

export function buildIR(bundled) {
  const defs = bundled.$defs;
  const names = Object.keys(defs);

  // Pass 1 — classify every def so field resolution can tell scalar aliases
  // (rendered as the primitive) from real named types.
  const kinds = new Map();
  for (const name of names) {
    const s = defs[name];
    if (s.enum && baseType(s.type) === "string") kinds.set(name, "enum-string");
    else if (s.enum && baseType(s.type) === "integer") kinds.set(name, "enum-integer");
    else if (s.const !== undefined) kinds.set(name, "const");
    else if (baseType(s.type) === "object" || s.allOf) kinds.set(name, "object");
    else if (!s.enum && baseType(s.type) === "string") kinds.set(name, "scalar-string");
    else if (!s.enum && baseType(s.type) === "integer") kinds.set(name, "scalar-integer");
    else if (!s.enum && baseType(s.type) === "number") kinds.set(name, "scalar-number");
    else if (!s.enum && baseType(s.type) === "boolean") kinds.set(name, "scalar-boolean");
    else throw new Error(`IR: cannot classify $defs/${name}: ${JSON.stringify(s).slice(0, 120)}`);
  }

  const resolveFieldType = (node, where) => {
    if (node.$ref) {
      const m = node.$ref.match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
      if (!m) throw new Error(`IR ${where}: unexpected $ref ${node.$ref}`);
      const target = m[1];
      const kind = kinds.get(target);
      if (!kind) throw new Error(`IR ${where}: $ref to unclassifiable ${target}`);
      // Draft 2020-12: a `$ref` node's own keywords are CONJUNCTIVE with the
      // target. Property optionality (the `required` list) is handled by the
      // caller; VALUE nullability of the composed schema is resolved here.
      const nullable = composeRefNullability(node, defs[target], kind, target, where);
      const primitive = PRIMITIVE_REF_TYPE[kind];
      if (primitive) return { type: { ...primitive }, nullable };
      if (kind === "enum-string" || kind === "const" || kind === "enum-integer" || kind === "object") {
        return { type: { ref: target }, nullable };
      }
      throw new Error(`IR ${where}: $ref to unclassifiable ${target}`);
    }
    const bt = baseType(node.type);
    const nullable = isNullableType(node.type);
    if (bt === "string") return { type: { scalar: "string" }, nullable };
    if (bt === "integer") return { type: { int: true }, nullable };
    if (bt === "number") return { type: { number: true }, nullable };
    if (bt === "boolean") return { type: { bool: true }, nullable };
    if (bt === "array") {
      const inner = resolveFieldType(node.items ?? {}, `${where}[]`);
      return { type: { array: inner.type }, nullable };
    }
    if (bt === undefined) return { type: { any: true }, nullable }; // open payload slot
    throw new Error(`IR ${where}: unsupported field schema ${JSON.stringify(node).slice(0, 120)}`);
  };

  const resolveObject = (name) => {
    const s = defs[name];
    let properties = {};
    let required = [];
    if (s.allOf) {
      for (const branch of s.allOf) {
        let b = branch;
        if (branch.$ref) {
          const m = branch.$ref.match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
          if (!m) throw new Error(`IR ${name}: allOf $ref ${branch.$ref}`);
          b = defs[m[1]];
        }
        properties = { ...properties, ...(b.properties ?? {}) };
        required = [...new Set([...required, ...(b.required ?? [])])];
      }
    } else {
      properties = s.properties ?? {};
      required = s.required ?? [];
    }
    const fields = Object.entries(properties).map(([fname, fschema]) => {
      const { type, nullable } = resolveFieldType(fschema, `${name}.${fname}`);
      return {
        name: fname,
        type,
        required: required.includes(fname),
        nullable,
        doc: fschema.description ?? null,
      };
    });
    return { kind: "object", name, doc: s.description ?? null, fields };
  };

  const types = [];
  for (const name of names) {
    const kind = kinds.get(name);
    const s = defs[name];
    if (kind === "scalar-string" || kind === "scalar-integer" || kind === "scalar-number" || kind === "scalar-boolean") {
      // Alias for a primitive — not emitted as a distinct non-TS type; every use
      // site renders the underlying primitive (String / long / double / boolean).
      const base = { "scalar-string": "string", "scalar-integer": "integer", "scalar-number": "number", "scalar-boolean": "boolean" }[kind];
      types.push({
        kind: "scalar",
        name,
        base,
        pattern: s.pattern ?? null,
        nullable: schemaPermitsNull(s),
        doc: s.description ?? null,
      });
    } else if (kind === "enum-string") {
      types.push({
        kind: "enum",
        name,
        base: "string",
        doc: s.description ?? null,
        members: allocateEnumMembers(s.enum),
      });
    } else if (kind === "const") {
      types.push({
        kind: "enum",
        name,
        base: "string",
        doc: s.description ?? null,
        members: allocateEnumMembers([s.const]),
      });
    } else if (kind === "enum-integer") {
      types.push({
        kind: "int-enum",
        name,
        doc: s.description ?? null,
        values: [...s.enum],
      });
    } else if (kind === "object") {
      types.push(resolveObject(name));
    }
  }

  const aggregate = {
    name: bundled.title || "KpssNeutralContracts",
    fields: Object.entries(bundled.properties).map(([fname, fschema]) => {
      const { type } = resolveFieldType(fschema, `aggregate.${fname}`);
      return { name: fname, type, required: (bundled.required ?? []).includes(fname), nullable: false, doc: null };
    }),
  };

  return {
    types,
    aggregate,
    scalarNames: new Set([...kinds].filter(([, k]) => k.startsWith("scalar-")).map(([n]) => n)),
  };
}
