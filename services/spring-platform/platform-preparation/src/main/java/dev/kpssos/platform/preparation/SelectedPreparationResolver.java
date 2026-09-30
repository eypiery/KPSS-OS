package dev.kpssos.platform.preparation;

import java.util.UUID;

/**
 * The user-scoped -> Preparation-scoped compatibility seam (MIGRATION_ROADMAP §M13.4: "old
 * user-scoped learner APIs -> adapter that injects the migrated preparation_id"). A consumer
 * that today knows only a {@code user_id} asks here for that user's currently selected
 * Preparation — without ever querying a Preparation table.
 *
 * <p>{@code userId} MUST be the verified Supabase Auth {@code sub}. The selected Preparation is a
 * UI convenience, never identity or permission (§FTA8 / §SEC17): resolving it grants nothing.
 */
public interface SelectedPreparationResolver {

  /**
   * @throws NoSelectedPreparationException if there is no selected pointer, or it does not resolve
   *     to a Preparation owned by {@code userId} — always fail closed, never guess a default
   */
  Preparation resolveSelected(UUID userId);

  /** The {@code user_id -> selected preparation_id} form of {@link #resolveSelected}. */
  default UUID resolveSelectedPreparationId(UUID userId) {
    return resolveSelected(userId).id();
  }
}
