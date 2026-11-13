package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import java.util.List;
import java.util.Objects;

/** What applying one legacy mutation fact did: committed with every effect reproduced, or a typed parity incident. */
public sealed interface GraphApplyOutcome {

  /** True iff the op was applied and every effect hash matched. */
  boolean applied();

  /**
   * The op was applied in the Spring mirror and every {@code effects[].postStateHash} (and the publication body hash,
   * when the op published) was reproduced.
   *
   * @param verifiedEffects the number of effect rows whose post-state hash matched
   * @param minted the ContentVersions this op minted ({@code LEGACY_SHADOW}; at most one)
   * @param actorUnresolved true when Core recorded {@code generated.actorSource = "unresolved"} for this fact — only
   *     possible for an applied fact of a role-UNGATED op (brief §7 W3-4: applied and counted, never dropped; a
   *     role-gated op of an unresolved actor is an {@link ParityIncidentKind#AUTHORIZATION_DENIED} incident instead)
   */
  record Applied(long sequence, String eventId, KeAuthoringOp op, int verifiedEffects, List<ContentVersionRecord> minted, boolean actorUnresolved)
      implements GraphApplyOutcome {
    public Applied {
      minted = List.copyOf(minted);
    }

    /** An applied fact of a resolved actor. */
    public Applied(long sequence, String eventId, KeAuthoringOp op, int verifiedEffects, List<ContentVersionRecord> minted) {
      this(sequence, eventId, op, verifiedEffects, minted, false);
    }

    @Override
    public boolean applied() {
      return true;
    }
  }

  /** The op was NOT applied (everything it wrote was rolled back); the incident says why. */
  record Incident(ParityIncident incident) implements GraphApplyOutcome {
    public Incident {
      Objects.requireNonNull(incident, "incident");
    }

    @Override
    public boolean applied() {
      return false;
    }
  }
}
