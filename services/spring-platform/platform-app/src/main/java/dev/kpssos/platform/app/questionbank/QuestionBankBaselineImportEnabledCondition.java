package dev.kpssos.platform.app.questionbank;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The operator baseline-import fence (W5-W2; WAVE5_EXECUTION_BRIEF §7 W5-8 (a)), mirroring {@code
 * KnowledgeEngineBackfillEnabledCondition}. The baseline-import wiring — the importer and its one-shot runner — exists
 * ONLY when BOTH hold:
 *
 * <ol>
 *   <li>the Question Bank context is wired ({@code kpss.platform.questionbank.datasource.jdbc-url} is set);
 *   <li>{@code kpss.platform.questionbank.baseline-import.enabled = true} — the explicit operator switch, default false.
 * </ol>
 *
 * A normal boot therefore carries no importer bean and writes nothing, even when the Question Bank itself is wired.
 */
public class QuestionBankBaselineImportEnabledCondition implements Condition {

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    var env = context.getEnvironment();
    String url = env.getProperty("kpss.platform.questionbank.datasource.jdbc-url");
    if (url == null || url.isBlank()) {
      return false;
    }
    return env.getProperty("kpss.platform.questionbank.baseline-import.enabled", Boolean.class, Boolean.FALSE);
  }
}
