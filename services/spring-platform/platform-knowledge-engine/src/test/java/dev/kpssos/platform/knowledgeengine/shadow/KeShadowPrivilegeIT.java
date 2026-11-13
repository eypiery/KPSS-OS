package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the V018 privilege boundary (V006 precedent), catalog and behaviour:
 *
 * <ul>
 *   <li>the runtime role holds SELECT only on the four V018 tables and EXECUTE on exactly the five SECURITY DEFINER write
 *       paths; the backfill role holds NOTHING on any V018 object; no other role (PUBLIC) may EXECUTE a write path;
 *   <li>every write path is SECURITY DEFINER, owned by the migration owner, with a pinned {@code search_path};
 *   <li>the runtime role's raw INSERT / UPDATE / DELETE on the receipt, cursor and incident tables are refused; the
 *       evidence tables refuse UPDATE / DELETE / TRUNCATE even for the schema owner;
 *   <li>the V018 incident-kind and op CHECKs are exactly {@link KeShadowIncidentKind} and the 28 {@link KeAuthoringOp}s;
 *   <li>{@link KeShadowRuntimeGuard} accepts the canonical boundary and fails closed on an excessive or a missing grant.
 * </ul>
 */
class KeShadowPrivilegeIT {

  private static final String RT = KnowledgeEngineProvisioning.RUNTIME_ROLE;
  private static final String BF = KnowledgeEngineProvisioning.BACKFILL_ROLE;
  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");
  private static final Pattern QUOTED = Pattern.compile("'((?:[^']|'')*)'");

