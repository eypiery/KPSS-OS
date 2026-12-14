package dev.kpssos.platform.assessment.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.AssessmentProvisioning;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptResult;
import dev.kpssos.platform.assessment.application.AttemptModel.StoredAttempt;
import dev.kpssos.platform.assessment.application.AttemptPreparationPort.PreparationPin;
import dev.kpssos.platform.assessment.application.AttemptStores.AttemptStore;
import dev.kpssos.platform.assessment.application.AttemptStores.ResultRow;
import dev.kpssos.platform.assessment.application.AttemptStores.StoredResult;
import dev.kpssos.platform.assessment.application.W9eFixtures.ExpectedSection;
import dev.kpssos.platform.assessment.application.W9eFixtures.GradingAttempt;
import dev.kpssos.platform.assessment.application.W9eFixtures.Item;
import dev.kpssos.platform.assessment.application.W9eFixtures.Pinned;
import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.assessment.persistence.JdbcAttemptStore;
import dev.kpssos.platform.assessment.persistence.JdbcGradingKeySource;
import dev.kpssos.platform.assessment.persistence.JdbcPinnedQuestionCatalog;
import dev.kpssos.platform.assessment.persistence.JdbcTransactions;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-E database proof of the attempt engine on real PostgreSQL 17 (WAVE9_EXECUTION_BRIEF §4 W9-E; DEV_READY(9) items 2,
 * 3 and 10). Every committed migration runs (V021 included); the attempt engine uses the runtime role ({@code
 * kpss_assessment_app}) for attempts, answers, results and the outbox, and the grader role ({@code
 * kpss_assessment_grader}) for keys only. W9-E's frozen pinned fixture is inserted as Assessment-owned pinned rows
 * through the test provisioning owner connection (never through a Question Bank path).
 *
 * <ul>
 *   <li>every W9-L grading fixture, with each {@code selectedPosition} turned into the option id of the fixture's stored
 *       option order, grades to exactly W9-L's expected per-subject counts and net;
 *   <li>a double and a concurrent submit give exactly one result and one outbox row;
 *   <li>a re-answer before submit leaves one {@code attempt_answer} row with the new option; an answer after submit is
 *       refused; another learner's attempt is {@code NOT_FOUND}; an un-pinned question is {@code QUESTION_NOT_PINNED};
 *   <li>the submit is one transaction: a failure after the outbox write (injected, or a real outbox INSERT failure)
 *       leaves the attempt STARTED with no result and no outbox row; a second submit blocks inside {@code lock()}
 *       until the first commits (a deterministic interleaving, not a race);
 *   <li>the stored envelope (also the n = 120 one) validates against the committed shared {@code
 *       EnrichedEventEnvelope} schema, and against W9-C's {@code assessment-attempt-completed.v1.json}; the two C
 *       tests fail closed until W9-C commits that file;
 *   <li>worst case: n = 120 pinned questions, all answered, submit; the outbox INSERT succeeds against the real {@code
 *       pg_column_size(envelope) <= 16384} CHECK and the stored size is logged.
 * </ul>
 *
 * The scoring policy and the baseline Preparation are fakes until the R2 gate (§3.3 seam); the app-level wiring is
 * proven in platform-app.
 */
class AttemptServiceIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final ContractSchemaValidator SCHEMAS = new ContractSchemaValidator();
  private static final UUID PREP = UUID.fromString("00000000-0000-4000-8000-00000000e9e2");

  private static AssessmentProvisioning p;
  private static ContextBoundDataSource runtime;
  private static ContextBoundDataSource grader;
  private static Map<String, Pinned> pinned;
  private static AttemptService service;
  private static int users;

  @BeforeAll
  static void provision() {
    p = AssessmentProvisioning.migrated();
    runtime = p.newRuntimeDataSource();
    grader = p.newGraderDataSource();
    pinned = W9eFixtures.pinned();
    W9eFixtures.seedPinned(p.owner(), pinned.values());
    service =
        new AttemptService(
            user -> Optional.of(new PreparationPin(PREP, W9eFixtures.KPSS_V1_EXAM_VERSION)),
            exam -> exam.equals(W9eFixtures.KPSS_V1_EXAM_VERSION) ? Optional.of(W9eFixtures.KPSS_V1_POLICY_FAKE) : Optional.empty(),
            new JdbcPinnedQuestionCatalog(runtime.dataSource(), JSON),
            new JdbcGradingKeySource(grader.dataSource()),
            new JdbcAttemptStore(runtime.dataSource(), JSON),
            new JdbcTransactions(runtime.dataSource()),
            Clock.systemUTC(),
            UUID::randomUUID);
  }

  @AfterAll
  static void close() {
    if (grader != null) grader.close();
    if (runtime != null) runtime.close();
    if (p != null) p.close();
  }

  private static synchronized UUID newUser() {
    return UUID.nameUUIDFromBytes(("w9e-it-user-" + (users++)).getBytes(StandardCharsets.UTF_8));
  }

  private static JdbcClient owner() {
    return p.owner();
  }

  @Test
  void everyW9LGradingFixtureGradesToTheExpectedResult() {
    List<GradingAttempt> attempts = W9eFixtures.gradingAttempts();
    assertThat(attempts).hasSize(24);
    List<String> mismatches = new ArrayList<>();
    for (GradingAttempt a : attempts) {
      UUID user = newUser();
      List<UUID> ids = a.items().stream().map(i -> pin(i).questionVersionId()).toList();
      UUID attemptId = service.start(user, ids).attemptId();
      for (Item i : a.items()) {
        Pinned q = pin(i);
        UUID selected = i.selectedPosition() == null ? null : q.optionIds().get(i.selectedPosition());
        service.recordAnswer(user, attemptId, q.questionVersionId(), selected);
      }
      AttemptResult result = service.submit(user, attemptId);
      List<ExpectedSection> got = new ArrayList<>();
      for (SectionTally t : result.sections()) got.add(new ExpectedSection(t.section(), t.correct(), t.wrong(), t.blank(), t.net().toPlainString()));
      if (!got.equals(a.expected())) mismatches.add(a.key());
      // the stored sections equal the returned ones
      long stored =
          owner()
              .sql("SELECT count(*) FROM assessment.result_section WHERE result_id = ? AND mapping_status = 'NOT_APPLICABLE'")
              .param(result.resultId())
              .query(Long.class)
              .single();
      assertThat(stored).as(a.key() + " stored sections").isEqualTo(a.expected().size());
    }
    assertThat(mismatches).as("W9-L grading fixtures that did not grade to the expected result").isEmpty();
  }

  @Test
  void aDoubleAndAConcurrentSubmitGiveExactlyOneResultAndOneOutboxRow() throws Exception {
    List<Pinned> some = new ArrayList<>(pinned.values()).subList(0, 10);
    // double submit (sequential)
    UUID user = newUser();
    UUID attemptId = service.start(user, some.stream().map(Pinned::questionVersionId).toList()).attemptId();
    service.recordAnswer(user, attemptId, some.get(0).questionVersionId(), some.get(0).correctOptionId());
    AttemptResult first = service.submit(user, attemptId);
    AttemptResult second = service.submit(user, attemptId);
    assertThat(second.resultId()).isEqualTo(first.resultId());
    assertThat(second.sections()).isEqualTo(first.sections());
    assertOneResultAndOneEvent(attemptId);

    // concurrent submit
    UUID user2 = newUser();
    UUID attempt2 = service.start(user2, some.stream().map(Pinned::questionVersionId).toList()).attemptId();
    service.recordAnswer(user2, attempt2, some.get(1).questionVersionId(), some.get(1).correctOptionId());
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      CountDownLatch go = new CountDownLatch(1);
      Callable<AttemptResult> submit =
          () -> {
            go.await();
            return service.submit(user2, attempt2);
          };
      Future<AttemptResult> a = pool.submit(submit);
      Future<AttemptResult> b = pool.submit(submit);
      go.countDown();
      AttemptResult ra = a.get(60, TimeUnit.SECONDS);
      AttemptResult rb = b.get(60, TimeUnit.SECONDS);
      assertThat(ra.resultId()).isEqualTo(rb.resultId());
      assertThat(ra.sections()).isEqualTo(rb.sections());
    } finally {
      pool.shutdownNow();
    }
    assertOneResultAndOneEvent(attempt2);
  }

  @Test
  void reAnswerReplacesAfterSubmitIsRefusedAndAForeignAttemptIsNotFound() {
    Pinned q = new ArrayList<>(pinned.values()).get(3);
    UUID user = newUser();
    UUID attemptId = service.start(user, List.of(q.questionVersionId())).attemptId();
    UUID wrong = q.optionIds().stream().filter(o -> !o.equals(q.correctOptionId())).findFirst().orElseThrow();
    service.recordAnswer(user, attemptId, q.questionVersionId(), wrong);
    service.recordAnswer(user, attemptId, q.questionVersionId(), q.correctOptionId());
    List<UUID> rows =
        owner()
            .sql("SELECT selected_option_id FROM assessment.attempt_answer WHERE attempt_id = ?")
            .param(attemptId)
            .query((rs, n) -> rs.getObject(1, UUID.class))
            .list();
    assertThat(rows).containsExactly(q.correctOptionId());

    UUID stranger = newUser();
    assertRefused(() -> service.get(stranger, attemptId), AttemptRefusal.NOT_FOUND);
    assertRefused(() -> service.recordAnswer(stranger, attemptId, q.questionVersionId(), null), AttemptRefusal.NOT_FOUND);
    assertRefused(() -> service.submit(stranger, attemptId), AttemptRefusal.NOT_FOUND);

    AttemptResult result = service.submit(user, attemptId);
    assertThat(result.sections()).hasSize(1);
    assertThat(result.sections().get(0).correct()).isEqualTo(1);
    assertRefused(() -> service.recordAnswer(user, attemptId, q.questionVersionId(), wrong), AttemptRefusal.ATTEMPT_ALREADY_SUBMITTED);
    assertThat(
            owner().sql("SELECT selected_option_id FROM assessment.attempt_answer WHERE attempt_id = ?").param(attemptId).query(UUID.class).single())
        .isEqualTo(q.correctOptionId());
  }

  @Test
  void anUnpinnedQuestionIsRefusedAndNothingIsWritten() {
    UUID user = newUser();
    UUID unknown = UUID.fromString("00000000-0000-4000-8000-00000000dead");
    assertRefused(
        () -> service.start(user, List.of(pinned.values().iterator().next().questionVersionId(), unknown)), AttemptRefusal.QUESTION_NOT_PINNED);
    assertThat(owner().sql("SELECT count(*) FROM assessment.attempt WHERE user_id = ?").param(user).query(Long.class).single()).isZero();
  }

  @Test
  void theRuntimePoolCannotReadAKeySoKeysComeOnlyThroughTheGraderPool() {
    UUID any = pinned.values().iterator().next().questionVersionId();
    assertThatThrownBy(() -> new JdbcGradingKeySource(runtime.dataSource()).keys(List.of(any)))
        .rootCause()
        .hasMessageContaining("permission denied for table grading_key");
    assertThat(new JdbcGradingKeySource(grader.dataSource()).keys(List.of(any))).containsKey(any);
  }

  @Test
  void theStoredEnvelopeValidatesAgainstTheCommittedSharedEnrichedEnvelopeSchema() {
    UUID attemptId = submitSmallAttempt(20);
    JsonNode envelope = ContractSchemaValidator.wireForm(ContractSchemaValidator.readExact(envelopeText(attemptId)));
    assertThat(SCHEMAS.validate(envelope, ContractSchemaValidator.ENRICHED_ENVELOPE)).isEmpty();
    assertThat(ContractSchemaValidator.forbiddenKeys(envelope)).isEmpty();
    assertThat(envelope.get("type").asText()).isEqualTo(AttemptCompletedEvents.EVENT_TYPE);
    assertThat(envelope.get("aggregateId").asText()).isEqualTo(attemptId.toString());
    assertThat(envelope.get("payload").get("preparationId").asText()).isEqualTo(PREP.toString());
    assertThat(envelope.get("payload").get("questions")).hasSize(6);
  }

  /**
   * §4 W9-E "the envelope validates against C": the stored envelope against W9-C's committed event schema. Fails closed
   * (red) while {@code contracts/schema/events/assessment-attempt-completed.v1.json} is absent: BLOCKED-ON-SIBLING W9-C.
   */
  @Test
  void theStoredEnvelopeValidatesAgainstC() {
    requireC();
    UUID attemptId = submitSmallAttempt(26);
    JsonNode envelope = ContractSchemaValidator.wireForm(ContractSchemaValidator.readExact(envelopeText(attemptId)));
    assertThat(SCHEMAS.validate(envelope, ContractSchemaValidator.COMPLETED_EVENT_SCHEMA)).isEmpty();
  }

  @Test
  void worstCaseOneHundredTwentyAnsweredQuestionsFitTheOutboxCap() {
    UUID attemptId = submitWorstCase();
    Map<String, Object> size =
        owner()
            .sql("SELECT pg_column_size(envelope) AS stored, octet_length(envelope::text) AS text_bytes FROM assessment.platform_outbox WHERE aggregate_id = ?")
            .param(attemptId.toString())
            .query()
            .singleRow();
    JsonNode envelope = ContractSchemaValidator.wireForm(ContractSchemaValidator.readExact(envelopeText(attemptId)));
    System.out.println(
        "[W9-E] worst case n=120 sections=" + envelope.get("payload").get("sections").size() + ": pg_column_size(envelope)=" + size.get("stored")
            + " bytes, envelope::text=" + size.get("text_bytes") + " bytes (cap 16384)");
    assertThat(((Number) size.get("stored")).intValue()).isLessThanOrEqualTo(16384);
    assertThat(SCHEMAS.validate(envelope, ContractSchemaValidator.ENRICHED_ENVELOPE)).isEmpty();
    assertThat(ContractSchemaValidator.forbiddenKeys(envelope)).isEmpty();
    assertThat(envelope.get("payload").get("questions")).hasSize(120);
  }

  /** The n = 120 envelope against W9-C's schema (fails closed while the schema is absent: BLOCKED-ON-SIBLING W9-C). */
  @Test
  void theWorstCaseEnvelopeValidatesAgainstC() {
    requireC();
    UUID attemptId = submitWorstCase();
    JsonNode envelope = ContractSchemaValidator.wireForm(ContractSchemaValidator.readExact(envelopeText(attemptId)));
    assertThat(SCHEMAS.validate(envelope, ContractSchemaValidator.COMPLETED_EVENT_SCHEMA)).isEmpty();
  }

  /**
   * T6 "outbox row in the submit transaction": a failure AFTER markSubmitted, insertResult and appendOutbox have all
   * executed rolls every one of them back. Inside the transaction the writes are visible on the joined connection and
   * invisible to a separate connection (so every statement really joined the one transaction, none autocommitted).
   */
  @Test
  void aFailureAfterTheOutboxWriteRollsBackTheWholeSubmit() {
    List<Pinned> some = new ArrayList<>(pinned.values()).subList(40, 44);
    UUID user = newUser();
    UUID attemptId = service.start(user, some.stream().map(Pinned::questionVersionId).toList()).attemptId();
    service.recordAnswer(user, attemptId, some.get(0).questionVersionId(), some.get(0).correctOptionId());

    HookedStore hooked = new HookedStore(new JdbcAttemptStore(runtime.dataSource(), JSON));
    AtomicBoolean seenInside = new AtomicBoolean();
    AtomicReference<Long> seenOutside = new AtomicReference<>();
    IllegalStateException injected = new IllegalStateException("W9-E injected late failure");
    hooked.afterOutbox =
        () -> {
          seenInside.set(hooked.findResult(attemptId).isPresent());
          seenOutside.set(rowsOf(attemptId));
          throw injected;
        };
    assertThatThrownBy(() -> serviceWith(hooked).submit(user, attemptId)).isSameAs(injected);
    assertThat(seenInside).as("the result row is visible inside the submit transaction").isTrue();
    assertThat(seenOutside.get()).as("result + outbox rows visible to another connection before commit").isZero();
    assertNothingSubmitted(attemptId);

    // the rolled-back attempt is still STARTED and submits cleanly once
    service.submit(user, attemptId);
    assertOneResultAndOneEvent(attemptId);
  }

  /** A real database failure on the outbox INSERT (an event-id collision) rolls back the status change and the result. */
  @Test
  void aRealOutboxInsertFailureRollsBackTheSubmit() {
    List<Pinned> some = new ArrayList<>(pinned.values()).subList(44, 47);
    UUID user = newUser();
    UUID attemptId = service.start(user, some.stream().map(Pinned::questionVersionId).toList()).attemptId();
    // a foreign row already holds the attempt's deterministic event id (owner connection, test-only)
    owner()
        .sql(
            "INSERT INTO assessment.platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                + " VALUES (?, 'w9e.test.collision', '1.0.0', 'w9e_test', ?, '{}'::jsonb)")
        .params(AttemptCompletedEvents.eventId(attemptId), "w9e-collision-" + attemptId)
        .update();
    assertThatThrownBy(() -> service.submit(user, attemptId)).isInstanceOf(DataAccessException.class);
    assertNothingSubmitted(attemptId);
  }

  /**
   * Deterministic lock interleaving: submit A holds the attempt row lock (paused right after {@code lock()}); submit B
   * is issued and must stay blocked INSIDE {@code lock()} (an ungranted lock in this database) until A commits, then
   * read SUBMITTED and take the idempotent path. A missing or ineffective {@code FOR UPDATE} makes B's {@code lock()}
   * return while A still holds the row, which fails this test every time.
   */
  @Test
  void aSecondSubmitWaitsOnTheAttemptRowLockUntilTheFirstCommits() throws Exception {
    List<Pinned> some = new ArrayList<>(pinned.values()).subList(47, 52);
    UUID user = newUser();
    UUID attemptId = service.start(user, some.stream().map(Pinned::questionVersionId).toList()).attemptId();
    service.recordAnswer(user, attemptId, some.get(0).questionVersionId(), some.get(0).correctOptionId());

    CountDownLatch aLocked = new CountDownLatch(1);
    CountDownLatch releaseA = new CountDownLatch(1);
    HookedStore holder = new HookedStore(new JdbcAttemptStore(runtime.dataSource(), JSON));
    holder.afterLock =
        () -> {
          aLocked.countDown();
          awaitOrFail(releaseA);
        };
    CountDownLatch bEntered = new CountDownLatch(1);
    CountDownLatch bLocked = new CountDownLatch(1);
    HookedStore waiter = new HookedStore(new JdbcAttemptStore(runtime.dataSource(), JSON));
    waiter.beforeLock = bEntered::countDown;
    waiter.afterLock = bLocked::countDown;

    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<AttemptResult> a = pool.submit(() -> serviceWith(holder).submit(user, attemptId));
      assertThat(aLocked.await(60, TimeUnit.SECONDS)).as("A acquired the row lock").isTrue();
      Future<AttemptResult> b = pool.submit(() -> serviceWith(waiter).submit(user, attemptId));
      assertThat(bEntered.await(60, TimeUnit.SECONDS)).as("B entered lock()").isTrue();
      long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(60);
      while (bLocked.getCount() > 0 && ungrantedLocksInThisDatabase() == 0 && System.nanoTime() < deadline) {
        Thread.sleep(20);
      }
      assertThat(bLocked.getCount()).as("B's SELECT ... FOR UPDATE returned while A still held the attempt row").isEqualTo(1L);
      assertThat(ungrantedLocksInThisDatabase()).as("B is waiting on a lock").isPositive();
      assertThat(rowsOf(attemptId)).as("nothing committed while A is paused").isZero();

      releaseA.countDown();
      AttemptResult ra = a.get(60, TimeUnit.SECONDS);
      AttemptResult rb = b.get(60, TimeUnit.SECONDS);
      assertThat(bLocked.getCount()).isZero();
      assertThat(rb.resultId()).isEqualTo(ra.resultId());
      assertThat(rb.submittedAt()).as("B returned A's stored submit (idempotent path)").isEqualTo(ra.submittedAt());
      assertThat(rb.sections()).isEqualTo(ra.sections());
    } finally {
      releaseA.countDown();
      pool.shutdownNow();
    }
    assertOneResultAndOneEvent(attemptId);
  }

  private static UUID submitSmallAttempt(int from) {
    List<Pinned> some = new ArrayList<>(pinned.values()).subList(from, from + 6);
    UUID user = newUser();
    UUID attemptId = service.start(user, some.stream().map(Pinned::questionVersionId).toList()).attemptId();
    service.recordAnswer(user, attemptId, some.get(0).questionVersionId(), some.get(0).correctOptionId());
    service.recordAnswer(user, attemptId, some.get(1).questionVersionId(), null);
    UUID wrong = some.get(2).optionIds().stream().filter(o -> !o.equals(some.get(2).correctOptionId())).findFirst().orElseThrow();
    service.recordAnswer(user, attemptId, some.get(2).questionVersionId(), wrong);
    service.submit(user, attemptId);
    return attemptId;
  }

  /** n = 120 pinned questions spread over every subject the pool covers, all answered (half correct), submitted. */
  private static UUID submitWorstCase() {
    List<Pinned> all = new ArrayList<>(pinned.values());
    assertThat(all.size()).isGreaterThanOrEqualTo(120);
    List<Pinned> chosen = new ArrayList<>();
    Map<String, List<Pinned>> bySubject = new java.util.TreeMap<>();
    for (Pinned q : all) bySubject.computeIfAbsent(q.subject(), k -> new ArrayList<>()).add(q);
    for (int round = 0; chosen.size() < 120; round++) {
      for (List<Pinned> list : bySubject.values()) {
        if (round < list.size() && chosen.size() < 120) chosen.add(list.get(round));
      }
    }
    UUID user = newUser();
    UUID attemptId = service.start(user, chosen.stream().map(Pinned::questionVersionId).toList()).attemptId();
    for (int i = 0; i < chosen.size(); i++) {
      Pinned q = chosen.get(i);
      UUID selected = i % 2 == 0 ? q.correctOptionId() : q.optionIds().stream().filter(o -> !o.equals(q.correctOptionId())).findFirst().orElseThrow();
      service.recordAnswer(user, attemptId, q.questionVersionId(), selected);
    }
    service.submit(user, attemptId);
    return attemptId;
  }

  private static void requireC() {
    assertThat(SCHEMAS.exists(ContractSchemaValidator.COMPLETED_EVENT_SCHEMA))
        .as("BLOCKED-ON-SIBLING W9-C: " + ContractSchemaValidator.COMPLETED_EVENT_SCHEMA + " is absent, so the envelope cannot be validated against C")
        .isTrue();
  }

  private static AttemptService serviceWith(AttemptStore store) {
    return new AttemptService(
        user -> Optional.of(new PreparationPin(PREP, W9eFixtures.KPSS_V1_EXAM_VERSION)),
        exam -> exam.equals(W9eFixtures.KPSS_V1_EXAM_VERSION) ? Optional.of(W9eFixtures.KPSS_V1_POLICY_FAKE) : Optional.empty(),
        new JdbcPinnedQuestionCatalog(runtime.dataSource(), JSON),
        new JdbcGradingKeySource(grader.dataSource()),
        store,
        new JdbcTransactions(runtime.dataSource()),
        Clock.systemUTC(),
        UUID::randomUUID);
  }

  /** Result rows + outbox rows of {@code attemptId}, read on the owner connection (sees committed data only). */
  private static long rowsOf(UUID attemptId) {
    long results = owner().sql("SELECT count(*) FROM assessment.assessment_result WHERE attempt_id = ?").param(attemptId).query(Long.class).single();
    long events =
        owner().sql("SELECT count(*) FROM assessment.platform_outbox WHERE aggregate_id = ?").param(attemptId.toString()).query(Long.class).single();
    return results + events;
  }

  private static void assertNothingSubmitted(UUID attemptId) {
    assertThat(owner().sql("SELECT status FROM assessment.attempt WHERE id = ?").param(attemptId).query(String.class).single()).isEqualTo("STARTED");
    assertThat(
            owner().sql("SELECT count(*) FROM assessment.attempt WHERE id = ? AND submitted_at IS NOT NULL").param(attemptId).query(Long.class).single())
        .isZero();
    assertThat(rowsOf(attemptId)).isZero();
    assertThat(
            owner()
                .sql("SELECT count(*) FROM assessment.result_section WHERE result_id = ?")
                .param(AttemptService.resultIdOf(attemptId))
                .query(Long.class)
                .single())
        .isZero();
  }

  private static long ungrantedLocksInThisDatabase() {
    return owner()
        .sql("SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE NOT l.granted AND a.datname = current_database()")
        .query(Long.class)
        .single();
  }

  private static void awaitOrFail(CountDownLatch latch) {
    try {
      if (!latch.await(60, TimeUnit.SECONDS)) throw new IllegalStateException("latch not released within 60 s");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  /** The real JDBC store with test hooks around {@code lock()} and after {@code appendOutbox()}. */
  private static final class HookedStore implements AttemptStore {
    private final AttemptStore delegate;
    volatile Runnable beforeLock = () -> {};
    volatile Runnable afterLock = () -> {};
    volatile Runnable afterOutbox = () -> {};

    HookedStore(AttemptStore delegate) {
      this.delegate = delegate;
    }

    @Override
    public void insert(Attempt attempt, Map<UUID, String> contentHashes) {
      delegate.insert(attempt, contentHashes);
    }

    @Override
    public Optional<StoredAttempt> find(UUID userId, UUID attemptId) {
      return delegate.find(userId, attemptId);
    }

    @Override
    public Optional<StoredAttempt> lock(UUID userId, UUID attemptId) {
      beforeLock.run();
      Optional<StoredAttempt> locked = delegate.lock(userId, attemptId);
      afterLock.run();
      return locked;
    }

    @Override
    public void upsertAnswer(UUID attemptId, UUID questionVersionId, UUID selectedOptionId, Instant answeredAt) {
      delegate.upsertAnswer(attemptId, questionVersionId, selectedOptionId, answeredAt);
    }

    @Override
    public void markSubmitted(UUID attemptId, Instant submittedAt) {
      delegate.markSubmitted(attemptId, submittedAt);
    }

    @Override
    public void insertResult(ResultRow result, List<SectionTally> sections) {
      delegate.insertResult(result, sections);
    }

    @Override
    public Optional<StoredResult> findResult(UUID attemptId) {
      return delegate.findResult(attemptId);
    }

    @Override
    public void appendOutbox(OutboxEnvelope envelope) {
      delegate.appendOutbox(envelope);
      afterOutbox.run();
    }
  }

  private static Pinned pin(Item i) {
    Pinned q = pinned.get(i.legacyItemId());
    if (q == null) throw new IllegalStateException("the frozen fixture has no " + i.legacyItemId());
    return q;
  }

  private static String envelopeText(UUID attemptId) {
    return owner()
        .sql("SELECT envelope::text FROM assessment.platform_outbox WHERE aggregate_id = ? AND event_type = 'assessment.attempt.completed'")
        .param(attemptId.toString())
        .query(String.class)
        .single();
  }

  private static void assertOneResultAndOneEvent(UUID attemptId) {
    assertThat(owner().sql("SELECT count(*) FROM assessment.assessment_result WHERE attempt_id = ?").param(attemptId).query(Long.class).single())
        .isEqualTo(1L);
    assertThat(owner().sql("SELECT count(*) FROM assessment.platform_outbox WHERE aggregate_id = ?").param(attemptId.toString()).query(Long.class).single())
        .isEqualTo(1L);
    assertThat(owner().sql("SELECT status FROM assessment.attempt WHERE id = ?").param(attemptId).query(String.class).single()).isEqualTo("SUBMITTED");
  }

  private static void assertRefused(Runnable call, AttemptRefusal refusal) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(AttemptRefusedException.class, e -> assertThat(e.refusal()).isEqualTo(refusal));
  }
}
