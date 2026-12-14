package dev.kpssos.platform.assessment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptResult;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptView;
import dev.kpssos.platform.assessment.application.AttemptModel.GradingKey;
import dev.kpssos.platform.assessment.application.AttemptModel.PinnedQuestion;
import dev.kpssos.platform.assessment.application.AttemptModel.StoredAttempt;
import dev.kpssos.platform.assessment.application.AttemptPreparationPort.PreparationPin;
import dev.kpssos.platform.assessment.application.AttemptStores.AttemptStore;
import dev.kpssos.platform.assessment.application.AttemptStores.ResultRow;
import dev.kpssos.platform.assessment.application.AttemptStores.StoredResult;
import dev.kpssos.platform.assessment.application.ScoringPolicyPort.ScoringPolicyPin;
import dev.kpssos.platform.assessment.domain.attempt.Answer;
import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.attempt.AttemptStatus;
import dev.kpssos.platform.assessment.domain.grading.Outcome;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/**
 * W9-E pure tests of {@link AttemptService} over in-memory fakes (no database): every refusal is typed and writes
 * nothing, re-answering replaces, submit is idempotent with exactly one result and one outbox envelope, a foreign
 * attempt is {@code NOT_FOUND}, grading never runs on a key of another content hash, and the event carries per question
 * only {@code {questionVersionId, outcome}}. The database-backed proof is {@code AttemptServiceIT}.
 */
class AttemptServiceTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final ContractSchemaValidator SCHEMAS = new ContractSchemaValidator();
  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-00000000a001");
  private static final UUID OTHER = UUID.fromString("00000000-0000-4000-8000-00000000a002");
  private static final UUID PREP = UUID.fromString("00000000-0000-4000-8000-00000000b001");
  private static final UUID EXAM = W9eFixtures.KPSS_V1_EXAM_VERSION;
  private static final Instant NOW = Instant.parse("2026-11-20T10:15:30.123456789Z");

  private final World w = new World();

  @Test
  void startPinsThePreparationTheExamVersionAndThePolicyAndServesOnlyPinnedSnapshots() {
    AttemptView view = w.service().start(USER, List.of(w.q(0), w.q(1)));
    assertThat(view.status()).isEqualTo(AttemptStatus.STARTED);
    assertThat(view.questions()).extracting(AttemptModel.ViewQuestion::position).containsExactly(1, 2);
    assertThat(view.questions().get(0).snapshotJson()).doesNotContain("correctOptionId");
    Attempt stored = w.store.attempts.get(view.attemptId()).attempt();
    assertThat(stored.preparationId()).isEqualTo(PREP);
    assertThat(stored.examVersionId()).isEqualTo(EXAM);
    assertThat(stored.scoringPolicyId()).isEqualTo(W9eFixtures.KPSS_V1_POLICY_FAKE.policyId());
    assertThat(stored.scoringPolicyHash()).isEqualTo(W9eFixtures.KPSS_V1_POLICY_FAKE.policyHash());
    assertThat(stored.startedAt()).isEqualTo(Instant.parse("2026-11-20T10:15:30.123456Z"));
  }

  @Test
  void everyStartRefusalIsTypedAndWritesNothing() {
    assertRefused(() -> w.service().start(USER, List.of()), AttemptRefusal.ATTEMPT_SIZE_OUT_OF_RANGE);
    assertRefused(() -> w.service().start(USER, List.of(w.q(0), w.q(0))), AttemptRefusal.DUPLICATE_QUESTION);
    assertRefused(() -> w.service().start(OTHER, List.of(w.q(0))), AttemptRefusal.PREPARATION_NOT_ESTABLISHED);
    assertRefused(() -> w.service().start(USER, List.of(w.q(0), UUID.randomUUID())), AttemptRefusal.QUESTION_NOT_PINNED);
    w.policy = null;
    assertRefused(() -> w.service().start(USER, List.of(w.q(0))), AttemptRefusal.SCORING_POLICY_NOT_REGISTERED);
    w.policy = new ScoringPolicyPin(W9eFixtures.KPSS_V1_POLICY_FAKE.policyId(), "e".repeat(64), 4, 2, 2);
    assertRefused(() -> w.service().start(USER, List.of(w.q(0), w.q(1), w.q(2))), AttemptRefusal.ATTEMPT_SIZE_OUT_OF_RANGE);
    assertThat(w.store.attempts).isEmpty();
  }

  @Test
  void reAnsweringReplacesTheAnswerAndABlankIsRecordedAsNull() {
    UUID attempt = w.service().start(USER, List.of(w.q(0), w.q(1))).attemptId();
    w.service().recordAnswer(USER, attempt, w.q(0), w.option(0, 1));
    AttemptView view = w.service().recordAnswer(USER, attempt, w.q(0), w.option(0, 2));
    assertThat(view.answers()).hasSize(1);
    assertThat(view.answers().get(0).selectedOptionId()).isEqualTo(w.option(0, 2));
    view = w.service().recordAnswer(USER, attempt, w.q(1), null);
    assertThat(view.answers()).hasSize(2);
    assertThat(view.answers().get(1).selectedOptionId()).isNull();
  }

  @Test
  void answerRefusalsAreTyped() {
    UUID attempt = w.service().start(USER, List.of(w.q(0))).attemptId();
    assertRefused(() -> w.service().recordAnswer(USER, attempt, w.q(1), null), AttemptRefusal.QUESTION_NOT_IN_ATTEMPT);
    assertRefused(() -> w.service().recordAnswer(USER, attempt, w.q(0), UUID.randomUUID()), AttemptRefusal.OPTION_NOT_IN_QUESTION);
    assertRefused(() -> w.service().recordAnswer(OTHER, attempt, w.q(0), null), AttemptRefusal.NOT_FOUND);
    assertRefused(() -> w.service().get(OTHER, attempt), AttemptRefusal.NOT_FOUND);
    assertRefused(() -> w.service().submit(OTHER, attempt), AttemptRefusal.NOT_FOUND);
    w.service().submit(USER, attempt);
    assertRefused(() -> w.service().recordAnswer(USER, attempt, w.q(0), w.option(0, 0)), AttemptRefusal.ATTEMPT_ALREADY_SUBMITTED);
    assertThat(w.store.attempts.get(attempt).attempt().answers()).isEmpty();
  }

  @Test
  void submitGradesBlankAsBlankAndIsIdempotentWithOneResultAndOneEnvelope() throws Exception {
    UUID attempt = w.service().start(USER, List.of(w.q(0), w.q(1), w.q(2), w.q(3), w.q(4))).attemptId();
    w.service().recordAnswer(USER, attempt, w.q(0), w.correct(0)); // CORRECT
    w.service().recordAnswer(USER, attempt, w.q(1), w.wrong(1)); // WRONG
    w.service().recordAnswer(USER, attempt, w.q(2), null); // BLANK (explicit)
    // q3 unanswered -> BLANK; q4 CORRECT
    w.service().recordAnswer(USER, attempt, w.q(4), w.correct(4));
    AttemptResult first = w.service().submit(USER, attempt);
    AttemptResult second = w.service().submit(USER, attempt);

    assertThat(first.sections()).containsExactly(new SectionTally("matematik", 2, 1, 2, new BigDecimal("1.75")));
    assertThat(first.questions()).extracting(q -> q.outcome())
        .containsExactly(Outcome.CORRECT, Outcome.WRONG, Outcome.BLANK, Outcome.BLANK, Outcome.CORRECT);
    assertThat(second.resultId()).isEqualTo(first.resultId()).isEqualTo(AttemptService.resultIdOf(attempt));
    assertThat(second.sections()).isEqualTo(first.sections());
    assertThat(second.submittedAt()).isEqualTo(first.submittedAt());
    assertThat(w.store.results).hasSize(1);
    assertThat(w.store.outbox).hasSize(1);
    ResultRow row = w.store.resultRows.get(0);
    assertThat(row.name()).isEqualTo(AttemptService.ATTEMPT_RESULT_NAME);
    assertThat(row.totalQuestions()).isEqualTo(5);
    assertThat(row.scoringPolicyId()).isEqualTo(W9eFixtures.KPSS_V1_POLICY_FAKE.policyId());

    OutboxEnvelope envelope = w.store.outbox.get(0);
    NeutralEnvelopes.requireStrict(envelope);
    JsonNode neutral = wire(envelope);
    assertThat(SCHEMAS.validate(neutral, ContractSchemaValidator.ENRICHED_ENVELOPE)).isEmpty();
    assertThat(ContractSchemaValidator.forbiddenKeys(neutral)).isEmpty();
    assertThat(neutral.get("eventId").asText()).isEqualTo(AttemptCompletedEvents.eventId(attempt).toString());
    assertThat(neutral.get("payload").get("questions").get(1).toString())
        .isEqualTo("{\"questionVersionId\":\"" + w.q(1) + "\",\"outcome\":\"WRONG\"}");
  }

  /**
   * §4 W9-E "the envelope validates against C" (in-memory form; the stored form is in {@code AttemptServiceIT}). Fails
   * closed while {@code contracts/schema/events/assessment-attempt-completed.v1.json} is absent: BLOCKED-ON-SIBLING W9-C.
   */
  @Test
  void theProducedEnvelopeValidatesAgainstC() throws Exception {
    assertThat(SCHEMAS.exists(ContractSchemaValidator.COMPLETED_EVENT_SCHEMA))
        .as("BLOCKED-ON-SIBLING W9-C: " + ContractSchemaValidator.COMPLETED_EVENT_SCHEMA + " is absent, so the envelope cannot be validated against C")
        .isTrue();
    UUID attempt = w.service().start(USER, List.of(w.q(0), w.q(1), w.q(2))).attemptId();
    w.service().recordAnswer(USER, attempt, w.q(0), w.correct(0));
    w.service().recordAnswer(USER, attempt, w.q(1), w.wrong(1));
    w.service().submit(USER, attempt);
    assertThat(SCHEMAS.validate(wire(w.store.outbox.get(0)), ContractSchemaValidator.COMPLETED_EVENT_SCHEMA)).isEmpty();
  }

  /** The envelope as {@code OutboxStore.append} serializes it, in the relay wire form, read with exact decimals. */
  private static JsonNode wire(OutboxEnvelope envelope) throws Exception {
    return ContractSchemaValidator.wireForm(ContractSchemaValidator.readExact(JSON.writeValueAsString(NeutralEnvelopes.toNeutral(envelope))));
  }

  @Test
  void aKeyPinnedForAnotherContentHashOrAMissingKeyRefusesGradingAndWritesNothing() {
    UUID attempt = w.service().start(USER, List.of(w.q(0), w.q(1))).attemptId();
    w.keys.put(w.q(1), new GradingKey(w.q(1), "9".repeat(64), w.correct(1)));
    assertRefused(() -> w.service().submit(USER, attempt), AttemptRefusal.GRADING_KEY_UNAVAILABLE);
    w.keys.remove(w.q(1));
    assertRefused(() -> w.service().submit(USER, attempt), AttemptRefusal.GRADING_KEY_UNAVAILABLE);
    assertThat(w.store.results).isEmpty();
    assertThat(w.store.outbox).isEmpty();
    assertThat(w.store.attempts.get(attempt).attempt().submitted()).isFalse();
  }

  @Test
  void aPolicyThatNoLongerMatchesThePinnedOneFailsClosed() {
    UUID attempt = w.service().start(USER, List.of(w.q(0))).attemptId();
    w.policy = new ScoringPolicyPin(UUID.fromString("00000000-0000-4000-8000-0000000000ff"), "f".repeat(64), 4, 2, 120);
    assertThatThrownBy(() -> w.service().submit(USER, attempt)).isInstanceOf(IllegalStateException.class);
    assertThat(w.store.results).isEmpty();
  }

  @Test
  void theDomainRefusalsMapByName() {
    for (var f : dev.kpssos.platform.assessment.domain.attempt.AttemptFailure.values()) {
      assertThat(AttemptRefusal.of(f).name()).isEqualTo(f.name());
    }
  }

  private static void assertRefused(Runnable call, AttemptRefusal refusal) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(AttemptRefusedException.class, e -> assertThat(e.refusal()).isEqualTo(refusal));
  }

  /** In-memory ports and stores; synthetic questions with 4 options each, the key at option 2. */
  static final class World {
    final List<PinnedQuestion> questions = new ArrayList<>();
    final Map<UUID, GradingKey> keys = new HashMap<>();
    final MemoryStore store = new MemoryStore();
    ScoringPolicyPin policy = W9eFixtures.KPSS_V1_POLICY_FAKE;
    int ids;

    World() {
      for (int i = 0; i < 6; i++) {
        UUID q = UUID.nameUUIDFromBytes(("w9e-unit-question-" + i).getBytes());
        List<UUID> options = IntStream.range(0, 4).mapToObj(k -> UUID.nameUUIDFromBytes(("w9e-unit-option-" + q + k).getBytes())).toList();
        String hash = String.format("%064x", i + 1);
        questions.add(new PinnedQuestion(q, hash, "matematik", "{\"questionVersionId\":\"" + q + "\"}", options));
        keys.put(q, new GradingKey(q, hash, options.get(2)));
      }
    }

    UUID q(int i) {
      return questions.get(i).questionVersionId();
    }

    UUID option(int i, int k) {
      return questions.get(i).optionIds().get(k);
    }

    UUID correct(int i) {
      return option(i, 2);
    }

    UUID wrong(int i) {
      return option(i, 0);
    }

    AttemptService service() {
      Map<UUID, PinnedQuestion> byId = new LinkedHashMap<>();
      questions.forEach(q -> byId.put(q.questionVersionId(), q));
      return new AttemptService(
          user -> user.equals(USER) ? Optional.of(new PreparationPin(PREP, EXAM)) : Optional.empty(),
          exam -> exam.equals(EXAM) ? Optional.ofNullable(policy) : Optional.empty(),
          wanted -> {
            Map<UUID, PinnedQuestion> m = new HashMap<>();
            wanted.forEach(id -> Optional.ofNullable(byId.get(id)).ifPresent(p -> m.put(id, p)));
            return m;
          },
          wanted -> {
            Map<UUID, GradingKey> m = new HashMap<>();
            wanted.forEach(id -> Optional.ofNullable(keys.get(id)).ifPresent(k -> m.put(id, k)));
            return m;
          },
          store,
          new AttemptStores.Transactions() {
            @Override
            public <T> T inTransaction(java.util.function.Supplier<T> work) {
              return work.get();
            }
          },
          Clock.fixed(NOW, ZoneOffset.UTC),
          () -> UUID.nameUUIDFromBytes(("w9e-unit-attempt-" + ids++).getBytes()));
    }
  }

  /** In-memory {@link AttemptStore}. */
  static final class MemoryStore implements AttemptStore {
    final Map<UUID, StoredAttempt> attempts = new LinkedHashMap<>();
    final Map<UUID, StoredResult> results = new LinkedHashMap<>();
    final List<ResultRow> resultRows = new ArrayList<>();
    final List<OutboxEnvelope> outbox = new ArrayList<>();

    @Override
    public void insert(Attempt attempt, Map<UUID, String> contentHashes) {
      attempts.put(attempt.id(), new StoredAttempt(attempt, contentHashes));
    }

    @Override
    public Optional<StoredAttempt> find(UUID userId, UUID attemptId) {
      return Optional.ofNullable(attempts.get(attemptId)).filter(s -> s.attempt().userId().equals(userId));
    }

    @Override
    public Optional<StoredAttempt> lock(UUID userId, UUID attemptId) {
      return find(userId, attemptId);
    }

    @Override
    public void upsertAnswer(UUID attemptId, UUID questionVersionId, UUID selectedOptionId, Instant answeredAt) {
      StoredAttempt s = attempts.get(attemptId);
      if (s.attempt().submitted()) throw new IllegalStateException("AS001");
      Map<UUID, Answer> answers = new LinkedHashMap<>(s.attempt().answers());
      answers.put(questionVersionId, new Answer(questionVersionId, selectedOptionId, answeredAt));
      Attempt a = s.attempt();
      attempts.put(
          attemptId,
          new StoredAttempt(
              new Attempt(a.id(), a.userId(), a.preparationId(), a.examVersionId(), a.scoringPolicyId(), a.scoringPolicyHash(), a.status(), a.questionVersionIds(), answers, a.startedAt(), null),
              s.contentHashes()));
    }

    @Override
    public void markSubmitted(UUID attemptId, Instant submittedAt) {
      StoredAttempt s = attempts.get(attemptId);
      attempts.put(attemptId, new StoredAttempt(s.attempt().submit(submittedAt), s.contentHashes()));
    }

    @Override
    public void insertResult(ResultRow result, List<SectionTally> sections) {
      if (results.containsKey(result.attemptId())) throw new IllegalStateException("duplicate result");
      resultRows.add(result);
      results.put(result.attemptId(), new StoredResult(result.resultId(), result.attemptId(), sections));
    }

    @Override
    public Optional<StoredResult> findResult(UUID attemptId) {
      return Optional.ofNullable(results.get(attemptId));
    }

    @Override
    public void appendOutbox(OutboxEnvelope envelope) {
      NeutralEnvelopes.requireStrict(envelope);
      outbox.add(envelope);
    }
  }
}
