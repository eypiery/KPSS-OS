package dev.kpssos.platform.app.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.GetExamVersionRequest;
import dev.kpssos.contracts.generated.GetExamVersionResponse;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import dev.kpssos.platform.examcatalog.ExamDefinition;
import dev.kpssos.platform.examcatalog.ExamVersion;
import dev.kpssos.platform.examcatalog.ExamVersionSection;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilitySnapshot;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityUnavailableException;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDerivationException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/** W5-W: the composition-root adapters, without Spring or a database (the AppITs cover the wired, real-PG path). */
class QuestionBankCompositionAdaptersTest {

  private static final String C1 = "00000000-0000-4000-8000-0000000c0001";
  private static final String C2 = "00000000-0000-4000-8000-0000000c0002";
  private static final String UNKNOWN = "00000000-0000-4000-8000-0000000c0009";

  private static KeGetConceptUsabilityRequest request(String... ids) {
    KeGetConceptUsabilityRequest r = new KeGetConceptUsabilityRequest();
    r.setConceptIds(List.of(ids));
    return r;
  }

  // ---- KnowledgeEngineConceptUsabilityPort ---------------------------------------------------------------------

  @Test
  void theKnowledgeEngineBackedPortAnswersThroughTheRealQueryService() {
    var port =
        new KnowledgeEngineConceptUsabilityPort(
            new ConceptUsabilityQueryService(
                ids -> Optional.of(new ConceptUsabilitySnapshot(7, Map.of(C1, "published", C2, "published"), Map.of(C2, C1)))));
    KeGetConceptUsabilityResponse response = port.getConceptUsability(request(UNKNOWN, C2, C1));
    assertThat(response.getAppliedSequence()).isEqualTo(7);
    assertThat(response.getConcepts()).extracting(c -> c.getConceptId()).containsExactly(C1, C2, UNKNOWN);
    assertThat(response.getConcepts()).extracting(c -> c.getUsability())
        .containsExactly(KeConceptUsabilityVerdict.USABLE, KeConceptUsabilityVerdict.NOTUSABLE, KeConceptUsabilityVerdict.UNKNOWN);
    assertThat(response.getConcepts().get(1).getRedirectToConceptId()).isEqualTo(C1);
  }

  @Test
  void shadowNotReadyBecomesThePortsNotReadyFailure() {
    var port = new KnowledgeEngineConceptUsabilityPort(new ConceptUsabilityQueryService(ids -> Optional.empty()));
    assertThatThrownBy(() -> port.getConceptUsability(request(C1)))
        .isInstanceOf(ConceptUsabilityUnavailableException.class)
        .hasMessage("SHADOW_NOT_READY")
        .hasCauseInstanceOf(dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityUnavailableException.class);
  }

  @Test
  void aCorruptShadowIsAlsoNotReadyNeverUsable() {
    // a redirect cycle is a state Core's M-09 rule forbids: no verdict may be trusted
    var port =
        new KnowledgeEngineConceptUsabilityPort(
            new ConceptUsabilityQueryService(
                ids -> Optional.of(new ConceptUsabilitySnapshot(7, Map.of(C1, "published", C2, "published"), Map.of(C1, C2, C2, C1)))));
    assertThatThrownBy(() -> port.getConceptUsability(request(C1)))
        .isInstanceOf(ConceptUsabilityUnavailableException.class)
        .hasCauseInstanceOf(dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityIntegrityException.class);
  }

  @Test
  void aMalformedRequestIsNotPaperedOverAsNotReady() {
    var reads = new AtomicInteger();
    var port =
        new KnowledgeEngineConceptUsabilityPort(
            new ConceptUsabilityQueryService(
                ids -> {
                  reads.incrementAndGet();
                  return Optional.empty();
                }));
    assertThatThrownBy(() -> port.getConceptUsability(request("NOT-A-UUID")))
        .isInstanceOf(dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityRequestRejectedException.class);
    assertThat(reads).hasValue(0);
  }

