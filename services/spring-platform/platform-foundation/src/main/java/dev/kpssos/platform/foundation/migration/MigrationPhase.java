package dev.kpssos.platform.foundation.migration;

/**
 * The §DP30 expand -&gt; migrate -&gt; contract discipline, made explicit so a context author
 * classifies every migration.
 *
 * <ul>
 *   <li>{@link #EXPAND} — add backward-compatible schema (new nullable column, new table,
 *       additive index). Safe while old code still runs.
 *   <li>{@link #MIGRATE} — a bounded / resumable backfill, then switch usage to the new
 *       shape. Never a big-bang.
 *   <li>{@link #CONTRACT} — remove the old shape, in a LATER deploy, only after every
 *       reader/writer has moved.
 * </ul>
 *
 * <p>Prohibited: a migration that requires a new schema before that schema safely exists;
 * a destructive change while an old generation still depends on the old shape; a
 * simultaneous schema + code cutover. Hibernate auto-DDL generation is never migration
 * authority — Hibernate is not even on the classpath here.
 */
public enum MigrationPhase {
  EXPAND,
  MIGRATE,
  CONTRACT
}
