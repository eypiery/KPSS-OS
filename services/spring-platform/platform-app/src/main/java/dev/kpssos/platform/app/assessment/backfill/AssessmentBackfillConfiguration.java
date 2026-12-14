package dev.kpssos.platform.app.assessment.backfill;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.assessment.AssessmentModule;
import dev.kpssos.platform.assessment.AssessmentProperties;
import dev.kpssos.platform.assessment.backfill.BaselineAttribution;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.assessment.backfill.JdbcHistoricalBackfillStore;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.BeanFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

/**
 * The composition of the Assessment historical backfill (W9-H; WAVE9_EXECUTION_BRIEF §2 T4 / T8 / T12, §4 W9-H). Present
 * only behind {@link AssessmentBackfillEnabledCondition} (Assessment wired + {@code backfill.enabled} + non-production
 * environment); a normal boot has none of these beans.
 *
 * <ul>
 *   <li>{@link AssessmentBackfillSettings} first: Account and Curriculum must be wired, the credential non-empty, the run
 *       key and client settings valid — otherwise startup is refused before anything is read;
 *   <li>{@link HttpHistoricalBaselineClient} (caller {@code platform-assessment});
 *   <li>{@link LegacyCurriculumIdMap} from {@code findById(BaselineTarget.KPSS_V1.curriculumVersionId())} (absent version
 *       refuses startup);
 *   <li>{@link AssessmentEligibilityAdapter} over {@code MaterializationEligibilityQuery};
 *   <li>W9-H's {@link HistoricalBackfillService} writing through the import-only pool, attributing results to {@code
 *       KPSS_V1} ({@code examVersionId}, {@code baselinePreparationId(userId)}), and the one-shot {@link
 *       AssessmentBackfillRunner}.
 * </ul>
 *
 * The import-only pool is the {@code assessment-backfill} {@link ContextBoundDataSource} that W9-A's {@link
 * AssessmentModule} provisions from {@code kpss.platform.assessment.backfill-datasource.*} together with its exact-boundary
 * privilege guard ({@code assessmentBackfillPrivilegeGuard}, an earlier-ordered startup runner, T3); it is looked up by
 * the bean name {@value #BACKFILL_DATA_SOURCE_BEAN}, and its absence refuses startup (never a fallback to another pool).
 * Cross-context types used here are exactly the T12 seams.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(AssessmentBackfillEnabledCondition.class)
public class AssessmentBackfillConfiguration {

  /** The bean name of W9-A's import-only {@code assessment-backfill} pool. */
  public static final String BACKFILL_DATA_SOURCE_BEAN = "assessmentBackfillDataSource";

  @Bean
  public AssessmentBackfillSettings assessmentBackfillSettings(AssessmentProperties assessmentProperties, Environment environment) {
    return AssessmentBackfillSettings.from(assessmentProperties, environment);
  }

  @Bean
  public HttpHistoricalBaselineClient assessmentHistoricalBaselineClient(AssessmentBackfillSettings assessmentBackfillSettings, ObjectMapper objectMapper) {
    HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    try {
      return new HttpHistoricalBaselineClient(
          assessmentBackfillSettings.baseUrl(),
          assessmentBackfillSettings.callerId(),
          assessmentBackfillSettings.credential(),
          assessmentBackfillSettings.pageSize(),
          http,
          objectMapper);
    } catch (IllegalArgumentException invalid) {
      throw new PlatformConfigurationException(AssessmentBackfillSettings.PREFIX + "baseline-client.* is invalid: " + invalid.getMessage());
    }
  }

  @Bean
  public LegacyCurriculumIdMap assessmentLegacyCurriculumIdMap(
      AssessmentBackfillSettings assessmentBackfillSettings, ObjectProvider<CurriculumRegistryRepository> curriculumRegistryRepository) {
    CurriculumRegistryRepository repository = curriculumRegistryRepository.getIfAvailable();
    if (repository == null) {
      throw new PlatformConfigurationException("the Curriculum Registry is not wired: the historical backfill refuses to start");
    }
    try {
      return LegacyCurriculumIdMap.load(repository, BaselineTarget.KPSS_V1.curriculumVersionId());
    } catch (IllegalStateException unusable) {
      throw new PlatformConfigurationException(unusable.getMessage());
    }
  }

  @Bean
  public AssessmentEligibilityAdapter assessmentBackfillEligibilityAdapter(
      AssessmentBackfillSettings assessmentBackfillSettings, ObjectProvider<MaterializationEligibilityQuery> materializationEligibilityQuery) {
    MaterializationEligibilityQuery query = materializationEligibilityQuery.getIfAvailable();
    if (query == null) {
      throw new PlatformConfigurationException("the Account Lifecycle context is not wired: the historical backfill refuses to start (§M40)");
    }
    return new AssessmentEligibilityAdapter(query);
  }

  @Bean
  public HistoricalBackfillService assessmentHistoricalBackfillService(
      AssessmentBackfillSettings assessmentBackfillSettings,
      BeanFactory beanFactory,
      HttpHistoricalBaselineClient assessmentHistoricalBaselineClient,
      AssessmentEligibilityAdapter assessmentBackfillEligibilityAdapter,
      LegacyCurriculumIdMap assessmentLegacyCurriculumIdMap) {
    if (!beanFactory.containsBean(BACKFILL_DATA_SOURCE_BEAN)) {
      throw new PlatformConfigurationException(
          "the import-only assessment-backfill pool (" + BACKFILL_DATA_SOURCE_BEAN + ") is not provisioned: the historical backfill refuses to start");
    }
    ContextBoundDataSource pool = beanFactory.getBean(BACKFILL_DATA_SOURCE_BEAN, ContextBoundDataSource.class);
    BaselineTarget target = BaselineTarget.KPSS_V1;
    return new HistoricalBackfillService(
        assessmentHistoricalBaselineClient,
        assessmentBackfillEligibilityAdapter,
        assessmentLegacyCurriculumIdMap,
        new BaselineAttribution(target.examVersionId(), target::baselinePreparationId),
        new JdbcHistoricalBackfillStore(pool.dataSource()),
        Clock.systemUTC(),
        assessmentBackfillSettings.pageSize());
  }

  @Bean
  public AssessmentBackfillRunner assessmentBackfillRunner(
      AssessmentBackfillSettings assessmentBackfillSettings, HistoricalBackfillService assessmentHistoricalBackfillService, StructuredLogger structuredLogger) {
    return new AssessmentBackfillRunner(assessmentHistoricalBackfillService, assessmentBackfillSettings.runKey(), structuredLogger);
  }
}
