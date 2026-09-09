package dev.kpssos.platform.foundation.persistence;

import com.zaxxer.hikari.HikariDataSource;
import javax.sql.DataSource;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DelegatingDataSource;

/**
 * Fails startup closed if the auto-configured RUNTIME {@link DataSource}'s JDBC URL carries
 * a reserved pgjdbc timeout property (§M9.6 JDBC-URL timeout-precedence remediation).
 *
 * <p>The runtime pool backs the request path AND the {@code run-on-startup=false}
 * {@code verifyAtHead()} fallback, so a {@code ...?socketTimeout=0} on
 * {@code spring.datasource.url} could otherwise let a physical read block forever. The
 * check runs in a {@link BeanPostProcessor} — the fully-built (still lazy, not yet
 * connected) {@code HikariDataSource} is inspected <b>before its initialisation</b>, i.e.
 * before any pool connection, migration or request. The dedicated migration URL is guarded
 * separately in {@code MigrationConfig} (its pool is not a bean).
 */
@Configuration(proxyBeanMethods = false)
public class DataSourceUrlSafetyConfig {

  @Bean
  static BeanPostProcessor runtimeDataSourceUrlSafetyPostProcessor() {
    return new BeanPostProcessor() {
      @Override
      public Object postProcessBeforeInitialization(Object bean, String beanName) {
        if (bean instanceof DataSource dataSource && isRuntimePool(beanName)) {
          PostgresJdbcUrlSafety.requireNoReservedTimeoutProperties(
              jdbcUrlOf(dataSource),
              "spring.datasource.url (env KPSS_PLATFORM_DB_URL)",
              "spring.datasource.hikari.data-source-properties.connectTimeout /"
                  + " .socketTimeout (env KPSS_PLATFORM_DB_CONNECT_TIMEOUT_SECONDS /"
                  + " KPSS_PLATFORM_DB_SOCKET_TIMEOUT_SECONDS)");
        }
        return bean;
      }
    };
  }

  private static boolean isRuntimePool(String beanName) {
    return "dataSource".equals(beanName) || "runtimeDataSource".equals(beanName);
  }

  private static String jdbcUrlOf(DataSource dataSource) {
    DataSource target = dataSource;
    while (target instanceof DelegatingDataSource delegating && delegating.getTargetDataSource() != null) {
      target = delegating.getTargetDataSource();
    }
    if (target instanceof HikariDataSource hikari) {
      return hikari.getJdbcUrl();
    }
    if (target instanceof org.springframework.jdbc.datasource.AbstractDriverBasedDataSource driverBased) {
      return driverBased.getUrl();
    }
    return null; // an unrecognised DataSource type — nothing to validate here
  }
}
