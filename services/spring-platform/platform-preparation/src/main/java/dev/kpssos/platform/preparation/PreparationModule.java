package dev.kpssos.platform.preparation;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import java.time.Clock;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * The Preparation bounded context (MIGRATION_ROADMAP §M13.4 / §M13.5, Wave 3 W3-D).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular
 * monolith — not a separate deployable. Wired only when {@code
 * kpss.platform.preparation.datasource.jdbc-url} is present; a deployment without it is
 * unaffected — no bean, no readiness check.
 *
 * <p>Its datastore is a {@link ContextBoundDataSource}: it authenticates as the context's OWN
 * non-privileged role and pins {@code search_path} to its OWN {@code preparation} schema. It NEVER
 * injects the foundation {@code RuntimeDatabase} or a sibling context's datasource, and holds NO
 * grant on a sibling schema. The pinned ExamVersion / CurriculumVersion ids are plain values, never
 * a repository call.
 *
 * <p>W3-D scope: schema/datastore ownership; many-Preparations-per-user persistence; the selected
 * pointer; the deterministic restartable LOCAL baseline migration; the user -> selected
 * preparation_id compatibility seam; local reconciliation; and {@code PreparationCreated}
 * publication through the existing transactional-outbox convention. NON-AUTHORITATIVE: no
 * production cutover, no HTTP route, no Learning-owned data, no provider connection. There is no
 * {@code LegacyLearnerSource} bean on purpose — the only real one would read a provider database;
 * the caller of {@link BaselineMigrationService} supplies the source.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.preparation.datasource", name = "jdbc-url")
@EnableConfigurationProperties(PreparationProperties.class)
public class PreparationModule {

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource preparationDataSource(PreparationProperties properties) {
    PreparationProperties.Datasource ds = properties.datasource();
    String schema = PreparationSchema.requireCanonical(ds.schema());
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "preparation",
            ds.jdbcUrl(),
            schema,
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean
  public PreparationRuntimePrivilegeGuard preparationRuntimePrivilegeGuard(
      ContextBoundDataSource preparationDataSource, StructuredLogger structuredLogger) {
    return new PreparationRuntimePrivilegeGuard(preparationDataSource, structuredLogger);
  }

  /** This context's OWN outbox store (§M28 "a future bounded context owns its OWN outbox"). */
  @Bean
  public OutboxStore preparationOutboxStore(ContextBoundDataSource preparationDataSource, ObjectMapper objectMapper) {
    return new OutboxStore(preparationDataSource.jdbc(), objectMapper);
  }

  @Bean
  public PreparationRepository preparationRepository(ContextBoundDataSource preparationDataSource, OutboxStore preparationOutboxStore) {
    return new PostgresPreparationRepository(preparationDataSource.dataSource(), preparationOutboxStore);
  }

  @Bean
  @ConditionalOnMissingBean(Clock.class)
  public Clock preparationClock() {
    return Clock.systemUTC();
  }

  /** The accepted KPSS baseline pins — an explicit neutral configuration artifact (see {@link BaselineTarget}). */
  @Bean
  @ConditionalOnMissingBean(BaselineTarget.class)
  public BaselineTarget preparationBaselineTarget() {
    return BaselineTarget.KPSS_V1;
  }

  /** Fail-closed default: only the accepted baseline pair is pinnable, until a real cross-context validator exists. */
  @Bean
  @ConditionalOnMissingBean(PinnedVersionValidator.class)
  public PinnedVersionValidator pinnedVersionValidator(BaselineTarget preparationBaselineTarget) {
    return PinnedVersionValidator.forBaseline(preparationBaselineTarget);
  }

  @Bean
  public PreparationService preparationService(PreparationRepository preparationRepository, PinnedVersionValidator pinnedVersionValidator, Clock clock) {
    return new PreparationService(preparationRepository, pinnedVersionValidator, clock);
  }

  @Bean
  public BaselineMigrationService baselineMigrationService(
      PreparationRepository preparationRepository, BaselineTarget preparationBaselineTarget, Clock clock) {
    return new BaselineMigrationService(preparationRepository, preparationBaselineTarget, clock);
  }

  @Bean
  public PreparationCompatibilityAdapter preparationCompatibilityAdapter(PreparationRepository preparationRepository) {
    return new PreparationCompatibilityAdapter(preparationRepository);
  }

  /**
   * The W4-C owner query {@code preparation.getMigratedBaselinePreparation}: the persisted migrated baseline, validated.
   * Domain logic only — there is NO controller here (the module's no-controller rule is unchanged); the thin internal GET
   * adapter lives in {@code platform-app}. The integrity hook logs the bounded reason code only, never an identifier.
   */
  @Bean
  public MigratedBaselinePreparationQuery migratedBaselinePreparationQuery(
      PreparationRepository preparationRepository, BaselineTarget preparationBaselineTarget, StructuredLogger structuredLogger) {
    return new MigratedBaselinePreparationQuery(
        preparationRepository,
        preparationBaselineTarget,
        reason ->
            structuredLogger.error(
                "preparation.migrated_baseline.integrity_violation",
                "migrated baseline Preparation records are inconsistent",
                null,
                Map.of("reason", reason.name())));
  }

  /**
   * The W3-F {@code preparation.getSelectedPreparation} query over the compatibility adapter (Wave 3 gap S3). Domain
   * mapping only — the thin internal GET transport lives in {@code platform-app}; the selected pointer stays UI
   * convenience routing state, never authorization.
   */
  @Bean
  public SelectedPreparationQuery selectedPreparationQuery(PreparationCompatibilityAdapter preparationCompatibilityAdapter) {
    return new SelectedPreparationQuery(preparationCompatibilityAdapter);
  }

  @Bean
  public PreparationReconciliationService preparationReconciliationService(
      PreparationRepository preparationRepository, PreparationCompatibilityAdapter adapter, BaselineTarget preparationBaselineTarget) {
    return new PreparationReconciliationService(preparationRepository, adapter, adapter, preparationBaselineTarget);
  }

  @Bean
  public PreparationPersistenceProbe preparationPersistenceProbe(
      ContextBoundDataSource preparationDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new PreparationPersistenceProbe(preparationDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public PreparationReadinessCheck preparationReadinessCheck(PreparationPersistenceProbe probe) {
    return new PreparationReadinessCheck(probe);
  }

  /** Reuses the EXISTING {@link OutboxRelay} class — no second event backbone is built (§M28). */
  @Bean
  @ConditionalOnBean(EventBackbone.class)
  public OutboxRelay preparationOutboxRelay(
      OutboxStore preparationOutboxStore,
      EventBackbone eventBackbone,
      ContextBoundDataSource preparationDataSource,
      FoundationProperties properties) {
    return new OutboxRelay(
        preparationOutboxStore, eventBackbone, new DataSourceTransactionManager(preparationDataSource.dataSource()), properties.outbox());
  }
}
