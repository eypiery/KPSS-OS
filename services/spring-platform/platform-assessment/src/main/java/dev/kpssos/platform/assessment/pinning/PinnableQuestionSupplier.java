package dev.kpssos.platform.assessment.pinning;

import java.util.Objects;

/**
 * The port through which the pinning consumer obtains the Assessment-owned copy of a published version. It is
 * implemented in the composition root ({@code dev.kpssos.platform.app.assessment.snapshot.QuestionArtifactSupplier}) over
 * the Question Bank deriver, in-process (decision D-W9-2); this module never reaches the Question Bank.
 *
 * <p>The implementation verifies the derived identity and content hash against the event and REFUSES (never throws for
 * an expected failure) with one of the {@link PinningIncidentCode} values. When its source is unreachable (an
 * infrastructure error, not a content fault) it throws {@link PinnableQuestionSupplierUnavailableException}, which the
 * consumer retries without an incident.
 */
public interface PinnableQuestionSupplier {

  Outcome supply(PublishedQuestionEvent event);

  /** The result of one supply call. */
  sealed interface Outcome permits Supplied, Refused {}

  /** The verified copy. */
  record Supplied(PinnableQuestion question) implements Outcome {
    public Supplied {
      Objects.requireNonNull(question, "question");
    }
  }

  /** A refusal: the consumer raises an incident with this code and halts. {@code detail} never carries content or a key. */
  record Refused(PinningIncidentCode code, String detail) implements Outcome {
    public Refused {
      Objects.requireNonNull(code, "code");
      Objects.requireNonNull(detail, "detail");
    }
  }
}
