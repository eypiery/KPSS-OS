package dev.kpssos.platform.questionbank;

import java.util.OptionalInt;
import java.util.UUID;

/**
 * The Question Bank persistence port — a THIN W5-K seam, bound to the runtime role. Every
 * implementation owns the {@code question_bank} schema exclusively: no cross-domain table, no
 * cross-domain FK, no other context's repository (§M28). Authoring and publication (W5-L) and the
 * baseline import (W5-N) build on it in later slices.
 *
 * <p>There is deliberately NO read path to {@value QuestionBankSchema#SECRET_TABLE} here: the
 * runtime role cannot SELECT it (decision T6), and this port never pretends otherwise.
 */
public interface QuestionBankRepository {

  /**
   * Row count of one V017 table — bounded operational evidence.
   *
   * @throws IllegalArgumentException if {@code table} is not one of the closed V017 tables, or is the
   *     secret table (which the runtime role may not read)
   */
  long countRows(String table);

  /** The highest {@code publish_sequence} recorded for the question, if any. */
  OptionalInt latestPublishSequence(UUID questionId);
}