  @Test
  void withoutTheKnowledgeEngineEveryCallFailsClosedAsNotReady() {
    assertThatThrownBy(() -> new UnconfiguredKnowledgeEngineConceptUsabilityPort().getConceptUsability(request(C1)))
        .isInstanceOf(ConceptUsabilityUnavailableException.class)
        .hasMessage(UnconfiguredKnowledgeEngineConceptUsabilityPort.NOT_CONFIGURED);
  }

  // ---- InProcessExamVersionLookup ---------------------------------------------------------------------------------

  private static final UUID EV = UUID.fromString("00000000-0000-4000-8000-0000000d0001");
  private static final UUID DEF = UUID.fromString("00000000-0000-4000-8000-0000000d0002");
  private static final UUID S1 = UUID.fromString("00000000-0000-4000-8000-0000000e0001");
  private static final UUID S2 = UUID.fromString("00000000-0000-4000-8000-0000000e0002");

  private static ExamCatalogRepository catalog(ExamVersion version) {
    return new ExamCatalogRepository() {
      @Override
      public Optional<ExamDefinition> findDefinitionById(UUID id) {
        throw new AssertionError("the lookup reads published versions only");
      }

      @Override
      public Optional<ExamVersion> findVersionById(UUID id) {
        return version.id().equals(id) ? Optional.of(version) : Optional.empty();
      }

      @Override
      public void publish(ExamDefinition definition, ExamVersion v, OutboxEnvelope publishedEvent) {
        throw new AssertionError("the lookup never publishes");
      }
    };
  }

  private static GetExamVersionRequest examRequest(String id) {
    GetExamVersionRequest r = new GetExamVersionRequest();
    r.setId(id);
    return r;
  }

  @Test
  void theExamLookupMapsAPublishedVersionFieldForFieldOntoTheContractInSectionOrder() {
    ExamVersion version =
        new ExamVersion(
            EV,
            DEF,
            Instant.parse("2026-11-13T09:30:00.123456Z"),
            List.of(new ExamVersionSection(S2, 30, "genel_kultur", 1), new ExamVersionSection(S1, 60, "genel_yetenek", 0)));
    var lookup = new InProcessExamVersionLookup(catalog(version));

    GetExamVersionResponse response = lookup.getExamVersion(examRequest(EV.toString())).orElseThrow();
    var v = response.getExamVersion();
    assertThat(v.getId()).isEqualTo(EV.toString());
    assertThat(v.getExamDefinitionId()).isEqualTo(DEF.toString());
    assertThat(v.getPublishedAt()).isEqualTo("2026-11-13T09:30:00.123456Z");
    assertThat(v.getSections()).extracting(s -> s.getCurriculumSubjectId()).containsExactly(S1.toString(), S2.toString());
    assertThat(v.getSections()).extracting(s -> s.getQuestionCount()).containsExactly(60L, 30L);
    assertThat(v.getSections()).extracting(s -> s.getCategoryGroup()).containsExactly("genel_yetenek", "genel_kultur");
    assertThat(v.getSections()).extracting(s -> s.getOrder()).containsExactly(0L, 1L);

    assertThat(lookup.getExamVersion(examRequest(UUID.randomUUID().toString()))).isEmpty();
    assertThat(lookup.getExamVersion(examRequest(EV.toString().toUpperCase(java.util.Locale.ROOT)))).as("ids are lowercase UUID text").isEmpty();
    assertThat(lookup.getExamVersion(examRequest(null))).isEmpty();
    assertThat(lookup.getExamVersion(null)).isEmpty();
  }

  @Test
  void withoutTheExamCatalogNoVersionIsKnown() {
    assertThat(new UnconfiguredExamCatalogLookup().getExamVersion(examRequest(EV.toString()))).isEmpty();
  }

  // ---- UnconfiguredSecureAnswerKeyReader --------------------------------------------------------------------------

  @Test
  void withoutTheSecureReaderAnAnswerKeyReadIsRefused() {
    assertThatThrownBy(() -> new UnconfiguredSecureAnswerKeyReader().find(UUID.randomUUID()))
        .isInstanceOf(QuestionArtifactDerivationException.class)
        .hasMessage(UnconfiguredSecureAnswerKeyReader.NOT_CONFIGURED);
  }
}
