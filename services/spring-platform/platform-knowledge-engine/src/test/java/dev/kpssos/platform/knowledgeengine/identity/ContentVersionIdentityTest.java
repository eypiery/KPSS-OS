package dev.kpssos.platform.knowledgeengine.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.platform.knowledgeengine.backfill.W5fFixtures;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentVersionIdentity;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W5-F — ContentVersionIdentity reproduces the W5-C golden identity vectors and delegates to the one derivation. */
class ContentVersionIdentityTest {

  private static final JsonNode VECTORS = W5fFixtures.golden("knowledge-engine.content-hash.v1.golden.json").get("contentVersionIdentity");

  @Test
  void everyGoldenIdentityVectorIsReproduced() {
    assertThat(VECTORS.size()).isGreaterThanOrEqualTo(7);
    for (JsonNode v : VECTORS) {
      KeArtifactKind kind = KeArtifactKind.fromWire(v.get("artifactKind").asText());
      UUID artifact = UUID.fromString(v.get("artifactId").asText());
      long sequence = v.get("publishSequence").asLong();
      UUID expected = UUID.fromString(v.get("contentVersionId").asText());

      assertThat(ContentVersionIdentity.name(kind, artifact, sequence)).as(v.get("name").asText()).isEqualTo(v.get("name").asText());
      assertThat(ContentVersionIdentity.of(kind, artifact, sequence)).as(v.get("name").asText()).isEqualTo(expected);
      assertThat(ContentVersionIdentity.of(kind.wireValue(), artifact, sequence)).isEqualTo(expected);
      assertThat(ContentVersionIdentity.isIdFor(expected, kind, artifact, sequence)).isTrue();
      assertThat(ContentVersionIdentity.isIdFor(expected, kind, artifact, sequence + 1)).isFalse();
      // version 3 (name-based MD5), IETF variant — exactly UUID.nameUUIDFromBytes
      assertThat(expected.version()).isEqualTo(3);
      assertThat(expected.variant()).isEqualTo(2);
    }
  }

  @Test
  void delegatesToTheSingleW5cDerivation() {
    UUID artifact = UUID.fromString("00000000-0000-4000-8000-0000000b0001");
    for (KeArtifactKind kind : KeArtifactKind.values()) {
      for (long seq : new long[] {1, 2, 10, 4_294_967_296L}) {
        assertThat(ContentVersionIdentity.of(kind, artifact, seq)).isEqualTo(KeContentVersionIdentity.id(kind, artifact, seq));
      }
    }
    assertThat(ContentVersionIdentity.NAMESPACE).isEqualTo(KeContentVersionIdentity.NAMESPACE);
  }

  @Test
  void rejectsOutOfRangeSequencesAndNeverThrowsFromIsIdFor() {
    UUID artifact = UUID.fromString("00000000-0000-4000-8000-0000000b0001");
    assertThatThrownBy(() -> ContentVersionIdentity.of(KeArtifactKind.Block, artifact, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ContentVersionIdentity.of(KeArtifactKind.Block, artifact, KeContentVersionIdentity.MAX_PUBLISH_SEQUENCE + 1))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ContentVersionIdentity.of("chapter", artifact, 1)).isInstanceOf(IllegalArgumentException.class);
    assertThat(ContentVersionIdentity.isIdFor(null, KeArtifactKind.Block, artifact, 1)).isFalse();
    assertThat(ContentVersionIdentity.isIdFor(UUID.randomUUID(), KeArtifactKind.Block, artifact, 0)).isFalse();
  }

  @Test
  void publishedEventIdIsDeterministicAndDistinctPerVersion() {
    UUID artifact = UUID.fromString("00000000-0000-4000-8000-0000000b0001");
    Set<UUID> events = new HashSet<>();
    for (long seq = 1; seq <= 50; seq++) {
      UUID cv = ContentVersionIdentity.of(KeArtifactKind.Block, artifact, seq);
      UUID event = ContentVersionIdentity.publishedEventId(cv);
      assertThat(ContentVersionIdentity.publishedEventId(cv)).isEqualTo(event);
      assertThat(event).isNotEqualTo(cv);
      events.add(event);
    }
    assertThat(events).hasSize(50);
  }
}
