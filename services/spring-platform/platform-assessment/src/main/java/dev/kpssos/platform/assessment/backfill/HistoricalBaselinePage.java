package dev.kpssos.platform.assessment.backfill;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * One keyset page of {@code assessment.get-historical-results-baseline} v1 (WAVE9_EXECUTION_BRIEF §2 T8, §4 W9-C):
 * {@code users} strictly ascending by {@code userId} (PostgreSQL uuid order = lowercase canonical string order), at most
 * {@link #MAX_USERS}; {@code nextAfterUserId} is the last user of a full page, or {@code null} when the sequence ends.
 */
public record HistoricalBaselinePage(List<User> users, UUID nextAfterUserId) {

  /** The contract's page-size ceiling ({@code limit=1..20}). */
  public static final int MAX_USERS = 20;

  public HistoricalBaselinePage {
    users = List.copyOf(Objects.requireNonNull(users, "users"));
    if (users.size() > MAX_USERS) throw new IllegalArgumentException("a baseline page holds at most " + MAX_USERS + " users");
    String previous = null;
    for (User u : users) {
      String current = u.userId().toString();
      if (previous != null && current.compareTo(previous) <= 0) {
        throw new IllegalArgumentException("users must be strictly ascending");
      }
      previous = current;
    }
    if (nextAfterUserId != null && (users.isEmpty() || !nextAfterUserId.equals(users.get(users.size() - 1).userId()))) {
      throw new IllegalArgumentException("nextAfterUserId must be the last user of the page");
    }
  }

  /**
   * One user of the baseline user set ({@code exams.user_id ∪ exams_stream.user_id}, T8) with their FULL exam set,
   * possibly empty (every exam deleted), at {@code watermark} = {@code exams_stream.last_sequence} (0 without a row).
   */
  public record User(UUID userId, long watermark, List<HistoricalExamRecord> exams) {
    public User {
      Objects.requireNonNull(userId, "userId");
      if (watermark < 0) throw new IllegalArgumentException("watermark must not be negative");
      exams = List.copyOf(Objects.requireNonNull(exams, "exams"));
      Set<UUID> ids = new HashSet<>();
      for (HistoricalExamRecord exam : exams) {
        if (!exam.userId().equals(userId)) throw new IllegalArgumentException("an exam belongs to another user");
        if (!ids.add(exam.id())) throw new IllegalArgumentException("an exam appears twice for one user");
      }
    }
  }
}
