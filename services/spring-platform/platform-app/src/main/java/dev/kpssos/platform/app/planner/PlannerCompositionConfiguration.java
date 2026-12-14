package dev.kpssos.platform.app.planner;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.planner.PlannerModule;
import dev.kpssos.platform.planner.PlannerProperties;
import dev.kpssos.platform.planner.backfill.PlannerBackfill;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.net.URI;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The Planner composition root (Wave 8 W8-H; WAVE8_EXECUTION_BRIEF §2 T3 / T8 / T9 / T12, §4 W8-H). Present only when
 * the Planner, Preparation, Curriculum Registry AND Account Lifecycle contexts are all wired (their four {@code
 * datasource.jdbc-url} keys): the ports need {@code MigratedBaselinePreparationQuery}, the curriculum pool and {@code
 * MaterializationEligibilityQuery}, which those modules register only under their own keys, so without any of them this
 * configuration stays ABSENT instead of failing on a missing bean.
 *
 * <ul>
 *   <li>the cross-context PORTS, built through {@link PlannerCompositionAssembly}: {@link MigratedPreparationPlannerAdapter}
 *       (T8: {@code MigratedBaselinePreparationQuery} + {@code BaselineTarget} only; startup is REFUSED unless the target
 *       bean equals {@code BaselineTarget.KPSS_V1}), {@link AccountEligibilityPlannerAdapter} and {@link
 *       CurriculumTopicResolutionAdapter} (T9, read-only over the curriculum's own pool);
 *   <li>behind {@link PlannerBackfillEnabledCondition} (operator switch + non-production environment): the import-only
 *       pool ({@code kpss_planner_backfill}), the {@link HttpPlannerBaselineClient} (refuses an empty credential), W8-E's
 *       {@link PlannerBackfill} over W8-E's JDBC stores on that pool, the exact-boundary {@link
 *       PlannerBackfillPrivilegeGuard} and the one-shot {@link PlannerBackfillRunner}. Every required setting is checked
 *       before a pool exists (fail closed).
 * </ul>
 *
 * The shadow consumer is NEVER wired here (T12); W8-K's parity CLI assembles its own graph through {@link
 * PlannerCompositionAssembly}. NON-AUTHORITATIVE: nothing here writes legacy state or exposes a route.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(PlannerCompositionConfiguration.CompositionWired.class)
public class PlannerCompositionConfiguration {

  static final String PREFIX = "kpss.platform.planner.";

  /** The longest accepted run key (V020 {@code planner_backfill_run.run_key}). */
  static final int MAX_RUN_KEY_LENGTH = 200;

  @Bean
  public MigratedPreparationPlannerAdapter plannerMigratedPreparationAdapter(
      MigratedBaselinePreparationQuery migratedBaselinePreparationQuery, BaselineTarget preparationBaselineTarget) {
    return PlannerCompositionAssembly.preparation(migratedBaselinePreparationQuery, preparationBaselineTarget);
  }

  @Bean
  public AccountEligibilityPlannerAdapter plannerAccountEligibilityAdapter(MaterializationEligibilityQuery materializationEligibilityQuery) {
    return PlannerCompositionAssembly.eligibility(materializationEligibilityQuery);
  }

  @Bean
  public CurriculumTopicResolutionAdapter plannerTopicResolutionAdapter(
      @Qualifier("curriculumRegistryDataSource") ContextBoundDataSource curriculumRegistryDataSource, ObjectMapper objectMapper) {
    return PlannerCompositionAssembly.topicResolution(curriculumRegistryDataSource.dataSource(), objectMapper);
  }

  // ---- the operator backfill (PlannerBackfillEnabledCondition) ----------------------------------------------------

