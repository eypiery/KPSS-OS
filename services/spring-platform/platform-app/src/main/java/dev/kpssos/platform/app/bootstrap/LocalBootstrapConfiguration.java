package dev.kpssos.platform.app.bootstrap;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.LegacyCurriculumSource;
import dev.kpssos.platform.curriculum.SnapshotLegacyCurriculumSource;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.KpssExamSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.preparation.BaselineMigrationService;
import dev.kpssos.platform.preparation.PreparationReconciliationService;
import java.net.URI;
import java.nio.file.Path;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;

/**
 * Wiring of the LOCAL bootstrap command (Wave 3 gaps S1 + S2) — present only behind {@link
 * LocalBootstrapEnabledCondition} (flag + strict non-production environment + all three Wave 3 contexts wired).
 */
@Configuration(proxyBeanMethods = false)
@Conditional(LocalBootstrapEnabledCondition.class)
@EnableConfigurationProperties(LocalBootstrapProperties.class)
public class LocalBootstrapConfiguration {

  @Bean
  public HttpLegacyLearnerSource localBootstrapLearnerSource(LocalBootstrapProperties properties, ObjectMapper objectMapper) {
    LocalBootstrapProperties.LearnerSource source = properties.learnerSource();
    if (source == null) {
      throw new IllegalStateException("kpss.platform.bootstrap.local.learner-source.* is required for the local bootstrap");
    }
    Map<HttpLegacyLearnerSource.Owner, URI> bases = new EnumMap<>(HttpLegacyLearnerSource.Owner.class);
    bases.put(HttpLegacyLearnerSource.Owner.PROGRESS, uri(source.progressBaseUrl(), "progress-base-url"));
    bases.put(HttpLegacyLearnerSource.Owner.PLANNER, uri(source.plannerBaseUrl(), "planner-base-url"));
    bases.put(HttpLegacyLearnerSource.Owner.ASSESSMENT, uri(source.examsBaseUrl(), "exams-base-url"));
    return new HttpLegacyLearnerSource(
        new HttpLegacyLearnerSource.Settings(bases, source.callerId(), source.credential(), source.connectTimeout(), source.requestTimeout()),
        objectMapper);
  }

  @Bean
  public LocalBootstrapCommand localBootstrapCommand(
      LocalBootstrapProperties properties,
      FoundationProperties foundation,
      ObjectMapper objectMapper,
      CurriculumRegistryRepository curriculumRegistryRepository,
      CurriculumPublicationService curriculumPublicationService,
      LegacyCurriculumSource legacyCurriculumSource,
      ExamCatalogPublicationService examCatalogPublicationService,
      KpssExamSource kpssExamSource,
      BaselineMigrationService baselineMigrationService,
      PreparationReconciliationService preparationReconciliationService,
      HttpLegacyLearnerSource localBootstrapLearnerSource) {
    String snapshotPath = properties.curriculumSnapshotPath();
    boolean fromSnapshot = snapshotPath != null && !snapshotPath.isBlank();
    LegacyCurriculumSource curriculumSource =
        fromSnapshot ? SnapshotLegacyCurriculumSource.fromFile(Path.of(snapshotPath), objectMapper) : legacyCurriculumSource;
    CurriculumPublicationService publication =
        fromSnapshot ? new CurriculumPublicationService(curriculumRegistryRepository, curriculumSource) : curriculumPublicationService;
    return new LocalBootstrapCommand(
        foundation.environment(),
        fromSnapshot ? "core-snapshot" : "canonical-json",
        publication,
        curriculumSource,
        examCatalogPublicationService,
        kpssExamSource,
        baselineMigrationService,
        preparationReconciliationService,
        localBootstrapLearnerSource,
        properties.batchSize());
  }

  @Bean
  public LocalBootstrapRunner localBootstrapRunner(
      LocalBootstrapCommand localBootstrapCommand, LocalBootstrapProperties properties, StructuredLogger structuredLogger) {
    return new LocalBootstrapRunner(localBootstrapCommand, properties.correlationId(), structuredLogger);
  }

  private static URI uri(String value, String name) {
    if (value == null || value.isBlank()) {
      throw new IllegalStateException("kpss.platform.bootstrap.local.learner-source." + name + " is required");
    }
    return URI.create(value.trim());
  }
}
