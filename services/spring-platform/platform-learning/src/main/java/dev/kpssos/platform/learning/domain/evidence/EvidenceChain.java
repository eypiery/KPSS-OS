package dev.kpssos.platform.learning.domain.evidence;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * W7-D1 — the append-only revision chain of one legacy row (WAVE7_EXECUTION_BRIEF §1 C2, §2 T7). Evidence is never
 * updated or deleted; legacy edits and deletes become revisions:
 *
 * <ul>
 *   <li>a create appends {@code recorded} at revision 1; an edit appends {@code superseded} at the next revision; a
 *       delete (direct, cascade or import) appends {@code retracted} at the next revision;
 *   <li><b>re-creation</b>: a create of a ref whose latest revision is {@code retracted} appends {@code recorded} at the
 *       NEXT revision, never revision 1 again (the {@code importBackup} round trip re-inserts client-supplied ids, and
 *       {@code rebaselineUser} re-records after a restore), so the UNIQUE {@code (evidence_kind, source_ref,
 *       source_revision)} key never fires on legitimate legacy behaviour;
 *   <li>a ref is <b>live</b> iff its latest revision is {@code recorded} or {@code superseded}; chains are compared by
 *       live state ({@link LiveEvidenceSet}), never by length.
 * </ul>
 *
 * Every operation returns a typed {@link ChainStep}; an illegal operation (e.g. a retraction of an unknown ref) is a
 * {@link ChainStep.Rejected} value, never an exception and never a silent append. The chain itself is immutable.
 */
public final class EvidenceChain {

  private final EvidenceKey key;
  private final List<EvidenceRevision> revisions;

  private EvidenceChain(EvidenceKey key, List<EvidenceRevision> revisions) {
    this.key = key;
    this.revisions = List.copyOf(revisions);
  }

  /** The chain of a ref with no evidence yet. */
  public static EvidenceChain empty(EvidenceKey key) {
    return new EvidenceChain(Objects.requireNonNull(key, "key"), List.of());
  }

  /**
   * Rebuilds a chain from stored revisions (any order) and checks it is one legal chain: same key, revisions exactly 1..n,
   * revision 1 {@code recorded}, every later revision legal after its predecessor, and every {@code retracted} revision
   * carrying the digest of the payload it retracts (the predecessor's), exactly as {@link #retract()} appends it.
   */
  public static EvidenceChain of(EvidenceKey key, Collection<EvidenceRevision> stored) {
    Objects.requireNonNull(key, "key");
    Objects.requireNonNull(stored, "stored");
    List<EvidenceRevision> sorted = new ArrayList<>(stored);
    sorted.sort(Comparator.comparingInt(EvidenceRevision::revision));
    EvidenceChain chain = empty(key);
    for (EvidenceRevision r : sorted) {
      if (!key.equals(r.key())) throw new IllegalArgumentException("revision of another key: " + r.key());
      if (r.revision() != chain.nextRevision()) {
        throw new IllegalArgumentException("revisions of " + key + " are not exactly 1..n (found " + r.revision() + ")");
      }
      ChainStep step =
          switch (r.kind()) {
            case RECORDED -> chain.record(r.payloadSha256());
            case SUPERSEDED -> chain.supersede(r.payloadSha256());
            case RETRACTED -> chain.retract();
          };
      if (!(step instanceof ChainStep.Appended appended) || !appended.revision().equals(r)) {
        throw new IllegalArgumentException("illegal revision " + r.revision() + " (" + r.kind() + ") in the chain of " + key);
      }
      chain = appended.chain();
    }
    return chain;
  }

  public EvidenceKey key() {
    return key;
  }

  /** Revisions in order 1..n. */
  public List<EvidenceRevision> revisions() {
    return revisions;
  }

  public Optional<EvidenceRevision> latest() {
    return revisions.isEmpty() ? Optional.empty() : Optional.of(revisions.get(revisions.size() - 1));
  }

  /** True iff the latest revision is recorded or superseded. */
  public boolean isLive() {
    return latest().map(EvidenceRevision::isLive).orElse(false);
  }

