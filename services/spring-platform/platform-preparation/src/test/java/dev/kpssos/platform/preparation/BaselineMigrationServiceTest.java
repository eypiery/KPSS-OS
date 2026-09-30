package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineBatchOutcome;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineCandidate;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** Unit tests for the baseline migration's logic (mocked persistence; the ITs prove it against PostgreSQL). */
class BaselineMigrationServiceTest {

  private static final Instant NOW = Instant.parse("2026-09-30T12:00:00.123456Z");
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;

  private final PreparationRepository repo = mock(PreparationRepository.class);
  private final BaselineMigrationService service = new BaselineMigrationService(repo, TARGET, Clock.fixed(NOW, ZoneOffset.UTC));

  @SuppressWarnings("unchecked")
  private static Map<String, Object> payload(dev.kpssos.platform.foundation.outbox.OutboxEnvelope e) {
    return (Map<String, Object>) e.payload();
  }

  private void freshRun() {
    when(repo.startOrResumeCheckpoint(anyString(), any())).thenReturn(null);
    when(repo.applyBaselineBatch(anyString(), any(), any(), any()))
        .thenAnswer(inv -> new BaselineBatchOutcome(inv.<List<BaselineCandidate>>getArgument(1).size(), 0, 0));
  }

  @Test
  void the_inputs_are_validated_before_anything_is_touched() {
    SyntheticLearners.FixtureSource source = new SyntheticLearners.FixtureSource(SyntheticLearners.learners(1));

    assertThatThrownBy(() -> service.run(null, 10)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> service.run(source, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> service.run(source, BaselineMigrationService.MAX_BATCH_SIZE + 1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> service.run(source, 10, 0)).isInstanceOf(IllegalArgumentException.class);
    verify(repo, never()).startOrResumeCheckpoint(any(), any());
  }

  @Test
  void every_learner_gets_exactly_one_deterministic_pinned_baseline_with_canonical_provenance_and_event() {
    freshRun();
    List<ConfirmedLearner> learners = SyntheticLearners.learners(3);

    BaselineMigrationResult result = service.run(new SyntheticLearners.FixtureSource(learners), 10);

    ArgumentCaptor<List<BaselineCandidate>> captor = ArgumentCaptor.forClass(List.class);
    verify(repo).applyBaselineBatch(eq("kpss-single-user-v1"), captor.capture(), any(), eq(NOW));
    List<BaselineCandidate> candidates = captor.getValue();

    assertThat(candidates).hasSize(3);
    for (BaselineCandidate c : candidates) {
      Preparation p = c.preparation();
      assertThat(p.id()).isEqualTo(TARGET.baselinePreparationId(p.userId()));
      assertThat(p.origin()).isEqualTo(PreparationOrigin.MigrationBaseline);
      assertThat(p.examVersionId()).isEqualTo(TARGET.examVersionId());
      assertThat(p.curriculumVersionId()).isEqualTo(TARGET.curriculumVersionId());
      assertThat(p.migration().migratedFrom()).isEqualTo("kpss-single-user-v1");
      assertThat(p.migration().migratedAt()).isEqualTo(NOW);
      assertThat(p.createdAt()).as("the migration run time, never a fabricated historical date").isEqualTo(NOW);

      assertThat(c.createdEvent().type()).isEqualTo("preparation.preparationCreated");
      assertThat(c.createdEvent().aggregateId()).isEqualTo(p.id().toString());
      assertThat(c.createdEvent().correlationId()).isEqualTo("kpss-single-user-v1");
      assertThat(c.createdEvent().causationId()).isNull();
      assertThat(payload(c.createdEvent())).containsEntry("userId", p.userId().toString());
    }
    assertThat(candidates).extracting(c -> c.preparation().userId()).doesNotHaveDuplicates();
    assertThat(result.learnersProcessed()).isEqualTo(3);
    assertThat(result.created()).isEqualTo(3);
    assertThat(result.completed()).isTrue();
    verify(repo).completeCheckpoint("kpss-single-user-v1", NOW);
  }

  @Test
  void the_run_is_split_into_bounded_batches_and_the_cursor_advances_to_each_batchs_last_learner() {
    freshRun();
    SyntheticLearners.FixtureSource source = new SyntheticLearners.FixtureSource(SyntheticLearners.learners(5));

    BaselineMigrationResult result = service.run(source, 2);

    assertThat(result.batches()).isEqualTo(3); // 2 + 2 + 1
    assertThat(result.learnersProcessed()).isEqualTo(5);
    ArgumentCaptor<UUID> cursors = ArgumentCaptor.forClass(UUID.class);
    ArgumentCaptor<List<BaselineCandidate>> batches = ArgumentCaptor.forClass(List.class);
    verify(repo, times(3)).applyBaselineBatch(anyString(), batches.capture(), cursors.capture(), any());
    assertThat(batches.getAllValues()).allSatisfy(b -> assertThat(b.size()).isLessThanOrEqualTo(2));
    for (int i = 0; i < 3; i++) {
      List<BaselineCandidate> b = batches.getAllValues().get(i);
      assertThat(cursors.getAllValues().get(i)).isEqualTo(b.get(b.size() - 1).preparation().userId());
    }
    // the source is asked for each next page strictly after the previous batch's last learner
    assertThat(source.requestedCursors.get(0)).isNull();
    assertThat(source.requestedCursors.get(1)).isEqualTo(cursors.getAllValues().get(0));
    assertThat(source.requestedCursors.get(2)).isEqualTo(cursors.getAllValues().get(1));
  }

  @Test
  void a_batch_bound_stops_the_run_without_completing_it() {
    freshRun();

    BaselineMigrationResult result = service.run(new SyntheticLearners.FixtureSource(SyntheticLearners.learners(9)), 2, 2);

    assertThat(result.batches()).isEqualTo(2);
    assertThat(result.learnersProcessed()).isEqualTo(4);
    assertThat(result.completed()).isFalse();
    verify(repo, never()).completeCheckpoint(any(), any());
  }

  @Test
  void a_resumed_run_asks_the_source_only_for_learners_after_the_checkpoint_cursor() {
    List<ConfirmedLearner> learners = SyntheticLearners.learners(6);
    // the smallest learner in canonical order: 5 learners remain after it, so the batch is never empty
    UUID checkpoint = learners.stream().map(ConfirmedLearner::userId).min(LearnerOrdering::compare).orElseThrow();
    when(repo.startOrResumeCheckpoint(anyString(), any())).thenReturn(checkpoint);
    when(repo.applyBaselineBatch(anyString(), any(), any(), any()))
        .thenAnswer(inv -> new BaselineBatchOutcome(inv.<List<BaselineCandidate>>getArgument(1).size(), 0, 0));
    SyntheticLearners.FixtureSource source = new SyntheticLearners.FixtureSource(learners);

    service.run(source, 100);

    assertThat(source.requestedCursors.get(0)).isEqualTo(checkpoint);
    ArgumentCaptor<List<BaselineCandidate>> batch = ArgumentCaptor.forClass(List.class);
    verify(repo).applyBaselineBatch(anyString(), batch.capture(), any(), any());
    assertThat(batch.getValue()).extracting(c -> c.preparation().userId()).doesNotContain(checkpoint);
    assertThat(batch.getValue()).as("exactly the learners after the cursor are processed").hasSize(5);
  }

  @Test
  void the_enumeration_order_of_the_source_never_changes_the_outcome() {
    List<ConfirmedLearner> forward = SyntheticLearners.learners(8);
    List<ConfirmedLearner> reversed = new ArrayList<>(forward);
    java.util.Collections.reverse(reversed);

    assertThat(baselineIdsWrittenFor(reversed)).isEqualTo(baselineIdsWrittenFor(forward));
  }

  /** Runs a whole migration against a FRESH mock and returns the preparation ids it would write, in order. */
  private static List<UUID> baselineIdsWrittenFor(List<ConfirmedLearner> anyOrder) {
    PreparationRepository fresh = mock(PreparationRepository.class);
    when(fresh.startOrResumeCheckpoint(anyString(), any())).thenReturn(null);
    when(fresh.applyBaselineBatch(anyString(), any(), any(), any()))
        .thenAnswer(inv -> new BaselineBatchOutcome(inv.<List<BaselineCandidate>>getArgument(1).size(), 0, 0));

    new BaselineMigrationService(fresh, TARGET, Clock.fixed(NOW, ZoneOffset.UTC)).run(new SyntheticLearners.FixtureSource(anyOrder), 100);

    ArgumentCaptor<List<BaselineCandidate>> batch = ArgumentCaptor.forClass(List.class);
    verify(fresh, times(1)).applyBaselineBatch(anyString(), batch.capture(), any(), any());
    return batch.getValue().stream().map(c -> c.preparation().id()).toList();
  }

  @Test
  void a_source_contract_violation_never_reaches_the_database_and_never_completes_the_run() {
    freshRun();
    LegacyLearnerSource descending =
        (after, limit) -> List.of(SyntheticLearners.learner(SyntheticLearners.HIGH_BIT), SyntheticLearners.learner(SyntheticLearners.U1));

    assertThatThrownBy(() -> service.run(descending, 10)).isInstanceOf(LegacyLearnerSourceContractException.class);

    verify(repo, never()).applyBaselineBatch(any(), any(), any(), any());
    verify(repo, never()).completeCheckpoint(any(), any());
  }

  @Test
  void a_conflict_from_the_repository_aborts_the_run_and_leaves_it_incomplete() {
    when(repo.startOrResumeCheckpoint(anyString(), any())).thenReturn(null);
    when(repo.applyBaselineBatch(anyString(), any(), any(), any())).thenThrow(new BaselineConflictException("conflict"));

    assertThatThrownBy(() -> service.run(new SyntheticLearners.FixtureSource(SyntheticLearners.learners(3)), 10))
        .isInstanceOf(BaselineConflictException.class);

    verify(repo, never()).completeCheckpoint(any(), any());
  }

  @Test
  void back_to_back_duplicates_from_the_source_are_counted_and_not_processed_twice() {
    freshRun();
    ConfirmedLearner a = SyntheticLearners.learner(SyntheticLearners.U1);
    ConfirmedLearner b = SyntheticLearners.learner(SyntheticLearners.U2);
    LegacyLearnerSource dup =
        new LegacyLearnerSource() {
          private boolean served;

          @Override
          public List<ConfirmedLearner> page(UUID after, int limit) {
            if (served) return List.of();
            served = true;
            return List.of(a, a, b, b);
          }
        };

    BaselineMigrationResult result = service.run(dup, 10);

    assertThat(result.learnersProcessed()).isEqualTo(2);
    assertThat(result.duplicatesSkipped()).isEqualTo(2);
    ArgumentCaptor<List<BaselineCandidate>> batch = ArgumentCaptor.forClass(List.class);
    verify(repo).applyBaselineBatch(anyString(), batch.capture(), any(), any());
    assertThat(batch.getValue()).hasSize(2);
  }
}
