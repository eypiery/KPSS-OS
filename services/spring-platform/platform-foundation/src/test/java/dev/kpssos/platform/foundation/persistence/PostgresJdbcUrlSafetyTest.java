package dev.kpssos.platform.foundation.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * §M9.6 JDBC-URL timeout-precedence — the foundation-owned finite {@code connectTimeout} /
 * {@code socketTimeout} must be authoritative; a JDBC URL query property cannot override
 * them. Tokenisation mirrors pgjdbc's {@code Driver.parseURL}.
 */
class PostgresJdbcUrlSafetyTest {

  private static final String OK_BASE = "jdbc:postgresql://db.local:5432/kpss_platform";

  private void check(String url) {
    PostgresJdbcUrlSafety.requireNoReservedTimeoutProperties(url, "test-source", "the platform config");
  }

  // ---- rejected: the exact Codex attack and its variants ----------------------

  @ParameterizedTest
  @ValueSource(
      strings = {
        OK_BASE + "?socketTimeout=0",
        OK_BASE + "?connectTimeout=0",
        OK_BASE + "?socketTimeout=999999",
        OK_BASE + "?connectTimeout=999999",
        OK_BASE + "?foo=1&socketTimeout=0",
        OK_BASE + "?socketTimeout=0&foo=1",
        OK_BASE + "?ApplicationName=x&connectTimeout=2&sslmode=disable",
        OK_BASE + "?socketTimeout=2&socketTimeout=0", // duplicate — later value would win in pgjdbc
        OK_BASE + "?socketTimeout=0&socketTimeout=2", // reverse duplicate
        OK_BASE + "?connectTimeout=2&connectTimeout=0",
        OK_BASE + "?socketTimeout", // bare, no value
        OK_BASE + "?SOCKETTIMEOUT=0", // case (defence in depth)
        OK_BASE + "?socketTimeout=0&connectTimeout=0", // both
        "jdbc:postgresql://db/kpss?socketTimeout=0", // no explicit port
        "JDBC:POSTGRESQL://db:5432/kpss?socketTimeout=0", // scheme case
      })
  void reservedTimeoutPropertyInTheUrlIsRejected(String url) {
    assertThatThrownBy(() -> check(url))
        .isInstanceOf(PlatformConfigurationException.class)
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void urlEncodedReservedPropertyNameIsRejected() {
    // %53 = 'S' -> "SocketTimeout"; %63 = 'c' -> "connectTimeout"
    assertThatThrownBy(() -> check(OK_BASE + "?%53ocketTimeout=0"))
        .isInstanceOf(PlatformConfigurationException.class);
    assertThatThrownBy(() -> check(OK_BASE + "?%63onnectTimeout=0"))
        .isInstanceOf(PlatformConfigurationException.class);
  }

  // ---- allowed: everything else ---------------------------------------------

  @ParameterizedTest
  @ValueSource(
      strings = {
        OK_BASE,
        OK_BASE + "?sslmode=disable",
        OK_BASE + "?ApplicationName=kpss-test",
        OK_BASE + "?currentSchema=platform&ApplicationName=kpss",
        OK_BASE + "?options=-c%20statement_timeout%3D5000",
        OK_BASE + "?prepareThreshold=0&tcpKeepAlive=true",
        "jdbc:postgresql://db:5432/kpss_platform",
        "jdbc:h2:mem:whatever?socketTimeout=0", // not PostgreSQL — not this check's concern
      })
  void anUnrelatedOrAbsentQueryPropertyIsAccepted(String url) {
    assertThatCode(() -> check(url)).doesNotThrowAnyException();
  }

  @Test
  void nullOrBlankUrlIsANoOp() {
    assertThatCode(() -> check(null)).doesNotThrowAnyException();
    assertThatCode(() -> check("")).doesNotThrowAnyException();
    assertThatCode(() -> check("   ")).doesNotThrowAnyException();
  }

  // ---- R10 — the error names the property + source but never the URL/credential ----

  @Test
  void theConfigurationErrorLeaksNoUrlUsernamePasswordOrQuery() {
    String hostile =
        "jdbc:postgresql://secret-host.internal:5432/prod_db?user=admin&password=hunter2&socketTimeout=0";
    assertThatThrownBy(
            () ->
                PostgresJdbcUrlSafety.requireNoReservedTimeoutProperties(
                    hostile, "KPSS_PLATFORM_MIGRATION_DB_URL", "kpss.platform.migration.socket-timeout"))
        .isInstanceOf(PlatformConfigurationException.class)
        .satisfies(
            e -> {
              String msg = e.getMessage();
              assertThat(msg).contains("socketTimeout");
              assertThat(msg).contains("KPSS_PLATFORM_MIGRATION_DB_URL");
              assertThat(msg).contains("kpss.platform.migration.socket-timeout");
              assertThat(msg).doesNotContain("secret-host.internal");
              assertThat(msg).doesNotContain("prod_db");
              assertThat(msg).doesNotContain("admin");
              assertThat(msg).doesNotContain("hunter2");
              assertThat(msg).doesNotContain("jdbc:postgresql://");
            });
  }

  @Test
  void reservedSetIsExactlyTheTwoFoundationOwnedTimeouts() {
    assertThat(PostgresJdbcUrlSafety.RESERVED_TIMEOUT_PROPERTIES)
        .containsExactlyInAnyOrder("connectTimeout", "socketTimeout");
  }
}
