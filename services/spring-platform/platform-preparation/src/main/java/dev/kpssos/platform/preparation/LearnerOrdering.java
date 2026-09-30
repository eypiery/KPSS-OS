package dev.kpssos.platform.preparation;

import java.util.UUID;

/**
 * The single canonical ordering of learner ids used by the source paging contract and the
 * checkpoint cursor.
 *
 * <p>It compares the canonical lowercase hyphenated text, which is EXACTLY PostgreSQL's
 * {@code uuid} ordering (byte-wise, big-endian). {@link UUID#compareTo(UUID)} is NOT usable here:
 * it compares the two halves as SIGNED longs, so a UUID whose first byte is {@code >= 0x80}
 * sorts before one whose first byte is {@code < 0x80}. A future SQL-backed source using {@code
 * ORDER BY user_id} would then disagree with the cursor and silently skip or repeat learners.
 */
public final class LearnerOrdering {

  private LearnerOrdering() {}

  public static int compare(UUID a, UUID b) {
    return a.toString().compareTo(b.toString());
  }
}
