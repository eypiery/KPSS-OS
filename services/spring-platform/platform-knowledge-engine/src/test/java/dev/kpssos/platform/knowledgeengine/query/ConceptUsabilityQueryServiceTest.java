package dev.kpssos.platform.knowledgeengine.query;

import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.GOLDEN;
import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.request;
import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.response;
import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.toJson;
import static dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityGolden.vector;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * W5-J unit + contract-golden tests for {@link ConceptUsabilityQueryService} over an in-memory FIXTURE
 * SHADOW (no database): the golden vector is reproduced byte-for-byte in the wire shape, every golden
 * rejected request is refused before anything is read, every golden rejected response is refused by the
 * contract predicate, {@code SHADOW_NOT_READY} is typed, a multi-hop redirect chain answers NOT_USABLE
 * with the direct target, and a redirect cycle fails closed.
 * Synthetic identifiers only.
 */
class ConceptUsabilityQueryServiceTest {

  private static final String C1 = "00000000-0000-4000-8000-0000000c0001";
  private static final String C2 = "00000000-0000-4000-8000-0000000c0002";
  private static final String C3 = "00000000-0000-4000-8000-0000000c0003";
  private static final String C4 = "00000000-0000-4000-8000-0000000c0004";
  private static final String UNKNOWN = "00000000-0000-4000-8000-0000000c0fff";

  /** An in-memory KE shadow: statuses + redirect edges at one watermark, or NOT READY. */
  private static class FixtureShadow implements ConceptUsabilityReadModel {
    final Map<String, String> statuses = new HashMap<>();
    final Map<String, String> redirects = new HashMap<>();
    Long appliedSequence = 4L;
    final AtomicInteger reads = new AtomicInteger();
    Set<String> lastAsked;

    FixtureShadow concept(String id, String status) {
      statuses.put(id, status);
      return this;
    }

    FixtureShadow redirect(String from, String to) {
      redirects.put(from, to);
      return this;
    }

    @Override
    public Optional<ConceptUsabilitySnapshot> read(Set<String> conceptIds) {
      reads.incrementAndGet();
      lastAsked = conceptIds;
      if (appliedSequence == null) return Optional.empty();
      Map<String, String> known = new HashMap<>();
      for (String id : conceptIds) if (statuses.containsKey(id)) known.put(id, statuses.get(id));
      return Optional.of(new ConceptUsabilitySnapshot(appliedSequence, known, redirects));
    }
  }

  /** The shadow state the golden vector "every-verdict" describes (appliedSequence 4). */
  private static FixtureShadow goldenShadow() {
    return new FixtureShadow().concept(C1, "published").concept(C2, "deprecated").concept(C3, "draft").redirect(C2, C1);
  }

  // ---- the contract golden -------------------------------------------------------------------------

  @Test
  void the_golden_every_verdict_vector_is_reproduced_exactly_in_the_wire_shape() {
    JsonNode vector = vector("every-verdict");
    KeGetConceptUsabilityResponse actual = new ConceptUsabilityQueryService(goldenShadow()).getConceptUsability(request(vector.get("request")));

    assertThat(toJson(actual)).isEqualTo(vector.get("response"));
    assertThat(ConceptUsabilityContract.responseViolationsFor(request(vector.get("request")), actual)).isEmpty();
  }

  @Test
  void every_golden_vector_response_satisfies_the_contract_predicate() {
    for (JsonNode vector : GOLDEN.get("vectors")) {
      assertThat(ConceptUsabilityContract.requestViolations(request(vector.get("request")))).as(vector.get("name").asText()).isEmpty();
      assertThat(ConceptUsabilityContract.responseViolationsFor(request(vector.get("request")), response(vector.get("response"))))
          .as(vector.get("name").asText())
          .isEmpty();
    }
  }

  @Test
  void every_golden_rejected_request_is_refused_as_validation_and_nothing_is_read() {
    assertThat(GOLDEN.get("rejectedRequests")).hasSizeGreaterThanOrEqualTo(5);
    for (JsonNode rejected : GOLDEN.get("rejectedRequests")) {
      FixtureShadow shadow = goldenShadow();
      KeGetConceptUsabilityRequest request = request(rejected.get("request"));

      assertThat(ConceptUsabilityContract.requestViolations(request)).as(rejected.get("name").asText()).isNotEmpty();
      assertThatThrownBy(() -> new ConceptUsabilityQueryService(shadow).getConceptUsability(request))
          .as(rejected.get("name").asText())
          .isInstanceOf(ConceptUsabilityRequestRejectedException.class)
          .isInstanceOf(IllegalArgumentException.class);
      assertThat(shadow.reads.get()).as("a rejected request reads nothing").isZero();
    }
  }

  @Test
  void every_golden_rejected_response_is_refused_by_binding_or_by_the_predicate() {
    assertThat(GOLDEN.get("rejectedResponses")).hasSizeGreaterThanOrEqualTo(7);
    for (JsonNode rejected : GOLDEN.get("rejectedResponses")) {
      String name = rejected.get("name").asText();
      KeGetConceptUsabilityResponse bound;
      try {
        bound = response(rejected.get("response"));
      } catch (IllegalArgumentException unknownEnumMember) {
        assertThat(rejected.get("schemaValid").asBoolean()).as("%s: only a schema-invalid response may fail to bind", name).isFalse();
        continue;
      }
      assertThat(ConceptUsabilityContract.responseViolations(bound)).as(name).isNotEmpty();
    }
  }

