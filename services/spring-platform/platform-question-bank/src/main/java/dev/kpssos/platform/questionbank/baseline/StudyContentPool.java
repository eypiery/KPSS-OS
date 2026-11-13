package dev.kpssos.platform.questionbank.baseline;

import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * One revision of the {@code @kpss/study-content} question pool as the W5-N baseline import reads it (owner decision D2;
 * the checked-in file {@code baseline/study-content-pool.<revision>.json} written by {@code
 * scripts/qb/export-study-content-pool.ts}, format {@value #FORMAT}).
 *
 * <p>AUTHORING / SECRET MATERIAL: an item holds the correct answer and its post-answer explanation. Nothing here is
 * learner-facing; {@link #toString()} and the nested records print ids only.
 *
 * <p>Invariants (checked on construction, so a synthetic pool built in a test obeys them too): a file-name-safe revision;
 * item and non-pool ids non-blank and unique ACROSS both lists; each item has a non-blank stem and answer, 3–10 non-blank
 * distractors (decision T8: all of them become options) and a {@code kural} / {@code hata} explanation; {@link
 * #subjectCounts()} holds every subject (zero included) and equals the items per subject. {@code sectionTitle} has no
 * slot (T8: it leaks the answer).
 */
public record StudyContentPool(
    String format,
    String source,
    String contentVersion,
    String revision,
    int totalTopics,
    Map<QuestionSubject, Integer> subjectCounts,
    List<Item> items,
    List<NonPoolChallenge> nonPoolChallenges) {

  public static final String FORMAT = "kpss-qb-study-content-pool/v1";
  public static final String SOURCE = "@kpss/study-content";
  public static final int MIN_DISTRACTORS = 3;
  public static final int MAX_DISTRACTORS = 10;
  private static final Pattern REVISION = Pattern.compile("^[A-Za-z0-9._-]{1,48}$");
  private static final int MAX_ID_LENGTH = 200;

  /** One pool item: a legacy challenge with its answer, distractors and explanation (verbatim from the package). */
  public record Item(
      String legacyId,
      QuestionSubject subject,
      String topicSlug,
      String prompt,
      String correct,
      List<String> distractors,
      String shape,
      String explanationKind,
      String explanationText) {

    public Item {
      requireId(legacyId, "item legacyId");
      Objects.requireNonNull(subject, "item subject");
      requireText(topicSlug, legacyId, "topicSlug");
      requireText(prompt, legacyId, "prompt");
      requireText(correct, legacyId, "correct");
      Objects.requireNonNull(distractors, "distractors");
      if (distractors.size() < MIN_DISTRACTORS || distractors.size() > MAX_DISTRACTORS) {
        throw new StudyContentPoolFormatException("pool item " + legacyId + " needs " + MIN_DISTRACTORS + "-" + MAX_DISTRACTORS + " distractors");
      }
      for (String d : distractors) requireText(d, legacyId, "distractor");
      requireText(shape, legacyId, "shape");
      if (!"kural".equals(explanationKind) && !"hata".equals(explanationKind)) {
        throw new StudyContentPoolFormatException("pool item " + legacyId + " has an explanation kind other than kural / hata");
      }
      requireText(explanationText, legacyId, "explanation text");
      distractors = List.copyOf(distractors);
    }

    /** Never prints the stem, the answer, the distractors or the explanation. */
    @Override
    public String toString() {
      return "StudyContentPool.Item[" + legacyId + "]";
    }
  }

  /** A legacy challenge that is NOT in {@code getQuestionPool()}, with the exporter's reason. */
  public record NonPoolChallenge(String legacyId, QuestionSubject subject, String topicSlug, String reason) {

    public NonPoolChallenge {
      requireId(legacyId, "challenge legacyId");
      Objects.requireNonNull(subject, "challenge subject");
      requireText(topicSlug, legacyId, "topicSlug");
      requireText(reason, legacyId, "reason");
    }
  }

  public StudyContentPool {
    if (!FORMAT.equals(format)) throw new StudyContentPoolFormatException("not a " + FORMAT + " pool");
    if (!SOURCE.equals(source)) throw new StudyContentPoolFormatException("the pool source must be " + SOURCE);
    if (contentVersion == null || contentVersion.isBlank()) throw new StudyContentPoolFormatException("the pool has no content version");
    if (revision == null || !REVISION.matcher(revision).matches()) {
      throw new StudyContentPoolFormatException("the pool revision is not a file-name-safe token");
    }
    if (totalTopics < 0) throw new StudyContentPoolFormatException("totalTopics must not be negative");
    Objects.requireNonNull(items, "items");
    Objects.requireNonNull(nonPoolChallenges, "nonPoolChallenges");
    Objects.requireNonNull(subjectCounts, "subjectCounts");
    Set<String> ids = new HashSet<>();
    Map<QuestionSubject, Integer> actual = zeroCounts();
    for (Item item : items) {
      Objects.requireNonNull(item, "item");
      if (!ids.add(item.legacyId())) throw new StudyContentPoolFormatException("duplicate legacy id " + item.legacyId());
      actual.merge(item.subject(), 1, Integer::sum);
    }
    for (NonPoolChallenge c : nonPoolChallenges) {
      Objects.requireNonNull(c, "non-pool challenge");
      if (!ids.add(c.legacyId())) throw new StudyContentPoolFormatException("duplicate legacy id " + c.legacyId());
    }
    if (!actual.equals(new EnumMap<>(subjectCounts))) {
      throw new StudyContentPoolFormatException("the declared subject counts do not match the items");
    }
    subjectCounts = Collections.unmodifiableMap(new EnumMap<>(actual));
    items = List.copyOf(items);
    nonPoolChallenges = List.copyOf(nonPoolChallenges);
  }

  /** A pool whose subject counts are derived from its items (synthetic pools, tests). */
  public static StudyContentPool of(String revision, List<Item> items, List<NonPoolChallenge> nonPoolChallenges) {
    Map<QuestionSubject, Integer> counts = zeroCounts();
    for (Item item : items) counts.merge(item.subject(), 1, Integer::sum);
    return new StudyContentPool(FORMAT, SOURCE, "1.0.0", revision, 0, counts, items, nonPoolChallenges);
  }

  /** Every legacy id the revision names (pool items first, then the non-pool challenges). */
  public List<String> allLegacyIds() {
    List<String> all = new ArrayList<>(items.size() + nonPoolChallenges.size());
    items.forEach(i -> all.add(i.legacyId()));
    nonPoolChallenges.forEach(c -> all.add(c.legacyId()));
    return all;
  }

  static Map<QuestionSubject, Integer> zeroCounts() {
    Map<QuestionSubject, Integer> counts = new EnumMap<>(QuestionSubject.class);
    for (QuestionSubject s : QuestionSubject.values()) counts.put(s, 0);
    return counts;
  }

  private static void requireId(String id, String what) {
    if (id == null || id.isBlank() || id.length() > MAX_ID_LENGTH || !id.strip().equals(id)) {
      throw new StudyContentPoolFormatException(what + " must be a non-blank, trimmed id of at most " + MAX_ID_LENGTH + " chars");
    }
  }

  private static void requireText(String text, String legacyId, String what) {
    if (text == null || text.isBlank()) throw new StudyContentPoolFormatException("pool entry " + legacyId + " has a blank " + what);
  }

  @Override
  public String toString() {
    return "StudyContentPool[" + revision + ", items=" + items.size() + ", nonPool=" + nonPoolChallenges.size() + "]";
  }
}
