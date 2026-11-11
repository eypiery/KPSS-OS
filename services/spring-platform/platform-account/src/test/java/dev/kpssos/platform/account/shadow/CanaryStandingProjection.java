package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * A TEST-ONLY local security standing projection (a "canary context") for W2-D Stage-4
 * validation. NON-AUTHORITATIVE, LOCAL/HERMETIC, EVENT-FED, FAIL-CLOSED. It is fed
 * {@code account.status.changed} events off the SAME real local backbone the shadow consumer
 * reads, and it applies the canonical §C10 monotonic {@code aggregateVersion} ordering
 * policy. It is never wired into any request path — {@link #checkAccess} exists only so the
 * fail-closed security semantics can be asserted in a test.
 *
 * <p>It scans by the ROW pair {@code (append_xid, event_id)} below the transaction visibility
 * horizon — the same cursor design the production consumer uses (W2-D remediation
 * {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY} + {@code W2_D_XID_CURSOR_NON_UNIQUE_ROW_LOSS})
 * — so a status event committed late by a longer-running transaction is still seen and
 * correctly stale-rejected by the ordering policy rather than silently skipped, and several
 * status events committed by ONE transaction (sharing one {@code append_xid}) are never torn
 * across a page boundary.
 */
final class CanaryStandingProjection {

  enum Disposition {
    APPLIED,
    DUPLICATE,
    STALE,
    GAP,
    /**
     * The SAME version arrived again with a DIFFERENT standing (Wave 2 gap S5 —
     * {@code W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING}). Never treated as a harmless
     * duplicate: the projection keeps the first-seen value but marks the account CONFLICTED, and a
     * conflicted account fails closed (DENY) until the projection is rebuilt.
     */
    CONFLICT
  }

  enum AccessDecision {
    ALLOW,
    DENY
  }

  private record Projected(long version, String standing, boolean gapped, boolean conflicted) {}

  private static final String EVENT_TYPE = "account.status.changed";

  private final JdbcClient jdbc;
  private final ObjectMapper mapper;
  private final AccountRegistrationShadowTelemetry telemetry;
  private final Map<UUID, Projected> state = new HashMap<>();

  private long cursorAppendXid = 0L;
  private UUID cursorEventId = new UUID(0L, 0L);
  private boolean available = true;

  CanaryStandingProjection(JdbcClient backboneJdbc, ObjectMapper mapper, AccountRegistrationShadowTelemetry telemetry) {
    this.jdbc = backboneJdbc;
    this.mapper = mapper;
    this.telemetry = telemetry;
  }

  /** Consume every settled not-yet-seen {@code account.status.changed} message and apply the ordering policy. */
  int drain() {
    var rows =
        jdbc.sql(
                """
                SELECT envelope::text AS envelope_json, event_id, append_xid::text::bigint AS append_xid
                FROM platform_event_backbone
                WHERE event_type = ?
                  AND (append_xid, event_id) > (?::xid8, ?::uuid)
                  AND append_xid < pg_snapshot_xmin(pg_current_snapshot())
                ORDER BY append_xid, event_id
                """)
            .params(EVENT_TYPE, Long.toString(cursorAppendXid), cursorEventId.toString())
            .query(
                (rs, n) ->
                    new Object[] {rs.getString("envelope_json"), rs.getString("event_id"), rs.getLong("append_xid")})
            .list();

    int applied = 0;
    for (Object[] row : rows) {
      apply((String) row[0]);
      cursorEventId = UUID.fromString((String) row[1]);
      cursorAppendXid = (Long) row[2];
      applied++;
    }
    return applied;
  }

  Disposition apply(String envelopeJson) {
    JsonNode envelope;
    try {
      envelope = mapper.readTree(envelopeJson);
    } catch (Exception notJson) {
      throw new IllegalStateException("canary received an unparseable status envelope");
    }
    UUID userId = UUID.fromString(envelope.get("aggregateId").asText());
    if (!envelope.hasNonNull("aggregateVersion")) {
      throw new IllegalStateException("account.status.changed REQUIRES aggregateVersion");
    }
    long version = envelope.get("aggregateVersion").asLong();
    String standing = envelope.get("payload").get("standing").asText();

    Projected current = state.get(userId);
    Disposition disposition;
    if (current == null) {
      state.put(userId, new Projected(version, standing, false, false));
      disposition = Disposition.APPLIED;
    } else if (version == current.version() && !standing.equals(current.standing())) {
      state.put(userId, new Projected(current.version(), current.standing(), current.gapped(), true));
      disposition = Disposition.CONFLICT;
    } else if (version == current.version()) {
      disposition = Disposition.DUPLICATE;
    } else if (version < current.version()) {
      disposition = Disposition.STALE; // never overwrite newer projection state with a stale event
    } else if (version == current.version() + 1 && !current.gapped() && !current.conflicted()) {
      state.put(userId, new Projected(version, standing, false, false));
      disposition = Disposition.APPLIED;
    } else {
      // a future version that reveals a gap — do NOT silently apply across it (§C10)
      state.put(userId, new Projected(current.version(), current.standing(), true, current.conflicted()));
      disposition = Disposition.GAP;
    }
    telemetry.projectionEvent(disposition.name().toLowerCase(java.util.Locale.ROOT));
    return disposition;
  }

  long projectedVersion(UUID userId) {
    Projected p = state.get(userId);
    return p == null ? -1 : p.version();
  }

  String projectedStanding(UUID userId) {
    Projected p = state.get(userId);
    return p == null ? null : p.standing();
  }

  boolean isGapped(UUID userId) {
    Projected p = state.get(userId);
    return p != null && p.gapped();
  }

  boolean isConflicted(UUID userId) {
    Projected p = state.get(userId);
    return p != null && p.conflicted();
  }

  void markUnavailable() {
    this.available = false;
  }

  /** FAIL-CLOSED: a missing / gapped / unavailable projection NEVER grants access. */
  AccessDecision checkAccess(UUID userId) {
    if (!available) {
      return AccessDecision.DENY;
    }
    Projected p = state.get(userId);
    if (p == null || p.gapped() || p.conflicted()) {
      return AccessDecision.DENY;
    }
    return "active".equals(p.standing()) ? AccessDecision.ALLOW : AccessDecision.DENY;
  }
}
