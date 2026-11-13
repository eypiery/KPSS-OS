package dev.kpssos.platform.questionbank.derivation;

import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifactSource;
import dev.kpssos.platform.questionbank.domain.QuestionCanonicalJson;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * THE Question Bank artifact deriver (WAVE5_EXECUTION_BRIEF §4 "W5-M", lead decision W2-6; FTA16 / FTA19): the ONLY
 * reader of the answer-key repository ({@link QuestionVersionSecretReader}, implemented over the secure DataSource,
 * decision T6). It derives the three artifacts of one immutable QuestionVersion:
 *
 * <ul>
 *   <li>{@link LearnerQuestionArtifact} and {@link AttemptServingQuestionSnapshot} — built from the learner-safe {@code
 *       question_version} row ONLY. The secret row never feeds them, so no correctness information can reach a learner:
 *       options keep the stored order and their position ids, whichever option is correct;
 *   <li>{@link SecureGradingArtifact} — the learner-safe row plus the secret row (secure plane only).
 * </ul>
 *
 * <p>Storage: V017 has no derived-artifact table and Wave 5 adds no migration, so artifacts are DERIVED ON READ. Delivery
 * reads them through {@link LearnerQuestionArtifactSource} (implemented here) and never sees this class's secret path.
 *
 * <p>Integrity (fail closed, {@link QuestionArtifactDerivationException}): the stored learner content must still hash to
 * its {@code content_hash} (RFC 8785 + sha256 of the contract {@code QuestionBankPublishedQuestionBody}); options carry
 * distinct ids; concept ids are strictly ascending and non-empty unless MIGRATION_BASELINE (T9); a released rationale
 * appears only under ALWAYS and an unreleased one never under ALWAYS (T7); the secret row belongs to the same version and
 * its answer key names one of the version's options.
 */
public final class QuestionArtifactDeriver implements LearnerQuestionArtifactSource {

  private final PublishedQuestionVersionReader versions;
  private final QuestionVersionSecretReader secrets;

  public QuestionArtifactDeriver(PublishedQuestionVersionReader versions, QuestionVersionSecretReader secrets) {
    this.versions = Objects.requireNonNull(versions, "versions");
    this.secrets = Objects.requireNonNull(secrets, "secrets");
  }

  /**
   * All three artifacts of a published version, or empty when the version does not exist.
   *
   * @throws QuestionArtifactDerivationException when the version has no secret row or the pair is inconsistent
   */
  public Optional<DerivedQuestionArtifacts> derive(UUID questionVersionId) {
    Optional<LearnerSafeQuestionVersion> version = versions.find(questionVersionId);
    if (version.isEmpty()) return Optional.empty();
    QuestionVersionSecretRecord secret =
        secrets.find(questionVersionId).orElseThrow(() -> new QuestionArtifactDerivationException("a published version has no answer-key row"));
    return Optional.of(derive(version.get(), secret));
  }

  @Override
  public Optional<LearnerQuestionArtifact> learnerArtifact(UUID questionVersionId) {
    return versions.find(questionVersionId).map(QuestionArtifactDeriver::learner);
  }

  @Override
  public Optional<AttemptServingQuestionSnapshot> attemptSnapshot(UUID questionVersionId) {
    return versions.find(questionVersionId).map(QuestionArtifactDeriver::attemptSnapshot);
  }

  /** The pure derivation of a (learner-safe row, secret row) pair. */
  public static DerivedQuestionArtifacts derive(LearnerSafeQuestionVersion version, QuestionVersionSecretRecord secret) {
    Objects.requireNonNull(secret, "secret");
    LearnerQuestionArtifact learner = learner(version);
    AttemptServingQuestionSnapshot snapshot = attemptSnapshot(version);
    if (!secret.questionVersionId().equals(version.questionVersionId())) {
      throw new QuestionArtifactDerivationException("the answer-key row belongs to another question version");
    }
    if (version.options().stream().noneMatch(o -> o.id().equals(secret.correctOptionId()))) {
      throw new QuestionArtifactDerivationException("the answer key names no option of this question version");
    }
    if (version.rationaleReleasePolicy() == RationaleReleasePolicy.ALWAYS && secret.unreleasedRationale() != null) {
      throw new QuestionArtifactDerivationException("an ALWAYS version keeps no unreleased rationale (decision T7)");
    }
    SecureGradingArtifact grading =
        new SecureGradingArtifact(
            version.questionVersionId(),
            version.contentHash(),
            version.rationaleReleasePolicy(),
            secret.correctOptionId(),
            secret.rubric(),
            version.releasedRationale(),
            secret.unreleasedRationale());
    return new DerivedQuestionArtifacts(learner, snapshot, grading);
  }

