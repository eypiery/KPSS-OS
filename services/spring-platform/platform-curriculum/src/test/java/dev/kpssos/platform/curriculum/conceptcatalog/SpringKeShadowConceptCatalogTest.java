package dev.kpssos.platform.curriculum.conceptcatalog;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchRule;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.curriculum.ConceptCatalogView;
import dev.kpssos.platform.curriculum.ConceptRef;
import dev.kpssos.platform.curriculum.ConceptUsability;
import dev.kpssos.platform.curriculum.MappingReview;
import dev.kpssos.platform.curriculum.MappingValidator;
import dev.kpssos.platform.curriculum.ReviewDecision;
import dev.kpssos.platform.curriculum.TopicConceptMapping;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.Test;

/**
 * W5-J — {@link SpringKeShadowConceptCatalog}: the Curriculum {@link ConceptCatalogView} adapter over the
 * {@code knowledgeEngine.getConceptUsability} v1 query, tested against a FIXTURE SHADOW CATALOG (an
 * in-memory port that answers by the contract's rules — no Knowledge Engine class, no database): the
 * contract golden maps onto the consumer vocabulary, a real {@link MappingValidator} run accepts usable
 * concepts and refuses redirected / unpublished / unknown ones naming {@code spring-ke-shadow}, {@code
 * SHADOW_NOT_READY} never degrades into UNKNOWN, a contract-breaking response fails closed, and the
 * adapter depends on contract types only. Every concept id is obviously synthetic.
 */
class SpringKeShadowConceptCatalogTest {

  private static final String PREFIX = "00000000-0000-4000-8000-0000000";
  private static final Instant T0 = Instant.parse("2026-11-13T09:00:00Z");

  private static UUID concept(int n) {
    return UUID.fromString(String.format("%sc%04x", PREFIX, n));
  }

  private static UUID topic(int n) {
    return UUID.fromString(String.format("%sb%04x", PREFIX, n));
  }

  private static UUID version(int n) {
    return UUID.fromString(String.format("%sa%04x", PREFIX, n));
  }

  private static UUID actor(int n) {
    return UUID.fromString(String.format("%sd%04x", PREFIX, n));
  }

  /**
   * A fixture KE shadow behind the query port: lifecycle statuses + single-hop redirects at one
   * watermark, answering by the contract's verdict rule — or NOT READY. Counts the queries it serves.
   */
  private static final class FixtureShadowCatalog implements SpringKeShadowConceptCatalog.UsabilityQuery {
    final Map<String, KeStatus> statuses = new HashMap<>();
    final Map<String, String> redirects = new HashMap<>();
    final List<KeGetConceptUsabilityRequest> requests = new ArrayList<>();
    long appliedSequence = 4;
    boolean ready = true;

    FixtureShadowCatalog concept(UUID id, KeStatus status) {
      statuses.put(id.toString(), status);
      return this;
    }

    FixtureShadowCatalog redirect(UUID from, UUID to) {
      redirects.put(from.toString(), to.toString());
      return this;
    }

    @Override
    public KeGetConceptUsabilityResponse query(KeGetConceptUsabilityRequest request) {
      requests.add(request);
      if (!ready) throw new SpringKeShadowConceptCatalog.CatalogNotReadyException(KeConceptUsabilityFailureCode.SHADOWNOTREADY);
      List<String> ids = new ArrayList<>(request.getConceptIds());
      ids.sort(String::compareTo);
      List<KeConceptUsability> concepts = new ArrayList<>();
      for (String id : ids) {
        KeConceptUsability c = new KeConceptUsability();
        c.setConceptId(id);
        KeStatus status = statuses.get(id);
        String redirect = status == null ? null : redirects.get(id);
        c.setLifecycleStatus(status);
        c.setRedirectToConceptId(redirect);
        c.setUsability(
            status == null
                ? KeConceptUsabilityVerdict.UNKNOWN
                : status == KeStatus.Published && redirect == null ? KeConceptUsabilityVerdict.USABLE : KeConceptUsabilityVerdict.NOTUSABLE);
        concepts.add(c);
      }
      KeGetConceptUsabilityResponse response = new KeGetConceptUsabilityResponse();
      response.setAppliedSequence(appliedSequence);
      response.setConcepts(concepts);
      return response;
    }
  }

