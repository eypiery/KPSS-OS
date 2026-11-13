package dev.kpssos.platform.questionbank.domain;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * One immutable QuestionVersion as the publish transaction writes it — minted ONLY by {@link #mint},
 * the single place that turns an approved draft into the three planes:
 *
 * <ul>
 *   <li>LEARNER-SAFE ({@code question_version}): stem, options {id, text} in stored order, difficulty,
 *       ascending concept ids, release policy, released rationale (only under ALWAYS — T7), content
 *       hash;
 *   <li>SECRET ({@code question_version_secret}, T6): the answer key {@code {"correctOptionId": …}},
 *       the rubric and the unreleased rationale (every policy other than ALWAYS);
 *   <li>EVENT ({@code question_bank.question_version.published} v1): identity + learner-safe ids only.
 * </ul>
 *
 * <p>Identity (deterministic, {@link QuestionBankIdentity}): version id = {@code
 * nameUUID("kpss-os:question-bank:v1:question-version:<qid>:<seq>")}; option i id = {@code
 * nameUUID("kpss-os:question-bank:v1:question-option:<versionId>:<i>")} (0-based) — dependent only on the
 * version and the stored position, never on correctness.
 *
 * <p>Content hash = sha256 of the RFC 8785 canonical JSON of {@link #body()} (the contract {@code
 * QuestionBankPublishedQuestionBody}): learner-safe content only. The answer key is excluded on
 * purpose — with at most 11 options a hash over it would let anyone holding the learner content
 * recover the key by trying each option.
 */
