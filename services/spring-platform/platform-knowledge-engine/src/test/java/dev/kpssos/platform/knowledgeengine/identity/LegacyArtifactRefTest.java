package dev.kpssos.platform.knowledgeengine.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeStatus;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W5-F — a legacy map ref names one OBSERVED state, so the one-row-per-ref-for-life rule never blocks a later state. */
class LegacyArtifactRefTest {

  private static final UUID BLOCK = UUID.fromString("00000000-0000-4000-8000-0000000b0001");
  private static final UUID CONCEPT = UUID.fromString("00000000-0000-4000-8000-0000000c0001");

  @Test
  void contentVersionRefs() {
    assertThat(LegacyArtifactRef.forContentVersion(KeArtifactKind.Block, BLOCK, "1.2.0", 1))
        .isEqualTo("block:00000000-0000-4000-8000-0000000b0001@1.2.0#1");
    assertThat(LegacyArtifactRef.forContentVersion(KeArtifactKind.Concept, CONCEPT, null, 3))
        .isEqualTo("concept:00000000-0000-4000-8000-0000000c0001#3");
    assertThat(LegacyArtifactRef.entityRef(KeArtifactKind.FactNode, BLOCK)).isEqualTo("fact_node:00000000-0000-4000-8000-0000000b0001");
  }

  @Test
  void baselineStateRefsAreDisjointFromContentVersionRefs() {
    assertThat(LegacyArtifactRef.forBaselineState(KeArtifactKind.Block, BLOCK, "1.0.0", KeStatus.Deprecated))
        .isEqualTo("block:00000000-0000-4000-8000-0000000b0001@1.0.0!baseline:deprecated");
    assertThat(LegacyArtifactRef.forBaselineState(KeArtifactKind.Concept, CONCEPT, null, KeStatus.Draft))
        .isEqualTo("concept:00000000-0000-4000-8000-0000000c0001!baseline:draft");
    Set<String> refs = new HashSet<>();
    for (KeStatus status : KeStatus.values()) {
      if (status != KeStatus.Published) {
        assertThat(refs.add(LegacyArtifactRef.forBaselineState(KeArtifactKind.Block, BLOCK, "1.0.0", status))).isTrue();
      }
    }
    for (long seq = 1; seq <= 5; seq++) {
      assertThat(refs.add(LegacyArtifactRef.forContentVersion(KeArtifactKind.Block, BLOCK, "1.0.0", seq))).isTrue();
    }
  }

  @Test
  void refusesValuesThatCannotNameAState() {
    assertThatThrownBy(() -> LegacyArtifactRef.forContentVersion(KeArtifactKind.Block, BLOCK, null, 1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> LegacyArtifactRef.forContentVersion(KeArtifactKind.Page, BLOCK, "1.0.0", 1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> LegacyArtifactRef.forContentVersion(KeArtifactKind.Block, BLOCK, "v1.0.0", 1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> LegacyArtifactRef.forContentVersion(KeArtifactKind.Block, BLOCK, "1.0.0", 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> LegacyArtifactRef.forBaselineState(KeArtifactKind.Block, BLOCK, "1.0.0", KeStatus.Published))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
