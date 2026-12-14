package dev.kpssos.platform.assessment.domain.attempt;

import dev.kpssos.platform.assessment.domain.grading.GradableAnswer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

/**
 * The attempt state machine (Wave 9 W9-D; WAVE9_EXECUTION_BRIEF D-W9-6, D-W9-7, T2). Immutable: every transition
 * returns a new value; the store (W9-E) persists it.
 *
 * <ul>
 *   <li>{@link #start}: an explicit ordered list of pinned question versions, {@code 1 ≤ n ≤ maxQuestions} (Σ section
 *       question counts of the pinned exam version; 120 for KPSS v1) → else {@code ATTEMPT_SIZE_OUT_OF_RANGE}; no question
 *       twice → else {@code DUPLICATE_QUESTION}. It pins the exam version and the scoring policy id + hash;
 *   <li>{@link #answer}: allowed while {@code STARTED}; re-answering REPLACES the previous answer (selecting {@code null}
 *       records a blank); a question outside the attempt → {@code QUESTION_NOT_IN_ATTEMPT};
 *   <li>{@link #submit}: {@code STARTED → SUBMITTED}; afterwards every {@code answer} or {@code submit} →
 *       {@code ATTEMPT_ALREADY_SUBMITTED} (submit idempotency by attempt id is the service's job: it reads the stored
 *       result instead of submitting twice).
 * </ul>
 *
 * No blueprint, exam form or timer exists (D-W9-6: TBD, product). Pure: the caller passes every instant.
 */
