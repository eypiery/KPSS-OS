package dev.kpssos.platform.app.assessment.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.MaterializationEligibilityPolicy;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.assessment.AssessmentProperties;
import dev.kpssos.platform.assessment.backfill.BackfillEligibility;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumSubject;
import dev.kpssos.platform.curriculum.CurriculumTopic;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/**
 * W9-H composition pieces without a container: the legacy id map (exact {@code legacy_*_id} match, fail closed on an
 * absent version or an ambiguous id), the Account eligibility adapter, and the settings refusals (unwired Account /
 * Curriculum, empty credential, bad run key or page size). Synthetic ids only.
 */
class AssessmentBackfillCompositionTest {

  private static final Instant WHEN = Instant.parse("2026-11-20T00:00:00Z");
  private static final UUID VERSION = BaselineTarget.KPSS_V1.curriculumVersionId();
  private static final UUID SUBJECT = UUID.fromString("5b000000-0000-4000-8000-000000000001");
  private static final UUID TOPIC = UUID.fromString("5c000000-0000-4000-8000-000000000001");
  private static final UUID LEGACY_SUBJECT = UUID.fromString("9b000000-0000-4000-8000-0000000000aa");
  private static final UUID LEGACY_TOPIC = UUID.fromString("9c000000-0000-4000-8000-0000000000aa");

  private static CurriculumVersion version(UUID legacySubject2, UUID legacyTopic2) {
    CurriculumTopic t1 = new CurriculumTopic(TOPIC, SUBJECT, LEGACY_SUBJECT, LEGACY_TOPIC, "Topic", 0);
    CurriculumTopic t2 = new CurriculumTopic(UUID.fromString("5c000000-0000-4000-8000-000000000002"), SUBJECT, LEGACY_SUBJECT, legacyTopic2, "Topic 2", 1);
    CurriculumSubject s1 = new CurriculumSubject(SUBJECT, VERSION, LEGACY_SUBJECT, "Subject", 0, List.of(t1, t2));
    CurriculumSubject s2 = new CurriculumSubject(UUID.fromString("5b000000-0000-4000-8000-000000000002"), VERSION, legacySubject2, "Subject 2", 1, List.of());
    return new CurriculumVersion(VERSION, WHEN, List.of(s1, s2));
  }

  @Test
  void the_legacy_id_map_resolves_exact_lowercase_legacy_ids_only() {
    LegacyCurriculumIdMap map = LegacyCurriculumIdMap.of(version(null, null));
    assertThat(map.curriculumVersionId()).isEqualTo(VERSION);
    assertThat(map.subjectCount()).isEqualTo(1);
    assertThat(map.topicCount()).isEqualTo(1);
    assertThat(map.curriculumSubjectId(LEGACY_SUBJECT.toString())).contains(SUBJECT);
    assertThat(map.curriculumTopicId(LEGACY_TOPIC.toString())).contains(TOPIC);
    assertThat(map.curriculumSubjectId(LEGACY_SUBJECT.toString().toUpperCase())).isEmpty();
    assertThat(map.curriculumSubjectId(" " + LEGACY_SUBJECT)).isEmpty();
    assertThat(map.curriculumSubjectId("matematik")).isEmpty();
    assertThat(map.curriculumSubjectId(null)).isEmpty();
    assertThat(map.curriculumTopicId(LEGACY_SUBJECT.toString())).isEmpty();
  }

