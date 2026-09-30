package dev.kpssos.platform.preparation;

import dev.kpssos.contracts.generated.PreparationOrigin;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The Preparation application service: create a user-created Preparation, read one, list a
 * user's Preparations, and explicitly move the selected pointer.
 *
 * <p>Identity: {@code userId} is the verified Supabase Auth {@code sub}, supplied by the trusted
 * caller. This module never derives, creates or trusts a client-supplied identity, and exposes no
 * HTTP route (a public command route is a later, separately authorized slice).
 *
 * <p>Creating a Preparation does NOT select it. The canonical docs do not say that creation
 * auto-selects, and the pointer is a separate Preparation-owned action (§FTA8), so selection is
 * an explicit, separate call. A user may own many Preparations from the first one.
 */
public final class PreparationService {

  private final PreparationRepository repository;
  private final PinnedVersionValidator pins;
  private final Clock clock;

  public PreparationService(PreparationRepository repository, PinnedVersionValidator pins, Clock clock) {
    this.repository = repository;
    this.pins = pins;
    this.clock = clock;
  }

  /** Mirrors the accepted W3-A {@code CreatePreparationRequest} field-for-field. */
  public record CreatePreparationCommand(
      UUID id, UUID userId, UUID examVersionId, UUID curriculumVersionId, PreparationOrigin origin) {}

  /**
   * Creates a {@code user_created} Preparation, pinning explicit ExamVersion + CurriculumVersion
   * ids, and publishes {@code PreparationCreated} through the transactional outbox in the same
   * transaction. Per the accepted contract, creation FAILS if the id already exists.
   *
   * @param correlationId a strict LineageId for the originating request
   * @throws IllegalArgumentException if the command asks for a {@code migration_baseline} — a
   *     baseline is created only by {@link BaselineMigrationService}, never on demand
   * @throws UnpinnableVersionException if either pinned version is not a known published version
   * @throws PreparationAlreadyExistsException if the id is taken
   */
  public Preparation createPreparation(CreatePreparationCommand command, String correlationId) {
    if (command == null) throw new IllegalArgumentException("command is required");
    if (command.origin() != PreparationOrigin.UserCreated) {
      throw new IllegalArgumentException(
          "only a user_created Preparation can be created here; a migration_baseline is created solely by"
              + " the baseline migration workflow");
    }
    pins.requireKnown(command.examVersionId(), command.curriculumVersionId());

    Instant now = now();
    Preparation preparation =
        Preparation.userCreated(command.id(), command.userId(), command.examVersionId(), command.curriculumVersionId(), now);
    repository.createUserPreparation(preparation, PreparationEvents.created(preparation, correlationId, now));
    return preparation;
  }

  /** The accepted {@code GetPreparation} query. */
  public Optional<Preparation> getPreparation(UUID preparationId) {
    return repository.findById(preparationId);
  }

  /** Every Preparation the user owns — there is no "the" Preparation of a user. */
  public List<Preparation> listPreparations(UUID userId) {
    return repository.findByUser(userId);
  }

  /**
   * Moves {@code userId}'s selected pointer to {@code preparationId}. Fails closed with {@link
   * SelectionRejectedException} unless that Preparation exists AND belongs to that same user
   * (the database backs this with a composite foreign key). It changes ONLY the pointer: the
   * previously selected Preparation is never deactivated, mutated or deleted.
   *
   * <p>No event is emitted. PLATFORM_ARCHITECTURE names a future {@code preparation.selected}
   * realtime hint in the switch-flow catalogue, but no such contract has been accepted
   * ({@code contracts/schema/events} has only {@code preparation-created}); inventing a
   * speculative public event is out of scope and needs its own contract slice first.
   */
  public void selectPreparation(UUID userId, UUID preparationId) {
    if (userId == null || preparationId == null) throw new SelectionRejectedException();
    Preparation target =
        repository.findById(preparationId).filter(p -> p.userId().equals(userId)).orElseThrow(SelectionRejectedException::new);
    repository.select(userId, target.id(), now());
  }

  private Instant now() {
    // microseconds: PostgreSQL TIMESTAMPTZ's own storage grain
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
