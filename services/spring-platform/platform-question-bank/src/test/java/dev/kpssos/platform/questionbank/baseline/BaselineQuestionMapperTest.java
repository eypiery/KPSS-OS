package dev.kpssos.platform.questionbank.baseline;

import static dev.kpssos.platform.questionbank.baseline.StudyContentPoolSourceTest.item;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

/**
 * W5-N — the pure pool-item → MIGRATION_BASELINE version mapping: identity, T8 options (correct + every distractor,
 * deterministic shuffle seeded by the legacy id, correct position not constant), T7 feedback placement, T9 empty concept
 * list, and the duplicate / shared-stem classification (also on the real pool).
 */
class BaselineQuestionMapperTest {

  private static final Instant AT = Instant.parse("2026-11-13T00:00:00Z");

  /** An independent re-statement of the documented shuffle (SHA-256 seed → java.util.Random → Fisher–Yates). */
  private static List<String> documentedOrder(StudyContentPool.Item item) throws Exception {
    byte[] digest =
        MessageDigest.getInstance("SHA-256").digest(("kpss-os:question-bank:v1:baseline-option-order:" + item.legacyId()).getBytes(StandardCharsets.UTF_8));
    Random r = new Random(ByteBuffer.wrap(digest).getLong());
    List<String> list = new ArrayList<>();
    list.add(item.correct());
    list.addAll(item.distractors());
    for (int i = list.size() - 1; i > 0; i--) {
      int j = r.nextInt(i + 1);
      String t = list.get(i);
      list.set(i, list.get(j));
      list.set(j, t);
    }
    return list;
  }

  @Test
  void optionsAreTheCorrectAnswerPlusEveryDistractorInTheDocumentedDeterministicOrder() throws Exception {
    for (StudyContentPool.Item item : StudyContentPoolSourceTest.realPool().items()) {
      List<String> order = BaselineQuestionMapper.optionOrder(item);
      assertThat(order).hasSize(item.distractors().size() + 1);
      assertThat(new HashSet<>(order)).containsExactlyInAnyOrderElementsOf(concat(item.correct(), item.distractors()));
      assertThat(order).isEqualTo(documentedOrder(item)).isEqualTo(BaselineQuestionMapper.optionOrder(item));
    }
  }

  @Test
  void theCorrectPositionIsNotConstantAcrossTheRealPool() {
    Map<Integer, Set<Integer>> positionsBySize = new TreeMap<>();
    Set<Integer> positions = new HashSet<>();
    for (StudyContentPool.Item item : StudyContentPoolSourceTest.realPool().items()) {
      List<String> order = BaselineQuestionMapper.optionOrder(item);
      int at = order.indexOf(item.correct());
      positions.add(at);
      positionsBySize.computeIfAbsent(order.size(), k -> new HashSet<>()).add(at);
    }
    assertThat(positions).hasSizeGreaterThanOrEqualTo(4);
    // for every option count with enough items, the correct answer lands on several positions
    Map<Integer, Integer> itemsBySize = new HashMap<>();
    StudyContentPoolSourceTest.realPool().items().forEach(i -> itemsBySize.merge(i.distractors().size() + 1, 1, Integer::sum));
    positionsBySize.forEach(
        (size, at) -> {
          if (itemsBySize.get(size) >= 20) assertThat(at).as("option count %d", size).hasSizeGreaterThanOrEqualTo(3);
        });
  }

