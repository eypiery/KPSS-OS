package dev.kpssos.platform.app.assessment.transport;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptService;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Objects;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the W9-P Assessment attempt routes (WAVE9_EXECUTION_BRIEF §4 W9-P). OFF BY DEFAULT:
 * present only when {@value #ENABLED_PROPERTY}{@code =true} ({@code matchIfMissing = false}); {@link AttemptController}
 * carries the same switch, so a default boot has neither the routes nor any bean of them.
 *
 * <p>Switching the attempt routes on without the Assessment attempt engine wired (Assessment runtime + grader pools,
 * Preparation and Exam Catalog) refuses startup with a message naming configuration keys only (fail closed).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty(name = AttemptRoutesConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class AttemptRoutesConfiguration {

  /** The operator switch of the attempt routes (env {@code KPSS_PLATFORM_ASSESSMENT_ATTEMPT_ROUTES_ENABLED}); default off. */
  public static final String ENABLED_PROPERTY = "kpss.platform.assessment.attempt-routes.enabled";

  @Bean
  public AttemptWireMapper assessmentAttemptWireMapper(ObjectMapper objectMapper) {
    return new AttemptWireMapper(objectMapper);
  }

  @Bean
  public AttemptEngineGateway assessmentAttemptEngineGateway(ObjectProvider<AttemptService> attemptService) {
    AttemptService service = attemptService.getIfAvailable();
    if (service == null) {
      throw new PlatformConfigurationException(
          ENABLED_PROPERTY
              + "=true requires the Assessment attempt engine (kpss.platform.assessment.datasource.jdbc-url, "
              + "kpss.platform.assessment.grading-datasource.jdbc-url, kpss.platform.preparation.datasource.jdbc-url, "
              + "kpss.platform.examcatalog.datasource.jdbc-url)");
    }
    return new AttemptEngineGateway(service);
  }

  /** Indirection ensuring startup fails with {@link PlatformConfigurationException} if the engine is absent. */
  public record AttemptEngineGateway(AttemptService service) {
    public AttemptEngineGateway {
      Objects.requireNonNull(service, "service");
    }
  }
}
