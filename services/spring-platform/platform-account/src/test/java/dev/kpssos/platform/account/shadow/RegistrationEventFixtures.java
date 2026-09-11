package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Deterministic {@code account.registered} / {@code account.status.changed} fixtures for the
 * W2-D backbone path. NO Supabase, NO {@code service_role}, NO real identity — synthetic
 * envelopes only.
 *
 * <p>The {@code *Envelope(...)} / {@link #registeredWith} builders produce {@link OutboxEnvelope}s
 * that pass the foundation relay's strict-envelope fence and travel the REAL outbox -> relay
 * -> backbone path. The {@link #rawJson} builder produces envelopes a strict relay would never
 * carry (a malformed producer) — those are injected directly into the transport table.
 */
final class RegistrationEventFixtures {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  /** A valid W3C Trace Context traceparent (version 00). */
  static final String VALID_TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

  /** Sentinel for {@link #rawJson}: remove the key entirely. */
  static final Object REMOVE = new Object();

  /** Sentinel for {@link #rawJson}: set the key to an explicit JSON {@code null}. */
  static final Object EXPLICIT_NULL = new Object();

  private RegistrationEventFixtures() {}

  static UUID deterministicUser(int i) {
    return UUID.nameUUIDFromBytes(("kpss-w2d-user-" + i).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  }

  private static String lineage() {
    return UUID.randomUUID().toString(); // 36 chars of [A-Za-z0-9-] -> a strict LineageId
  }

  // ---- account.registered (relay path) --------------------------------

  static OutboxEnvelope registered(UUID userId) {
    return registered(UUID.randomUUID(), userId);
  }

  static OutboxEnvelope registered(UUID eventId, UUID userId) {
    return new OutboxEnvelope(
        eventId.toString(),
        "account.registered",
        "1.0.0",
        Instant.now().toString(),
        "kpss-core",
        lineage(),
        null,
        "account",
        userId.toString(),
        null,
        null,
        null,
        Map.of("userId", userId.toString()));
  }

  /**
   * A relay-carried registration with {@code overrides} applied to any of {@code type} /
   * {@code contractVersion} / {@code occurredAt} / {@code aggregateType} / {@code aggregateId}
   * / {@code correlationId} / {@code causationId} / {@code aggregateVersion} / {@code traceparent}
   * / {@code tracestate} / {@code payload}. Still passes the relay's strict-envelope fence for
   * the cases the fence does not cover (payload, version major, trace context, aggregateVersion).
   */
  static OutboxEnvelope registeredWith(UUID userId, Map<String, Object> overrides) {
    OutboxEnvelope base = registered(userId);
    return new OutboxEnvelope(
        String.valueOf(overrides.getOrDefault("eventId", base.eventId())),
        String.valueOf(overrides.getOrDefault("type", base.type())),
        String.valueOf(overrides.getOrDefault("contractVersion", base.contractVersion())),
        String.valueOf(overrides.getOrDefault("occurredAt", base.occurredAt())),
        String.valueOf(overrides.getOrDefault("producer", base.producer())),
        String.valueOf(overrides.getOrDefault("correlationId", base.correlationId())),
        overrides.containsKey("causationId") ? asStringOrNull(overrides.get("causationId")) : base.causationId(),
        String.valueOf(overrides.getOrDefault("aggregateType", base.aggregateType())),
        String.valueOf(overrides.getOrDefault("aggregateId", base.aggregateId())),
        overrides.containsKey("aggregateVersion") ? (Long) overrides.get("aggregateVersion") : null,
        overrides.containsKey("traceparent") ? asStringOrNull(overrides.get("traceparent")) : null,
        overrides.containsKey("tracestate") ? asStringOrNull(overrides.get("tracestate")) : null,
        overrides.getOrDefault("payload", base.payload()));
  }

  private static String asStringOrNull(Object v) {
    return v == null ? null : String.valueOf(v);
  }

  // ---- account.status.changed (relay path, for the local canary) ------

  static OutboxEnvelope statusChanged(UUID userId, long aggregateVersion, String standing, String change) {
    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        "account.status.changed",
        "1.0.0",
        Instant.now().toString(),
        "kpss-account-lifecycle",
        lineage(),
        null,
        "account",
        userId.toString(),
        aggregateVersion,
        null,
        null,
        Map.of("userId", userId.toString(), "standing", standing, "change", change));
  }

  // ---- raw JSON (direct-inject path — a malformed producer) -----------

  static String validRegisteredJson(UUID userId) {
    return rawJson(userId, Map.of());
  }

  /**
   * A syntactically-valid enriched envelope JSON with {@code overrides} applied.
   * {@link #REMOVE} deletes the key; {@link #EXPLICIT_NULL} sets it to JSON {@code null}.
   */
  static String rawJson(UUID userId, Map<String, Object> overrides) {
    Map<String, Object> envelope = new LinkedHashMap<>();
    envelope.put("eventId", UUID.randomUUID().toString());
    envelope.put("type", "account.registered");
    envelope.put("version", "1.0.0");
    envelope.put("occurredAt", Instant.now().toString());
    envelope.put("traceId", lineage());
    envelope.put("producer", "kpss-core");
    envelope.put("correlationId", lineage());
    envelope.put("causationId", null);
    envelope.put("aggregateType", "account");
    envelope.put("aggregateId", userId.toString());
    Map<String, Object> payload = new HashMap<>();
    payload.put("userId", userId.toString());
    envelope.put("payload", payload);

    overrides.forEach(
        (key, value) -> {
          if (REMOVE.equals(value)) {
            envelope.remove(key);
          } else if (EXPLICIT_NULL.equals(value)) {
            envelope.put(key, null);
          } else {
            envelope.put(key, value);
          }
        });
    return serialize(envelope);
  }

  static String serialize(Object value) {
    try {
      return MAPPER.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("cannot serialize fixture envelope", e);
    }
  }
}
