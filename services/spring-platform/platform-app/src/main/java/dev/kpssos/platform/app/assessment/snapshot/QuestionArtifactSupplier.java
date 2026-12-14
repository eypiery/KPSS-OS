package dev.kpssos.platform.app.assessment.snapshot;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.pinning.PinnableQuestion;
import dev.kpssos.platform.assessment.pinning.PinnableQuestionSupplier;
import dev.kpssos.platform.assessment.pinning.PinnableQuestionSupplierUnavailableException;
import dev.kpssos.platform.assessment.pinning.PinningIncidentCode;
import dev.kpssos.platform.assessment.pinning.PublishedQuestionEvent;
import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.derivation.SecureGradingArtifact;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.dao.TransientDataAccessException;

/**
 * The app-layer question artifact supplier of Assessment pinning (WAVE9_EXECUTION_BRIEF §2.1 T5 / D-W9-2, T12): for one
 * published-version event it calls the Question Bank deriver ({@code questionBankArtifactDeriver}, bean by qualifier,
 * answer key through the secure pool), verifies the derived identity and content hash against the event, and maps the
 * result to the Assessment-owned {@link PinnableQuestion}: the subject as {@code QuestionSubject.wire()}, the snapshot as
 * the JSON text of {@code AttemptServingQuestionSnapshot.toJson()}, and the correct option id only (no rubric, no
 * rationale).
 *
 * <p>This is the ONLY place Assessment reaches the Question Bank, and it lives in {@code app.assessment.snapshot}, the one
 * package T12 allows to name {@code questionbank} types. Secure material crosses no network.
 *
 * <p>Fail closed, never a fallback: without the secure reader ({@code questionBankSecureDataSource} absent, decision T6)
 * every supply is refused {@code SECURE_READER_UNAVAILABLE} before the deriver is called; an unknown version, a
 * derivation failure, an identity mismatch or a content-hash mismatch is refused with its own code. Refusal details never
 * carry question content or a key.
 *
 * <p>Infrastructure is not content (decision S-3): when the Question Bank database is unreachable ({@link
 * DataAccessResourceFailureException}, which covers a connection that cannot be obtained and a terminated session, a
 * {@link TransientDataAccessException} such as a query timeout, or a {@link RecoverableDataAccessException}) the supplier
 * throws {@link PinnableQuestionSupplierUnavailableException}: the consumer retries without an incident and without a
 * halt. Every other failure of the deriver (an inconsistent stored version, a non-transient SQL error such as a revoked
 * grant) stays a {@code DERIVATION_FAILED} incident.
 */
public final class QuestionArtifactSupplier implements PinnableQuestionSupplier {

  private final Function<UUID, Optional<DerivedQuestionArtifacts>> deriver;
  private final boolean secureReaderConfigured;
  private final ObjectMapper json;

  /**
   * @param deriver the Question Bank deriver bean ({@code questionBankArtifactDeriver})
   * @param secureReaderConfigured whether {@code questionBankSecureDataSource} exists in this process
   */
  public QuestionArtifactSupplier(QuestionArtifactDeriver deriver, boolean secureReaderConfigured, ObjectMapper json) {
    this(Objects.requireNonNull(deriver, "deriver")::derive, secureReaderConfigured, json);
  }

  /** Test seam: the derivation as a function (the production constructor passes {@code QuestionArtifactDeriver::derive}). */
  QuestionArtifactSupplier(
      Function<UUID, Optional<DerivedQuestionArtifacts>> derivation, boolean secureReaderConfigured, ObjectMapper json) {
    this.deriver = Objects.requireNonNull(derivation, "derivation");
    this.secureReaderConfigured = secureReaderConfigured;
    this.json = Objects.requireNonNull(json, "json");
  }

  @Override
  public Outcome supply(PublishedQuestionEvent event) {
    Objects.requireNonNull(event, "event");
    if (!secureReaderConfigured) {
      return new Refused(PinningIncidentCode.SECURE_READER_UNAVAILABLE, "the secure answer-key reader is not configured in this process");
    }
    Optional<DerivedQuestionArtifacts> derived;
    try {
      derived = deriver.apply(event.questionVersionId());
    } catch (DataAccessResourceFailureException | TransientDataAccessException | RecoverableDataAccessException unreachable) {
      throw new PinnableQuestionSupplierUnavailableException(
          "the question bank is unreachable: " + unreachable.getClass().getSimpleName(), unreachable);
    } catch (RuntimeException failure) {
      return new Refused(PinningIncidentCode.DERIVATION_FAILED, "the question bank refused the derivation: " + failure.getClass().getSimpleName());
    }
    if (derived.isEmpty()) {
      return new Refused(PinningIncidentCode.QUESTION_VERSION_NOT_FOUND, "the question bank does not know the published version");
    }
    AttemptServingQuestionSnapshot snapshot = derived.get().attemptSnapshot();
    SecureGradingArtifact grading = derived.get().grading();
    if (!snapshot.questionVersionId().equals(event.questionVersionId())
        || !grading.questionVersionId().equals(event.questionVersionId())
        || !snapshot.questionId().equals(event.questionId())
        || snapshot.publishSequence() != event.publishSequence()) {
      return new Refused(PinningIncidentCode.IDENTITY_MISMATCH, "the derived version identity differs from the event");
    }
    if (!snapshot.contentHash().equals(event.contentHash()) || !grading.contentHash().equals(event.contentHash())) {
      return new Refused(PinningIncidentCode.CONTENT_HASH_MISMATCH, "the derived content hash differs from the event content hash");
    }
    String snapshotJson;
    try {
      snapshotJson = json.writeValueAsString(snapshot.toJson());
    } catch (JsonProcessingException e) {
      return new Refused(PinningIncidentCode.DERIVATION_FAILED, "the attempt-serving snapshot is not serializable");
    }
    return new Supplied(
        new PinnableQuestion(
            snapshot.questionVersionId(),
            snapshot.questionId(),
            snapshot.publishSequence(),
            snapshot.contentHash(),
            snapshot.subject().wire(),
            snapshotJson,
            grading.correctOptionId()));
  }
}
