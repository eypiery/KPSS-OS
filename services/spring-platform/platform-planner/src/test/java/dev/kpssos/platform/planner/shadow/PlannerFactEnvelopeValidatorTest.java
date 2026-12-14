package dev.kpssos.platform.planner.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.planner.application.PlannerFact;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W8-F — {@link PlannerFactEnvelopeValidator} against EVERY W8-C conformance vector, read in place from {@code
 * contracts/conformance/planner.*.golden.json} (WAVE8_EXECUTION_BRIEF §4 W8-F "validates them with the WAVE6/7
 * Jackson-strict method against C's Java types"): each accepted vector (incl. both max-size goldens) yields a fact with
 * the envelope identity; each rejected vector and each digest-mismatch vector fails closed with a fixed reason that
 * carries no envelope value.
 */
class PlannerFactEnvelopeValidatorTest {

  private final PlannerFactEnvelopeValidator validator = new PlannerFactEnvelopeValidator();

  private static PlannerBackboneMessage message(JsonNode envelope) {
    String type = envelope.path("type").isTextual() ? envelope.path("type").asText() : PlannerFactEnvelopeValidator.TASK_STATE_CHANGED;
    String eventId = envelope.path("eventId").isTextual() ? envelope.path("eventId").asText() : UUID.randomUUID().toString();
    return new PlannerBackboneMessage(eventId, type, PlannerFacts.canonical((ObjectNode) envelope), Instant.now(), 7L);
  }

  private static List<JsonNode> envelopes(JsonNode golden, String list) {
    List<JsonNode> out = new ArrayList<>();
    golden.path(list).forEach(v -> out.add(v.get("envelope")));
    assertThat(out).as(list).isNotEmpty();
    return out;
  }

  @Test
  void every_accepted_golden_vector_validates_into_a_fact_with_its_envelope_identity() {
    List<JsonNode> accepted = new ArrayList<>();
    accepted.addAll(envelopes(W8fRepoFiles.readJson(W8fRepoFiles.TASK_GOLDEN), "vectors"));
    accepted.addAll(envelopes(W8fRepoFiles.readJson(W8fRepoFiles.DAY_GOLDEN), "vectors"));
    accepted.add(W8fRepoFiles.readJson(W8fRepoFiles.TASK_MAX_SIZE_GOLDEN).get("envelope"));
    accepted.add(W8fRepoFiles.readJson(W8fRepoFiles.DAY_MAX_SIZE_GOLDEN).get("envelope"));
    assertThat(accepted).hasSize(11 + 5 + 2);
    for (JsonNode envelope : accepted) {
      PlannerBackboneMessage m = message(envelope);
      PlannerFact fact = validator.validate(m);
      assertThat(fact.eventId()).isEqualTo(UUID.fromString(envelope.get("eventId").asText()));
      assertThat(fact.eventType()).isEqualTo(envelope.get("type").asText());
      assertThat(fact.userId()).isEqualTo(UUID.fromString(envelope.get("aggregateId").asText()));
      assertThat(fact.sequence()).isEqualTo(envelope.get("aggregateVersion").asLong());
      assertThat(fact.payloadDigest()).isEqualTo(PlannerFactEnvelopeValidator.digest(m.envelopeJson()));
      if (fact instanceof PlannerFact.TaskStateChanged t) {
        assertThat(t.payload().getRowSha256()).isEqualTo(envelope.at("/payload/rowSha256").asText());
        assertThat(t.payload().getCause().wireValue()).isEqualTo(envelope.at("/payload/cause").asText());
      } else {
        PlannerFact.ProgramDayStateChanged d = (PlannerFact.ProgramDayStateChanged) fact;
        assertThat(d.payload().getDayNumber()).isEqualTo(envelope.at("/payload/dayNumber").asLong());
        assertThat(d.payload().getPhase()).isEqualTo(envelope.at("/payload/phase").asText());
      }
    }
  }

  @Test
  void every_rejected_golden_vector_fails_closed() {
    int rejected = 0;
    for (String golden : List.of(W8fRepoFiles.TASK_GOLDEN, W8fRepoFiles.DAY_GOLDEN)) {
      for (JsonNode vector : W8fRepoFiles.readJson(golden).get("rejected")) {
        String name = vector.get("name").asText();
        assertThatThrownBy(() -> validator.validate(message(vector.get("envelope"))))
            .as(golden + " rejected " + name)
            .isInstanceOf(InvalidPlannerEnvelopeException.class);
        rejected++;
      }
    }
    assertThat(rejected).isEqualTo(39 + 28);
  }

  @Test
  void a_payload_whose_row_digest_disagrees_with_its_state_fails_closed() {
    int mismatches = 0;
    for (String golden : List.of(W8fRepoFiles.TASK_GOLDEN, W8fRepoFiles.DAY_GOLDEN)) {
      for (JsonNode vector : W8fRepoFiles.readJson(golden).get("digestMismatch")) {
        assertThatThrownBy(() -> validator.validate(message(vector.get("envelope"))))
            .as(vector.get("name").asText())
            .isInstanceOfSatisfying(
                InvalidPlannerEnvelopeException.class,
                e -> assertThat(e.reason()).isEqualTo("payload.rowSha256 does not match the canonical row state"));
        mismatches++;
      }
    }
    assertThat(mismatches).isEqualTo(3);
  }

  @Test
  void the_backbone_row_identity_must_equal_the_envelope_identity() {
    JsonNode envelope = W8fRepoFiles.readJson(W8fRepoFiles.TASK_GOLDEN).get("vectors").get(0).get("envelope");
    String text = PlannerFacts.canonical((ObjectNode) envelope);
    String eventId = envelope.get("eventId").asText();
    assertThatThrownBy(
            () -> validator.validate(new PlannerBackboneMessage(UUID.randomUUID().toString(), PlannerFactEnvelopeValidator.TASK_STATE_CHANGED, text, Instant.now(), 1)))
        .isInstanceOfSatisfying(InvalidPlannerEnvelopeException.class, e -> assertThat(e.reason()).contains("backbone event_id"));
    assertThatThrownBy(
            () -> validator.validate(new PlannerBackboneMessage(eventId, PlannerFactEnvelopeValidator.PROGRAM_DAY_STATE_CHANGED, text, Instant.now(), 1)))
        .isInstanceOfSatisfying(InvalidPlannerEnvelopeException.class, e -> assertThat(e.reason()).contains("backbone event_type"));
    assertThatThrownBy(() -> validator.validate(new PlannerBackboneMessage(eventId, PlannerFactEnvelopeValidator.TASK_STATE_CHANGED, "{not json", Instant.now(), 1)))
        .isInstanceOfSatisfying(InvalidPlannerEnvelopeException.class, e -> assertThat(e.reason()).isEqualTo("the envelope is not JSON"));
  }

  @Test
  void an_invalid_reason_names_a_field_path_never_an_envelope_value() {
    ObjectNode envelope = (ObjectNode) W8fRepoFiles.readJson(W8fRepoFiles.DAY_GOLDEN).get("vectors").get(0).get("envelope").deepCopy();
    String secret = "x".repeat(33) + "-phase-value";
    ((ObjectNode) envelope.get("payload")).put("phase", secret);
    assertThatThrownBy(() -> validator.validate(message(envelope)))
        .isInstanceOfSatisfying(
            InvalidPlannerEnvelopeException.class,
            e -> {
              assertThat(e.reason()).contains("payload.phase").doesNotContain(secret).doesNotContain("phase-value");
              assertThat(e.getMessage()).doesNotContain(envelope.at("/payload/userId").asText());
            });
  }

  @Test
  void the_payload_table_covers_both_types_and_only_the_closed_inputs_nest() {
    assertThat(PlannerFactEnvelopeValidator.PAYLOADS.keySet())
        .containsExactly(PlannerFactEnvelopeValidator.PROGRAM_DAY_STATE_CHANGED, PlannerFactEnvelopeValidator.TASK_STATE_CHANGED);
    assertThat(PlannerFactEnvelopeValidator.paths(PlannerFactEnvelopeValidator.PAYLOADS.get(PlannerFactEnvelopeValidator.TASK_STATE_CHANGED).payload(), ""))
        .contains("carryInput.completedQuestions", "carryInput.carryCountBefore", "carryInput.targetQuestionsBefore", "reconcileInput.progressTotal")
        .hasSize(21 + 4);
  }
}