  @Test
  void aBaselineVersionIsSequenceOneWithFeedbackOnlyInTheSecretPlane() {
    StudyContentPool.Item item = item("SYN-01-a#1", "Synthetic stem?", "right", "wrong one", "wrong two", "wrong three");
    PublishedQuestionVersion v = BaselineQuestionMapper.mint(item, AT);
    assertThat(v.questionId()).isEqualTo(QuestionBankIdentity.legacyItemQuestionId("SYN-01-a#1"));
    assertThat(v.questionVersionId()).isEqualTo(QuestionBankIdentity.questionVersionId(v.questionId(), 1));
    assertThat(v.publishSequence()).isEqualTo(1);
    assertThat(v.origin()).isEqualTo(QuestionOrigin.MIGRATION_BASELINE);
    assertThat(v.conceptIds()).isEmpty();
    assertThat(v.examMappings()).isEmpty();
    assertThat(v.difficulty()).isNull();
    assertThat(v.rubric()).isNull();
    assertThat(v.rationaleReleasePolicy()).isEqualTo(RationaleReleasePolicy.AFTER_ANSWER);
    assertThat(v.releasedRationale()).isNull();
    assertThat(v.unreleasedRationale()).isEqualTo("synthetic explanation of SYN-01-a#1");
    List<String> order = BaselineQuestionMapper.optionOrder(item);
    assertThat(v.options().stream().map(PublishedQuestionVersion.Option::text).toList()).isEqualTo(order);
    for (int i = 0; i < order.size(); i++) assertThat(v.options().get(i).id()).isEqualTo(QuestionBankIdentity.optionId(v.questionVersionId(), i));
    assertThat(v.correctOptionId()).isEqualTo(v.options().get(order.indexOf("right")).id());
    // the learner-safe body (and so the hash) never holds the feedback; the publish time is not part of it
    assertThat(v.canonicalBody()).doesNotContain("synthetic explanation");
    assertThat(BaselineQuestionMapper.mint(item, AT.plusSeconds(3600)).contentHash()).isEqualTo(v.contentHash());
  }

  @Test
  void anItemThatBreaksAQuestionBankRuleFailsClosed() {
    StudyContentPool.Item clash = item("SYN-01-a#1", "Stem?", "same", "same", "other", "third");
    assertThatThrownBy(() -> BaselineQuestionMapper.mint(clash, AT))
        .isInstanceOf(BaselineImportException.class)
        .hasMessageContaining("SYN-01-a#1")
        .hasMessageNotContaining("same");
  }

  @Test
  void sameStemAndAnswerIsADuplicateAndASharedStemAloneIsNot() {
    StudyContentPool pool =
        StudyContentPool.of(
            "rev-dup",
            List.of(
                item("SYN-02-b#3", "Shared?", "answer B"),
                item("SYN-01-a#1", "Shared?", "answer A"),
                item("SYN-03-c#1", "Shared?", "answer A"),
                item("SYN-04-d#1", "Alone?", "answer D")),
            List.of());
    Map<String, BaselineQuestionMapper.PlannedItem> plan = new HashMap<>();
    List<String> order = new ArrayList<>();
    for (BaselineQuestionMapper.PlannedItem p : BaselineQuestionMapper.plan(pool)) {
      plan.put(p.item().legacyId(), p);
      order.add(p.item().legacyId());
    }
    assertThat(order).containsExactly("SYN-01-a#1", "SYN-02-b#3", "SYN-03-c#1", "SYN-04-d#1");
    assertThat(plan.get("SYN-01-a#1").duplicateOf()).isNull();
    assertThat(plan.get("SYN-01-a#1").sharedStemWith()).containsExactly("SYN-02-b#3");
    assertThat(plan.get("SYN-02-b#3").sharedStemWith()).containsExactly("SYN-01-a#1");
    assertThat(plan.get("SYN-03-c#1").duplicateOf()).isEqualTo("SYN-01-a#1");
    assertThat(plan.get("SYN-03-c#1").sharedStemWith()).isEmpty();
    assertThat(plan.get("SYN-04-d#1").duplicateOf()).isNull();
    assertThat(plan.get("SYN-04-d#1").sharedStemWith()).isEmpty();
  }

  /**
   * The real pool, measured: no two items share both stem and answer (so no DUPLICATE row), and exactly four stems are
   * shared by two items each with different answers (eight items, each imported as its own question).
   */
  @Test
  void theRealPoolHasNoTrueDuplicateAndFourSharedStemPairs() {
    List<BaselineQuestionMapper.PlannedItem> plan = BaselineQuestionMapper.plan(StudyContentPoolSourceTest.realPool());
    assertThat(plan).hasSize(487);
    assertThat(plan.stream().filter(p -> p.duplicateOf() != null)).isEmpty();
    List<BaselineQuestionMapper.PlannedItem> shared = plan.stream().filter(p -> !p.sharedStemWith().isEmpty()).toList();
    assertThat(shared).hasSize(8);
    assertThat(shared).allSatisfy(p -> assertThat(p.sharedStemWith()).hasSize(1));
  }

  private static List<String> concat(String head, List<String> tail) {
    List<String> all = new ArrayList<>();
    all.add(head);
    all.addAll(tail);
    return all;
  }
}