  @Test
  void the_legacy_id_map_refuses_an_ambiguous_id_or_an_absent_version() {
    assertThatThrownBy(() -> LegacyCurriculumIdMap.of(version(LEGACY_SUBJECT, null))).hasMessageContaining("legacy subject id is claimed by two");
    assertThatThrownBy(() -> LegacyCurriculumIdMap.of(version(null, LEGACY_TOPIC))).hasMessageContaining("legacy topic id is claimed by two");
    CurriculumRegistryRepository empty = mock(CurriculumRegistryRepository.class);
    when(empty.findById(VERSION)).thenReturn(Optional.empty());
    assertThatThrownBy(() -> LegacyCurriculumIdMap.load(empty, VERSION)).hasMessageContaining("refuses to start");
    CurriculumRegistryRepository present = mock(CurriculumRegistryRepository.class);
    when(present.findById(VERSION)).thenReturn(Optional.of(version(null, null)));
    assertThat(LegacyCurriculumIdMap.load(present, VERSION).subjectCount()).isEqualTo(1);
  }

  @Test
  void the_eligibility_adapter_maps_the_two_typed_refusals_and_fails_closed_otherwise() {
    UUID active = UUID.fromString("9a000000-0000-4000-8000-000000000001");
    UUID pending = UUID.fromString("9a000000-0000-4000-8000-000000000002");
    UUID terminated = UUID.fromString("9a000000-0000-4000-8000-000000000003");
    UUID unknown = UUID.fromString("9a000000-0000-4000-8000-000000000004");
    UUID broken = UUID.fromString("9a000000-0000-4000-8000-000000000005");
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    when(repo.findByUserId(active)).thenReturn(Optional.of(new AccountStanding(active, AccountStandingState.Active, 1, WHEN, WHEN)));
    when(repo.findByUserId(pending)).thenReturn(Optional.of(new AccountStanding(pending, AccountStandingState.PendingDeletion, 2, WHEN, WHEN)));
    when(repo.findByUserId(terminated)).thenReturn(Optional.of(new AccountStanding(terminated, AccountStandingState.Terminated, 3, WHEN, WHEN)));
    when(repo.findByUserId(unknown)).thenReturn(Optional.empty());
    when(repo.findByUserId(broken)).thenThrow(new IllegalStateException("account store down"));
    AssessmentEligibilityAdapter adapter = new AssessmentEligibilityAdapter(new MaterializationEligibilityQuery(repo, MaterializationEligibilityPolicy.standard()));
    assertThat(adapter.eligibilityOf(active)).isEqualTo(BackfillEligibility.Answer.ELIGIBLE);
    assertThat(adapter.eligibilityOf(pending)).isEqualTo(BackfillEligibility.Answer.INELIGIBLE);
    assertThat(adapter.eligibilityOf(terminated)).isEqualTo(BackfillEligibility.Answer.INELIGIBLE);
    assertThat(adapter.eligibilityOf(unknown)).isEqualTo(BackfillEligibility.Answer.NOT_ESTABLISHED);
    assertThatThrownBy(() -> adapter.eligibilityOf(broken)).hasMessageContaining("account store down");
  }

  private static final String URL = "jdbc:postgresql://127.0.0.1:1/x";

  private static MockEnvironment wired() {
    return new MockEnvironment()
        .withProperty("kpss.platform.account.datasource.jdbc-url", URL)
        .withProperty("kpss.platform.curriculum.datasource.jdbc-url", URL);
  }

  private static AssessmentProperties properties(String backfillUrl, String runKey, String baseUrl, String credential, int pageSize, String callerId) {
    AssessmentProperties.Datasource runtime = new AssessmentProperties.Datasource(URL, "kpss_assessment_app", "x", "assessment", 4, 10, 30);
    AssessmentProperties.Datasource backfill = new AssessmentProperties.Datasource(backfillUrl, "kpss_assessment_backfill", "x", "assessment", 2, 10, 30);
    return new AssessmentProperties(
        runtime, null, backfill, null, new AssessmentProperties.Backfill(true, runKey), new AssessmentProperties.BaselineClient(baseUrl, pageSize, callerId, credential), null, null);
  }

  private static AssessmentProperties complete() {
    return properties(URL, "w9h-run", "http://127.0.0.1:1", "synthetic-w9h-credential", 20, "platform-assessment");
  }

