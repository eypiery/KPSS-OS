package dev.kpssos.platform.learning.domain.sr;

/**
 * W7-D2 — {@code sr_merge_contributor.disposition} of a concept audit (WAVE7_EXECUTION_BRIEF §2 T2 item 4, T22).
 *
 * <p>T2 also lists {@code UNMAPPED}, but an item for which no concept can be determined has no concept audit to belong
 * to ({@code sr_merge_audit.concept_id} is NOT NULL in V019 and {@code sr_merge_contributor} references its audit), so
 * the policy reports such items as {@link SrMergeUnmapped} quarantine entries ({@code learning_unmapped}, D-W7-12), never
 * as an audit contributor; the constant is deliberately absent here.
 */
public enum ContributorDisposition {
  /** The contributor whose step and due date the merged state carries. */
  ANCHOR,
  /** A further contributor of the same live status as the anchor, folded into the one clock. */
  FOLDED,
  /** A non-{@code aktif} contributor next to a live clock, or any contributor of a {@code HISTORICAL_ONLY} state. */
  HISTORICAL,
  /** The concept is known but the item's own state is not representable (unknown status, off-ladder step, date token). */
  UNREPRESENTABLE
}
