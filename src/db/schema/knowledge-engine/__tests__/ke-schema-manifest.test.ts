import { readFileSync } from "node:fs";
import { bigint, pgTable, text } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as keSchema from "../index";
import {
  MANIFEST_PATH,
  buildManifest,
  fingerprintCheck,
  readMirrorTableList,
  renderManifest,
} from "../../../../../services/spring-platform/scripts/generate-ke-schema-manifest";

/**
 * Wave 5 W5-A — freshness of the Knowledge Engine schema manifest. The Spring
 * KnowledgeEngineSchemaIT asserts V016 against this committed file; this test
 * makes sure the file is exactly what the live Core Drizzle definitions produce,
 * so a Core schema change cannot leave the Spring mirror silently behind.
 * Regenerate with:
 *   npx tsx services/spring-platform/scripts/generate-ke-schema-manifest.ts
 */
describe("ke-schema-manifest", () => {
  it("is byte-identical to the manifest generated from src/db/schema/knowledge-engine", () => {
    const committed = readFileSync(MANIFEST_PATH, "utf8").replace(/\r\n/g, "\n");
    expect(committed).toBe(renderManifest());
  });

  it("is deterministic (built twice, identical) and covers exactly the 31 authoring tables", () => {
    expect(renderManifest(buildManifest())).toBe(renderManifest(buildManifest()));
    const manifest = buildManifest();
    expect(manifest.tableCount).toBe(31);
    expect(new Set(manifest.tables.map((t) => t.name)).size).toBe(31);
    expect(manifest.tables.map((t) => t.name)).toEqual(expect.arrayContaining(["concept", "block_version", "governance_event"]));
  });

  it("mirrors exactly the closed list of w5a/ke-mirror-tables.json (== KnowledgeEngineSchema.MIRROR_TABLES)", () => {
    const list = readMirrorTableList();
    expect(list.mirrorTables).toHaveLength(31);
    expect(new Set(list.mirrorTables).size).toBe(31);
    expect(list.coreOnlyTables).toEqual(["ke_authoring_fact", "ke_authoring_stream"]);
    expect(buildManifest().tables.map((t) => t.name)).toEqual([...list.mirrorTables].sort());
  });

  it("ignores the Core-only producer tables when the barrel exports them (W5-D1 authoring-fact.ts)", () => {
    const keAuthoringFact = pgTable("ke_authoring_fact", { eventId: text("event_id").primaryKey(), sequence: bigint("sequence", { mode: "bigint" }) });
    const keAuthoringStream = pgTable("ke_authoring_stream", { stream: text("stream").primaryKey() });
    const extended = { ...keSchema, keAuthoringFact, keAuthoringStream } as Record<string, unknown>;
    expect(renderManifest(buildManifest(extended))).toBe(renderManifest());
  });

  it("fails loudly on an unclassified Core table instead of silently mirroring it", () => {
    const keSomethingNew = pgTable("ke_something_new", { id: text("id").primaryKey() });
    expect(() => buildManifest({ ...keSchema, keSomethingNew } as Record<string, unknown>)).toThrow(/unclassified Core table\(s\) ke_something_new/);
  });

  it("fails loudly when a mirror table is no longer exported", () => {
    const { block: _block, ...withoutBlock } = keSchema as Record<string, unknown>;
    expect(() => buildManifest(withoutBlock)).toThrow(/mirror table\(s\) block are not exported/);
  });

  it("records native enum columns with their closed value list (Spring mirrors them as text + CHECK)", () => {
    const block = buildManifest().tables.find((t) => t.name === "block");
    const status = block?.columns.find((c) => c.name === "status");
    expect(status).toEqual({
      name: "status",
      type: "text",
      notNull: true,
      enumValues: ["draft", "review", "approved", "published", "deprecated", "archived"],
    });
  });

  it("records each check's expression and fingerprint, not just its name", () => {
    const tables = buildManifest().tables;
    const blockType = tables.find((t) => t.name === "block")?.checks.find((c) => c.name === "block_type_ratified_check");
    expect(blockType?.operators).toEqual(["IN"]);
    expect(blockType?.literals).toHaveLength(28);
    expect(blockType?.literals[0]).toBe("definition");
    const valId = tables.find((t) => t.name === "validation_rule")?.checks.find((c) => c.name === "validation_rule_val_id_format_check");
    expect(valId).toMatchObject({ literals: ["^VAL-[1-9][0-9]{3}$"], operators: ["~"], numbers: [] });
    const position = tables.find((t) => t.name === "page_block")?.checks.find((c) => c.name === "page_block_position_check");
    expect(position).toMatchObject({ literals: [], operators: [">="], numbers: ["0"] });
  });

  it("fingerprints a pg_get_constraintdef-style rendering identically once casts are dropped", () => {
    expect(fingerprintCheck(`"block"."type" in ('a', 'it''s')`)).toEqual(fingerprintCheck(`(type = ANY (ARRAY['a', 'it''s']))`));
    expect(fingerprintCheck(`"page_block"."position" >= 0`)).toEqual(fingerprintCheck(`(("position" >= 0))`));
    expect(fingerprintCheck(`"x"."v" IS NULL OR "x"."v" ~ '^[0-9]+$'`)).toEqual(fingerprintCheck(`(((v IS NULL) OR (v ~ '^[0-9]+$')))`));
    expect(fingerprintCheck(`"x"."v" >= 0`)).not.toEqual(fingerprintCheck(`(v > 0)`));
  });
});
