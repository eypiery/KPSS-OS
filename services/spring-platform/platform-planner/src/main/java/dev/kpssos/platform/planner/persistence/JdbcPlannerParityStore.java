package dev.kpssos.platform.planner.persistence;

import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.store.PlannerParityStore;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.IncidentKind;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-E — JDBC {@link PlannerParityStore}: the parity report is appended ONLY through the V020 SECURITY DEFINER function
 * {@code planner_record_parity_report} (T2 item 7); incidents and receipts are plain SELECTs (the runtime role may only
 * read the shadow tables). A refusal surfaces as {@link PlannerStoreException} carrying its SQLSTATE. Bind it to the
 * RUNTIME pool.
 */
public final class JdbcPlannerParityStore implements PlannerParityStore {

  private final JdbcClient jdbc;

  public JdbcPlannerParityStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public UUID recordParityReport(ParityReport report) {
    Objects.requireNonNull(report, "report");
    return call(
        "planner_record_parity_report",
        () ->
            jdbc.sql(
                    "SELECT planner.planner_record_parity_report(:verdict, :compared, :notCompared, :drift, CAST(:summary AS jsonb),"
                        + " CAST(:artifact AS text))")
                .param("verdict", report.verdict().name())
                .param("compared", report.comparedCount())
                .param("notCompared", report.notComparedCount())
                .param("drift", report.driftCount())
                .param("summary", report.summaryJson())
                .param("artifact", report.artifactSha256())
                .query(UUID.class)
                .single());
  }

  @Override
  public List<ReportRow> reports() {
    return jdbc.sql(
            "SELECT id, verdict, compared_count, not_compared_count, drift_count, summary::text AS summary, artifact_sha256,"
                + " recorded_at FROM planner.planner_parity_report ORDER BY recorded_at, id")
        .query(
            (rs, i) ->
                new ReportRow(
                    JdbcSupport.uuid(rs, "id"),
                    new ParityReport(
                        ParityVerdict.valueOf(rs.getString("verdict")),
                        rs.getInt("compared_count"),
                        rs.getInt("not_compared_count"),
                        rs.getInt("drift_count"),
                        rs.getString("summary"),
                        rs.getString("artifact_sha256")),
                    JdbcSupport.instant(rs, "recorded_at")))
        .list();
  }

  @Override
  public List<IncidentRow> incidentsOf(String consumerName) {
    return jdbc.sql(
            "SELECT * FROM planner.planner_parity_incident WHERE consumer_name = :consumer ORDER BY user_id, recorded_at, id")
        .param("consumer", consumerName)
        .query((rs, i) -> mapIncident(rs))
        .list();
  }

  @Override
  public long receiptCount(String consumerName, UUID userId) {
    return jdbc.sql("SELECT count(*) FROM planner.planner_shadow_receipt WHERE consumer_name = :consumer AND stream_key = :key")
        .param("consumer", consumerName)
        .param("key", userId.toString())
        .query(Long.class)
        .single();
  }

  /** A list of strings as a canonical JSON array (bound as {@code jsonb}; arbitrary strings need no array quoting). */
  static String jsonArray(List<String> values) {
    return PlannerRowDigest.canonicalJson(new ArrayList<>(values));
  }

  private static <T> T call(String function, Supplier<T> body) {
    try {
      return body.get();
    } catch (DataAccessException e) {
      throw JdbcSupport.refused(function, e);
    }
  }

  static IncidentRow mapIncident(ResultSet rs) throws SQLException {
    long position = rs.getLong("stream_position");
    Long streamPosition = rs.wasNull() ? null : position;
    List<String> refs = new ArrayList<>();
    Array array = rs.getArray("refs");
    if (array != null) {
      for (Object o : (Object[]) array.getArray()) {
        refs.add((String) o);
      }
    }
    return new IncidentRow(
        JdbcSupport.uuid(rs, "id"),
        rs.getString("consumer_name"),
        JdbcSupport.uuid(rs, "user_id"),
        IncidentKind.valueOf(rs.getString("kind")),
        streamPosition,
        JdbcSupport.uuid(rs, "event_id"),
        rs.getString("event_type"),
        rs.getString("detail"),
        refs,
        rs.getString("payload_digest"),
        JdbcSupport.instant(rs, "recorded_at"));
  }
}
