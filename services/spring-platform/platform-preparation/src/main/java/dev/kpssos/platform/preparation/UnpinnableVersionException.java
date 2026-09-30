package dev.kpssos.platform.preparation;

/** A Preparation tried to pin an ExamVersion / CurriculumVersion that is not a known published version. */
public final class UnpinnableVersionException extends RuntimeException {

  public UnpinnableVersionException(String message) {
    super(message);
  }
}
