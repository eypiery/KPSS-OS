package dev.kpssos.platform.account.shadow;

import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountRegistrationShadowStore}, bound to the Account
 * Lifecycle context's OWN runtime {@code ContextBoundDataSource} (search_path pinned to
 * {@code account_lifecycle}, the accepted normal runtime role — NOT the W2-C backfill role).
 *
 * <p>The runtime role has NO raw DML on {@code account_standing} / {@code account_standing_transition}
 * / {@code account_registration_receipt} — every effect goes through the sanctioned
 * {@code SECURITY DEFINER} function {@code account_lifecycle.consume_account_registration}
 * (V006), which reuses the W2-B {@code bootstrap_active_standing} primitive and writes the
 * receipt in the SAME local transaction. Explicit SQL only ({@link JdbcClient}); no JPA.
 */
public final class PostgresAccountRegistrationShadowStore implements AccountRegistrationShadowStore {

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresAccountRegistrationShadowStore(DataSource accountRuntimeDataSource) {
    this.jdbc = JdbcClient.create(accountRuntimeDataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(accountRuntimeDataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public ShadowConsumeOutcome consume(ShadowConsumerName consumer, UUID eventId, UUID userId, String reason) {
    String wire =
        tx.execute(
            status ->
                jdbc.sql(
                        "SELECT account_lifecycle.consume_account_registration(?, ?::uuid, ?::uuid, ?)")
                    .params(consumer.value(), eventId.toString(), userId.toString(), reason)
                    .query(String.class)
                    .single());
    return ShadowConsumeOutcome.fromWire(wire);
  }

  @Override
  public boolean hasReceipt(ShadowConsumerName consumer, UUID eventId) {
    return jdbc
            .sql(
                "SELECT count(*)::bigint FROM account_lifecycle.account_registration_receipt"
                    + " WHERE consumer_name = ? AND event_id = ?::uuid")
            .params(consumer.value(), eventId.toString())
            .query(Long.class)
            .single()
        > 0;
  }

  @Override
  public long receiptCount(ShadowConsumerName consumer) {
    return jdbc
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_registration_receipt WHERE consumer_name = ?")
        .param(consumer.value())
        .query(Long.class)
        .single();
  }
}
