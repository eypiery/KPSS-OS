package dev.kpssos.platform.learning.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import dev.kpssos.platform.learning.application.LearningFact;
import java.nio.file.Files;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-F — the envelope validation (WAVE7_EXECUTION_BRIEF §4 W7-F): C's conformance goldens (every accepted vector is
 * accepted, every rejected vector rejected), the T22 degraded envelope accepted and mirrored exactly, and the three
 * named rejections (one unknown property, a missing {@code required} field, a 25-code-point code). Rejection messages
 * never quote an envelope value.
 */
class LearningFactEnvelopeValidatorTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final List<String> GOLDENS =
      List.of(
          "progress.topic-progress-changed.v1.golden.json",
          "progress.wrong-answer-changed.v1.golden.json",
          "progress.sr-review-recorded.v1.golden.json",
          "progress.study-session-state-changed.v1.golden.json",
          "progress.sr-item-state-changed.v1.golden.json");

  private final LearningFactEnvelopeValidator validator = new LearningFactEnvelopeValidator();

  private static JsonNode golden(String name) throws Exception {
    return JSON.readTree(Files.readString(W7fRepoFiles.conformance(name)));
  }

  private static LearningBackboneMessage message(String eventType, JsonNode envelope) {
    String eventId = envelope.path("eventId").isTextual() ? envelope.path("eventId").asText() : UUID.randomUUID().toString();
    return new LearningBackboneMessage(eventId, eventType, CanonicalJson.canonicalize(envelope), Instant.now(), 1L);
  }

  @Test
  void everyAcceptedGoldenVectorIsAcceptedAndEveryRejectedOneRejected() throws Exception {
    int accepted = 0;
    int rejected = 0;
    List<String> wrong = new ArrayList<>();
    for (String name : GOLDENS) {
      JsonNode g = golden(name);
      String type = g.path("contract").asText();
      for (JsonNode v : g.path("vectors")) {
        try {
          LearningFact fact = validator.validate(message(type, v.path("envelope")));
          assertThat(fact.eventType()).isEqualTo(type);
          accepted++;
        } catch (InvalidLearningEnvelopeException e) {
          wrong.add(name + " vector " + v.path("name").asText() + " rejected: " + e.reason());
        }
      }
      for (JsonNode v : g.path("rejected")) {
        try {
          validator.validate(message(type, v.path("envelope")));
          wrong.add(name + " rejected vector " + v.path("name").asText() + " was accepted");
        } catch (InvalidLearningEnvelopeException e) {
          rejected++;
        }
      }
      // the max-size golden is a valid envelope too
      JsonNode max = golden(name.replace(".golden.json", ".max-size.golden.json"));
      validator.validate(message(type, max.path("envelope")));
      accepted++;
    }
    assertThat(wrong).isEmpty();
    assertThat(accepted).isGreaterThanOrEqualTo(29);
    assertThat(rejected).isGreaterThanOrEqualTo(100);
  }

  @Test
  void aT22DegradedSrItemEnvelopeIsAcceptedWithItsExactValues() {
    UUID user = UUID.randomUUID();
    ObjectNode env = LearningFacts.srItem(user, 1, UUID.randomUUID(), "", "turev", null, -5, "UNREPRESENTABLE", "bilinmeyen-durum", 99);
    LearningFact fact = validator.validate(LearningFacts.message(env, 1L));
    LearningFact.SrItemStateChanged item = (LearningFact.SrItemStateChanged) fact;
    assertThat(item.payload().getState().getRefType()).isEmpty();
    assertThat(item.payload().getState().getNextReviewDate()).isEqualTo("UNREPRESENTABLE");
    assertThat(item.payload().getState().getLapseCount()).isEqualTo(-5);
    assertThat(item.payload().getState().getStatus()).isEqualTo("bilinmeyen-durum");
    assertThat(item.payload().getState().getCurrentStep()).isEqualTo(99);
    assertThat(fact.userId()).isEqualTo(user);
    assertThat(fact.sequence()).isEqualTo(1);
    assertThat(fact.payloadDigest()).matches("^[0-9a-f]{64}$");
  }

  @Test
  void anUnknownPayloadPropertyIsRejected() {
    ObjectNode env = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    ((ObjectNode) env.path("payload").path("state")).put("smuggled", "x");
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(env, 1L)))
        .isInstanceOf(InvalidLearningEnvelopeException.class)
        .hasMessageContaining("unknown property payload.state.smuggled");
  }

  @Test
  void aMissingRequiredPropertyIsRejectedEvenWhenItIsAPrimitive() {
    ObjectNode env = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    ((ObjectNode) env.path("payload").path("state")).remove("lapseCount");
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(env, 1L)))
        .isInstanceOf(InvalidLearningEnvelopeException.class)
        .hasMessageContaining("missing required property payload.state.lapseCount");
    ObjectNode noTopic = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    ((ObjectNode) noTopic.path("payload").path("state")).remove("topicId");
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(noTopic, 1L))).isInstanceOf(InvalidLearningEnvelopeException.class);
    ObjectNode noVersion = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    noVersion.remove("aggregateVersion");
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(noVersion, 1L)))
        .hasMessageContaining("missing required envelope key aggregateVersion");
  }

  @Test
  void a25CodePointCodeIsRejectedAnd24IsAccepted() {
    String twentyFour = "ğ".repeat(24);
    ObjectNode ok = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), twentyFour, "turev", null, 0, "2026-01-02", "aktif", 1);
    validator.validate(LearningFacts.message(ok, 1L));
    String fourByte = "😀".repeat(24); // 24 code points, 48 UTF-16 units
    ObjectNode ok4 = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", fourByte, 1);
    validator.validate(LearningFacts.message(ok4, 1L));
    ObjectNode bad = LearningFacts.srItem(UUID.randomUUID(), 1, UUID.randomUUID(), twentyFour + "x", "turev", null, 0, "2026-01-02", "aktif", 1);
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(bad, 1L)))
        .isInstanceOf(InvalidLearningEnvelopeException.class)
        .hasMessageContaining("payload.state.refType exceeds 24 code points")
        .hasMessageNotContaining(twentyFour);
  }

  @Test
  void theEnvelopeIdentityMustMatchTheBackboneRowAndThePayload() {
    UUID user = UUID.randomUUID();
    ObjectNode env = LearningFacts.srItem(user, 3, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    LearningBackboneMessage good = LearningFacts.message(env, 1L);
    assertThat(validator.validate(good).sequence()).isEqualTo(3);
    LearningBackboneMessage otherId = new LearningBackboneMessage(UUID.randomUUID().toString(), good.eventType(), good.envelopeJson(), Instant.now(), 1L);
    assertThatThrownBy(() -> validator.validate(otherId)).hasMessageContaining("backbone event_id");
    LearningBackboneMessage otherType = new LearningBackboneMessage(good.eventId(), "topic.progress.changed", good.envelopeJson(), Instant.now(), 1L);
    assertThatThrownBy(() -> validator.validate(otherType)).hasMessageContaining("backbone event_type");
    ObjectNode foreign = env.deepCopy();
    foreign.put("aggregateId", UUID.randomUUID().toString());
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(foreign, 1L))).hasMessageContaining("aggregateId differs from payload.userId");
    // the envelope stays a tolerant reader: an unknown ENVELOPE key is accepted
    ObjectNode extra = env.deepCopy();
    extra.put("futureEnvelopeField", "x");
    assertThat(validator.validate(LearningFacts.message(extra, 1L)).userId()).isEqualTo(user);
    // not JSON at all
    LearningBackboneMessage garbage = new LearningBackboneMessage(good.eventId(), good.eventType(), "{not json", Instant.now(), 1L);
    assertThatThrownBy(() -> validator.validate(garbage)).isInstanceOf(InvalidLearningEnvelopeException.class);
  }

  @Test
  void anInvalidEnvelopeIsAttributedByAggregateIdElseByPayloadUserIdElseToNoLearner() {
    UUID user = UUID.randomUUID();
    ObjectNode env = LearningFacts.srItem(user, 3, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    assertThat(LearningFactEnvelopeValidator.attribution(LearningFacts.message(env, 1L)))
        .isEqualTo(new LearningFactEnvelopeValidator.Attribution(user, LearningFactEnvelopeValidator.AttributionSource.AGGREGATE_ID));

    // a valid aggregateId wins over a different payload.userId (the row sits on the aggregateId stream)
    UUID stream = UUID.randomUUID();
    ObjectNode foreign = env.deepCopy();
    foreign.put("aggregateId", stream.toString());
    assertThat(LearningFactEnvelopeValidator.attribution(LearningFacts.message(foreign, 1L)))
        .isEqualTo(new LearningFactEnvelopeValidator.Attribution(stream, LearningFactEnvelopeValidator.AttributionSource.AGGREGATE_ID));

    // missing, malformed, non-string or null aggregateId: payload.userId names the learner
    ObjectNode missing = env.deepCopy();
    missing.remove("aggregateId");
    ObjectNode malformed = env.deepCopy();
    malformed.put("aggregateId", "not-a-uuid");
    ObjectNode numeric = env.deepCopy();
    numeric.put("aggregateId", 7);
    ObjectNode nulled = env.deepCopy();
    nulled.putNull("aggregateId");
    for (ObjectNode e : List.of(missing, malformed, numeric, nulled)) {
      LearningBackboneMessage m = LearningFacts.message(e, 1L);
      assertThatThrownBy(() -> validator.validate(m)).isInstanceOf(InvalidLearningEnvelopeException.class);
      assertThat(LearningFactEnvelopeValidator.attribution(m))
          .isEqualTo(new LearningFactEnvelopeValidator.Attribution(user, LearningFactEnvelopeValidator.AttributionSource.PAYLOAD_USER_ID));
      assertThat(LearningFactEnvelopeValidator.attributableUser(m)).isEqualTo(user);
    }

    // neither field usable, no payload object, not JSON: no learner
    ObjectNode neither = missing.deepCopy();
    ((ObjectNode) neither.path("payload")).put("userId", "not-a-uuid");
    ObjectNode noPayload = missing.deepCopy();
    noPayload.put("payload", "x");
    for (ObjectNode e : List.of(neither, noPayload)) {
      assertThat(LearningFactEnvelopeValidator.attribution(LearningFacts.message(e, 1L))).isNull();
      assertThat(LearningFactEnvelopeValidator.attributableUser(LearningFacts.message(e, 1L))).isNull();
    }
    LearningBackboneMessage garbage = new LearningBackboneMessage(UUID.randomUUID().toString(), "sr.item.state.changed", "{not json", Instant.now(), 1L);
    assertThat(LearningFactEnvelopeValidator.attribution(garbage)).isNull();
    LearningBackboneMessage array = new LearningBackboneMessage(UUID.randomUUID().toString(), "sr.item.state.changed", "[1]", Instant.now(), 1L);
    assertThat(LearningFactEnvelopeValidator.attribution(array)).isNull();
  }

  @Test
  void theCouplingIsEnforcedBothWays() {
    UUID user = UUID.randomUUID();
    ObjectNode tombstone = LearningFacts.srItemDeleted(user, 2, UUID.randomUUID());
    validator.validate(LearningFacts.message(tombstone, 1L));
    ObjectNode deletedWithState = LearningFacts.srItem(user, 2, UUID.randomUUID(), "konu", "turev", null, 0, "2026-01-02", "aktif", 1);
    ((ObjectNode) deletedWithState.path("payload")).put("deleted", true);
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(deletedWithState, 1L))).hasMessageContaining("must be null iff");
    ObjectNode removedWithReview = LearningFacts.srReview(user, 2, UUID.randomUUID(), UUID.randomUUID(), "hatirladim", 1, 3, "2026-01-01T00:00:00.000000Z");
    ((ObjectNode) removedWithReview.path("payload")).put("change", "removed");
    assertThatThrownBy(() -> validator.validate(LearningFacts.message(removedWithReview, 1L))).hasMessageContaining("must be null iff");
  }
}
