package dev.kpssos.platform.knowledgeengine.domain;

/**
 * The four-eyes rule of Core's {@code DrizzleReviewService.submitOutcome} (Content Spec §17.3,
 * Review §6.1), evaluated over the RECORDED author of the reviewed version ({@code
 * block_version.created_by}). Only block versions carry an author; for any other content, an
 * invalid reference, a blank block id, a missing version, a lookup failure or a historic NULL
 * author the rule cannot be proven and the outcome is {@code author_unknown} — fail-closed, but
 * never confused with {@code reviewer_is_author}.
 */
public final class FourEyes {

  private FourEyes() {}

  /** The decision; {@link #ACCEPTED} means the review verdict may be recorded. */
  public enum Decision {
    ACCEPTED("accepted"),
    AUTHOR_UNKNOWN("author_unknown"),
    REVIEWER_IS_AUTHOR("reviewer_is_author");

    private final String wire;

    Decision(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }
  }

  /**
   * @param contentRef the reviewed content ({@code "<table>:<uuid>"})
   * @param recordedAuthorId {@code created_by} of the exact reviewed version, or {@code null} when
   *     not recorded / not found / not looked up
   * @param reviewerId the acting reviewer
   */
  public static Decision decide(String contentRef, String recordedAuthorId, String reviewerId) {
    String authorId;
    try {
      ContentRef ref = ContentRef.parse(contentRef);
      if (!ref.isBlock()) {
        authorId = null;
      } else {
        ref.requireBlockId();
        authorId = recordedAuthorId;
      }
    } catch (IllegalArgumentException invalid) {
      authorId = null;
    }
    if (authorId == null) return Decision.AUTHOR_UNKNOWN;
    if (authorId.equals(reviewerId)) return Decision.REVIEWER_IS_AUTHOR;
    return Decision.ACCEPTED;
  }
}
