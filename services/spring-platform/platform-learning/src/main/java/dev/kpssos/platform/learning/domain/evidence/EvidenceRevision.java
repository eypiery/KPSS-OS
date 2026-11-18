package dev.kpssos.platform.learning.domain.evidence;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * W7-D1 — one append-only {@code learning_evidence} revision (WAVE7_EXECUTION_BRIEF §2 T2 item 1, T7).
 *
 * @param revision the {@code source_revision}, ≥ 1
 * @param payloadSha256 lowercase hex SHA-256 of the row's canonical payload, required for EVERY kind ({@code
 *     learning_evidence.payload} / {@code payload_sha256} are NOT NULL, T2 item 1 / V019). A {@link RevisionKind#RETRACTED}
 *     revision carries the payload it retracts: the digest of the ref's last live revision ({@link
 *     EvidenceChain#retract()}), so a retried retraction is byte-identical and passes the store's idempotence check
 */
public record EvidenceRevision(EvidenceKey key, int revision, RevisionKind kind, String payloadSha256) {

  private static final Pattern SHA256 = Pattern.compile("^[0-9a-f]{64}$");
  private static final String ID_NAMESPACE = "kpss-os:learning-evidence:v1";

  public EvidenceRevision {
    Objects.requireNonNull(key, "key");
    Objects.requireNonNull(kind, "kind");
    if (revision < 1) throw new IllegalArgumentException("revision must be >= 1");
    if (payloadSha256 == null || !SHA256.matcher(payloadSha256).matches()) {
      throw new IllegalArgumentException("a " + kind.dbValue() + " revision needs a lowercase hex SHA-256 payload digest");
    }
  }

  /** Latest-revision liveness of this revision's kind. */
  public boolean isLive() {
    return kind.isLive();
  }

  /**
   * The deterministic {@code evidence_id}: a name-based UUID ({@link UUID#nameUUIDFromBytes}, the {@code
   * CurriculumIdentity} convention) over {@code kind / source_ref / source_revision}, so a retried append of the same
   * revision is an idempotent replay, never a second row.
   */
  public UUID evidenceId() {
    String name = ID_NAMESPACE + ":" + key.kind().dbValue() + ":" + key.sourceRef() + ":" + revision;
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }
}
