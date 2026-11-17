package dev.kpssos.platform.app.questionbank;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.questionbank.derivation.PublishedQuestionVersionReader;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the Question Bank learner-artifact route (WAVE6_EXECUTION_BRIEF §2 T3, §4 W6-T). OFF BY
 * DEFAULT: present only when {@value #ENABLED_PROPERTY}{@code =true} ({@code matchIfMissing = false}); the controller
 * {@link LearnerQuestionArtifactController} carries the same switch, so a default boot has neither the route nor any bean
 * of it.
 *
 * <p>It adds no module edit and no pool: it takes the existing learner-safe reader bean {@code
 * questionBankPublishedQuestionVersionReader} (declared by {@link QuestionBankCompositionConfiguration} on the runtime
 * pool) BY QUALIFIER. It never takes the artifact deriver, the answer-key reader or the secure DataSource. Switching the
 * route on without the Question Bank context wired ({@code kpss.platform.questionbank.datasource.jdbc-url}) refuses
 * startup with a message naming keys only (fail closed).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty(name = LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class LearnerQuestionArtifactRouteConfiguration {

  /** The operator switch of the route (env {@code KPSS_PLATFORM_QUESTIONBANK_LEARNER_ARTIFACT_ROUTE_ENABLED}); default off. */
  public static final String ENABLED_PROPERTY = "kpss.platform.questionbank.learner-artifact-route.enabled";

  @Bean
  public PublishedLearnerArtifactReader questionBankPublishedLearnerArtifactReader(
      @Qualifier("questionBankPublishedQuestionVersionReader") ObjectProvider<PublishedQuestionVersionReader> questionBankPublishedQuestionVersionReader) {
    PublishedQuestionVersionReader versions = questionBankPublishedQuestionVersionReader.getIfAvailable();
    if (versions == null) {
      throw new PlatformConfigurationException(
          ENABLED_PROPERTY + "=true requires the Question Bank context (kpss.platform.questionbank.datasource.jdbc-url)");
    }
    return new PublishedLearnerArtifactReader(versions);
  }
}
