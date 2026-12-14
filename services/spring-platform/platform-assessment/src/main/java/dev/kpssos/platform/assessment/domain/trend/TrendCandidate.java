package dev.kpssos.platform.assessment.domain.trend;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * One subject result of one stored historical exam, as the trend rule reads it (W9-D): the exam id, its legacy {@code
 * type}, {@code date} and {@code createdAt}, the subject id and the recorded net. The trend rule itself filters the type.
 */
public record TrendCandidate(UUID examId, String type, LocalDate date, Instant createdAt, String subjectId, BigDecimal net) {

  public TrendCandidate {
    Objects.requireNonNull(examId, "examId");
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(date, "date");
    Objects.requireNonNull(createdAt, "createdAt");
    Objects.requireNonNull(subjectId, "subjectId");
    Objects.requireNonNull(net, "net");
  }
}