  @Test
  void the_settings_take_the_t4_values_and_never_print_the_credential() {
    AssessmentBackfillSettings s = AssessmentBackfillSettings.from(complete(), wired());
    assertThat(s.callerId()).isEqualTo("platform-assessment");
    assertThat(s.pageSize()).isEqualTo(20);
    assertThat(s.runKey()).isEqualTo("w9h-run");
    assertThat(s.baseUrl()).hasToString("http://127.0.0.1:1");
    assertThat(s.toString()).doesNotContain("synthetic-w9h-credential");
    assertThat(AssessmentBackfillSettings.from(properties(URL, "r", "http://h", "c", 5, null), wired()).callerId()).isEqualTo("platform-assessment");
  }

  @Test
  void the_settings_refuse_every_missing_prerequisite() {
    refuses(complete(), wired().withProperty("kpss.platform.account.datasource.jdbc-url", ""), "kpss.platform.account.datasource.jdbc-url");
    refuses(complete(), new MockEnvironment().withProperty("kpss.platform.account.datasource.jdbc-url", URL), "kpss.platform.curriculum.datasource.jdbc-url");
    refuses(properties(null, "w9h-run", "http://h", "c", 20, "platform-assessment"), wired(), "backfill-datasource.jdbc-url");
    refuses(properties(URL, "", "http://h", "c", 20, "platform-assessment"), wired(), "backfill.run-key");
    refuses(properties(URL, null, "http://h", "c", 20, "platform-assessment"), wired(), "backfill.run-key");
    refuses(properties(URL, "x".repeat(201), "http://h", "c", 20, "platform-assessment"), wired(), "backfill.run-key");
    refuses(properties(URL, "r", " ", "c", 20, "platform-assessment"), wired(), "baseline-client.base-url");
    refuses(properties(URL, "r", "http://h", "", 20, "platform-assessment"), wired(), "KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL");
    refuses(properties(URL, "r", "http://h", null, 20, "platform-assessment"), wired(), "KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL");
    refuses(properties(URL, "r", "http://h", "c", 21, "platform-assessment"), wired(), "page-size");
    refuses(properties(URL, "r", "http://h", "c", 0, "platform-assessment"), wired(), "page-size");
  }

  private static void refuses(AssessmentProperties properties, MockEnvironment env, String key) {
    assertThatThrownBy(() -> AssessmentBackfillSettings.from(properties, env))
        .isInstanceOf(PlatformConfigurationException.class)
        .hasMessageContaining(key)
        .hasMessageNotContaining("synthetic-w9h-credential");
  }

  @Test
  void the_enabled_condition_needs_the_context_the_switch_and_a_non_production_environment() {
    AssessmentBackfillEnabledCondition condition = new AssessmentBackfillEnabledCondition();
    assertThat(matches(condition, new MockEnvironment())).isFalse();
    MockEnvironment wired = new MockEnvironment().withProperty("kpss.platform.assessment.datasource.jdbc-url", "jdbc:postgresql://127.0.0.1:1/x");
    assertThat(matches(condition, wired)).isFalse();
    wired.withProperty("kpss.platform.assessment.backfill.enabled", "true");
    assertThat(matches(condition, wired)).isFalse(); // no environment = fail closed
    wired.withProperty("kpss.platform.environment", "production");
    assertThat(matches(condition, wired)).isFalse();
    wired.withProperty("kpss.platform.environment", "test");
    assertThat(matches(condition, wired)).isTrue();
    wired.withProperty("kpss.platform.assessment.backfill.enabled", "false");
    assertThat(matches(condition, wired)).isFalse();
  }

  private static boolean matches(AssessmentBackfillEnabledCondition condition, MockEnvironment env) {
    org.springframework.context.annotation.ConditionContext context = mock(org.springframework.context.annotation.ConditionContext.class);
    when(context.getEnvironment()).thenReturn(env);
    return condition.matches(context, null);
  }
}
