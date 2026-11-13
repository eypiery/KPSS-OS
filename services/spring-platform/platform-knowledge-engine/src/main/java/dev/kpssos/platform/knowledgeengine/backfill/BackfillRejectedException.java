package dev.kpssos.platform.knowledgeengine.backfill;

import java.util.List;

/**
 * The backfill stopped FAIL CLOSED: the commit unit holding these rows was rolled back, the checkpoint still points at
 * the last committed unit, and nothing of the refused unit is visible. Fix the cause (or the snapshot) and re-run: the
 * run resumes from the checkpoint.
 */
public final class BackfillRejectedException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final transient List<BackfillRejection> rejections;

  public BackfillRejectedException(List<BackfillRejection> rejections) {
    super(summary(rejections));
    this.rejections = List.copyOf(rejections);
  }

  /** Every refused row or artifact of the unit, in input order. */
  public List<BackfillRejection> rejections() {
    return rejections;
  }

  private static String summary(List<BackfillRejection> rejections) {
    if (rejections == null || rejections.isEmpty()) {
      throw new IllegalArgumentException("a rejection report needs at least one rejection");
    }
    BackfillRejection first = rejections.get(0);
    return "Knowledge Engine backfill refused "
        + rejections.size()
        + " row(s) fail closed; first: "
        + first.unit()
        + " "
        + (first.rowKey() == null ? "" : first.rowKey() + " ")
        + first.reason()
        + (first.detail() == null ? "" : " (" + first.detail() + ")");
  }
}
