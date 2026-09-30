package dev.kpssos.platform.curriculum;

/**
 * Local reconciliation of one persisted mapping artifact (MIGRATION_ROADMAP §M13.3): its topic
 * coverage against the curriculum version, whether its id is still the identity derived from its
 * content, and — when it is the effective mapping — whether the seal counts recorded at sealing still
 * match what the artifact really contains.
 *
 * @param coverage per-disposition counts and the missing / foreign / duplicate checks
 * @param identityIntact the artifact id equals the identity derived from its version and content
 * @param effective this artifact is the sealed, effective mapping of its curriculum version
 * @param sealCountsMatch true when the artifact is not sealed (nothing to compare) or the recorded seal
 *     counts equal the actual counts
 */
public record MappingReconciliationReport(
    MappingCoverageReport coverage, boolean identityIntact, boolean effective, boolean sealCountsMatch) {

  /** Every topic has exactly one disposition, nothing is foreign or duplicated, identity and seal are intact. */
  /**
   * The artifact AGREES with its curriculum version and with its seal: exactly one disposition per topic, the
   * content still hashes to the artifact id, and — if it is sealed — the seal's recorded counts equal the
   * artifact's. This is CONSISTENCY only and says nothing about authority: a complete, intact draft is an exact
   * match too; whether the artifact is effective is {@link #effective()}.
   */
  public boolean isExactMatch() {
    return coverage.hasExactlyOneDispositionPerTopic() && identityIntact && sealCountsMatch;
  }
}
