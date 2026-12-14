package dev.kpssos.platform.app.examcatalog;

import dev.kpssos.platform.examcatalog.scoring.ScoringPolicyRegistrationSwitch;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The operator fence of the Exam Catalog scoring-policy registration (Wave 9 W9-K; WAVE9_EXECUTION_BRIEF §4 W9-K,
 * D-W9-1). The registration runner exists ONLY when BOTH hold:
 *
 * <ol>
 *   <li>the Exam Catalog context is wired ({@code kpss.platform.examcatalog.datasource.jdbc-url} is set);
 *   <li>{@value #ENABLED_KEY} {@code = true} — the explicit operator switch. It is read with a default of {@code false}
 *       and is not declared in {@code application.yml}.
 * </ol>
 *
 * The rule itself lives in {@link ScoringPolicyRegistrationSwitch} (unit-tested in the Exam Catalog module). A normal
 * boot therefore carries no runner and registers nothing.
 */
public class ScoringPolicyRegistrationEnabledCondition implements Condition {

  static final String ENABLED_KEY = ScoringPolicyRegistrationSwitch.ENABLED_KEY;

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    return ScoringPolicyRegistrationSwitch.enabled(context.getEnvironment());
  }
}