  /** c1 published; c2 deprecated and redirected to c1; c3 draft; c4 published but redirected to c1. */
  private static FixtureShadowCatalog shadow() {
    return new FixtureShadowCatalog()
        .concept(concept(1), KeStatus.Published)
        .concept(concept(2), KeStatus.Deprecated)
        .concept(concept(3), KeStatus.Draft)
        .concept(concept(4), KeStatus.Published)
        .redirect(concept(2), concept(1))
        .redirect(concept(4), concept(1));
  }

  // ---- label + verdict mapping ---------------------------------------------------------------------

  @Test
  void the_catalog_label_is_spring_ke_shadow() {
    assertThat(new SpringKeShadowConceptCatalog(shadow()).catalogLabel()).isEqualTo("spring-ke-shadow").isEqualTo(SpringKeShadowConceptCatalog.LABEL);
  }

  @Test
  void usable_maps_to_usable_not_usable_to_not_usable_and_unknown_to_empty() {
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(shadow());

    assertThat(catalog.usability(concept(1))).contains(ConceptUsability.USABLE);
    assertThat(catalog.usability(concept(2))).as("deprecated + redirected").contains(ConceptUsability.NOT_USABLE);
    assertThat(catalog.usability(concept(3))).as("draft").contains(ConceptUsability.NOT_USABLE);
    assertThat(catalog.usability(concept(4))).as("published but redirected is never followed silently").contains(ConceptUsability.NOT_USABLE);
    assertThat(catalog.usability(concept(0xfff))).isEmpty();
    assertThat(catalog.lastAppliedSequence()).hasValue(4L);
  }

  // ---- contract golden ------------------------------------------------------------------------------

  private static JsonNode golden() throws IOException {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isRegularFile(dir.resolve("contracts/conformance/knowledge-engine.get-concept-usability.v1.golden.json"))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("repository root with contracts/conformance").isNotNull();
    return new ObjectMapper().readTree(Files.readString(dir.resolve("contracts/conformance/knowledge-engine.get-concept-usability.v1.golden.json")));
  }

  private static KeGetConceptUsabilityResponse bind(JsonNode node) {
    KeGetConceptUsabilityResponse response = new KeGetConceptUsabilityResponse();
    response.setAppliedSequence(node.get("appliedSequence").asLong());
    List<KeConceptUsability> concepts = new ArrayList<>();
    for (JsonNode c : node.get("concepts")) {
      KeConceptUsability entry = new KeConceptUsability();
      entry.setConceptId(c.get("conceptId").asText());
      entry.setUsability(KeConceptUsabilityVerdict.fromWire(c.get("usability").asText()));
      if (c.has("lifecycleStatus")) entry.setLifecycleStatus(KeStatus.fromWire(c.get("lifecycleStatus").asText()));
      entry.setRedirectToConceptId(c.get("redirectToConceptId").isNull() ? null : c.get("redirectToConceptId").asText());
      concepts.add(entry);
    }
    response.setConcepts(concepts);
    return response;
  }

  @Test
  void the_golden_every_verdict_response_maps_onto_the_consumer_vocabulary() throws IOException {
    JsonNode vector = null;
    for (JsonNode v : golden().get("vectors")) if ("every-verdict".equals(v.get("name").asText())) vector = v;
    assertThat(vector).isNotNull();
    KeGetConceptUsabilityResponse goldenResponse = bind(vector.get("response"));
    List<UUID> asked = new ArrayList<>();
    vector.get("request").get("conceptIds").forEach(id -> asked.add(UUID.fromString(id.asText())));

    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(request -> goldenResponse);
    Map<UUID, Optional<ConceptUsability>> verdicts = catalog.prefetch(asked);

    assertThat(verdicts)
        .containsEntry(concept(1), Optional.of(ConceptUsability.USABLE))
        .containsEntry(concept(2), Optional.of(ConceptUsability.NOT_USABLE))
        .containsEntry(concept(3), Optional.of(ConceptUsability.NOT_USABLE))
        .containsEntry(concept(0xfff), Optional.empty())
        .hasSize(4);
    assertThat(catalog.lastAppliedSequence()).hasValue(4L);
  }

