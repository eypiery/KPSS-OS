package dev.kpssos.platform.app.planner;

import dev.kpssos.platform.foundation.NonProductionEnvironments;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The Planner operator-backfill fence (WAVE8_EXECUTION_BRIEF §2 T12, §3.6 item 1; W7-H precedent). The backfill wiring —
 * its import-only pool, the JDBC stores it writes through, the baseline client, the backfill and the one-shot runner —
 * exists ONLY when ALL hold:
 *
 * <ol>
 *   <li>the Planner context is wired ({@code kpss.platform.planner.datasource.jdbc-url} is set);
 *   <li>{@code kpss.platform.planner.backfill.enabled = true} — the explicit operator switch, default false;
 *   <li>{@code kpss.platform.environment} is on the strict non-production allowlist — an unknown, blank or misspelled value
 *       fails closed (DEV_READY(8) is local and non-authoritative; the production backfill is {@code
 *       W8-EXT-PROD-BACKFILL}).
 * </ol>
 *
 * The fourth gate, the import-only role's exact privilege boundary, is enforced by {@link PlannerBackfillRunner} before
 * anything is read. A normal boot, and every production boot, therefore carries no backfill bean and opens no backfill
 * connection.
 */
public class PlannerBackfillEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    String url = env.getProperty("kpss.platform.planner.datasource.jdbc-url");
    if (url == null || url.isBlank()) {
      return false;
    }
    if (!env.getProperty("kpss.platform.planner.backfill.enabled", Boolean.class, Boolean.FALSE)) {
      return false;
    }
    return NonProductionEnvironments.isAllowed(env.getProperty("kpss.platform.environment", ""));
  }
}
