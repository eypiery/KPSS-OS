package dev.kpssos.platform.learning.domain.evidence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.domain.evidence.LiveEvidenceSet.Comparison;
import dev.kpssos.platform.learning.domain.evidence.LiveEvidenceSet.DigestMismatch;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §2 T7, §4 W7-D1, Risk 23) — {@link LiveEvidenceSet}, the one completeness comparison of
 * W7-F's replay parity and W7-K: set equality in BOTH directions plus digest equality.
 */
class LiveEvidenceSetTest {

  private static final String A = "a".repeat(64);
  private static final String B = "b".repeat(64);
  private static final EvidenceKind KIND = EvidenceKind.SR_REVIEW;

  private static EvidenceRevision rev(String ref, int n, RevisionKind kind, String digest) {
    return new EvidenceRevision(new EvidenceKey(KIND, ref), n, kind, digest);
  }

  @Test
  void equal_sets_with_equal_digests_are_equal() {
    LiveEvidenceSet live = LiveEvidenceSet.of(KIND, List.of(rev("r1", 1, RevisionKind.RECORDED, A), rev("r2", 1, RevisionKind.RECORDED, B)));
    Comparison c = live.compareWith(Map.of("r1", A, "r2", B));
    assertThat(c.isEqual()).isTrue();
    assertThat(c.kind()).isEqualTo(KIND);
  }

  @Test
  void a_legacy_row_with_no_live_ref_is_missing() {
    Comparison c = LiveEvidenceSet.of(KIND, List.of(rev("r1", 1, RevisionKind.RECORDED, A))).compareWith(Map.of("r1", A, "r2", B));
    assertThat(c.missing()).containsExactly("r2");
    assertThat(c.isEqual()).isFalse();
  }

  @Test
  void a_live_ref_with_no_legacy_row_is_extra() {
    Comparison c =
        LiveEvidenceSet.of(KIND, List.of(rev("r1", 1, RevisionKind.RECORDED, A), rev("r9", 1, RevisionKind.RECORDED, B)))
            .compareWith(Map.of("r1", A));
    assertThat(c.extra()).containsExactly("r9");
    assertThat(c.missing()).isEmpty();
    assertThat(c.isEqual()).isFalse();
  }

  @Test
  void a_retracted_only_ref_absent_from_legacy_is_equal() {
    LiveEvidenceSet live =
        LiveEvidenceSet.of(
            KIND,
            List.of(rev("r1", 1, RevisionKind.RECORDED, A), rev("gone", 1, RevisionKind.RECORDED, B), rev("gone", 2, RevisionKind.RETRACTED, B)));
    assertThat(live.compareWith(Map.of("r1", A)).isEqual()).isTrue();
    assertThat(live.liveDigests()).containsOnlyKeys("r1");
  }

  @Test
  void a_recreated_ref_counts_by_its_latest_revision() {
    List<EvidenceRevision> chain =
        List.of(rev("r1", 1, RevisionKind.RECORDED, A), rev("r1", 2, RevisionKind.RETRACTED, A), rev("r1", 3, RevisionKind.RECORDED, B));
    assertThat(LiveEvidenceSet.of(KIND, chain).compareWith(Map.of("r1", B)).isEqual()).isTrue();
    assertThat(LiveEvidenceSet.of(KIND, List.of(chain.get(2))).liveDigests()).isEqualTo(Map.of("r1", B));
  }

  @Test
  void a_digest_difference_is_a_digest_mismatch() {
    Comparison c = LiveEvidenceSet.of(KIND, List.of(rev("r1", 1, RevisionKind.RECORDED, A))).compareWith(Map.of("r1", B));
    assertThat(c.digestMismatch()).containsExactly(new DigestMismatch("r1", B, A));
    assertThat(c.missing()).isEmpty();
    assertThat(c.extra()).isEmpty();
    assertThat(c.isEqual()).isFalse();
  }

  @Test
  void empty_against_empty_is_equal_but_never_against_a_non_empty_side() {
    LiveEvidenceSet empty = LiveEvidenceSet.of(KIND, List.of());
    assertThat(empty.compareWith(Map.of()).isEqual()).isTrue();
    assertThat(empty.compareWith(Map.of("r1", A)).missing()).containsExactly("r1");
  }

  @Test
  void a_foreign_dataset_or_a_conflicting_duplicate_revision_is_refused() {
    EvidenceRevision foreign = new EvidenceRevision(new EvidenceKey(EvidenceKind.STUDY_SESSION, "r1"), 1, RevisionKind.RECORDED, A);
    assertThatThrownBy(() -> LiveEvidenceSet.of(KIND, List.of(foreign))).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> LiveEvidenceSet.of(KIND, List.of(rev("r1", 1, RevisionKind.RECORDED, A), rev("r1", 1, RevisionKind.RECORDED, B))))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_live_digest_form_agrees_with_the_revision_form() {
    assertThat(LiveEvidenceSet.ofLiveDigests(KIND, Map.of("r1", A)).liveDigests())
        .isEqualTo(LiveEvidenceSet.of(KIND, List.of(rev("r1", 1, RevisionKind.RECORDED, A))).liveDigests());
  }
}
