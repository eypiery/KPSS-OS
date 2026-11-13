package dev.kpssos.platform.app.questionbank;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.questionbank.QuestionBankProperties;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.JsonStudyContentPoolSource;
import dev.kpssos.platform.questionbank.baseline.StudyContentPoolSource;
import java.time.Clock;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the Question Bank OPERATOR baseline import (W5-N importer, wired by W5-W2;
 * WAVE5_EXECUTION_BRIEF §7 W5-8 (a)). Present only behind {@link QuestionBankBaselineImportEnabledCondition} (context
 * wired AND the explicit operator switch) — never on a normal boot.
 *
 * <p>The importer writes through the context's OWN runtime pool ({@code questionBankDataSource}, role {@code
 * kpss_question_bank_app}) and the context's own outbox store over that same pool, so the {@code
 * question_bank.question_version.published} events join the import transaction (all or nothing). Both are bound by
 * explicit {@code @Qualifier}, never by type, so the optional secure answer-key pool can never be picked up. The runtime
 * privilege guard of {@code QuestionBankModule} verifies that pool's exact boundary at startup before the runner runs.
 *
 * <p>The pool file is the checked-in {@code @kpss/study-content} export: the revision named by {@code
 * baseline/study-content-pool.current}, or the one file {@code baseline-import.resource} names. An unusable resource
 * name refuses startup before anything is read.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(QuestionBankBaselineImportEnabledCondition.class)
public class QuestionBankBaselineImportConfiguration {

  static final String PREFIX = "kpss.platform.questionbank.baseline-import.";

  private static final Pattern RESOURCE = Pattern.compile("^baseline/study-content-pool\\.[A-Za-z0-9._-]{1,48}\\.json$");

  @Bean
  public BaselineQuestionImporter questionBankBaselineQuestionImporter(
      @Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource,
      @Qualifier("questionBankOutboxStore") OutboxStore questionBankOutboxStore) {
    return new BaselineQuestionImporter(questionBankDataSource.dataSource(), questionBankOutboxStore, Clock.systemUTC());
  }

  @Bean
  public QuestionBankBaselineImportRunner questionBankBaselineImportRunner(
      @Qualifier("questionBankBaselineQuestionImporter") BaselineQuestionImporter questionBankBaselineQuestionImporter,
      QuestionBankProperties properties,
      StructuredLogger structuredLogger) {
    return new QuestionBankBaselineImportRunner(questionBankBaselineQuestionImporter, poolSource(properties.baselineImport()), structuredLogger);
  }

  static StudyContentPoolSource poolSource(QuestionBankProperties.BaselineImport settings) {
    if (!settings.hasResource()) {
      return JsonStudyContentPoolSource.current();
    }
    String resource = settings.resource().strip();
    if (!RESOURCE.matcher(resource).matches()) {
      throw new PlatformConfigurationException(
          PREFIX + "resource must name a checked-in pool file baseline/study-content-pool.<revision>.json (or be unset for the current revision)");
    }
    return JsonStudyContentPoolSource.classpath(resource);
  }
}
