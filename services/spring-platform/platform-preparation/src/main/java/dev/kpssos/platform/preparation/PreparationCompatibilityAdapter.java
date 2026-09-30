package dev.kpssos.platform.preparation;

import java.util.Optional;
import java.util.UUID;

/**
 * The default {@link SelectedPreparationResolver} and {@link MigratedPreparationLookup}, backed by
 * this context's own repository. Locally testable; NOT wired to any production route or to the
 * Node BFF (no traffic cutover in W3-D — a consumer adopts this seam in a later, authorized
 * slice).
 *
 * <p>Fails closed at two layers: the database's composite foreign key makes a cross-user pointer
 * unrepresentable, and this class independently re-checks ownership, so a defective repository
 * could still never hand one user another user's Preparation.
 */
public final class PreparationCompatibilityAdapter implements SelectedPreparationResolver, MigratedPreparationLookup {

  private final PreparationRepository repository;

  public PreparationCompatibilityAdapter(PreparationRepository repository) {
    this.repository = repository;
  }

  @Override
  public Preparation resolveSelected(UUID userId) {
    if (userId == null) throw new NoSelectedPreparationException("no user id — cannot resolve a selected Preparation");
    Preparation selected =
        repository
            .findSelectedPreparation(userId)
            .orElseThrow(() -> new NoSelectedPreparationException("the user has no resolvable selected Preparation"));
    if (!selected.userId().equals(userId)) {
      throw new NoSelectedPreparationException("the selected pointer does not target a Preparation owned by this user");
    }
    return selected;
  }

  @Override
  public Optional<UUID> migratedPreparationId(UUID userId) {
    return userId == null ? Optional.empty() : repository.findMigratedPreparationId(userId);
  }
}
