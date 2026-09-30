package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.preparation.PreparationService.CreatePreparationCommand;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

/**
 * Real PostgreSQL 17 — user-created Preparations, many-per-user, the explicit selected pointer and
 * the user -> selected preparation_id compatibility seam, end to end through the real repository.
 */
class PreparationRepositoryIT {

  private static final UUID EXAM = BaselineTarget.KPSS_V1.examVersionId();
  private static final UUID CURRICULUM = BaselineTarget.KPSS_V1.curriculumVersionId();
  private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-09-30T12:00:00.123456Z"), ZoneOffset.UTC);

  /** A fresh set of instances over a fresh pool — the whole application layer for one test. */
  private record Stack(
      ContextBoundDataSource ds, PostgresPreparationRepository repo, PreparationService service, PreparationCompatibilityAdapter adapter) implements AutoCloseable {
    static Stack of(PreparationProvisioning p) {
      ContextBoundDataSource ds = p.newRuntimeDataSource();
      PostgresPreparationRepository repo = new PostgresPreparationRepository(ds.dataSource(), new OutboxStore(ds.jdbc(), new ObjectMapper()));
      PreparationService service = new PreparationService(repo, PinnedVersionValidator.forBaseline(BaselineTarget.KPSS_V1), CLOCK);
      return new Stack(ds, repo, service, new PreparationCompatibilityAdapter(repo));
    }

    @Override
    public void close() {
      ds.close();
    }

    Preparation create(UUID user) {
      return service.createPreparation(new CreatePreparationCommand(UUID.randomUUID(), user, EXAM, CURRICULUM, PreparationOrigin.UserCreated), "it-req");
    }

    long count(String table) {
      return ds.jdbc().sql("SELECT count(*)::bigint FROM preparation." + table).query(Long.class).single();
    }
  }

  // ---- create ------------------------------------------------------------------------------------------

  @Test
  void aUserCreatedPreparationPersistsWithItsPinsAndExactlyOneOutboxRow() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Preparation created = s.create(SyntheticLearners.U1);

      Preparation stored = s.service.getPreparation(created.id()).orElseThrow();
      assertThat(stored).isEqualTo(created);
      assertThat(stored.origin()).isEqualTo(PreparationOrigin.UserCreated);
      assertThat(stored.migration()).as("a user-created Preparation is not a migration baseline").isNull();
      assertThat(stored.examVersionId()).isEqualTo(EXAM);
      assertThat(stored.curriculumVersionId()).isEqualTo(CURRICULUM);
      assertThat(stored.createdAt()).isEqualTo(CLOCK.instant());

