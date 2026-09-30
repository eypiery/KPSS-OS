package dev.kpssos.platform.examcatalog;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;

/**
 * The Exam Catalog context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one
 * ROLE per bounded context"), mirroring {@code CurriculumRegistrySchema} / {@code
 * AccountLifecycleSchema}'s discipline.
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration
 * property is retained only for framework compatibility (Spring binds {@code
 * kpss.platform.examcatalog.datasource.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup.
 */
public final class ExamCatalogSchema {

  /** The one canonical Exam Catalog schema (V010 {@code CREATE SCHEMA exam_catalog}). */
  public static final String CANONICAL = "exam_catalog";

  private ExamCatalogSchema() {}

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Exam Catalog context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.examcatalog.datasource.schema (env"
            + " KPSS_PLATFORM_EXAMCATALOG_DATASOURCE_SCHEMA) or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