  @Test
  void every_golden_rejected_response_that_binds_is_refused_by_the_adapter() throws IOException {
    int checked = 0;
    for (JsonNode rejected : golden().get("rejectedResponses")) {
      KeGetConceptUsabilityResponse bound;
      try {
        bound = bind(rejected.get("response"));
      } catch (IllegalArgumentException schemaInvalidEnumMember) {
        assertThat(rejected.get("schemaValid").asBoolean()).isFalse();
        continue;
      }
      List<UUID> asked = new ArrayList<>();
      bound.getConcepts().forEach(c -> asked.add(UUID.fromString(c.getConceptId())));
      if (asked.isEmpty()) asked.add(concept(1)); // an empty answer to a non-empty question
      SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(request -> bound);

      assertThatThrownBy(() -> catalog.prefetch(asked)).as(rejected.get("name").asText()).isInstanceOf(IllegalStateException.class);
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(6);
  }

  // ---- mapping validation against the fixture shadow catalog -------------------------------------

  private static final Set<UUID> TOPICS = Set.of(topic(1), topic(2), topic(3));

  private static List<String> validate(List<TopicMappingEntry> entries, ConceptCatalogView catalog) {
    TopicConceptMapping mapping = TopicConceptMapping.of(version(1), "w5j-unit-test", T0, entries);
    List<MappingReview> approved = List.of(new MappingReview(actor(9), mapping.id(), null, ReviewDecision.APPROVED, actor(1), T0, null));
    return MappingValidator.validate(mapping, TOPICS, approved, catalog);
  }

  @Test
  void a_mapping_onto_published_unredirected_concepts_validates_against_the_shadow() {
    FixtureShadowCatalog shadow = shadow().concept(concept(5), KeStatus.Published);
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(shadow);
    List<TopicMappingEntry> entries =
        List.of(
            TopicMappingEntry.mapped(topic(1), new ConceptRef(concept(1)), new ConceptRef(concept(5))),
            TopicMappingEntry.mapped(topic(2), new ConceptRef(concept(1))),
            TopicMappingEntry.needsConcept(topic(3)));

    catalog.prefetch(List.of(concept(1), concept(5)));
    assertThat(validate(entries, catalog)).isEmpty();
    assertThat(shadow.requests).as("one batched query served the whole mapping").hasSize(1);
  }

  @Test
  void redirected_unpublished_and_unknown_concepts_are_refused_naming_the_spring_ke_shadow_catalog() {
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(shadow());
    List<TopicMappingEntry> entries =
        List.of(
            TopicMappingEntry.mapped(topic(1), new ConceptRef(concept(2)), new ConceptRef(concept(4))),
            TopicMappingEntry.mapped(topic(2), new ConceptRef(concept(3))),
            TopicMappingEntry.mapped(topic(3), new ConceptRef(concept(0xfff))));

    List<String> violations = validate(entries, catalog);

    assertThat(violations)
        .contains(
            "concept " + concept(2) + " (topic " + topic(1) + ") is not usable in catalog 'spring-ke-shadow'",
            "concept " + concept(4) + " (topic " + topic(1) + ") is not usable in catalog 'spring-ke-shadow'",
            "concept " + concept(3) + " (topic " + topic(2) + ") is not usable in catalog 'spring-ke-shadow'",
            "concept " + concept(0xfff) + " (topic " + topic(3) + ") is unknown to catalog 'spring-ke-shadow'")
        .hasSize(4);
  }

  @Test
  void re_pointing_a_redirected_concept_to_its_target_makes_the_mapping_valid() {
    FixtureShadowCatalog shadow = shadow();
    SpringKeShadowConceptCatalog first = new SpringKeShadowConceptCatalog(shadow);
    List<TopicMappingEntry> redirected =
        List.of(TopicMappingEntry.mapped(topic(1), new ConceptRef(concept(2))), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3)));
    assertThat(validate(redirected, first)).hasSize(1);

