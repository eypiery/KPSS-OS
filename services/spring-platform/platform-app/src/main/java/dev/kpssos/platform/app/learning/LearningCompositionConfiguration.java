package dev.kpssos.platform.app.learning;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs;
import dev.kpssos.platform.curriculum.learningmap.LearningMapAssembly;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.learning.LearningModule;
import dev.kpssos.platform.learning.LearningProperties;
import dev.kpssos.platform.learning.backfill.LearningBackfillService;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.persistence.LearningStores;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The Learning composition root (Wave 7 W7-H; WAVE7_EXECUTION_BRIEF §2 T3 / T8 / T9 / T12, §4 W7-H). Present only when
 * the Learning, Preparation, Curriculum Registry AND Account Lifecycle contexts are all wired (their four {@code
 * datasource.jdbc-url} keys): the eligibility adapter needs Account Lifecycle's {@code MaterializationEligibilityQuery},
 * which that module registers only under its own key, so without it this configuration stays ABSENT instead of failing
 * on a missing bean.
 *
 * <ul>
 *   <li>the cross-context PORTS: {@link MigratedPreparationAdapter} (T8: {@code MigratedBaselinePreparationQuery} +
 *       {@code BaselineTarget} only; startup is REFUSED unless the target bean equals {@code BaselineTarget.KPSS_V1}),
 *       {@link AccountEligibilityAdapter}, and {@link CurriculumConceptResolutionAdapter} built only through {@code
 *       LearningMapAssembly} over the curriculum's own pool, with a fresh Knowledge Engine catalog view per readiness
 *       evaluation when the KE concept catalog is wired — else readiness is {@code CATALOG_NOT_READY} and every concept
 *       answer {@code NOT_READY} (T9). A {@code synthetic} seal label is accepted only when {@code
 *       kpss.platform.environment} is exactly {@code test};
 *   <li>behind {@link LearningBackfillEnabledCondition} (operator switch + non-production environment): the import-only
 *       pool ({@code kpss_learning_backfill}), W7-E's JDBC stores over it, the {@link HttpProgressBaselineClient}
 *       (refuses an empty credential), W7-E's {@code LearningBackfillService}, the exact-boundary {@link
 *       LearningBackfillPrivilegeGuard} and the one-shot {@link LearningBackfillRunner}. Every required setting is
 *       checked before a pool exists (fail closed).
 * </ul>
 *
 * The shadow consumer is NEVER wired here (T12); W7-K's parity CLI assembles its own graph by constructor.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(LearningCompositionConfiguration.CompositionWired.class)
public class LearningCompositionConfiguration {

  static final String PREFIX = "kpss.platform.learning.";

  /** The only environment value under which a synthetic seal label is accepted (T9). */
  static final String TEST_ENVIRONMENT = "test";

  @Bean
  public MigratedPreparationAdapter learningMigratedPreparationAdapter(
      MigratedBaselinePreparationQuery migratedBaselinePreparationQuery, BaselineTarget preparationBaselineTarget) {
    if (!BaselineTarget.KPSS_V1.equals(preparationBaselineTarget)) {
      throw new PlatformConfigurationException(
          "the Learning composition attributes learners only to the KPSS v1 baseline: the BaselineTarget bean must equal BaselineTarget.KPSS_V1");
    }
    return new MigratedPreparationAdapter(migratedBaselinePreparationQuery, preparationBaselineTarget);
  }

  @Bean
  public AccountEligibilityAdapter learningAccountEligibilityAdapter(MaterializationEligibilityQuery materializationEligibilityQuery) {
    return new AccountEligibilityAdapter(materializationEligibilityQuery);
  }

  @Bean
  public CurriculumConceptResolutionAdapter learningConceptResolutionAdapter(
      @Qualifier("curriculumRegistryDataSource") ContextBoundDataSource curriculumRegistryDataSource,
      ObjectMapper objectMapper,
      ObjectProvider<KnowledgeEngineConceptCatalogs> knowledgeEngineConceptCatalogs,
      Environment environment) {
    DataSource curriculum = curriculumRegistryDataSource.dataSource();
    boolean testProfile = TEST_ENVIRONMENT.equals(environment.getProperty("kpss.platform.environment"));
    return new CurriculumConceptResolutionAdapter(
        LearningMapAssembly.legacyTopicReferenceResolver(curriculum, objectMapper),
        LearningMapAssembly.topicConceptMappingLookup(curriculum),
        LearningMapAssembly.mappingReadiness(
            curriculum,
            () -> {
              KnowledgeEngineConceptCatalogs catalogs = knowledgeEngineConceptCatalogs.getIfAvailable();
              return catalogs == null ? null : catalogs.newCatalog();
            },
            testProfile),
        LearningMapAssembly.effectiveMappingSnapshotReader(curriculum));
  }

