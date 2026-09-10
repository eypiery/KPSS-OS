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
 * <p>The {@code *Envelope(...)} builders produce {@link OutboxEnvelope}s that pass the
 * foundation relay's strict-envelope fence and travel the REAL outbox -> relay -> backbone
 * path. The {@code rawJson(...)} builders produce envelopes a strict relay would never carry
 * (a malformed producer) — those are injected directly into the transport table.
 */
final class RegistrationEventFixtures {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private RegistrationEventFixtures() {}

  static UUID deterministicUser(int i) {
    return UUID.nameUUIDFromBytes(("kpss-w2d-user-" + i).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  }

  private static String lineage() {
    return UUID.randomUUID().toString(); // 36 chars of [A-Za-z0-9-] -> a strict LineageId
  }

  // ---- account.registered (relay path) ----------------------------------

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

  /** A relay-carried registration that is still contract-invalid (payload / version / timestamp). */
  static OutboxEnvelope registeredWith(UUID userId, Map<String, Object> overrides) {
    OutboxEnvelope base = registered(userId);
    Object type = overrides.getOrDefault("type", base.type());
    Object version = overrides.getOrDefault("contractVersion", base.contractVersion());
    Object occurredAt = overrides.getOrDefault("occurredAt", base.occurredAt());
    Object aggregateType = overrides.getOrDefault("aggregateType", base.aggregateType());
    Object aggregateId = overrides.getOrDefault("aggregateId", base.aggregateId());
    Object payload = overrides.getOrDefault("payload", base.payload());
    return new OutboxEnvelope(
        base.eventId(),
        String.valueOf(type),
        String.valueOf(version),
        String.valueOf(occurredAt),
        base.producer(),
        base.correlationId(),
        base.causationId(),
        String.valueOf(aggregateType),
        String.valueOf(aggregateId),
        null,
        null,
        null,
        payload);
  }

  // ---- account.status.changed (relay path, for the local canary) --------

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

  // ---- raw JSON (direct-inject path — a malformed producer) -------------

  static String validRegisteredJson(UUID userId) {
    return rawJson(userId, Map.of());
  }

  /** A syntactically-valid enriched envelope JSON with {@code overrides} applied (or a key removed when value is REMOVE). */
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
          } else {
            envelope.put(key, value);
          }
        });
    return serialize(envelope);
  }

  static final Object REMOVE = new Object();

  static String serialize(Object value) {
    try {
      return MAPPER.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("cannot serialize fixture envelope", e);
    }
  }
}
