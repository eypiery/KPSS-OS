package dev.kpssos.platform.questionbank.derivation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionBankGoldens;
import dev.kpssos.platform.questionbank.domain.QuestionDraft;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Test-only access to the W5-M golden vectors ({@code contracts/conformance/question-delivery.artifacts.v1.golden.json}),
 * the same file the TypeScript leak suite reads.
 */
final class DeliveryGoldens {

  static final ObjectMapper JSON = QuestionBankGoldens.JSON;
  static final JsonNode ARTIFACTS = QuestionBankGoldens.golden("question-delivery.artifacts.v1.golden.json");

  private DeliveryGoldens() {}

  /** Mints a scenario's {@code input} exactly as the W5-L publish would (optionally overriding the correct position). */
  static PublishedQuestionVersion mint(JsonNode input, Integer correctPosition) {
    JsonNode draftNode = input.get("draft");
    if (correctPosition != null) {
      draftNode = ((ObjectNode) draftNode.deepCopy()).put("correctOptionPosition", correctPosition);
    }
    return PublishedQuestionVersion.mint(
        UUID.fromString(input.get("questionId").asText()),
        QuestionSubject.fromWire(input.get("subject").asText()),
        QuestionOrigin.valueOf(input.get("origin").asText()),
        input.get("publishSequence").asInt(),
        QuestionDraft.fromJson(draftNode),
        Instant.parse(input.get("publishedAt").asText()));
  }

  /** A golden learner-safe version row as the domain record. */
  static LearnerSafeQuestionVersion version(JsonNode v) {
    List<DeliveryOption> options = new ArrayList<>();
    for (JsonNode o : v.get("options")) options.add(new DeliveryOption(UUID.fromString(o.get("id").asText()), o.get("text").asText()));
    List<UUID> concepts = new ArrayList<>();
    for (JsonNode c : v.get("conceptIds")) concepts.add(UUID.fromString(c.asText()));
    return new LearnerSafeQuestionVersion(
        UUID.fromString(v.get("questionVersionId").asText()),
        UUID.fromString(v.get("questionId").asText()),
        v.get("publishSequence").asInt(),
        QuestionOrigin.valueOf(v.get("origin").asText()),
        QuestionSubject.fromWire(v.get("subject").asText()),
        v.get("stem").asText(),
        options,
        v.get("difficulty").isNull() ? null : Difficulty.fromWire(v.get("difficulty").asText()),
        concepts,
        RationaleReleasePolicy.fromWire(v.get("rationaleReleasePolicy").asText()),
        v.get("releasedRationale").isNull() ? null : v.get("releasedRationale").asText(),
        v.get("contentHash").asText(),
        Instant.parse(v.get("publishedAt").asText()));
  }

  /** A golden secret row as the domain record. */
  static QuestionVersionSecretRecord secret(JsonNode s) {
    return new QuestionVersionSecretRecord(
        UUID.fromString(s.get("questionVersionId").asText()),
        UUID.fromString(s.get("answerKey").get("correctOptionId").asText()),
        s.get("rubric").isNull() ? null : (ObjectNode) s.get("rubric"),
        s.get("unreleasedRationale").isNull() ? null : s.get("unreleasedRationale").asText());
  }

  static JsonNode tree(Object value) {
    return JSON.valueToTree(value);
  }

  static String text(Object value) {
    try {
      return JSON.writeValueAsString(value);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }
}
