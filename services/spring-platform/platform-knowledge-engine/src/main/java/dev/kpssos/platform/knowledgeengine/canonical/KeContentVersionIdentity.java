package dev.kpssos.platform.knowledgeengine.canonical;

import dev.kpssos.contracts.generated.KeArtifactKind;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;

/**
 * The deterministic {@code content_version_id} (W5-C; WAVE5_KE_QB_PLAN §2.2): the RFC 4122 §4.3 name-based UUID
 * ({@link UUID#nameUUIDFromBytes(byte[])} — MD5, version 3, IETF variant) of
 * {@code UTF-8("kpss-os:knowledge-engine:v1:content-version:" + kind + ":" + artifactId + ":" + publishSequence)}.
 * Byte-for-byte the TypeScript {@code keContentVersionId} in {@code src/lib/knowledge-engine/content-hash.ts}; golden
 * vectors {@code contentVersionIdentity[]} of {@code knowledge-engine.content-hash.v1.golden.json}.
 *
 * <p>Inputs are validated exactly like the TypeScript side: {@code artifactId} a lowercase UUID text,
 * {@code publishSequence} an integer in {@code [1, 2^53 − 1]} (the safe-integer range both runtimes share).
 */
public final class KeContentVersionIdentity {

  /** The name prefix ({@code KE_CONTENT_VERSION_ID_NAMESPACE}). */
  public static final String NAMESPACE = "kpss-os:knowledge-engine:v1:content-version";

  /** {@code Number.MAX_SAFE_INTEGER}. */
  public static final long MAX_PUBLISH_SEQUENCE = 9_007_199_254_740_991L;

  private KeContentVersionIdentity() {}

  /** The exact name hashed into a ContentVersion id. */
  public static String name(KeArtifactKind kind, String artifactId, long publishSequence) {
    Objects.requireNonNull(kind, "kind");
    if (!KePublishedBodies.isLowerUuid(artifactId)) {
      throw new IllegalArgumentException("artifactId must be a lowercase UUID");
    }
    if (publishSequence < 1 || publishSequence > MAX_PUBLISH_SEQUENCE) {
      throw new IllegalArgumentException("publishSequence must be an integer in [1, 2^53 - 1]");
    }
    return NAMESPACE + ":" + kind.wireValue() + ":" + artifactId + ":" + publishSequence;
  }

  /** The exact name hashed into a ContentVersion id ({@link UUID#toString()} is lowercase). */
  public static String name(KeArtifactKind kind, UUID artifactId, long publishSequence) {
    return name(kind, Objects.requireNonNull(artifactId, "artifactId").toString(), publishSequence);
  }

  /** The deterministic {@code content_version_id} of (kind, artifact, publish sequence). */
  public static UUID id(KeArtifactKind kind, String artifactId, long publishSequence) {
    return UUID.nameUUIDFromBytes(name(kind, artifactId, publishSequence).getBytes(StandardCharsets.UTF_8));
  }

  /** The deterministic {@code content_version_id} of (kind, artifact, publish sequence). */
  public static UUID id(KeArtifactKind kind, UUID artifactId, long publishSequence) {
    return UUID.nameUUIDFromBytes(name(kind, artifactId, publishSequence).getBytes(StandardCharsets.UTF_8));
  }

  /** The deterministic id for a kind given by its wire value ({@code concept}, {@code fact_node}, {@code block}, {@code page}). */
  public static UUID id(String kindWireValue, String artifactId, long publishSequence) {
    return id(KeArtifactKind.fromWire(kindWireValue), artifactId, publishSequence);
  }

  /** True iff {@code contentVersionId} (lowercase UUID text) is the deterministic id of the triple. Never throws. */
  public static boolean isIdFor(String contentVersionId, KeArtifactKind kind, String artifactId, long publishSequence) {
    try {
      return contentVersionId != null && contentVersionId.equals(id(kind, artifactId, publishSequence).toString());
    } catch (RuntimeException e) {
      return false;
    }
  }
}
