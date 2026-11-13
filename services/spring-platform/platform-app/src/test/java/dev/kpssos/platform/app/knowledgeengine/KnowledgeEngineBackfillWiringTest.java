package dev.kpssos.platform.app.knowledgeengine;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProperties;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * W5-W: the operator backfill fence, without a database. The wiring exists only when the Knowledge Engine context is
 * wired AND {@code backfill.enabled=true}; once enabled, every missing or unsafe setting refuses startup BEFORE any pool
 * is created (the happy path, which does open the import-only pool and run, is proven against real PostgreSQL 17 by
 * {@code Wave5CompositionAppIT}).
 */
class KnowledgeEngineBackfillWiringTest {

  private static final String KE = "kpss.platform.knowledgeengine.";
  private static final String URL = "jdbc:postgresql://127.0.0.1:1/never_opened";

  @TempDir Path snapshots;

  @Configuration(proxyBeanMethods = false)
  @EnableConfigurationProperties(KnowledgeEngineProperties.class)
  static class Base {
    @Bean
    ObjectMapper objectMapper() {
      return new ObjectMapper();
    }
  }

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner().withUserConfiguration(Base.class, KnowledgeEngineBackfillConfiguration.class);

  private String[] enabled(String... extra) {
    String[] base = {
      KE + "datasource.jdbc-url=" + URL,
      KE + "datasource.username=kpss_knowledge_engine_app",
      KE + "backfill.enabled=true",
      KE + "backfill.datasource.jdbc-url=" + URL,
      KE + "backfill.datasource.username=kpss_knowledge_engine_backfill",
      KE + "backfill.snapshot-directory=" + snapshots,
      KE + "backfill.run-key=w5w-unit"
    };
    String[] all = new String[base.length + extra.length];
    System.arraycopy(base, 0, all, 0, base.length);
    System.arraycopy(extra, 0, all, base.length, extra.length);
    return all;
  }

  @Test
  void aNormalBootCarriesNoBackfillBean() {
    runner.run(ctx -> assertThat(ctx).hasNotFailed().doesNotHaveBean(ContextBoundDataSource.class).doesNotHaveBean(AuthoringBackfillService.class));
  }

  @Test
  void configuringTheBackfillDataSourceAloneWiresNothing() {
    runner
        .withPropertyValues(
            KE + "datasource.jdbc-url=" + URL,
            KE + "backfill.datasource.jdbc-url=" + URL,
            KE + "backfill.datasource.username=kpss_knowledge_engine_backfill",
            KE + "backfill.snapshot-directory=" + snapshots,
            KE + "backfill.run-key=w5w-unit")
        .run(ctx -> assertThat(ctx).hasNotFailed().doesNotHaveBean(ContextBoundDataSource.class).doesNotHaveBean(KnowledgeEngineBackfillRunner.class));
  }

  @Test
  void theSwitchAloneWiresNothingWhileTheKnowledgeEngineContextIsOff() {
    runner
        .withPropertyValues(KE + "backfill.enabled=true", KE + "backfill.datasource.jdbc-url=" + URL)
        .run(ctx -> assertThat(ctx).hasNotFailed().doesNotHaveBean(ContextBoundDataSource.class));
  }

  @Test
  void enabledWithoutABackfillDataSourceRefusesStartup() {
    runner
        .withPropertyValues(
            KE + "datasource.jdbc-url=" + URL, KE + "backfill.enabled=true", KE + "backfill.snapshot-directory=" + snapshots, KE + "backfill.run-key=k")
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("datasource.jdbc-url"));
  }

  @Test
  void theBackfillNeverRunsAsTheRuntimeRole() {
    runner
        .withPropertyValues(enabled(KE + "backfill.datasource.username=kpss_knowledge_engine_app"))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("import-only role"));
  }

  @Test
  void aMissingOrNonDirectorySnapshotRefusesStartup() throws Exception {
    runner
        .withPropertyValues(enabled(KE + "backfill.snapshot-directory="))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().hasMessageContaining("snapshot-directory is required"));
    Path file = Files.writeString(snapshots.resolve("not-a-dir.json"), "{}");
    runner
        .withPropertyValues(enabled(KE + "backfill.snapshot-directory=" + file))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().hasMessageContaining("existing local directory"));
  }

  @Test
  void aMissingOrOversizedRunKeyRefusesStartup() {
    runner
        .withPropertyValues(enabled(KE + "backfill.run-key="))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().hasMessageContaining("run-key"));
    runner
        .withPropertyValues(enabled(KE + "backfill.run-key=" + "k".repeat(201)))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().hasMessageContaining("run-key"));
  }

  @Test
  void theBackfillIsPinnedToTheCanonicalSchema() {
    runner
        .withPropertyValues(enabled(KE + "backfill.datasource.schema=public"))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().isInstanceOf(PlatformConfigurationException.class));
  }

  @Test
  void anOutOfRangePageLimitRefusesStartup() {
    runner
        .withPropertyValues(enabled(KE + "backfill.page-limit=1001"))
        .run(ctx -> assertThat(ctx).hasFailed().getFailure().rootCause().hasMessageContaining("page-limit"));
  }
}
