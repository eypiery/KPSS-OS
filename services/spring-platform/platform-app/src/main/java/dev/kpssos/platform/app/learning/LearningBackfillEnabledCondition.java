package dev.kpssos.platform.app.learning;

import dev.kpssos.platform.foundation.NonProductionEnvironments;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The Learning operator-backfill fence (WAVE7_EXECUTION_BRIEF §2 T12, §3.6; KE precedent). The backfill wiring — its
 * import-only pool, the JDBC stores it writes through, the service and the one-shot runner — exists ONLY when ALL hold:
 *
 * <ol>
 *   <li>the Learning context is wired ({@code kpss.platform.learning.datasource.jdbc-url} is set);
 *   <li>{@code kpss.platform.learning.backfill.enabled = true} — the explicit operator switch, default false;
 *   <li>{@code kpss.platform.environment} is on the strict non-production allowlist — an unknown, blank or misspelled
 *       value fails closed (Wave 7 is a local, non-authoritative shadow; the production backfill is {@code
 *       W7-EXT-PROD-BACKFILL}).
 * </ol>
 *
 * A normal boot, and every production boot, therefore carries no backfill bean and opens no backfill connection.
 */
public class LearningBackfillEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    String url = env.getProperty("kpss.platform.learning.datasource.jdbc-url");
    if (url == null || url.isBlank()) {
      return false;
    }
    if (!env.getProperty("kpss.platform.learning.backfill.enabled", Boolean.class, Boolean.FALSE)) {
      return false;
    }
    return NonProductionEnvironments.isAllowed(env.getProperty("kpss.platform.environment", ""));
  }
}
