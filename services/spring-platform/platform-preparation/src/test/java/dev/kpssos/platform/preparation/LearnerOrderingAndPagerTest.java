package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests for the canonical learner ordering and the source-paging contract enforcement. */
class LearnerOrderingAndPagerTest {

  private static final UUID LOW = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID MID = UUID.fromString("7fffffff-ffff-4fff-8fff-ffffffffffff");
  private static final UUID HIGH = SyntheticLearners.HIGH_BIT; // first byte 0xff

  /**
   * The ordering is byte-wise like PostgreSQL's uuid ordering — and this also VERIFIES the claim
   * in {@link LearnerOrdering}'s javadoc that {@link UUID#compareTo} is NOT: a high-first-byte
   * UUID sorts BEFORE a low one under the JDK's signed-long comparison.
   */
  @Test
  void the_ordering_is_bytewise_and_the_jdk_uuid_compare_is_not() {
    assertThat(LearnerOrdering.compare(LOW, MID)).isNegative();
    assertThat(LearnerOrdering.compare(MID, HIGH)).isNegative();
    assertThat(LearnerOrdering.compare(LOW, HIGH)).isNegative();
    assertThat(LearnerOrdering.compare(HIGH, HIGH)).isZero();

    assertThat(HIGH.compareTo(LOW)).as("JDK UUID.compareTo is signed — it disagrees with PostgreSQL").isNegative();
  }

  @Test
  void the_ordering_agrees_with_an_unsigned_bytewise_comparison_for_many_ids() {
    List<UUID> ids = new ArrayList<>();
    for (int i = 0; i < 200; i++) ids.add(SyntheticLearners.user(i));
    ids.add(HIGH);
    ids.add(LOW);

    List<UUID> byOrdering = new ArrayList<>(ids);
    byOrdering.sort(LearnerOrdering::compare);
    List<UUID> byBytes = new ArrayList<>(ids);
    byBytes.sort(LearnerOrderingAndPagerTest::unsignedBytewise);

    assertThat(byOrdering).isEqualTo(byBytes);
  }

  private static int unsignedBytewise(UUID a, UUID b) {
    int c = Long.compareUnsigned(a.getMostSignificantBits(), b.getMostSignificantBits());
    return c != 0 ? c : Long.compareUnsigned(a.getLeastSignificantBits(), b.getLeastSignificantBits());
  }

  // ---- pager -------------------------------------------------------------------------------

  private static LegacyLearnerSource returning(List<ConfirmedLearner> page) {
    return (after, limit) -> page;
  }

  @Test
  void an_empty_page_means_the_source_is_exhausted() {
    LearnerPager.Page page = LearnerPager.next(returning(List.of()), null, 10);

    assertThat(page.exhausted()).isTrue();
    assertThat(page.learners()).isEmpty();
  }

  @Test
  void back_to_back_repeats_are_dropped_and_counted_not_processed_twice() {
    ConfirmedLearner a = SyntheticLearners.learner(LOW);
    ConfirmedLearner b = SyntheticLearners.learner(MID);

    LearnerPager.Page page = LearnerPager.next(returning(List.of(a, a, b, b, b)), null, 10);

    assertThat(page.learners()).extracting(ConfirmedLearner::userId).containsExactly(LOW, MID);
    assertThat(page.duplicatesSkipped()).isEqualTo(3);
  }

  @Test
  void a_learner_repeated_across_the_page_boundary_is_skipped_against_the_cursor() {
    ConfirmedLearner a = SyntheticLearners.learner(LOW);
    ConfirmedLearner b = SyntheticLearners.learner(MID);

    LearnerPager.Page page = LearnerPager.next(returning(List.of(a, b)), LOW, 10);

    assertThat(page.learners()).extracting(ConfirmedLearner::userId).containsExactly(MID);
    assertThat(page.duplicatesSkipped()).isEqualTo(1);
  }

  @Test
  void a_descending_page_fails_closed() {
    List<ConfirmedLearner> descending = List.of(SyntheticLearners.learner(HIGH), SyntheticLearners.learner(LOW));

    assertThatThrownBy(() -> LearnerPager.next(returning(descending), null, 10))
        .isInstanceOf(LegacyLearnerSourceContractException.class)
        .hasMessageContaining("ascending");
  }

  @Test
  void an_entry_before_the_cursor_fails_closed() {
    assertThatThrownBy(() -> LearnerPager.next(returning(List.of(SyntheticLearners.learner(LOW))), MID, 10))
        .isInstanceOf(LegacyLearnerSourceContractException.class);
  }

  @Test
  void an_oversized_page_fails_closed() {
    List<ConfirmedLearner> three = new ArrayList<>(SyntheticLearners.learners(3));
    Collections.sort(three, (x, y) -> LearnerOrdering.compare(x.userId(), y.userId()));

    assertThatThrownBy(() -> LearnerPager.next(returning(three), null, 2))
        .isInstanceOf(LegacyLearnerSourceContractException.class)
        .hasMessageContaining("limit of 2");
  }

  /** Only repeats of the cursor itself would loop forever if we asked again — fail closed instead. */
  @Test
  void a_page_that_makes_no_forward_progress_fails_closed() {
    assertThatThrownBy(() -> LearnerPager.next(returning(List.of(SyntheticLearners.learner(MID))), MID, 10))
        .isInstanceOf(LegacyLearnerSourceContractException.class)
        .hasMessageContaining("no forward progress");
  }

  @Test
  void a_null_page_fails_closed() {
    assertThatThrownBy(() -> LearnerPager.next(returning(null), null, 10)).isInstanceOf(LegacyLearnerSourceContractException.class);
  }
}
