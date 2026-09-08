package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.zaxxer.hikari.HikariDataSource;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * §M9.6 migration network boundedness (R5 / R8) — the auto-configured RUNTIME Hikari pool,
 * which also backs the {@code run-on-startup=false} verify-at-head fallback path, carries
 * explicit finite pgjdbc {@code connectTimeout} / {@code socketTimeout} driver properties.
 * Without them a request-path or verify-at-head socket read could block forever
 * (pgjdbc default {@code socketTimeout} = 0).
 */
class RuntimeDataSourceNetworkBoundsIT extends AbstractAppIT {

  @Autowired DataSource dataSource;

  @Test
  void theRuntimePoolHasExplicitFinitePgjdbcNetworkReadBounds() {
    assertThat(dataSource).isInstanceOf(HikariDataSource.class);
    HikariDataSource hikari = (HikariDataSource) dataSource;

    String connectTimeout = hikari.getDataSourceProperties().getProperty("connectTimeout");
    String socketTimeout = hikari.getDataSourceProperties().getProperty("socketTimeout");

    assertThat(connectTimeout).as("pgjdbc connectTimeout must be set").isNotNull();
    assertThat(socketTimeout).as("pgjdbc socketTimeout must be set").isNotNull();
    assertThat(Integer.parseInt(connectTimeout)).isGreaterThan(0);
    assertThat(Integer.parseInt(socketTimeout)).isGreaterThan(0);
  }
}
