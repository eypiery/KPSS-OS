package dev.kpssos.platform.assessment.backfill;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.UnaryOperator;

/**
 * W9-H test builders: synthetic baseline users / exams (fixed ids, synthetic values only — no real learner data), an
 * in-memory {@link HistoricalBaselineSource} that pages a fixed user list exactly like the keyset route, a fixed {@link
 * BackfillEligibility} and a fixed {@link LegacyCurriculumMapping}.
 */
final class W9hPages {

  private W9hPages() {}

  static final UUID EXAM_VERSION = UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f");
  static final UnaryOperator<UUID> PREPARATION_OF = u -> new UUID(0x9900000000004000L, u.getLeastSignificantBits());
  static final BaselineAttribution ATTRIBUTION = new BaselineAttribution(EXAM_VERSION, PREPARATION_OF);

  /** A known legacy subject id (mapped) and topic id (mapped). */
  static final String KNOWN_SUBJECT = "9b000000-0000-4000-8000-0000000000aa";
  static final UUID KNOWN_SUBJECT_CURRICULUM = UUID.fromString("5b000000-0000-4000-8000-0000000000aa");
  static final String KNOWN_TOPIC = "9c000000-0000-4000-8000-0000000000aa";
  static final UUID KNOWN_TOPIC_CURRICULUM = UUID.fromString("5c000000-0000-4000-8000-0000000000aa");
  /** Never resolvable. */
  static final String UNKNOWN_SUBJECT = "9b000000-0000-4000-8000-0000000000ff";
  static final String UNKNOWN_TOPIC = "9c000000-0000-4000-8000-0000000000ff";

  static UUID user(int n) {
    return UUID.fromString(String.format("9a000000-0000-4000-8000-%012d", n));
  }

  static UUID exam(int user, int n) {
    return UUID.fromString(String.format("9e000000-%04d-4000-8000-%012d", user, n));
  }

  static HistoricalExamRecord exam(UUID userId, UUID examId, String date, String publisher, String note) {
    return new HistoricalExamRecord(
        examId,
        userId,
        LocalDate.parse(date),
        "Genel Deneme " + date,
        publisher,
        "genel_deneme",
        130,
        120,
        note,
        Instant.parse(date + "T08:00:00.250125Z"),
        Instant.parse(date + "T09:30:00.987654Z"),
        List.of(
            new HistoricalExamRecord.SubjectResult(KNOWN_SUBJECT, 20, 6, 4, new BigDecimal("18.50")),
            new HistoricalExamRecord.SubjectResult(UNKNOWN_SUBJECT, 3, 5, 2, new BigDecimal("1.75"))),
        List.of(
            new HistoricalExamRecord.TopicResult(KNOWN_TOPIC, 8, 1, 1),
            new HistoricalExamRecord.TopicResult(UNKNOWN_TOPIC, 2, 0, 3)));
  }

  static HistoricalBaselinePage.User baselineUser(UUID userId, long watermark, HistoricalExamRecord... exams) {
    return new HistoricalBaselinePage.User(userId, watermark, List.of(exams));
  }

  static LegacyCurriculumMapping mapping() {
    return new LegacyCurriculumMapping() {
      @Override
      public Optional<UUID> curriculumSubjectId(String legacySubjectId) {
        return KNOWN_SUBJECT.equals(legacySubjectId) ? Optional.of(KNOWN_SUBJECT_CURRICULUM) : Optional.empty();
      }

      @Override
      public Optional<UUID> curriculumTopicId(String legacyTopicId) {
        return KNOWN_TOPIC.equals(legacyTopicId) ? Optional.of(KNOWN_TOPIC_CURRICULUM) : Optional.empty();
      }
    };
  }

  static BackfillEligibility eligibility(Map<UUID, BackfillEligibility.Answer> refusals) {
    return userId -> refusals.getOrDefault(userId, BackfillEligibility.Answer.ELIGIBLE);
  }

  /**
   * Pages a fixed, ascending user list like the route: users after the cursor, at most {@code limit}, {@code
   * nextAfterUserId} = last user of a full page when more follow. {@code failOnFetch} (1-based) makes that fetch throw.
   */
  static final class ListSource implements HistoricalBaselineSource {
    final List<HistoricalBaselinePage.User> users;
    final List<UUID> cursors = new ArrayList<>();
    final AtomicInteger fetches = new AtomicInteger();
    int failOnFetch = -1;

    ListSource(List<HistoricalBaselinePage.User> users) {
      this.users = List.copyOf(users);
    }

    @Override
    public HistoricalBaselinePage fetchPage(UUID afterUserId, int limit) {
      int n = fetches.incrementAndGet();
      cursors.add(afterUserId);
      if (n == failOnFetch) throw new IllegalStateException("simulated source outage on fetch " + n);
      List<HistoricalBaselinePage.User> page = new ArrayList<>();
      boolean more = false;
      for (HistoricalBaselinePage.User u : users) {
        if (afterUserId != null && u.userId().toString().compareTo(afterUserId.toString()) <= 0) continue;
        if (page.size() == limit) {
          more = true;
          break;
        }
        page.add(u);
      }
      UUID next = more ? page.get(page.size() - 1).userId() : null;
      return new HistoricalBaselinePage(page, next);
    }
  }

  /** An in-memory {@link HistoricalBackfillStore} with the JDBC store's watermark rules, for pure service tests. */
  static final class MemoryStore implements HistoricalBackfillStore {
    final Map<String, Checkpoint> checkpoints = new HashMap<>();
    final Map<UUID, Long> watermarks = new HashMap<>();
    final Map<UUID, List<HistoricalExamRecord>> results = new HashMap<>();
    int dataWrites;

    @Override
    public Optional<Checkpoint> checkpoint(String runKey) {
      return Optional.ofNullable(checkpoints.get(runKey));
    }

    @Override
    public void markPassCompleted(String runKey, Instant now) {
      Checkpoint c = checkpoints.get(runKey);
      if (c != null) checkpoints.put(runKey, new Checkpoint(null, c.pages(), c.imported(), c.skippedIneligible()));
    }

    @Override
    public void advancePast(String runKey, UUID userId, boolean pageCompleted, boolean skipped, Instant now) {
      advance(runKey, userId, pageCompleted ? 1 : 0, 0, skipped ? 1 : 0);
    }

    @Override
    public UserOutcome replaceUserIfChanged(
        String runKey, HistoricalBaselinePage.User user, boolean pageCompleted, BaselineAttribution attribution, LegacyCurriculumMapping mapping, Instant migratedAt) {
      Long stored = watermarks.get(user.userId());
      if (stored != null && stored > user.watermark()) throw new IllegalStateException("the legacy source watermark moved backwards");
      if (stored != null && stored == user.watermark()) {
        advance(runKey, user.userId(), pageCompleted ? 1 : 0, 0, 0);
        return UserOutcome.UNCHANGED;
      }
      List<HistoricalExamRecord> previous = results.put(user.userId(), user.exams());
      watermarks.put(user.userId(), user.watermark());
      dataWrites++;
      advance(runKey, user.userId(), pageCompleted ? 1 : 0, 1, 0);
      return new UserOutcome(true, previous == null ? 0 : previous.size(), user.exams().size());
    }

    private void advance(String runKey, UUID after, int pages, int imported, int skipped) {
      Checkpoint c = checkpoints.get(runKey);
      checkpoints.put(
          runKey,
          c == null
              ? new Checkpoint(after, pages, imported, skipped)
              : new Checkpoint(after, c.pages() + pages, c.imported() + imported, c.skippedIneligible() + skipped));
    }
  }
}
