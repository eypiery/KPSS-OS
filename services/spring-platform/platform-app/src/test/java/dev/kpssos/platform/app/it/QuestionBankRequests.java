package dev.kpssos.platform.app.it;

import dev.kpssos.contracts.generated.QuestionBankCreateQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankDraft;
import dev.kpssos.contracts.generated.QuestionBankDraftOption;
import dev.kpssos.contracts.generated.QuestionBankExamMapping;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankRationaleReleasePolicy;
import dev.kpssos.contracts.generated.QuestionBankReviewOutcome;
import dev.kpssos.contracts.generated.QuestionBankReviewQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankSubject;
import dev.kpssos.contracts.generated.QuestionBankSubmitQuestionForReviewRequest;
import dev.kpssos.platform.questionbank.application.AuthoringContext;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * W5-W test support: Question Bank authoring requests built from the GENERATED contract types (synthetic content only)
 * and the role-log seeding an AppIT needs (the runtime role only READS {@code question_bank_role_grant}, so grants are
 * written as the database administrator, the way an operator would).
 */
final class QuestionBankRequests {

  static final UUID AUTHOR = UUID.fromString("00000000-0000-4000-8000-0000000a5001");
  static final UUID REVIEWER = UUID.fromString("00000000-0000-4000-8000-0000000a5002");
  static final UUID RELEASE_MANAGER = UUID.fromString("00000000-0000-4000-8000-0000000a5003");
  static final UUID UNIT_OWNER = UUID.fromString("00000000-0000-4000-8000-0000000a5004");
  static final UUID DOMAIN_OWNER = UUID.fromString("00000000-0000-4000-8000-0000000a5005");

  private QuestionBankRequests() {}

  static AuthoringContext as(UUID actor) {
    return new AuthoringContext(actor, "w5w-app-it");
  }

  /** Grants author / reviewer / release_manager to the three synthetic actors (idempotent enough for one IT class). */
  static void grantRoles(String jdbcUrl, String adminUser, String adminPassword) {
    try (Connection c = DriverManager.getConnection(jdbcUrl, adminUser, adminPassword);
        PreparedStatement s =
            c.prepareStatement(
                "INSERT INTO question_bank.question_bank_role_grant (user_id, role, action, recorded_at, recorded_by, reason)"
                    + " VALUES (?::uuid, ?, 'GRANT', clock_timestamp(), ?::uuid, 'w5w synthetic')")) {
      Object[][] grants = {{AUTHOR, "author"}, {REVIEWER, "reviewer"}, {RELEASE_MANAGER, "release_manager"}};
      for (Object[] g : grants) {
        s.setString(1, g[0].toString());
        s.setString(2, (String) g[1]);
        s.setString(3, REVIEWER.toString());
        s.executeUpdate();
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to seed the question bank role log", e);
    }
  }

  /** A synthetic four-option draft over {@code conceptIds}, with optional exam mappings ({@code [examVersionId, subjectId]}). */
  static QuestionBankDraft draft(List<String> conceptIds, List<String[]> examMappings) {
    QuestionBankDraft draft = new QuestionBankDraft();
    draft.setStem("Sentetik W5-W sorusu: hangi seçenek doğrudur?");
    List<QuestionBankDraftOption> options = new ArrayList<>();
    for (String text : new String[] {"birinci", "ikinci", "üçüncü", "dördüncü"}) {
      QuestionBankDraftOption option = new QuestionBankDraftOption();
      option.setText(text);
      options.add(option);
    }
    draft.setOptions(options);
    draft.setCorrectOptionPosition(1);
    draft.setRubric(null);
    draft.setRationale("Sentetik açıklama.");
    draft.setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy.fromWire("AFTER_ANSWER"));
    draft.setDifficulty("orta");
    draft.setConceptIds(new ArrayList<>(conceptIds));
    List<QuestionBankExamMapping> mappings = new ArrayList<>();
    for (String[] m : examMappings) {
      QuestionBankExamMapping mapping = new QuestionBankExamMapping();
      mapping.setExamVersionId(m[0]);
      mapping.setCurriculumSubjectId(m[1]);
      mappings.add(mapping);
    }
    draft.setExamMappings(mappings);
    return draft;
  }

  static QuestionBankCreateQuestionRequest create(UUID questionId, QuestionBankDraft draft) {
    QuestionBankCreateQuestionRequest r = new QuestionBankCreateQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setSubject(QuestionBankSubject.fromWire("tarih"));
    r.setUnitOwnerId(UNIT_OWNER.toString());
    r.setDomainOwnerId(DOMAIN_OWNER.toString());
    r.setDraft(draft);
    return r;
  }

  static QuestionBankSubmitQuestionForReviewRequest submit(UUID questionId, int revision) {
    QuestionBankSubmitQuestionForReviewRequest r = new QuestionBankSubmitQuestionForReviewRequest();
    r.setQuestionId(questionId.toString());
    r.setRevision(revision);
    return r;
  }

  static QuestionBankReviewQuestionRequest approve(UUID questionId, int revision) {
    QuestionBankReviewQuestionRequest r = new QuestionBankReviewQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setRevision(revision);
    r.setOutcome(QuestionBankReviewOutcome.fromWire("approve"));
    r.setNote(null);
    return r;
  }

  static QuestionBankPublishQuestionRequest publish(UUID questionId, int revision) {
    QuestionBankPublishQuestionRequest r = new QuestionBankPublishQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setRevision(revision);
    return r;
  }
}
