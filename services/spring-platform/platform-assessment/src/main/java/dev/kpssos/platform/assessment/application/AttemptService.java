package dev.kpssos.platform.assessment.application;

import dev.kpssos.platform.assessment.application.AttemptModel.AttemptResult;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptView;
import dev.kpssos.platform.assessment.application.AttemptModel.GradingKey;
import dev.kpssos.platform.assessment.application.AttemptModel.PinnedQuestion;
import dev.kpssos.platform.assessment.application.AttemptModel.StoredAttempt;
import dev.kpssos.platform.assessment.application.AttemptModel.ViewAnswer;
import dev.kpssos.platform.assessment.application.AttemptModel.ViewQuestion;
import dev.kpssos.platform.assessment.application.AttemptPreparationPort.PreparationPin;
import dev.kpssos.platform.assessment.application.AttemptStores.AttemptStore;
import dev.kpssos.platform.assessment.application.AttemptStores.GradingKeySource;
import dev.kpssos.platform.assessment.application.AttemptStores.PinnedQuestionCatalog;
import dev.kpssos.platform.assessment.application.AttemptStores.ResultRow;
import dev.kpssos.platform.assessment.application.AttemptStores.StoredResult;
import dev.kpssos.platform.assessment.application.AttemptStores.Transactions;
import dev.kpssos.platform.assessment.application.ScoringPolicyPort.ScoringPolicyPin;
import dev.kpssos.platform.assessment.domain.attempt.Answer;
import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.attempt.AttemptException;
import dev.kpssos.platform.assessment.domain.grading.Grader;
import dev.kpssos.platform.assessment.domain.grading.GradingResult;
import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * The greenfield attempt engine (WAVE9_EXECUTION_BRIEF §4 W9-E; D-W9-6, D-W9-7, T5, T6). Deterministic server-side MCQ
 * grading over Assessment-owned pinned copies only, no LLM (§AI17).
 *
 * <ul>
 *   <li>{@link #start}: the caller's baseline Preparation (none → {@code PREPARATION_NOT_ESTABLISHED}), its pinned
 *       ExamVersion ({@code BaselineTarget.KPSS_V1.examVersionId}) and that version's Exam Catalog scoring policy (none →
 *       {@code SCORING_POLICY_NOT_REGISTERED}) are pinned on the attempt (policy id + hash). The explicit ordered question
 *       list must be 1..Σ questionCount long with no repeat (W9-D), and every question must already be pinned in
 *       Assessment (else {@code QUESTION_NOT_PINNED}: never a Question Bank fallback);
 *   <li>{@link #recordAnswer}: an upsert while STARTED (re-answering replaces the row; {@code null} records a blank),
 *       refused after submit ({@code ATTEMPT_ALREADY_SUBMITTED}); the option must be one of the pinned snapshot's;
 *   <li>{@link #submit}: under a {@code FOR UPDATE} lock on the attempt, the immutable grading keys are read with the
 *       grader pool and checked against the content hash each question was pinned with (else {@code
 *       GRADING_KEY_UNAVAILABLE}); W9-D's {@link Grader} grades under the pinned policy's {@link ScoringRule}; then the
 *       status change, the SPRING_ATTEMPT result, its sections and the {@code assessment.attempt.completed} v1 outbox row
 *       are written in ONE runtime-pool transaction. Submit is idempotent by attempt id: a second (or concurrent) call
 *       returns the stored result and writes nothing;
 *   <li>{@link #get}: the learner's own view (snapshots + answers). A foreign attempt is {@code NOT_FOUND} everywhere.
 * </ul>
 *
 * <p>The subject is always the caller-verified user id: no client user or Preparation selector exists (T9). Nothing here
 * reaches a {@code questionbank} class or schema.
 */
public final class AttemptService {

  /**
   * {@code assessment_result.name} of a SPRING_ATTEMPT result. The column is NOT NULL, but an attempt has no
   * learner-entered name and no product naming rule exists (TBD, product), so no value is invented: the empty string.
   */
  public static final String ATTEMPT_RESULT_NAME = "";

  static final String RESULT_ID_PATH = "kpss-os:assessment:v1:attempt-result:";

  private final AttemptPreparationPort preparations;
  private final ScoringPolicyPort policies;
  private final PinnedQuestionCatalog pinned;
  private final GradingKeySource keys;
  private final AttemptStore store;
  private final Transactions transactions;
  private final Clock clock;
  private final Supplier<UUID> attemptIds;

  public AttemptService(
      AttemptPreparationPort preparations,
      ScoringPolicyPort policies,
      PinnedQuestionCatalog pinned,
      GradingKeySource keys,
      AttemptStore store,
      Transactions transactions,
      Clock clock,
      Supplier<UUID> attemptIds) {
    this.preparations = Objects.requireNonNull(preparations, "preparations");
    this.policies = Objects.requireNonNull(policies, "policies");
    this.pinned = Objects.requireNonNull(pinned, "pinned");
    this.keys = Objects.requireNonNull(keys, "keys");
    this.store = Objects.requireNonNull(store, "store");
    this.transactions = Objects.requireNonNull(transactions, "transactions");
    this.clock = Objects.requireNonNull(clock, "clock");
    this.attemptIds = Objects.requireNonNull(attemptIds, "attemptIds");
  }

  /** The deterministic SPRING_ATTEMPT result id of {@code attemptId} (one result per attempt). */
  public static UUID resultIdOf(UUID attemptId) {
    return UUID.nameUUIDFromBytes((RESULT_ID_PATH + Objects.requireNonNull(attemptId, "attemptId")).getBytes(StandardCharsets.UTF_8));
  }

  /** Starts an attempt of {@code userId} over the ordered {@code questionVersionIds}. */
  public AttemptView start(UUID userId, List<UUID> questionVersionIds) {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(questionVersionIds, "questionVersionIds");
    if (questionVersionIds.isEmpty()) throw new AttemptRefusedException(AttemptRefusal.ATTEMPT_SIZE_OUT_OF_RANGE);
    if (new LinkedHashSet<>(questionVersionIds).size() != questionVersionIds.size()) {
      throw new AttemptRefusedException(AttemptRefusal.DUPLICATE_QUESTION);
    }
    PreparationPin preparation =
        preparations.baselinePreparation(userId).orElseThrow(() -> new AttemptRefusedException(AttemptRefusal.PREPARATION_NOT_ESTABLISHED));
    ScoringPolicyPin policy =
        policies.find(preparation.examVersionId()).orElseThrow(() -> new AttemptRefusedException(AttemptRefusal.SCORING_POLICY_NOT_REGISTERED));
    Attempt attempt;
    try {
      attempt =
          Attempt.start(
              attemptIds.get(),
              userId,
              preparation.preparationId(),
              preparation.examVersionId(),
              policy.policyId(),
              policy.policyHash(),
              questionVersionIds,
              policy.totalQuestionCount(),
              now());
    } catch (AttemptException refused) {
      throw new AttemptRefusedException(AttemptRefusal.of(refused.failure()));
    }
    Map<UUID, PinnedQuestion> rows = pinned.find(attempt.questionVersionIds());
    Map<UUID, String> hashes = new HashMap<>();
    for (UUID q : attempt.questionVersionIds()) {
      PinnedQuestion row = rows.get(q);
      if (row == null) throw new AttemptRefusedException(AttemptRefusal.QUESTION_NOT_PINNED);
      hashes.put(q, row.contentHash());
    }
    Attempt started = attempt;
    transactions.inTransaction(
        () -> {
          store.insert(started, hashes);
          return null;
        });
    return view(started, rows);
  }

  /** Records (or replaces) {@code userId}'s answer; {@code selectedOptionId == null} records a blank. */
  public AttemptView recordAnswer(UUID userId, UUID attemptId, UUID questionVersionId, UUID selectedOptionId) {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(attemptId, "attemptId");
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Attempt answered =
        transactions.inTransaction(
            () -> {
              StoredAttempt stored = store.lock(userId, attemptId).orElseThrow(() -> new AttemptRefusedException(AttemptRefusal.NOT_FOUND));
              Instant at = now();
              Attempt next;
              try {
                next = stored.attempt().answer(questionVersionId, selectedOptionId, at);
              } catch (AttemptException refused) {
                throw new AttemptRefusedException(AttemptRefusal.of(refused.failure()));
              }
              if (selectedOptionId != null) {
                PinnedQuestion row = pinned.find(List.of(questionVersionId)).get(questionVersionId);
                if (row == null || !row.contentHash().equals(stored.contentHashes().get(questionVersionId))) {
                  throw new AttemptRefusedException(AttemptRefusal.QUESTION_NOT_PINNED);
                }
                if (!row.optionIds().contains(selectedOptionId)) {
                  throw new AttemptRefusedException(AttemptRefusal.OPTION_NOT_IN_QUESTION);
                }
              }
              store.upsertAnswer(attemptId, questionVersionId, selectedOptionId, at);
              return next;
            });
    return view(answered, pinned.find(answered.questionVersionIds()));
  }

  /** Submits and grades {@code userId}'s attempt; idempotent by attempt id. */
  public AttemptResult submit(UUID userId, UUID attemptId) {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(attemptId, "attemptId");
    return transactions.inTransaction(
        () -> {
          StoredAttempt stored = store.lock(userId, attemptId).orElseThrow(() -> new AttemptRefusedException(AttemptRefusal.NOT_FOUND));
          Attempt attempt = stored.attempt();
          ScoringPolicyPin policy = pinnedPolicy(attempt);
          GradingResult grade = grade(stored, policy);
          if (attempt.submitted()) {
            StoredResult existing =
                store.findResult(attemptId).orElseThrow(() -> new IllegalStateException("a SUBMITTED attempt has no stored result"));
            if (!existing.sections().equals(grade.sections())) {
              throw new IllegalStateException("the stored result disagrees with a re-grade of the same immutable inputs");
            }
            return new AttemptResult(existing.resultId(), attemptId, attempt.submittedAt(), existing.sections(), grade.questions());
          }
          Instant submittedAt = now();
          Attempt submitted;
          try {
            submitted = attempt.submit(submittedAt);
          } catch (AttemptException refused) {
            throw new AttemptRefusedException(AttemptRefusal.of(refused.failure()));
          }
          UUID resultId = resultIdOf(attemptId);
          store.markSubmitted(attemptId, submittedAt);
          store.insertResult(
              new ResultRow(
                  resultId,
                  attemptId,
                  submitted.userId(),
                  submitted.preparationId(),
                  submitted.examVersionId(),
                  submitted.scoringPolicyId(),
                  LocalDate.ofInstant(submittedAt, ZoneOffset.UTC),
                  ATTEMPT_RESULT_NAME,
                  submitted.questionCount()),
              grade.sections());
          store.appendOutbox(AttemptCompletedEvents.envelope(submitted, grade.sections(), grade.questions(), submittedAt));
          return new AttemptResult(resultId, attemptId, submittedAt, grade.sections(), grade.questions());
        });
  }

  /** {@code userId}'s own attempt. */
  public AttemptView get(UUID userId, UUID attemptId) {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(attemptId, "attemptId");
    StoredAttempt stored = store.find(userId, attemptId).orElseThrow(() -> new AttemptRefusedException(AttemptRefusal.NOT_FOUND));
    return view(stored.attempt(), pinned.find(stored.attempt().questionVersionIds()));
  }

  /**
   * The scoring rule the attempt pinned at start. The policy is immutable, so the id and hash read back now must be the
   * pinned ones; a different (or missing) policy fails closed instead of grading under another rule.
   */
  private ScoringPolicyPin pinnedPolicy(Attempt attempt) {
    ScoringPolicyPin policy =
        policies.find(attempt.examVersionId()).orElseThrow(() -> new AttemptRefusedException(AttemptRefusal.SCORING_POLICY_NOT_REGISTERED));
    if (!policy.policyId().equals(attempt.scoringPolicyId()) || !policy.policyHash().equals(attempt.scoringPolicyHash())) {
      throw new IllegalStateException("the scoring policy no longer matches the one the attempt pinned");
    }
    return policy;
  }

  private GradingResult grade(StoredAttempt stored, ScoringPolicyPin policy) {
    Attempt attempt = stored.attempt();
    Map<UUID, PinnedQuestion> rows = pinned.find(attempt.questionVersionIds());
    Map<UUID, GradingKey> keyRows = keys.keys(attempt.questionVersionIds());
    for (UUID q : attempt.questionVersionIds()) {
      String pinnedHash = stored.contentHashes().get(q);
      PinnedQuestion row = rows.get(q);
      GradingKey key = keyRows.get(q);
      if (row == null || !row.contentHash().equals(pinnedHash)) throw new AttemptRefusedException(AttemptRefusal.QUESTION_NOT_PINNED);
      if (key == null || !key.contentHash().equals(pinnedHash)) throw new AttemptRefusedException(AttemptRefusal.GRADING_KEY_UNAVAILABLE);
    }
    ScoringRule rule = ScoringRule.netWrongPenalty(policy.wrongAnswersPerDeduction(), policy.netScale());
    return Grader.grade(attempt.toGradable(q -> rows.get(q).subject(), q -> keyRows.get(q).correctOptionId()), rule);
  }

  private static AttemptView view(Attempt attempt, Map<UUID, PinnedQuestion> rows) {
    List<ViewQuestion> questions = new ArrayList<>(attempt.questionCount());
    int position = 1;
    for (UUID q : attempt.questionVersionIds()) {
      PinnedQuestion row = rows.get(q);
      if (row == null) throw new AttemptRefusedException(AttemptRefusal.QUESTION_NOT_PINNED);
      questions.add(new ViewQuestion(position++, q, row.snapshotJson()));
    }
    List<ViewAnswer> answers = new ArrayList<>(attempt.answers().size());
    for (Answer a : attempt.answers().values()) answers.add(new ViewAnswer(a.questionVersionId(), a.selectedOptionId()));
    return new AttemptView(attempt.id(), attempt.status(), questions, answers);
  }

  /** The clock truncated to microseconds, the precision {@code timestamptz} stores (a read-back then compares equal). */
  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
