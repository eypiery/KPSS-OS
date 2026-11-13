package dev.kpssos.platform.app.knowledgeengine;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The operator-backfill fence (W5-W; WAVE5_EXECUTION_BRIEF §7 W3-9). The backfill wiring — its import-only DataSource,
 * the service and the one-shot runner — exists ONLY when BOTH hold:
 *
 * <ol>
 *   <li>the Knowledge Engine context is wired ({@code kpss.platform.knowledgeengine.datasource.jdbc-url} is set);
 *   <li>{@code kpss.platform.knowledgeengine.backfill.enabled = true} — the explicit operator switch, default false.
 * </ol>
 *
 * A normal boot therefore carries no backfill bean and opens no backfill connection, even when {@code
 * backfill.datasource.*} happens to be configured.
 */
public class KnowledgeEngineBackfillEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    String url = env.getProperty("kpss.platform.knowledgeengine.datasource.jdbc-url");
    if (url == null || url.isBlank()) {
      return false;
    }
    return env.getProperty("kpss.platform.knowledgeengine.backfill.enabled", Boolean.class, Boolean.FALSE);
  }
}
