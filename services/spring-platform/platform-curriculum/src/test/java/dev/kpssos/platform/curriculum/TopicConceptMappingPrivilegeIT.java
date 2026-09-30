package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.actor;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.concept;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the runtime-role PRIVILEGE boundary of the five mapping tables (V012). The ordinary
 * non-privileged runtime role is what the application connects as: it may append (SELECT + INSERT) and
 * nothing else, on every mapping table, and the startup guard must fail closed for any deviation.
 */
class TopicConceptMappingPrivilegeIT {

  private static final List<String> TABLES =
      List.of("topic_concept_mapping", "topic_concept_mapping_entry", "topic_concept_mapping_link", "topic_concept_mapping_review", "topic_concept_mapping_seal");

  private static ContextBoundDataSource runtime(CurriculumRegistryProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "curriculum-registry", p.adminUrl, CurriculumRegistryProvisioning.SCHEMA, CurriculumRegistryProvisioning.RUNTIME_ROLE, CurriculumRegistryProvisioning.RUNTIME_PW, 2));
  }

  @Test
  void the_runtime_role_can_SELECT_and_INSERT_every_mapping_table_through_the_real_application_path() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion version = stack.publishVersion("privilege-it");
      List<UUID> topics = MappingStack.topicsOf(version);

      TopicConceptMapping submitted =
          stack.service.submit(version.id(), "privilege-it", List.of(TopicMappingEntry.mapped(topics.get(0), SyntheticConcepts.ref(1)), TopicMappingEntry.needsConcept(topics.get(1)), TopicMappingEntry.needsConcept(topics.get(2))));
      stack.service.recordReview(submitted.id(), null, ReviewDecision.APPROVED, actor(1), null);
      EffectiveMapping sealed = stack.service.seal(submitted.id(), new SyntheticConceptCatalog().usable(1), actor(2));

      assertThat(sealed.linkCount()).isEqualTo(1);
      for (String table : TABLES) {
        assertThat(stack.count(table)).as("the runtime role can read %s", table).isPositive();
      }
    }
  }

  @Test
  void the_runtime_role_can_never_UPDATE_DELETE_or_TRUNCATE_any_mapping_table() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      String[][] attempts = {
        {"UPDATE curriculum_registry.topic_concept_mapping SET producer_label = 'x'"},
        {"UPDATE curriculum_registry.topic_concept_mapping_entry SET human_resolved = true"},
        {"UPDATE curriculum_registry.topic_concept_mapping_link SET concept_id = '" + concept(9) + "'::uuid"},
        {"UPDATE curriculum_registry.topic_concept_mapping_review SET decision = 'rejected'"},
        {"UPDATE curriculum_registry.topic_concept_mapping_seal SET link_count = 1"}
      };
      for (String[] attempt : attempts) {
        assertThatThrownBy(() -> runtime.jdbc().sql(attempt[0]).update()).as(attempt[0]).hasStackTraceContaining("permission denied");
      }
      for (String table : TABLES) {
        assertThatThrownBy(() -> runtime.jdbc().sql("DELETE FROM curriculum_registry." + table).update()).as("DELETE " + table).hasStackTraceContaining("permission denied");
        assertThatThrownBy(() -> runtime.jdbc().sql("TRUNCATE curriculum_registry." + table).update()).as("TRUNCATE " + table).hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void the_runtime_role_cannot_add_a_table_or_alter_or_drop_a_mapping_table() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(() -> runtime.jdbc().sql("CREATE TABLE curriculum_registry.concept (id int)").update()).hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> runtime.jdbc().sql("ALTER TABLE curriculum_registry.topic_concept_mapping_link ADD COLUMN sneaky text").update()).hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> runtime.jdbc().sql("DROP TABLE curriculum_registry.topic_concept_mapping_seal").update()).hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> runtime.jdbc().sql("ALTER TABLE curriculum_registry.topic_concept_mapping_entry DISABLE TRIGGER ALL").update()).hasStackTraceContaining("must be owner");
    }
  }

  @Test
  void the_runtime_role_cannot_reach_the_foundation_or_account_tables_through_the_mapping_work() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      for (String table : new String[] {"public.platform_outbox", "account_lifecycle.account_standing"}) {
        assertThatThrownBy(() -> runtime.jdbc().sql("SELECT * FROM " + table).query().listOfRows()).as(table).hasStackTraceContaining("permission denied");
      }
    }
  }

  // ---- the startup guard ---------------------------------------------------------------------------------------

  @Test
  void the_startup_guard_accepts_exactly_the_canonical_boundary_including_the_mapping_tables() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatCode(() -> new CurriculumRegistryRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
    }
  }

  @Test
  void the_startup_guard_fails_closed_for_an_over_privileged_runtime_role_on_any_mapping_table() {
    for (String table : TABLES) {
      for (String privilege : new String[] {"UPDATE", "DELETE"}) {
        try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
            ContextBoundDataSource runtime = runtime(p)) {
          String extra = "GRANT " + privilege + " ON curriculum_registry." + table + " TO " + CurriculumRegistryProvisioning.RUNTIME_ROLE;
          JdbcClient.create(p.ownerConnection()).sql(extra).update();

          assertThatThrownBy(() -> new CurriculumRegistryRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
              .as("over-privilege must fail closed: %s", extra)
              .isInstanceOf(PlatformConfigurationException.class);
        }
      }
    }
  }

  @Test
  void the_startup_guard_fails_closed_for_an_under_privileged_runtime_role_on_any_mapping_table() {
    for (String table : TABLES) {
      for (String privilege : new String[] {"SELECT", "INSERT"}) {
        try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
            ContextBoundDataSource runtime = runtime(p)) {
          String less = "REVOKE " + privilege + " ON curriculum_registry." + table + " FROM " + CurriculumRegistryProvisioning.RUNTIME_ROLE;
          JdbcClient.create(p.ownerConnection()).sql(less).update();

          assertThatThrownBy(() -> new CurriculumRegistryRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
              .as("under-privilege must fail closed: %s", less)
              .isInstanceOf(PlatformConfigurationException.class);
        }
      }
    }
  }
}
