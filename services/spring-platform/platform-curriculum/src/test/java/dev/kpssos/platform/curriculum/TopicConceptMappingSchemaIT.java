package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.actor;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.concept;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Topic -> Concept mapping schema (V012) and every database-level invariant it
 * owns. Everything here is driven as the schema OWNER with raw SQL, so it proves the DATABASE enforces the
 * invariant — not merely the runtime role's missing grants and not merely the Java domain types. Concept
 * ids are obviously-synthetic; nothing touches a provider or a real Knowledge Engine.
 */
class TopicConceptMappingSchemaIT {

  private static final List<String> MAPPING_TABLES =
      List.of("topic_concept_mapping", "topic_concept_mapping_entry", "topic_concept_mapping_link", "topic_concept_mapping_review", "topic_concept_mapping_seal");

  // ---- raw-SQL helpers (as owner) -------------------------------------------------------------------

  private static void header(JdbcClient j, UUID mapping, UUID version) {
    j.sql("INSERT INTO curriculum_registry.topic_concept_mapping (id, curriculum_version_id, producer_label, generated_at) VALUES (?::uuid, ?::uuid, 'schema-it', now())")
        .params(mapping.toString(), version.toString())
        .update();
  }

  private static void entry(JdbcClient j, UUID mapping, UUID topic, String disposition, boolean humanResolved) {
    j.sql("INSERT INTO curriculum_registry.topic_concept_mapping_entry (mapping_id, curriculum_topic_id, disposition, human_resolved) VALUES (?::uuid, ?::uuid, ?, ?)")
        .params(mapping.toString(), topic.toString(), disposition, humanResolved)
        .update();
  }

  private static void link(JdbcClient j, UUID mapping, UUID topic, UUID concept) {
    j.sql("INSERT INTO curriculum_registry.topic_concept_mapping_link (mapping_id, curriculum_topic_id, concept_id) VALUES (?::uuid, ?::uuid, ?::uuid)")
        .params(mapping.toString(), topic.toString(), concept.toString())
        .update();
  }

  private static void review(JdbcClient j, UUID mapping, UUID topicOrNull, String decision) {
    j.sql("INSERT INTO curriculum_registry.topic_concept_mapping_review (id, mapping_id, curriculum_topic_id, decision, reviewer_id, reviewed_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?::uuid, now())")
        .params(UUID.randomUUID().toString(), mapping.toString(), topicOrNull == null ? null : topicOrNull.toString(), decision, actor(1).toString())
        .update();
  }

  private static void seal(JdbcClient j, UUID mapping, UUID version, int total, int mapped, int needs, int links) {
    j.sql(
            "INSERT INTO curriculum_registry.topic_concept_mapping_seal (mapping_id, curriculum_version_id, sealed_at, sealed_by, catalog_label,"
                + " total_topic_count, mapped_topic_count, needs_concept_topic_count, link_count)"
                + " VALUES (?::uuid, ?::uuid, now(), ?::uuid, 'schema-it-catalog', ?, ?, ?, ?)")
        .params(mapping.toString(), version.toString(), actor(2).toString(), total, mapped, needs, links)
        .update();
  }

  /** A complete, approved mapping over a version's 3 topics: t1 -> {c1,c2}, t2 -> {c1}, t3 NEEDS_CONCEPT. */
  private static UUID completeApprovedMapping(JdbcClient j, UUID version, List<UUID> t) {
    UUID m = UUID.randomUUID();
    header(j, m, version);
    entry(j, m, t.get(0), "mapped", false);
    entry(j, m, t.get(1), "mapped", false);
    entry(j, m, t.get(2), "needs_concept", false);
    link(j, m, t.get(0), concept(1));
    link(j, m, t.get(0), concept(2));
    link(j, m, t.get(1), concept(1));
    review(j, m, null, "approved");
    return m;
  }

  private record Fixture(CurriculumRegistryProvisioning p, JdbcClient owner, CurriculumVersion version, List<UUID> topics, MappingStack stack) implements AutoCloseable {
    @Override
    public void close() {
      stack.close();
      p.close();
    }
  }

  private static Fixture fixture() {
    CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
    MappingStack stack = MappingStack.of(p);
    CurriculumVersion version = stack.publishVersion("schema-it-a");
    return new Fixture(p, JdbcClient.create(p.ownerConnection()), version, MappingStack.topicsOf(version), stack);
  }

