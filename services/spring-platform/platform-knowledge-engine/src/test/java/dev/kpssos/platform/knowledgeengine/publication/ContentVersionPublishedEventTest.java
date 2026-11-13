package dev.kpssos.platform.knowledgeengine.publication;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.backfill.W5fFixtures;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.identity.ContentVersionIdentity;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W5-F — the baseline publication event is the closed identity-plus-hash payload of
 * {@code knowledge-engine.content-version-published.v1}: for the golden baseline vectors the payload Spring builds is
 * byte-for-byte the golden payload, never carries the body, and passes the strict outbox envelope check.
 */
class ContentVersionPublishedEventTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JsonNode GOLDEN = W5fFixtures.golden("knowledge-engine.content-version-published.v1.golden.json");

  @Test
  void baselineGoldenVectorsAreReproduced() throws Exception {
    int checked = 0;
    for (JsonNode vector : GOLDEN.get("vectors")) {
      JsonNode event = vector.get("event");
      JsonNode p = event.get("payload");
      if (!"MIGRATION_BASELINE".equals(p.get("origin").asText())) {
        continue;
      }
      String body = "{\"kind\":\"" + p.get("artifactKind").asText() + "\"}"; // never serialized into the event
      ContentVersionRecord record =
          new ContentVersionRecord(
              UUID.fromString(p.get("contentVersionId").asText()),
              p.get("artifactKind").asText(),
              UUID.fromString(p.get("artifactId").asText()),
              p.get("publishSequence").asInt(),
              p.get("legacySemver").isNull() ? null : p.get("legacySemver").asText(),
              body,
              p.get("contentHash").asText(),
              p.get("origin").asText(),
              Instant.parse(p.get("publishedAt").asText()),
              p.get("publishedAtSource").asText());
      assertThat(ContentVersionIdentity.isIdFor(record.id(), dev.kpssos.contracts.generated.KeArtifactKind.fromWire(record.artifactKind()), record.artifactId(), record.publishSequence()))
          .isTrue();

      OutboxEnvelope envelope = ContentVersionPublishedEvent.envelope(record, event.get("correlationId").asText(), null);
      NeutralEnvelopes.requireStrict(envelope);
      // publishedAt: the contract admits 0-6 fractional digits; Spring always writes six (the stored precision)
      com.fasterxml.jackson.databind.node.ObjectNode built = (com.fasterxml.jackson.databind.node.ObjectNode) JSON.valueToTree(envelope.payload());
      com.fasterxml.jackson.databind.node.ObjectNode expected = p.deepCopy();
      assertThat(built.get("publishedAt").asText()).matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z");
      assertThat(Instant.parse(built.remove("publishedAt").asText())).isEqualTo(Instant.parse(expected.remove("publishedAt").asText()));
      assertThat(KeCanonicalJson.canonicalize(built)).as(vector.get("name").asText()).isEqualTo(KeCanonicalJson.canonicalize(expected));
      List<String> keys = new ArrayList<>();
      ((Map<?, ?>) envelope.payload()).keySet().forEach(k -> keys.add((String) k));
      assertThat(keys).containsExactlyElementsOf(ContentVersionPublishedEvent.PAYLOAD_FIELDS);
      assertThat(envelope.type()).isEqualTo(event.get("type").asText());
      assertThat(envelope.producer()).isEqualTo(event.get("producer").asText());
      assertThat(envelope.aggregateType()).isEqualTo(event.get("aggregateType").asText());
      assertThat(envelope.aggregateId()).isEqualTo(event.get("aggregateId").asText());
      assertThat(envelope.aggregateVersion()).isEqualTo(event.get("aggregateVersion").asLong());
      assertThat(envelope.causationId()).isNull();
      assertThat(envelope.eventId()).isEqualTo(ContentVersionIdentity.publishedEventId(record.id()).toString());
      String envelopeJson = JSON.writeValueAsString(NeutralEnvelopes.toNeutral(envelope));
      assertThat(envelopeJson).doesNotContain("\"body\"");
      assertThat(envelopeJson.getBytes(StandardCharsets.UTF_8).length).isLessThan(16_384);
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(2);
  }

  @Test
  void refusesANonLineageCorrelationId() {
    ContentVersionRecord record =
        new ContentVersionRecord(
            UUID.randomUUID(), "page", UUID.randomUUID(), 1, null, "{}", "a".repeat(64), "MIGRATION_BASELINE", Instant.EPOCH, "MIGRATION_TIME");
    List<String> bad = new ArrayList<>(List.of("", "has space", "x".repeat(65), "run:key"));
    for (String id : bad) {
      assertThatThrownBy(() -> ContentVersionPublishedEvent.envelope(record, id, null)).isInstanceOf(IllegalArgumentException.class);
    }
    assertThatThrownBy(() -> ContentVersionPublishedEvent.envelope(record, null, null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void timestampsCarryExactlySixFractionalDigits() {
    assertThat(ContentVersionPublishedEvent.formatInstant(Instant.parse("2026-11-12T12:00:00Z"))).isEqualTo("2026-11-12T12:00:00.000000Z");
    assertThat(ContentVersionPublishedEvent.formatInstant(Instant.parse("2026-11-12T12:00:00.123456789Z"))).isEqualTo("2026-11-12T12:00:00.123456Z");
  }
}
