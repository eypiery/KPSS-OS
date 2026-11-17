package dev.kpssos.platform.app.knowledgeengine;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService;
import dev.kpssos.platform.knowledgeengine.delivery.PostgresContentVersionDeliveryReader;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the Knowledge Engine content-version delivery route (WAVE6_EXECUTION_BRIEF §2 T3, §4 W6-S).
 * OFF BY DEFAULT: present only when {@value #ENABLED_PROPERTY}{@code =true} ({@code matchIfMissing = false}); the
 * controller {@link ContentVersionDeliveryController} carries the same switch, so a default boot has neither the route nor
 * any bean of it.
 *
 * <p>It adds no module edit and no pool: it takes the Knowledge Engine module's existing runtime pool {@code
 * knowledgeEngineDataSource} BY QUALIFIER and builds the read-only {@link ContentVersionDeliveryQueryService} over it.
 * Switching the route on without the Knowledge Engine context wired ({@code
 * kpss.platform.knowledgeengine.datasource.jdbc-url}) refuses startup with a message naming keys only (fail closed: the
 * operator asked for a route that cannot answer).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty(name = ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class ContentVersionDeliveryRouteConfiguration {

  /** The operator switch of the route (env {@code KPSS_PLATFORM_KNOWLEDGEENGINE_DELIVERY_ROUTE_ENABLED}); default off. */
  public static final String ENABLED_PROPERTY = "kpss.platform.knowledgeengine.delivery-route.enabled";

  @Bean
  public ContentVersionDeliveryQueryService knowledgeEngineContentVersionDeliveryQueryService(
      @Qualifier("knowledgeEngineDataSource") ObjectProvider<ContextBoundDataSource> knowledgeEngineDataSource) {
    ContextBoundDataSource runtime = knowledgeEngineDataSource.getIfAvailable();
    if (runtime == null) {
      throw new PlatformConfigurationException(
          ENABLED_PROPERTY + "=true requires the Knowledge Engine context (kpss.platform.knowledgeengine.datasource.jdbc-url)");
    }
    return new ContentVersionDeliveryQueryService(new PostgresContentVersionDeliveryReader(runtime.dataSource()));
  }
}
