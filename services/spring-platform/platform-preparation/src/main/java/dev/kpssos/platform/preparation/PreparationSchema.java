package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;

/**
 * The Preparation context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one ROLE
 * per bounded context"), mirroring {@code ExamCatalogSchema} / {@code CurriculumRegistrySchema}.
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration property
 * is retained only for framework compatibility (Spring binds {@code
 * kpss.platform.preparation.datasource.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup.
 */
public final class PreparationSchema {

  /** The one canonical Preparation schema (V011 {@code CREATE SCHEMA preparation}). */
  public static final String CANONICAL = "preparation";

  private PreparationSchema() {}

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Preparation context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.preparation.datasource.schema (env"
            + " KPSS_PLATFORM_PREPARATION_DATASOURCE_SCHEMA) or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