    UUID target = UUID.fromString(shadow.redirects.get(concept(2).toString()));
    List<TopicMappingEntry> repointed =
        List.of(TopicMappingEntry.mapped(topic(1), new ConceptRef(target)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3)));
    assertThat(validate(repointed, new SpringKeShadowConceptCatalog(shadow))).isEmpty();
  }

  // ---- SHADOW_NOT_READY ---------------------------------------------------------------------------

  @Test
  void shadow_not_ready_is_thrown_never_answered_as_unknown_so_no_seal_can_pass() {
    FixtureShadowCatalog shadow = shadow();
    shadow.ready = false;
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(shadow);

    assertThatThrownBy(() -> catalog.usability(concept(0xfff)))
        .isInstanceOfSatisfying(
            SpringKeShadowConceptCatalog.CatalogNotReadyException.class,
            e -> assertThat(e.failureCode()).isEqualTo(KeConceptUsabilityFailureCode.SHADOWNOTREADY))
        .hasMessageContaining("SHADOW_NOT_READY");
    List<TopicMappingEntry> entries =
        List.of(TopicMappingEntry.mapped(topic(1), new ConceptRef(concept(1))), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3)));
    assertThatThrownBy(() -> validate(entries, catalog)).isInstanceOf(SpringKeShadowConceptCatalog.CatalogNotReadyException.class);
    assertThat(catalog.lastAppliedSequence()).isEmpty();
  }

  // ---- batching + caching --------------------------------------------------------------------------

  @Test
  void prefetch_batches_at_the_contract_bound_of_500_and_caches_every_answer() {
    FixtureShadowCatalog shadow = new FixtureShadowCatalog();
    List<UUID> ids = new ArrayList<>();
    for (int i = 0; i < 1001; i++) ids.add(concept(i));
    shadow.concept(concept(7), KeStatus.Published);
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(shadow);

    Map<UUID, Optional<ConceptUsability>> verdicts = catalog.prefetch(ids);

    assertThat(verdicts).hasSize(1001).containsEntry(concept(7), Optional.of(ConceptUsability.USABLE));
    assertThat(shadow.requests).extracting(r -> r.getConceptIds().size()).containsExactly(500, 500, 1);
    assertThat(shadow.requests).allSatisfy(r -> assertThat(r.getConceptIds()).doesNotHaveDuplicates().allMatch(id -> id.equals(id.toLowerCase(java.util.Locale.ROOT))));
    assertThat(catalog.usability(concept(7))).contains(ConceptUsability.USABLE);
    assertThat(catalog.usability(concept(8))).isEmpty();
    assertThat(shadow.requests).as("cached answers are not asked again").hasSize(3);
  }

  @Test
  void answers_taken_at_different_watermarks_are_reported_as_a_spread() {
    FixtureShadowCatalog shadow = shadow();
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(shadow);
    assertThat(catalog.answeredAtOneWatermark()).as("vacuously, before any answer").isTrue();
    assertThat(catalog.minAppliedSequence()).isEmpty();
    assertThat(catalog.maxAppliedSequence()).isEmpty();

    catalog.prefetch(List.of(concept(1), concept(2)));
    assertThat(catalog.answeredAtOneWatermark()).isTrue();
    assertThat(catalog.minAppliedSequence()).hasValue(4L);
    assertThat(catalog.maxAppliedSequence()).hasValue(4L);

    shadow.appliedSequence = 9; // the shadow advanced between two questions of one validation
    catalog.usability(concept(3));

    assertThat(catalog.answeredAtOneWatermark()).isFalse();
    assertThat(catalog.minAppliedSequence()).hasValue(4L);
    assertThat(catalog.maxAppliedSequence()).hasValue(9L);
    assertThat(catalog.lastAppliedSequence()).hasValue(9L);
  }

  // ---- fail closed on a contract-breaking response ----------------------------------------------

  private static void assertRefused(UnaryOperator<KeGetConceptUsabilityResponse> tamper, UUID... asked) {
    FixtureShadowCatalog honest = shadow();
    SpringKeShadowConceptCatalog catalog = new SpringKeShadowConceptCatalog(request -> tamper.apply(honest.query(request)));
    assertThatThrownBy(() -> catalog.prefetch(List.of(asked))).isInstanceOf(IllegalStateException.class).hasMessageContaining("spring-ke-shadow");
    // nothing from a refused response is cached: the same question is asked again and refused again
    assertThatThrownBy(() -> catalog.prefetch(List.of(asked))).isInstanceOf(IllegalStateException.class);
    assertThat(catalog.lastAppliedSequence()).isEmpty();
    assertThat(catalog.minAppliedSequence()).isEmpty();
    assertThat(catalog.maxAppliedSequence()).isEmpty();
  }

  @Test
  void a_response_missing_an_entry_is_refused() {
    assertRefused(r -> {
      r.setConcepts(r.getConcepts().subList(0, 1));
      return r;
    }, concept(1), concept(2));
  }

  @Test
  void a_response_with_an_extra_or_foreign_id_is_refused() {
    assertRefused(r -> {
      r.getConcepts().get(0).setConceptId(concept(9).toString());
      return r;
    }, concept(1));
  }

  @Test
  void a_response_out_of_ascending_order_is_refused() {
    assertRefused(r -> {
      List<KeConceptUsability> reversed = new ArrayList<>(r.getConcepts());
      java.util.Collections.reverse(reversed);
      r.setConcepts(reversed);
      return r;
    }, concept(1), concept(2));
  }

  @Test
  void a_usable_verdict_on_a_redirected_or_unpublished_concept_is_refused() {
    assertRefused(r -> {
      r.getConcepts().get(0).setUsability(KeConceptUsabilityVerdict.USABLE);
      return r;
    }, concept(4));
    assertRefused(r -> {
      r.getConcepts().get(0).setUsability(KeConceptUsabilityVerdict.USABLE);
      return r;
    }, concept(3));
  }

  @Test
  void an_unknown_verdict_that_carries_a_status_or_a_redirect_is_refused() {
    assertRefused(r -> {
      r.getConcepts().get(0).setLifecycleStatus(KeStatus.Draft);
      return r;
    }, concept(0xfff));
    assertRefused(r -> {
      r.getConcepts().get(0).setRedirectToConceptId(concept(1).toString());
      return r;
    }, concept(0xfff));
  }

  @Test
  void a_null_or_negative_watermark_response_is_refused() {
    assertRefused(r -> null, concept(1));
    assertRefused(r -> {
      r.setAppliedSequence(-1);
      return r;
    }, concept(1));
  }

  // ---- boundary: contract types only --------------------------------------------------------------

  @Test
  void the_adapter_depends_on_generated_contract_types_and_curriculum_only_never_on_the_knowledge_engine() {
    ArchRule noKnowledgeEngine =
        noClasses()
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("..platform.knowledgeengine..", "..platform.knowledge..")
            .because("Curriculum Registry reaches the KE shadow only through the published usability query types");
    ArchRule onlyContractsAndCurriculum =
        noClasses()
            .should()
            .dependOnClassesThat(
                com.tngtech.archunit.base.DescribedPredicate.describe(
                    "a dev.kpssos type outside Curriculum Registry / foundation / generated contracts",
                    clazz -> {
                      String p = clazz.getPackageName();
                      return p.startsWith("dev.kpssos")
                          && !p.startsWith("dev.kpssos.platform.curriculum")
                          && !p.startsWith("dev.kpssos.platform.foundation")
                          && !p.startsWith("dev.kpssos.contracts.generated");
                    }));
    var classes =
        new ClassFileImporter()
            .importClasses(
                SpringKeShadowConceptCatalog.class, SpringKeShadowConceptCatalog.UsabilityQuery.class, SpringKeShadowConceptCatalog.CatalogNotReadyException.class);

    assertThat(noKnowledgeEngine.evaluate(classes).hasViolation()).isFalse();
    assertThat(onlyContractsAndCurriculum.evaluate(classes).hasViolation()).isFalse();
  }
}
