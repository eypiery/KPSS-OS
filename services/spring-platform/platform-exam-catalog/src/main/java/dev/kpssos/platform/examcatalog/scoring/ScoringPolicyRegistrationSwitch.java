package dev.kpssos.platform.examcatalog.scoring;

import java.util.Objects;
import org.springframework.core.env.PropertyResolver;

/**
 * The operator fence of the KPSS v1 scoring-policy registration (Wave 9 W9-K; WAVE9_EXECUTION_BRIEF §4 W9-K, D-W9-1),
 * kept in the Exam Catalog module so the default-false rule is unit-tested where the module builds on its own. The
 * app's {@code ScoringPolicyRegistrationEnabledCondition} delegates here.
 *
 * <p>Registration is enabled ONLY when BOTH hold:
 *
 * <ol>
 *   <li>the Exam Catalog context is wired: {@value #JDBC_URL_KEY} is set and not blank;
 *   <li>{@value #ENABLED_KEY} resolves to {@code true}. It is read with a default of {@code false} and is not declared
 *       in {@code application.yml}; a value that is not a boolean aborts the boot (fail closed, never "on").
 * </ol>
 */
public final class ScoringPolicyRegistrationSwitch {

  public static final String ENABLED_KEY = "kpss.platform.examcatalog.scoring-policy-registration.enabled";
  public static final String JDBC_URL_KEY = "kpss.platform.examcatalog.datasource.jdbc-url";

  private ScoringPolicyRegistrationSwitch() {}

  public static boolean enabled(PropertyResolver env) {
    Objects.requireNonNull(env, "env");
    String url = env.getProperty(JDBC_URL_KEY);
    if (url == null || url.isBlank()) {
      return false;
    }
    return Boolean.TRUE.equals(env.getProperty(ENABLED_KEY, Boolean.class, Boolean.FALSE));
  }
}
