package dev.kpssos.platform.planner.store;

import java.time.Instant;
import java.util.Objects;

/**
 * §M32 provenance of a row in V020 tables 1-4 ({@code origin}): imported by the baseline backfill or applied from the live
 * fact tail. A {@link #MIGRATION_BASELINE} row always carries {@code migrated_at} (the V020 CHECK, mirrored here).
 */
public enum PlannerOrigin {
  MIGRATION_BASELINE,
  LIVE_TAIL;

  /** Fails early (as the V020 §M32 CHECK does) when a {@link #MIGRATION_BASELINE} row has no {@code migrated_at}. */
  static void requireProvenance(PlannerOrigin origin, Instant migratedAt) {
    Objects.requireNonNull(origin, "origin");
    if (origin == MIGRATION_BASELINE && migratedAt == null) {
      throw new IllegalArgumentException("a MIGRATION_BASELINE row carries migrated_at (§M32)");
    }
  }
}
