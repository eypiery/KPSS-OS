package dev.kpssos.platform.questionbank.baseline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.contracts.generated.QuestionBankCreateQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankDraft;
import dev.kpssos.contracts.generated.QuestionBankDraftOption;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankRationaleReleasePolicy;
import dev.kpssos.contracts.generated.QuestionBankReviewOutcome;
import dev.kpssos.contracts.generated.QuestionBankReviewQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankReviseQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankSubject;
import dev.kpssos.contracts.generated.QuestionBankSubmitQuestionForReviewRequest;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning.Fixtures;
import dev.kpssos.platform.questionbank.application.AuthoringContext;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import dev.kpssos.platform.questionbank.application.StubConceptUsabilityPort;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — window decision W3-10: a {@code MIGRATION_BASELINE} question imported by W5-N is refused by EVERY
 * W5-L authoring command (create over its id, revise, submit for review, review, publish), each by a user holding the
 * command's role, and a refused command writes nothing: the baseline question stays {@code published} at sequence 1 with
 * no revision, review, extra version or event.
 */
class BaselineAuthoringRefusalIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-13T04:00:00Z");
  private static final UUID CONCEPT = UUID.fromString("00000000-0000-4000-8000-0000000c5001");
  private static final UUID AUTHOR = Fixtures.AUTHOR;
  private static final UUID REVIEWER = Fixtures.REVIEWER;
  private static final UUID RELEASE = UUID.fromString("00000000-0000-4000-8000-0000000b5006");

  private static QuestionBankDraft draft() {
    QuestionBankDraft d = new QuestionBankDraft();
    d.setStem("Synthetic authored stem?");
    d.setOptions(
        List.of("alpha", "beta", "gamma", "delta").stream()
            .map(
                t -> {
                  QuestionBankDraftOption o = new QuestionBankDraftOption();
                  o.setText(t);
                  return o;
                })
            .toList());
    d.setCorrectOptionPosition(2);
    d.setRubric(null);
    d.setRationale(null);
    d.setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy.fromWire("AFTER_ANSWER"));
    d.setDifficulty(null);
    d.setConceptIds(List.of(CONCEPT.toString()));
    d.setExamMappings(List.of());
    return d;
  }

  private static void refused(Runnable command, QuestionBankCommandFailureCode code) {
    assertThatThrownBy(command::run).isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(code));
  }

  @Test
  void everyAuthoringCommandRefusesAnImportedBaselineQuestionAndWritesNothing() {
    StudyContentPool.Item item = StudyContentPoolSourceTest.item("TAR-01-x#1", "Synthetic baseline stem?", "baseline answer");
    UUID question = QuestionBankIdentity.legacyItemQuestionId(item.legacyId());
    UUID version = QuestionBankIdentity.questionVersionId(question, 1);
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      OutboxStore outbox = new OutboxStore(runtime.jdbc(), JSON);
      new BaselineQuestionImporter(runtime.dataSource(), outbox, Clock.fixed(AT, ZoneOffset.UTC))
          .importPool(StudyContentPool.of("rev-w5n-refusal", List.of(item), List.of()));
      Fixtures.roleGrant(owner, AUTHOR, "author", "GRANT");
      Fixtures.roleGrant(owner, REVIEWER, "reviewer", "GRANT");
      Fixtures.roleGrant(owner, RELEASE, "release_manager", "GRANT");
      QuestionBankAuthoringService service =
          new QuestionBankAuthoringService(
              runtime.dataSource(),
              outbox,
              request -> Optional.empty(),
              StubConceptUsabilityPort.usable(Set.of(CONCEPT)),
              JSON,
              Clock.fixed(AT.plusSeconds(60), ZoneOffset.UTC),
              UUID::randomUUID);
      Map<String, Long> before = counts(owner);

      QuestionBankCreateQuestionRequest create = new QuestionBankCreateQuestionRequest();
      create.setQuestionId(question.toString());
      create.setSubject(QuestionBankSubject.fromWire("tarih"));
      create.setUnitOwnerId(Fixtures.UNIT_OWNER.toString());
      create.setDomainOwnerId(Fixtures.DOMAIN_OWNER.toString());
      create.setDraft(draft());
      refused(() -> service.create(new AuthoringContext(AUTHOR, "w5n-refusal"), create), QuestionBankCommandFailureCode.QUESTIONALREADYEXISTS);

      QuestionBankReviseQuestionRequest revise = new QuestionBankReviseQuestionRequest();
      revise.setQuestionId(question.toString());
      revise.setBasedOnRevision(1);
      revise.setDraft(draft());
      refused(() -> service.revise(new AuthoringContext(AUTHOR, "w5n-refusal"), revise), QuestionBankCommandFailureCode.ILLEGALTRANSITION);

      // a baseline question has no draft revision to submit or publish: refused before any write
      QuestionBankSubmitQuestionForReviewRequest submit = new QuestionBankSubmitQuestionForReviewRequest();
      submit.setQuestionId(question.toString());
      submit.setRevision(1);
      refused(() -> service.submitForReview(new AuthoringContext(AUTHOR, "w5n-refusal"), submit), QuestionBankCommandFailureCode.STALESTATE);

      QuestionBankReviewQuestionRequest review = new QuestionBankReviewQuestionRequest();
      review.setQuestionId(question.toString());
      review.setRevision(1);
      review.setOutcome(QuestionBankReviewOutcome.fromWire("approve"));
      review.setNote(null);
      refused(() -> service.review(new AuthoringContext(REVIEWER, "w5n-refusal"), review), QuestionBankCommandFailureCode.ILLEGALTRANSITION);

      QuestionBankPublishQuestionRequest publish = new QuestionBankPublishQuestionRequest();
      publish.setQuestionId(question.toString());
      publish.setRevision(1);
      refused(() -> service.publish(new AuthoringContext(RELEASE, "w5n-refusal"), publish), QuestionBankCommandFailureCode.STALESTATE);

      assertThat(counts(owner)).isEqualTo(before);
      assertThat(owner.sql("SELECT status || '/' || origin || '/' || updated_at::text FROM question_bank.question WHERE id = ?::uuid")
              .param(question.toString())
              .query(String.class)
              .single())
          .startsWith("published/MIGRATION_BASELINE/");
      assertThat(owner.sql("SELECT updated_at = created_at FROM question_bank.question WHERE id = ?::uuid").param(question.toString()).query(Boolean.class).single())
          .isTrue();
      assertThat(owner.sql("SELECT array_agg(id::text) FROM question_bank.question_version WHERE question_id = ?::uuid")
              .param(question.toString())
              .query(String.class)
              .single())
          .isEqualTo("{" + version + "}");
    }
  }

  private static Map<String, Long> counts(JdbcClient owner) {
    Map<String, Long> m = new HashMap<>();
    for (String t : List.of("question", "question_draft_revision", "question_review", "question_version", "question_version_secret", "question_exam_mapping", "platform_outbox")) {
      m.put(t, owner.sql("SELECT count(*)::bigint FROM question_bank." + t).query(Long.class).single());
    }
    return m;
  }
}
