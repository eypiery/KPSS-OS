package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.RevisionKind;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/** W7-E — JDBC {@link EvidenceStore} over {@code learning.learning_evidence} (append-only; T7). */
public final class JdbcEvidenceStore implements EvidenceStore {

  private static final String COLUMNS =
      "evidence_id, user_id, preparation_id, evidence_kind, source_ref, source_revision, revision_kind, legacy_topic_key,"
          + " curriculum_topic_id, concept_ids, occurred_at, origin, migrated_at, provenance::text AS provenance,"
          + " payload::text AS payload, payload_sha256, recorded_at";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public JdbcEvidenceStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
    this.tx = JdbcSupport.tx(dataSource);
  }

  @Override
  public int append(List<EvidenceRow> rows) {
    Objects.requireNonNull(rows, "rows");
    Integer inserted =
        tx.execute(
            status -> {
              int count = 0;
              for (EvidenceRow row : rows) {
                count += appendOne(row);
              }
              return count;
            });
    return inserted == null ? 0 : inserted;
  }

  private int appendOne(EvidenceRow row) {
    int n =
        jdbc.sql(
                "INSERT INTO learning.learning_evidence (evidence_id, user_id, preparation_id, evidence_kind, source_ref,"
                    + " source_revision, revision_kind, legacy_topic_key, curriculum_topic_id, concept_ids, occurred_at, origin,"
                    + " migrated_at, provenance, payload, payload_sha256, recorded_at)"
                    + " VALUES (:id, :user, CAST(:prep AS uuid), :kind, :ref, :rev, :revKind, CAST(:topicKey AS text),"
                    + " CAST(:topicId AS uuid), CAST(:concepts AS uuid[]), CAST(:occurred AS timestamptz), :origin,"
                    + " CAST(:migrated AS timestamptz), CAST(:provenance AS jsonb), CAST(:payload AS jsonb), :sha, :recorded)"
                    + " ON CONFLICT DO NOTHING")
            .param("id", row.evidenceId())
            .param("user", row.userId())
            .param("prep", row.preparationId())
            .param("kind", row.kind().dbValue())
            .param("ref", row.sourceRef())
            .param("rev", row.sourceRevision())
            .param("revKind", row.revisionKind().dbValue())
            .param("topicKey", row.legacyTopicKey())
            .param("topicId", row.curriculumTopicId())
            .param("concepts", JdbcSupport.uuidArray(row.conceptIds()))
            .param("occurred", JdbcSupport.ts(row.occurredAt()))
            .param("origin", row.origin().name())
            .param("migrated", JdbcSupport.ts(row.migratedAt()))
            .param("provenance", row.provenanceJson())
            .param("payload", row.payloadJson())
            .param("sha", row.payloadSha256())
            .param("recorded", JdbcSupport.ts(row.recordedAt()))
            .update();
    if (n == 1) {
      return 1;
    }
    Optional<String> stored =
        jdbc.sql(
                "SELECT payload_sha256 FROM learning.learning_evidence"
                    + " WHERE evidence_kind = :kind AND source_ref = :ref AND source_revision = :rev")
            .param("kind", row.kind().dbValue())
            .param("ref", row.sourceRef())
            .param("rev", row.sourceRevision())
            .query(String.class)
            .optional();
    if (stored.isPresent() && stored.get().equals(row.payloadSha256())) {
      return 0;
    }
    throw new LearningStoreException(
        "evidence " + row.kind().dbValue() + "/" + row.sourceRef() + " revision " + row.sourceRevision()
            + " already exists with another payload or evidence id",
        LearningStoreException.CONFLICT,
        null);
  }

  @Override
  public List<EvidenceRow> chain(EvidenceKind kind, String sourceRef) {
    return jdbc.sql(
            "SELECT " + COLUMNS + " FROM learning.learning_evidence WHERE evidence_kind = :kind AND source_ref = :ref"
                + " ORDER BY source_revision")
        .param("kind", kind.dbValue())
        .param("ref", sourceRef)
        .query((rs, i) -> map(rs))
        .list();
  }

  @Override
  public Optional<EvidenceRow> latest(EvidenceKind kind, String sourceRef) {
    return jdbc.sql(
            "SELECT " + COLUMNS + " FROM learning.learning_evidence WHERE evidence_kind = :kind AND source_ref = :ref"
                + " ORDER BY source_revision DESC LIMIT 1")
        .param("kind", kind.dbValue())
        .param("ref", sourceRef)
        .query((rs, i) -> map(rs))
        .optional();
  }

  /** Every revision of a learner in one evidence dataset, by source ref then revision (the re-baseline's input). */
  public List<EvidenceRow> forUser(java.util.UUID userId, EvidenceKind kind) {
    return jdbc.sql(
            "SELECT " + COLUMNS + " FROM learning.learning_evidence WHERE user_id = :user AND evidence_kind = :kind"
                + " ORDER BY source_ref, source_revision")
        .param("user", userId)
        .param("kind", kind.dbValue())
        .query((rs, i) -> map(rs))
        .list();
  }

  static EvidenceRow map(ResultSet rs) throws SQLException {
    return new EvidenceRow(
        JdbcSupport.uuid(rs, "evidence_id"),
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "preparation_id"),
        EvidenceKind.fromDbValue(rs.getString("evidence_kind")),
        rs.getString("source_ref"),
        rs.getInt("source_revision"),
        RevisionKind.fromDbValue(rs.getString("revision_kind")),
        rs.getString("legacy_topic_key"),
        JdbcSupport.uuid(rs, "curriculum_topic_id"),
        JdbcSupport.uuidList(rs, "concept_ids"),
        JdbcSupport.instant(rs, "occurred_at"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        rs.getString("provenance"),
        rs.getString("payload"),
        rs.getString("payload_sha256"),
        JdbcSupport.instant(rs, "recorded_at"));
  }
}
