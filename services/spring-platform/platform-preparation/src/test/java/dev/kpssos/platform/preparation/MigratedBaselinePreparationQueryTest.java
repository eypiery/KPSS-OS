package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.contracts.generated.MigratedBaselinePreparationOrigin;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery.IntegrityReason;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery.Resolution;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineEvidence;
import dev.kpssos.platform.preparation.PreparationRepository.MapRecord;
import dev.kpssos.platform.preparation.PreparationRepository.PreparationRecord;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W4-C — the owner-side migrated-baseline query, judged over raw persisted evidence (no database). Every identifier is
 * synthetic. The zero / one / corrupt matrix against real PostgreSQL is {@code MigratedBaselinePreparationQueryIT}.
 */
class MigratedBaselinePreparationQueryTest {

  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final String BASELINE = "migration_baseline";
  private static final String USER_CREATED = "user_created";
  private static final Instant AT = Instant.parse("2026-09-30T12:00:00Z");
  private static final UUID USER = SyntheticLearners.U1;

  private static UUID baselineId(UUID user) {
    return TARGET.baselinePreparationId(user);
  }

  private static PreparationRecord baseline(UUID id, UUID user) {
    return new PreparationRecord(id, user, TARGET.examVersionId(), TARGET.curriculumVersionId(), BASELINE, AT, TARGET.migratedFrom());
  }

  private static MapRecord map(UUID user, UUID prep) {
    return new MapRecord(user, prep, BASELINE, TARGET.migratedFrom());
  }

  private static BaselineEvidence valid(UUID user) {
    UUID id = baselineId(user);
    return new BaselineEvidence(Optional.of(map(user, id)), List.of(baseline(id, user)), Optional.of(baseline(id, user)));
  }

  private static BaselineEvidence evidence(MapRecord map, List<PreparationRecord> baselines, PreparationRecord mapped) {
    return new BaselineEvidence(Optional.ofNullable(map), baselines, Optional.ofNullable(mapped));
  }

  private static final BaselineEvidence NOTHING = new BaselineEvidence(Optional.empty(), List.of(), Optional.empty());

  private final List<IntegrityReason> observed = new ArrayList<>();

  private MigratedBaselinePreparationQuery queryOver(BaselineEvidence evidence) {
    PreparationRepository repo = mock(PreparationRepository.class);
    when(repo.findBaselineEvidence(USER)).thenReturn(evidence);
    return new MigratedBaselinePreparationQuery(repo, TARGET, observed::add);
  }

  private Resolution resolve(BaselineEvidence evidence) {
    return queryOver(evidence).resolve(USER);
  }

  // ---- CASE B: exactly one valid baseline → success ---------------------------------------------------------

  @Test
  void exactlyOneValidMapAndBaselineResolvesTheExactPersistedPreparationId() {
    assertThat(resolve(valid(USER))).isEqualTo(new Resolution.Resolved(USER, baselineId(USER)));

    GetMigratedBaselinePreparationResponse response = queryOver(valid(USER)).execute(USER);
    assertThat(response.getUserId()).isEqualTo(USER.toString());
    assertThat(response.getPreparationId()).isEqualTo(baselineId(USER).toString());
    assertThat(response.getOrigin()).isEqualTo(MigratedBaselinePreparationOrigin.MigrationBaseline);
    assertThat(observed).isEmpty();
  }

  @Test
  void theAnswerIsThePERSISTEDid_notAValueTheQueryComputes() {
    // the persisted id is what is returned: a stored row whose id is not the accepted deterministic one is a VIOLATION,
    // never silently "corrected" to the deterministic value
    UUID stored = UUID.fromString("00000000-0000-4000-8000-0000000f0001");
    BaselineEvidence nonDeterministic = evidence(map(USER, stored), List.of(baseline(stored, USER)), baseline(stored, USER));
    assertThat(resolve(nonDeterministic)).isEqualTo(new Resolution.Violation(IntegrityReason.PROVENANCE_MISMATCH));
    assertThat(resolve(valid(USER))).isEqualTo(new Resolution.Resolved(USER, baselineId(USER)));
  }

