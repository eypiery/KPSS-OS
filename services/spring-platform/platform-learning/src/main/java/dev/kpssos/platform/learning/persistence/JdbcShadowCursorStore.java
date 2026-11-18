package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — JDBC {@link ShadowCursorStore}: every write goes through a V019 SECURITY DEFINER function (the runtime role has
 * no raw INSERT / UPDATE on the shadow tables). A refusal surfaces as {@link LearningStoreException} carrying the
 * function's SQLSTATE ({@code LS001} … {@code LS009}). Bind it to the RUNTIME pool: the backfill role has no EXECUTE on
 * any function ({@code LearningSchema.BACKFILL_FUNCTIONS} is empty).
 */
public final class JdbcShadowCursorStore implements ShadowCursorStore {

  private static final String CURSOR_COLUMNS =
      "consumer_name, user_id, base_run_key, base_watermark, applied_sequence, last_event_id, status, holding_since,"
          + " hold_passes, halted_incident_id, applied_count, rebase_count";

  private final JdbcClient jdbc;

  public JdbcShadowCursorStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public CursorRow open(String consumerName, UUID userId) {
    return call(
        "learning_shadow_open_cursor",
        () ->
            jdbc.sql("SELECT " + CURSOR_COLUMNS + " FROM learning.learning_shadow_open_cursor(:consumer, :user)")
                .param("consumer", consumerName)
                .param("user", userId)
                .query((rs, n) -> map(rs))
                .single());
  }

  @Override
  public CursorRow claim(String consumerName, UUID userId) {
    return call(
        "learning_shadow_claim_cursor",
        () ->
            jdbc.sql("SELECT " + CURSOR_COLUMNS + " FROM learning.learning_shadow_claim_cursor(:consumer, :user)")
                .param("consumer", consumerName)
                .param("user", userId)
                .query((rs, n) -> map(rs))
                .single());
  }

  @Override
  public long recordApplied(String consumerName, UUID userId, AppliedFact fact) {
    Objects.requireNonNull(fact, "fact");
    return call(
        "learning_shadow_record_applied",
        () ->
            jdbc.sql(
                    "SELECT learning.learning_shadow_record_applied(:consumer, :user, :position, :event, :type, :digest, "
                        + JdbcSupport.textArrayFromJson("keys") + ", :occurred)")
                .param("consumer", consumerName)
                .param("user", userId)
                .param("position", fact.streamPosition())
                .param("event", fact.eventId())
                .param("type", fact.eventType())
                .param("digest", fact.payloadDigest())
                .param("keys", JdbcSupport.textArrayJson(fact.affectedTopicKeys()))
                .param("occurred", JdbcSupport.ts(fact.occurredAt()))
                .query(Long.class)
                .single());
  }

  @Override
  public int recordHold(String consumerName, UUID userId) {
    return call(
        "learning_shadow_record_hold",
        () ->
            jdbc.sql("SELECT learning.learning_shadow_record_hold(:consumer, :user)")
                .param("consumer", consumerName)
                .param("user", userId)
                .query(Integer.class)
                .single());
  }

  @Override
  public UUID recordIncident(String consumerName, UUID userId, Incident incident) {
    Objects.requireNonNull(incident, "incident");
    return call(
        "learning_shadow_record_incident",
        () ->
            jdbc.sql(
                    "SELECT learning.learning_shadow_record_incident(:consumer, :user, :kind, CAST(:position AS bigint),"
                        + " CAST(:event AS uuid), CAST(:type AS text), :detail, " + JdbcSupport.textArrayFromJson("refs")
                        + ", CAST(:digest AS text))")
                .param("consumer", consumerName)
                .param("user", userId)
                .param("kind", incident.kind().name())
                .param("position", incident.streamPosition())
                .param("event", incident.eventId())
                .param("type", incident.eventType())
                .param("detail", incident.detail())
                .param("refs", JdbcSupport.textArrayJson(incident.refs()))
                .param("digest", incident.payloadDigest())
                .query(UUID.class)
                .single());
  }

  @Override
  public UUID recordConsumerIncident(String consumerName, ConsumerIncident incident) {
    Objects.requireNonNull(incident, "incident");
    return call(
        "learning_shadow_record_consumer_incident",
        () ->
            jdbc.sql(
                    "SELECT learning.learning_shadow_record_consumer_incident(:consumer, :kind, :event, :xid, CAST(:type AS text),"
                        + " :detail, CAST(:digest AS text))")
                .param("consumer", consumerName)
                .param("kind", incident.kind().name())
                .param("event", incident.backboneEventId())
                .param("xid", incident.backboneAppendXid())
                .param("type", incident.eventType())
                .param("detail", incident.detail())
                .param("digest", incident.payloadDigest())
                .query(UUID.class)
                .single());
  }

  @Override
  public UUID recordParityReport(ParityReport report) {
    Objects.requireNonNull(report, "report");
    return call(
        "learning_record_parity_report",
        () ->
            jdbc.sql(
                    "SELECT learning.learning_record_parity_report(:verdict, :compared, :notCompared, :drift, CAST(:summary AS jsonb),"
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
  public Optional<CursorRow> find(String consumerName, UUID userId) {
    return jdbc.sql(
            "SELECT " + CURSOR_COLUMNS + " FROM learning.learning_apply_cursor WHERE consumer_name = :consumer AND stream_key = :key")
        .param("consumer", consumerName)
        .param("key", userId.toString())
        .query((rs, n) -> map(rs))
        .optional();
  }

  private static <T> T call(String function, Supplier<T> body) {
    try {
      return body.get();
    } catch (DataAccessException e) {
      throw JdbcSupport.refused(function, e);
    }
  }

  static CursorRow map(ResultSet rs) throws SQLException {
    return new CursorRow(
        rs.getString("consumer_name"),
        JdbcSupport.uuid(rs, "user_id"),
        rs.getString("base_run_key"),
        rs.getLong("base_watermark"),
        rs.getLong("applied_sequence"),
        JdbcSupport.uuid(rs, "last_event_id"),
        CursorStatus.valueOf(rs.getString("status")),
        JdbcSupport.instant(rs, "holding_since"),
        rs.getInt("hold_passes"),
        JdbcSupport.uuid(rs, "halted_incident_id"),
        rs.getLong("applied_count"),
        rs.getInt("rebase_count"));
  }
}
