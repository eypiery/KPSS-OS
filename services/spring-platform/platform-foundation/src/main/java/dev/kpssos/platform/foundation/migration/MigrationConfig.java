package dev.kpssos.platform.foundation.migration;

import dev.kpssos.platform.foundation.FoundationProperties;
import javax.sql.DataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires the migration runner.
 *
 * <p>Migration privilege is kept conceptually separate from runtime privilege (§M9.6
 * "RUNTIME VS MIGRATION CREDENTIAL"): the runner is the ONLY code path that issues DDL,
 * and a real deployment points it (via a migration profile / a distinct
 * {@code spring.datasource} binding) at a schema-owner role while request-path code uses a
 * plain application role through {@code RuntimeDatabase}. The separation is proven
 * mechanically by {@code DatabaseBoundaryIT} (a runtime role is refused {@code CREATE} /
 * {@code ALTER}). In local development both resolve to the same {@link DataSource}.
 */
@Configuration(proxyBeanMethods = false)
public class MigrationConfig {

  @Bean
  public PlatformMigrationRunner platformMigrationRunner(
      DataSource dataSource, FoundationProperties properties) {
    return new PlatformMigrationRunner(dataSource, properties.migration());
  }
}