  // ---- the operator backfill (LearningBackfillEnabledCondition) ---------------------------------------------------

  @Bean(destroyMethod = "close")
  @Conditional(LearningBackfillEnabledCondition.class)
  public ContextBoundDataSource learningBackfillDataSource(LearningProperties properties) {
    LearningProperties.Backfill backfill = properties.backfill();
    LearningProperties.Datasource ds = backfill.datasource();
    if (!ds.hasJdbcUrl()) {
      throw new PlatformConfigurationException(PREFIX + "backfill.datasource.jdbc-url is required when the backfill is enabled");
    }
    if (ds.username() == null || ds.username().isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "backfill.datasource.username is required when the backfill is enabled");
    }
    String runtimeRole = properties.datasource().username();
    if (runtimeRole != null && runtimeRole.equals(ds.username())) {
      throw new PlatformConfigurationException("the Learning backfill must run as its own import-only role, never as the runtime role");
    }
    requireRunKey(backfill);
    requireBaselineClient(properties.baselineClient());
    return LearningModule.create(LearningModule.BACKFILL_CONTEXT_NAME, ds);
  }

  @Bean
  @Conditional(LearningBackfillEnabledCondition.class)
  public HttpProgressBaselineClient learningProgressBaselineClient(LearningProperties properties, ObjectMapper objectMapper) {
    LearningProperties.BaselineClient client = requireBaselineClient(properties.baselineClient());
    HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    try {
      return new HttpProgressBaselineClient(URI.create(client.baseUrl().trim()), client.callerId(), client.credential(), client.pageSize(), http, objectMapper);
    } catch (IllegalArgumentException invalid) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.* is invalid: " + invalid.getMessage());
    }
  }

  @Bean
  @Conditional(LearningBackfillEnabledCondition.class)
  public LearningBackfillService learningBackfillService(
      @Qualifier("learningBackfillDataSource") ContextBoundDataSource learningBackfillDataSource,
      HttpProgressBaselineClient learningProgressBaselineClient,
      AccountEligibilityAdapter learningAccountEligibilityAdapter,
      MigratedPreparationAdapter learningMigratedPreparationAdapter,
      CurriculumConceptResolutionAdapter learningConceptResolutionAdapter) {
    return new LearningBackfillService(
        learningProgressBaselineClient,
        learningAccountEligibilityAdapter,
        learningMigratedPreparationAdapter,
        learningConceptResolutionAdapter,
        LearningStores.over(learningBackfillDataSource.dataSource()),
        ConceptStage.v1(),
        Clock.systemUTC(),
        learningProgressBaselineClient.pageSize());
  }

  /** The exact-boundary gate of the import-only identity; the runner enforces it before the first read. */
  @Bean
  @Conditional(LearningBackfillEnabledCondition.class)
  public LearningBackfillPrivilegeGuard learningBackfillPrivilegeGuard(
      @Qualifier("learningBackfillDataSource") ContextBoundDataSource learningBackfillDataSource, StructuredLogger structuredLogger) {
    return new LearningBackfillPrivilegeGuard(learningBackfillDataSource, structuredLogger);
  }

  @Bean
  @Conditional(LearningBackfillEnabledCondition.class)
  public LearningBackfillRunner learningBackfillRunner(
      LearningBackfillPrivilegeGuard learningBackfillPrivilegeGuard,
      LearningBackfillService learningBackfillService,
      LearningProperties properties,
      StructuredLogger structuredLogger) {
    return new LearningBackfillRunner(learningBackfillPrivilegeGuard, learningBackfillService, requireRunKey(properties.backfill()), structuredLogger);
  }

  private static String requireRunKey(LearningProperties.Backfill backfill) {
    String runKey = backfill.runKey();
    if (runKey == null || runKey.isBlank() || runKey.length() > 200) {
      throw new PlatformConfigurationException(PREFIX + "backfill.run-key (1-200 characters) is required when the backfill is enabled");
    }
    return runKey;
  }

  private static LearningProperties.BaselineClient requireBaselineClient(LearningProperties.BaselineClient client) {
    if (client.baseUrl() == null || client.baseUrl().isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.base-url is required when the backfill is enabled");
    }
    if (!client.hasCredential()) {
      throw new PlatformConfigurationException(
          PREFIX + "baseline-client.credential (environment KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL) is required when the backfill is enabled");
    }
    if (!client.pageSizeInRange()) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.page-size must be 1-" + LearningProperties.MAX_BASELINE_PAGE_SIZE);
    }
    return client;
  }

  /** True iff the Learning, Preparation, Curriculum Registry and Account Lifecycle datasources are all configured. */
  static final class CompositionWired implements Condition {

    static final String[] CONTEXTS = {"learning", "preparation", "curriculum", "account"};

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
