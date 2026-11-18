package dev.kpssos.platform.learning.domain.sr;

import java.util.Comparator;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — one legacy {@code sr_items} row for which no concept can be determined (unknown or empty {@code ref_type}, a
 * {@code konu} item without a topic, a {@code yanlis} item without a resolvable wrong answer or topic, or a topic the
 * effective mapping does not resolve to concepts). It belongs to no {@code (user, concept)} and therefore to no
 * {@link SrMergeAudit}: V019 keys {@code sr_merge_audit} by a NOT NULL {@code concept_id}. It is quarantined instead
 * (D-W7-12, T2 item 6 {@code learning_unmapped}: dataset {@code sr_item}, {@code legacy_ref} = {@link #reviewItemId},
 * {@code outcome} = {@code reason.name()}); counted, never dropped, never guessed.
 *
 * <p>{@link #refType} is the item's raw legacy value (empty and unknown values verbatim) so the domain result keeps the
 * full provenance; whether it is persisted is a store concern.
 */
public record SrMergeUnmapped(UUID userId, String reviewItemId, String refType, ContributorReason reason) {

  /** Sorted by {@code userId} text, then {@code reviewItemId} text. */
  public static final Comparator<SrMergeUnmapped> ORDER =
      Comparator.comparing((SrMergeUnmapped u) -> u.userId().toString()).thenComparing(SrMergeUnmapped::reviewItemId);

  public SrMergeUnmapped {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(reviewItemId, "reviewItemId");
    Objects.requireNonNull(refType, "refType");
    Objects.requireNonNull(reason, "reason");
    if (!reason.isUnmappedReason()) {
      throw new IllegalArgumentException("an unmapped item needs an unmapped reason, not " + reason);
    }
  }
}
