package dev.kpssos.platform.questionbank.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionBankGoldens;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The outbox envelope the publish transaction appends is EXACTLY the golden valid event of its
 * scenario (the TypeScript test proves those events valid for the JSON Schema and the runtime
 * predicate), once serialized the way the foundation {@code OutboxStore} does.
 */
class QuestionVersionPublishedEventsTest {

  @Test
  void theEnvelopeOfEveryScenarioIsTheGoldenEvent() throws Exception {
    JsonNode vectors = QuestionBankGoldens.EVENT.get("vectors");
    assertThat(vectors.size()).isEqualTo(QuestionBankGoldens.EVENT.get("scenarios").size());
    for (JsonNode vec : vectors) {
      JsonNode golden = vec.get("event");
      PublishedQuestionVersion v = QuestionBankGoldens.mint(QuestionBankGoldens.scenario(vec.get("name").asText()));
      OutboxEnvelope envelope =
          QuestionVersionPublishedEvents.envelope(v, UUID.fromString(golden.get("eventId").asText()), golden.get("correlationId").asText());
      NeutralEnvelopes.requireStrict(envelope);
      ObjectNode serialized = QuestionBankGoldens.JSON.valueToTree(NeutralEnvelopes.toNeutral(envelope));
      // the foundation backbone strips the optional-but-non-nullable trace context when absent
      serialized.remove("traceparent");
      serialized.remove("tracestate");
      // compare as parsed JSON text (the outbox stores text; a Long and an Integer 1 are the same JSON number)
      assertThat(QuestionBankGoldens.JSON.readTree(QuestionBankGoldens.JSON.writeValueAsString(serialized))).as(vec.get("name").asText()).isEqualTo(golden);
      assertThat(QuestionBankGoldens.JSON.writeValueAsString(serialized).getBytes(StandardCharsets.UTF_8).length).isLessThan(16_384 / 4);
    }
  }
}
