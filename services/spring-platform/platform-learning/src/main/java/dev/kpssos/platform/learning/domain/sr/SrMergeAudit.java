package dev.kpssos.platform.learning.domain.sr;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * W7-D2 — the per-concept merge audit (§M20.2 "every merged concept gets an audit record naming its contributors and the
 * applied rule"; WAVE7_EXECUTION_BRIEF §2 T2 item 4 {@code sr_merge_audit} + {@code sr_merge_contributor}).
 *
 * <p>Exactly one audit exists per {@code (userId, conceptId)} that has at least one contributor; {@code conceptId} is
 * never null (V019 {@code sr_merge_audit.concept_id NOT NULL}). Items for which no concept can be determined are not
 * audit contributors but {@link SrMergeUnmapped} entries. Contributors are sorted by {@code reviewItemId} text and
 * unique. Build instances only through {@link #builder}, which enforces:
 *
 * <ul>
 *   <li>{@code ACTIVE} / {@code GRADUATED}: exactly one {@code ANCHOR} (named by {@code anchorReviewItemId});
 *   <li>{@code HISTORICAL_ONLY}: no {@code ANCHOR} or {@code FOLDED}, at least one {@code HISTORICAL};
 *   <li>{@code NO_STATE}: every contributor {@code UNREPRESENTABLE}.
 * </ul>
 */
public record SrMergeAudit(
    UUID userId,
    UUID conceptId,
    String mergePolicyId,
    SrMergeOutcome outcome,
    String anchorReviewItemId,
    List<SrMergeContributor> contributors) {

  public static final Comparator<SrMergeAudit> ORDER =
      Comparator.comparing((SrMergeAudit a) -> a.userId().toString()).thenComparing(a -> a.conceptId().toString());

  public SrMergeAudit {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(conceptId, "conceptId (an audit always names its concept; V019 concept_id NOT NULL)");
    Objects.requireNonNull(mergePolicyId, "mergePolicyId");
    Objects.requireNonNull(outcome, "outcome");
    contributors = List.copyOf(contributors);
    validate(outcome, anchorReviewItemId, contributors);
  }

  public static Builder builder(UUID userId, UUID conceptId, String mergePolicyId) {
    return new Builder(userId, conceptId, mergePolicyId);
  }

  public long count(ContributorDisposition disposition) {
    return contributors.stream().filter(c -> c.disposition() == disposition).count();
  }

  private static void validate(SrMergeOutcome outcome, String anchorId, List<SrMergeContributor> contributors) {
    if (contributors.isEmpty()) throw new IllegalArgumentException("an audit names at least one contributor");
    Set<String> seen = new HashSet<>();
    String previous = null;
    String anchor = null;
    int anchors = 0;
    for (SrMergeContributor c : contributors) {
      if (!seen.add(c.reviewItemId())) {
        throw new IllegalArgumentException("contributor named twice in one audit: " + c.reviewItemId());
      }
      if (previous != null && previous.compareTo(c.reviewItemId()) > 0) {
        throw new IllegalArgumentException("contributors must be sorted by reviewItemId");
      }
      previous = c.reviewItemId();
      if (c.disposition() == ContributorDisposition.ANCHOR) {
        anchors++;
        anchor = c.reviewItemId();
      }
      switch (outcome) {
        case HISTORICAL_ONLY -> {
          if (c.disposition() == ContributorDisposition.FOLDED) {
            throw new IllegalArgumentException("a HISTORICAL_ONLY audit has no FOLDED contributor");
          }
        }
        case NO_STATE -> {
          if (c.disposition() != ContributorDisposition.UNREPRESENTABLE) {
            throw new IllegalArgumentException("a NO_STATE audit has only UNREPRESENTABLE contributors");
          }
        }
        default -> {}
      }
    }
    boolean live = outcome == SrMergeOutcome.ACTIVE || outcome == SrMergeOutcome.GRADUATED;
    if (live ? anchors != 1 : anchors != 0) {
      throw new IllegalArgumentException(outcome + " audit with " + anchors + " anchors");
    }
    if (!Objects.equals(anchor, anchorId)) {
      throw new IllegalArgumentException("anchorReviewItemId must name the ANCHOR contributor");
    }
    if (outcome == SrMergeOutcome.HISTORICAL_ONLY
        && contributors.stream().noneMatch(c -> c.disposition() == ContributorDisposition.HISTORICAL)) {
      throw new IllegalArgumentException("a HISTORICAL_ONLY audit names at least one HISTORICAL contributor");
    }
  }

  /** Collects contributors in any order and builds a sorted, validated audit. */
  public static final class Builder {
    private final UUID userId;
    private final UUID conceptId;
    private final String mergePolicyId;
    private final List<SrMergeContributor> contributors = new ArrayList<>();
    private SrMergeOutcome outcome;

    private Builder(UUID userId, UUID conceptId, String mergePolicyId) {
      this.userId = Objects.requireNonNull(userId, "userId");
      this.conceptId = Objects.requireNonNull(conceptId, "conceptId");
      this.mergePolicyId = Objects.requireNonNull(mergePolicyId, "mergePolicyId");
    }

    public Builder outcome(SrMergeOutcome value) {
      this.outcome = Objects.requireNonNull(value, "outcome");
      return this;
    }

    public Builder contributor(LegacySrItem item, ContributorDisposition disposition, ContributorReason reason) {
      return contributor(new SrMergeContributor(item.reviewItemId(), item.refType(), disposition, reason));
    }

    public Builder contributor(SrMergeContributor contributor) {
      contributors.add(Objects.requireNonNull(contributor, "contributor"));
      return this;
    }

    public SrMergeAudit build() {
      if (outcome == null) throw new IllegalStateException("outcome not set");
      List<SrMergeContributor> sorted = new ArrayList<>(contributors);
      sorted.sort(Comparator.comparing(SrMergeContributor::reviewItemId));
      String anchor =
          sorted.stream()
              .filter(c -> c.disposition() == ContributorDisposition.ANCHOR)
              .map(SrMergeContributor::reviewItemId)
              .findFirst()
              .orElse(null);
      return new SrMergeAudit(userId, conceptId, mergePolicyId, outcome, anchor, sorted);
    }
  }
}
