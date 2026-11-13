package dev.kpssos.platform.knowledgeengine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the import-only backfill identity's exact-boundary gate (WAVE5_EXECUTION_BRIEF §7 W5-8 (b)). The
 * real committed migrations (V001 -> head, V016 and V018 included) provision {@code kpss_knowledge_engine_backfill};
 * {@link KnowledgeEngineBackfillPrivilegeGuard} must accept exactly that boundary and fail closed for any single drift
 * in either direction. Each drift pair is {drift, its exact inverse}: applied, the guard refuses; reverted, it passes.
 */
class KnowledgeEngineBackfillPrivilegeGuardIT {

  private static final String RT = KnowledgeEngineProvisioning.RUNTIME_ROLE;
  private static final String BF = KnowledgeEngineProvisioning.BACKFILL_ROLE;

  @Test
  void theGuardAcceptsExactlyTheCanonicalBackfillBoundary() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      assertThatCode(() -> new KnowledgeEngineBackfillPrivilegeGuard(backfill, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
    }
  }

  @Test
  void theGuardRejectsTheRuntimeIdentityBecauseItIsNotTheBackfillBoundary() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      assertThatThrownBy(() -> new KnowledgeEngineBackfillPrivilegeGuard(runtime, TestLoggers.noop()).enforce())
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("import-only boundary");
    }
  }

  @Test
  void theGuardFailsClosedForABackfillLoginWithNoGrantAtAll() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      // the roles were never provisioned by the migrations: create the backfill login with NO grant at all
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BF);
      PostgresSupport.execAdmin("CREATE ROLE " + BF + " LOGIN PASSWORD '" + KnowledgeEngineProvisioning.BACKFILL_PW + "'");
      try (ContextBoundDataSource backfill = p.newBackfillDataSource()) {
        assertThatThrownBy(() -> new KnowledgeEngineBackfillPrivilegeGuard(backfill, TestLoggers.noop()).enforce())
            .isInstanceOf(PlatformConfigurationException.class);
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BF);
      }
    }
  }

  @Test
  void theGuardFailsClosedForAnOverPrivilegedBackfillRole() {
    String[][] drifts = {
      {"GRANT UPDATE ON knowledge_engine.concept TO " + BF, "REVOKE UPDATE ON knowledge_engine.concept FROM " + BF},
      {"GRANT UPDATE (canonical_name) ON knowledge_engine.concept TO " + BF, "REVOKE UPDATE (canonical_name) ON knowledge_engine.concept FROM " + BF},
      {"GRANT UPDATE (content_hash) ON knowledge_engine.content_version TO " + BF, "REVOKE UPDATE (content_hash) ON knowledge_engine.content_version FROM " + BF},
      {"GRANT DELETE ON knowledge_engine.edge TO " + BF, "REVOKE DELETE ON knowledge_engine.edge FROM " + BF},
      {"GRANT DELETE ON knowledge_engine.backfill_checkpoint TO " + BF, "REVOKE DELETE ON knowledge_engine.backfill_checkpoint FROM " + BF},
      {"GRANT TRUNCATE ON knowledge_engine.stale_dependency_queue TO " + BF, "REVOKE TRUNCATE ON knowledge_engine.stale_dependency_queue FROM " + BF},
      {"GRANT REFERENCES ON knowledge_engine.concept TO " + BF, "REVOKE REFERENCES ON knowledge_engine.concept FROM " + BF},
      {"GRANT TRIGGER ON knowledge_engine.block_version TO " + BF, "REVOKE TRIGGER ON knowledge_engine.block_version FROM " + BF},
      {"GRANT SELECT ON knowledge_engine.platform_outbox TO " + BF, "REVOKE SELECT ON knowledge_engine.platform_outbox FROM " + BF},
      {"GRANT SELECT (event_id) ON knowledge_engine.platform_outbox TO " + BF, "REVOKE SELECT (event_id) ON knowledge_engine.platform_outbox FROM " + BF},
      {"GRANT UPDATE (processed_at) ON knowledge_engine.platform_outbox TO " + BF, "REVOKE UPDATE (processed_at) ON knowledge_engine.platform_outbox FROM " + BF},
      // the V018 shadow evidence and its SECURITY DEFINER write paths are never the backfill's
      {"GRANT SELECT ON knowledge_engine.knowledge_engine_apply_cursor TO " + BF, "REVOKE SELECT ON knowledge_engine.knowledge_engine_apply_cursor FROM " + BF},
      {"GRANT SELECT ON knowledge_engine.parity_incident TO " + BF, "REVOKE SELECT ON knowledge_engine.parity_incident FROM " + BF},
      {
        "GRANT EXECUTE ON FUNCTION knowledge_engine.shadow_open_cursor(text, text) TO " + BF,
        "REVOKE EXECUTE ON FUNCTION knowledge_engine.shadow_open_cursor(text, text) FROM " + BF
      },
      {"GRANT CREATE ON SCHEMA knowledge_engine TO " + BF, "REVOKE CREATE ON SCHEMA knowledge_engine FROM " + BF},
      // inheriting the runtime role's grants (column UPDATE, DELETE, shadow EXECUTE) is over-privilege too
      {"GRANT " + RT + " TO " + BF, "REVOKE " + RT + " FROM " + BF}
    };
    assertGuardFailsForEachDrift(drifts, "over-privilege");
  }

  @Test
  void theGuardFailsClosedForAnUnderPrivilegedBackfillRole() {
    String[][] drifts = {
      {"REVOKE INSERT ON knowledge_engine.concept FROM " + BF, "GRANT INSERT ON knowledge_engine.concept TO " + BF},
      {"REVOKE SELECT ON knowledge_engine.block_version FROM " + BF, "GRANT SELECT ON knowledge_engine.block_version TO " + BF},
      {"REVOKE INSERT ON knowledge_engine.content_version FROM " + BF, "GRANT INSERT ON knowledge_engine.content_version TO " + BF},
      {"REVOKE INSERT ON knowledge_engine.knowledge_engine_role_grant FROM " + BF, "GRANT INSERT ON knowledge_engine.knowledge_engine_role_grant TO " + BF},
      {"REVOKE UPDATE ON knowledge_engine.backfill_checkpoint FROM " + BF, "GRANT UPDATE ON knowledge_engine.backfill_checkpoint TO " + BF},
      {"REVOKE INSERT ON knowledge_engine.platform_outbox FROM " + BF, "GRANT INSERT ON knowledge_engine.platform_outbox TO " + BF},
      {"REVOKE USAGE ON SCHEMA knowledge_engine FROM " + BF, "GRANT USAGE ON SCHEMA knowledge_engine TO " + BF}
    };
    assertGuardFailsForEachDrift(drifts, "under-privilege");
  }

  private static void assertGuardFailsForEachDrift(String[][] drifts, String kind) {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      KnowledgeEngineBackfillPrivilegeGuard guard = new KnowledgeEngineBackfillPrivilegeGuard(backfill, TestLoggers.noop());
      assertThatCode(guard::enforce).as("the canonical boundary passes before any drift").doesNotThrowAnyException();
      for (String[] drift : drifts) {
        PostgresSupport.execAdminOn(p.adminUrl, drift[0]); // superuser: acts as the object owner, and may grant role membership
        assertThatThrownBy(guard::enforce).as("%s must fail closed: %s", kind, drift[0]).isInstanceOf(PlatformConfigurationException.class);
        PostgresSupport.execAdminOn(p.adminUrl, drift[1]);
        assertThatCode(guard::enforce).as("reverting %s restores the canonical boundary", drift[0]).doesNotThrowAnyException();
      }
      assertThat(drifts).isNotEmpty();
    }
  }
}
