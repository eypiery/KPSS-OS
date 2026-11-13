package dev.kpssos.platform.knowledgeengine.shadow;

import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineModule;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineSchema;
import java.sql.SQLException;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * {@link KeShadowStore} over the V018 objects, through the Knowledge Engine RUNTIME DataSource only (context
 * {@value KnowledgeEngineModule#CONTEXT_NAME}). Every write is a call of a V018 SECURITY DEFINER function — the runtime
 * role holds no raw INSERT / UPDATE / DELETE on the receipt, cursor, incident or report tables; reads are plain SELECTs.
 * Every value is a bound parameter.
 */
public final class PostgresKeShadowStore implements KeShadowStore {

  static final int MAX_DETAIL = 2000;
  static final int MAX_ROW_IDS = 200;
  static final int MAX_ROW_ID = 512;

  private static final String CURSOR_COLUMNS =
      "consumer_name, stream_key, base_run_key, base_watermark, applied_sequence, last_event_id::text AS last_event_id, status,"
          + " halted_incident_id::text AS halted_incident_id, applied_count, unresolved_actor_count, rebase_count";

  private static final RowMapper<KeShadowCursor> CURSOR =
      (rs, n) ->
          new KeShadowCursor(
              rs.getString("consumer_name"),
              rs.getString("stream_key"),
              rs.getString("base_run_key"),
              rs.getLong("base_watermark"),
              rs.getLong("applied_sequence"),
              uuidOrNull(rs.getString("last_event_id")),
              rs.getString("status"),
              uuidOrNull(rs.getString("halted_incident_id")),
              rs.getLong("applied_count"),
              rs.getLong("unresolved_actor_count"),
              rs.getInt("rebase_count"));

  private static final RowMapper<Receipt> RECEIPT =
      (rs, n) -> new Receipt(UUID.fromString(rs.getString("event_id")), rs.getLong("sequence"), rs.getString("op"), rs.getString("payload_digest"));

  private final JdbcClient jdbc;

  public PostgresKeShadowStore(ContextBoundDataSource runtime) {
    Objects.requireNonNull(runtime, "runtime");
    if (!KnowledgeEngineModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the shadow store runs only on the " + KnowledgeEngineModule.CONTEXT_NAME + " DataSource");
    }
    KnowledgeEngineSchema.requireCanonical(runtime.schema());
    this.jdbc = runtime.jdbc();
  }

  @Override
  public KeShadowCursor open(ShadowConsumerName consumer, String streamKey) {
    try {
      return jdbc.sql("SELECT " + CURSOR_COLUMNS + " FROM knowledge_engine.shadow_open_cursor(?, ?)")
          .params(consumer.value(), streamKey)
          .query(CURSOR)
          .single();
    } catch (DataAccessException e) {
      String state = sqlState(e);
      if ("KS001".equals(state)) {
        throw new KeShadowNotReadyException("the knowledge engine backfill is in progress or has never completed", e);
      }
      if ("KS002".equals(state)) {
        throw new KeShadowNotReadyException("the latest completed backfill watermark is below the applied sequence", e);
      }
      throw e;
    }
  }

  @Override
  public KeShadowCursor claim(ShadowConsumerName consumer, String streamKey) {
    try {
      return jdbc.sql("SELECT " + CURSOR_COLUMNS + " FROM knowledge_engine.shadow_claim_cursor(?, ?)")
          .params(consumer.value(), streamKey)
          .query(CURSOR)
          .single();
    } catch (DataAccessException e) {
      throw notReadyOr(e);
    }
  }

  /** KS001 (a backfill run is in progress, or the stream's base run is no longer the latest completed one) → not ready. */
  private static RuntimeException notReadyOr(DataAccessException e) {
    if ("KS001".equals(sqlState(e))) {
      return new KeShadowNotReadyException("a knowledge engine backfill started or completed after the stream was opened", e);
    }
    return e;
  }

  @Override
  public Optional<KeShadowCursor> find(ShadowConsumerName consumer, String streamKey) {
    return jdbc.sql("SELECT " + CURSOR_COLUMNS + " FROM knowledge_engine.knowledge_engine_apply_cursor WHERE consumer_name = ? AND stream_key = ?")
        .params(consumer.value(), streamKey)
        .query(CURSOR)
        .optional();
  }

  @Override
  public Optional<Receipt> receiptByEventId(ShadowConsumerName consumer, UUID eventId) {
    return jdbc.sql(
            "SELECT event_id::text AS event_id, sequence, op, payload_digest FROM knowledge_engine.knowledge_engine_shadow_receipt"
                + " WHERE consumer_name = ? AND event_id = ?::uuid")
        .params(consumer.value(), eventId.toString())
        .query(RECEIPT)
        .optional();
  }

  @Override
  public Optional<Receipt> receiptBySequence(ShadowConsumerName consumer, String streamKey, long sequence) {
    return jdbc.sql(
            "SELECT event_id::text AS event_id, sequence, op, payload_digest FROM knowledge_engine.knowledge_engine_shadow_receipt"
                + " WHERE consumer_name = ? AND stream_key = ? AND sequence = ?")
        .params(consumer.value(), streamKey, sequence)
        .query(RECEIPT)
        .optional();
  }

  @Override
  public boolean incidentRecorded(ShadowConsumerName consumer, UUID eventId, KeShadowIncidentKind kind) {
    return jdbc.sql(
            "SELECT EXISTS (SELECT 1 FROM knowledge_engine.parity_incident WHERE consumer_name = ? AND event_id = ?::uuid AND kind = ?)")
        .params(consumer.value(), eventId.toString(), kind.name())
        .query(Boolean.class)
        .single();
  }

  @Override
  public void recordApplied(ShadowConsumerName consumer, String streamKey, AppliedFact fact) {
    try {
      recordAppliedRow(consumer, streamKey, fact);
    } catch (DataAccessException e) {
      throw notReadyOr(e);
    }
  }

  private void recordAppliedRow(ShadowConsumerName consumer, String streamKey, AppliedFact fact) {
    jdbc.sql("SELECT knowledge_engine.shadow_record_applied(?, ?, ?, ?::uuid, ?, ?, ?, ?, ?, ?)")
        .params(
            consumer.value(),
            streamKey,
            fact.sequence(),
            fact.eventId().toString(),
            fact.op(),
            fact.payloadDigest(),
            fact.verifiedEffects(),
            fact.mintedVersions(),
            fact.actorUnresolved(),
            fact.occurredAt().atOffset(ZoneOffset.UTC))
        .query(Long.class)
        .single();
  }

  @Override
  public UUID recordIncident(ShadowConsumerName consumer, String streamKey, IncidentRecord incident) {
    String id =
        jdbc.sql(
                "SELECT knowledge_engine.shadow_record_incident(?, ?, ?, ?, ?::uuid, ?, ?,"
                    + " ARRAY(SELECT jsonb_array_elements_text(?::jsonb)), ?)::text")
            .params(
                consumer.value(),
                streamKey,
                incident.kind().name(),
                incident.sequence(),
                incident.eventId() == null ? null : incident.eventId().toString(),
                incident.op(),
                boundedDetail(incident.detail()),
                rowIdsJson(incident.rowIds()),
                incident.payloadDigest())
            .query(String.class)
            .single();
    return UUID.fromString(id);
  }

  /** NUL-free (PostgreSQL text cannot hold U+0000), non-empty, at most {@value #MAX_DETAIL} chars. */
  static String boundedDetail(String detail) {
    String clean = detail == null ? "" : detail.replace('\u0000', ' ').strip();
    if (clean.isEmpty()) {
      clean = "no detail";
    }
    return clean.length() > MAX_DETAIL ? clean.substring(0, MAX_DETAIL) : clean;
  }

  /**
   * The incident row ids as a JSON array: the apply's {@code <table>\u0000<key>} identity becomes {@code <table>#<key>},
   * each at most {@value #MAX_ROW_ID} chars, at most {@value #MAX_ROW_IDS} entries.
   */
  static String rowIdsJson(List<String> rowIds) {
    ArrayNode array = JsonNodeFactory.instance.arrayNode();
    for (String rowId : rowIds) {
      if (array.size() == MAX_ROW_IDS) {
        break;
      }
      String clean = rowId.replace('\u0000', '#');
      array.add(clean.length() > MAX_ROW_ID ? clean.substring(0, MAX_ROW_ID) : clean);
    }
    return array.toString();
  }

  static String sqlState(DataAccessException e) {
    Throwable cause = e.getMostSpecificCause();
    return cause instanceof SQLException sql ? sql.getSQLState() : null;
  }

  private static UUID uuidOrNull(String value) {
    return value == null ? null : UUID.fromString(value);
  }
}
