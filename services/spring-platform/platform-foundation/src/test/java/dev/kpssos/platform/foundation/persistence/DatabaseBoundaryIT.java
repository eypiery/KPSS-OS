package dev.kpssos.platform.foundation.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Proves the future M28 boundary convention on REAL PostgreSQL 17 with SYNTHETIC context
 * schemas / roles only — no fake business tables. Also proves runtime privilege is separate
 * from migration privilege: a plain runtime role cannot run DDL.
 */
class DatabaseBoundaryIT {

  private static final String A_SCHEMA = "ctx_a";
  private static final String B_SCHEMA = "ctx_b";
  private static final String A_ROLE = "ctx_a_role";
  private static final String B_ROLE = "ctx_b_role";
  private static final String A_RUNTIME_ROLE = "ctx_a_runtime";
  private static final String PW = "ctx_pw_synthetic";

  @BeforeEach
  void provision() {
    cleanup();
    // Two independent contexts: own schema + own role. NO grants on the sibling schema.
    for (String[] ctx : new String[][] {{A_SCHEMA, A_ROLE}, {B_SCHEMA, B_ROLE}}) {
      PostgresSupport.execAdmin("CREATE ROLE " + ctx[1] + " LOGIN PASSWORD '" + PW + "'");
      PostgresSupport.execAdmin("CREATE SCHEMA " + ctx[0] + " AUTHORIZATION " + ctx[1]);
      PostgresSupport.execAdmin("GRANT USAGE, CREATE ON SCHEMA " + ctx[0] + " TO " + ctx[1]);
    }
    // Each context owns a table in its own schema.
    PostgresSupport.execAdmin("CREATE TABLE " + A_SCHEMA + ".thing (id int primary key, v text)");
    PostgresSupport.execAdmin("CREATE TABLE " + B_SCHEMA + ".thing (id int primary key, v text)");
    PostgresSupport.execAdmin("ALTER TABLE " + A_SCHEMA + ".thing OWNER TO " + A_ROLE);
    PostgresSupport.execAdmin("ALTER TABLE " + B_SCHEMA + ".thing OWNER TO " + B_ROLE);

    // A separate RUNTIME role for context A: DML on its table, but NO CREATE on the schema.
    PostgresSupport.execAdmin("CREATE ROLE " + A_RUNTIME_ROLE + " LOGIN PASSWORD '" + PW + "'");
    PostgresSupport.execAdmin("GRANT USAGE ON SCHEMA " + A_SCHEMA + " TO " + A_RUNTIME_ROLE);
    PostgresSupport.execAdmin(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON " + A_SCHEMA + ".thing TO " + A_RUNTIME_ROLE);
  }

  @AfterEach
  void cleanup() {
    for (String schema : new String[] {A_SCHEMA, B_SCHEMA}) {
      PostgresSupport.execIgnore("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    }
    for (String role : new String[] {A_ROLE, B_ROLE, A_RUNTIME_ROLE}) {
      PostgresSupport.execIgnore("DROP OWNED BY " + role);
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role);
    }
  }

  private ContextBoundDataSource ctx(String name, String schema, String role) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(name, PostgresSupport.adminJdbcUrl(), schema, role, PW, 2));
  }

  @Test
  void eachContextCanUseItsOwnSchema() {
    try (ContextBoundDataSource a = ctx("a", A_SCHEMA, A_ROLE);
        ContextBoundDataSource b = ctx("b", B_SCHEMA, B_ROLE)) {
      a.jdbc().sql("INSERT INTO thing (id, v) VALUES (1, 'a-owned')").update();
      b.jdbc().sql("INSERT INTO thing (id, v) VALUES (1, 'b-owned')").update();
      assertThat(a.jdbc().sql("SELECT v FROM thing WHERE id = 1").query(String.class).single()).isEqualTo("a-owned");
      assertThat(b.jdbc().sql("SELECT v FROM thing WHERE id = 1").query(String.class).single()).isEqualTo("b-owned");
    }
  }

  @Test
  void contextACannotTouchContextBSchema() {
    try (ContextBoundDataSource a = ctx("a", A_SCHEMA, A_ROLE)) {
      assertThatThrownBy(() -> a.jdbc().sql("SELECT * FROM ctx_b.thing").query().listOfRows())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> a.jdbc().sql("INSERT INTO ctx_b.thing (id, v) VALUES (9, 'x')").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> a.jdbc().sql("UPDATE ctx_b.thing SET v = 'x'").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> a.jdbc().sql("DELETE FROM ctx_b.thing").update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void contextBCannotTouchContextASchema() {
    try (ContextBoundDataSource b = ctx("b", B_SCHEMA, B_ROLE)) {
      assertThatThrownBy(() -> b.jdbc().sql("SELECT * FROM ctx_a.thing").query().listOfRows())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> b.jdbc().sql("INSERT INTO ctx_a.thing (id, v) VALUES (9, 'x')").update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void runtimeRoleHasDmlButNotDdl() {
    try (ContextBoundDataSource runtime = ctx("a-runtime", A_SCHEMA, A_RUNTIME_ROLE)) {
      runtime.jdbc().sql("INSERT INTO thing (id, v) VALUES (5, 'runtime-dml-ok')").update();
      assertThat(runtime.jdbc().sql("SELECT count(*)::int FROM thing").query(Integer.class).single()).isEqualTo(1);

      // A runtime role must not be able to run migration-style DDL.
      assertThatThrownBy(() -> runtime.jdbc().sql("CREATE TABLE sneaky (id int)").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> runtime.jdbc().sql("ALTER TABLE thing ADD COLUMN sneaky text").update())
          .hasStackTraceContaining("must be owner");
    }
  }
}
