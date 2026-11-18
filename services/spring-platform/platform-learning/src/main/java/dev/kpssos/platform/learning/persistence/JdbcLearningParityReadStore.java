package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningParityReadStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/** W7-E — JDBC {@link LearningParityReadStore} (READ-ONLY: every statement is a SELECT). */
public final class JdbcLearningParityReadStore implements LearningParityReadStore {

  private final JdbcClient jdbc;
  private final JdbcGlkStore glk;
  private final JdbcGlobalSrStore sr;
  private final JdbcSrMergeAuditStore audits;
  private final JdbcShadowCursorStore cursors;
  private final JdbcBackfillCheckpointStore checkpoints;

  public JdbcLearningParityReadStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
    this.glk = new JdbcGlkStore(dataSource);
    this.sr = new JdbcGlobalSrStore(dataSource);
    this.audits = new JdbcSrMergeAuditStore(dataSource);
    this.cursors = new JdbcShadowCursorStore(dataSource);
    this.checkpoints = new JdbcBackfillCheckpointStore(dataSource);
  }

  @Override
  public Map<LearningDataset, Map<String, String>> mirrorChecksums(UUID userId) {
    Map<LearningDataset, Map<String, String>> out = new EnumMap<>(LearningDataset.class);
    for (LearningDataset d : LearningDataset.values()) {
      String ref = d == LearningDataset.TOPIC_PROGRESS ? "topic_key" : "id::text";
      Map<String, String> rows = new TreeMap<>();
      jdbc.sql("SELECT " + ref + " AS ref, row_sha256 FROM learning." + d.mirrorTable() + " WHERE user_id = :user")
          .param("user", userId)
          .query(rs -> {
            rows.put(rs.getString("ref"), rs.getString("row_sha256"));
          });
      out.put(d, rows);
    }
    return out;
  }

  @Override
  public Map<String, EvidenceRevisionView> latestEvidenceRevisions(UUID userId, EvidenceKind kind) {
    Map<String, EvidenceRevisionView> out = new TreeMap<>();
    jdbc.sql(
            "SELECT DISTINCT ON (source_ref) source_ref, source_revision, revision_kind, payload_sha256"
                + " FROM learning.learning_evidence WHERE user_id = :user AND evidence_kind = :kind"
                + " ORDER BY source_ref, source_revision DESC")
        .param("user", userId)
        .param("kind", kind.dbValue())
        .query(rs -> {
          out.put(
              rs.getString("source_ref"),
              new EvidenceRevisionView(
                  rs.getString("source_ref"),
                  rs.getInt("source_revision"),
                  RevisionKind.fromDbValue(rs.getString("revision_kind")),
                  rs.getString("payload_sha256")));
        });
    return out;
  }

  @Override
  public Set<String> retractedRefs(UUID userId, EvidenceKind kind) {
    Set<String> out = new LinkedHashSet<>();
    latestEvidenceRevisions(userId, kind).forEach((ref, view) -> {
      if (view.revisionKind() == RevisionKind.RETRACTED) {
        out.add(ref);
      }
    });
    return out;
  }

  @Override
  public Optional<ShadowCursorStore.CursorRow> learnerCursor(String consumerName, UUID userId) {
    return cursors.find(consumerName, userId);
  }

  @Override
  public Optional<IncidentView> incident(UUID incidentId) {
    return jdbc.sql(
            "SELECT id, kind, stream_position, event_id, event_type,"
                + " CASE WHEN detail ~ '^[A-Z][A-Z0-9_]*:' THEN split_part(detail, ':', 1) END AS detail_code"
                + " FROM learning.learning_parity_incident WHERE id = :id")
        .param("id", incidentId)
        .query(
            (rs, n) ->
                new IncidentView(
                    JdbcSupport.uuid(rs, "id"),
                    ShadowCursorStore.IncidentKind.valueOf(rs.getString("kind")),
                    JdbcSupport.nullableLong(rs, "stream_position"),
                    JdbcSupport.uuid(rs, "event_id"),
                    rs.getString("event_type"),
                    rs.getString("detail_code")))
        .optional();
  }

  @Override
  public long consumerIncidentCount(String consumerName) {
    return jdbc.sql("SELECT count(*) FROM learning.learning_consumer_incident WHERE consumer_name = :consumer")
        .param("consumer", consumerName)
        .query(Long.class)
        .single();
  }

  @Override
  public List<ConsumerIncidentView> consumerIncidents(String consumerName, int limit) {
    if (limit < 1 || limit > 1000) {
      throw new IllegalArgumentException("limit must be 1..1000");
    }
    return jdbc.sql(
            "SELECT id, kind, backbone_event_id, backbone_append_xid, event_type, payload_digest"
                + " FROM learning.learning_consumer_incident WHERE consumer_name = :consumer"
                + " ORDER BY backbone_append_xid, backbone_event_id LIMIT :limit")
        .param("consumer", consumerName)
        .param("limit", limit)
        .query(
            (rs, n) ->
                new ConsumerIncidentView(
                    JdbcSupport.uuid(rs, "id"),
                    ShadowCursorStore.ConsumerIncidentKind.valueOf(rs.getString("kind")),
                    JdbcSupport.uuid(rs, "backbone_event_id"),
                    rs.getLong("backbone_append_xid"),
                    rs.getString("event_type"),
                    rs.getString("payload_digest")))
        .list();
  }

  @Override
  public Optional<BackfillCheckpointStore.CheckpointRow> latestCheckpoint(UUID userId) {
    return checkpoints.latestAny(userId);
  }

  @Override
  public Map<String, Boolean> topicCompletion(UUID userId) {
    Map<String, Boolean> out = new TreeMap<>();
    jdbc.sql(
            "SELECT legacy_topic_key, bool_or(is_completed) AS completed FROM learning.preparation_progress WHERE user_id = :user"
                + " GROUP BY legacy_topic_key")
        .param("user", userId)
        .query(rs -> {
          out.put(rs.getString("legacy_topic_key"), rs.getBoolean("completed"));
        });
    return out;
  }

  @Override
  public Map<String, MirroredMastery> mirroredMastery(UUID userId) {
    Map<String, MirroredMastery> out = new TreeMap<>();
    jdbc.sql(
            "SELECT topic_key, mastery_score, mastery_components_sha256, mastery_calculated, mastery_cause, mastery_position"
                + " FROM learning.legacy_topic_progress WHERE user_id = :user")
        .param("user", userId)
        .query(rs -> {
          out.put(
              rs.getString("topic_key"),
              new MirroredMastery(
                  rs.getString("topic_key"),
                  rs.getInt("mastery_score"),
                  rs.getString("mastery_components_sha256"),
                  rs.getBoolean("mastery_calculated"),
                  rs.getString("mastery_cause"),
                  JdbcSupport.nullableLong(rs, "mastery_position")));
        });
    return out;
  }

  @Override
  public Map<String, Long> highestAffectingPositions(String consumerName, UUID userId) {
    Map<String, Long> out = new TreeMap<>();
    jdbc.sql(
            "SELECT k.topic_key, max(r.stream_position) AS position FROM learning.learning_shadow_receipt r"
                + " CROSS JOIN LATERAL unnest(r.affected_topic_keys) AS k(topic_key)"
                + " WHERE r.consumer_name = :consumer AND r.stream_key = :key GROUP BY k.topic_key")
        .param("consumer", consumerName)
        .param("key", userId.toString())
        .query(rs -> {
          out.put(rs.getString("topic_key"), rs.getLong("position"));
        });
    return out;
  }

  @Override
  public Set<UUID> conceptsWithState(UUID userId) {
    List<UUID> ids =
        jdbc.sql(
                "SELECT concept_id FROM learning.global_learner_knowledge WHERE user_id = :user"
                    + " UNION SELECT concept_id FROM learning.global_sr_state WHERE user_id = :user"
                    + " UNION SELECT concept_id FROM learning.sr_merge_audit WHERE user_id = :user ORDER BY 1")
            .param("user", userId)
            .query(UUID.class)
            .list();
    Map<String, UUID> sorted = new TreeMap<>();
    ids.forEach(id -> sorted.put(id.toString(), id));
    return new LinkedHashSet<>(sorted.values());
  }

  @Override
  public ConceptPartition conceptPartition(UUID userId, UUID conceptId) {
    Optional<GlkStore.GlkRow> row = glk.find(userId, conceptId);
    List<GlkStore.GlkContributorRow> contributors = row.map(r -> glk.contributors(r.derivationId())).orElse(List.of());
    return new ConceptPartition(row, contributors, sr.find(userId, conceptId), audits.audits(userId, conceptId));
  }

  @Override
  public List<PreparationProgressStore.ConceptProgressRow> conceptProgress(UUID userId) {
    return jdbc.sql(
            "SELECT * FROM learning.preparation_concept_progress WHERE user_id = :user ORDER BY preparation_id::text, concept_id::text")
        .param("user", userId)
        .query((rs, n) -> JdbcPreparationProgressStore.mapConcept(rs))
        .list();
  }
}
