package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/** W7-E — JDBC {@link SrMergeAuditStore}: one append-only audit plus its contributor rows, in one transaction. */
public final class JdbcSrMergeAuditStore implements SrMergeAuditStore {

  private static final String AUDIT_COLUMNS =
      "audit_id, user_id, concept_id, merge_policy_id, mapping_id, curriculum_version_id,"
          + " source_watermark::text AS source_watermark, origin, migrated_at, recorded_at";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public JdbcSrMergeAuditStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
    this.tx = JdbcSupport.tx(dataSource);
  }

  @Override
  public void append(SrMergeAuditRow audit, List<SrMergeContributorRow> contributors) {
    Objects.requireNonNull(audit, "audit");
    Objects.requireNonNull(contributors, "contributors");
    for (SrMergeContributorRow c : contributors) {
      if (!c.auditId().equals(audit.auditId())) {
        throw new IllegalArgumentException("every contributor names the audit");
      }
    }
    tx.executeWithoutResult(
        status -> {
          jdbc.sql(
                  "INSERT INTO learning.sr_merge_audit (audit_id, user_id, concept_id, merge_policy_id, mapping_id,"
                      + " curriculum_version_id, source_watermark, origin, migrated_at, recorded_at) VALUES (:id, :user, :concept,"
                      + " :policy, :mapping, :version, CAST(:watermark AS jsonb), :origin, CAST(:migrated AS timestamptz), :recorded)")
              .param("id", audit.auditId())
              .param("user", audit.userId())
              .param("concept", audit.conceptId())
              .param("policy", audit.mergePolicyId())
              .param("mapping", audit.mappingId())
              .param("version", audit.curriculumVersionId())
              .param("watermark", audit.sourceWatermarkJson())
              .param("origin", audit.origin().name())
              .param("migrated", JdbcSupport.ts(audit.migratedAt()))
              .param("recorded", JdbcSupport.ts(audit.recordedAt()))
              .update();
          for (SrMergeContributorRow c : contributors) {
            jdbc.sql(
                    "INSERT INTO learning.sr_merge_contributor (audit_id, sr_item_id, ref_type, disposition, recorded_at)"
                        + " VALUES (:audit, :item, :refType, :disposition, :recorded)")
                .param("audit", c.auditId())
                .param("item", c.srItemId())
                .param("refType", c.refType())
                .param("disposition", c.disposition().name())
                .param("recorded", JdbcSupport.ts(c.recordedAt()))
                .update();
          }
        });
  }

  @Override
  public List<SrMergeAuditRow> audits(UUID userId, UUID conceptId) {
    return jdbc.sql(
            "SELECT " + AUDIT_COLUMNS + " FROM learning.sr_merge_audit WHERE user_id = :user AND concept_id = :concept"
                + " ORDER BY recorded_at, audit_id::text")
        .param("user", userId)
        .param("concept", conceptId)
        .query((rs, n) -> mapAudit(rs))
        .list();
  }

  @Override
  public List<SrMergeContributorRow> contributors(UUID auditId) {
    return jdbc.sql("SELECT * FROM learning.sr_merge_contributor WHERE audit_id = :audit ORDER BY sr_item_id::text")
        .param("audit", auditId)
        .query((rs, n) -> mapContributor(rs))
        .list();
  }

  static SrMergeAuditRow mapAudit(ResultSet rs) throws SQLException {
    return new SrMergeAuditRow(
        JdbcSupport.uuid(rs, "audit_id"),
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "concept_id"),
        rs.getString("merge_policy_id"),
        JdbcSupport.uuid(rs, "mapping_id"),
        JdbcSupport.uuid(rs, "curriculum_version_id"),
        rs.getString("source_watermark"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        JdbcSupport.instant(rs, "recorded_at"));
  }

  static SrMergeContributorRow mapContributor(ResultSet rs) throws SQLException {
    return new SrMergeContributorRow(
        JdbcSupport.uuid(rs, "audit_id"),
        JdbcSupport.uuid(rs, "sr_item_id"),
        rs.getString("ref_type"),
        Disposition.valueOf(rs.getString("disposition")),
        JdbcSupport.instant(rs, "recorded_at"));
  }
}
