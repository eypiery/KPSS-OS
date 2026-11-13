package dev.kpssos.platform.knowledgeengine.application.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Pure: the strict envelope reader over the REAL Core facts of the corpus, and its fail-closed refusals. */
class LegacyMutationFactTest {

  private final W5g1Corpus corpus = W5g1Corpus.load();

  @Test
  void every_recorded_core_fact_parses_with_its_identity_and_payload() {
    List<String> texts = corpus.factTexts();
    assertThat(texts).hasSizeGreaterThanOrEqualTo(18);
    long expected = 1;
    for (String text : texts) {
      LegacyMutationFact fact = LegacyMutationFact.parse(text);
      assertThat(fact.sequence()).isEqualTo(expected++);
      assertThat(fact.effects()).isNotEmpty();
      assertThat(fact.actorSource()).isEqualTo("bound");
      assertThat(fact.occurredAtText()).matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z");
      assertThat(GraphApplyService.supports(fact.op())).isTrue();
    }
  }

  @Test
  void the_corpus_publications_and_validation_evidence_are_read() {
    List<LegacyMutationFact> facts = corpus.facts();
    assertThat(facts.stream().filter(f -> f.publication() != null)).hasSize(7);
    assertThat(facts.stream().filter(f -> f.op() == KeAuthoringOp.BlockPromoteUpdateVersion))
        .hasSize(2)
        .allSatisfy(f -> assertThat(f.validationResults()).hasSize(1));
    assertThat(facts.stream().filter(f -> f.op() == KeAuthoringOp.FactNodeApproveVersion)).allSatisfy(f -> assertThat(f.actorRole()).isEqualTo(AuthoringRole.REVIEWER));
  }

  @Test
  void a_malformed_envelope_fails_closed() {
    String good = corpus.factTexts().get(0);
    assertInvalid(good.replace("\"type\":\"knowledge_engine.legacy.mutation_recorded\"", "\"type\":\"x\""));
    assertInvalid(good.replace("\"producer\":\"kpss-core\"", "\"producer\":\"spring\""));
    assertInvalid(good.replace("\"aggregateId\":\"global\"", "\"aggregateId\":\"other\""));
    assertInvalid(good.replaceFirst("\"aggregateVersion\":1", "\"aggregateVersion\":0"));
    assertInvalid(good.replace("\"version\":\"1.0.0\"", "\"version\":\"2.0.0\""));
    assertInvalid(good.replace("\"op\":\"concept.create\"", "\"op\":\"concept.teleport\""));
    assertInvalid(good.replace("\"role\":\"author\"", "\"role\":\"wizard\""));
    assertInvalid(good.replaceFirst("\"postStateHash\":\"[0-9a-f]{64}\"", "\"postStateHash\":\"ABC\""));
    assertInvalid(good.replaceFirst("\"table\":\"concept\"", "\"table\":\"no_such_table\""));
    assertInvalid(good.replaceFirst("\"effects\":\\[.*?]", "\"effects\":[]"));
    assertInvalid(good.substring(0, good.length() - 1));
    assertInvalid("{\"a\":1,\"a\":2}");
    assertInvalid(null);
  }

  @Test
  void a_duplicate_effect_row_or_a_malformed_publication_fails_closed() {
    String withPublication =
        corpus.factTexts().stream().filter(t -> t.contains("\"publication\":{")).findFirst().orElseThrow();
    assertInvalid(withPublication.replaceFirst("\"bodyHash\":\"[0-9a-f]{64}\"", "\"bodyHash\":\"x\""));
    assertInvalid(withPublication.replaceFirst("\"kind\":\"concept\"", "\"kind\":\"quiz\""));
    String single = corpus.factTexts().get(0);
    int start = single.indexOf("\"effects\":[") + "\"effects\":[".length();
    int end = single.indexOf(']', start);
    String effect = single.substring(start, end);
    assertInvalid(single.substring(0, start) + effect + "," + effect + single.substring(end));
  }

  private static void assertInvalid(String text) {
    assertThatThrownBy(() -> LegacyMutationFact.parse(text)).isInstanceOf(InvalidLegacyFactException.class);
  }
}
