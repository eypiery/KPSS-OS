package dev.kpssos.platform.assessment.pinning;

import static dev.kpssos.platform.assessment.pinning.PinningFakes.envelope;
import static dev.kpssos.platform.assessment.pinning.PinningFakes.hash;
import static dev.kpssos.platform.assessment.pinning.PinningFakes.message;
import static dev.kpssos.platform.assessment.pinning.PinningFakes.uuid;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/** W9-S — the fail-closed parse of a {@code question_bank.question_version.published} v1 backbone row. */
class PublishedQuestionEventTest {

  private static ObjectNode good() {
    return envelope(uuid(201), uuid(1), uuid(101), 3, hash("v1"));
  }

  private static PublishedQuestionEvent parse(ObjectNode e) {
    return PublishedQuestionEvent.parse(message(uuid(201), 10, e), PinningFakes.JSON);
  }

  private static void refused(Consumer<ObjectNode> tamper) {
    ObjectNode e = good();
    tamper.accept(e);
    assertThatThrownBy(() -> parse(e)).isInstanceOf(InvalidPinningEventException.class);
  }

  @Test
  void aWellFormedEnvelopeYieldsTheVersionIdentityAndHash() {
    PublishedQuestionEvent ev = parse(good());
    assertThat(ev).isEqualTo(new PublishedQuestionEvent(uuid(201).toString(), uuid(1), uuid(101), 3, hash("v1")));
  }

  @Test
  void everyMalformedFieldIsRefused() {
    refused(e -> e.put("type", "question_bank.question_version.retracted"));
    refused(e -> e.put("version", "2.0.0"));
    refused(e -> e.put("aggregateType", "question"));
    refused(e -> e.put("aggregateId", uuid(999).toString()));
    refused(e -> e.put("aggregateVersion", 4));
    refused(e -> e.put("eventId", uuid(999).toString()));
    refused(e -> e.remove("payload"));
    refused(e -> ((ObjectNode) e.get("payload")).put("questionVersionId", "0000000A-0000-4000-8000-00000000000B"));
    refused(e -> ((ObjectNode) e.get("payload")).put("questionId", "not-a-uuid"));
    refused(e -> ((ObjectNode) e.get("payload")).put("publishSequence", 0));
    refused(e -> ((ObjectNode) e.get("payload")).put("publishSequence", "3"));
    refused(e -> ((ObjectNode) e.get("payload")).put("contentHash", hash("v1").toUpperCase()));
    refused(e -> ((ObjectNode) e.get("payload")).remove("contentHash"));
  }

  @Test
  void aRowOfAnotherTypeOrNonJsonIsRefused() {
    PinningBackboneMessage otherType =
        new PinningBackboneMessage(uuid(201).toString(), "knowledge_engine.content_version.published", good().toString(), Instant.EPOCH, 10);
    assertThatThrownBy(() -> PublishedQuestionEvent.parse(otherType, PinningFakes.JSON)).isInstanceOf(InvalidPinningEventException.class);
    PinningBackboneMessage notJson =
        new PinningBackboneMessage(uuid(201).toString(), PublishedQuestionEvent.EVENT_TYPE, "{not json", Instant.EPOCH, 10);
    assertThatThrownBy(() -> PublishedQuestionEvent.parse(notJson, PinningFakes.JSON)).isInstanceOf(InvalidPinningEventException.class);
  }

  @Test
  void theMessageAndTheCopyNeverPrintContent() {
    assertThat(message(uuid(201), 10, good()).toString()).doesNotContain("payload").doesNotContain(hash("v1"));
    PinnableQuestion q = new PinnableQuestion(uuid(1), uuid(101), 1, hash("v1"), "tarih", "{\"stem\":\"secret stem\"}", uuid(501));
    assertThat(q.toString()).doesNotContain("secret stem").doesNotContain(uuid(501).toString());
  }
}