  @Test
  void the_catalog_matrix_is_exactly_the_v018_boundary() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      List<String> mismatches = new ArrayList<>();
      for (String table : KeShadowSchema.TABLES) {
        for (String privilege : TABLE_PRIVILEGES) {
          for (Map.Entry<String, Boolean> role : Map.of(RT, privilege.equals("SELECT"), BF, false).entrySet()) {
            boolean actual =
                owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)").params(role.getKey(), "knowledge_engine." + table, privilege).query(Boolean.class).single();
            if (actual != role.getValue()) mismatches.add(role.getKey() + " " + privilege + " " + table + " = " + actual);
          }
        }
      }
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS ke_shadow_stranger");
      PostgresSupport.execAdmin("CREATE ROLE ke_shadow_stranger NOLOGIN");
      try {
        for (String function : KeShadowSchema.DEFINER_FUNCTIONS) {
          for (Map.Entry<String, Boolean> role : Map.of(RT, true, BF, false, "ke_shadow_stranger", false).entrySet()) {
            boolean actual =
                owner.sql("SELECT has_function_privilege(?, to_regprocedure(?), 'EXECUTE')").params(role.getKey(), function).query(Boolean.class).single();
            if (actual != role.getValue()) mismatches.add(role.getKey() + " EXECUTE " + function + " = " + actual);
          }
          Map<String, Object> proc =
              owner
                  .sql(
                      "SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, array_to_string(p.proconfig, ',') AS config"
                          + " FROM pg_proc p WHERE p.oid = to_regprocedure(?)")
                  .param(function)
                  .query()
                  .singleRow();
          if (!Boolean.TRUE.equals(proc.get("definer"))) mismatches.add(function + " is not SECURITY DEFINER");
          if (!p.ownerRole.equals(proc.get("owner"))) mismatches.add(function + " owner " + proc.get("owner"));
          if (!"search_path=pg_catalog, pg_temp".equals(proc.get("config"))) mismatches.add(function + " config " + proc.get("config"));
        }
        for (String role : List.of(RT, BF, "ke_shadow_stranger")) {
          for (String internal : KeShadowSchema.INTERNAL_FUNCTIONS) {
            Boolean executable =
                owner.sql("SELECT has_function_privilege(?, to_regprocedure(?), 'EXECUTE')")
                    .params(role, internal)
                    .query(Boolean.class)
                    .single();
            if (!Boolean.FALSE.equals(executable)) mismatches.add(role + " may EXECUTE " + internal + " (" + executable + ")");
          }
        }
        Map<String, Object> settled =
            owner
                .sql(
                    "SELECT p.prosecdef AS definer, array_to_string(p.proconfig, ',') AS config"
                        + " FROM pg_proc p WHERE p.oid = to_regprocedure(?)")
                .param(KeShadowSchema.BACKFILL_SETTLED_FUNCTION)
                .query()
                .singleRow();
        if (!Boolean.TRUE.equals(settled.get("definer"))) mismatches.add("the backfill-settled check is not SECURITY DEFINER");
        if (!"search_path=pg_catalog, pg_temp".equals(settled.get("config"))) mismatches.add("the backfill-settled check config " + settled.get("config"));
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS ke_shadow_stranger");
      }
      assertThat(mismatches).isEmpty();
    }
  }

  @Test
  void raw_writes_are_refused_and_the_evidence_tables_are_append_only_even_for_the_owner() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 2);
      assertThat(h.consumer().drainToQuiescence(10, 5).applied()).isEqualTo(2);
      JdbcClient app = h.runtime.jdbc();
      for (String sql :
          List.of(
              "INSERT INTO knowledge_engine.knowledge_engine_shadow_receipt (consumer_name, event_id, stream_key, sequence, op, payload_digest,"
                  + " verified_effects, minted_versions, actor_unresolved, occurred_at) VALUES ('knowledge-engine-shadow', gen_random_uuid(), 'global', 3,"
                  + " 'concept.create', repeat('a', 64), 1, 0, false, now())",
              "UPDATE knowledge_engine.knowledge_engine_apply_cursor SET applied_sequence = 99",
              "DELETE FROM knowledge_engine.knowledge_engine_shadow_receipt",
              "INSERT INTO knowledge_engine.parity_incident (id, consumer_name, stream_key, kind, detail, row_ids)"
                  + " VALUES (gen_random_uuid(), 'knowledge-engine-shadow', 'global', 'SEQUENCE_GAP', 'x', '{}')",
              "INSERT INTO knowledge_engine.parity_report (id, watermark, verdict, drift_count, known_difference_count, summary)"
                  + " VALUES (gen_random_uuid(), 0, 'CLEAN', 0, 0, '{}'::jsonb)")) {
        assertThatThrownBy(() -> app.sql(sql).update()).as(sql).isInstanceOf(DataAccessException.class).rootCause().hasMessageContaining("permission denied");
      }
      // the backfill role reaches no V018 object, not even through a write path
      assertThatThrownBy(() -> h.backfill.jdbc().sql("SELECT count(*) FROM knowledge_engine.knowledge_engine_apply_cursor").query(Long.class).single())
          .rootCause()
          .hasMessageContaining("permission denied");
      assertThatThrownBy(() -> h.backfill.jdbc().sql("SELECT * FROM knowledge_engine.shadow_open_cursor('knowledge-engine-shadow', 'global')").query().listOfRows())
          .rootCause()
          .hasMessageContaining("permission denied");

      // a parity report through its write path (and its verdict / count consistency CHECK)
      assertThat(
              app.sql("SELECT knowledge_engine.record_parity_report(2, 'CLEAN', 0, 1, '{\"tables\":31}'::jsonb, NULL)::text").query(String.class).single())
          .isNotBlank();
      assertThatThrownBy(() -> app.sql("SELECT knowledge_engine.record_parity_report(2, 'CLEAN', 3, 0, '{}'::jsonb, NULL)").query(String.class).single())
          .isInstanceOf(DataAccessException.class);
      h.store()
          .recordIncident(
              ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW,
              KeShadowConsumer.GLOBAL_STREAM,
              new KeShadowStore.IncidentRecord(KeShadowIncidentKind.SEQUENCE_GAP, 9L, null, null, "synthetic", List.of(), null));

      JdbcClient owner = h.owner();
      for (String table : KeShadowSchema.APPEND_ONLY_TABLES) {
        assertThat(h.count(table)).as(table).isPositive();
        for (String sql :
            List.of(
                "UPDATE knowledge_engine." + table + " SET recorded_at = now()".replace("recorded_at", table.equals(KeShadowSchema.RECEIPT) ? "consumed_at" : "recorded_at"),
                "DELETE FROM knowledge_engine." + table,
                "TRUNCATE knowledge_engine." + table + " CASCADE")) {
          assertThatThrownBy(() -> owner.sql(sql).update()).as(sql).isInstanceOf(DataAccessException.class).rootCause().hasMessageContaining("append-only");
        }
      }
    }
  }

  @Test
  void the_v018_checks_are_exactly_the_persisted_incident_kinds_and_the_28_ops() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      assertThat(checkValues(owner, "parity_incident", "chk_parity_incident_kind"))
          .containsExactlyElementsOf(Arrays.stream(KeShadowIncidentKind.values()).map(Enum::name).toList());
      assertThat(checkValues(owner, "parity_incident", "chk_parity_incident_op"))
          .containsExactlyInAnyOrderElementsOf(Arrays.stream(KeAuthoringOp.values()).map(KeAuthoringOp::wireValue).toList());
      // without the context roles the grant block is a safe no-op: no V018 table carries any grant
      assertThat(
              owner.sql(
                      "SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
                          + " WHERE n.nspname = 'knowledge_engine' AND c.relkind = 'r' AND c.relacl IS NOT NULL AND c.relname = ANY (?::text[])")
                  .param("{" + String.join(",", KeShadowSchema.TABLES) + "}")
                  .query(Integer.class)
                  .single())
          .isZero();
    }
  }

  @Test
  void the_runtime_guard_accepts_the_canonical_boundary_and_fails_closed_otherwise() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        var runtime = p.newRuntimeDataSource()) {
      KeShadowRuntimeGuard.verify(runtime);
      JdbcClient owner = JdbcClient.create(p.ownerConnection());

      owner.sql("GRANT INSERT ON knowledge_engine.knowledge_engine_shadow_receipt TO " + RT).update();
      assertThatThrownBy(() -> KeShadowRuntimeGuard.verify(runtime)).isInstanceOf(PlatformConfigurationException.class);
      owner.sql("REVOKE INSERT ON knowledge_engine.knowledge_engine_shadow_receipt FROM " + RT).update();
      KeShadowRuntimeGuard.verify(runtime);

      owner.sql("REVOKE EXECUTE ON FUNCTION knowledge_engine.shadow_record_applied(text, text, bigint, uuid, text, text, integer, integer, boolean, timestamptz) FROM " + RT)
          .update();
      assertThatThrownBy(() -> KeShadowRuntimeGuard.verify(runtime)).isInstanceOf(PlatformConfigurationException.class);
    }
  }

  private static List<String> checkValues(JdbcClient owner, String table, String constraint) {
    String def =
        owner
            .sql(
                "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid"
                    + " JOIN pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.conname = ?")
            .params(table, constraint)
            .query(String.class)
            .single();
    List<String> out = new ArrayList<>();
    Matcher m = QUOTED.matcher(def);
    while (m.find()) out.add(m.group(1).replace("''", "'"));
    return out;
  }
}
