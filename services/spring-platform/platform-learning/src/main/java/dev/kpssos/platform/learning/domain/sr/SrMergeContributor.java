package dev.kpssos.platform.learning.domain.sr;

import java.util.Objects;

/**
 * W7-D2 — one contributing legacy {@code sr_items} row of a concept audit: its id, its <b>raw</b> {@code ref_type}
 * (§M20.2 "explicit provenance", empty and unknown values kept verbatim), its disposition and, for
 * {@code UNREPRESENTABLE} (and only that disposition), the T22 reason.
 */
public record SrMergeContributor(
    String reviewItemId, String refType, ContributorDisposition disposition, ContributorReason reason) {

  public SrMergeContributor {
    Objects.requireNonNull(reviewItemId, "reviewItemId");
    Objects.requireNonNull(refType, "refType");
    Objects.requireNonNull(disposition, "disposition");
    boolean needsReason = disposition == ContributorDisposition.UNREPRESENTABLE;
    if (needsReason != (reason != null)) {
      throw new IllegalArgumentException("a reason is required iff the disposition is UNREPRESENTABLE");
    }
    if (reason != null && !reason.isUnrepresentableReason()) {
      throw new IllegalArgumentException("an UNREPRESENTABLE contributor needs a T22 reason, not " + reason);
    }
  }
}
