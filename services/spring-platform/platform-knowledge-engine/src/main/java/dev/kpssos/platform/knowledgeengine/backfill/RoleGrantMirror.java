package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The role mirror (W5-F; WAVE5_KE_QB_PLAN §2.1; brief §7 W1-4): the snapshot's {@code profile_role_assignment} rows —
 * one {@code {user_id, role}} per Core profile whose authoring-role column is set — appended to
 * {@code knowledge_engine.knowledge_engine_role_grant} as ONE snapshot: every row carries the same {@code source}
 * ({@value #SOURCE_PREFIX}{@code <W>}) and the same {@code recorded_at} (the run's migration time).
 *
 * <p>Authority stays in Core; the table is append-only (V016 trigger) and is written only by the backfill role. It is a
 * snapshot-per-{@code recorded_at} log: there is no revocation or empty-set marker, so a snapshot with no role row
 * appends nothing (a later forward migration owns that need, W1-4). Core holds ONE role per user; the mirror is 1:1 in
 * Wave 5 (brief risk 12).
 */
public final class RoleGrantMirror {

  /** The {@code source} of a backfilled role snapshot, followed by the watermark. */
  public static final String SOURCE_PREFIX = "core-snapshot:w";

  private final JdbcClient jdbc;

  public RoleGrantMirror(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** The {@code source} label of the role snapshot taken at watermark W. */
  public static String sourceFor(long watermark) {
    return SOURCE_PREFIX + watermark;
  }

  /** Appends one grant unless that exact snapshot row exists. @return true iff inserted */
  public boolean insertIfAbsent(UUID userId, String role, String source, Instant recordedAt) {
    return jdbc.sql(
                "INSERT INTO knowledge_engine.knowledge_engine_role_grant (user_id, role, source, recorded_at)"
                    + " VALUES (?::uuid, ?, ?, ?) ON CONFLICT DO NOTHING")
            .params(userId.toString(), role, source, recordedAt.atOffset(ZoneOffset.UTC))
            .update()
        == 1;
  }

  /** True iff that exact snapshot row exists. */
  public boolean exists(UUID userId, String role, String source, Instant recordedAt) {
    return jdbc.sql(
                "SELECT count(*) FROM knowledge_engine.knowledge_engine_role_grant"
                    + " WHERE user_id = ?::uuid AND role = ? AND source = ? AND recorded_at = ?")
            .params(userId.toString(), role, source, recordedAt.atOffset(ZoneOffset.UTC))
            .query(Long.class)
            .single()
        == 1L;
  }

  /** The rows of one role snapshot in the snapshot row encoding ({@code {user_id, role}}), for reconciliation. */
  public List<ObjectNode> snapshotRows(String source) {
    return jdbc.sql(
            "SELECT DISTINCT user_id::text AS user_id, role FROM knowledge_engine.knowledge_engine_role_grant WHERE source = ?")
        .param(source)
        .query(
            (rs, i) -> {
              ObjectNode row = JsonNodeFactory.instance.objectNode();
              row.put("user_id", rs.getString("user_id"));
              row.put("role", rs.getString("role"));
              return row;
            })
        .list();
  }
}
