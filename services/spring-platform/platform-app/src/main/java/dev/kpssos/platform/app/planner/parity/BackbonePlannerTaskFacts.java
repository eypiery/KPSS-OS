package dev.kpssos.platform.app.planner.parity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.planner.parity.PlannerRecordedFactPort;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-K — the read-only {@link PlannerRecordedFactPort} of the parity CLI over the local event backbone ({@code
 * platform_event_backbone}, DB {@code kpss_platform_backbone}; transport infrastructure, not a bounded-context schema):
 * every {@code planner.task.state.changed} v1 envelope whose {@code aggregateId} is the learner, in ascending {@code
 * aggregateVersion}. {@code SELECT} only, over a pool the caller owns (a narrow read-only role).
 *
 * <p>Fail closed: an envelope that is not a well-formed {@code learner_planner_facts} task fact of this learner (wrong
 * type / aggregate, a payload user that is not the aggregate, a missing or mistyped field), or two different envelopes at
 * one stream position, is an {@link IllegalStateException} naming the backbone row by its event id only, never a skip.
 */
public final class BackbonePlannerTaskFacts implements PlannerRecordedFactPort {

  static final String EVENT_TYPE = "planner.task.state.changed";
  static final String AGGREGATE_TYPE = "learner_planner_facts";

  private final JdbcClient jdbc;
  private final ObjectMapper json;

  public BackbonePlannerTaskFacts(DataSource backboneReader, ObjectMapper json) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(backboneReader, "backboneReader"));
    this.json = Objects.requireNonNull(json, "json");
  }

  private record Row(String eventId, String envelope) {}

  @Override
  public List<RecordedTaskFact> taskFactsOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    List<Row> rows =
        jdbc.sql(
                "SELECT event_id::text AS event_id, envelope::text AS envelope FROM platform_event_backbone"
                    + " WHERE event_type = ? AND envelope->>'aggregateId' = ? ORDER BY event_id")
            .params(EVENT_TYPE, userId.toString())
            .query((rs, n) -> new Row(rs.getString("event_id"), rs.getString("envelope")))
            .list();
    Map<Long, String> eventAtPosition = new HashMap<>();
    List<RecordedTaskFact> facts = new ArrayList<>();
    for (Row row : rows) {
      RecordedTaskFact fact = parse(row, userId);
      String previous = eventAtPosition.putIfAbsent(fact.streamPosition(), row.eventId());
      if (previous != null) {
        throw new IllegalStateException("two backbone envelopes at stream position " + fact.streamPosition() + " (" + previous + ", " + row.eventId() + ")");
      }
      facts.add(fact);
    }
    facts.sort(Comparator.comparingLong(RecordedTaskFact::streamPosition));
    return List.copyOf(facts);
  }

  RecordedTaskFact parse(Row row, UUID userId) {
    JsonNode e;
    try {
      e = json.readTree(row.envelope());
    } catch (IOException ex) {
      throw invalid(row, "not JSON");
    }
    if (!EVENT_TYPE.equals(text(e, "type", row, false)) || !AGGREGATE_TYPE.equals(text(e, "aggregateType", row, false))) {
      throw invalid(row, "not a learner_planner_facts task fact");
    }
    if (!userId.toString().equals(text(e, "aggregateId", row, false))) {
      throw invalid(row, "aggregateId is not the learner");
    }
    JsonNode p = e.get("payload");
    if (p == null || !p.isObject() || !userId.toString().equals(text(p, "userId", row, false))) {
      throw invalid(row, "payload.userId is not the aggregate");
    }
    long position = integral(e, "aggregateVersion", row);
    JsonNode carry = p.get("carryInput");
    CarryInput carryInput = null;
    if (carry != null && !carry.isNull()) {
      Long target = carry.hasNonNull("targetQuestionsBefore") ? integral(carry, "targetQuestionsBefore", row) : null;
      carryInput = new CarryInput(integral(carry, "completedQuestions", row), Math.toIntExact(integral(carry, "carryCountBefore", row)),
          target == null ? null : Math.toIntExact(target));
    }
    JsonNode reconcile = p.get("reconcileInput");
    Long progressTotal = reconcile == null || reconcile.isNull() ? null : integral(reconcile, "progressTotal", row);
    Long target = p.hasNonNull("targetQuestions") ? integral(p, "targetQuestions", row) : null;
    try {
      return new RecordedTaskFact(
          position,
          text(e, "correlationId", row, false),
          text(p, "cause", row, false),
          UUID.fromString(text(p, "taskId", row, false)),
          UUID.fromString(text(p, "programDayId", row, false)),
          p.hasNonNull("carriedFromTaskId") ? UUID.fromString(text(p, "carriedFromTaskId", row, false)) : null,
          text(p, "type", row, false),
          text(p, "status", row, false),
          target == null ? null : Math.toIntExact(target),
          Math.toIntExact(integral(p, "carryCount", row)),
          text(p, "completedAt", row, true),
          carryInput,
          progressTotal);
    } catch (IllegalArgumentException | ArithmeticException ex) {
      throw invalid(row, "a field is out of range");
    }
  }

  private static String text(JsonNode n, String field, Row row, boolean nullable) {
    JsonNode v = n.get(field);
    if (v == null || v.isNull()) {
      if (nullable) {
        return null;
      }
      throw invalid(row, field + " is missing");
    }
    if (!v.isTextual()) {
      throw invalid(row, field + " is not a string");
    }
    return v.textValue();
  }

  private static long integral(JsonNode n, String field, Row row) {
    JsonNode v = n.get(field);
    if (v == null || !v.isIntegralNumber() || !v.canConvertToLong()) {
      throw invalid(row, field + " is not an integer");
    }
    return v.longValue();
  }

  private static IllegalStateException invalid(Row row, String reason) {
    return new IllegalStateException("backbone envelope " + row.eventId() + ": " + reason);
  }
}
