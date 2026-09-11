package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W2-D remediation (second re-audit) of
 * {@code W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS} defect A: the accepted producer's wire output
 * for an UNSET optional field must OMIT the key, never emit an explicit JSON {@code null}
 * (schema-invalid for {@code aggregateVersion} / {@code traceparent} / {@code tracestate},
 * which are {@code type: "integer"}/{@code "string"} — not nullable). {@code causationId} is a
 * DIFFERENT, unrelated case — a REQUIRED KEY the schema explicitly types
 * {@code ["string","null"]} — and MUST stay present with an explicit {@code null} for a
 * genuine root event.
 */
class PostgresEventBackboneEnvelopeSerializationIT {

  @Test
  void unsetOptionalFieldsAreOmittedNotNulledWhileNullableCausationIdStaysPresent() throws Exception {
    String db = "w2d_env_ser_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(db);
    try {
      ObjectMapper mapper = new ObjectMapper();
      PostgresEventBackbone backbone =
          new PostgresEventBackbone(PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword()), mapper);

      UUID userId = UUID.randomUUID();
      OutboxEnvelope registration =
          new OutboxEnvelope(
              UUID.randomUUID().toString(),
              "account.registered",
              "1.0.0",
              Instant.now().toString(),
              "kpss-core",
              UUID.randomUUID().toString(), // correlationId (LineageId — a UUID string qualifies)
              null, // causationId — a genuine root
              "account",
              userId.toString(),
              null, // aggregateVersion — unset (no ordered stream)
              null, // traceparent — unset
              null, // tracestate — unset
              Map.of("userId", userId.toString()));

      EventBackbone.PublishOutcome outcome = backbone.publish(registration);
      assertThat(outcome).isEqualTo(EventBackbone.PublishOutcome.PUBLISHED);

      JdbcClient jdbc =
          JdbcClient.create(PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
      String envelopeJson =
          jdbc.sql("SELECT envelope::text FROM platform_event_backbone WHERE event_id = ?::uuid")
              .param(registration.eventId())
              .query(String.class)
              .single();

      JsonNode node = mapper.readTree(envelopeJson);
      assertThat(node.has("aggregateVersion")).as("aggregateVersion key OMITTED when unset").isFalse();
      assertThat(node.has("traceparent")).as("traceparent key OMITTED when unset").isFalse();
      assertThat(node.has("tracestate")).as("tracestate key OMITTED when unset").isFalse();

      assertThat(node.has("causationId")).as("causationId stays a PRESENT key").isTrue();
      assertThat(node.get("causationId").isNull()).as("causationId stays explicit null for a root event").isTrue();

      // every REQUIRED key is still present and well-formed.
      for (String required :
          new String[] {
            "eventId", "type", "version", "occurredAt", "traceId", "producer", "payload",
            "correlationId", "aggregateType", "aggregateId"
          }) {
        assertThat(node.has(required)).as("required key %s present", required).isTrue();
        assertThat(node.get(required).isNull()).as("required key %s not null", required).isFalse();
      }
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }
}
