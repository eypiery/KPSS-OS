package dev.kpssos.platform.assessment.trend;

import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import dev.kpssos.platform.assessment.store.ResultOrigin;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Reads stored {@code MIGRATION_BASELINE} results ({@code assessment.assessment_result} joined with {@code
 * assessment.result_section}) for {@link TrendInputProjection} (W9-R). Works with either the runtime pool ({@code
 * kpss_assessment_app}) or the backfill pool ({@code kpss_assessment_backfill}), as both hold {@code SELECT} on those
 * two tables.
 */
public final class JdbcTrendCandidateSource implements TrendCandidateSource {

  private static final String SELECT_CANDIDATES =
      "SELECT r.id, r.legacy_type, r.result_date, r.legacy_created_at, s.section_key, s.net"
          + " FROM assessment.assessment_result r"
          + " JOIN assessment.result_section s ON s.result_id = r.id"
          + " WHERE r.user_id = ? AND r.origin = ?"
          + " ORDER BY r.result_date DESC, r.legacy_created_at DESC, s.section_key COLLATE \"C\"";

  private final JdbcClient jdbc;

  public JdbcTrendCandidateSource(DataSource dataSource) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(dataSource, "dataSource"));
  }

  @Override
  public List<TrendCandidate> candidatesOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    return jdbc.sql(SELECT_CANDIDATES)
        .params(userId, ResultOrigin.MIGRATION_BASELINE.wire())
        .query(
            (rs, rowNum) -> {
              OffsetDateTime createdAt = rs.getObject("legacy_created_at", OffsetDateTime.class);
              if (createdAt == null) {
                throw new IllegalStateException("MIGRATION_BASELINE result is missing legacy_created_at");
              }
              return new TrendCandidate(
                  rs.getObject("id", UUID.class),
                  rs.getString("legacy_type"),
                  rs.getObject("result_date", java.time.LocalDate.class),
                  createdAt.toInstant(),
                  rs.getString("section_key"),
                  rs.getBigDecimal("net"));
            })
        .list();
  }
}
