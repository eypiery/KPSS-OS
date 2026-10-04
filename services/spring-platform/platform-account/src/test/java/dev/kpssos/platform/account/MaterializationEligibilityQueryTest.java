package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.account.MaterializationEligibilityPolicy.Verdict;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W4-G — the owner query over a stubbed {@link AccountStandingRepository}: the success answer, the typed refusals, the
 * fail-closed "not established" answer, and the guarantee that the query reads exactly one row and writes nothing.
 * Every identifier is obviously synthetic.
 */
class MaterializationEligibilityQueryTest {

  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-0000000a0001");
  private static final UUID OTHER = UUID.fromString("00000000-0000-4000-8000-0000000a0009");
  private static final Instant WHEN = Instant.parse("2026-09-30T12:00:00Z");

  private static AccountStanding standing(UUID user, AccountStandingState state, long version) {
    return new AccountStanding(user, state, version, WHEN, WHEN);
  }

  private static AccountStandingRepository repositoryReturning(UUID asked, AccountStanding row) {
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    when(repo.findByUserId(asked)).thenReturn(Optional.ofNullable(row));
    return repo;
  }

  private static MaterializationEligibilityQuery query(AccountStandingRepository repo) {
    return new MaterializationEligibilityQuery(repo, MaterializationEligibilityPolicy.standard());
  }

  private static PlatformException refusal(AccountStandingRepository repo, UUID user) {
    return org.junit.jupiter.api.Assertions.assertThrows(PlatformException.class, () -> query(repo).execute(user));
  }

  // ---- eligible -----------------------------------------------------------------------------------------------------

  @Test
  void anActiveLearnerIsEligible_withTheMinimalAnswer() {
    GetMaterializationEligibilityResponse r = query(repositoryReturning(USER, standing(USER, AccountStandingState.Active, 0))).execute(USER);

    assertThat(r.getUserId()).isEqualTo(USER.toString());
    assertThat(r.getEligible()).isTrue();
  }

  @Test
  void aSuspendedLearnerIsEligible() {
    GetMaterializationEligibilityResponse r = query(repositoryReturning(USER, standing(USER, AccountStandingState.Suspended, 3))).execute(USER);

    assertThat(r.getUserId()).isEqualTo(USER.toString());
    assertThat(r.getEligible()).isTrue();
  }

