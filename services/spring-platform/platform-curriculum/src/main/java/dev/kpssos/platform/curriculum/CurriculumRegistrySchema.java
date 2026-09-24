package dev.kpssos.platform.curriculum;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;

/**
 * The Curriculum Registry context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA
 * + one ROLE per bounded context"), mirroring {@code AccountLifecycleSchema}'s discipline.
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration
 * property is retained only for framework compatibility (Spring binds {@code
 * kpss.platform.curriculum.datasource.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup — the domain must never be able
 * to point at {@code public}, a sibling bounded-context schema, or an attacker-controlled
 * schema.
 */
public final class CurriculumRegistrySchema {

  /** The one canonical Curriculum Registry schema (V009 {@code CREATE SCHEMA curriculum_registry}). */
  public static final String CANONICAL = "curriculum_registry";

  private CurriculumRegistrySchema() {}

  /**
   * @param configured the value bound from configuration (may be {@code null} — the default)
   * @return {@link #CANONICAL}, always
   * @throws PlatformConfigurationException if {@code configured} is present and is anything
   *     other than exactly {@link #CANONICAL}
   */
  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Curriculum Registry context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.curriculum.datasource.schema (env"
            + " KPSS_PLATFORM_CURRICULUM_DATASOURCE_SCHEMA) or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
