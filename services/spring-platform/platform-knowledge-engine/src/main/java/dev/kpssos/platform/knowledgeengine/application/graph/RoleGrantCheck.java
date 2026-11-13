package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The authorization RE-CHECK of the shadow apply (WAVE5_KE_QB_PLAN §2.3; brief §4 "W5-G1"): the roles a user holds
 * according to the Spring role mirror {@code knowledge_engine.knowledge_engine_role_grant} (W5-F, brief T2).
 *
 * <p>The mirror is a snapshot-per-{@code recorded_at} log (brief §7 W1-4): the EFFECTIVE grants are the rows of the
 * LATEST snapshot (the greatest {@code recorded_at} in the table). A user absent from that snapshot holds no role. The
 * log has no revocation or empty-set marker, so a Core role removal that leaves no row at all cannot be expressed
 * until a later forward migration adds one (W1-4) — such a user keeps the roles of the latest snapshot that listed
 * anyone. Read-only (the runtime role has SELECT only on the table).
 */
final class RoleGrantCheck {

  private final JdbcClient jdbc;

  RoleGrantCheck(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** The roles {@code userId} holds in the latest role snapshot (empty when none). */
  Set<AuthoringRole> grantedRoles(UUID userId) {
    Set<AuthoringRole> roles = EnumSet.noneOf(AuthoringRole.class);
    jdbc.sql(
            "SELECT DISTINCT role FROM knowledge_engine.knowledge_engine_role_grant WHERE user_id = ?::uuid"
                + " AND recorded_at = (SELECT max(recorded_at) FROM knowledge_engine.knowledge_engine_role_grant)")
        .param(userId.toString())
        .query(String.class)
        .list()
        .forEach(wire -> AuthoringRole.fromWire(wire).ifPresent(roles::add));
    return roles;
  }
}