  // ---- CASE A: nothing → typed not-found --------------------------------------------------------------------

  @Test
  void noMapAndNoBaselineIsAbsent_andFailsAsTypedNotFound() {
    assertThat(resolve(NOTHING)).isEqualTo(new Resolution.Absent());

    assertThatThrownBy(() -> queryOver(NOTHING).execute(USER))
        .isInstanceOfSatisfying(
            PlatformException.class,
            e -> {
              assertThat(e.category()).isEqualTo(ErrorCategory.NOT_FOUND);
              assertThat(e.code()).isEqualTo("NO_MIGRATED_BASELINE_PREPARATION");
              assertThat(e.getMessage()).doesNotContain(USER.toString()).doesNotContain(baselineId(USER).toString());
            });
    assertThat(observed).isEmpty();
  }

  @Test
  void absentNeverFallsBackToTheDeterministicIdOrAnyOtherPreparation() {
    assertThatThrownBy(() -> queryOver(NOTHING).execute(USER)).isInstanceOf(PlatformException.class);
    // the repository was asked for ONE thing — the evidence — and nothing else (no selected, no listing, no by-id)
    PreparationRepository repo = mock(PreparationRepository.class);
    when(repo.findBaselineEvidence(USER)).thenReturn(NOTHING);
    assertThatThrownBy(() -> new MigratedBaselinePreparationQuery(repo, TARGET).execute(USER)).isInstanceOf(PlatformException.class);
    verify(repo).findBaselineEvidence(USER);
    verifyNoMoreInteractions(repo);
  }

  // ---- CASE C: every contradictory state → fail closed ------------------------------------------------------

  @Test
  void aBaselineWithoutItsMapRecordIsAnIntegrityViolation_notAnOrdinaryNotFound() {
    UUID id = baselineId(USER);
    BaselineEvidence e = evidence(null, List.of(baseline(id, USER)), null);
    assertThat(resolve(e)).isEqualTo(new Resolution.Violation(IntegrityReason.BASELINE_WITHOUT_MAP));
  }

  @Test
  void aMapRecordWhoseNamedPreparationIsMissingIsAViolation() {
    BaselineEvidence e = evidence(map(USER, baselineId(USER)), List.of(), null);
    assertThat(resolve(e)).isEqualTo(new Resolution.Violation(IntegrityReason.MAP_WITHOUT_PREPARATION));
  }

  @Test
  void aMapRecordNamingAnotherOwnersPreparationIsAViolation() {
    UUID other = SyntheticLearners.U2;
    UUID id = baselineId(other);
    BaselineEvidence e = evidence(map(USER, id), List.of(), baseline(id, other));
    assertThat(resolve(e)).isEqualTo(new Resolution.Violation(IntegrityReason.MAP_TARGETS_OTHER_OWNER));
  }

  @Test
  void aMapRecordNamingANonBaselinePreparationIsAViolation() {
    UUID id = UUID.fromString("00000000-0000-4000-8000-0000000f0009");
    PreparationRecord userCreated = new PreparationRecord(id, USER, TARGET.examVersionId(), TARGET.curriculumVersionId(), USER_CREATED, null, null);
    assertThat(resolve(evidence(map(USER, id), List.of(), userCreated))).isEqualTo(new Resolution.Violation(IntegrityReason.MAP_TARGETS_NON_BASELINE));
    // …and a map row whose OWN origin is not the baseline origin
    UUID good = baselineId(USER);
    BaselineEvidence badMapOrigin = evidence(new MapRecord(USER, good, USER_CREATED, TARGET.migratedFrom()), List.of(baseline(good, USER)), baseline(good, USER));
    assertThat(resolve(badMapOrigin)).isEqualTo(new Resolution.Violation(IntegrityReason.MAP_TARGETS_NON_BASELINE));
  }

