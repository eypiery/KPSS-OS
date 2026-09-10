package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import dev.kpssos.platform.account.init.EnumerationValidator.ContradictionPolicy;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Unit — the bounded enumeration validation. No Spring container, no database: a malformed or
 * hostile enumeration is rejected here, before the batch runner touches the datastore.
 */
class EnumerationValidatorTest {

  private final EnumerationValidator validator = new EnumerationValidator(EnumerationBounds.small());

  private EnumerationValidationException.Kind kindOf(AuthorizedIdentityEnumeration source, int pageSize) {
    return catchThrowableOfType(
            () -> validator.validate(source, pageSize, ContradictionPolicy.FAIL_CLOSED),
            EnumerationValidationException.class)
        .kind();
  }

  @Test
  void emptyEnumerationValidatesToAnEmptyView() {
    ValidatedEnumeration view =
        validator.validate(SyntheticIdentityEnumeration.eligible(0), 10, ContradictionPolicy.FAIL_CLOSED);
    assertThat(view.identities()).isEmpty();
    assertThat(view.totalCount()).isZero();
    assertThat(view.sourceViewToken()).hasSize(64);
  }

  @Test
  void pageSizeZeroFailsBeforeAnyProviderCall() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(3), 0))
        .isEqualTo(EnumerationValidationException.Kind.PAGE_SIZE_INVALID);
  }

  @Test
  void negativePageSizeFailsBeforeAnyProviderCall() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(3), -5))
        .isEqualTo(EnumerationValidationException.Kind.PAGE_SIZE_INVALID);
  }

  @Test
  void aPageSizeOverTheCeilingFailsClosed() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(3), 999_999))
        .isEqualTo(EnumerationValidationException.Kind.PAGE_SIZE_INVALID);
  }

  @Test
  void aProviderPageLargerThanRequestedFailsClosedWithNoTruncation() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(10).oversizedFirstPage(2), 1))
        .isEqualTo(EnumerationValidationException.Kind.PAGE_OVERSIZED);
  }

  @Test
  void aNonProgressingCursorFailsClosed() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(8).nonProgressingCursorAtPage(2), 2))
        .isEqualTo(EnumerationValidationException.Kind.CURSOR_NOT_PROGRESSING);
  }

  @Test
  void aCursorCycleFailsClosed() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(12).cursorCycleAtPage(3), 2))
        .isEqualTo(EnumerationValidationException.Kind.CURSOR_CYCLE);
  }

  @Test
  void anUnboundedTraversalFailsClosed() {
    EnumerationValidator tiny = new EnumerationValidator(new EnumerationBounds(100, 3, 1000, 256));
    assertThatThrownBy(
            () ->
                tiny.validate(
                    SyntheticIdentityEnumeration.eligible(2).neverTerminal(), 2, ContradictionPolicy.FAIL_CLOSED))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.TRAVERSAL_BOUND_EXCEEDED));
  }

  @Test
  void aHostileLengthCursorFailsClosed() {
    assertThat(kindOf(SyntheticIdentityEnumeration.eligible(6).hugeCursor(), 2))
        .isEqualTo(EnumerationValidationException.Kind.CURSOR_MALFORMED);
  }

  @Test
  void aMalformedSubjectFailsClosed() {
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder().addRaw("not-a-uuid", "active").build();
    assertThat(kindOf(source, 10)).isEqualTo(EnumerationValidationException.Kind.IDENTITY_MALFORMED);
  }

  @Test
  void anUnsupportedClassificationFailsClosed() {
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder().add(UUID.randomUUID(), "banned").build();
    assertThat(kindOf(source, 10)).isEqualTo(EnumerationValidationException.Kind.CLASSIFICATION_INVALID);
  }

  @Test
  void suspendedIsNotAValidEnumerationClassification() {
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder().add(UUID.randomUUID(), "suspended").build();
    assertThat(kindOf(source, 10)).isEqualTo(EnumerationValidationException.Kind.CLASSIFICATION_INVALID);
  }

  @Test
  void aPopulationBeyondTheMemoryBoundFailsClosed() {
    EnumerationValidator tiny = new EnumerationValidator(new EnumerationBounds(100, 10_000, 5, 256));
    assertThatThrownBy(
            () ->
                tiny.validate(SyntheticIdentityEnumeration.eligible(20), 4, ContradictionPolicy.FAIL_CLOSED))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.POPULATION_BOUND_EXCEEDED));
  }

  @Test
  void aDuplicateIdenticalIdentityIsCollapsedToOne() {
    UUID user = UUID.randomUUID();
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder().add(user, "active").add(user, "active").build();
    ValidatedEnumeration view = validator.validate(source, 10, ContradictionPolicy.FAIL_CLOSED);
    assertThat(view.identities()).hasSize(1);
    assertThat(view.identities().get(0).subject()).isEqualTo(user);
  }

  @Test
  void aSubjectClassifiedTwoWaysFailsClosedRegardlessOfTraversalOrder() {
    UUID user = UUID.randomUUID();
    SyntheticIdentityEnumeration activeFirst =
        SyntheticIdentityEnumeration.builder().add(user, "active").add(user, "terminated").build();
    SyntheticIdentityEnumeration terminatedFirst =
        SyntheticIdentityEnumeration.builder().add(user, "terminated").add(user, "active").build();
    assertThat(kindOf(activeFirst, 10))
        .isEqualTo(EnumerationValidationException.Kind.CONTRADICTORY_CLASSIFICATION);
    assertThat(kindOf(terminatedFirst, 10))
        .isEqualTo(EnumerationValidationException.Kind.CONTRADICTORY_CLASSIFICATION);
  }

  @Test
  void reportModeCollectsContradictionsInsteadOfThrowing() {
    UUID good = SyntheticIdentityEnumeration.deterministicUuid(1);
    UUID conflicted = SyntheticIdentityEnumeration.deterministicUuid(2);
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder()
            .add(good, "active")
            .add(conflicted, "active")
            .add(conflicted, "terminated")
            .build();
    ValidatedEnumeration view = validator.validate(source, 10, ContradictionPolicy.REPORT);
    assertThat(view.contradictorySubjects()).containsExactly(conflicted);
    assertThat(view.identities()).extracting(EnumeratedIdentity::subject).containsExactly(good);
  }

  @Test
  void theSourceViewDigestIsStableAcrossPageBoundariesButChangesWithThePopulation() {
    SyntheticIdentityEnumeration twoPages = SyntheticIdentityEnumeration.eligible(6);
    SyntheticIdentityEnumeration threePages = SyntheticIdentityEnumeration.eligible(6);
    String a = validator.validate(twoPages, 3, ContradictionPolicy.FAIL_CLOSED).sourceViewToken();
    String b = validator.validate(threePages, 2, ContradictionPolicy.FAIL_CLOSED).sourceViewToken();
    assertThat(a).isEqualTo(b);

    String changed =
        validator.validate(SyntheticIdentityEnumeration.eligible(7), 3, ContradictionPolicy.FAIL_CLOSED)
            .sourceViewToken();
    assertThat(changed).isNotEqualTo(a);
  }

  @Test
  void identitiesAreSortedByCanonicalSubjectString() {
    ValidatedEnumeration view =
        validator.validate(SyntheticIdentityEnumeration.eligible(25), 4, ContradictionPolicy.FAIL_CLOSED);
    for (int i = 1; i < view.identities().size(); i++) {
      assertThat(view.identities().get(i).subject().toString())
          .isGreaterThan(view.identities().get(i - 1).subject().toString());
    }
  }

  @Test
  void protectedClassificationsAreCountedAsExcluded() {
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder()
            .add(SyntheticIdentityEnumeration.deterministicUuid(1), "active")
            .add(SyntheticIdentityEnumeration.deterministicUuid(2), "pending_deletion")
            .add(SyntheticIdentityEnumeration.deterministicUuid(3), "terminated")
            .build();
    ValidatedEnumeration view = validator.validate(source, 10, ContradictionPolicy.FAIL_CLOSED);
    assertThat(view.totalCount()).isEqualTo(3);
    assertThat(view.eligibleCount()).isEqualTo(1);
    assertThat(view.excludedCount()).isEqualTo(2);
  }
}
