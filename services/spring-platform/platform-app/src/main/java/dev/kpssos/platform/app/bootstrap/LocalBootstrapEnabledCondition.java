package dev.kpssos.platform.app.bootstrap;

import dev.kpssos.platform.foundation.NonProductionEnvironments;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The local-bootstrap production fence, the same ALLOWLIST discipline as the probe fence (§M9.6 R4). The bootstrap
 * wiring exists ONLY when ALL hold:
 *
 * <ol>
 *   <li>{@code kpss.platform.bootstrap.local.enabled = true};
 *   <li>{@code kpss.platform.environment} is on the strict non-production allowlist — an unknown, blank or misspelled
 *       value fails closed;
 *   <li>the Curriculum Registry, Exam Catalog and Preparation contexts are all wired.
 * </ol>
 *
 * In production the configuration class is not even processed: the artifact carries no bootstrap bean.
 */
public class LocalBootstrapEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    if (!env.getProperty("kpss.platform.bootstrap.local.enabled", Boolean.class, Boolean.FALSE)) {
      return false;
    }
    if (!NonProductionEnvironments.isAllowed(env.getProperty("kpss.platform.environment", ""))) {
      return false;
    }
    for (String context3 : new String[] {"curriculum", "examcatalog", "preparation"}) {
      String url = env.getProperty("kpss.platform." + context3 + ".datasource.jdbc-url");
      if (url == null || url.isBlank()) {
        return false;
      }
    }
    return true;
  }
}
