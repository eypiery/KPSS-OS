package dev.kpssos.platform.assessment.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

/**
 * W9-E bite proof of {@link ContractSchemaValidator} against COMMITTED contract files, so the W9-C check cannot be a
 * validator that accepts everything: it accepts a conforming {@code assessment.exam.changed} v1 envelope (the event W9-C
 * models its envelope on) and rejects closed-object, {@code oneOf}, exact {@code multipleOf}, envelope-base and
 * unsupported-keyword violations. Values are synthetic test literals.
 */
class ContractSchemaValidatorTest {

  private static final String EXAM_CHANGED = "contracts/schema/events/assessment-exam-changed.v1.json";
  private final ContractSchemaValidator schemas = new ContractSchemaValidator();

  private static ObjectNode envelope(String payload) {
    return (ObjectNode)
        ContractSchemaValidator.readExact(
            "{\"eventId\":\"00000000-0000-4000-8000-0000000c0001\",\"type\":\"assessment.exam.changed\",\"version\":\"1.0.0\","
                + "\"occurredAt\":\"2026-11-20T10:15:30.123456Z\",\"traceId\":\"w9e-trace\",\"producer\":\"kpss-exams-api\","
                + "\"payload\":" + payload + ",\"correlationId\":\"w9e-corr\",\"causationId\":null,\"aggregateType\":\"learner_exams\","
                + "\"aggregateId\":\"00000000-0000-4000-8000-0000000c0002\",\"aggregateVersion\":1}");
  }

  private static final String TOMBSTONE =
      "{\"userId\":\"00000000-0000-4000-8000-0000000c0002\",\"examId\":\"00000000-0000-4000-8000-0000000c0003\",\"deleted\":true}";

  private static String live(String net) {
    return "{\"userId\":\"00000000-0000-4000-8000-0000000c0002\",\"examId\":\"00000000-0000-4000-8000-0000000c0003\",\"deleted\":false,"
        + "\"date\":\"2026-11-20\",\"createdAt\":\"2026-11-20T10:15:30.123456Z\",\"type\":\"genel_deneme\",\"totalQuestions\":120,"
        + "\"subjectResults\":[{\"subjectId\":\"matematik\",\"correct\":10,\"wrong\":4,\"blank\":6,\"net\":" + net + "}]}";
  }

  @Test
  void conformingEnvelopesOfACommittedEventContractAreAccepted() {
    assertThat(schemas.validate(envelope(TOMBSTONE), EXAM_CHANGED)).isEmpty();
    assertThat(schemas.validate(envelope(live("9.00")), EXAM_CHANGED)).isEmpty();
    assertThat(schemas.validate(envelope(live("-1.25")), EXAM_CHANGED)).isEmpty();
    assertThat(schemas.validate(envelope(TOMBSTONE), ContractSchemaValidator.ENRICHED_ENVELOPE)).isEmpty();
  }

  @Test
  void violationsOfTheCommittedContractAreRejected() {
    // closed tombstone: an undeclared key breaks both oneOf branches
    ObjectNode extra = envelope(TOMBSTONE);
    ((ObjectNode) extra.get("payload")).put("name", "x");
    assertThat(schemas.validate(extra, EXAM_CHANGED)).isNotEmpty();
    // exact multipleOf 0.01 (1.15 is exact here, 1.155 is not a multiple)
    assertThat(schemas.validate(envelope(live("1.15")), EXAM_CHANGED)).isEmpty();
    assertThat(schemas.validate(envelope(live("1.155")), EXAM_CHANGED)).anyMatch(v -> v.contains("multipleOf"));
    // const discriminants and envelope base
    ObjectNode wrongType = envelope(TOMBSTONE);
    wrongType.put("type", "assessment.exam.other");
    assertThat(schemas.validate(wrongType, EXAM_CHANGED)).anyMatch(v -> v.contains("const"));
    ObjectNode badId = envelope(TOMBSTONE);
    badId.put("eventId", "not-a-uuid");
    assertThat(schemas.validate(badId, ContractSchemaValidator.ENRICHED_ENVELOPE)).isNotEmpty();
    ObjectNode noTrace = envelope(TOMBSTONE);
    noTrace.remove("traceId");
    assertThat(schemas.validate(noTrace, ContractSchemaValidator.ENRICHED_ENVELOPE)).anyMatch(v -> v.contains("missing required traceId"));
    ObjectNode badTime = envelope(TOMBSTONE);
    badTime.put("occurredAt", "2026-11-20 10:15:30");
    assertThat(schemas.validate(badTime, ContractSchemaValidator.ENRICHED_ENVELOPE)).anyMatch(v -> v.contains("date-time"));
    ObjectNode nullTraceparent = envelope(TOMBSTONE);
    nullTraceparent.putNull("traceparent");
    assertThat(schemas.validate(nullTraceparent, ContractSchemaValidator.ENRICHED_ENVELOPE)).isNotEmpty();
  }

  @Test
  void anUnsupportedKeywordFormatOrMissingReferenceFailsClosed() {
    JsonNode any = ContractSchemaValidator.readExact("{\"a\":1}");
    assertThat(schemas.validateInline(any, ContractSchemaValidator.readExact("{\"unevaluatedProperties\":false}")))
        .anyMatch(v -> v.contains("unsupported schema keyword"));
    assertThat(schemas.validateInline(ContractSchemaValidator.readExact("\"x\""), ContractSchemaValidator.readExact("{\"format\":\"email\"}")))
        .anyMatch(v -> v.contains("unsupported format"));
    assertThat(schemas.validate(any, "contracts/schema/events/w9e-no-such-contract.v1.json")).anyMatch(v -> v.contains("unresolvable $ref"));
  }
}
