package dev.kpssos.platform.learning.domain.evidence;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.SortedSet;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * W7-D1 — the live evidence refs of one learner and one evidence dataset, and THE completeness comparison against the
 * legacy rows used by W7-F's replay parity and W7-K's reconciliation (WAVE7_EXECUTION_BRIEF §2 T7, §4 W7-D1, Risk 23).
 *
 * <p>A ref is live iff its LATEST revision is {@code recorded} or {@code superseded} (a re-created ref counts by its
 * latest revision; a retracted-only ref is not live). The comparison is SET EQUALITY in both directions plus digest
 * equality: {@code missing} = legacy row ids with no live ref, {@code extra} = live refs with no legacy row, {@code
 * digestMismatch} = refs present on both sides with different payload digests. Equal iff all three are empty — a
 * one-directional check (live refs never compared back to legacy) could read CLEAN over nothing.
 */
public final class LiveEvidenceSet {

  private final EvidenceKind kind;
  private final SortedMap<String, String> liveDigests;

  private LiveEvidenceSet(EvidenceKind kind, SortedMap<String, String> liveDigests) {
    this.kind = kind;
    this.liveDigests = Collections.unmodifiableSortedMap(liveDigests);
  }

  /**
   * The live set of {@code kind} from stored revisions: any subset that includes each ref's latest revision (full chains,
   * or only the latest revision per ref). Two different revisions with one {@code (source_ref, source_revision)} are
   * rejected.
   */
  public static LiveEvidenceSet of(EvidenceKind kind, Collection<EvidenceRevision> revisions) {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(revisions, "revisions");
    Map<String, EvidenceRevision> latest = new HashMap<>();
    for (EvidenceRevision r : revisions) {
      Objects.requireNonNull(r, "revision");
      if (r.key().kind() != kind) throw new IllegalArgumentException("revision of dataset " + r.key().kind() + " in a " + kind + " set");
      EvidenceRevision seen = latest.get(r.key().sourceRef());
      if (seen == null || r.revision() > seen.revision()) {
        latest.put(r.key().sourceRef(), r);
      } else if (r.revision() == seen.revision() && !r.equals(seen)) {
        throw new IllegalArgumentException("two different revisions " + r.revision() + " for " + r.key());
      }
    }
    TreeMap<String, String> live = new TreeMap<>();
    for (EvidenceRevision r : latest.values()) {
      if (r.isLive()) live.put(r.key().sourceRef(), r.payloadSha256());
    }
    return new LiveEvidenceSet(kind, live);
  }

  /** The live set of {@code kind} from already-resolved live refs (source ref → live payload digest). */
  public static LiveEvidenceSet ofLiveDigests(EvidenceKind kind, Map<String, String> liveDigests) {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(liveDigests, "liveDigests");
    TreeMap<String, String> live = new TreeMap<>();
    for (Map.Entry<String, String> e : liveDigests.entrySet()) {
      live.put(Objects.requireNonNull(e.getKey(), "sourceRef"), Objects.requireNonNull(e.getValue(), "digest"));
    }
    return new LiveEvidenceSet(kind, live);
  }

  public EvidenceKind kind() {
    return kind;
  }

  /** Live source refs → live payload digests, sorted by source ref. */
  public SortedMap<String, String> liveDigests() {
    return liveDigests;
  }

  /** Compares the live refs with the legacy rows of the same dataset (legacy row id → canonical payload digest). */
  public Comparison compareWith(Map<String, String> legacyRowDigests) {
    Objects.requireNonNull(legacyRowDigests, "legacyRowDigests");
    TreeSet<String> missing = new TreeSet<>();
    List<DigestMismatch> mismatches = new ArrayList<>();
    for (Map.Entry<String, String> legacy : new TreeMap<>(legacyRowDigests).entrySet()) {
      String id = Objects.requireNonNull(legacy.getKey(), "legacy row id");
      String legacyDigest = Objects.requireNonNull(legacy.getValue(), "legacy digest");
      String liveDigest = liveDigests.get(id);
      if (liveDigest == null) {
        missing.add(id);
      } else if (!liveDigest.equals(legacyDigest)) {
        mismatches.add(new DigestMismatch(id, legacyDigest, liveDigest));
      }
    }
    TreeSet<String> extra = new TreeSet<>();
    for (String ref : liveDigests.keySet()) {
      if (!legacyRowDigests.containsKey(ref)) extra.add(ref);
    }
    return new Comparison(kind, missing, extra, mismatches);
  }

  /** One ref on both sides with different payload digests. */
  public record DigestMismatch(String sourceRef, String legacyDigest, String liveDigest) {
    public DigestMismatch {
      Objects.requireNonNull(sourceRef, "sourceRef");
      Objects.requireNonNull(legacyDigest, "legacyDigest");
      Objects.requireNonNull(liveDigest, "liveDigest");
    }
  }

  /** The completeness comparison of one dataset; every collection sorted by source ref. */
  public record Comparison(
      EvidenceKind kind, SortedSet<String> missing, SortedSet<String> extra, List<DigestMismatch> digestMismatch) {
    public Comparison {
      Objects.requireNonNull(kind, "kind");
      missing = Collections.unmodifiableSortedSet(new TreeSet<>(missing));
      extra = Collections.unmodifiableSortedSet(new TreeSet<>(extra));
      digestMismatch = List.copyOf(digestMismatch);
    }

    /** True iff the live ref set equals the legacy row-id set and every digest matches. */
    public boolean isEqual() {
      return missing.isEmpty() && extra.isEmpty() && digestMismatch.isEmpty();
    }
  }
}
