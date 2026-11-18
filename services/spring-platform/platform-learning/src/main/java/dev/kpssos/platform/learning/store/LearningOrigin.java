package dev.kpssos.platform.learning.store;

/**
 * §M32 provenance of a migrated row (V019 {@code origin} CHECK). A {@link #MIGRATION_BASELINE} row always carries a
 * {@code migrated_at}; for a mirror, the origin is that of its first write and a later tail update keeps it.
 */
public enum LearningOrigin {
  MIGRATION_BASELINE,
  LIVE_TAIL
}