  @Test
  void moreThanOneBaselineIsAViolation_theQueryNeverPicksOne() {
    UUID mapped = baselineId(USER);
    UUID second = UUID.fromString("00000000-0000-4000-8000-0000000f0002");
    BaselineEvidence e =
        evidence(map(USER, mapped), List.of(baseline(mapped, USER), baseline(second, USER)), baseline(mapped, USER));
    assertThat(resolve(e)).isEqualTo(new Resolution.Violation(IntegrityReason.MULTIPLE_BASELINES));
    assertThatThrownBy(() -> queryOver(e).execute(USER)).isInstanceOfSatisfying(PlatformException.class, ex -> assertThat(ex.code()).isEqualTo("MIGRATION_BASELINE_INTEGRITY_VIOLATION"));
  }

  @Test
  void aMapAndABaselineThatAreNotTheSameRowIsAViolation() {
    UUID mapped = baselineId(USER);
    UUID other = UUID.fromString("00000000-0000-4000-8000-0000000f0003");
    // the map says X, the learner's only baseline row is Y
    BaselineEvidence e = evidence(map(USER, mapped), List.of(baseline(other, USER)), baseline(mapped, USER));
    assertThat(resolve(e)).isEqualTo(new Resolution.Violation(IntegrityReason.MAP_BASELINE_DISAGREE));
    // …and a map whose baseline list is unexpectedly empty
    assertThat(resolve(evidence(map(USER, mapped), List.of(), baseline(mapped, USER)))).isEqualTo(new Resolution.Violation(IntegrityReason.MAP_BASELINE_DISAGREE));
  }

  @Test
  void provenanceThatDoesNotMatchTheAcceptedBaselineDefinitionIsAViolation() {
    UUID id = baselineId(USER);
    UUID wrongPin = UUID.fromString("00000000-0000-4000-8000-0000000a0009");
    PreparationRecord wrongExam = new PreparationRecord(id, USER, wrongPin, TARGET.curriculumVersionId(), BASELINE, AT, TARGET.migratedFrom());
    PreparationRecord wrongCurriculum = new PreparationRecord(id, USER, TARGET.examVersionId(), wrongPin, BASELINE, AT, TARGET.migratedFrom());
    PreparationRecord wrongSource = new PreparationRecord(id, USER, TARGET.examVersionId(), TARGET.curriculumVersionId(), BASELINE, AT, "some-other-source");
    PreparationRecord noMigratedAt = new PreparationRecord(id, USER, TARGET.examVersionId(), TARGET.curriculumVersionId(), BASELINE, null, TARGET.migratedFrom());

    for (PreparationRecord bad : List.of(wrongExam, wrongCurriculum, wrongSource, noMigratedAt)) {
      assertThat(resolve(evidence(map(USER, id), List.of(bad), bad))).isEqualTo(new Resolution.Violation(IntegrityReason.PROVENANCE_MISMATCH));
    }
    // the compatibility record's own provenance label must match too
    MapRecord wrongMapSource = new MapRecord(USER, id, BASELINE, "some-other-source");
    assertThat(resolve(evidence(wrongMapSource, List.of(baseline(id, USER)), baseline(id, USER)))).isEqualTo(new Resolution.Violation(IntegrityReason.PROVENANCE_MISMATCH));
  }

  @Test
  void everyViolationFailsClosedAsConflict_withAFixedMessage_andReportsOnlyABoundedReason() {
    UUID id = baselineId(USER);
    BaselineEvidence e = evidence(null, List.of(baseline(id, USER)), null);
    assertThatThrownBy(() -> queryOver(e).execute(USER))
        .isInstanceOfSatisfying(
            PlatformException.class,
            ex -> {
              assertThat(ex.category()).isEqualTo(ErrorCategory.CONFLICT);
              assertThat(ex.code()).isEqualTo("MIGRATION_BASELINE_INTEGRITY_VIOLATION");
              assertThat(ex.getMessage()).doesNotContain(USER.toString()).doesNotContain(id.toString()).doesNotContainIgnoringCase("select ").doesNotContainIgnoringCase("sql");
              assertThat(ex.details()).isEmpty();
            });
    assertThat(observed).containsExactly(IntegrityReason.BASELINE_WITHOUT_MAP);
  }

