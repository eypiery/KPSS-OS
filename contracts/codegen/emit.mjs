/**
 * Deterministic Java / Kotlin / Go emitters for the KPSS-OS neutral contract
 * pipeline (roadmap §M9.1). Driven entirely by the language-agnostic IR
 * (ir.mjs) — no domain field is hard-coded here.
 *
 * Guarantees the Codex remediation requires:
 *   - Java: one public top-level type per compilation unit, valid package layout
 *     (Codex M2);
 *   - Kotlin: enums preserve EXACT schema wire literals via a `wireValue`
 *     property + `fromWire` (Codex H3);
 *   - all three: per-field required / optional / nullable is machine-readable;
 *     const + string-enum wire values are exact; integer enums expose their
 *     allowed set; numeric fields stay numeric (Codex M5).
 */

import { javaStringLiteral, kotlinStringLiteral, goStringLiteral } from "./strings.mjs";

const JAVA_PACKAGE = "dev.kpssos.contracts.generated";
const KOTLIN_PACKAGE = "dev.kpssos.contracts.generated";
const GO_PACKAGE = "contracts";

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

function pascal(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Field contract marker string, e.g. "required" / "optional, nullable". */
function marker(field) {
  const parts = [field.required ? "required" : "optional"];
  if (field.nullable) parts.push("nullable");
  return parts.join(", ");
}

function docLines(doc, prefix) {
  if (!doc) return [];
  return String(doc)
    .split("\n")
    .map((l) => `${prefix}${l}`.replace(/\s+$/, ""));
}

// ---------------------------------------------------------------------------
// Java — one file per public type, under java/<package path>/
// ---------------------------------------------------------------------------

const SCALAR_BASE_JAVA = { string: "String", integer: "long", number: "double", boolean: "boolean" };
const SCALAR_BASE_KOTLIN = { string: "String", integer: "Long", number: "Double", boolean: "Boolean" };
const SCALAR_BASE_GO = { string: "string", integer: "int64", number: "float64", boolean: "bool" };

function javaType(ft, ir) {
  if (ft.scalar === "string") return "String";
  if (ft.int) return "long";
  if (ft.number) return "double";
  if (ft.bool) return "boolean";
  if (ft.any) return "Object";
  if (ft.array) return `java.util.List<${javaBoxed(ft.array, ir)}>`;
  if (ft.ref) {
    const t = ir.types.find((x) => x.name === ft.ref);
    if (t?.kind === "int-enum") return "long";
    if (t?.kind === "scalar") return SCALAR_BASE_JAVA[t.base] ?? "String";
    return ft.ref;
  }
  throw new Error(`javaType: ${JSON.stringify(ft)}`);
}
function javaBoxed(ft, ir) {
  const t = javaType(ft, ir);
  return { long: "Long", double: "Double", boolean: "Boolean" }[t] ?? t;
}

/**
 * Generic rule: a numeric / boolean scalar that is OPTIONAL or NULLABLE must use
 * the boxed reference type so `ABSENT` (null) stays distinct from an explicit
 * `0` / `false` (Codex/Gemini M1). Required + non-null may stay primitive.
 * Applied by IR-driven field metadata — never by business field name.
 */
function javaFieldType(field, ir) {
  const base = javaType(field.type, ir);
  const boxable = base === "long" || base === "double" || base === "boolean";
  if (boxable && (!field.required || field.nullable)) {
    return { long: "Long", double: "Double", boolean: "Boolean" }[base];
  }
  return base;
}

function emitJavaFiles(ir, banner) {
  const files = new Map();
  const dir = `dev/kpssos/contracts/generated`;
  const put = (typeName, body) => files.set(`${dir}/${typeName}.java`, `${banner}\npackage ${JAVA_PACKAGE};\n\n${body}\n`);

  for (const t of ir.types) {
    if (t.kind === "scalar") continue; // rendered inline as String
    if (t.kind === "enum") {
      const members = t.members
        .map((m, i) => `    ${m.constName}(${javaStringLiteral(m.wire)})${i === t.members.length - 1 ? ";" : ","}`)
        .join("\n");
      put(
        t.name,
        [
          ...docLines(t.doc, "// "),
          `public enum ${t.name} {`,
          members,
          "",
          "    private final String wireValue;",
          "",
          `    ${t.name}(String wireValue) {`,
          "        this.wireValue = wireValue;",
          "    }",
          "",
          "    public String wireValue() {",
          "        return wireValue;",
          "    }",
          "",
          `    public static ${t.name} fromWire(String value) {`,
          `        for (${t.name} v : values()) {`,
          "            if (v.wireValue.equals(value)) {",
          "                return v;",
          "            }",
          "        }",
          `        throw new IllegalArgumentException("unknown ${t.name} wire value: " + value);`,
          "    }",
          "}",
        ].join("\n"),
      );
    } else if (t.kind === "int-enum") {
      put(
        t.name,
        [
          ...docLines(t.doc, "// "),
          `// allowed values: ${t.values.join(", ")}`,
          `public final class ${t.name} {`,
          `    private ${t.name}() {}`,
          "",
          `    public static final long[] ALLOWED = { ${t.values.join(", ")} };`,
          "",
          "    public static boolean isValid(long value) {",
          "        for (long a : ALLOWED) {",
          "            if (a == value) {",
          "                return true;",
          "            }",
          "        }",
          "        return false;",
          "    }",
          "}",
        ].join("\n"),
      );
    } else if (t.kind === "object") {
      const lines = [...docLines(t.doc, "// "), `public final class ${t.name} {`];
      for (const f of t.fields) {
        lines.push(`    // ${marker(f)}${f.doc ? ` — ${String(f.doc).split("\n")[0]}` : ""}`);
        lines.push(`    private ${javaFieldType(f, ir)} ${f.name};`);
      }
      const accessors = [];
      for (const f of t.fields) {
        const jt = javaFieldType(f, ir);
        const G = pascal(f.name);
        accessors.push(`    public ${jt} get${G}() {`, `        return ${f.name};`, "    }", "");
        accessors.push(`    public void set${G}(${jt} ${f.name}) {`, `        this.${f.name} = ${f.name};`, "    }", "");
      }
      accessors.pop(); // drop trailing blank
      lines.push("", ...accessors, "}");
      put(t.name, lines.join("\n"));
    }
  }
  return files;
}

// ---------------------------------------------------------------------------
// Kotlin — single file
// ---------------------------------------------------------------------------

function kotlinType(ft, ir) {
  if (ft.scalar === "string") return "String";
  if (ft.int) return "Long";
  if (ft.number) return "Double";
  if (ft.bool) return "Boolean";
  if (ft.any) return "Any?"; // open JSON value slot (may be null)
  if (ft.array) return `List<${kotlinType(ft.array, ir)}>`;
  if (ft.ref) {
    const t = ir.types.find((x) => x.name === ft.ref);
    if (t?.kind === "int-enum") return "Long";
    if (t?.kind === "scalar") return SCALAR_BASE_KOTLIN[t.base] ?? "String";
    return ft.ref;
  }
  throw new Error(`kotlinType: ${JSON.stringify(ft)}`);
}

function emitKotlin(ir, banner) {
  const out = [banner, `package ${KOTLIN_PACKAGE}`, ""];

  for (const t of ir.types) {
    if (t.kind === "scalar") continue;
    if (t.kind === "enum") {
      out.push(...docLines(t.doc, "// "));
      out.push(`enum class ${t.name}(val wireValue: String) {`);
      out.push(t.members.map((m) => `    ${m.constName}(${kotlinStringLiteral(m.wire)})`).join(",\n") + ";");
      out.push("");
      out.push("    companion object {");
      out.push(`        fun fromWire(value: String): ${t.name} =`);
      out.push(`            values().firstOrNull { it.wireValue == value }`);
      out.push(`                ?: throw IllegalArgumentException("unknown ${t.name} wire value: $value")`);
      out.push("    }");
      out.push("}", "");
    } else if (t.kind === "int-enum") {
      out.push(...docLines(t.doc, "// "));
      out.push(`// allowed values: ${t.values.join(", ")}`);
      out.push(`object ${t.name} {`);
      out.push(`    val ALLOWED: LongArray = longArrayOf(${t.values.join(", ")})`);
      out.push(`    fun isValid(value: Long): Boolean = ALLOWED.any { it == value }`);
      out.push("}", "");
    } else if (t.kind === "object" && t.fields.length === 0) {
      // A FIELDLESS contract object (e.g. an authenticated-context query request that deliberately carries no
      // client-controlled input). Kotlin forbids a zero-parameter `data class`; a plain class is the valid form.
      out.push(...docLines(t.doc, "// "));
      out.push(`class ${t.name}`, "");
    } else if (t.kind === "object") {
      out.push(...docLines(t.doc, "// "));
      out.push(`data class ${t.name}(`);
      const rows = t.fields.map((f) => {
        const kt = kotlinType(f.type, ir);
        const optional = !f.required;
        const nullable = f.nullable || optional;
        const typeStr = kt.endsWith("?") ? kt : `${kt}${nullable ? "?" : ""}`;
        const def = optional ? " = null" : "";
        return `    val ${f.name}: ${typeStr}${def}, // ${marker(f)}`;
      });
      // drop trailing comma on the last param for valid Kotlin
      rows[rows.length - 1] = rows[rows.length - 1].replace(/, (\/\/ )/, " $1");
      out.push(rows.join("\n"));
      out.push(")", "");
    }
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}

// ---------------------------------------------------------------------------
// Go — single file
// ---------------------------------------------------------------------------

function goName(name) {
  return pascal(name).replace(/Id$/, "ID").replace(/Url$/, "URL");
}

function goType(ft, ir) {
  if (ft.scalar === "string") return "string";
  if (ft.int) return "int64";
  if (ft.number) return "float64";
  if (ft.bool) return "bool";
  if (ft.any) return "interface{}";
  if (ft.array) return `[]${goType(ft.array, ir)}`;
  if (ft.ref) {
    const t = ir.types.find((x) => x.name === ft.ref);
    if (t?.kind === "scalar") return SCALAR_BASE_GO[t.base] ?? "string";
    if (t?.kind === "int-enum") return t.name;
    return ft.ref;
  }
  throw new Error(`goType: ${JSON.stringify(ft)}`);
}

function emitGo(ir, banner) {
  const out = [banner, `package ${GO_PACKAGE}`, ""];

  for (const t of ir.types) {
    if (t.kind === "scalar") continue;
    if (t.kind === "enum") {
      out.push(...docLines(t.doc, "// "));
      out.push(`type ${t.name} string`, "");
      out.push("const (");
      const w = Math.max(...t.members.map((m) => `${t.name}${m.constName}`.length));
      for (const m of t.members) {
        out.push(`\t${`${t.name}${m.constName}`.padEnd(w)} ${t.name} = ${goStringLiteral(m.wire)}`);
      }
      out.push(")", "");
    } else if (t.kind === "int-enum") {
      out.push(...docLines(t.doc, "// "));
      out.push(`// allowed values: ${t.values.join(", ")}`);
      out.push(`type ${t.name} int64`, "");
      out.push(`var ${t.name}Allowed = []int64{${t.values.join(", ")}}`, "");
    } else if (t.kind === "object") {
      out.push(...docLines(t.doc, "// "));
      out.push(`type ${t.name} struct {`);
      const rows = t.fields.map((f) => {
        const optional = !f.required;
        const base = goType(f.type, ir);
        const pointer = (optional || f.nullable) && base !== "interface{}";
        const gt = `${pointer ? "*" : ""}${base}`;
        const tag = `\`json:"${f.name}${optional ? ",omitempty" : ""}"\``;
        return { name: goName(f.name), gt, tag, mk: marker(f) };
      });
      const nw = Math.max(...rows.map((r) => r.name.length));
      const tw = Math.max(...rows.map((r) => r.gt.length));
      const gw = Math.max(...rows.map((r) => r.tag.length));
      for (const r of rows) {
        out.push(`\t${r.name.padEnd(nw)} ${r.gt.padEnd(tw)} ${r.tag.padEnd(gw)} // ${r.mk}`);
      }
      out.push("}", "");
    }
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}

// ---------------------------------------------------------------------------

export function emitNeutralTargets(ir, banners) {
  const files = new Map();
  for (const [rel, body] of emitJavaFiles(ir, banners.block)) files.set(`java/${rel}`, body);
  files.set("kotlin/Contracts.kt", emitKotlin(ir, banners.block));
  files.set("go/contracts.go", emitGo(ir, banners.line));
  return files;
}