public record PublishedQuestionVersion(
    UUID questionVersionId,
    UUID questionId,
    int publishSequence,
    QuestionOrigin origin,
    QuestionSubject subject,
    String stem,
    List<Option> options,
    Difficulty difficulty,
    List<UUID> conceptIds,
    List<ExamMapping> examMappings,
    RationaleReleasePolicy rationaleReleasePolicy,
    String releasedRationale,
    String unreleasedRationale,
    ObjectNode rubric,
    UUID correctOptionId,
    String canonicalBody,
    String contentHash,
    Instant publishedAt) {

  /** One published option: exactly the V017 {@code is_learner_option_list} element {id, text}. */
  public record Option(UUID id, String text) {}

  public PublishedQuestionVersion {
    options = List.copyOf(options);
    conceptIds = List.copyOf(conceptIds);
    examMappings = List.copyOf(examMappings);
    rubric = rubric == null ? null : rubric.deepCopy();
  }

  @Override
  public ObjectNode rubric() {
    return rubric == null ? null : rubric.deepCopy();
  }

  /**
   * Mints the version of {@code draft} published as {@code questionId}'s {@code publishSequence}-th
   * publication at {@code publishedAt} (truncated to microseconds, the PostgreSQL TIMESTAMPTZ grain).
   *
   * @throws QuestionBankCommandException CONCEPT_NOT_USABLE when an AUTHORED version has no concept id
   *     (decision T9 — only a MIGRATION_BASELINE version may carry none); VALIDATION_FAILED when a
   *     MIGRATION_BASELINE version is not sequence 1
   */
  public static PublishedQuestionVersion mint(
      UUID questionId, QuestionSubject subject, QuestionOrigin origin, int publishSequence, QuestionDraft draft, Instant publishedAt) {
    Objects.requireNonNull(questionId, "questionId");
    Objects.requireNonNull(subject, "subject");
    Objects.requireNonNull(origin, "origin");
    Objects.requireNonNull(draft, "draft");
    Objects.requireNonNull(publishedAt, "publishedAt");
    if (origin == QuestionOrigin.AUTHORED && draft.conceptIds().isEmpty()) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.CONCEPTNOTUSABLE, "an AUTHORED version needs at least one concept id (decision T9)");
    }
    if (origin == QuestionOrigin.MIGRATION_BASELINE && publishSequence != 1) {
      throw QuestionBankCommandException.validation("a MIGRATION_BASELINE version is always publish sequence 1");
    }
    UUID versionId = QuestionBankIdentity.questionVersionId(questionId, publishSequence);
    List<Option> options = new ArrayList<>();
    for (int i = 0; i < draft.optionTexts().size(); i++) {
      options.add(new Option(QuestionBankIdentity.optionId(versionId, i), draft.optionTexts().get(i)));
    }
    boolean released = draft.rationaleReleasePolicy() == RationaleReleasePolicy.ALWAYS;
    String releasedRationale = released ? draft.rationale() : null;
    String unreleasedRationale = released ? null : draft.rationale();
    Map<String, Object> body =
        body(questionId, subject, draft.stem(), options, draft.difficulty(), draft.conceptIds(), draft.rationaleReleasePolicy(), releasedRationale);
    String canonical = QuestionCanonicalJson.write(body);
    return new PublishedQuestionVersion(
        versionId,
        questionId,
        publishSequence,
        origin,
        subject,
        draft.stem(),
        options,
        draft.difficulty(),
        draft.conceptIds(),
        draft.examMappings(),
        draft.rationaleReleasePolicy(),
        releasedRationale,
        unreleasedRationale,
        draft.rubric(),
        options.get(draft.correctOptionPosition()).id(),
        canonical,
        QuestionCanonicalJson.sha256Hex(canonical),
        publishedAt.truncatedTo(ChronoUnit.MICROS));
  }

  private static Map<String, Object> body(
      UUID questionId,
      QuestionSubject subject,
      String stem,
      List<Option> options,
      Difficulty difficulty,
      List<UUID> conceptIds,
      RationaleReleasePolicy policy,
      String releasedRationale) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("questionId", questionId.toString());
    body.put("subject", subject.wire());
    body.put("stem", stem);
    body.put("options", optionList(options));
    body.put("difficulty", difficulty == null ? null : difficulty.wire());
    body.put("conceptIds", conceptIds.stream().map(UUID::toString).toList());
    body.put("rationaleReleasePolicy", policy.wire());
    body.put("releasedRationale", releasedRationale);
    return body;
  }

  private static List<Map<String, Object>> optionList(List<Option> options) {
    List<Map<String, Object>> list = new ArrayList<>();
    for (Option o : options) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("id", o.id().toString());
      m.put("text", o.text());
      list.add(m);
    }
    return list;
  }

  /** The content-hash input (contract {@code QuestionBankPublishedQuestionBody}). */
  public Map<String, Object> body() {
    return body(questionId, subject, stem, options, difficulty, conceptIds, rationaleReleasePolicy, releasedRationale);
  }

  /** {@code question_version.options}: the ordered {id, text} list (V017 {@code is_learner_option_list}). */
  public List<Map<String, Object>> optionsJson() {
    return optionList(options);
  }

  /** {@code question_version_secret.answer_key}: {@code {"correctOptionId": "<uuid>"}} — SECRET PLANE ONLY. */
  public Map<String, Object> answerKey() {
    return Map.of("correctOptionId", correctOptionId.toString());
  }

  /** {@code published_at} as RFC 3339 UTC ({@code Z}, up to microseconds). */
  public String publishedAtText() {
    return publishedAt.toString();
  }

  /**
   * The CLOSED event payload ({@code QuestionBankQuestionVersionPublishedPayload}) — identity and
   * learner-safe ids only, in the contract member order. Never the stem, option texts, rationale,
   * rubric or answer key.
   */
  public Map<String, Object> eventPayload() {
    Map<String, Object> p = new LinkedHashMap<>();
    p.put("questionVersionId", questionVersionId.toString());
    p.put("questionId", questionId.toString());
    p.put("publishSequence", publishSequence);
    p.put("origin", origin.wire());
    p.put("subject", subject.wire());
    p.put("difficulty", difficulty == null ? null : difficulty.wire());
    p.put("conceptIds", conceptIds.stream().map(UUID::toString).toList());
    p.put("optionIds", options.stream().map(o -> o.id().toString()).toList());
    List<Map<String, Object>> mappings = new ArrayList<>();
    for (ExamMapping m : examMappings) {
      Map<String, Object> e = new LinkedHashMap<>();
      e.put("examVersionId", m.examVersionId().toString());
      e.put("curriculumSubjectId", m.curriculumSubjectId().toString());
      mappings.add(e);
    }
    p.put("examMappings", mappings);
    p.put("rationaleReleasePolicy", rationaleReleasePolicy.wire());
    p.put("contentHash", contentHash);
    p.put("publishedAt", publishedAtText());
    return p;
  }

  /** Never prints content, the rationale or the answer key. */
  @Override
  public String toString() {
    return "PublishedQuestionVersion[" + questionVersionId + ", question=" + questionId + ", sequence=" + publishSequence + "]";
  }
}
