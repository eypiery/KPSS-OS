package dev.kpssos.platform.app.assessment.snapshot;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * True only when {@code kpss.platform.assessment.pinning.enabled} is exactly {@code true} (default false, declared by
 * W9-A; WAVE9_EXECUTION_BRIEF §2.1 T4). Property-only on purpose: once the operator switches pinning on, every missing
 * prerequisite (the Assessment pool, the Question Bank deriver, the backbone reader pool) REFUSES startup instead of
 * silently leaving the consumer out.
 */
public final class AssessmentPinningEnabledCondition implements Condition {

  public static final String PROPERTY = "kpss.platform.assessment.pinning.enabled";

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    return "true".equalsIgnoreCase(context.getEnvironment().getProperty(PROPERTY, "false").strip());
  }
}
