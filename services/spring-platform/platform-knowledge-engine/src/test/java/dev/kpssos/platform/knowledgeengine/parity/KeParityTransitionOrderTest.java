package dev.kpssos.platform.knowledgeengine.parity;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** W5-I — the ordered-transition evidence sorts {@code created_at} chronologically, not as a raw string. */
class KeParityTransitionOrderTest {

  @Test
  void timestamps_with_varying_fractional_precision_sort_chronologically() {
    String whole = "2026-01-01T00:00:00Z";
    String tenth = "2026-01-01T00:00:00.1Z";
    // the raw-string order is wrong: 'Z' sorts after '.', so the whole second would come AFTER the tenth
    List<String> raw = new ArrayList<>(List.of(whole, tenth));
    raw.sort(String::compareTo);
    assertThat(raw).containsExactly(tenth, whole);

    assertThat(KeParityReconciler.instant(whole)).isBefore(KeParityReconciler.instant(tenth));
  }

  @Test
  void offsets_and_the_space_separator_resolve_to_the_same_instant() {
    Instant expected = Instant.parse("2026-01-01T00:00:00.123456Z");
    assertThat(KeParityReconciler.instant("2026-01-01T03:00:00.123456+03:00")).isEqualTo(expected);
    assertThat(KeParityReconciler.instant("2026-01-01 00:00:00.123456+00:00")).isEqualTo(expected);
  }

  @Test
  void a_missing_or_unparseable_timestamp_has_no_instant() {
    assertThat(KeParityReconciler.instant(null)).isNull();
    assertThat(KeParityReconciler.instant("yesterday")).isNull();
    assertThat(KeParityReconciler.instant("2026-01-01T00:00:00")).as("no offset").isNull();
  }
}
