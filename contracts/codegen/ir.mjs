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
    else if (baseType(s.type) === "string") kinds.set(name, "scalar-string");
    else throw new Error(`IR: cannot classify $defs/${name}: ${JSON.stringify(s).slice(0, 120)}`);
  }

  const resolveFieldType = (node, where) => {
    if (node.$ref) {
      const m = node.$ref.match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
      if (!m) throw new Error(`IR ${where}: unexpected $ref ${node.$ref}`);
      const target = m[1];
      const kind = kinds.get(target);
      if (kind === "scalar-string") return { type: { scalar: "string" }, nullable: false };
      if (kind === "enum-string" || kind === "const") return { type: { ref: target }, nullable: false };
      if (kind === "enum-integer") return { type: { ref: target }, nullable: false };
      if (kind === "object") return { type: { ref: target }, nullable: false };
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
    if (kind === "scalar-string") {
      // Alias for a primitive — not emitted as a distinct non-TS type.
      types.push({ kind: "scalar", name, base: "string", pattern: s.pattern ?? null, doc: s.description ?? null });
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

  return { types, aggregate, scalarNames: new Set([...kinds].filter(([, k]) => k === "scalar-string").map(([n]) => n)) };
}
