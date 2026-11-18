package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.shadow.LearningShadowReceiptReader;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-K — the one Spring-side read the applied-sequence gap-free check (C36) needs and {@code LearningParityReadStore}
 * does not expose yet: the {@code learning_shadow_receipt.stream_position}s of one learner's cursor. READ-ONLY. The
 * reconciler sees only this port.
 *
 * <p>Interface gap reported to the lead (WAVE7_EXECUTION_BRIEF §2 T3 R2 hand-off): the read belongs in {@code
 * LearningParityReadStore}, whose R2 editor is W7-E. Until it moves there, {@link #overLearningRuntime} implements it
 * WITHOUT any SQL of W7-K's: it delegates to W7-F's {@link LearningShadowReceiptReader} (which also refuses any
 * DataSource that is not the Learning context's).
 */
public interface ShadowReceiptReads {

  /**
   * The receipt positions of the learner's stream in {@code (afterExclusive, upToInclusive]}, ascending. V019 keeps
   * {@code (consumer_name, stream_key, stream_position)} unique, so a position is receipted at most once.
   */
  List<Long> receiptPositions(String consumerName, UUID userId, long afterExclusive, long upToInclusive);

  /**
   * The receipt reads over the Learning runtime pool, through W7-F's {@link LearningShadowReceiptReader#atPosition}: one
   * point read per position of the range (the gap-free check covers exactly {@code base_watermark + 1 …
   * applied_sequence}).
   */
  static ShadowReceiptReads overLearningRuntime(ContextBoundDataSource learningRuntime) {
    LearningShadowReceiptReader reader = new LearningShadowReceiptReader(Objects.requireNonNull(learningRuntime, "learningRuntime"));
    return (consumerName, userId, afterExclusive, upToInclusive) -> {
      List<Long> positions = new ArrayList<>();
      for (long p = afterExclusive + 1; p <= upToInclusive; p++) {
        long position = p;
        reader.atPosition(consumerName, userId, position).ifPresent(r -> {
          if (r.streamPosition() != position) {
            throw new IllegalStateException("the receipt reader answered another position than the one asked");
          }
          positions.add(r.streamPosition());
        });
      }
      return positions;
    };
  }
}
