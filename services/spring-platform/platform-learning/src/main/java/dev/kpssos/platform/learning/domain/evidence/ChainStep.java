package dev.kpssos.platform.learning.domain.evidence;

import java.util.Objects;

/**
 * W7-D1 — the typed result of one {@link EvidenceChain} operation: a new revision ({@link Appended}), an idempotent no-op
 * ({@link Unchanged}) or a rejected operation ({@link Rejected}, the chain unchanged). A caller writes exactly the
 * appended revision, nothing for the other two.
 */
public sealed interface ChainStep permits ChainStep.Appended, ChainStep.Unchanged, ChainStep.Rejected {

  /** The chain after the step (the same chain for {@link Unchanged} and {@link Rejected}). */
  EvidenceChain chain();

  /** Why an operation was a no-op. */
  enum UnchangedReason {
    /** The live revision already carries this payload digest. */
    SAME_PAYLOAD,
    /** The ref is already retracted. */
    ALREADY_RETRACTED
  }

  /** Why an operation is illegal for the chain's state. */
  enum RejectionReason {
    RECORD_OF_LIVE_REF,
    SUPERSEDE_OF_NON_LIVE_REF,
    RETRACT_OF_UNKNOWN_REF,
    RETRACT_OF_RETRACTED_REF
  }

  /** One new revision, to be appended to {@code learning_evidence}. */
  record Appended(EvidenceRevision revision, EvidenceChain chain) implements ChainStep {
    public Appended {
      Objects.requireNonNull(revision, "revision");
      Objects.requireNonNull(chain, "chain");
    }
  }

  /** Nothing to append. */
  record Unchanged(UnchangedReason reason, EvidenceChain chain) implements ChainStep {
    public Unchanged {
      Objects.requireNonNull(reason, "reason");
      Objects.requireNonNull(chain, "chain");
    }
  }

  /** The operation is illegal; nothing to append. */
  record Rejected(RejectionReason reason, EvidenceChain chain) implements ChainStep {
    public Rejected {
      Objects.requireNonNull(reason, "reason");
      Objects.requireNonNull(chain, "chain");
    }
  }
}
