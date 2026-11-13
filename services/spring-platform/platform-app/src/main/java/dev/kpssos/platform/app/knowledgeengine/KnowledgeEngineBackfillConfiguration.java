package dev.kpssos.platform.app.knowledgeengine;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineBackfillPrivilegeGuard;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProperties;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineSchema;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.backfill.FileLegacyAuthoringSnapshotSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the Knowledge Engine OPERATOR backfill (W5-F service; WAVE5_EXECUTION_BRIEF §7 W3-9).
 * Present only behind {@link KnowledgeEngineBackfillEnabledCondition} (context wired AND the explicit operator switch).
 *
 * <p>The import-only DataSource is a SEPARATE {@link ContextBoundDataSource} (context {@value
 * AuthoringBackfillService#BACKFILL_CONTEXT}, role {@code kpss_knowledge_engine_backfill}, schema pinned to {@code
 * knowledge_engine}). It is never the runtime pool: the runtime beans of {@code KnowledgeEngineModule} bind theirs by
 * qualifier, and this configuration refuses a backfill identity equal to the runtime one.
 *
 * <p>The runner verifies the import-only identity against its exact V016 boundary ({@link
 * KnowledgeEngineBackfillPrivilegeGuard}, WAVE5_EXECUTION_BRIEF §7 W5-8 (b)) before it imports anything.
 *
 * <p>Every required setting is checked before a pool exists; a missing or unusable one aborts startup (fail closed)
 * instead of silently skipping the run the operator asked for.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(KnowledgeEngineBackfillEnabledCondition.class)
public class KnowledgeEngineBackfillConfiguration {

  static final String PREFIX = "kpss.platform.knowledgeengine.backfill.";

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource knowledgeEngineBackfillDataSource(KnowledgeEngineProperties properties) {
    KnowledgeEngineProperties.Backfill backfill = properties.backfill();
    KnowledgeEngineProperties.Datasource ds = backfill.datasource();
    if (!ds.hasJdbcUrl()) {
      throw new PlatformConfigurationException(PREFIX + "datasource.jdbc-url is required when the backfill is enabled");
    }
    if (ds.username() == null || ds.username().isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "datasource.username is required when the backfill is enabled");
    }
    String runtimeRole = properties.datasource().username();
    if (runtimeRole != null && runtimeRole.equals(ds.username())) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine backfill must run as its own import-only role, never as the runtime role");
    }
    requireSnapshotDirectory(backfill);
    requireRunKey(backfill);
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            AuthoringBackfillService.BACKFILL_CONTEXT,
            ds.jdbcUrl(),
            KnowledgeEngineSchema.requireCanonical(ds.schema()),
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean
  public AuthoringBackfillService knowledgeEngineAuthoringBackfillService(
      @Qualifier("knowledgeEngineBackfillDataSource") ContextBoundDataSource knowledgeEngineBackfillDataSource,
      KnowledgeEngineProperties properties,
      ObjectMapper objectMapper) {
    KnowledgeEngineProperties.Backfill backfill = properties.backfill();
    AuthoringBackfillService.Options options;
    try {
      options = new AuthoringBackfillService.Options(backfill.pageLimit(), backfill.publicationBatch());
    } catch (IllegalArgumentException invalid) {
      throw new PlatformConfigurationException(PREFIX + "page-limit must be 1-1000 and publication-batch >= 1");
    }
    return new AuthoringBackfillService(
        knowledgeEngineBackfillDataSource,
        new FileLegacyAuthoringSnapshotSource(requireSnapshotDirectory(backfill)),
        objectMapper,
        Clock.systemUTC(),
        options,
        AuthoringBackfillService.CommitHook.NONE);
  }

  /** The exact-boundary gate of the import-only identity; the runner enforces it before the first import.
   * Declared after the service so every settings check (page limit, batch) still refuses startup first. */
  @Bean
  public KnowledgeEngineBackfillPrivilegeGuard knowledgeEngineBackfillPrivilegeGuard(
      @Qualifier("knowledgeEngineBackfillDataSource") ContextBoundDataSource knowledgeEngineBackfillDataSource, StructuredLogger structuredLogger) {
    return new KnowledgeEngineBackfillPrivilegeGuard(knowledgeEngineBackfillDataSource, structuredLogger);
  }

  @Bean
  public KnowledgeEngineBackfillRunner knowledgeEngineBackfillRunner(
      @Qualifier("knowledgeEngineBackfillPrivilegeGuard") KnowledgeEngineBackfillPrivilegeGuard knowledgeEngineBackfillPrivilegeGuard,
      AuthoringBackfillService knowledgeEngineAuthoringBackfillService,
      KnowledgeEngineProperties properties,
      StructuredLogger structuredLogger) {
    return new KnowledgeEngineBackfillRunner(
        knowledgeEngineBackfillPrivilegeGuard, knowledgeEngineAuthoringBackfillService, requireRunKey(properties.backfill()), structuredLogger);
  }

  private static Path requireSnapshotDirectory(KnowledgeEngineProperties.Backfill backfill) {
    String dir = backfill.snapshotDirectory();
    if (dir == null || dir.isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "snapshot-directory is required when the backfill is enabled");
    }
    Path path = Path.of(dir);
    if (!Files.isDirectory(path)) {
      throw new PlatformConfigurationException(PREFIX + "snapshot-directory must name an existing local directory of exporter pages");
    }
    return path;
  }

  private static String requireRunKey(KnowledgeEngineProperties.Backfill backfill) {
    String runKey = backfill.runKey();
    if (runKey == null || runKey.isBlank() || runKey.length() > 200) {
      throw new PlatformConfigurationException(PREFIX + "run-key (1-200 characters) is required when the backfill is enabled");
    }
    return runKey;
  }
}
