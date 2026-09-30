package dev.kpssos.platform.curriculum;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link TopicConceptMappingRepository}, bound to the Curriculum Registry
 * context own {@code ContextBoundDataSource} ({@code search_path} pinned to {@code
 * curriculum_registry}, non-privileged role). Every object is schema-qualified to {@code
 * curriculum_registry.*}. It holds no reference to any Concept table — {@code concept_id} is an opaque
 * column — and never reaches a sibling schema or the foundation database.
 *
 * <p>Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate. INSERT-only: the runtime role has no
 * UPDATE or DELETE on any mapping table, and the schema triggers refuse them for everyone. {@link
 * #submit} writes the header, every entry and every link in ONE local transaction; there is no event
 * and no outbox row (no accepted contract exists for one).
 */
public class PostgresTopicConceptMappingRepository implements TopicConceptMappingRepository {

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresTopicConceptMappingRepository(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public Optional<TopicConceptMapping> findMapping(UUID mappingId) {
    record Header(UUID versionId, String producerLabel, OffsetDateTime generatedAt) {}
    Optional<Header> header =
        jdbc.sql(
                "SELECT curriculum_version_id, producer_label, generated_at"
                    + " FROM curriculum_registry.topic_concept_mapping WHERE id = ?::uuid")
            .param(mappingId.toString())
            .query((rs, n) -> new Header(UUID.fromString(rs.getString("curriculum_version_id")), rs.getString("producer_label"), rs.getObject("generated_at", OffsetDateTime.class)))
            .optional();
    if (header.isEmpty()) {
      return Optional.empty();
    }

    record EntryRow(UUID topicId, MappingDisposition disposition, boolean humanResolved) {}
    List<EntryRow> entryRows =
        jdbc.sql(
                "SELECT curriculum_topic_id, disposition, human_resolved"
                    + " FROM curriculum_registry.topic_concept_mapping_entry WHERE mapping_id = ?::uuid"
                    + " ORDER BY curriculum_topic_id::text")
            .param(mappingId.toString())
            .query((rs, n) -> new EntryRow(UUID.fromString(rs.getString("curriculum_topic_id")), MappingDisposition.fromWire(rs.getString("disposition")), rs.getBoolean("human_resolved")))
            .list();

    Map<UUID, List<ConceptRef>> linksByTopic = new LinkedHashMap<>();
    jdbc.sql(
            "SELECT curriculum_topic_id, concept_id FROM curriculum_registry.topic_concept_mapping_link"
                + " WHERE mapping_id = ?::uuid ORDER BY curriculum_topic_id::text, concept_id::text")
        .param(mappingId.toString())
        .query(
            (rs, n) -> {
              linksByTopic
                  .computeIfAbsent(UUID.fromString(rs.getString("curriculum_topic_id")), k -> new ArrayList<>())
                  .add(new ConceptRef(UUID.fromString(rs.getString("concept_id"))));
              return null;
            })
        .list();

    List<TopicMappingEntry> entries = new ArrayList<>();
    for (EntryRow row : entryRows) {
      entries.add(new TopicMappingEntry(row.topicId(), row.disposition(), row.humanResolved(), linksByTopic.getOrDefault(row.topicId(), List.of())));
    }
    return Optional.of(new TopicConceptMapping(mappingId, header.get().versionId(), header.get().producerLabel(), header.get().generatedAt().toInstant(), entries));
  }

  @Override
  public List<MappingReview> findReviews(UUID mappingId) {
    return jdbc.sql(
            "SELECT id, mapping_id, curriculum_topic_id, decision, reviewer_id, reviewed_at, note"
                + " FROM curriculum_registry.topic_concept_mapping_review WHERE mapping_id = ?::uuid"
                + " ORDER BY reviewed_at, id::text")
        .param(mappingId.toString())
        .query(PostgresTopicConceptMappingRepository::mapReview)
        .list();
  }

  @Override
  public Optional<EffectiveMapping> findEffective(UUID curriculumVersionId) {
    return jdbc.sql(
            "SELECT mapping_id, curriculum_version_id, sealed_at, sealed_by, catalog_label, total_topic_count,"
                + " mapped_topic_count, needs_concept_topic_count, link_count"
                + " FROM curriculum_registry.topic_concept_mapping_seal WHERE curriculum_version_id = ?::uuid")
        .param(curriculumVersionId.toString())
        .query(
            (rs, n) ->
                new EffectiveMapping(
                    UUID.fromString(rs.getString("mapping_id")),
                    UUID.fromString(rs.getString("curriculum_version_id")),
                    rs.getObject("sealed_at", OffsetDateTime.class).toInstant(),
                    UUID.fromString(rs.getString("sealed_by")),
                    rs.getString("catalog_label"),
                    rs.getInt("total_topic_count"),
                    rs.getInt("mapped_topic_count"),
                    rs.getInt("needs_concept_topic_count"),
                    rs.getInt("link_count")))
        .optional();
  }

  @Override
  public TopicConceptResolution resolve(UUID curriculumVersionId, UUID curriculumTopicId) {
    if (findEffective(curriculumVersionId).isEmpty()) {
      return TopicConceptResolution.of(TopicConceptResolution.Outcome.NO_EFFECTIVE_MAPPING);
    }

    record Row(MappingDisposition disposition, UUID conceptId) {}
    List<Row> rows =
        jdbc.sql(
                "SELECT e.disposition, l.concept_id::text AS concept_id"
                    + " FROM curriculum_registry.topic_concept_mapping_seal s"
                    + " JOIN curriculum_registry.topic_concept_mapping_entry e ON e.mapping_id = s.mapping_id"
                    + " LEFT JOIN curriculum_registry.topic_concept_mapping_link l"
                    + "   ON l.mapping_id = e.mapping_id AND l.curriculum_topic_id = e.curriculum_topic_id"
                    + " WHERE s.curriculum_version_id = ?::uuid AND e.curriculum_topic_id = ?::uuid"
                    + " ORDER BY l.concept_id::text")
            .params(curriculumVersionId.toString(), curriculumTopicId.toString())
            .query(
                (rs, n) -> {
                  String concept = rs.getString("concept_id");
                  return new Row(MappingDisposition.fromWire(rs.getString("disposition")), concept == null ? null : UUID.fromString(concept));
                })
            .list();

    if (rows.isEmpty()) {
      return TopicConceptResolution.of(TopicConceptResolution.Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
    }
    return switch (rows.get(0).disposition()) {
      case MAPPED -> TopicConceptResolution.mapped(rows.stream().map(Row::conceptId).toList());
      case NEEDS_CONCEPT -> TopicConceptResolution.of(TopicConceptResolution.Outcome.NEEDS_CONCEPT);
      case AMBIGUOUS -> TopicConceptResolution.of(TopicConceptResolution.Outcome.UNRESOLVED_AMBIGUOUS);
    };
  }

  @Override
  public void submit(TopicConceptMapping mapping) {
    tx.executeWithoutResult(
        status -> {
          // The id is derived from (version, content), so an existing row with this id IS this artifact: a concurrent
          // or repeated submission converges on it instead of failing. (The per-version advisory lock in V012 makes a
          // racing submitter wait for the first one's commit, so the conflict below is always seen.)
          int inserted =
              jdbc.sql(
                      "INSERT INTO curriculum_registry.topic_concept_mapping (id, curriculum_version_id, producer_label, generated_at)"
                          + " VALUES (?::uuid, ?::uuid, ?, ?) ON CONFLICT (id) DO NOTHING")
                  .params(mapping.id().toString(), mapping.curriculumVersionId().toString(), mapping.producerLabel(), utc(mapping.generatedAt()))
                  .update();
          if (inserted == 0) {
            return; // already stored by an earlier or concurrent identical submission
          }

          for (TopicMappingEntry entry : mapping.entries()) {
            jdbc.sql(
                    "INSERT INTO curriculum_registry.topic_concept_mapping_entry (mapping_id, curriculum_topic_id, disposition, human_resolved)"
                        + " VALUES (?::uuid, ?::uuid, ?, ?)")
                .params(mapping.id().toString(), entry.curriculumTopicId().toString(), entry.disposition().wire(), entry.humanResolved())
                .update();
            for (ConceptRef concept : entry.concepts()) {
              jdbc.sql(
                      "INSERT INTO curriculum_registry.topic_concept_mapping_link (mapping_id, curriculum_topic_id, concept_id)"
                          + " VALUES (?::uuid, ?::uuid, ?::uuid)")
                  .params(mapping.id().toString(), entry.curriculumTopicId().toString(), concept.id().toString())
                  .update();
            }
          }
        });
  }

  @Override
  public void appendReview(MappingReview review) {
    jdbc.sql(
            "INSERT INTO curriculum_registry.topic_concept_mapping_review"
                + " (id, mapping_id, curriculum_topic_id, decision, reviewer_id, reviewed_at, note)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?::uuid, ?, ?::text)")
        .params(
            review.id().toString(),
            review.mappingId().toString(),
            review.curriculumTopicId() == null ? null : review.curriculumTopicId().toString(),
            review.decision().wire(),
            review.reviewerId().toString(),
            utc(review.reviewedAt()),
            review.note())
        .update();
  }

  @Override
  public void seal(EffectiveMapping seal) {
    jdbc.sql(
            "INSERT INTO curriculum_registry.topic_concept_mapping_seal"
                + " (mapping_id, curriculum_version_id, sealed_at, sealed_by, catalog_label, total_topic_count,"
                + "  mapped_topic_count, needs_concept_topic_count, link_count)"
                + " VALUES (?::uuid, ?::uuid, ?, ?::uuid, ?, ?, ?, ?, ?)")
        .params(
            seal.mappingId().toString(),
            seal.curriculumVersionId().toString(),
            utc(seal.sealedAt()),
            seal.sealedBy().toString(),
            seal.catalogLabel(),
            seal.totalTopicCount(),
            seal.mappedTopicCount(),
            seal.needsConceptTopicCount(),
            seal.linkCount())
        .update();
  }

  private static OffsetDateTime utc(java.time.Instant instant) {
    return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
  }

  private static MappingReview mapReview(ResultSet rs, int rowNum) throws SQLException {
    String topic = rs.getString("curriculum_topic_id");
    return new MappingReview(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("mapping_id")),
        topic == null ? null : UUID.fromString(topic),
        ReviewDecision.fromWire(rs.getString("decision")),
        UUID.fromString(rs.getString("reviewer_id")),
        rs.getObject("reviewed_at", OffsetDateTime.class).toInstant(),
        rs.getString("note"));
  }
}
