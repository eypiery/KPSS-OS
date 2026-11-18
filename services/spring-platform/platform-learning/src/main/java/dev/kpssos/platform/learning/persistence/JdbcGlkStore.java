package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.LearningOrigin;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W7-E — JDBC {@link GlkStore}: a GLK row and its append-only contributor rows, written together in one transaction.
 *
 * <p>"Unchanged derivation" = the stored row's derivation content equals the incoming one: score, components, rule,
 * mapping, curriculum version, provenance, confidence and the contributor set (topic key, curriculum topic, computed,
 * score, fan-out). Origin, {@code migrated_at}, the source watermark, the derivation id and the timestamps are
 * bookkeeping and are not compared. An unchanged derivation writes nothing ({@link WriteOutcome#UNCHANGED}), so a
 * backfill re-run adds no derivation and no contributor row. A rewrite keeps the row's first origin and {@code
 * migrated_at}.
 */
public final class JdbcGlkStore implements GlkStore {

  private static final String ROW_COLUMNS =
      "user_id, concept_id, mastery_score, mastery_components::text AS mastery_components, origin, migrated_at, provenance,"
          + " confidence, rule_id, mapping_id, curriculum_version_id, source_watermark::text AS source_watermark, derivation_id,"
          + " updated_at";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public JdbcGlkStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
    this.tx = JdbcSupport.tx(dataSource);
  }

  @Override
  public WriteOutcome write(GlkRow row, List<GlkContributorRow> contributors) {
    Objects.requireNonNull(row, "row");
    Objects.requireNonNull(contributors, "contributors");
    for (GlkContributorRow c : contributors) {
      if (!c.derivationId().equals(row.derivationId())
          || !c.userId().equals(row.userId())
          || !c.conceptId().equals(row.conceptId())) {
        throw new IllegalArgumentException("every contributor names the row's derivation, learner and concept");
      }
    }
    return tx.execute(
        status -> {
          Optional<GlkRow> existing =
              jdbc.sql("SELECT " + ROW_COLUMNS + " FROM learning.global_learner_knowledge"
                      + " WHERE user_id = :user AND concept_id = :concept FOR UPDATE")
                  .param("user", row.userId())
                  .param("concept", row.conceptId())
                  .query((rs, n) -> mapRow(rs))
                  .optional();
          if (existing.isPresent() && sameDerivation(existing.get(), contributors(existing.get().derivationId()), row, contributors)) {
            return WriteOutcome.UNCHANGED;
          }
          if (existing.isEmpty()) {
            jdbc.sql(
                    "INSERT INTO learning.global_learner_knowledge (user_id, concept_id, mastery_score, mastery_components, origin,"
                        + " migrated_at, provenance, confidence, rule_id, mapping_id, curriculum_version_id, source_watermark,"
                        + " derivation_id, updated_at) VALUES (:user, :concept, CAST(:score AS integer),"
                        + " CAST(:components AS jsonb), :origin, CAST(:migrated AS timestamptz), :provenance, :confidence, :rule,"
                        + " :mapping, :version, CAST(:watermark AS jsonb), :derivation, :updated)")
                .param("user", row.userId())
                .param("concept", row.conceptId())
                .param("score", row.masteryScore())
                .param("components", row.masteryComponentsJson())
                .param("origin", row.origin().name())
                .param("migrated", JdbcSupport.ts(row.migratedAt()))
                .param("provenance", row.provenance().dbValue())
                .param("confidence", row.confidence().dbValue())
                .param("rule", row.ruleId())
                .param("mapping", row.mappingId())
                .param("version", row.curriculumVersionId())
                .param("watermark", row.sourceWatermarkJson())
                .param("derivation", row.derivationId())
                .param("updated", JdbcSupport.ts(row.updatedAt()))
                .update();
          } else {
            jdbc.sql(
                    "UPDATE learning.global_learner_knowledge SET mastery_score = CAST(:score AS integer),"
                        + " mastery_components = CAST(:components AS jsonb), provenance = :provenance, confidence = :confidence,"
                        + " rule_id = :rule, mapping_id = :mapping, curriculum_version_id = :version,"
                        + " source_watermark = CAST(:watermark AS jsonb), derivation_id = :derivation, updated_at = :updated"
                        + " WHERE user_id = :user AND concept_id = :concept")
                .param("user", row.userId())
                .param("concept", row.conceptId())
                .param("score", row.masteryScore())
                .param("components", row.masteryComponentsJson())
                .param("provenance", row.provenance().dbValue())
                .param("confidence", row.confidence().dbValue())
                .param("rule", row.ruleId())
                .param("mapping", row.mappingId())
                .param("version", row.curriculumVersionId())
                .param("watermark", row.sourceWatermarkJson())
                .param("derivation", row.derivationId())
                .param("updated", JdbcSupport.ts(row.updatedAt()))
                .update();
          }
          for (GlkContributorRow c : contributors) {
            jdbc.sql(
                    "INSERT INTO learning.glk_contributor (derivation_id, user_id, concept_id, legacy_topic_key,"
                        + " curriculum_topic_id, computed, contributor_mastery_score, fan_out, rule_id, mapping_id, origin,"
                        + " migrated_at, recorded_at) VALUES (:derivation, :user, :concept, :key, :topic, :computed,"
                        + " CAST(:score AS integer), :fanOut, :rule, :mapping, :origin, CAST(:migrated AS timestamptz), :recorded)")
                .param("derivation", c.derivationId())
                .param("user", c.userId())
                .param("concept", c.conceptId())
                .param("key", c.legacyTopicKey())
                .param("topic", c.curriculumTopicId())
                .param("computed", c.computed())
                .param("score", c.contributorMasteryScore())
                .param("fanOut", c.fanOut())
                .param("rule", c.ruleId())
                .param("mapping", c.mappingId())
                .param("origin", c.origin().name())
                .param("migrated", JdbcSupport.ts(c.migratedAt()))
                .param("recorded", JdbcSupport.ts(c.recordedAt()))
                .update();
          }
          return existing.isEmpty() ? WriteOutcome.INSERTED : WriteOutcome.REWRITTEN;
        });
  }

  private static boolean sameDerivation(GlkRow a, List<GlkContributorRow> ac, GlkRow b, List<GlkContributorRow> bc) {
    if (!Objects.equals(a.masteryScore(), b.masteryScore())
        || !jsonEquals(a.masteryComponentsJson(), b.masteryComponentsJson())
        || a.provenance() != b.provenance()
        || a.confidence() != b.confidence()
        || !a.ruleId().equals(b.ruleId())
        || !a.mappingId().equals(b.mappingId())
        || !a.curriculumVersionId().equals(b.curriculumVersionId())) {
      return false;
    }
    return contributorKeys(ac).equals(contributorKeys(bc));
  }

  private static boolean jsonEquals(String stored, String incoming) {
    if (stored == null || incoming == null) {
      return stored == null && incoming == null;
    }
    // stored is PostgreSQL's jsonb rendering; compare through Jackson trees (key order / whitespace insensitive)
    try {
      com.fasterxml.jackson.databind.ObjectMapper m = new com.fasterxml.jackson.databind.ObjectMapper();
      return m.readTree(stored).equals(m.readTree(incoming));
    } catch (java.io.IOException e) {
      return false;
    }
  }

  private record ContributorKey(String key, UUID topic, boolean computed, Integer score, int fanOut) {}

  private static List<ContributorKey> contributorKeys(List<GlkContributorRow> rows) {
    return rows.stream()
        .map(c -> new ContributorKey(c.legacyTopicKey(), c.curriculumTopicId(), c.computed(), c.contributorMasteryScore(), c.fanOut()))
        .sorted(Comparator.comparing(ContributorKey::key))
        .toList();
  }

  @Override
  public Optional<GlkRow> find(UUID userId, UUID conceptId) {
    return jdbc.sql("SELECT " + ROW_COLUMNS + " FROM learning.global_learner_knowledge WHERE user_id = :user AND concept_id = :concept")
        .param("user", userId)
        .param("concept", conceptId)
        .query((rs, n) -> mapRow(rs))
        .optional();
  }

  /** Every GLK row of a learner, by concept id text. */
  public List<GlkRow> forUser(UUID userId) {
    return jdbc.sql("SELECT " + ROW_COLUMNS + " FROM learning.global_learner_knowledge WHERE user_id = :user ORDER BY concept_id::text")
        .param("user", userId)
        .query((rs, n) -> mapRow(rs))
        .list();
  }

  @Override
  public List<GlkContributorRow> contributors(UUID derivationId) {
    return jdbc.sql("SELECT * FROM learning.glk_contributor WHERE derivation_id = :derivation ORDER BY legacy_topic_key")
        .param("derivation", derivationId)
        .query((rs, n) -> mapContributor(rs))
        .list();
  }

  @Override
  public boolean delete(UUID userId, UUID conceptId) {
    return jdbc.sql("DELETE FROM learning.global_learner_knowledge WHERE user_id = :user AND concept_id = :concept")
            .param("user", userId)
            .param("concept", conceptId)
            .update()
        > 0;
  }

  static GlkRow mapRow(ResultSet rs) throws SQLException {
    return new GlkRow(
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "concept_id"),
        JdbcSupport.nullableInt(rs, "mastery_score"),
        rs.getString("mastery_components"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        provenance(rs.getString("provenance")),
        confidence(rs.getString("confidence")),
        rs.getString("rule_id"),
        JdbcSupport.uuid(rs, "mapping_id"),
        JdbcSupport.uuid(rs, "curriculum_version_id"),
        rs.getString("source_watermark"),
        JdbcSupport.uuid(rs, "derivation_id"),
        JdbcSupport.instant(rs, "updated_at"));
  }

  static GlkContributorRow mapContributor(ResultSet rs) throws SQLException {
    return new GlkContributorRow(
        JdbcSupport.uuid(rs, "derivation_id"),
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "concept_id"),
        rs.getString("legacy_topic_key"),
        JdbcSupport.uuid(rs, "curriculum_topic_id"),
        rs.getBoolean("computed"),
        JdbcSupport.nullableInt(rs, "contributor_mastery_score"),
        rs.getInt("fan_out"),
        rs.getString("rule_id"),
        JdbcSupport.uuid(rs, "mapping_id"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        JdbcSupport.instant(rs, "recorded_at"));
  }

  private static Provenance provenance(String value) {
    for (Provenance p : Provenance.values()) {
      if (p.dbValue().equals(value)) {
        return p;
      }
    }
    throw new IllegalStateException("unknown GLK provenance: " + value);
  }

  private static Confidence confidence(String value) {
    for (Confidence c : Confidence.values()) {
      if (c.dbValue().equals(value)) {
        return c;
      }
    }
    throw new IllegalStateException("unknown GLK confidence: " + value);
  }
}
