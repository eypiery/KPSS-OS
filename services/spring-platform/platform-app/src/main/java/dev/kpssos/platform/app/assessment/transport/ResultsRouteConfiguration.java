package dev.kpssos.platform.app.assessment.transport;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the W9-P Assessment results route (WAVE9_EXECUTION_BRIEF §4 W9-P). OFF BY DEFAULT:
 * present only when {@value #ENABLED_PROPERTY}{@code =true} ({@code matchIfMissing = false});
 * {@link AssessmentResultsController} carries the same switch, so a default boot has neither the route nor any bean of
 * it.
 *
 * <p>Switching the route on without the Assessment context wired ({@code kpss.platform.assessment.datasource.jdbc-url})
 * refuses startup with a message naming keys only (fail closed).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty(name = ResultsRouteConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class ResultsRouteConfiguration {

  /** The operator switch of the results route (env {@code KPSS_PLATFORM_ASSESSMENT_RESULTS_ROUTE_ENABLED}); default off. */
  public static final String ENABLED_PROPERTY = "kpss.platform.assessment.results-route.enabled";

  @Bean
  public AssessmentResultsReader assessmentResultsReader(
      @Qualifier("assessmentDataSource") ObjectProvider<ContextBoundDataSource> assessmentDataSource) {
    ContextBoundDataSource runtime = assessmentDataSource.getIfAvailable();
    if (runtime == null) {
      throw new PlatformConfigurationException(
          ENABLED_PROPERTY + "=true requires the Assessment context (kpss.platform.assessment.datasource.jdbc-url)");
    }
    return new AssessmentResultsReader(runtime.dataSource());
  }
}
