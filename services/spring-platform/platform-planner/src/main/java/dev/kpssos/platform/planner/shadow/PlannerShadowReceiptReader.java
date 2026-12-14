package dev.kpssos.platform.planner.shadow;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.PlannerModule;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-F — the shadow consumer's READ of its own receipts ({@code planner.planner_shadow_receipt}, V020 §7): the duplicate
 * / replay-conflict decision needs the receipted event id and payload digest of a position at or below the applied
 * sequence (WAVE8_EXECUTION_BRIEF §4 W8-F "a duplicate → one receipt"). SELECT only: the runtime role holds SELECT on
 * the shadow tables and writes them exclusively through the {@code PlannerShadowCursorStore} SECURITY DEFINER functions.
 * Runs inside the caller's transaction (it uses the same runtime pool the consumer's {@code TransactionTemplate} binds).
 */
public final class PlannerShadowReceiptReader {

  /** One receipt: the event id and payload digest receipted at a stream position. */
  public record Receipt(long streamPosition, UUID eventId, String payloadDigest) {
    public Receipt {
      Objects.requireNonNull(eventId, "eventId");
      Objects.requireNonNull(payloadDigest, "payloadDigest");
    }
  }

  private final JdbcClient jdbc;

  public PlannerShadowReceiptReader(ContextBoundDataSource runtime) {
    Objects.requireNonNull(runtime, "runtime");
    if (!PlannerModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the receipt reader runs only on the " + PlannerModule.CONTEXT_NAME + " DataSource");
    }
    this.jdbc = JdbcClient.create(runtime.dataSource());
  }

  /** The receipt at {@code streamPosition} of the learner's stream, if any. */
  public Optional<Receipt> atPosition(String consumerName, UUID userId, long streamPosition) {
    return jdbc.sql(
            "SELECT stream_position, event_id, payload_digest FROM planner.planner_shadow_receipt"
                + " WHERE consumer_name = ? AND stream_key = ? AND stream_position = ?")
        .params(consumerName, userId.toString(), streamPosition)
        .query((rs, n) -> new Receipt(rs.getLong(1), rs.getObject(2, UUID.class), rs.getString(3)))
        .optional();
  }

  /** The receipt of {@code eventId} for this consumer, if any (whatever learner or position it was receipted under). */
  public Optional<Receipt> byEventId(String consumerName, UUID eventId) {
    return jdbc.sql(
            "SELECT stream_position, event_id, payload_digest FROM planner.planner_shadow_receipt"
                + " WHERE consumer_name = ? AND event_id = ?")
        .params(consumerName, eventId)
        .query((rs, n) -> new Receipt(rs.getLong(1), rs.getObject(2, UUID.class), rs.getString(3)))
        .optional();
  }
}
