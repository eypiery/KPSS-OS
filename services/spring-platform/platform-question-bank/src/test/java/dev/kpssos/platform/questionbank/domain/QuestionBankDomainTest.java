package dev.kpssos.platform.questionbank.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure domain rules of the W5-L authoring workflow: lifecycle, draft validation, four-eyes, canonical JSON, minting. */
class QuestionBankDomainTest {

  private static final UUID A = UUID.fromString("00000000-0000-4000-8000-0000000b0001");
  private static final UUID B = UUID.fromString("00000000-0000-4000-8000-0000000b0002");
  private static final UUID C1 = UUID.fromString("00000000-0000-4000-8000-0000000c1001");
  private static final UUID C2 = UUID.fromString("00000000-0000-4000-8000-0000000c1002");

  private static QuestionDraft draft(String stem, List<String> options, int correct, String rationale, RationaleReleasePolicy policy, List<UUID> concepts) {
    return new QuestionDraft(stem, options, correct, null, rationale, policy, Difficulty.ORTA, concepts, List.of());
  }

  private static QuestionDraft valid() {
    return draft("synthetic stem", List.of("a", "b", "c"), 1, "synthetic rationale", RationaleReleasePolicy.AFTER_ANSWER, List.of(C2, C1));
  }

  private static void assertFailure(Runnable r, QuestionBankCommandFailureCode code) {
    assertThatThrownBy(r::run).isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(code));
  }

  // --- lifecycle ------------------------------------------------------------------------------

  @Test
  void everyEdgeOutsideTheTransitionTableIsAnIllegalTransition() {
    int allowed = 0;
    for (AuthoringCommand command : AuthoringCommand.values()) {
      if (command == AuthoringCommand.CREATE) continue;
      for (QuestionStatus from : QuestionStatus.values()) {
        List<ReviewOutcome> outcomes = command == AuthoringCommand.REVIEW ? List.of(ReviewOutcome.values()) : java.util.Collections.singletonList(null);
        for (ReviewOutcome outcome : outcomes) {
          boolean listed =
              QuestionLifecycle.TRANSITIONS.stream().anyMatch(t -> t.command() == command && t.from() == from && t.outcome() == outcome);
          if (listed) {
            allowed++;
            assertThat(QuestionLifecycle.next(command, from, outcome)).isNotNull();
          } else {
            assertFailure(() -> QuestionLifecycle.next(command, from, outcome), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
          }
        }
      }
    }
    assertThat(allowed).isEqualTo(QuestionLifecycle.TRANSITIONS.size());
    for (QuestionStatus terminal : List.of(QuestionStatus.REJECTED, QuestionStatus.DEPRECATED, QuestionStatus.ARCHIVED)) {
      assertFailure(() -> QuestionLifecycle.next(AuthoringCommand.REVISE, terminal, null), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
    }
    assertThatThrownBy(() -> QuestionLifecycle.next(AuthoringCommand.REVIEW, QuestionStatus.REVIEW, null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> QuestionLifecycle.next(AuthoringCommand.CREATE, QuestionStatus.DRAFT, null)).isInstanceOf(IllegalArgumentException.class);
  }

  // --- draft validation --------------------------------------------------------------------------

  @Test
  void theDraftRefusesEveryMalformedShapeWithValidationFailed() {
    List<Runnable> refused = new ArrayList<>();
    refused.add(() -> draft("  \t﻿　", List.of("a", "b"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("x".repeat(4001), List.of("a", "b"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("nul\u0000", List.of("a", "b"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("lone \ud800", List.of("a", "b"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("lone \udc00 low", List.of("a", "b"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("a"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", java.util.Collections.nCopies(12, "o").stream().map(o -> o + Math.random()).toList(), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("same", "same"), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("a", " "), 0, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("a", "b"), 2, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("a", "b"), -1, null, RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("a", "b"), 0, " ", RationaleReleasePolicy.NEVER, List.of()));
    refused.add(() -> draft("s", List.of("a", "b"), 0, null, null, List.of()));
    refused.add(() -> draft("s", List.of("a", "b"), 0, null, RationaleReleasePolicy.NEVER, List.of(C1, C1)));
    refused.add(() -> new QuestionDraft("s", List.of("a", "b"), 0, null, null, RationaleReleasePolicy.NEVER, null, List.of(), List.of(new ExamMapping(A, B), new ExamMapping(A, B))));
    for (int i = 0; i < refused.size(); i++) {
      final int n = i;
      assertThatThrownBy(() -> refused.get(n).run())
          .as("case %d", n)
          .isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(QuestionBankCommandFailureCode.VALIDATIONFAILED));
    }
  }

  @Test
  void ecmaWhitespaceIsTheScriptSetNotTheJdkSet() {
    assertThat(EcmaText.isNonBlank(" ")).isFalse(); // NBSP: whitespace in ECMAScript, not Character.isWhitespace
    assertThat(EcmaText.isNonBlank("﻿")).isFalse();
    assertThat(EcmaText.isNonBlank("​")).isTrue(); // ZERO WIDTH SPACE is not in the ECMAScript \s set
    assertThat(EcmaText.isNonBlank("\u001c")).isTrue(); // FILE SEPARATOR: Java whitespace, not ECMAScript
    assertThat(EcmaText.codePointLength("😀ş")).isEqualTo(2);
    assertThat(EcmaText.isText("😀".repeat(1000), 1, 1000, true)).isTrue();
  }

  @Test
  void theDraftNormalizesItsSetsAndNeverLeaksItsRubric() {
    ObjectNode rubric = JsonNodeFactory.instance.objectNode().put("k", "v");
    QuestionDraft d =
        new QuestionDraft("s", List.of("a", "b"), 0, rubric, null, RationaleReleasePolicy.NEVER, null, List.of(C2, C1), List.of(new ExamMapping(B, A), new ExamMapping(A, B)));
    rubric.put("k", "mutated");
    assertThat(d.rubric().get("k").asText()).isEqualTo("v");
    d.rubric().put("k", "mutated again");
    assertThat(d.rubric().get("k").asText()).isEqualTo("v");
    assertThat(d.conceptIds()).containsExactly(C1, C2);
    assertThat(d.examMappings()).containsExactly(new ExamMapping(A, B), new ExamMapping(B, A));
  }

  // --- four-eyes -----------------------------------------------------------------------------------

  @Test
  void fourEyesRefusesSelfReviewAndPublishWithoutAnApprovalBySomeoneElse() {
    assertFailure(() -> FourEyes.requireReviewerIsNotAuthor(A, A), QuestionBankCommandFailureCode.FOUREYESVIOLATION);
    FourEyes.requireReviewerIsNotAuthor(B, A);
    assertFailure(() -> FourEyes.requireApprovedBySomeoneElse(List.of(), A), QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING);
    assertFailure(
        () -> FourEyes.requireApprovedBySomeoneElse(List.of(new FourEyes.RecordedReview(B, A, ReviewOutcome.REWORK)), A),
        QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING);
    assertFailure(
        () -> FourEyes.requireApprovedBySomeoneElse(List.of(new FourEyes.RecordedReview(A, A, ReviewOutcome.APPROVE)), A),
        QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING);
    assertFailure(
        () -> FourEyes.requireApprovedBySomeoneElse(List.of(new FourEyes.RecordedReview(B, B, ReviewOutcome.APPROVE)), A),
        QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING);
    FourEyes.requireApprovedBySomeoneElse(
        List.of(new FourEyes.RecordedReview(B, A, ReviewOutcome.REWORK), new FourEyes.RecordedReview(B, A, ReviewOutcome.APPROVE)), A);
  }

  // --- canonical JSON --------------------------------------------------------------------------------

  @Test
  void canonicalJsonSortsByUtf16AndEscapesExactlyAsJsonStringify() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("", "private use");
    m.put("😀", "astral (UTF-16 D83D sorts before E000)");
    m.put("b", java.util.Arrays.asList("\"q\" \\ \b\t\n\f\r\u0001\u001f\u007f ", null));
    m.put("a", 7);
    assertThat(QuestionCanonicalJson.write(m))
        .isEqualTo("{\"a\":7,\"b\":[\"\\\"q\\\" \\\\ \\b\\t\\n\\f\\r\\u0001\\u001f\u007f \",null],\"😀\":\"astral (UTF-16 D83D sorts before E000)\",\"\":\"private use\"}");
    assertThatThrownBy(() -> QuestionCanonicalJson.write("lone \ud800")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> QuestionCanonicalJson.write(1.5)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> QuestionCanonicalJson.write(Map.of(1, "x"))).isInstanceOf(IllegalArgumentException.class);
    assertThat(QuestionCanonicalJson.sha256Hex("")).isEqualTo("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  }

  // --- minting -----------------------------------------------------------------------------------------

  @Test
  void mintingSplitsTheThreePlanesAndNeverPutsTheKeyInTheLearnerOrEventPlane() {
    UUID q = UUID.randomUUID();
    PublishedQuestionVersion v = PublishedQuestionVersion.mint(q, QuestionSubject.TARIH, QuestionOrigin.AUTHORED, 3, valid(), Instant.parse("2026-11-13T10:00:00.123456789Z"));
    assertThat(v.questionVersionId()).isEqualTo(dev.kpssos.platform.questionbank.QuestionBankIdentity.questionVersionId(q, 3));
    assertThat(v.publishedAt()).isEqualTo(Instant.parse("2026-11-13T10:00:00.123456Z"));
    assertThat(v.publishedAtText()).isEqualTo("2026-11-13T10:00:00.123456Z");
    assertThat(v.correctOptionId()).isEqualTo(v.options().get(1).id());
    assertThat(v.releasedRationale()).isNull();
    assertThat(v.unreleasedRationale()).isEqualTo("synthetic rationale");
    Set<String> forbidden = Set.of("correctOptionId", "answerKey", "rubric", "rationale", "unreleasedRationale", "stem", "text", "correct");
    assertThat(v.eventPayload().keySet()).doesNotContainAnyElementsOf(forbidden);
    String payloadJson = QuestionCanonicalJson.write(v.eventPayload().entrySet().stream()
        .filter(e -> !(e.getValue() instanceof Integer))
        .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue)));
    assertThat(payloadJson).doesNotContain("synthetic rationale").doesNotContain("synthetic stem").doesNotContain("\"b\"");
    assertThat(v.body().keySet()).doesNotContainAnyElementsOf(Set.of("correctOptionId", "answerKey", "rubric", "unreleasedRationale"));
    for (Map<String, Object> option : v.optionsJson()) assertThat(option.keySet()).containsExactly("id", "text");
    PublishedQuestionVersion always =
        PublishedQuestionVersion.mint(q, QuestionSubject.TARIH, QuestionOrigin.AUTHORED, 1,
            draft("synthetic stem", List.of("a", "b"), 0, "r", RationaleReleasePolicy.ALWAYS, List.of(C1)), Instant.EPOCH);
    assertThat(always.releasedRationale()).isEqualTo("r");
    assertThat(always.unreleasedRationale()).isNull();
    assertThat(v.toString()).doesNotContain("synthetic");
  }
}
