package dev.kpssos.platform.account.events;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * Plain composition of the Account Lifecycle {@code account.*} event relay: the UNCHANGED
 * foundation {@link OutboxRelay} over {@link AccountEventOutboxStore}, with the source
 * transaction on the context's OWN runtime datasource (the relay runs in the runtime that owns
 * the source database, §M9.3).
 *
 * <p><b>Composition-absent.</b> Nothing registers this relay as a Spring bean and nothing runs it
 * on a schedule: Account Lifecycle remains {@code LEGACY_AUTHORITY}, and the status events stay
 * a LOCAL, non-authoritative signal until a deployed relay is separately authorized. A caller
 * (today: the integration tests) drives {@link OutboxRelay#drainOnce} explicitly.
 */
public final class AccountEventRelays {

  private AccountEventRelays() {}

  public static OutboxRelay create(
      ContextBoundDataSource accountRuntime,
      EventBackbone backbone,
      ObjectMapper objectMapper,
      FoundationProperties.Outbox config) {
    return new OutboxRelay(
        new AccountEventOutboxStore(accountRuntime.jdbc(), objectMapper),
        backbone,
        new DataSourceTransactionManager(accountRuntime.dataSource()),
        config);
  }

  public static OutboxRelay create(ContextBoundDataSource accountRuntime, EventBackbone backbone, ObjectMapper objectMapper) {
    return create(accountRuntime, backbone, objectMapper, FoundationProperties.Outbox.defaults());
  }
}
