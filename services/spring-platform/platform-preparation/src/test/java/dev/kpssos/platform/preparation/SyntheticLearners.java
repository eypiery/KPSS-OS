package dev.kpssos.platform.preparation;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Deterministic SYNTHETIC learners for tests — never a real user id. Every id is derived from a
 * label, so runs are reproducible; {@link #HIGH_BIT} deliberately has its first byte {@code >=
 * 0x80} to exercise the ordering contract.
 */
final class SyntheticLearners {

  static final UUID U1 = UUID.fromString("11111111-1111-4111-8111-111111111111");
  static final UUID U2 = UUID.fromString("22222222-2222-4222-8222-222222222222");
  static final UUID HIGH_BIT = UUID.fromString("ffffffff-ffff-4fff-8fff-ffffffffffff");

  private SyntheticLearners() {}

  static UUID user(int n) {
    return UUID.nameUUIDFromBytes(("synthetic-learner-" + n).getBytes(StandardCharsets.UTF_8));
  }

  static ConfirmedLearner learner(UUID id) {
    return new ConfirmedLearner(id, EnumSet.of(LegacyLearnerStateDataset.STUDY_SESSIONS));
  }

  static List<ConfirmedLearner> learners(int count) {
    List<ConfirmedLearner> out = new ArrayList<>();
    for (int i = 1; i <= count; i++) out.add(learner(user(i)));
    return out;
  }

  /**
   * An in-memory {@link LegacyLearnerSource} that pages in the canonical ascending order no matter
   * what order it was built in, and records every cursor it was asked for. {@code onPage} lets a
   * test inject a failure (simulating a crash) or a contract violation.
   */
  static final class FixtureSource implements LegacyLearnerSource {
    private final List<ConfirmedLearner> sorted;
    final List<UUID> requestedCursors = new ArrayList<>();
    private Consumer<Integer> onPage = n -> {};
    private int calls;

    FixtureSource(List<ConfirmedLearner> anyOrder) {
      this.sorted = new ArrayList<>(anyOrder);
      this.sorted.sort(Comparator.comparing(ConfirmedLearner::userId, LearnerOrdering::compare));
    }

    FixtureSource beforeEachPage(Consumer<Integer> hook) {
      this.onPage = hook;
      return this;
    }

    @Override
    public List<ConfirmedLearner> page(UUID after, int limit) {
      requestedCursors.add(after);
      onPage.accept(++calls);
      List<ConfirmedLearner> out = new ArrayList<>();
      for (ConfirmedLearner l : sorted) {
        if (after != null && LearnerOrdering.compare(l.userId(), after) <= 0) continue;
        out.add(l);
        if (out.size() == limit) break;
      }
      return out;
    }
  }
}