  @Test
  void theAnswerIsPerLearner() {
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    when(repo.findByUserId(USER)).thenReturn(Optional.of(standing(USER, AccountStandingState.Active, 0)));
    when(repo.findByUserId(OTHER)).thenReturn(Optional.of(standing(OTHER, AccountStandingState.PendingDeletion, 2)));

    assertThat(query(repo).execute(USER).getUserId()).isEqualTo(USER.toString());
    assertThat(refusal(repo, OTHER).code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  // ---- the two deletion states: one identical refusal ------------------------------------------------------------------

  @Test
  void pendingDeletionIsRefusedWithTheTypedConflict() {
    PlatformException e = refusal(repositoryReturning(USER, standing(USER, AccountStandingState.PendingDeletion, 4)), USER);

    assertThat(e.category()).isEqualTo(ErrorCategory.CONFLICT);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  @Test
  void terminatedIsRefusedWithTheTypedConflict() {
    PlatformException e = refusal(repositoryReturning(USER, standing(USER, AccountStandingState.Terminated, 5)), USER);

    assertThat(e.category()).isEqualTo(ErrorCategory.CONFLICT);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  @Test
  void theTwoDeletionStatesAreIndistinguishableToTheCaller() {
    PlatformException pending = refusal(repositoryReturning(USER, standing(USER, AccountStandingState.PendingDeletion, 4)), USER);
    PlatformException terminated = refusal(repositoryReturning(USER, standing(USER, AccountStandingState.Terminated, 5)), USER);

    assertThat(pending.category()).isEqualTo(terminated.category());
    assertThat(pending.code()).isEqualTo(terminated.code());
    assertThat(pending.getMessage()).isEqualTo(terminated.getMessage());
    assertThat(pending.details()).isEqualTo(terminated.details()).isEqualTo(Map.of());
  }

  @Test
  void aRefusalNeverCarriesTheStandingTheVersionOrTheLearner() {
    for (AccountStandingState state : new AccountStandingState[] {AccountStandingState.PendingDeletion, AccountStandingState.Terminated}) {
      PlatformException e = refusal(repositoryReturning(USER, standing(USER, state, 424242)), USER);
      String text = e.getMessage() + e.code() + e.details();
      assertThat(text).as(state.wireValue()).doesNotContain(USER.toString()).doesNotContain("424242").doesNotContain(state.wireValue()).doesNotContain("pending").doesNotContain("terminated").doesNotContain("deletion");
    }
  }

  // ---- not established: fail closed ----------------------------------------------------------------------------------------

  @Test
  void aLearnerWithNoStandingIsNotEstablished_neverEligible() {
    PlatformException e = refusal(repositoryReturning(USER, null), USER);

    assertThat(e.category()).isEqualTo(ErrorCategory.NOT_FOUND);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
  }

  @Test
  void notEstablishedIsADifferentFailureFromNotEligible() {
    PlatformException missing = refusal(repositoryReturning(USER, null), USER);
    PlatformException deleted = refusal(repositoryReturning(USER, standing(USER, AccountStandingState.Terminated, 1)), USER);

    assertThat(missing.code()).isNotEqualTo(deleted.code());
    assertThat(missing.category()).isNotEqualTo(deleted.category());
  }

  @Test
  void aMissingStandingIsNeverCreatedOrRepaired_theQueryReadsAndNothingElse() {
    AccountStandingRepository repo = repositoryReturning(USER, null);

    refusal(repo, USER);

    verify(repo).findByUserId(USER);
    verifyNoMoreInteractions(repo); // no bootstrapActive, no applyTransition, no transitionsFor
  }

  @Test
  void aPortAnsweringWithSomeoneElsesRowIsNeverBelieved() {
    // the repository is asked for USER but hands back OTHER's active row: not this learner's standing → not established
    PlatformException e = refusal(repositoryReturning(USER, standing(OTHER, AccountStandingState.Active, 0)), USER);

    assertThat(e.category()).isEqualTo(ErrorCategory.NOT_FOUND);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
  }

  // ---- fail closed on an unclassified standing ----------------------------------------------------------------------------

  @Test
  void aStandingThePolicyDoesNotClassifyIsRefused_neverEligibleByDefault() {
    MaterializationEligibilityPolicy onlyActive = new MaterializationEligibilityPolicy(Map.of(AccountStandingState.Active, Verdict.ELIGIBLE));
    AccountStandingRepository repo = repositoryReturning(USER, standing(USER, AccountStandingState.Suspended, 1)); // unclassified by THIS policy

    PlatformException e = org.junit.jupiter.api.Assertions.assertThrows(PlatformException.class, () -> new MaterializationEligibilityQuery(repo, onlyActive).execute(USER));

    assertThat(e.category()).isEqualTo(ErrorCategory.CONFLICT);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  // ---- reads one row, writes nothing ----------------------------------------------------------------------------------------

  @Test
  void aSuccessfulAnswerIsExactlyOneSingleRowRead() {
    AccountStandingRepository repo = repositoryReturning(USER, standing(USER, AccountStandingState.Active, 0));

    query(repo).execute(USER);

    verify(repo).findByUserId(USER);
    verifyNoMoreInteractions(repo);
  }

  @Test
  void aRefusalIsExactlyOneSingleRowRead() {
    AccountStandingRepository repo = repositoryReturning(USER, standing(USER, AccountStandingState.PendingDeletion, 1));

    refusal(repo, USER);

    verify(repo).findByUserId(USER);
    verifyNoMoreInteractions(repo);
  }

  // ---- input -----------------------------------------------------------------------------------------------------------------

  @Test
  void aMissingUserIdIsAValidationErrorAndTheStoreIsNeverTouched() {
    AccountStandingRepository repo = mock(AccountStandingRepository.class);

    assertThatThrownBy(() -> query(repo).execute(null)).isInstanceOf(ValidationException.class);

    verifyNoInteractions(repo);
  }

  @Test
  void theQueryRequiresItsCollaborators() {
    assertThatThrownBy(() -> new MaterializationEligibilityQuery(null, MaterializationEligibilityPolicy.standard())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new MaterializationEligibilityQuery(mock(AccountStandingRepository.class), null)).isInstanceOf(IllegalArgumentException.class);
  }

  // ---- the answer is exactly the contract's ---------------------------------------------------------------------------------

  @Test
  void theResponseMappingIsTheLearnerEchoAndTheSinglePositiveFact() {
    GetMaterializationEligibilityResponse r = MaterializationEligibilityQuery.toResponse(USER);

    assertThat(r.getUserId()).isEqualTo(USER.toString());
    assertThat(r.getEligible()).isTrue();
  }

  @Test
  void theFailureCodeConstantsAreTheContractsWireValues() {
    assertThat(MaterializationEligibilityQuery.MATERIALIZATION_NOT_ELIGIBLE).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    assertThat(MaterializationEligibilityQuery.MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED).isEqualTo("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
  }
}
