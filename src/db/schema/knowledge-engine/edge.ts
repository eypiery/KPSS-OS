import { sql } from "drizzle-orm";
import { check, index, pgTable, text, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { edgeTaxonomyTierEnum } from "./enums";

/**
 * Ratifiye Edge Type kayıt defteri — Content Spec §3.3, birebir.
 * 5 Core + 2 Extended = 7. Rezerve kenarlar (`strategyFor`,
 * `questionTypeFor`) KASITLI OLARAK bu listede YOKTUR — Governance
 * ratifiye edene kadar kullanılamazlar.
 *
 * `text` + `check` (pgEnum DEĞİL) — Architecture §3.2, §4.2 ile aynı
 * gerekçe: Governance-ratifiye edilebilir açık kayıt defteri.
 */
const RATIFIED_EDGE_TYPES = [
  // Core (5)
  "requires",
  "relatedTo",
  "contradicts",
  "elaborates",
  "exampleOf",
  // Extended (2)
  "misconception",
  "formulaOf",
] as const;

function edgeTypeRatifiedCheck(column: AnyPgColumn) {
  // `sql.raw` kullanılır: bkz. block.ts `blockTypeRatifiedCheck` notu —
  // CHECK ifadeleri parametre kabul etmez, literal metin gerekir.
  const literalList = RATIFIED_EDGE_TYPES.map((v) => `'${v}'`).join(", ");
  return check("edge_type_ratified_check", sql`${column} in (${sql.raw(literalList)})`);
}

/**
 * Edge — Content Spec §3.3; Technical Architecture §2.7.
 *
 * `from_id`/`to_id` KASITLI OLARAK FK DEĞİLDİR: Knowledge Graph üç düğüm
 * tipini birden bağlar (Fact Node, Concept, Block — Content Spec §6.1);
 * bu polimorfik referans tek bir tabloya FK ile ifade edilemez ve
 * Architecture §3.3 bu iki kolon için herhangi bir `references(...)`
 * belirtmez (yalnızca id/tip/indeks tanımlar). Bütünlük, döngüsüzlük
 * (`M-01`) gibi grafik-seviyesi kurallarla birlikte domain katmanında
 * denetlenir (Architecture §3.4).
 */
export const edge = pgTable(
  "edge",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromId: uuid("from_id").notNull(),
    toId: uuid("to_id").notNull(),
    edgeType: text("edge_type").notNull(),
    taxonomyTier: edgeTaxonomyTierEnum("taxonomy_tier").notNull(),
  },
  (table) => [
    unique("edge_from_id_to_id_edge_type_key").on(table.fromId, table.toId, table.edgeType),
    index("edge_from_id_edge_type_idx").on(table.fromId, table.edgeType),
    index("edge_to_id_edge_type_idx").on(table.toId, table.edgeType),
    edgeTypeRatifiedCheck(table.edgeType),
  ],
);
