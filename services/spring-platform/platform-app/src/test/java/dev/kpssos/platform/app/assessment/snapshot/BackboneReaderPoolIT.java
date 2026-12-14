package dev.kpssos.platform.app.assessment.snapshot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.assessment.pinning.PinningBackboneReader;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * W9-S — the pinning reader pool's startup guard is fail closed in BOTH directions against a real backbone database: the
 * narrow role (SELECT on {@code platform_event_backbone} only, granted as {@code KeShadowHarness} does) passes and reads
 * through {@link PinningBackboneReader}; a role that may also INSERT, a role without SELECT, and a superuser are refused.
 */
class BackboneReaderPoolIT {

  private static final String DB = "w9s_reader_guard_" + Long.toHexString(System.nanoTime());
  private static final String READER = "kpss_w9s_guard_reader";
  private static final String WRITER = "kpss_w9s_guard_writer";
  private static final String BLIND = "kpss_w9s_guard_blind";
  private static final String PW = "syn_w9s_guard_pw"; // synthetic — never a real secret
  private static String url;

  @BeforeAll
  static void provision() {
    for (String role : new String[] {READER, WRITER, BLIND}) {
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role);
      PostgresSupport.execAdmin("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
    }
    url = PostgresSupport.createDatabase(DB);
    try (HikariDataSource admin = PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())) {
      new PostgresEventBackbone(admin, PinningItStack.JSON);
    }
    for (String role : new String[] {READER, WRITER, BLIND}) {
      PostgresSupport.execAdminOn(url, "GRANT CONNECT ON DATABASE " + DB + " TO " + role);
      PostgresSupport.execAdminOn(url, "GRANT USAGE ON SCHEMA public TO " + role);
    }
    PostgresSupport.execAdminOn(url, "GRANT SELECT ON platform_event_backbone TO " + READER);
    PostgresSupport.execAdminOn(url, "GRANT SELECT, INSERT ON platform_event_backbone TO " + WRITER);
  }

  @AfterAll
  static void drop() {
    PostgresSupport.dropDatabaseIfExists(DB);
    for (String role : new String[] {READER, WRITER, BLIND}) {
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role);
    }
  }

  private static BackboneReaderSettings as(String user, String password) {
    return new BackboneReaderSettings(url, user, password);
  }

  @Test
  void theNarrowReaderPassesAndReads() {
    try (HikariDataSource pool = BackboneReaderPool.open(as(READER, PW), 5, 10)) {
      assertThat(pool.getPoolName()).isEqualTo(BackboneReaderPool.POOL_NAME);
      assertThat(pool.isReadOnly()).isTrue();
      assertThat(new PinningBackboneReader(pool).poll(0, 10)).isEmpty();
    }
  }

  @Test
  void aReaderThatMayWriteIsRefused() {
    assertThatThrownBy(() -> BackboneReaderPool.open(as(WRITER, PW), 5, 10))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("can only SELECT platform_event_backbone");
  }

  @Test
  void aReaderThatCannotReadIsRefused() {
    assertThatThrownBy(() -> BackboneReaderPool.open(as(BLIND, PW), 5, 10)).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void aSuperuserIsRefused() {
    assertThatThrownBy(() -> BackboneReaderPool.open(as(PostgresSupport.adminUser(), PostgresSupport.adminPassword()), 5, 10))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void infiniteTimeoutsAreRefusedBeforeAnyConnection() {
    assertThatThrownBy(() -> BackboneReaderPool.open(as(READER, PW), 0, 10)).isInstanceOf(IllegalArgumentException.class);
  }
}