  @Test
  void a_null_request_is_validation_not_a_crash() {
    assertThatThrownBy(() -> new ConceptUsabilityQueryService(goldenShadow()).getConceptUsability(null))
        .isInstanceOf(ConceptUsabilityRequestRejectedException.class);
    assertThatThrownBy(() -> new ConceptUsabilityQueryService(goldenShadow()).getConceptUsability(new KeGetConceptUsabilityRequest()))
        .isInstanceOf(ConceptUsabilityRequestRejectedException.class)
        .hasMessageContaining("conceptIds is required");
  }

  @Test
  void the_bounds_are_1_to_500_ids() {
    List<String> five00 = new ArrayList<>();
    for (int i = 0; i < 500; i++) five00.add(String.format("00000000-0000-4000-8000-%012x", i));
    FixtureShadow shadow = new FixtureShadow();
    KeGetConceptUsabilityResponse full = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(five00.toArray(String[]::new)));
    assertThat(full.getConcepts()).hasSize(500).allMatch(c -> c.getUsability() == KeConceptUsabilityVerdict.UNKNOWN);

    List<String> five01 = new ArrayList<>(five00);
    five01.add("00000000-0000-4000-8000-0000000001f4");
    assertThatThrownBy(() -> new ConceptUsabilityQueryService(shadow).getConceptUsability(request(five01.toArray(String[]::new))))
        .isInstanceOf(ConceptUsabilityRequestRejectedException.class)
        .hasMessageContaining("at most 500");
  }

  // ---- verdict rule --------------------------------------------------------------------------------

  @Test
  void only_published_and_unredirected_is_usable_every_other_status_is_not() {
    FixtureShadow shadow = new FixtureShadow();
    List<String> ids = new ArrayList<>();
    int n = 0x10;
    for (KeStatus status : KeStatus.values()) {
      String id = String.format("00000000-0000-4000-8000-0000000c%04x", n++);
      shadow.concept(id, status.wireValue());
      ids.add(id);
    }
    KeGetConceptUsabilityResponse response = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(ids.toArray(String[]::new)));

    for (KeConceptUsability c : response.getConcepts()) {
      KeConceptUsabilityVerdict expected = c.getLifecycleStatus() == KeStatus.Published ? KeConceptUsabilityVerdict.USABLE : KeConceptUsabilityVerdict.NOTUSABLE;
      assertThat(c.getUsability()).as(c.getLifecycleStatus().wireValue()).isEqualTo(expected);
      assertThat(c.getRedirectToConceptId()).isNull();
    }
  }

  @Test
  void a_published_but_redirected_concept_is_not_usable_and_names_its_target() {
    FixtureShadow shadow = new FixtureShadow().concept(C1, "published").concept(C2, "published").redirect(C2, C1);

    KeConceptUsability c2 = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C2)).getConcepts().get(0);

    assertThat(c2.getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
    assertThat(c2.getLifecycleStatus()).isEqualTo(KeStatus.Published);
    assertThat(c2.getRedirectToConceptId()).isEqualTo(C1);
  }

  @Test
  void the_response_answers_exactly_the_requested_set_ascending_whatever_the_request_order() {
    List<String> asked = new ArrayList<>(List.of(UNKNOWN, C3, C1, C2));
    Collections.reverse(asked);
    KeGetConceptUsabilityResponse response = new ConceptUsabilityQueryService(goldenShadow()).getConceptUsability(request(asked.toArray(String[]::new)));

    assertThat(response.getConcepts()).extracting(KeConceptUsability::getConceptId).containsExactly(C1, C2, C3, UNKNOWN);
    assertThat(response.getAppliedSequence()).isEqualTo(4L);
  }

  @Test
  void the_answer_is_deterministic() {
    FixtureShadow shadow = goldenShadow();
    ConceptUsabilityQueryService service = new ConceptUsabilityQueryService(shadow);
    KeGetConceptUsabilityRequest request = request(C3, UNKNOWN, C2, C1);

    assertThat(toJson(service.getConceptUsability(request))).isEqualTo(toJson(service.getConceptUsability(request)));
  }

  @Test
  void an_unknown_concept_has_no_status_and_a_null_redirect() {
    KeConceptUsability unknown = new ConceptUsabilityQueryService(goldenShadow()).getConceptUsability(request(UNKNOWN)).getConcepts().get(0);

    assertThat(unknown.getUsability()).isEqualTo(KeConceptUsabilityVerdict.UNKNOWN);
    assertThat(unknown.getLifecycleStatus()).isNull();
    assertThat(unknown.getRedirectToConceptId()).isNull();
  }

  // ---- SHADOW_NOT_READY ----------------------------------------------------------------------------

  @Test
  void a_shadow_that_is_not_ready_fails_with_the_typed_failure_never_with_unknown() {
    FixtureShadow shadow = goldenShadow();
    shadow.appliedSequence = null;

    assertThatThrownBy(() -> new ConceptUsabilityQueryService(shadow).getConceptUsability(request(UNKNOWN)))
        .isInstanceOfSatisfying(
            ConceptUsabilityUnavailableException.class,
            e -> assertThat(e.failureCode()).isEqualTo(KeConceptUsabilityFailureCode.SHADOWNOTREADY))
        .hasMessageContaining("SHADOW_NOT_READY");
  }

  // ---- M-09 redirect resolution (B's ConceptLifecycleInvariants) -----------------------------------

  @Test
  void a_two_hop_redirect_chain_is_a_legal_core_state_and_answers_the_direct_target() {
    // Core: redirect(C3 -> C2) then redirect(C2 -> C1) leaves C3 -> C2 -> C1 (older rows are not re-pointed).
    FixtureShadow shadow =
        new FixtureShadow().concept(C1, "published").concept(C2, "deprecated").concept(C3, "deprecated").redirect(C3, C2).redirect(C2, C1);

    KeConceptUsability c3 = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C3)).getConcepts().get(0);

    assertThat(c3.getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
    assertThat(c3.getLifecycleStatus()).isEqualTo(KeStatus.Deprecated);
    assertThat(c3.getRedirectToConceptId()).isEqualTo(C2);
  }

  @Test
  void a_three_hop_chain_to_a_published_concept_is_still_not_usable_and_names_only_the_direct_target() {
    FixtureShadow shadow =
        new FixtureShadow()
            .concept(C1, "published")
            .concept(C2, "deprecated")
            .concept(C3, "deprecated")
            .concept(C4, "published")
            .redirect(C4, C3)
            .redirect(C3, C2)
            .redirect(C2, C1);

    KeConceptUsability c4 = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C4)).getConcepts().get(0);

    assertThat(c4.getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
    assertThat(c4.getLifecycleStatus()).isEqualTo(KeStatus.Published);
    assertThat(c4.getRedirectToConceptId()).isEqualTo(C3);
  }

  @Test
  void a_chain_that_ends_in_a_cycle_fails_closed_even_when_the_asked_id_is_not_on_the_cycle() {
    FixtureShadow shadow =
        new FixtureShadow().concept(C1, "deprecated").concept(C2, "deprecated").concept(C3, "deprecated").redirect(C3, C2).redirect(C2, C1).redirect(C1, C2);

    assertThatThrownBy(() -> new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C3)))
        .isInstanceOf(ConceptUsabilityIntegrityException.class)
        .hasMessageContaining("cycle");
  }

  @Test
  void a_redirect_cycle_is_corrupt_state_and_fails_closed() {
    FixtureShadow shadow = new FixtureShadow().concept(C1, "deprecated").concept(C2, "deprecated").redirect(C1, C2).redirect(C2, C1);

    assertThatThrownBy(() -> new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C1)))
        .isInstanceOf(ConceptUsabilityIntegrityException.class)
        .hasMessageContaining("cycle");
  }

  @Test
  void a_chain_that_does_not_touch_a_requested_id_does_not_fail_the_query() {
    // C4 -> C3 -> C2 is a multi-hop chain, but nobody asked about C4 or C3: C1 answers on its own.
    FixtureShadow shadow =
        new FixtureShadow().concept(C1, "published").concept(C2, "published").concept(C3, "deprecated").concept(C4, "deprecated").redirect(C4, C3).redirect(C3, C2);

    KeConceptUsability c1 = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C1)).getConcepts().get(0);

    assertThat(c1.getUsability()).isEqualTo(KeConceptUsabilityVerdict.USABLE);
  }

  @Test
  void a_status_outside_the_ke_vocabulary_fails_closed() {
    FixtureShadow shadow = new FixtureShadow().concept(C1, "PUBLISHED");

    assertThatThrownBy(() -> new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C1)))
        .isInstanceOf(ConceptUsabilityIntegrityException.class)
        .hasMessageContaining("KeStatus");
  }

  @Test
  void a_read_model_that_answers_ids_nobody_asked_for_cannot_widen_the_response() {
    FixtureShadow shadow =
        new FixtureShadow() {
          @Override
          public Optional<ConceptUsabilitySnapshot> read(Set<String> conceptIds) {
            return Optional.of(new ConceptUsabilitySnapshot(7, Map.of(C1, "published", C2, "published"), Map.of()));
          }
        };

    KeGetConceptUsabilityResponse response = new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C1));

    assertThat(response.getConcepts()).extracting(KeConceptUsability::getConceptId).containsExactly(C1);
    assertThat(response.getAppliedSequence()).isEqualTo(7L);
  }

  @Test
  void the_read_model_is_asked_for_exactly_the_requested_ids() {
    FixtureShadow shadow = goldenShadow();
    new ConceptUsabilityQueryService(shadow).getConceptUsability(request(C2, UNKNOWN));

    assertThat(shadow.lastAsked).containsExactlyInAnyOrder(C2, UNKNOWN);
  }
}
