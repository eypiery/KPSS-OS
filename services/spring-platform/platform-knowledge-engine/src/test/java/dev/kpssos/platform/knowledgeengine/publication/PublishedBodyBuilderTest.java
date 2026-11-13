package dev.kpssos.platform.knowledgeengine.publication;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.knowledgeengine.backfill.W5fFixtures;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.BlockInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.ConceptInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.FactNodeInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.FactRefInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.InvalidPublishedBodyException;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PageBlockInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PageInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PublishedBody;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.QuizMemberInput;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W5-F — the Spring body builder applies the W5-C body rules itself: fed scrambled inputs (aliases in database code
 * point order, id sets reversed, compositions shuffled), it reproduces every golden body of
 * {@code knowledge-engine.content-hash.v1.golden.json} byte for byte and hashes it to the golden {@code contentHash}.
 */
class PublishedBodyBuilderTest {

  private static final JsonNode GOLDEN = W5fFixtures.golden("knowledge-engine.content-hash.v1.golden.json");

  private static JsonNode golden(String name) {
    for (JsonNode b : GOLDEN.get("bodies")) {
      if (b.get("name").asText().equals(name)) {
        return b;
      }
    }
    throw new IllegalArgumentException(name);
  }

  private static UUID id(JsonNode node) {
    return node == null || node.isNull() ? null : UUID.fromString(node.asText());
  }

  private static List<UUID> reversedIds(JsonNode array) {
    List<UUID> ids = new ArrayList<>();
    array.forEach(n -> ids.add(UUID.fromString(n.asText())));
    Collections.reverse(ids);
    return ids;
  }

  private static void assertGolden(String name, PublishedBody built) {
    JsonNode g = golden(name);
    assertThat(built.canonicalJson()).as(name).isEqualTo(g.get("canonical").asText());
    assertThat(built.contentHash()).as(name).isEqualTo(g.get("contentHash").asText());
    assertThat(KeCanonicalJson.canonicalize(g.get("body"))).isEqualTo(built.canonicalJson());
  }

  private static ConceptInput conceptInput(JsonNode b) {
    List<String> aliases = new ArrayList<>();
    b.get("aliases").forEach(a -> aliases.add(a.asText()));
    // database (COLLATE "C") order = code point order, NOT the UTF-16 order the body needs
    aliases.sort((x, y) -> {
      int i = 0;
      int j = 0;
      while (i < x.length() && j < y.length()) {
        int cx = x.codePointAt(i);
        int cy = y.codePointAt(j);
        if (cx != cy) {
          return Integer.compare(cx, cy);
        }
        i += Character.charCount(cx);
        j += Character.charCount(cy);
      }
      return Integer.compare(x.length() - i, y.length() - j);
    });
    return new ConceptInput(
        id(b.get("artifactId")),
        b.get("canonicalName").asText(),
        b.get("shortDefinition").asText(),
        b.get("subject").asText(),
        aliases,
        id(b.get("redirectToConceptId")));
  }

  @Test
  void conceptBodiesSortAliasesByUtf16NotByCodePoint() {
    assertGolden("concept", PublishedBodyBuilder.concept(conceptInput(golden("concept").get("body"))));
    ConceptInput redirected = conceptInput(golden("concept-redirected-utf16-aliases").get("body"));
    // the scrambled input really is in a different order than the body
    assertThat(redirected.aliases()).isNotEqualTo(List.of("Il", "il", "İl idaresi", "😀 il", " il"));
    assertGolden("concept-redirected-utf16-aliases", PublishedBodyBuilder.concept(redirected));
  }

  @Test
  void factNodeBody() {
    JsonNode b = golden("fact-node").get("body");
    assertGolden(
        "fact-node",
        PublishedBodyBuilder.factNode(
            new FactNodeInput(
                id(b.get("artifactId")),
                id(b.get("conceptId")),
                b.get("volatilityTier").asText(),
                b.get("version").asText(),
                b.get("canonicalValue").asText())));
  }

  private static BlockInput blockInput(JsonNode b, List<QuizMemberInput> quiz) {
    List<FactRefInput> refs = new ArrayList<>();
    b.get("factRefs").forEach(r -> refs.add(new FactRefInput(id(r.get("factNodeId")), r.get("resolutionMode").asText())));
    Collections.reverse(refs);
    return new BlockInput(
        id(b.get("artifactId")),
        b.get("type").asText(),
        b.get("plane").asText(),
        b.get("subject").asText(),
        b.get("scope").asText(),
        id(b.get("supportsRef")),
        b.get("version").asText(),
        b.get("body"),
        reversedIds(b.get("learningObjectiveIds")),
        reversedIds(b.get("conceptIds")),
        refs,
        quiz);
  }

