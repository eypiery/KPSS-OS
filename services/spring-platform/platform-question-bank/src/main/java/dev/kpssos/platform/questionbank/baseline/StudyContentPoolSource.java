package dev.kpssos.platform.questionbank.baseline;

/**
 * Port: where the W5-N baseline import gets one revision of the {@code @kpss/study-content} pool. The shipped adapter is
 * {@link JsonStudyContentPoolSource} (the checked-in export file); a test may supply a synthetic pool directly.
 */
@FunctionalInterface
public interface StudyContentPoolSource {

  /**
   * @throws StudyContentPoolFormatException when the pool is missing or malformed (fail closed)
   */
  StudyContentPool load();
}
