package dev.kpssos.platform.assessment.persistence;

import dev.kpssos.platform.assessment.application.AttemptStores.Transactions;
import java.util.Objects;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W9-E — one local transaction on the runtime pool ({@code PROPAGATION_REQUIRED}, the database default isolation READ
 * COMMITTED). The attempt row lock ({@code SELECT … FOR UPDATE}) serializes the answers and submits of one attempt; a
 * waiting submit re-reads the row after the lock and finds it SUBMITTED.
 */
public final class JdbcTransactions implements Transactions {

  private final TransactionTemplate template;

  public JdbcTransactions(DataSource runtime) {
    this.template = new TransactionTemplate(new DataSourceTransactionManager(Objects.requireNonNull(runtime, "runtime")));
  }

  @Override
  public <T> T inTransaction(Supplier<T> work) {
    Objects.requireNonNull(work, "work");
    return template.execute(status -> work.get());
  }
}
