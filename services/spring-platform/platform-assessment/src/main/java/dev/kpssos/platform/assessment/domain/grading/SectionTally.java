package dev.kpssos.platform.assessment.domain.grading;

import java.math.BigDecimal;
import java.util.Objects;

/** The counts and net of one section (one QB subject wire value) of a graded attempt (W9-D; T6). */
public record SectionTally(String section, int correct, int wrong, int blank, BigDecimal net) {

  public SectionTally {
    Objects.requireNonNull(section, "section");
    Objects.requireNonNull(net, "net");
    if (correct < 0 || wrong < 0 || blank < 0) {
      throw new IllegalArgumentException("counts must not be negative");
    }
    if (correct + wrong + blank < 1) {
      throw new IllegalArgumentException("a section holds at least one question");
    }
  }

  /** The number of questions in the section. */
  public int questionCount() {
    return correct + wrong + blank;
  }
}