public record Attempt(
    UUID id,
    UUID userId,
    UUID preparationId,
    UUID examVersionId,
    UUID scoringPolicyId,
    String scoringPolicyHash,
    AttemptStatus status,
    List<UUID> questionVersionIds,
    Map<UUID, Answer> answers,
    Instant startedAt,
    Instant submittedAt) {

  /**
   * Validates every invariant; use {@link #start} for a new attempt and this constructor to rehydrate a stored one.
   *
   * @throws AttemptException {@code DUPLICATE_QUESTION} for a repeated question, {@code QUESTION_NOT_IN_ATTEMPT} for an
   *     answer outside the attempt
   */
  public Attempt {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(preparationId, "preparationId");
    Objects.requireNonNull(examVersionId, "examVersionId");
    Objects.requireNonNull(scoringPolicyId, "scoringPolicyId");
    Objects.requireNonNull(scoringPolicyHash, "scoringPolicyHash");
    Objects.requireNonNull(status, "status");
    Objects.requireNonNull(questionVersionIds, "questionVersionIds");
    Objects.requireNonNull(answers, "answers");
    Objects.requireNonNull(startedAt, "startedAt");
    if (questionVersionIds.isEmpty()) {
      throw new AttemptException(AttemptFailure.ATTEMPT_SIZE_OUT_OF_RANGE);
    }
    Set<UUID> distinct = new HashSet<>();
    for (UUID q : questionVersionIds) {
      Objects.requireNonNull(q, "questionVersionId");
      if (!distinct.add(q)) {
        throw new AttemptException(AttemptFailure.DUPLICATE_QUESTION);
      }
    }
    for (Map.Entry<UUID, Answer> e : answers.entrySet()) {
      Objects.requireNonNull(e.getValue(), "answer");
      if (!e.getKey().equals(e.getValue().questionVersionId())) {
        throw new IllegalArgumentException("answers must be keyed by their question version");
      }
      if (!distinct.contains(e.getKey())) {
        throw new AttemptException(AttemptFailure.QUESTION_NOT_IN_ATTEMPT);
      }
    }
    if ((status == AttemptStatus.SUBMITTED) != (submittedAt != null)) {
      throw new IllegalArgumentException("submittedAt is set exactly when the attempt is SUBMITTED");
    }
    questionVersionIds = List.copyOf(questionVersionIds);
    // keep answers in attempt position order, so iteration is deterministic
    Map<UUID, Answer> ordered = new LinkedHashMap<>();
    for (UUID q : questionVersionIds) {
      Answer a = answers.get(q);
      if (a != null) ordered.put(q, a);
    }
    answers = Collections.unmodifiableMap(ordered);
  }

  /**
   * Starts a new attempt over {@code questionVersionIds} (position = list index).
   *
   * @param maxQuestions the pinned exam version's total question count (Σ section question counts)
   */
  public static Attempt start(
      UUID id,
      UUID userId,
      UUID preparationId,
      UUID examVersionId,
      UUID scoringPolicyId,
      String scoringPolicyHash,
      List<UUID> questionVersionIds,
      int maxQuestions,
      Instant startedAt) {
    Objects.requireNonNull(questionVersionIds, "questionVersionIds");
    if (maxQuestions < 1) {
      throw new IllegalArgumentException("maxQuestions must be >= 1");
    }
    if (questionVersionIds.isEmpty() || questionVersionIds.size() > maxQuestions) {
      throw new AttemptException(AttemptFailure.ATTEMPT_SIZE_OUT_OF_RANGE);
    }
    return new Attempt(
        id, userId, preparationId, examVersionId, scoringPolicyId, scoringPolicyHash, AttemptStatus.STARTED, questionVersionIds, Map.of(), startedAt, null);
  }

  /** Records (or replaces) the answer to {@code questionVersionId}; {@code selectedOptionId == null} records a blank. */
  public Attempt answer(UUID questionVersionId, UUID selectedOptionId, Instant answeredAt) {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(answeredAt, "answeredAt");
    if (status == AttemptStatus.SUBMITTED) {
      throw new AttemptException(AttemptFailure.ATTEMPT_ALREADY_SUBMITTED);
    }
    if (!questionVersionIds.contains(questionVersionId)) {
      throw new AttemptException(AttemptFailure.QUESTION_NOT_IN_ATTEMPT);
    }
    Map<UUID, Answer> next = new LinkedHashMap<>(answers);
    next.put(questionVersionId, new Answer(questionVersionId, selectedOptionId, answeredAt));
    return new Attempt(id, userId, preparationId, examVersionId, scoringPolicyId, scoringPolicyHash, status, questionVersionIds, next, startedAt, null);
  }

  /** {@code STARTED → SUBMITTED}. */
  public Attempt submit(Instant submittedAt) {
    Objects.requireNonNull(submittedAt, "submittedAt");
    if (status == AttemptStatus.SUBMITTED) {
      throw new AttemptException(AttemptFailure.ATTEMPT_ALREADY_SUBMITTED);
    }
    return new Attempt(
        id, userId, preparationId, examVersionId, scoringPolicyId, scoringPolicyHash, AttemptStatus.SUBMITTED, questionVersionIds, answers, startedAt, submittedAt);
  }

  public boolean submitted() {
    return status == AttemptStatus.SUBMITTED;
  }

  public int questionCount() {
    return questionVersionIds.size();
  }

  /** The current answer to {@code questionVersionId}, if any. */
  public Optional<Answer> answerFor(UUID questionVersionId) {
    return Optional.ofNullable(answers.get(questionVersionId));
  }

  /**
   * One {@link GradableAnswer} per question in position order; an unanswered question is graded as blank.
   *
   * @param sectionOf the pinned question's section (QB subject wire value)
   * @param keyOf the pinned grading key; a missing key is a defect ({@link NullPointerException} from the record)
   */
  public List<GradableAnswer> toGradable(Function<UUID, String> sectionOf, Function<UUID, UUID> keyOf) {
    Objects.requireNonNull(sectionOf, "sectionOf");
    Objects.requireNonNull(keyOf, "keyOf");
    List<GradableAnswer> out = new ArrayList<>(questionVersionIds.size());
    for (UUID q : questionVersionIds) {
      Answer a = answers.get(q);
      out.add(new GradableAnswer(q, sectionOf.apply(q), a == null ? null : a.selectedOptionId(), keyOf.apply(q)));
    }
    return out;
  }
}
