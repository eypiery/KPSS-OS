package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.preparation.PreparationService.CreatePreparationCommand;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** Unit tests for the Preparation application service and the compatibility adapter (mocked persistence). */
class PreparationServiceTest {

  private static final Instant NOW = Instant.parse("2026-09-30T12:00:00.123456Z");
  private static final UUID EXAM = BaselineTarget.KPSS_V1.examVersionId();
  private static final UUID CURRICULUM = BaselineTarget.KPSS_V1.curriculumVersionId();

  private final PreparationRepository repo = mock(PreparationRepository.class);
  private final PreparationService service =
      new PreparationService(repo, PinnedVersionValidator.forBaseline(BaselineTarget.KPSS_V1), Clock.fixed(NOW, ZoneOffset.UTC));

  @SuppressWarnings("unchecked")
  private static Map<String, Object> payload(OutboxEnvelope e) {
    return (Map<String, Object>) e.payload();
  }

  private static CreatePreparationCommand command(UUID id, UUID user, UUID exam, UUID curriculum, PreparationOrigin origin) {
    return new CreatePreparationCommand(id, user, exam, curriculum, origin);
  }

  @Test
  void a_user_created_preparation_is_persisted_with_its_pins_and_a_preparation_created_event() {
    UUID id = UUID.randomUUID();

    Preparation created = service.createPreparation(command(id, SyntheticLearners.U1, EXAM, CURRICULUM, PreparationOrigin.UserCreated), "req-1");

    assertThat(created.origin()).isEqualTo(PreparationOrigin.UserCreated);
    assertThat(created.migration()).as("a user-created Preparation is NOT a migration baseline").isNull();
    assertThat(created.examVersionId()).isEqualTo(EXAM);
    assertThat(created.curriculumVersionId()).isEqualTo(CURRICULUM);
    assertThat(created.createdAt()).isEqualTo(NOW);

    ArgumentCaptor<OutboxEnvelope> event = ArgumentCaptor.forClass(OutboxEnvelope.class);
    verify(repo).createUserPreparation(any(Preparation.class), event.capture());
    OutboxEnvelope e = event.getValue();
    assertThat(e.type()).isEqualTo("preparation.preparationCreated");
    assertThat(e.aggregateType()).isEqualTo("preparation");
    assertThat(e.aggregateId()).isEqualTo(id.toString());
    assertThat(e.producer()).isEqualTo("platform-preparation");
    assertThat(e.correlationId()).isEqualTo("req-1");
    assertThat(e.causationId()).as("a create command is a root fact").isNull();
    assertThat(payload(e))
        .containsEntry("preparationId", id.toString())
        .containsEntry("userId", SyntheticLearners.U1.toString())
        .containsEntry("examVersionId", EXAM.toString())
        .containsEntry("curriculumVersionId", CURRICULUM.toString());
  }

  /** The docs do not say creation auto-selects, so it must not: selection is a separate explicit action. */
  @Test
  void creating_a_preparation_does_not_select_it() {
    service.createPreparation(command(UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, PreparationOrigin.UserCreated), "req-1");

    verify(repo, never()).select(any(), any(), any());
  }

