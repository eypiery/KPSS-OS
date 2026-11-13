package dev.kpssos.platform.questionbank.baseline;

import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import dev.kpssos.platform.questionbank.domain.QuestionDraft;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.UUID;

/**
 * The pure W5-N mapping from a {@link StudyContentPool} item to a {@code MIGRATION_BASELINE} QuestionVersion (no IO).
 *
 * <ul>
 *   <li><b>Identity</b>: {@code question_id = }{@link QuestionBankIdentity#legacyItemQuestionId}{@code (legacyId)}, i.e.
 *       {@code nameUUID("kpss-os:question-bank:v1:legacy-item:" + legacyId)}; publish sequence 1; origin {@code
 *       MIGRATION_BASELINE}; version and option ids exactly as every publish mints them ({@link
 *       PublishedQuestionVersion#mint}).
 *   <li><b>Options</b> (decision T8): the correct answer plus ALL of the item's distractors (3–10, so 4–11 options), in a
 *       deterministic Fisher–Yates shuffle seeded by the legacy id — {@link Random} (its LCG is fixed by the Java SE
 *       specification, so the order is identical on every JDK) seeded with the first 8 bytes (big-endian) of {@code
 *       SHA-256("kpss-os:question-bank:v1:baseline-option-order:" + legacyId)} over the list {@code [correct,
 *       distractors...]}. The correct position therefore varies across items and never depends on anything but the item.
 *       Delivery-time sampling is Wave 6.
 *   <li><b>Feedback</b> (decision T7): the item's explanation is post-answer feedback — release policy {@code
 *       AFTER_ANSWER}, so it is stored only in {@code question_version_secret.unreleased_rationale}; no released rationale,
 *       no rubric, no difficulty, no concept ids (T9 allows an empty list for {@code MIGRATION_BASELINE} only), no exam
 *       mappings.
 *   <li><b>Duplicates</b>: two items with the SAME stem AND the SAME answer are one question — the first in legacy-id
 *       (UTF-16 code-unit) order is imported, every later one is mapped {@code DUPLICATE} to it. Items that only share a
 *       stem (different answers) are distinct questions: each is imported, and its map row names the siblings.
 * </ul>
 */
public final class BaselineQuestionMapper {

  static final String OPTION_ORDER_NAMESPACE = QuestionBankIdentity.NAMESPACE + ":baseline-option-order:";

  private static final Comparator<String> CODE_UNITS = Comparator.naturalOrder();

  private BaselineQuestionMapper() {}

  /**
   * One pool item placed in the revision's plan.
   *
   * @param duplicateOf the legacy id of the imported item with the same stem and answer, or {@code null}
   * @param sharedStemWith the legacy ids of the other imported items with the same stem but a different answer
   */
  public record PlannedItem(StudyContentPool.Item item, UUID questionId, String duplicateOf, List<String> sharedStemWith) {

    public PlannedItem {
      Objects.requireNonNull(item, "item");
      Objects.requireNonNull(questionId, "questionId");
      sharedStemWith = List.copyOf(sharedStemWith);
    }

    @Override
    public String toString() {
      return "PlannedItem[" + item.legacyId() + (duplicateOf == null ? "" : ", duplicateOf=" + duplicateOf) + "]";
    }
  }

  /** The options of {@code item} in their stored (shuffled) order; position 0-based. */
  public static List<String> optionOrder(StudyContentPool.Item item) {
    List<String> options = new ArrayList<>(item.distractors().size() + 1);
    options.add(item.correct());
    options.addAll(item.distractors());
    Random random = new Random(seed(item.legacyId()));
    for (int i = options.size() - 1; i > 0; i--) {
      int j = random.nextInt(i + 1);
      Collections.swap(options, i, j);
    }
    return options;
  }

  /**
   * The baseline authoring draft of {@code item} (never stored as a revision: a baseline question has none).
   *
   * @throws BaselineImportException when the item violates a Question Bank draft rule
   */
  public static QuestionDraft draft(StudyContentPool.Item item) {
    List<String> options = optionOrder(item);
    try {
      return new QuestionDraft(
          item.prompt(),
          options,
          options.indexOf(item.correct()),
          null,
          item.explanationText(),
          RationaleReleasePolicy.AFTER_ANSWER,
          null,
          List.of(),
          List.of());
    } catch (QuestionBankCommandException e) {
      throw new BaselineImportException("pool item " + item.legacyId() + " is not a valid Question Bank question: " + e.getMessage(), e);
    }
  }

  /** The MIGRATION_BASELINE version (sequence 1) of {@code item}, published at {@code publishedAt}. */
  public static PublishedQuestionVersion mint(StudyContentPool.Item item, Instant publishedAt) {
    return PublishedQuestionVersion.mint(
        QuestionBankIdentity.legacyItemQuestionId(item.legacyId()), item.subject(), QuestionOrigin.MIGRATION_BASELINE, 1, draft(item), publishedAt);
  }

  /** Every pool item of {@code pool} with its duplicate / shared-stem classification, in legacy-id order. */
  public static List<PlannedItem> plan(StudyContentPool pool) {
    List<StudyContentPool.Item> items = new ArrayList<>(pool.items());
    items.sort(Comparator.comparing(StudyContentPool.Item::legacyId, CODE_UNITS));
    Map<String, String> firstBySameQuestion = new HashMap<>();
    Map<String, String> duplicateOf = new HashMap<>();
    Map<String, List<StudyContentPool.Item>> importedByStem = new LinkedHashMap<>();
    for (StudyContentPool.Item item : items) {
      String key = item.prompt() + '\u0000' + item.correct();
      String first = firstBySameQuestion.putIfAbsent(key, item.legacyId());
      if (first != null) {
        duplicateOf.put(item.legacyId(), first);
      } else {
        importedByStem.computeIfAbsent(item.prompt(), k -> new ArrayList<>()).add(item);
      }
    }
    List<PlannedItem> planned = new ArrayList<>(items.size());
    for (StudyContentPool.Item item : items) {
      List<String> siblings = new ArrayList<>();
      if (!duplicateOf.containsKey(item.legacyId())) {
        for (StudyContentPool.Item other : importedByStem.get(item.prompt())) {
          if (!other.legacyId().equals(item.legacyId())) siblings.add(other.legacyId());
        }
      }
      planned.add(
          new PlannedItem(item, QuestionBankIdentity.legacyItemQuestionId(item.legacyId()), duplicateOf.get(item.legacyId()), siblings));
    }
    return planned;
  }

  private static long seed(String legacyId) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest((OPTION_ORDER_NAMESPACE + legacyId).getBytes(StandardCharsets.UTF_8));
      return ByteBuffer.wrap(digest, 0, Long.BYTES).getLong();
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException("SHA-256 is a mandatory JDK algorithm", impossible);
    }
  }
}