      assertThat(s.count("platform_outbox")).isEqualTo(1);
      assertThat(s.count("legacy_user_preparation_map")).as("only the migration writes the compatibility map").isZero();
    }
  }

  @Test
  void creatingAnExistingIdFailsAndLeavesNoSecondOutboxRow() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Preparation first = s.create(SyntheticLearners.U1);

      assertThatThrownBy(
              () ->
                  s.service.createPreparation(
                      new CreatePreparationCommand(first.id(), SyntheticLearners.U1, EXAM, CURRICULUM, PreparationOrigin.UserCreated), "it-req-2"))
          .isInstanceOf(PreparationAlreadyExistsException.class);

      assertThat(s.count("preparation")).isEqualTo(1);
      assertThat(s.count("platform_outbox")).as("the failed create emitted nothing").isEqualTo(1);
    }
  }

  @Test
  void unknownPinsAreRejectedAndNothingIsPersisted() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      assertThatThrownBy(
              () ->
                  s.service.createPreparation(
                      new CreatePreparationCommand(UUID.randomUUID(), SyntheticLearners.U1, UUID.randomUUID(), CURRICULUM, PreparationOrigin.UserCreated), "it-req"))
          .isInstanceOf(UnpinnableVersionException.class);

      assertThat(s.count("preparation")).isZero();
      assertThat(s.count("platform_outbox")).isZero();
    }
  }

  // ---- many Preparations per user --------------------------------------------------------------------------

  @Test
  void aUserOwnsManyPreparationsAndTheBackendNeverAssumesOne() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Preparation a = s.create(SyntheticLearners.U1);
      Preparation b = s.create(SyntheticLearners.U1);
      Preparation c = s.create(SyntheticLearners.U1);
      Preparation other = s.create(SyntheticLearners.U2);

      assertThat(s.service.listPreparations(SyntheticLearners.U1)).extracting(Preparation::id).containsExactlyInAnyOrder(a.id(), b.id(), c.id());
      assertThat(s.service.listPreparations(SyntheticLearners.U2)).extracting(Preparation::id).containsExactly(other.id());
      assertThat(s.service.listPreparations(SyntheticLearners.U1)).allMatch(x -> x.userId().equals(SyntheticLearners.U1));
    }
  }

  @Test
  void creatingAPreparationDoesNotSelectIt() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      s.create(SyntheticLearners.U1);

      assertThat(s.count("selected_preparation")).isZero();
      assertThatThrownBy(() -> s.adapter.resolveSelected(SyntheticLearners.U1)).isInstanceOf(NoSelectedPreparationException.class);
    }
  }

  // ---- the selected pointer ---------------------------------------------------------------------------------

  @Test
  void selectionMovesFromOnePreparationToAnotherWithoutMutatingEither() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Preparation a = s.create(SyntheticLearners.U1);
      Preparation b = s.create(SyntheticLearners.U1);
      long outboxBefore = s.count("platform_outbox");

      s.service.selectPreparation(SyntheticLearners.U1, a.id());
      assertThat(s.adapter.resolveSelected(SyntheticLearners.U1)).isEqualTo(a);

      s.service.selectPreparation(SyntheticLearners.U1, b.id());
      assertThat(s.adapter.resolveSelected(SyntheticLearners.U1)).isEqualTo(b);

      // A was neither deactivated, mutated nor deleted by the switch
      assertThat(s.service.getPreparation(a.id())).contains(a);
      assertThat(s.service.getPreparation(b.id())).contains(b);
      assertThat(s.count("preparation")).isEqualTo(2);
      // and there is still exactly ONE pointer row for the user
      assertThat(s.count("selected_preparation")).isEqualTo(1);
      // a switch emits no event (no accepted contract for one exists)
      assertThat(s.count("platform_outbox")).isEqualTo(outboxBefore);

      // it can move back
      s.service.selectPreparation(SyntheticLearners.U1, a.id());
      assertThat(s.adapter.resolveSelectedPreparationId(SyntheticLearners.U1)).isEqualTo(a.id());
    }
  }

  @Test
  void eachUserHasTheirOwnIndependentPointer() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Preparation u1 = s.create(SyntheticLearners.U1);
      Preparation u2 = s.create(SyntheticLearners.U2);

      s.service.selectPreparation(SyntheticLearners.U1, u1.id());
      s.service.selectPreparation(SyntheticLearners.U2, u2.id());

      assertThat(s.adapter.resolveSelectedPreparationId(SyntheticLearners.U1)).isEqualTo(u1.id());
      assertThat(s.adapter.resolveSelectedPreparationId(SyntheticLearners.U2)).isEqualTo(u2.id());
      assertThat(s.count("selected_preparation")).isEqualTo(2);
    }
  }

  /** Cross-user selection is refused by the service AND, independently, by the database. */
  @Test
  void aCrossUserSelectionFailsClosedAtTheServiceAndAtTheDatabase() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Preparation mine = s.create(SyntheticLearners.U1);
      Preparation theirs = s.create(SyntheticLearners.U2);
      s.service.selectPreparation(SyntheticLearners.U1, mine.id());

      // 1. the service layer
      assertThatThrownBy(() -> s.service.selectPreparation(SyntheticLearners.U1, theirs.id())).isInstanceOf(SelectionRejectedException.class);

      // 2. the repository / database layer, bypassing the service's own ownership check entirely
      assertThatThrownBy(() -> s.repo.select(SyntheticLearners.U1, theirs.id(), CLOCK.instant())).isInstanceOf(SelectionRejectedException.class);

      // 3. raw SQL as the runtime role — the composite FK itself
      assertThatThrownBy(
              () ->
                  s.ds
                      .jdbc()
                      .sql("UPDATE preparation.selected_preparation SET preparation_id = ?::uuid WHERE user_id = ?::uuid")
                      .params(theirs.id().toString(), SyntheticLearners.U1.toString())
                      .update())
          .isInstanceOf(DataIntegrityViolationException.class);

      // the pointer is untouched by every rejected attempt
      assertThat(s.adapter.resolveSelectedPreparationId(SyntheticLearners.U1)).isEqualTo(mine.id());
    }
  }

  @Test
  void selectingAnUnknownPreparationFailsClosed() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      s.create(SyntheticLearners.U1);

      assertThatThrownBy(() -> s.service.selectPreparation(SyntheticLearners.U1, UUID.randomUUID())).isInstanceOf(SelectionRejectedException.class);
      assertThat(s.count("selected_preparation")).isZero();
    }
  }

  // ---- the compatibility adapter ------------------------------------------------------------------------------

  @Test
  void theAdapterFailsClosedForAUserWithNoPointerAndForAnUnknownUser() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      s.create(SyntheticLearners.U1); // owns a Preparation, but nothing is selected

      assertThatThrownBy(() -> s.adapter.resolveSelected(SyntheticLearners.U1)).isInstanceOf(NoSelectedPreparationException.class);
      assertThatThrownBy(() -> s.adapter.resolveSelected(SyntheticLearners.U2)).isInstanceOf(NoSelectedPreparationException.class);
      assertThat(s.adapter.migratedPreparationId(SyntheticLearners.U1)).as("not a migrated user").isEmpty();
    }
  }

  // ---- concurrency ---------------------------------------------------------------------------------------------

  @Test
  void concurrentSwitchesAlwaysLeaveExactlyOnePointerRowPerUserAndItIsOneOfTheUsersOwn() throws Exception {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        Stack s = Stack.of(p)) {
      List<Preparation> mine = new ArrayList<>();
      for (int i = 0; i < 4; i++) mine.add(s.create(SyntheticLearners.U1));

      ExecutorService pool = Executors.newFixedThreadPool(4);
      try {
        List<Future<?>> work = new ArrayList<>();
        for (int t = 0; t < 4; t++) {
          final int offset = t;
          work.add(
              pool.submit(
                  () -> {
                    for (int i = 0; i < 25; i++) {
                      s.service.selectPreparation(SyntheticLearners.U1, mine.get((i + offset) % mine.size()).id());
                    }
                  }));
        }
        for (Future<?> f : work) f.get();
      } finally {
        pool.shutdownNow();
      }

      assertThat(s.count("selected_preparation")).isEqualTo(1);
      assertThat(mine).extracting(Preparation::id).contains(s.adapter.resolveSelectedPreparationId(SyntheticLearners.U1));
    }
  }
}
