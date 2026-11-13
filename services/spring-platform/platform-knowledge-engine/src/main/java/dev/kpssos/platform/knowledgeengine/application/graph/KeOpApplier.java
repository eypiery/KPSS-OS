package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.EnumSet;
import java.util.Set;

/**
 * An op applier contributed to the SHARED dispatcher ({@link GraphApplyService#GraphApplyService(
 * dev.kpssos.platform.foundation.persistence.ContextBoundDataSource, dev.kpssos.platform.foundation.outbox.OutboxStore,
 * java.util.Collection, java.util.Collection)}) from outside this package — the W5-G2 review, validation and governance
 * ops. It runs inside the same transaction, after the same authorization re-check and before the same effect
 * verification as a graph applier; it never publishes (none of the ten W5-G2 ops is in {@code KE_PUBLISHING_OPS}, so a
 * fact of one that carries a publication is an {@link ParityIncidentKind#INVALID_FACT} incident).
 */
public interface KeOpApplier {

  KeAuthoringOp op();

  /** The KE roles the Core action layer lets run the op ({@code requireKeRole()} = any KE role). */
  default Set<AuthoringRole> allowedRoles() {
    return EnumSet.allOf(AuthoringRole.class);
  }

  /**
   * False for the ops whose Core Server Action has NO KE-role gate ({@code runValidation}, {@code assertReviewExit},
   * {@code recordAuditLog}; brief §7 W3-4): Core accepts a caller without a KE role and records
   * {@code actorSource = "unresolved"}, so the shadow apply must apply such a fact (and report it, see
   * {@link GraphApplyOutcome.Applied#actorUnresolved()}) instead of denying it.
   */
  default boolean roleGated() {
    return true;
  }

  /** Re-runs the Core op's checks over the mirror and performs its writes (declaring every row with {@code touch}). */
  void apply(KeApplyScope scope);
}
