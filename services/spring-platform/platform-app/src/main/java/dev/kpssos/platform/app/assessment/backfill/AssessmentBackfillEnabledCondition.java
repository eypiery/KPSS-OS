package dev.kpssos.platform.app.assessment.backfill;

import dev.kpssos.platform.foundation.NonProductionEnvironments;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The Assessment historical-backfill fence (WAVE9_EXECUTION_BRIEF §2 T4 / T8, §3.6; the W7-H {@code
 * LearningBackfillEnabledCondition} form). The backfill wiring — the HTTP baseline client, the curriculum id map, the
 * eligibility adapter, the service and the one-shot runner — exists ONLY when ALL hold:
 *
 * <ol>
 *   <li>the Assessment context is wired ({@code kpss.platform.assessment.datasource.jdbc-url} is set);
 *   <li>{@code kpss.platform.assessment.backfill.enabled = true} — the explicit operator switch, default false;
 *   <li>{@code kpss.platform.environment} is on the strict non-production allowlist — an unknown, blank or misspelled
 *       value fails closed (the production backfill is {@code W9-EXT-PROD-HISTORICAL-BACKFILL}).
 * </ol>
 *
 * A normal boot, and every production boot, therefore carries no backfill bean and opens no backfill connection. Once the
 * switch is on, every missing prerequisite (Account or Curriculum unwired, empty credential, ...) refuses startup in
 * {@link AssessmentBackfillSettings}; it is never silently skipped.
 */
public class AssessmentBackfillEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    String url = env.getProperty(AssessmentBackfillSettings.PREFIX + "datasource.jdbc-url");
    if (url == null || url.isBlank()) {
      return false;
    }
    if (!env.getProperty(AssessmentBackfillSettings.PREFIX + "backfill.enabled", Boolean.class, Boolean.FALSE)) {
      return false;
    }
    return NonProductionEnvironments.isAllowed(env.getProperty("kpss.platform.environment", ""));
  }
}
