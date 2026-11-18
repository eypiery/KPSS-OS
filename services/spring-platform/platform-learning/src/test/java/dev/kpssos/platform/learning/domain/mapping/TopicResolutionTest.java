package dev.kpssos.platform.learning.domain.mapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — the domain's {@link TopicResolution} mirrors the port's {@link ConceptResolution} (T3): the same seven outcomes
 * by name (so a caller maps a port answer with {@code valueOf(name())}), the same concept order, the same
 * MAPPED-iff-non-empty rule.
 */
class TopicResolutionTest {

  private static final UUID A = UUID.fromString("c0000000-0000-4000-8000-00000000000a");
  private static final UUID B = UUID.fromString("0fffffff-0000-4000-8000-00000000000b");

  @Test
  void the_outcomes_are_the_port_outcomes_name_for_name() {
    assertThat(Arrays.stream(TopicResolutionOutcome.values()).map(Enum::name))
        .containsExactlyElementsOf(Arrays.stream(ResolutionOutcome.values()).map(Enum::name).toList());
  }

  @Test
  void concept_ids_are_sorted_by_lowercase_text_like_the_port() {
    TopicResolution r = TopicResolution.mapped("matematik", List.of(A, B));
    ConceptResolution port = new ConceptResolution(ResolutionOutcome.MAPPED, List.of(A, B), UUID.randomUUID(), "x");
    assertThat(r.conceptIds()).containsExactly(B, A).isEqualTo(port.conceptIds());
  }

  @Test
  void mapped_iff_non_empty_and_no_duplicates() {
    assertThatThrownBy(() -> TopicResolution.mapped("m", List.of()));
    assertThatThrownBy(() -> new TopicResolution("m", TopicResolutionOutcome.NEEDS_CONCEPT, List.of(A)));
    assertThatThrownBy(() -> TopicResolution.mapped("m", List.of(A, A)));
    assertThat(TopicResolution.unmapped(null, TopicResolutionOutcome.NOT_READY).isMapped()).isFalse();
  }
}
