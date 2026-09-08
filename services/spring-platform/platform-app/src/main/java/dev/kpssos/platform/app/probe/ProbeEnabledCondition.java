package dev.kpssos.platform.app.probe;

import dev.kpssos.platform.foundation.NonProductionEnvironments;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The non-production probe fence (§M9.6 R4 — M96-PROBE-PRODUCTION-FENCE).
 *
 * <p>{@link AuthProbeController} is instantiated ONLY when BOTH hold:
 *
 * <ol>
 *   <li>{@code kpss.platform.probe.auth-probe-enabled = true}, AND
 *   <li>{@code kpss.platform.environment} is on the strict non-production
 *       {@link NonProductionEnvironments allowlist}.
 * </ol>
 *
 * <p>It is an ALLOWLIST, not a {@code != "production"} check: an unknown, misspelled or
 * blank environment fails closed, so a probe route can never be exposed by a typo or a
 * forgotten {@code KPSS_PLATFORM_ENV}. In {@code production} the controller class is not
 * even a bean — the production artifact discloses no probe surface.
 */
public class ProbeEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    boolean flag = env.getProperty("kpss.platform.probe.auth-probe-enabled", Boolean.class, Boolean.FALSE);
    if (!flag) {
      return false;
    }
    String environment = env.getProperty("kpss.platform.environment", "");
    return NonProductionEnvironments.isAllowed(environment);
  }
}