  // ---- ownership -----------------------------------------------------------------------------------

  @Test
  void v012_applies_on_a_clean_database_after_v001_through_v011() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(
              jdbc.sql(
                      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'curriculum_registry'"
                          + " AND table_name LIKE 'topic_concept_mapping%' ORDER BY table_name")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(MAPPING_TABLES);

      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank").query(String.class).list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).contains("001", "011", "012");
    }
  }

  @Test
  void no_foreign_key_crosses_the_schema_boundary_in_either_direction_and_concept_id_is_never_a_foreign_key() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String fkBetweenSchemas =
          "SELECT count(*)::bigint FROM pg_constraint c"
              + " JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
              + " JOIN pg_class r ON r.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = r.relnamespace"
              + " WHERE c.contype = 'f' AND ";

      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname = 'curriculum_registry' AND rn.nspname <> 'curriculum_registry'").query(Long.class).single()).as("none out").isZero();
      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname <> 'curriculum_registry' AND rn.nspname = 'curriculum_registry'").query(Long.class).single()).as("none in").isZero();

      // concept_id participates in NO foreign key of any kind (it is an ID-only reference)
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::bigint FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid"
                          + " JOIN pg_namespace n ON n.oid = t.relnamespace"
                          + " JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)"
                          + " WHERE c.contype = 'f' AND n.nspname = 'curriculum_registry' AND a.attname = 'concept_id'")
                  .query(Long.class)
                  .single())
          .isZero();
    }
  }

  /**
   * The same-context foreign keys are asserted from the CATALOG, exactly. A behavioural test alone could not tell a
   * missing FK from a redundant trigger that happens to refuse the same insert (the topic-membership trigger also
   * covers unknown topics), so the structure itself is pinned: each mapping table points only at its Curriculum-owned
   * parent, and nothing else.
   */
  @Test
  void the_seven_same_context_foreign_keys_exist_exactly_and_point_only_inside_curriculum_registry() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(
              jdbc.sql(
                      "SELECT t.relname || ' -> ' || rn.nspname || '.' || r.relname FROM pg_constraint c"
                          + " JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
                          + " JOIN pg_class r ON r.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = r.relnamespace"
                          + " WHERE c.contype = 'f' AND tn.nspname = 'curriculum_registry' AND t.relname LIKE 'topic_concept_mapping%' ORDER BY 1")
                  .query(String.class)
                  .list())
          .containsExactly(
              "topic_concept_mapping -> curriculum_registry.curriculum_version",
              "topic_concept_mapping_entry -> curriculum_registry.curriculum_topic",
              "topic_concept_mapping_entry -> curriculum_registry.topic_concept_mapping",
              "topic_concept_mapping_link -> curriculum_registry.topic_concept_mapping_entry",
              "topic_concept_mapping_review -> curriculum_registry.topic_concept_mapping",
              "topic_concept_mapping_review -> curriculum_registry.topic_concept_mapping_entry",
              "topic_concept_mapping_seal -> curriculum_registry.topic_concept_mapping");
    }
  }

  // ---- many-to-many ---------------------------------------------------------------------------------

  @Test
  void one_topic_holds_TWO_concepts_and_the_same_concept_serves_two_topics() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "mapped", false);
      entry(f.owner(), m, f.topics().get(1), "mapped", false);

      link(f.owner(), m, f.topics().get(0), concept(1));
      link(f.owner(), m, f.topics().get(0), concept(2)); // a SECOND concept for the same topic
      link(f.owner(), m, f.topics().get(1), concept(1)); // the SAME concept for another topic

      assertThat(
              f.owner().sql("SELECT concept_id::text FROM curriculum_registry.topic_concept_mapping_link WHERE mapping_id = ?::uuid AND curriculum_topic_id = ?::uuid ORDER BY 1")
                  .params(m.toString(), f.topics().get(0).toString())
                  .query(String.class)
                  .list())
          .containsExactly(concept(1).toString(), concept(2).toString());
      assertThat(f.owner().sql("SELECT count(DISTINCT curriculum_topic_id)::int FROM curriculum_registry.topic_concept_mapping_link WHERE concept_id = ?::uuid").param(concept(1).toString()).query(Integer.class).single())
          .isEqualTo(2);
    }
  }

  @Test
  void the_same_topic_concept_link_twice_is_rejected_by_the_database() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "mapped", false);
      link(f.owner(), m, f.topics().get(0), concept(1));

      assertThatThrownBy(() -> link(f.owner(), m, f.topics().get(0), concept(1))).hasStackTraceContaining("topic_concept_mapping_link_pkey");
    }
  }

  @Test
  void a_link_can_only_hang_off_a_MAPPED_topic() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "needs_concept", false);
      entry(f.owner(), m, f.topics().get(1), "ambiguous", false);

      // the composite FK carries the constant 'mapped' — neither NEEDS_CONCEPT nor AMBIGUOUS can carry a link
      assertThatThrownBy(() -> link(f.owner(), m, f.topics().get(0), concept(1))).hasStackTraceContaining("fk_tcm_link_entry");
      assertThatThrownBy(() -> link(f.owner(), m, f.topics().get(1), concept(1))).hasStackTraceContaining("fk_tcm_link_entry");
      // and the link row itself cannot claim a different disposition
      assertThatThrownBy(
              () ->
                  f.owner().sql("INSERT INTO curriculum_registry.topic_concept_mapping_link (mapping_id, curriculum_topic_id, disposition, concept_id) VALUES (?::uuid, ?::uuid, 'needs_concept', ?::uuid)")
                      .params(m.toString(), f.topics().get(0).toString(), concept(1).toString())
                      .update())
          .hasStackTraceContaining("chk_tcm_link_only_for_mapped");
    }
  }

  // ---- version binding / topic ownership ----------------------------------------------------------------

  @Test
  void an_entry_whose_topic_belongs_to_a_different_curriculum_version_is_refused() {
    try (Fixture f = fixture()) {
      CurriculumVersion other = f.stack().publishVersion("schema-it-b");
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());

      assertThatThrownBy(() -> entry(f.owner(), m, MappingStack.topicsOf(other).get(0), "needs_concept", false))
          .hasStackTraceContaining("does not belong to the curriculum version");
    }
  }

  @Test
  void an_entry_for_an_unknown_topic_is_refused() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());

      assertThatThrownBy(() -> entry(f.owner(), m, UUID.randomUUID(), "needs_concept", false)).isInstanceOf(RuntimeException.class);
    }
  }

  @Test
  void a_mapping_for_an_unknown_curriculum_version_is_refused() {
    try (Fixture f = fixture()) {
      assertThatThrownBy(() -> header(f.owner(), UUID.randomUUID(), UUID.randomUUID())).hasStackTraceContaining("topic_concept_mapping_curriculum_version_id_fkey");
    }
  }

  @Test
  void the_attachment_is_the_explicit_migration_compatibility_value_and_nothing_else() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());

      assertThat(f.owner().sql("SELECT attachment FROM curriculum_registry.topic_concept_mapping WHERE id = ?::uuid").param(m.toString()).query(String.class).single())
          .isEqualTo("post_publication_migration");
      assertThatThrownBy(
              () ->
                  f.owner().sql("INSERT INTO curriculum_registry.topic_concept_mapping (id, curriculum_version_id, attachment, producer_label, generated_at) VALUES (?::uuid, ?::uuid, 'born_with_version', 'x', now())")
                      .params(UUID.randomUUID().toString(), f.version().id().toString())
                      .update())
          .hasStackTraceContaining("chk_tcm_attachment");
    }
  }

  // ---- row-level checks -----------------------------------------------------------------------------------

  @Test
  void disposition_human_resolved_review_and_nil_id_checks_are_enforced() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());

      assertThatThrownBy(() -> entry(f.owner(), m, f.topics().get(0), "guessed", false)).hasStackTraceContaining("chk_tcm_entry_disposition");
      assertThatThrownBy(() -> entry(f.owner(), m, f.topics().get(0), "needs_concept", true)).hasStackTraceContaining("chk_tcm_entry_human_resolved");

      entry(f.owner(), m, f.topics().get(0), "mapped", false);
      assertThatThrownBy(() -> link(f.owner(), m, f.topics().get(0), new UUID(0, 0))).hasStackTraceContaining("chk_tcm_link_concept_not_nil");

      assertThatThrownBy(() -> review(f.owner(), m, null, "resolved")).hasStackTraceContaining("chk_tcm_review_scope");
      assertThatThrownBy(() -> review(f.owner(), m, f.topics().get(0), "approved")).hasStackTraceContaining("chk_tcm_review_scope");
      assertThatThrownBy(() -> review(f.owner(), m, null, "maybe")).hasStackTraceContaining("chk_tcm_review_decision");
      // a topic-level decision must name a topic that is an entry of THIS artifact
      assertThatThrownBy(() -> review(f.owner(), m, f.topics().get(2), "resolved")).hasStackTraceContaining("fk_tcm_review_entry");
    }
  }

  // ---- append-only ------------------------------------------------------------------------------------------

  @Test
  void every_mapping_table_rejects_update_and_delete_even_for_the_privileged_owner() {
    try (Fixture f = fixture()) {
      UUID m = completeApprovedMapping(f.owner(), f.version().id(), f.topics());
      seal(f.owner(), m, f.version().id(), 3, 2, 1, 3);

      String[][] attempts = {
        {"UPDATE curriculum_registry.topic_concept_mapping SET producer_label = 'x'", "topic_concept_mapping"},
        {"DELETE FROM curriculum_registry.topic_concept_mapping", "topic_concept_mapping"},
        {"UPDATE curriculum_registry.topic_concept_mapping_entry SET disposition = 'needs_concept'", "topic_concept_mapping_entry"},
        {"DELETE FROM curriculum_registry.topic_concept_mapping_entry", "topic_concept_mapping_entry"},
        {"UPDATE curriculum_registry.topic_concept_mapping_link SET concept_id = '" + concept(9) + "'::uuid", "topic_concept_mapping_link"},
        {"DELETE FROM curriculum_registry.topic_concept_mapping_link", "topic_concept_mapping_link"},
        {"UPDATE curriculum_registry.topic_concept_mapping_review SET decision = 'rejected'", "topic_concept_mapping_review"},
        {"DELETE FROM curriculum_registry.topic_concept_mapping_review", "topic_concept_mapping_review"},
        {"UPDATE curriculum_registry.topic_concept_mapping_seal SET link_count = 99", "topic_concept_mapping_seal"},
        {"DELETE FROM curriculum_registry.topic_concept_mapping_seal", "topic_concept_mapping_seal"}
      };
      for (String[] attempt : attempts) {
        assertThatThrownBy(() -> f.owner().sql(attempt[0]).update()).as(attempt[0]).hasStackTraceContaining("append-only");
      }
    }
  }

  // ---- the seal gate ---------------------------------------------------------------------------------------

  @Test
  void a_complete_approved_mapping_seals_and_counts_are_recorded() {
    try (Fixture f = fixture()) {
      UUID m = completeApprovedMapping(f.owner(), f.version().id(), f.topics());

      seal(f.owner(), m, f.version().id(), 3, 2, 1, 3);

      assertThat(f.owner().sql("SELECT link_count FROM curriculum_registry.topic_concept_mapping_seal WHERE curriculum_version_id = ?::uuid").param(f.version().id().toString()).query(Integer.class).single()).isEqualTo(3);
    }
  }

  @Test
  void the_seal_is_refused_unless_every_topic_has_exactly_one_disposition() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "needs_concept", false); // 1 of 3
      review(f.owner(), m, null, "approved");

      assertThatThrownBy(() -> seal(f.owner(), m, f.version().id(), 3, 0, 1, 0)).hasStackTraceContaining("needs exactly one disposition (1 of 3)");
    }
  }

  @Test
  void the_seal_is_refused_while_a_topic_is_still_ambiguous() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "ambiguous", false);
      entry(f.owner(), m, f.topics().get(1), "needs_concept", false);
      entry(f.owner(), m, f.topics().get(2), "needs_concept", false);
      review(f.owner(), m, null, "approved");

      assertThatThrownBy(() -> seal(f.owner(), m, f.version().id(), 3, 0, 2, 0)).hasStackTraceContaining("still ambiguous and unresolved");
    }
  }

  @Test
  void the_seal_is_refused_when_a_mapped_topic_has_no_link() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "mapped", false); // no link at all
      entry(f.owner(), m, f.topics().get(1), "needs_concept", false);
      entry(f.owner(), m, f.topics().get(2), "needs_concept", false);
      review(f.owner(), m, null, "approved");

      assertThatThrownBy(() -> seal(f.owner(), m, f.version().id(), 3, 1, 2, 1)).hasStackTraceContaining("mapped topic(s) have no concept link");
    }
  }

  @Test
  void the_seal_is_refused_without_a_recorded_human_approval_and_after_a_rejection() {
    try (Fixture f = fixture()) {
      UUID unreviewed = UUID.randomUUID();
      header(f.owner(), unreviewed, f.version().id());
      for (UUID topic : f.topics()) entry(f.owner(), unreviewed, topic, "needs_concept", false);
      assertThatThrownBy(() -> seal(f.owner(), unreviewed, f.version().id(), 3, 0, 3, 0)).hasStackTraceContaining("no recorded human approval");

      UUID rejected = UUID.randomUUID();
      header(f.owner(), rejected, f.version().id());
      for (UUID topic : f.topics()) entry(f.owner(), rejected, topic, "needs_concept", false);
      review(f.owner(), rejected, null, "approved");
      review(f.owner(), rejected, null, "rejected");
      assertThatThrownBy(() -> seal(f.owner(), rejected, f.version().id(), 3, 0, 3, 0)).hasStackTraceContaining("was rejected by review");
    }
  }

  @Test
  void the_seal_is_refused_for_a_human_resolved_topic_without_its_recorded_decision() {
    try (Fixture f = fixture()) {
      UUID m = UUID.randomUUID();
      header(f.owner(), m, f.version().id());
      entry(f.owner(), m, f.topics().get(0), "mapped", true); // human-resolved
      entry(f.owner(), m, f.topics().get(1), "needs_concept", false);
      entry(f.owner(), m, f.topics().get(2), "needs_concept", false);
      link(f.owner(), m, f.topics().get(0), concept(1));
      review(f.owner(), m, null, "approved");

      assertThatThrownBy(() -> seal(f.owner(), m, f.version().id(), 3, 1, 2, 1)).hasStackTraceContaining("human-resolved topic(s) have no recorded review decision");

      // the topic-level decision is what makes it sealable
      review(f.owner(), m, f.topics().get(0), "resolved");
      seal(f.owner(), m, f.version().id(), 3, 1, 2, 1);
    }
  }

  @Test
  void the_seal_is_refused_when_its_recorded_counts_do_not_match_the_artifact() {
    try (Fixture f = fixture()) {
      UUID m = completeApprovedMapping(f.owner(), f.version().id(), f.topics());

      assertThatThrownBy(() -> seal(f.owner(), m, f.version().id(), 3, 2, 1, 4)).hasStackTraceContaining("recorded validation counts do not match");
      assertThatThrownBy(() -> seal(f.owner(), m, f.version().id(), 3, 3, 0, 3)).hasStackTraceContaining("recorded validation counts do not match");
    }
  }

  @Test
  void a_seal_must_name_the_version_its_artifact_is_bound_to() {
    try (Fixture f = fixture()) {
      CurriculumVersion other = f.stack().publishVersion("schema-it-b");
      UUID m = completeApprovedMapping(f.owner(), f.version().id(), f.topics());

      assertThatThrownBy(() -> seal(f.owner(), m, other.id(), 3, 2, 1, 3)).hasStackTraceContaining("fk_tcm_seal_mapping");
    }
  }

  // ---- immutability after the seal --------------------------------------------------------------------------

  @Test
  void nothing_can_be_appended_to_a_sealed_mapping() {
    try (Fixture f = fixture()) {
      UUID m = completeApprovedMapping(f.owner(), f.version().id(), f.topics());
      seal(f.owner(), m, f.version().id(), 3, 2, 1, 3);

      assertThatThrownBy(() -> link(f.owner(), m, f.topics().get(1), concept(7))).hasStackTraceContaining("sealed (effective) and immutable");
      assertThatThrownBy(() -> review(f.owner(), m, null, "rejected")).hasStackTraceContaining("sealed (effective) and immutable");
      // an entry cannot be added either (here it would also be a duplicate topic — the seal guard fires first)
      assertThatThrownBy(() -> entry(f.owner(), m, f.topics().get(0), "needs_concept", false)).hasStackTraceContaining("sealed (effective) and immutable");
    }
  }

  @Test
  void a_version_has_at_most_one_effective_mapping_and_accepts_no_replacement() {
    try (Fixture f = fixture()) {
      UUID second = completeApprovedMapping(f.owner(), f.version().id(), f.topics()); // a rival draft, created BEFORE the seal
      UUID first = completeApprovedMapping(f.owner(), f.version().id(), f.topics());
      seal(f.owner(), first, f.version().id(), 3, 2, 1, 3);

      // the rival cannot ALSO be sealed for the same version
      assertThatThrownBy(() -> seal(f.owner(), second, f.version().id(), 3, 2, 1, 3)).hasStackTraceContaining("topic_concept_mapping_seal_curriculum_version_id_key");
      // and the version accepts no NEW artifact at all: a correction is a new CurriculumVersion
      assertThatThrownBy(() -> header(f.owner(), UUID.randomUUID(), f.version().id())).hasStackTraceContaining("already has an effective mapping");
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping_seal WHERE curriculum_version_id = ?::uuid").param(f.version().id().toString()).query(Integer.class).single()).isEqualTo(1);
    }
  }

  @Test
  void sealing_one_version_leaves_every_other_version_free_to_get_its_own_mapping() {
    try (Fixture f = fixture()) {
      CurriculumVersion other = f.stack().publishVersion("schema-it-b");
      UUID a = completeApprovedMapping(f.owner(), f.version().id(), f.topics());
      seal(f.owner(), a, f.version().id(), 3, 2, 1, 3);

      UUID b = completeApprovedMapping(f.owner(), other.id(), MappingStack.topicsOf(other));
      seal(f.owner(), b, other.id(), 3, 2, 1, 3);

      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping_seal").query(Integer.class).single()).isEqualTo(2);
    }
  }

  // ---- local removal story -----------------------------------------------------------------------------------

  /**
   * The mapping is local, Curriculum-owned evidence. Removing V012's five tables (disposable database only)
   * leaves the published CurriculumVersion tree — and every other context — exactly as it was: nothing outside
   * the mapping tables depends on them.
   */
  @Test
  void dropping_the_mapping_tables_alone_leaves_the_published_curriculum_tree_and_other_schemas_untouched() {
    try (Fixture f = fixture()) {
      UUID m = completeApprovedMapping(f.owner(), f.version().id(), f.topics());
      seal(f.owner(), m, f.version().id(), 3, 2, 1, 3);
      String treeSql = "SELECT (SELECT count(*) FROM curriculum_registry.curriculum_version)::text || '/' || (SELECT count(*) FROM curriculum_registry.curriculum_subject)::text || '/' || (SELECT count(*) FROM curriculum_registry.curriculum_topic)::text";
      String before = f.owner().sql(treeSql).query(String.class).single();
      List<String> otherSchemas =
          f.owner().sql("SELECT table_schema || '.' || table_name FROM information_schema.tables WHERE table_schema IN ('account_lifecycle', 'public') ORDER BY 1").query(String.class).list();

      f.owner().sql("DROP TABLE curriculum_registry.topic_concept_mapping_seal, curriculum_registry.topic_concept_mapping_review, curriculum_registry.topic_concept_mapping_link,"
              + " curriculum_registry.topic_concept_mapping_entry, curriculum_registry.topic_concept_mapping").update(); // fails loudly if anything else depended on them

      assertThat(f.owner().sql(treeSql).query(String.class).single()).isEqualTo(before);
      assertThat(f.owner().sql("SELECT table_schema || '.' || table_name FROM information_schema.tables WHERE table_schema IN ('account_lifecycle', 'public') ORDER BY 1").query(String.class).list()).isEqualTo(otherSchemas);
    }
  }

  @Test
  void a_database_with_no_runtime_role_still_migrates_v012_because_the_grant_block_is_a_safe_no_op() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      assertThat(JdbcClient.create(p.ownerConnection()).sql("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'curriculum_registry' AND table_name LIKE 'topic_concept_mapping%'").query(Integer.class).single())
          .isEqualTo(5);
    }
  }
}
