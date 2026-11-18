package dev.kpssos.platform.learning.domain.sr;

import java.util.List;
import java.util.Objects;

/**
 * W7-D2 — the output of one SR merge: at most one {@link GlobalSrStateDraft} per {@code (userId, conceptId)} (sorted by
 * {@link GlobalSrKey#ORDER}), exactly one {@link SrMergeAudit} per {@code (userId, conceptId)} with at least one
 * contributor (sorted by {@link SrMergeAudit#ORDER}; every audit has a concept), and the items for which no concept can
 * be determined as {@link SrMergeUnmapped} quarantine entries (sorted by {@link SrMergeUnmapped#ORDER}). Every input
 * item is named either by the audit of each concept it routes to, or by exactly one unmapped entry, never both.
 */
public record SrMergeResult(List<GlobalSrStateDraft> states, List<SrMergeAudit> audits, List<SrMergeUnmapped> unmapped) {

  public SrMergeResult {
    states = List.copyOf(Objects.requireNonNull(states, "states"));
    audits = List.copyOf(Objects.requireNonNull(audits, "audits"));
    unmapped = List.copyOf(Objects.requireNonNull(unmapped, "unmapped"));
  }
}