  @Test
  void blockBodyCanonicalizesTheOpenBodySlotAndSortsSets() {
    JsonNode b = golden("block-definition").get("body");
    // a composition row on a NON-quiz block is ignored, exactly as Core does
    List<QuizMemberInput> stray = List.of(new QuizMemberInput(UUID.fromString("00000000-0000-4000-8000-0000000b0009"), 0));
    assertGolden("block-definition", PublishedBodyBuilder.block(blockInput(b, stray)));
  }

  @Test
  void quizBlockKeepsCompositionOrderByPosition() {
    JsonNode b = golden("block-quiz-composition-order").get("body");
    List<QuizMemberInput> members = new ArrayList<>();
    JsonNode ids = b.get("quizAssessmentBlockIds");
    for (int position = ids.size() - 1; position >= 0; position--) {
      members.add(new QuizMemberInput(UUID.fromString(ids.get(position).asText()), position));
    }
    assertGolden("block-quiz-composition-order", PublishedBodyBuilder.block(blockInput(b, members)));
  }

  @Test
  void pageKeepsCompositionOrderByPosition() {
    JsonNode b = golden("page-composition-order").get("body");
    List<PageBlockInput> blocks = new ArrayList<>();
    JsonNode composition = b.get("blocks");
    for (int position = composition.size() - 1; position >= 0; position--) {
      JsonNode block = composition.get(position);
      blocks.add(
          new PageBlockInput(position * 10, id(block.get("blockId")), block.get("blockVersion").asText(), block.get("resolutionMode").asText()));
    }
    assertGolden(
        "page-composition-order",
        PublishedBodyBuilder.page(new PageInput(id(b.get("artifactId")), b.get("scope").asText(), reversedIds(b.get("learningObjectiveIds")), blocks)));
  }

  @Test
  void failsClosedOnInputsTheContractRefuses() {
    UUID a = UUID.fromString("00000000-0000-4000-8000-0000000c0001");
    UUID lo = UUID.fromString("00000000-0000-4000-8000-0000000d0001");
    assertThatThrownBy(() -> PublishedBodyBuilder.concept(new ConceptInput(a, "n", "d", "felsefe", List.of(), null)))
        .isInstanceOf(InvalidPublishedBodyException.class);
    assertThatThrownBy(() -> PublishedBodyBuilder.concept(new ConceptInput(a, "n", "d", "tarih", List.of("x", "x"), null)))
        .isInstanceOf(InvalidPublishedBodyException.class);
    assertThatThrownBy(() -> PublishedBodyBuilder.concept(new ConceptInput(a, null, "d", "tarih", List.of(), null)))
        .isInstanceOf(InvalidPublishedBodyException.class);
    assertThatThrownBy(() -> PublishedBodyBuilder.factNode(new FactNodeInput(a, a, "stable", "v1", "x")))
        .isInstanceOf(InvalidPublishedBodyException.class);
    assertThatThrownBy(() -> PublishedBodyBuilder.page(new PageInput(a, "s", List.of(lo, lo), List.of())))
        .isInstanceOf(InvalidPublishedBodyException.class);
    assertThatThrownBy(
            () ->
                PublishedBodyBuilder.page(
                    new PageInput(a, "s", List.of(), List.of(new PageBlockInput(0, a, "1.0.0", "pinned"), new PageBlockInput(0, lo, "1.0.0", "pinned")))))
        .isInstanceOf(InvalidPublishedBodyException.class);
    assertThatThrownBy(
            () ->
                PublishedBodyBuilder.block(
                    new BlockInput(a, "quiz", "meta_content", "tarih", "s", null, "1.0.0", null, List.of(), List.of(), List.of(),
                        List.of(new QuizMemberInput(lo, 0), new QuizMemberInput(lo, 1)))))
        .isInstanceOf(InvalidPublishedBodyException.class);
  }

  @Test
  void anEmptyQuizIsAnEmptyListAndANullBodySlotIsKept() {
    UUID a = UUID.fromString("00000000-0000-4000-8000-0000000b0007");
    PublishedBody quiz =
        PublishedBodyBuilder.block(new BlockInput(a, "quiz", "meta_content", "tarih", "s", null, "1.0.0", null, null, null, null, null));
    assertThat(quiz.body().get("quizAssessmentBlockIds").isArray()).isTrue();
    assertThat(quiz.body().get("quizAssessmentBlockIds").size()).isZero();
    assertThat(quiz.body().get("body").isNull()).isTrue();
    assertThat(quiz.legacySemver()).isEqualTo("1.0.0");
  }
}