  /** The learner artifact — from the learner-safe row ONLY (verified first). */
  public static LearnerQuestionArtifact learner(LearnerSafeQuestionVersion version) {
    verify(version);
    return new LearnerQuestionArtifact(
        version.questionVersionId(),
        version.subject(),
        version.stem(),
        version.options(),
        version.difficulty(),
        version.conceptIds(),
        version.releasedRationale());
  }

  /** The attempt-serving snapshot — from the learner-safe row ONLY (verified first). */
  public static AttemptServingQuestionSnapshot attemptSnapshot(LearnerSafeQuestionVersion version) {
    verify(version);
    return new AttemptServingQuestionSnapshot(
        version.questionVersionId(),
        version.questionId(),
        version.publishSequence(),
        version.contentHash(),
        version.subject(),
        version.stem(),
        version.options(),
        version.difficulty(),
        version.conceptIds(),
        version.rationaleReleasePolicy());
  }

  /**
   * The content-hash input of a learner-safe row: the contract {@code QuestionBankPublishedQuestionBody}, built exactly as
   * the W5-L publish builds it.
   */
  static Map<String, Object> body(LearnerSafeQuestionVersion v) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("questionId", v.questionId().toString());
    body.put("subject", v.subject().wire());
    body.put("stem", v.stem());
    List<Map<String, Object>> options = new ArrayList<>();
    for (DeliveryOption o : v.options()) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("id", o.id().toString());
      m.put("text", o.text());
      options.add(m);
    }
    body.put("options", options);
    body.put("difficulty", v.difficulty() == null ? null : v.difficulty().wire());
    body.put("conceptIds", v.conceptIds().stream().map(UUID::toString).toList());
    body.put("rationaleReleasePolicy", v.rationaleReleasePolicy().wire());
    body.put("releasedRationale", v.releasedRationale());
    return body;
  }

  private static void verify(LearnerSafeQuestionVersion v) {
    Objects.requireNonNull(v, "version");
    if (v.stem().isEmpty()) throw new QuestionArtifactDerivationException("a question version has an empty stem");
    if (v.options().size() < 2 || v.options().size() > 11) throw new QuestionArtifactDerivationException("a question version needs 2-11 options");
    Set<UUID> ids = new HashSet<>();
    for (DeliveryOption o : v.options()) {
      if (!ids.add(o.id())) throw new QuestionArtifactDerivationException("a question version has duplicate option ids");
    }
    for (int i = 1; i < v.conceptIds().size(); i++) {
      if (v.conceptIds().get(i - 1).toString().compareTo(v.conceptIds().get(i).toString()) >= 0) {
        throw new QuestionArtifactDerivationException("a question version's concept ids are not strictly ascending");
      }
    }
    if (v.origin() == QuestionOrigin.AUTHORED && v.conceptIds().isEmpty()) {
      throw new QuestionArtifactDerivationException("an AUTHORED version carries at least one concept id (decision T9)");
    }
    if (v.releasedRationale() != null && v.rationaleReleasePolicy() != RationaleReleasePolicy.ALWAYS) {
      throw new QuestionArtifactDerivationException("only an ALWAYS version releases its rationale (decision T7)");
    }
    String hash = QuestionCanonicalJson.sha256Hex(QuestionCanonicalJson.write(body(v)));
    if (!hash.equals(v.contentHash())) {
      throw new QuestionArtifactDerivationException("a question version's stored content no longer matches its content hash");
    }
  }
}