  @Bean(destroyMethod = "close")
  @Conditional(PlannerBackfillEnabledCondition.class)
  public ContextBoundDataSource plannerBackfillDataSource(PlannerProperties properties) {
    PlannerProperties.Backfill backfill = properties.backfill();
    PlannerProperties.Datasource ds = backfill.datasource();
    if (!ds.hasJdbcUrl()) {
      throw new PlatformConfigurationException(PREFIX + "backfill.datasource.jdbc-url is required when the backfill is enabled");
    }
    if (ds.username() == null || ds.username().isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "backfill.datasource.username is required when the backfill is enabled");
    }
    String runtimeRole = properties.datasource().username();
    if (runtimeRole != null && runtimeRole.equals(ds.username())) {
      throw new PlatformConfigurationException("the Planner backfill must run as its own import-only role, never as the runtime role");
    }
    requireRunKey(backfill);
    requireBaselineClient(properties.baselineClient());
    return PlannerModule.create(PlannerModule.BACKFILL_CONTEXT_NAME, ds);
  }

  @Bean
  @Conditional(PlannerBackfillEnabledCondition.class)
  public HttpPlannerBaselineClient plannerBaselineClient(PlannerProperties properties, ObjectMapper objectMapper) {
    PlannerProperties.BaselineClient client = requireBaselineClient(properties.baselineClient());
    try {
      return PlannerCompositionAssembly.baselineClient(URI.create(client.baseUrl().trim()), client.callerId(), client.credential(), client.pageSize(), objectMapper);
    } catch (IllegalArgumentException invalid) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.* is invalid: " + invalid.getMessage());
    }
  }

  @Bean
  @Conditional(PlannerBackfillEnabledCondition.class)
  public PlannerBackfill plannerBackfill(
      @Qualifier("plannerBackfillDataSource") ContextBoundDataSource plannerBackfillDataSource,
      HttpPlannerBaselineClient plannerBaselineClient,
      AccountEligibilityPlannerAdapter plannerAccountEligibilityAdapter,
      MigratedPreparationPlannerAdapter plannerMigratedPreparationAdapter,
      CurriculumTopicResolutionAdapter plannerTopicResolutionAdapter) {
    return PlannerCompositionAssembly.backfill(
        plannerBaselineClient,
        plannerAccountEligibilityAdapter,
        plannerMigratedPreparationAdapter,
        plannerTopicResolutionAdapter,
        plannerBackfillDataSource.dataSource(),
        Clock.systemUTC(),
        plannerBaselineClient.pageSize());
  }

  /** The exact-boundary gate of the import-only identity; the runner enforces it before the first read. */
  @Bean
  @Conditional(PlannerBackfillEnabledCondition.class)
  public PlannerBackfillPrivilegeGuard plannerBackfillPrivilegeGuard(
      @Qualifier("plannerBackfillDataSource") ContextBoundDataSource plannerBackfillDataSource, StructuredLogger structuredLogger) {
    return new PlannerBackfillPrivilegeGuard(plannerBackfillDataSource, structuredLogger);
  }

  @Bean
  @Conditional(PlannerBackfillEnabledCondition.class)
  public PlannerBackfillRunner plannerBackfillRunner(
      PlannerBackfillPrivilegeGuard plannerBackfillPrivilegeGuard,
      PlannerBackfill plannerBackfill,
      PlannerProperties properties,
      StructuredLogger structuredLogger) {
    return new PlannerBackfillRunner(plannerBackfillPrivilegeGuard, plannerBackfill, requireRunKey(properties.backfill()), structuredLogger);
  }

  static String requireRunKey(PlannerProperties.Backfill backfill) {
    String runKey = backfill.runKey();
    if (runKey == null || runKey.isBlank() || runKey.length() > MAX_RUN_KEY_LENGTH) {
      throw new PlatformConfigurationException(PREFIX + "backfill.run-key (1-" + MAX_RUN_KEY_LENGTH + " characters) is required when the backfill is enabled");
    }
    return runKey;
  }

  static PlannerProperties.BaselineClient requireBaselineClient(PlannerProperties.BaselineClient client) {
    if (client.baseUrl() == null || client.baseUrl().isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.base-url is required when the backfill is enabled");
    }
    if (!client.hasCredential()) {
      throw new PlatformConfigurationException(
          PREFIX + "baseline-client.credential (environment KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL) is required when the backfill is enabled");
    }
    if (!client.pageSizeInRange()) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.page-size must be 1-" + PlannerProperties.MAX_BASELINE_PAGE_SIZE);
    }
    return client;
  }

  /** True iff the Planner, Preparation, Curriculum Registry and Account Lifecycle datasources are all configured. */
  static final class CompositionWired implements Condition {

    static final String[] CONTEXTS = {"planner", "preparation", "curriculum", "account"};

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
      var env = context.getEnvironment();
      for (String c : CONTEXTS) {
        String url = env.getProperty("kpss.platform." + c + ".datasource.jdbc-url");
        if (url == null || url.isBlank()) {
          return false;
        }
      }
      return true;
    }
  }
}
