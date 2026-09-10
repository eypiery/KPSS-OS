package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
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
 */
final class CanaryStandingProjection {

  enum Disposition {
    APPLIED,
    DUPLICATE,
    STALE,
    GAP
  }

  enum AccessDecision {
    ALLOW,
    DENY
  }

  private record Projected(long version, String standing, boolean gapped) {}

  private static final String EVENT_TYPE = "account.status.changed";

  private final JdbcClient jdbc;
  private final ObjectMapper mapper;
  private final AccountRegistrationShadowTelemetry telemetry;
  private final Map<UUID, Projected> state = new HashMap<>();

  private OffsetDateTime cursor = OffsetDateTime.parse("1970-01-01T00:00:00Z");
  private UUID cursorEventId = new UUID(0L, 0L);
  private boolean available = true;

  CanaryStandingProjection(JdbcClient backboneJdbc, ObjectMapper mapper, AccountRegistrationShadowTelemetry telemetry) {
    this.jdbc = backboneJdbc;
    this.mapper = mapper;
    this.telemetry = telemetry;
  }

  /** Consume every not-yet-seen {@code account.status.changed} message and apply the ordering policy. */
  int drain() {
    var rows =
        jdbc.sql(
                """
                SELECT event_id, envelope::text AS envelope_json, published_at
                FROM platform_event_backbone
                WHERE event_type = ?
                  AND (published_at, event_id) > (?::timestamptz, ?::uuid)
                ORDER BY published_at, event_id
                """)
            .params(EVENT_TYPE, cursor.toString(), cursorEventId.toString())
            .query(
                (rs, n) ->
                    new String[] {
                      rs.getString("event_id"),
                      rs.getString("envelope_json"),
                      rs.getObject("published_at", OffsetDateTime.class).toString()
                    })
            .list();

    int applied = 0;
    for (String[] row : rows) {
      apply(row[1]);
      cursor = OffsetDateTime.parse(row[2]);
      cursorEventId = UUID.fromString(row[0]);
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
      state.put(userId, new Projected(version, standing, false));
      disposition = Disposition.APPLIED;
    } else if (version == current.version()) {
      disposition = Disposition.DUPLICATE;
    } else if (version < current.version()) {
      disposition = Disposition.STALE; // never overwrite newer projection state with a stale event
    } else if (version == current.version() + 1 && !current.gapped()) {
      state.put(userId, new Projected(version, standing, false));
      disposition = Disposition.APPLIED;
    } else {
      // a future version that reveals a gap — do NOT silently apply across it (§C10)
      state.put(userId, new Projected(current.version(), current.standing(), true));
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

  void markUnavailable() {
    this.available = false;
  }

  /** FAIL-CLOSED: a missing / gapped / unavailable projection NEVER grants access. */
  AccessDecision checkAccess(UUID userId) {
    if (!available) {
      return AccessDecision.DENY;
    }
    Projected p = state.get(userId);
    if (p == null || p.gapped()) {
      return AccessDecision.DENY;
    }
    return "active".equals(p.standing()) ? AccessDecision.ALLOW : AccessDecision.DENY;
  }
}
