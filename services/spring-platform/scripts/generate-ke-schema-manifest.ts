// Wave 5 W5-A — generates the Knowledge Engine schema manifest the Spring
// KnowledgeEngineSchemaIT asserts V016 against
// (platform-knowledge-engine/src/test/resources/w5a/ke-schema-manifest.json).
//
// The manifest is read straight from the Core Drizzle definitions
// (src/db/schema/knowledge-engine/*) — the single source of the 31 authoring
// tables — so the Spring mirror can never drift from Core silently: a Core
// schema change makes `--check` (and the vitest freshness test
// src/db/schema/knowledge-engine/__tests__/ke-schema-manifest.test.ts) fail
// until the manifest is regenerated, and a regenerated manifest makes the
// Spring SchemaIT fail until a forward migration follows.
//
// Recorded per table: columns in declaration order (name, SQL type, NOT NULL,
// enum values for native enum columns — Spring mirrors them as text + CHECK,
// identity flag), primary-key columns, unique constraints, foreign keys
// (columns -> table/columns, ON DELETE), check constraints (name, the rendered
// Drizzle expression and a fingerprint of it: quoted literals in order, the
// sorted comparison operators and the numeric constants; SchemaIT computes the
// same fingerprint from pg_get_constraintdef) and indexes (columns, unique).
//
// Table selection is CLOSED: only the 31 names in w5a/ke-mirror-tables.json
// (== KnowledgeEngineSchema.MIRROR_TABLES) are mirrored. Core-only tables listed
// there under coreOnlyTables (the W5-D1 producer outbox/stream) are skipped, and
// any other PgTable exported from the barrel fails the generator loudly until it
// is classified, so a new Core table never silently becomes part of the mirror.
// Column defaults are deliberately NOT recorded: the Spring mirror carries no
// defaults on purpose (V016 header).
//
// Usage (repo root):
//   npx tsx services/spring-platform/scripts/generate-ke-schema-manifest.ts           # write
//   npx tsx services/spring-platform/scripts/generate-ke-schema-manifest.ts --check   # verify
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { is } from "drizzle-orm";
import { getTableConfig, PgDialect, PgTable, type PgColumn } from "drizzle-orm/pg-core";
import * as keSchema from "../../../src/db/schema/knowledge-engine/index";

export const MANIFEST_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "platform-knowledge-engine",
  "src",
  "test",
  "resources",
  "w5a",
  "ke-schema-manifest.json",
);

export const MIRROR_TABLES_PATH = join(dirname(MANIFEST_PATH), "ke-mirror-tables.json");

export interface MirrorTableList {
  mirrorTables: string[];
  coreOnlyTables: string[];
}

/** The closed mirror set and the explicitly excluded Core-only tables (w5a/ke-mirror-tables.json). */
export function readMirrorTableList(): MirrorTableList {
  const parsed = JSON.parse(readFileSync(MIRROR_TABLES_PATH, "utf8")) as Partial<MirrorTableList>;
  if (!Array.isArray(parsed.mirrorTables) || !Array.isArray(parsed.coreOnlyTables)) {
    throw new Error(`${MIRROR_TABLES_PATH} must carry mirrorTables[] and coreOnlyTables[]`);
  }
  return { mirrorTables: [...parsed.mirrorTables], coreOnlyTables: [...parsed.coreOnlyTables] };
}

export interface ManifestCheck {
  name: string;
  /** The Drizzle expression as rendered by PgDialect (identifiers table-qualified). */
  expression: string;
  /** Single-quoted literals in source order ('' unescaped). */
  literals: string[];
  /** Comparison operators, sorted; IN (...) and = ANY (...) both read as "IN". */
  operators: string[];
  /** Numeric constants outside literals and identifiers, in source order. */
  numbers: string[];
}

export interface ManifestColumn {
  name: string;
  type: string;
  notNull: boolean;
  enumValues?: string[];
  identity?: boolean;
}

export interface ManifestTable {
  name: string;
  columns: ManifestColumn[];
  primaryKey: string[];
  uniques: { name: string; columns: string[] }[];
  foreignKeys: { columns: string[]; foreignTable: string; foreignColumns: string[]; onDelete: string }[];
  checks: ManifestCheck[];
  indexes: { name: string; columns: string[]; unique: boolean }[];
}

