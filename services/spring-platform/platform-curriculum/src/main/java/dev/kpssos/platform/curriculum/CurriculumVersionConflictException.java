package dev.kpssos.platform.curriculum;

/**
 * Thrown when a caller attempts to publish a {@code CurriculumVersion} id that already exists
 * with DIFFERENT content (MIGRATION_ROADMAP §M13.2 — a published version is immutable; a future
 * curriculum change creates a NEW version, it never mutates the published one in place).
 *
 * <p>Re-publishing the SAME id with IDENTICAL content is a safe idempotent no-op and does NOT
 * throw this exception — see {@link CurriculumPublicationService}.
 */
public final class CurriculumVersionConflictException extends RuntimeException {

  public CurriculumVersionConflictException(String message) {
    super(message);
  }
}
