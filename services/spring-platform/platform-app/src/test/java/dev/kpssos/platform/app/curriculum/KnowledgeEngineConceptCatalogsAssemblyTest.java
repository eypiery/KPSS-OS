package dev.kpssos.platform.app.curriculum;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import java.io.PrintWriter;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.logging.Logger;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

/**
 * W7-H — {@link KnowledgeEngineConceptCatalogsAssembly} (WAVE7_EXECUTION_BRIEF §2 T12 (b)): builds the KE-backed catalog
 * factory from a DataSource without Spring, opens no connection while building or handing out a view, and a view asks the
 * Knowledge Engine read model only when a verdict is requested.
 */
class KnowledgeEngineConceptCatalogsAssemblyTest {

  /** Counts connection attempts and refuses every one (no database in a unit test). */
  private static final class CountingDataSource implements DataSource {
    final AtomicInteger attempts = new AtomicInteger();

    @Override
    public Connection getConnection() throws SQLException {
      attempts.incrementAndGet();
      throw new SQLException("no database in a unit test");
    }

    @Override
    public Connection getConnection(String u, String p) throws SQLException {
      return getConnection();
    }

    @Override
    public PrintWriter getLogWriter() {
      return null;
    }

    @Override
    public void setLogWriter(PrintWriter out) {}

    @Override
    public void setLoginTimeout(int seconds) {}

    @Override
    public int getLoginTimeout() {
      return 0;
    }

    @Override
    public Logger getParentLogger() {
      return Logger.getGlobal();
    }

    @Override
    public <T> T unwrap(Class<T> iface) {
      throw new UnsupportedOperationException();
    }

    @Override
    public boolean isWrapperFor(Class<?> iface) {
      return false;
    }
  }

  @Test
  void the_factory_builds_lazily_and_hands_out_a_fresh_spring_ke_shadow_view_each_time() {
    CountingDataSource ds = new CountingDataSource();
    KnowledgeEngineConceptCatalogs catalogs = KnowledgeEngineConceptCatalogsAssembly.forDataSource(ds);
    SpringKeShadowConceptCatalog a = catalogs.newCatalog();
    SpringKeShadowConceptCatalog b = catalogs.newCatalog();
    assertThat(a).isNotSameAs(b);
    assertThat(a.catalogLabel()).isEqualTo(SpringKeShadowConceptCatalog.LABEL);
    assertThat(ds.attempts.get()).as("building and handing out views opens no connection").isZero();

    assertThatThrownBy(() -> a.prefetch(List.of(UUID.fromString("00000000-0000-4000-8000-0000007cc001")))).isInstanceOf(RuntimeException.class);
    assertThat(ds.attempts.get()).as("a verdict request reaches the KE read model").isPositive();
  }

  @Test
  void a_missing_datasource_is_refused() {
    assertThatThrownBy(() -> KnowledgeEngineConceptCatalogsAssembly.forDataSource(null)).isInstanceOf(NullPointerException.class);
  }
}