export interface KeSchemaManifest {
  generatedBy: string;
  source: string;
  tableCount: number;
  tables: ManifestTable[];
}

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const TOKEN = /'((?:[^']|'')*)'|"(?:[^"]|"")*"/g;
const OPERATOR = /\bIS\s+NOT\s+NULL\b|\bIS\s+NULL\b|\bIN\s*\(|=\s*ANY\b|>=|<=|<>|!=|~\*?|>|<|=/gi;
const NUMBER = /(?<![A-Za-z0-9_$.])\d+(?:\.\d+)?(?![A-Za-z0-9_])/g;

/**
 * The check fingerprint. KnowledgeEngineSchemaIT#fingerprint applies the SAME rules to
 * pg_get_constraintdef (after dropping its ::type casts), so keep the two in lockstep.
 */
export function fingerprintCheck(expression: string): Pick<ManifestCheck, "literals" | "operators" | "numbers"> {
  const literals: string[] = [];
  const rest = expression.replace(TOKEN, (_whole: string, literal: string | undefined) => {
    if (literal !== undefined) literals.push(literal.replace(/''/g, "'"));
    return " ";
  });
  const operators = (rest.match(OPERATOR) ?? [])
    .map((op) => {
      const upper = op.toUpperCase().replace(/\s+/g, " ");
      return upper.startsWith("IN") || upper.endsWith("ANY") ? "IN" : upper;
    })
    .sort(byString);
  return { literals, operators, numbers: [...(rest.match(NUMBER) ?? [])] };
}

const DIALECT = new PgDialect();

function describeColumn(column: PgColumn): ManifestColumn {
  const enumValues = (column as unknown as { enumValues?: readonly string[] }).enumValues;
  const isNativeEnum = column.columnType === "PgEnumColumn";
  const identity = (column as unknown as { generatedIdentity?: unknown }).generatedIdentity !== undefined;
  const described: ManifestColumn = {
    name: column.name,
    type: isNativeEnum ? "text" : column.getSQLType(),
    notNull: column.notNull,
  };
  if (isNativeEnum && enumValues) described.enumValues = [...enumValues];
  if (identity) described.identity = true;
  return described;
}

function describeTable(table: PgTable): ManifestTable {
  const config = getTableConfig(table);
  const inlinePk = config.columns.filter((c) => c.primary).map((c) => c.name);
  const compositePk = config.primaryKeys.flatMap((pk) => pk.columns.map((c) => c.name));
  return {
    name: config.name,
    columns: config.columns.map(describeColumn),
    primaryKey: inlinePk.length > 0 ? inlinePk : compositePk,
    uniques: config.uniqueConstraints
      .map((u) => ({ name: u.getName() ?? "", columns: u.columns.map((c) => c.name) }))
      .sort((a, b) => byString(a.name, b.name)),
    foreignKeys: config.foreignKeys
      .map((fk) => {
        const ref = fk.reference();
        return {
          columns: ref.columns.map((c) => c.name),
          foreignTable: getTableConfig(ref.foreignTable).name,
          foreignColumns: ref.foreignColumns.map((c) => c.name),
          onDelete: fk.onDelete ?? "no action",
        };
      })
      .sort((a, b) => byString(a.columns.join(","), b.columns.join(","))),
    checks: config.checks
      .map((c) => {
        const query = DIALECT.sqlToQuery(c.value);
        if (query.params.length > 0) {
          throw new Error(`check ${c.name} on ${config.name} binds parameters; the manifest needs an inline expression`);
        }
        return { name: c.name, expression: query.sql, ...fingerprintCheck(query.sql) };
      })
      .sort((a, b) => byString(a.name, b.name)),
    indexes: config.indexes
      .map((i) => ({
        name: i.config.name ?? "",
        columns: i.config.columns.map((c) => (c as PgColumn).name),
        unique: i.config.unique === true,
      }))
      .sort((a, b) => byString(a.name, b.name)),
  };
}

/**
 * Picks the mirror tables out of a schema barrel's exports: exactly the closed mirror set, Core-only
 * tables skipped; anything unclassified, or a missing mirror table, fails loudly.
 */
export function selectMirrorTables(exports: Record<string, unknown>, list: MirrorTableList = readMirrorTableList()): PgTable[] {
  const mirror = new Set(list.mirrorTables);
  const coreOnly = new Set(list.coreOnlyTables);
  const selected = new Map<string, PgTable>();
  const unclassified: string[] = [];
  for (const value of Object.values(exports)) {
    if (!is(value, PgTable)) continue;
    const name = getTableConfig(value).name;
    if (mirror.has(name)) selected.set(name, value);
    else if (!coreOnly.has(name)) unclassified.push(name);
  }
  if (unclassified.length > 0) {
    throw new Error(
      `unclassified Core table(s) ${unclassified.sort(byString).join(", ")}: add each to mirrorTables (with a forward Spring migration) or to coreOnlyTables in ${MIRROR_TABLES_PATH}`,
    );
  }
  const missing = list.mirrorTables.filter((name) => !selected.has(name));
  if (missing.length > 0) {
    throw new Error(`mirror table(s) ${missing.join(", ")} are not exported by src/db/schema/knowledge-engine`);
  }
  return [...selected.values()];
}

/** Builds the manifest from the live Drizzle definitions. Deterministic: tables sorted by name. */
export function buildManifest(exports: Record<string, unknown> = keSchema as Record<string, unknown>): KeSchemaManifest {
  const tables = selectMirrorTables(exports)
    .map(describeTable)
    .sort((a, b) => byString(a.name, b.name));
  return {
    generatedBy: "services/spring-platform/scripts/generate-ke-schema-manifest.ts",
    source: "src/db/schema/knowledge-engine/*",
    tableCount: tables.length,
    tables,
  };
}

/** The exact file content (2-space JSON + trailing newline). */
export function renderManifest(manifest: KeSchemaManifest = buildManifest()): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function main(argv: string[]): number {
  const rendered = renderManifest();
  if (argv.includes("--check")) {
    let committed = "";
    try {
      committed = readFileSync(MANIFEST_PATH, "utf8").replace(/\r\n/g, "\n");
    } catch {
      committed = "";
    }
    if (committed !== rendered) {
      console.error(`ke-schema-manifest is stale: regenerate ${MANIFEST_PATH}`);
      return 1;
    }
    console.log("ke-schema-manifest is up to date");
    return 0;
  }
  writeFileSync(MANIFEST_PATH, rendered, "utf8");
  console.log(`wrote ${MANIFEST_PATH}`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exit(main(process.argv.slice(2)));
}
