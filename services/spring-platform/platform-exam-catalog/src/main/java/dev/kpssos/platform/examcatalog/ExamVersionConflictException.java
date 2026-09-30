package dev.kpssos.platform.examcatalog;

/**
 * Thrown when a caller attempts to publish an {@code ExamVersion} id that already exists with
 * DIFFERENT content (MIGRATION_ROADMAP §M13.2 — a published version is immutable; a future exam
 * change creates a NEW version, it never mutates the published one in place).
 *
 * <p>Re-publishing the SAME id with IDENTICAL content is a safe idempotent no-op and does NOT
 * throw this exception — see {@link ExamCatalogPublicationService}.
 */
public final class ExamVersionConflictException extends RuntimeException {

  public ExamVersionConflictException(String message) {
    super(message);
  }
}