  @Test
  void a_migration_baseline_cannot_be_created_on_demand() {
    assertThatThrownBy(
            () -> service.createPreparation(command(UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, PreparationOrigin.MigrationBaseline), "req-1"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("baseline migration workflow");
    verifyNoMoreInteractions(repo);
  }

  @Test
  void unknown_pins_fail_closed_before_anything_is_written() {
    assertThatThrownBy(
            () -> service.createPreparation(command(UUID.randomUUID(), SyntheticLearners.U1, UUID.randomUUID(), CURRICULUM, PreparationOrigin.UserCreated), "req-1"))
        .isInstanceOf(UnpinnableVersionException.class);
    assertThatThrownBy(
            () -> service.createPreparation(command(UUID.randomUUID(), SyntheticLearners.U1, EXAM, UUID.randomUUID(), PreparationOrigin.UserCreated), "req-1"))
        .isInstanceOf(UnpinnableVersionException.class);
    verifyNoMoreInteractions(repo);
  }

  @Test
  void creation_fails_if_the_id_already_exists() {
    UUID id = UUID.randomUUID();
    org.mockito.Mockito.doThrow(new PreparationAlreadyExistsException(id)).when(repo).createUserPreparation(any(), any());

    assertThatThrownBy(() -> service.createPreparation(command(id, SyntheticLearners.U1, EXAM, CURRICULUM, PreparationOrigin.UserCreated), "req-1"))
        .isInstanceOf(PreparationAlreadyExistsException.class);
  }

  // ---- selection -----------------------------------------------------------------------------

  @Test
  void selecting_an_own_preparation_moves_only_the_pointer() {
    Preparation own = Preparation.userCreated(UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, NOW);
    when(repo.findById(own.id())).thenReturn(Optional.of(own));

    service.selectPreparation(SyntheticLearners.U1, own.id());

    verify(repo).findById(own.id());
    verify(repo).select(SyntheticLearners.U1, own.id(), NOW);
    verifyNoMoreInteractions(repo); // no Preparation row is touched, created, deactivated or deleted
  }

  @Test
  void selecting_another_users_preparation_fails_closed() {
    Preparation theirs = Preparation.userCreated(UUID.randomUUID(), SyntheticLearners.U2, EXAM, CURRICULUM, NOW);
    when(repo.findById(theirs.id())).thenReturn(Optional.of(theirs));

    assertThatThrownBy(() -> service.selectPreparation(SyntheticLearners.U1, theirs.id())).isInstanceOf(SelectionRejectedException.class);
    verify(repo, never()).select(any(), any(), any());
  }

  /** One exception, one message — a caller cannot tell "not yours" from "does not exist". */
  @Test
  void an_unknown_and_a_foreign_preparation_are_indistinguishable() {
    Preparation theirs = Preparation.userCreated(UUID.randomUUID(), SyntheticLearners.U2, EXAM, CURRICULUM, NOW);
    when(repo.findById(theirs.id())).thenReturn(Optional.of(theirs));
    UUID unknown = UUID.randomUUID();
    when(repo.findById(unknown)).thenReturn(Optional.empty());

    Throwable foreign = org.assertj.core.api.Assertions.catchThrowable(() -> service.selectPreparation(SyntheticLearners.U1, theirs.id()));
    Throwable missing = org.assertj.core.api.Assertions.catchThrowable(() -> service.selectPreparation(SyntheticLearners.U1, unknown));

    assertThat(foreign).isInstanceOf(SelectionRejectedException.class);
    assertThat(missing).isInstanceOf(SelectionRejectedException.class);
    assertThat(foreign.getMessage()).isEqualTo(missing.getMessage());
  }

  @Test
  void a_null_user_or_preparation_is_rejected_closed() {
    assertThatThrownBy(() -> service.selectPreparation(null, UUID.randomUUID())).isInstanceOf(SelectionRejectedException.class);
    assertThatThrownBy(() -> service.selectPreparation(SyntheticLearners.U1, null)).isInstanceOf(SelectionRejectedException.class);
  }

  // ---- compatibility adapter -----------------------------------------------------------------

  @Test
  void the_adapter_resolves_the_users_selected_preparation() {
    Preparation own = Preparation.userCreated(UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, NOW);
    when(repo.findSelectedPreparation(SyntheticLearners.U1)).thenReturn(Optional.of(own));
    PreparationCompatibilityAdapter adapter = new PreparationCompatibilityAdapter(repo);

    assertThat(adapter.resolveSelected(SyntheticLearners.U1)).isEqualTo(own);
    assertThat(adapter.resolveSelectedPreparationId(SyntheticLearners.U1)).isEqualTo(own.id());
  }

  @Test
  void the_adapter_fails_closed_when_there_is_no_pointer() {
    when(repo.findSelectedPreparation(SyntheticLearners.U1)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> new PreparationCompatibilityAdapter(repo).resolveSelected(SyntheticLearners.U1))
        .isInstanceOf(NoSelectedPreparationException.class);
    assertThatThrownBy(() -> new PreparationCompatibilityAdapter(repo).resolveSelected(null)).isInstanceOf(NoSelectedPreparationException.class);
  }

  /** Defence in depth: even a DEFECTIVE repository can never make the adapter hand out another user's Preparation. */
  @Test
  void the_adapter_fails_closed_if_a_defective_repository_returns_another_users_preparation() {
    Preparation someoneElses = Preparation.userCreated(UUID.randomUUID(), SyntheticLearners.U2, EXAM, CURRICULUM, NOW);
    when(repo.findSelectedPreparation(SyntheticLearners.U1)).thenReturn(Optional.of(someoneElses));

    assertThatThrownBy(() -> new PreparationCompatibilityAdapter(repo).resolveSelected(SyntheticLearners.U1))
        .isInstanceOf(NoSelectedPreparationException.class)
        .hasMessageContaining("owned by this user");
  }

  @Test
  void the_adapter_exposes_the_stable_legacy_user_to_preparation_mapping() {
    UUID migrated = UUID.randomUUID();
    when(repo.findMigratedPreparationId(SyntheticLearners.U1)).thenReturn(Optional.of(migrated));
    when(repo.findMigratedPreparationId(SyntheticLearners.U2)).thenReturn(Optional.empty());
    PreparationCompatibilityAdapter adapter = new PreparationCompatibilityAdapter(repo);

    assertThat(adapter.migratedPreparationId(SyntheticLearners.U1)).contains(migrated);
    assertThat(adapter.migratedPreparationId(SyntheticLearners.U2)).isEmpty();
    assertThat(adapter.migratedPreparationId(null)).isEmpty();
  }
}
