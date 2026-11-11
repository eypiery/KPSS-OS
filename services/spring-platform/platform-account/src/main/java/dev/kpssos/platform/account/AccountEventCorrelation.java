package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.http.RequestContextHolder;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Hands the inbound request's correlation id to the V013 event-producing primitives
 * ({@code apply_standing_transition} / {@code request_account_deletion}) as the
 * TRANSACTION-LOCAL setting {@code kpss.account_correlation_id} ({@code set_config(..., true)} —
 * it can never leak through the pool to another transaction).
 *
 * <p>Only a strict contract {@code LineageId} ({@code ^[A-Za-z0-9_-]+$}, 1..64) is ever bound;
 * anything else is dropped and the database falls back to the event's own id (a genuine root).
 * The database re-validates the value — it is data, never an object name.
 */
public final class AccountEventCorrelation {

  /** {@code contracts/schema/shared/scalars.v1.json#/$defs/LineageId} (pattern + bounds). */
  static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  private AccountEventCorrelation() {}

  /** The current request's strict correlation id, if any. */
  public static Optional<String> current() {
    return RequestContextHolder.current()
        .map(context -> context.lineage() == null ? null : context.lineage().correlationId())
        .filter(value -> value != null && LINEAGE_ID.matcher(value).matches());
  }

  /** Must be called INSIDE the transaction that invokes the event-producing primitive. */
  public static void bindToCurrentTransaction(JdbcClient jdbc) {
    current()
        .ifPresent(
            correlationId ->
                jdbc.sql("SELECT set_config('kpss.account_correlation_id', ?, true)")
                    .param(correlationId)
                    .query(String.class)
                    .single());
  }
}
