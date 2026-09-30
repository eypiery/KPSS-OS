package dev.kpssos.platform.preparation;

import java.util.Optional;
import java.util.UUID;

/**
 * The stable {@code legacy_user -> preparation_id} contract that later Learning migration work
 * (MIGRATION_ROADMAP §M18.3 / M19 / M20) will join on to give migrated learner state its
 * {@code preparation_id}. Unlike the selected pointer this never moves: it answers "which
 * Preparation was this legacy user migrated into", forever.
 *
 * <p>Exposing it is ALL W3-D does for that future work — no Learning-owned row is read, moved or
 * re-keyed here.
 */
public interface MigratedPreparationLookup {

  Optional<UUID> migratedPreparationId(UUID userId);
}
