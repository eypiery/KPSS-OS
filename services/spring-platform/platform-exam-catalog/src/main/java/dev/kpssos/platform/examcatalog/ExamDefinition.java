package dev.kpssos.platform.examcatalog;

import java.util.UUID;

/**
 * The stable exam-family identity, independent of any particular version (MIGRATION_ROADMAP
 * §M13.1: "ExamDefinition + ExamVersion per exam family; KPSS becomes one instance"). Carries no
 * mutable lifecycle field — an exam family's identity does not change; only its versions do.
 *
 * <p>Field-for-field the persistence-side mirror of the accepted W3-A neutral contract {@code
 * ExamDefinition} ({@code contracts/schema/shared/exam-catalog.v1.json}) — {@code id}, {@code
 * code}, {@code name} only. No invented lifecycle state machine.
 */
public record ExamDefinition(UUID id, String code, String name) {

  public ExamDefinition {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (code == null || !code.matches("^[a-z][a-z0-9_]*$")) {
      throw new IllegalArgumentException("code must be lowercase snake_case, starting with a-z");
    }
    if (name == null || name.isBlank()) throw new IllegalArgumentException("name is required");
  }
}