  // ---- the selected pointer and every other Preparation are irrelevant -----------------------------------------

  @Test
  void theQueryReadsOnlyTheMigrationEvidence_neverTheSelectedPointerAListingOrAnArbitraryPreparation() {
    PreparationRepository repo = mock(PreparationRepository.class);
    when(repo.findBaselineEvidence(USER)).thenReturn(valid(USER));
    // a selected pointer to a DIFFERENT preparation exists — it must not matter and must not even be read
    when(repo.findSelectedPreparationId(USER)).thenReturn(Optional.of(UUID.fromString("00000000-0000-4000-8000-0000000f00b0")));

    GetMigratedBaselinePreparationResponse response = new MigratedBaselinePreparationQuery(repo, TARGET).execute(USER);

    assertThat(response.getPreparationId()).isEqualTo(baselineId(USER).toString());
    verify(repo).findBaselineEvidence(USER);
    verifyNoMoreInteractions(repo); // no findSelectedPreparation*, findByUser, findById, findMigratedPreparationId
  }

  @Test
  void aUserWhoOnlyOwnsUserCreatedPreparationsHasNoBaseline() {
    // the repository's baseline listing is restricted to origin = migration_baseline, so user-created rows never appear
    assertThat(resolve(NOTHING)).isEqualTo(new Resolution.Absent());
  }

  // ---- input and construction ---------------------------------------------------------------------------------

  @Test
  void aMissingUserIdIsAValidationError_notALookup() {
    PreparationRepository repo = mock(PreparationRepository.class);
    assertThatThrownBy(() -> new MigratedBaselinePreparationQuery(repo, TARGET).execute(null)).isInstanceOf(ValidationException.class);
    verifyNoMoreInteractions(repo);
  }

  @Test
  void theQueryRequiresItsCollaborators() {
    assertThatThrownBy(() -> new MigratedBaselinePreparationQuery(null, TARGET)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new MigratedBaselinePreparationQuery(mock(PreparationRepository.class), null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theFailureCodeConstantsAreTheContractsCodes() {
    assertThat(MigratedBaselinePreparationQuery.NO_MIGRATED_BASELINE_PREPARATION).isEqualTo("NO_MIGRATED_BASELINE_PREPARATION");
    assertThat(MigratedBaselinePreparationQuery.MIGRATION_BASELINE_INTEGRITY_VIOLATION).isEqualTo("MIGRATION_BASELINE_INTEGRITY_VIOLATION");
    assertThat(MigratedBaselinePreparationQuery.NO_MIGRATED_BASELINE_PREPARATION).isNotEqualTo(SelectedPreparationQuery.NO_SELECTED_PREPARATION);
  }

  // ---- the existing compatibility seam is untouched -----------------------------------------------------------

  @Test
  void theAcceptedMigratedPreparationLookupKeepsItsOptionalSemantics() {
    PreparationRepository repo = mock(PreparationRepository.class);
    UUID migrated = baselineId(USER);
    when(repo.findMigratedPreparationId(USER)).thenReturn(Optional.of(migrated));
    when(repo.findMigratedPreparationId(SyntheticLearners.U2)).thenReturn(Optional.empty());
    PreparationCompatibilityAdapter adapter = new PreparationCompatibilityAdapter(repo);

    assertThat(adapter.migratedPreparationId(USER)).contains(migrated);
    assertThat(adapter.migratedPreparationId(SyntheticLearners.U2)).isEmpty();
    assertThat(adapter.migratedPreparationId(null)).isEmpty();
    verify(repo).findMigratedPreparationId(USER); // the old seam still reads the map alone — it never touches the new evidence read
  }
}
