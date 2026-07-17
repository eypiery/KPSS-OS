import { pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { block } from "./block";

/**
 * Derived Block kaynak bağımlılığı — Block Types §5.11 (`summary` vb.).
 * Kaynak MAJOR/MINOR değiştiğinde Stale Queue tetiklenir (§9.5) — bu
 * tetikleme servis katmanının işidir, burada yalnızca bağımlılık kaydı
 * tutulur.
 *
 * `prerequisite` için ayrı bir tablo YOKTUR — Projection Type asla
 * materyalize edilmez (Block Types §5.15, PRJ-01/02; bkz. §3.3
 * "(no table) `prerequisite`").
 */
export const derivedSource = pgTable(
  "derived_source",
  {
    derivedBlockId: uuid("derived_block_id")
      .notNull()
      .references(() => block.id, { onDelete: "cascade" }),
    sourceBlockId: uuid("source_block_id")
      .notNull()
      .references(() => block.id, { onDelete: "restrict" }),
  },
  (table) => [primaryKey({ columns: [table.derivedBlockId, table.sourceBlockId] })],
);
