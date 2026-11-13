package dev.kpssos.platform.questionbank.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.contracts.generated.QuestionBankCreateQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankDraft;
import dev.kpssos.contracts.generated.QuestionBankDraftOption;
import dev.kpssos.contracts.generated.QuestionBankExamMapping;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionResponse;
import dev.kpssos.contracts.generated.QuestionBankRationaleReleasePolicy;
import dev.kpssos.contracts.generated.QuestionBankReviewOutcome;
import dev.kpssos.contracts.generated.QuestionBankReviewQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankReviseQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankSubject;
import dev.kpssos.contracts.generated.QuestionBankSubmitQuestionForReviewRequest;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning.Fixtures;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import dev.kpssos.platform.questionbank.domain.QuestionBankGoldens;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W5-L authoring workflow end to end, entirely as the context RUNTIME role
 * ({@code kpss_question_bank_app}, which can INSERT but never SELECT the answer key): authoring,
 * review, four-eyes, the role log, reference validation, gapless concurrent publishing, trigger
 * immutability and outbox atomicity. The answer-key table is inspected only as the migration owner.
 */
class QuestionBankAuthoringIT {

  private static final JsonNode GOLDEN = QuestionBankGoldens.scenario("authored-always-seq1");
  private static final JsonNode GOLDEN_INPUT = GOLDEN.get("input");
  private static final UUID Q1 = UUID.fromString(GOLDEN_INPUT.get("questionId").asText());
  private static final Instant AT = Instant.parse(GOLDEN_INPUT.get("publishedAt").asText());

  private static final UUID AUTHOR = Fixtures.AUTHOR;
  private static final UUID REVIEWER = Fixtures.REVIEWER;
  private static final UUID AUTHOR_2 = UUID.fromString("00000000-0000-4000-8000-0000000b0005");
  private static final UUID RELEASE = UUID.fromString("00000000-0000-4000-8000-0000000b0006");
  private static final UUID OUTSIDER = UUID.fromString("00000000-0000-4000-8000-0000000b0007");
  private static final UUID C1 = UUID.fromString("00000000-0000-4000-8000-0000000c1001");
  private static final UUID C2 = UUID.fromString("00000000-0000-4000-8000-0000000c1002");
  private static final UUID C3 = UUID.fromString("00000000-0000-4000-8000-0000000c1003");
  private static final UUID EV1 = UUID.fromString("00000000-0000-4000-8000-0000000d1001");
  private static final UUID EV2 = UUID.fromString("00000000-0000-4000-8000-0000000d1002");
  private static final UUID S1 = UUID.fromString("00000000-0000-4000-8000-0000000e1001");
  private static final UUID S2 = UUID.fromString("00000000-0000-4000-8000-0000000e1002");

  /** A provisioned datastore + the service wired exactly like a deployment would, on the runtime role. */
  private static final class Harness implements AutoCloseable {
    final QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
    final ContextBoundDataSource runtime = p.newRuntimeDataSource();
    final JdbcClient owner = JdbcClient.create(p.ownerConnection());
    final AtomicReference<ConceptUsabilityPort> concepts = new AtomicReference<>(StubConceptUsabilityPort.usable(Set.of(C1, C2, C3)));
    final QuestionBankAuthoringService service;

    Harness() {
      this(null);
    }

    Harness(OutboxStore outboxOverride) {
      OutboxStore outbox = outboxOverride != null ? outboxOverride : new OutboxStore(runtime.jdbc(), new ObjectMapper());
      service =
          new QuestionBankAuthoringService(
              runtime.dataSource(),
              outbox,
              AuthoringReferenceValidatorTest.exams(Map.of(EV1, List.of(S1, S2), EV2, List.of(S1))),
              request -> concepts.get().getConceptUsability(request),
              new ObjectMapper(),
              Clock.fixed(AT, ZoneOffset.UTC),
              UUID::randomUUID);
      grant(AUTHOR, "author");
      grant(AUTHOR_2, "author");
      grant(REVIEWER, "reviewer");
      grant(RELEASE, "release_manager");
    }

    void grant(UUID user, String role) {
      Fixtures.roleGrant(owner, user, role, "GRANT");
    }

    void revoke(UUID user, String role) {
      Fixtures.roleGrant(owner, user, role, "REVOKE");
    }

