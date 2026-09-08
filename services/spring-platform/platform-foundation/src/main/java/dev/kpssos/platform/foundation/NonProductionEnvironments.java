package dev.kpssos.platform.foundation;

import java.util.Locale;
import java.util.Set;

/**
 * The strict allowlist of explicitly-non-production {@code kpss.platform.environment}
 * values (§M9.6 R4). It is an ALLOWLIST, not a {@code != "production"} check: an unknown,
 * misspelled or blank environment is treated as production (fail closed) so a probe /
 * fallback path can never be exposed by a typo.
 */
public final class NonProductionEnvironments {

  private static final Set<String> ALLOWED = Set.of("local", "test", "dev", "development");

  private NonProductionEnvironments() {}

  public static boolean isAllowed(String environment) {
    if (environment == null) {
      return false;
    }
    return ALLOWED.contains(environment.trim().toLowerCase(Locale.ROOT));
  }

  public static Set<String> allowed() {
    return ALLOWED;
  }
}
