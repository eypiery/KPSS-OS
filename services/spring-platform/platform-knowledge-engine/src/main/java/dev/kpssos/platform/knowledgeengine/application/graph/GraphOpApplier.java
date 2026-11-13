package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.EnumSet;
import java.util.Set;

/**
 * The Spring apply of ONE graph op (W5-G1): re-runs the Core op's domain checks over the mirror, asserts the
 * CAS-observed prior state the fact records, and performs the same writes with the ids and clocks from the fact
 * (Spring never generates either in shadow mode). Throws {@link ApplyRejected} (or {@link InvalidLegacyFactException})
 * to abandon the op; {@link GraphApplyService} authorizes before, and verifies effects and settles the publication
 * after.
 */
interface GraphOpApplier {

  KeAuthoringOp op();

  /**
   * The KE roles the Core action layer lets run the op. {@code requireKeRole()} accepts ANY KE role for every graph op
   * except {@code fact_node.approve_version}, which is {@code requireKeRoleAmong(["reviewer"])}
   * ({@code src/actions/knowledge-engine/facts.ts}).
   */
  default Set<AuthoringRole> allowedRoles() {
    return EnumSet.allOf(AuthoringRole.class);
  }

  /** False for an op Core runs without a KE-role gate (see {@link KeOpApplier#roleGated()}); every graph op is gated. */
  default boolean roleGated() {
    return true;
  }

  /** True for the ops that may publish ({@code KE_PUBLISHING_OPS}). */
  default boolean mayPublish() {
    return false;
  }

  void apply(ApplyContext ctx);
}
