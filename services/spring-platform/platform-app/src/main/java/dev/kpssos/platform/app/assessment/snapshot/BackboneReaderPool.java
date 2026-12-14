package dev.kpssos.platform.app.assessment.snapshot;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.util.Objects;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Builds and guards the DEDICATED read-only backbone pool of Assessment pinning (WAVE9_EXECUTION_BRIEF §2.1 T5, §4 W9-S):
 * its own {@link HikariDataSource} (pool {@value #POOL_NAME}, read-only connections, bounded pgjdbc network timeouts),
 * never the runtime pool, the foundation backbone writer pool or an Assessment pool.
 *
 * <p>The startup guard is fail closed in BOTH directions, against the operator-provisioned role: it must be able to
 * {@code SELECT} {@code platform_event_backbone}, and it must NOT be able to {@code INSERT}, {@code UPDATE}, {@code
 * DELETE} or {@code TRUNCATE} it, and must not be a superuser. Any other answer refuses startup (the pool is closed).
 */
public final class BackboneReaderPool {

  public static final String POOL_NAME = "kpss-assessment-pinning-backbone-reader";

  private BackboneReaderPool() {}

  /** A new, guarded pool; the caller owns (closes) it. */
  public static HikariDataSource open(BackboneReaderSettings settings, int connectTimeoutSeconds, int socketTimeoutSeconds) {
    Objects.requireNonNull(settings, "settings");
    if (connectTimeoutSeconds < 1 || socketTimeoutSeconds < 1) {
      throw new IllegalArgumentException("the backbone reader pool needs finite, positive network timeouts");
    }
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(settings.jdbcUrl());
    config.setUsername(settings.username());
    config.setPassword(settings.password());
    config.setPoolName(POOL_NAME);
    config.setMaximumPoolSize(2);
    config.setMinimumIdle(0);
    config.setConnectionTimeout(5_000);
    config.setReadOnly(true);
    config.addDataSourceProperty("connectTimeout", String.valueOf(connectTimeoutSeconds));
    config.addDataSourceProperty("socketTimeout", String.valueOf(socketTimeoutSeconds));
    HikariDataSource pool = new HikariDataSource(config);
    try {
      guard(pool);
      return pool;
    } catch (RuntimeException | Error refused) {
      pool.close();
      throw refused;
    }
  }

  /** The exact-boundary check of the reader role (read-only on the backbone table, nothing more). */
  static void guard(HikariDataSource pool) {
    JdbcClient jdbc = JdbcClient.create(pool);
    Boolean ok =
        jdbc.sql(
                "SELECT to_regclass('platform_event_backbone') IS NOT NULL"
                    + " AND has_table_privilege(current_user, 'platform_event_backbone', 'SELECT')"
                    + " AND NOT has_table_privilege(current_user, 'platform_event_backbone', 'INSERT')"
                    + " AND NOT has_table_privilege(current_user, 'platform_event_backbone', 'UPDATE')"
                    + " AND NOT has_table_privilege(current_user, 'platform_event_backbone', 'DELETE')"
                    + " AND NOT has_table_privilege(current_user, 'platform_event_backbone', 'TRUNCATE')"
                    + " AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)")
            .query(Boolean.class)
            .single();
    if (!Boolean.TRUE.equals(ok)) {
      throw new IllegalStateException(
          BackboneReaderSettings.PREFIX
              + " must authenticate as a role that can only SELECT platform_event_backbone: the pinning consumer refuses to start");
    }
  }
}