    long ownerCount(String table) {
      return owner.sql("SELECT count(*)::bigint FROM question_bank." + table).query(Long.class).single();
    }

    String status(UUID questionId) {
      return owner.sql("SELECT status FROM question_bank.question WHERE id = ?::uuid").param(questionId.toString()).query(String.class).single();
    }

    @Override
    public void close() {
      runtime.close();
      p.close();
    }
  }

  // --- request builders (the generated contract types, from the golden draft) -----------------------

  private static QuestionBankDraft draft(JsonNode d) {
    QuestionBankDraft draft = new QuestionBankDraft();
    draft.setStem(d.get("stem").asText());
    List<QuestionBankDraftOption> options = new ArrayList<>();
    for (JsonNode o : d.get("options")) {
      QuestionBankDraftOption option = new QuestionBankDraftOption();
      option.setText(o.get("text").asText());
      options.add(option);
    }
    draft.setOptions(options);
    draft.setCorrectOptionPosition(d.get("correctOptionPosition").asLong());
    draft.setRubric(d.get("rubric").isNull() ? null : QuestionBankGoldens.JSON.convertValue(d.get("rubric"), Map.class));
    draft.setRationale(d.get("rationale").isNull() ? null : d.get("rationale").asText());
    draft.setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy.fromWire(d.get("rationaleReleasePolicy").asText()));
    draft.setDifficulty(d.get("difficulty").isNull() ? null : d.get("difficulty").asText());
    List<String> concepts = new ArrayList<>();
    d.get("conceptIds").forEach(c -> concepts.add(c.asText()));
    draft.setConceptIds(concepts);
    List<QuestionBankExamMapping> mappings = new ArrayList<>();
    for (JsonNode m : d.get("examMappings")) {
      QuestionBankExamMapping mapping = new QuestionBankExamMapping();
      mapping.setExamVersionId(m.get("examVersionId").asText());
      mapping.setCurriculumSubjectId(m.get("curriculumSubjectId").asText());
      mappings.add(mapping);
    }
    draft.setExamMappings(mappings);
    return draft;
  }

  private static QuestionBankDraft goldenDraft() {
    return draft(GOLDEN_INPUT.get("draft"));
  }

  private static QuestionBankDraft goldenDraftWith(String field, JsonNode value) {
    return draft(((com.fasterxml.jackson.databind.node.ObjectNode) GOLDEN_INPUT.get("draft").deepCopy()).set(field, value));
  }

  private static AuthoringContext as(UUID actor) {
    return new AuthoringContext(actor, "w5l-authoring-it");
  }

  private static QuestionBankCreateQuestionRequest createRequest(UUID questionId, QuestionBankDraft draft) {
    QuestionBankCreateQuestionRequest r = new QuestionBankCreateQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setSubject(QuestionBankSubject.fromWire(GOLDEN_INPUT.get("subject").asText()));
    r.setUnitOwnerId(Fixtures.UNIT_OWNER.toString());
    r.setDomainOwnerId(Fixtures.DOMAIN_OWNER.toString());
    r.setDraft(draft);
    return r;
  }

  private static QuestionBankSubmitQuestionForReviewRequest submit(UUID questionId, int revision) {
    QuestionBankSubmitQuestionForReviewRequest r = new QuestionBankSubmitQuestionForReviewRequest();
    r.setQuestionId(questionId.toString());
    r.setRevision(revision);
    return r;
  }

  private static QuestionBankReviewQuestionRequest review(UUID questionId, int revision, String outcome) {
    QuestionBankReviewQuestionRequest r = new QuestionBankReviewQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setRevision(revision);
    r.setOutcome(QuestionBankReviewOutcome.fromWire(outcome));
    r.setNote(null);
    return r;
  }

  private static QuestionBankPublishQuestionRequest publish(UUID questionId, int revision) {
    QuestionBankPublishQuestionRequest r = new QuestionBankPublishQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setRevision(revision);
    return r;
  }

  private static QuestionBankReviseQuestionRequest revise(UUID questionId, int basedOn, QuestionBankDraft draft) {
    QuestionBankReviseQuestionRequest r = new QuestionBankReviseQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setBasedOnRevision(basedOn);
    r.setDraft(draft);
    return r;
  }

  /** create → submit → approve: the question is approved at revision 1. */
  private static void approved(Harness h, UUID questionId) {
    h.service.create(as(AUTHOR), createRequest(questionId, goldenDraft()));
    h.service.submitForReview(as(AUTHOR), submit(questionId, 1));
    h.service.review(as(REVIEWER), review(questionId, 1, "approve"));
  }

  private static void assertFailure(Runnable r, QuestionBankCommandFailureCode code) {
    assertThatThrownBy(r::run).isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(code));
  }

  // ---------------------------------------------------------------------------------------------------

  @Test
  void aQuestionIsAuthoredReviewedAndPublishedEndToEndExactlyAsTheGolden() throws Exception {
    try (Harness h = new Harness()) {
      var created = h.service.create(as(AUTHOR), createRequest(Q1, goldenDraft()));
      assertThat(created.getStatus().wireValue()).isEqualTo("draft");
      assertThat(created.getLatestRevision()).isEqualTo(1);
      assertThat(h.service.submitForReview(as(AUTHOR), submit(Q1, 1)).getStatus().wireValue()).isEqualTo("review");
      var reviewed = h.service.review(as(REVIEWER), review(Q1, 1, "approve"));
      assertThat(reviewed.getStatus().wireValue()).isEqualTo("approved");
      QuestionBankPublishQuestionResponse published = h.service.publish(as(RELEASE), publish(Q1, 1));

      JsonNode payload = GOLDEN.get("payload");
      assertThat(published.getQuestionVersionId()).isEqualTo(payload.get("questionVersionId").asText());
      assertThat(published.getPublishSequence()).isEqualTo(1);
      assertThat(published.getContentHash()).isEqualTo(GOLDEN.get("contentHash").asText());
      assertThat(published.getStatus().wireValue()).isEqualTo("published");
      assertThat(h.status(Q1)).isEqualTo("published");

      // the learner-safe version row (read by the runtime role)
      Map<String, Object> row =
          h.runtime.jdbc()
              .sql(
                  "SELECT id::text AS id, publish_sequence, origin, source_revision, stem, options::text AS options, difficulty,"
                      + " array_to_string(concept_ids, ',') AS concepts, rationale_release_policy, released_rationale, content_hash,"
                      + " published_by::text AS published_by, published_at = ?::timestamptz AS at_ok FROM question_bank.question_version")
              .param(java.time.OffsetDateTime.ofInstant(AT, ZoneOffset.UTC))
              .query()
              .singleRow();
      JsonNode body = GOLDEN.get("body");
      assertThat(row.get("id")).isEqualTo(payload.get("questionVersionId").asText());
      assertThat(row.get("publish_sequence")).isEqualTo(1);
      assertThat(row.get("origin")).isEqualTo("AUTHORED");
      assertThat(row.get("source_revision")).isEqualTo(1);
      assertThat(row.get("stem")).isEqualTo(body.get("stem").asText());
      assertThat(QuestionBankGoldens.JSON.readTree((String) row.get("options"))).isEqualTo(body.get("options"));
      assertThat(row.get("difficulty")).isEqualTo("orta");
      assertThat(row.get("concepts")).isEqualTo(String.join(",", List.of(body.get("conceptIds").get(0).asText(), body.get("conceptIds").get(1).asText())));
      assertThat(row.get("rationale_release_policy")).isEqualTo("ALWAYS");
      assertThat(row.get("released_rationale")).isEqualTo(body.get("releasedRationale").asText());
      assertThat(row.get("content_hash")).isEqualTo(GOLDEN.get("contentHash").asText());
      assertThat(row.get("published_by")).isEqualTo(RELEASE.toString());
      assertThat(row.get("at_ok")).isEqualTo(true);

      // the answer key — readable only by the owner (T6); the runtime role wrote it but cannot read it
      Map<String, Object> secret =
          h.owner.sql("SELECT answer_key::text AS k, rubric::text AS r, unreleased_rationale AS u FROM question_bank.question_version_secret").query().singleRow();
      assertThat(QuestionBankGoldens.JSON.readTree((String) secret.get("k"))).isEqualTo(GOLDEN.get("secret").get("answerKey"));
      assertThat(secret.get("r")).isNull();
      assertThat(secret.get("u")).isNull();
      assertThatThrownBy(() -> h.runtime.jdbc().sql("SELECT count(*) FROM question_bank.question_version_secret").query(Long.class).single())
          .hasStackTraceContaining("permission denied");

      // the exam mappings and exactly one outbox event whose payload IS the golden payload
      assertThat(h.ownerCount("question_exam_mapping")).isEqualTo(3);
      List<Map<String, Object>> events =
          h.runtime.jdbc().sql("SELECT event_type, aggregate_type, aggregate_id, envelope::text AS envelope FROM question_bank.platform_outbox").query().listOfRows();
      assertThat(events).hasSize(1);
      assertThat(events.get(0).get("event_type")).isEqualTo("question_bank.question_version.published");
      assertThat(events.get(0).get("aggregate_type")).isEqualTo("question_bank_question");
      assertThat(events.get(0).get("aggregate_id")).isEqualTo(Q1.toString());
      JsonNode envelope = QuestionBankGoldens.JSON.readTree((String) events.get(0).get("envelope"));
      assertThat(envelope.get("payload")).isEqualTo(payload);
      assertThat(envelope.get("aggregateVersion").asInt()).isEqualTo(1);
      assertThat(envelope.get("correlationId").asText()).isEqualTo("w5l-authoring-it");
      assertThat(envelope.toString()).doesNotContain("correctOptionId").doesNotContain(GOLDEN_INPUT.get("draft").get("stem").asText());
    }
  }

  @Test
  void everyCommandRequiresItsRoleInTheAppendOnlyRoleLog() {
    try (Harness h = new Harness()) {
      assertFailure(() -> h.service.create(as(OUTSIDER), createRequest(Q1, goldenDraft())), QuestionBankCommandFailureCode.ROLENOTGRANTED);
      assertThat(h.ownerCount("question")).isZero();

      h.grant(OUTSIDER, "author");
      h.revoke(OUTSIDER, "author");
      assertFailure(() -> h.service.create(as(OUTSIDER), createRequest(Q1, goldenDraft())), QuestionBankCommandFailureCode.ROLENOTGRANTED);
      h.grant(OUTSIDER, "author"); // re-granted: the latest action wins
      h.service.create(as(OUTSIDER), createRequest(Q1, goldenDraft()));

      assertFailure(() -> h.service.submitForReview(as(REVIEWER), submit(Q1, 1)), QuestionBankCommandFailureCode.ROLENOTGRANTED);
      h.service.submitForReview(as(AUTHOR), submit(Q1, 1));
      assertFailure(() -> h.service.review(as(AUTHOR_2), review(Q1, 1, "approve")), QuestionBankCommandFailureCode.ROLENOTGRANTED);
      h.service.review(as(REVIEWER), review(Q1, 1, "approve"));
      assertFailure(() -> h.service.publish(as(REVIEWER), publish(Q1, 1)), QuestionBankCommandFailureCode.ROLENOTGRANTED);
      assertThat(h.ownerCount("question_version")).isZero();
      assertThatThrownBy(() -> Fixtures.roleGrant(h.runtime.jdbc(), OUTSIDER, "release_manager", "GRANT"))
          .as("the runtime role can never grant a role (V017: SELECT only on the role log)")
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void fourEyesRefusesASelfReviewAndTheDatabaseBacksIt() {
    try (Harness h = new Harness()) {
      h.grant(AUTHOR, "reviewer");
      h.service.create(as(AUTHOR), createRequest(Q1, goldenDraft()));
      h.service.submitForReview(as(AUTHOR), submit(Q1, 1));
      assertFailure(() -> h.service.review(as(AUTHOR), review(Q1, 1, "approve")), QuestionBankCommandFailureCode.FOUREYESVIOLATION);
      assertThat(h.ownerCount("question_review")).isZero();
      assertThat(h.status(Q1)).isEqualTo("review");

      assertThatThrownBy(() -> Fixtures.review(h.runtime.jdbc(), Q1, 1, AUTHOR, AUTHOR, "approve"))
          .as("V017 refuses a self-review even when the application is bypassed")
          .hasStackTraceContaining("chk_question_review_four_eyes");

      // four-eyes is per revision author: after a rework, a revision by AUTHOR_2 may be reviewed by AUTHOR
      h.service.review(as(REVIEWER), review(Q1, 1, "rework"));
      h.service.revise(as(AUTHOR_2), revise(Q1, 1, goldenDraft()));
      h.service.submitForReview(as(AUTHOR_2), submit(Q1, 2));
      assertThat(h.service.review(as(AUTHOR), review(Q1, 2, "approve")).getStatus().wireValue()).isEqualTo("approved");
      assertThat(h.service.publish(as(RELEASE), publish(Q1, 2)).getPublishSequence()).isEqualTo(1);
    }
  }

  @Test
  void publishRequiresAnApprovalOfTheRevisionBySomeoneOtherThanItsAuthor() {
    try (Harness h = new Harness()) {
      h.service.create(as(AUTHOR), createRequest(Q1, goldenDraft()));
      h.service.submitForReview(as(AUTHOR), submit(Q1, 1));
      // an operator forges the status (the database alone does not tie a version to an approval — W2-9)
      h.owner.sql("UPDATE question_bank.question SET status = 'approved' WHERE id = ?::uuid").param(Q1.toString()).update();
      assertFailure(() -> h.service.publish(as(RELEASE), publish(Q1, 1)), QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING);

      // a rework of the revision is not an approval either
      h.owner.sql("UPDATE question_bank.question SET status = 'review' WHERE id = ?::uuid").param(Q1.toString()).update();
      h.service.review(as(REVIEWER), review(Q1, 1, "rework"));
      h.owner.sql("UPDATE question_bank.question SET status = 'approved' WHERE id = ?::uuid").param(Q1.toString()).update();
      assertFailure(() -> h.service.publish(as(RELEASE), publish(Q1, 1)), QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING);

      assertThat(h.ownerCount("question_version")).isZero();
      assertThat(h.ownerCount("question_version_secret")).isZero();
      assertThat(h.ownerCount("platform_outbox")).isZero();
      assertThat(h.status(Q1)).isEqualTo("approved");
    }
  }

  @Test
  void theStatusMachineAndTheRevisionCheckRefuseOutOfOrderCommandsAndWriteNothing() {
    try (Harness h = new Harness()) {
      UUID unknown = UUID.fromString("00000000-0000-4000-8000-0000000a9999");
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(unknown, 1)), QuestionBankCommandFailureCode.QUESTIONNOTFOUND);
      assertFailure(() -> h.service.review(as(REVIEWER), review(unknown, 1, "approve")), QuestionBankCommandFailureCode.QUESTIONNOTFOUND);

      h.service.create(as(AUTHOR), createRequest(Q1, goldenDraft()));
      assertFailure(() -> h.service.create(as(AUTHOR), createRequest(Q1, goldenDraft())), QuestionBankCommandFailureCode.QUESTIONALREADYEXISTS);
      assertFailure(() -> h.service.publish(as(RELEASE), publish(Q1, 1)), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      assertFailure(() -> h.service.review(as(REVIEWER), review(Q1, 1, "approve")), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(Q1, 2)), QuestionBankCommandFailureCode.STALESTATE);
      assertFailure(() -> h.service.revise(as(AUTHOR), revise(Q1, 2, goldenDraft())), QuestionBankCommandFailureCode.STALESTATE);
      assertThat(h.service.revise(as(AUTHOR), revise(Q1, 1, goldenDraft())).getLatestRevision()).isEqualTo(2);
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(Q1, 1)), QuestionBankCommandFailureCode.STALESTATE);
      h.service.submitForReview(as(AUTHOR), submit(Q1, 2));
      assertFailure(() -> h.service.revise(as(AUTHOR), revise(Q1, 2, goldenDraft())), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      assertFailure(() -> h.service.review(as(REVIEWER), review(Q1, 1, "approve")), QuestionBankCommandFailureCode.STALESTATE);
      assertThat(h.service.review(as(REVIEWER), review(Q1, 2, "reject")).getStatus().wireValue()).isEqualTo("rejected");
      // rejected is terminal for authoring
      assertFailure(() -> h.service.revise(as(AUTHOR), revise(Q1, 2, goldenDraft())), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(Q1, 2)), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      assertFailure(() -> h.service.publish(as(RELEASE), publish(Q1, 2)), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      assertThat(h.ownerCount("question_draft_revision")).isEqualTo(2);
      assertThat(h.ownerCount("question_review")).isEqualTo(1);
      assertThat(h.ownerCount("question_version")).isZero();

      // a MIGRATION_BASELINE question is never authored
      Fixtures.question(h.owner, Fixtures.BASELINE_QUESTION, "published", "MIGRATION_BASELINE", null);
      assertFailure(() -> h.service.revise(as(AUTHOR), revise(Fixtures.BASELINE_QUESTION, 0 + 1, goldenDraft())), QuestionBankCommandFailureCode.ILLEGALTRANSITION);
      // a malformed draft never reaches the database
      assertFailure(
          () -> h.service.create(as(AUTHOR), createRequest(UUID.randomUUID(), goldenDraftWith("correctOptionPosition", QuestionBankGoldens.JSON.valueToTree(9)))),
          QuestionBankCommandFailureCode.VALIDATIONFAILED);
      assertThat(h.ownerCount("question")).isEqualTo(2);
    }
  }

  @Test
  void conceptsAndExamMappingsAreValidatedAtSubmitAndAgainAtPublish() {
    try (Harness h = new Harness()) {
      UUID q2 = UUID.fromString("00000000-0000-4000-8000-0000000a2001");
      UUID q3 = UUID.fromString("00000000-0000-4000-8000-0000000a2002");
      UUID q4 = UUID.fromString("00000000-0000-4000-8000-0000000a2003");
      // a draft in progress may lack concepts — but it cannot be submitted (T9)
      h.service.create(as(AUTHOR), createRequest(Q1, goldenDraftWith("conceptIds", QuestionBankGoldens.JSON.createArrayNode())));
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(Q1, 1)), QuestionBankCommandFailureCode.CONCEPTNOTUSABLE);
      h.service.create(as(AUTHOR), createRequest(q2, goldenDraftWith("conceptIds", QuestionBankGoldens.JSON.createArrayNode().add("00000000-0000-4000-8000-0000000c9999"))));
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(q2, 1)), QuestionBankCommandFailureCode.CONCEPTNOTUSABLE);
      var badMapping = QuestionBankGoldens.JSON.createArrayNode();
      badMapping.addObject().put("examVersionId", EV2.toString()).put("curriculumSubjectId", S2.toString());
      h.service.create(as(AUTHOR), createRequest(q3, goldenDraftWith("examMappings", badMapping)));
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(q3, 1)), QuestionBankCommandFailureCode.EXAMMAPPINGINVALID);
      h.service.create(as(AUTHOR), createRequest(q4, goldenDraft()));
      h.concepts.set(StubConceptUsabilityPort.notReady());
      assertFailure(() -> h.service.submitForReview(as(AUTHOR), submit(q4, 1)), QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE);
      for (UUID q : List.of(Q1, q2, q3, q4)) assertThat(h.status(q)).isEqualTo("draft");

      // usable at submit, no longer usable at publish: nothing is published
      h.concepts.set(StubConceptUsabilityPort.usable(Set.of(C1, C2)));
      h.service.submitForReview(as(AUTHOR), submit(q4, 1));
      h.service.review(as(REVIEWER), review(q4, 1, "approve"));
      h.concepts.set(StubConceptUsabilityPort.usable(Set.of(C1)));
      assertFailure(() -> h.service.publish(as(RELEASE), publish(q4, 1)), QuestionBankCommandFailureCode.CONCEPTNOTUSABLE);
      assertThat(h.status(q4)).isEqualTo("approved");
      assertThat(h.ownerCount("question_version")).isZero();
      assertThat(h.ownerCount("platform_outbox")).isZero();
    }
  }

  @Test
  void concurrentPublishersProduceExactlyOneGaplessVersionPerApproval() throws Exception {
    try (Harness h = new Harness()) {
      approved(h, Q1);
      int threads = 8;
      ExecutorService pool = Executors.newFixedThreadPool(threads);
      try {
        for (int round = 1; round <= 3; round++) {
          if (round > 1) {
            h.service.revise(as(AUTHOR), revise(Q1, round - 1, goldenDraft()));
            h.service.submitForReview(as(AUTHOR), submit(Q1, round));
            h.service.review(as(REVIEWER), review(Q1, round, "approve"));
          }
          final int revision = round;
          CountDownLatch start = new CountDownLatch(1);
          List<Future<Object>> results = new ArrayList<>();
          for (int t = 0; t < threads; t++) {
            Callable<Object> publisher =
                () -> {
                  start.await();
                  try {
                    return h.service.publish(as(RELEASE), publish(Q1, revision));
                  } catch (QuestionBankCommandException e) {
                    return e.failure();
                  }
                };
            results.add(pool.submit(publisher));
          }
          start.countDown();
          List<QuestionBankPublishQuestionResponse> winners = new ArrayList<>();
          List<Object> losers = new ArrayList<>();
          for (Future<Object> f : results) {
            Object r = f.get(60, TimeUnit.SECONDS);
            if (r instanceof QuestionBankPublishQuestionResponse ok) winners.add(ok);
            else losers.add(r);
          }
          assertThat(winners).as("round %d winners", round).hasSize(1);
          assertThat(winners.get(0).getPublishSequence()).isEqualTo(round);
          assertThat(winners.get(0).getQuestionVersionId()).isEqualTo(QuestionBankIdentity.questionVersionId(Q1, round).toString());
          assertThat(losers).as("round %d losers", round).hasSize(threads - 1)
              .allMatch(r -> r == QuestionBankCommandFailureCode.ILLEGALTRANSITION || r == QuestionBankCommandFailureCode.STALESTATE);
        }
      } finally {
        pool.shutdownNow();
      }
      List<Integer> sequences =
          h.runtime.jdbc().sql("SELECT publish_sequence FROM question_bank.question_version WHERE question_id = ?::uuid ORDER BY publish_sequence")
              .param(Q1.toString()).query(Integer.class).list();
      assertThat(sequences).containsExactly(1, 2, 3);
      List<Integer> sources =
          h.runtime.jdbc().sql("SELECT source_revision FROM question_bank.question_version ORDER BY publish_sequence").query(Integer.class).list();
      assertThat(sources).containsExactly(1, 2, 3);
      List<Integer> streamVersions =
          h.runtime.jdbc().sql("SELECT (envelope->>'aggregateVersion')::int FROM question_bank.platform_outbox ORDER BY 1").query(Integer.class).list();
      assertThat(streamVersions).containsExactly(1, 2, 3);
      assertThat(h.ownerCount("question_version_secret")).isEqualTo(3);
      assertThat(h.ownerCount("question_exam_mapping")).isEqualTo(9);
      assertThat(h.status(Q1)).isEqualTo("published");
    }
  }

  @Test
  void parallelPublishesOfDifferentQuestionsDoNotInterfere() throws Exception {
    try (Harness h = new Harness()) {
      List<UUID> questions = new ArrayList<>();
      for (int i = 0; i < 4; i++) {
        UUID q = UUID.fromString("00000000-0000-4000-8000-0000000a300" + i);
        approved(h, q);
        questions.add(q);
      }
      ExecutorService pool = Executors.newFixedThreadPool(questions.size());
      try {
        CountDownLatch start = new CountDownLatch(1);
        List<Future<QuestionBankPublishQuestionResponse>> results = new ArrayList<>();
        for (UUID q : questions) {
          results.add(pool.submit(() -> {
            start.await();
            return h.service.publish(as(RELEASE), publish(q, 1));
          }));
        }
        start.countDown();
        for (Future<QuestionBankPublishQuestionResponse> f : results) assertThat(f.get(60, TimeUnit.SECONDS).getPublishSequence()).isEqualTo(1);
      } finally {
        pool.shutdownNow();
      }
      assertThat(h.ownerCount("question_version")).isEqualTo(4);
      assertThat(h.ownerCount("platform_outbox")).isEqualTo(4);
    }
  }

  @Test
  void publishedAndHistoricalRowsAreImmutableEvenForTheSchemaOwner() {
    try (Harness h = new Harness()) {
      approved(h, Q1);
      h.service.publish(as(RELEASE), publish(Q1, 1));
      List<String> mutations =
          List.of(
              "UPDATE question_bank.question_version SET stem = 'tampered'",
              "DELETE FROM question_bank.question_version",
              "UPDATE question_bank.question_version_secret SET answer_key = '{\"correctOptionId\":\"x\"}'::jsonb",
              "DELETE FROM question_bank.question_version_secret",
              "UPDATE question_bank.question_exam_mapping SET created_at = now()",
              "DELETE FROM question_bank.question_exam_mapping",
              "UPDATE question_bank.question_draft_revision SET body = '{}'::jsonb",
              "DELETE FROM question_bank.question_draft_revision",
              "UPDATE question_bank.question_review SET outcome = 'reject'",
              "DELETE FROM question_bank.question_review",
              "TRUNCATE question_bank.question_version CASCADE");
      for (String sql : mutations) {
        assertThatThrownBy(() -> h.owner.sql(sql).update()).as(sql).hasStackTraceContaining("append-only");
      }
      assertThatThrownBy(() -> h.runtime.jdbc().sql("UPDATE question_bank.question_version SET stem = 'tampered'").update())
          .as("and the runtime role holds no UPDATE grant on a version at all")
          .hasStackTraceContaining("permission denied");
      assertThat(h.runtime.jdbc().sql("SELECT stem FROM question_bank.question_version").query(String.class).single())
          .isEqualTo(GOLDEN.get("body").get("stem").asText());
    }
  }

  @Test
  void aFailedOutboxAppendRollsBackTheWholePublishAndTheNextPublishIsStillSequenceOne() {
    try (Harness failing = new Harness(null)) {
      OutboxStore broken =
          new OutboxStore(failing.runtime.jdbc(), new ObjectMapper()) {
            @Override
            public void append(OutboxEnvelope envelope) {
              throw new IllegalStateException("synthetic outbox failure");
            }
          };
      QuestionBankAuthoringService service =
          new QuestionBankAuthoringService(
              failing.runtime.dataSource(),
              broken,
              AuthoringReferenceValidatorTest.exams(Map.of(EV1, List.of(S1, S2), EV2, List.of(S1))),
              StubConceptUsabilityPort.usable(Set.of(C1, C2, C3)),
              new ObjectMapper(),
              Clock.fixed(AT, ZoneOffset.UTC),
              UUID::randomUUID);
      approved(failing, Q1);
      assertThatThrownBy(() -> service.publish(as(RELEASE), publish(Q1, 1))).hasMessageContaining("synthetic outbox failure");
      assertThat(failing.status(Q1)).as("the status compare-and-set rolled back").isEqualTo("approved");
      for (String table : List.of("question_version", "question_version_secret", "question_exam_mapping", "platform_outbox")) {
        assertThat(failing.ownerCount(table)).as(table).isZero();
      }
      QuestionBankPublishQuestionResponse ok = failing.service.publish(as(RELEASE), publish(Q1, 1));
      assertThat(ok.getPublishSequence()).isEqualTo(1);
      assertThat(failing.ownerCount("question_version_secret")).isEqualTo(1);
      assertThat(failing.ownerCount("platform_outbox")).isEqualTo(1);
    }
  }

  @Test
  void revisingAPublishedQuestionStartsANewCycleAndKeepsEveryPublishedVersion() {
    try (Harness h = new Harness()) {
      approved(h, Q1);
      String firstHash = h.service.publish(as(RELEASE), publish(Q1, 1)).getContentHash();
      var revised =
          h.service.revise(
              as(AUTHOR_2),
              revise(Q1, 1, goldenDraftWith("rationaleReleasePolicy", QuestionBankGoldens.JSON.valueToTree("AFTER_ANSWER"))));
      assertThat(revised.getStatus().wireValue()).isEqualTo("draft");
      assertThat(revised.getLatestRevision()).isEqualTo(2);
      assertThat(h.ownerCount("question_version")).isEqualTo(1);
      h.service.submitForReview(as(AUTHOR_2), submit(Q1, 2));
      h.service.review(as(REVIEWER), review(Q1, 2, "approve"));
      QuestionBankPublishQuestionResponse second = h.service.publish(as(RELEASE), publish(Q1, 2));
      assertThat(second.getPublishSequence()).isEqualTo(2);
      assertThat(second.getContentHash()).isNotEqualTo(firstHash);
      Map<String, Object> v2 =
          h.runtime.jdbc()
              .sql("SELECT released_rationale, rationale_release_policy FROM question_bank.question_version WHERE publish_sequence = 2")
              .query().singleRow();
      assertThat(v2.get("released_rationale")).as("T7: AFTER_ANSWER releases nothing with the question").isNull();
      assertThat(h.owner.sql("SELECT unreleased_rationale FROM question_bank.question_version_secret s JOIN question_bank.question_version v"
              + " ON v.id = s.question_version_id WHERE v.publish_sequence = 2").query(String.class).single())
          .isEqualTo(GOLDEN_INPUT.get("draft").get("rationale").asText());
      assertThat(Collections.frequency(
              h.runtime.jdbc().sql("SELECT question_id::text FROM question_bank.question_version").query(String.class).list(), Q1.toString()))
          .isEqualTo(2);
    }
  }
}