  /** The live payload digest (empty when the ref is not live). */
  public Optional<String> liveDigest() {
    return isLive() ? latest().map(EvidenceRevision::payloadSha256) : Optional.empty();
  }

  /** The revision number the next append gets. */
  public int nextRevision() {
    return revisions.size() + 1;
  }

  /** A legacy create: {@code recorded} on an empty or retracted chain; rejected on a live ref. */
  public ChainStep record(String payloadSha256) {
    if (isLive()) return new ChainStep.Rejected(ChainStep.RejectionReason.RECORD_OF_LIVE_REF, this);
    return append(RevisionKind.RECORDED, payloadSha256);
  }

  /** A legacy edit: {@code superseded} on a live ref; rejected otherwise. */
  public ChainStep supersede(String payloadSha256) {
    if (!isLive()) return new ChainStep.Rejected(ChainStep.RejectionReason.SUPERSEDE_OF_NON_LIVE_REF, this);
    return append(RevisionKind.SUPERSEDED, payloadSha256);
  }

  /**
   * A legacy delete: {@code retracted} on a live ref, carrying the digest of the payload it retracts (the live revision's;
   * the writer stores that payload as the retracted row's {@code payload}, so the NOT NULL {@code payload} / {@code
   * payload_sha256} columns hold a real value and a retried retraction is byte-identical); a typed rejection for an
   * unknown or already-retracted ref.
   */
  public ChainStep retract() {
    if (revisions.isEmpty()) return new ChainStep.Rejected(ChainStep.RejectionReason.RETRACT_OF_UNKNOWN_REF, this);
    if (!isLive()) return new ChainStep.Rejected(ChainStep.RejectionReason.RETRACT_OF_RETRACTED_REF, this);
    return append(RevisionKind.RETRACTED, liveDigest().orElseThrow());
  }

  /**
   * The state-based form a row-state fact drives ({@code deleted} / {@code state}): the legacy row is now present with
   * {@code payloadSha256}, or absent ({@code Optional.empty()}).
   *
   * <ul>
   *   <li>present, not live → {@code recorded} (create or re-creation);
   *   <li>present, live, other digest → {@code superseded}; same digest → {@link ChainStep.Unchanged} ({@code
   *       SAME_PAYLOAD}, an idempotent re-apply);
   *   <li>absent, live → {@code retracted}; absent, retracted → {@link ChainStep.Unchanged} ({@code ALREADY_RETRACTED});
   *       absent, never seen → {@link ChainStep.Rejected} ({@code RETRACT_OF_UNKNOWN_REF}).
   * </ul>
   */
  public ChainStep observe(Optional<String> presentPayloadSha256) {
    Objects.requireNonNull(presentPayloadSha256, "presentPayloadSha256");
    if (presentPayloadSha256.isPresent()) {
      String digest = presentPayloadSha256.get();
      if (!isLive()) return record(digest);
      if (digest.equals(liveDigest().orElseThrow())) {
        return new ChainStep.Unchanged(ChainStep.UnchangedReason.SAME_PAYLOAD, this);
      }
      return supersede(digest);
    }
    if (!revisions.isEmpty() && !isLive()) {
      return new ChainStep.Unchanged(ChainStep.UnchangedReason.ALREADY_RETRACTED, this);
    }
    return retract();
  }

  private ChainStep append(RevisionKind kind, String payloadSha256) {
    EvidenceRevision revision = new EvidenceRevision(key, nextRevision(), kind, payloadSha256);
    List<EvidenceRevision> next = new ArrayList<>(revisions);
    next.add(revision);
    return new ChainStep.Appended(revision, new EvidenceChain(key, next));
  }

  @Override
  public boolean equals(Object o) {
    return o instanceof EvidenceChain other && key.equals(other.key) && revisions.equals(other.revisions);
  }

  @Override
  public int hashCode() {
    return Objects.hash(key, revisions);
  }

  @Override
  public String toString() {
    return "EvidenceChain[" + key + ", " + revisions + "]";
  }
}
