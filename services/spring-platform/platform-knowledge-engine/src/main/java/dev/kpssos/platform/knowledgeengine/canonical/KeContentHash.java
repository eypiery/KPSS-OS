package dev.kpssos.platform.knowledgeengine.canonical;

import com.fasterxml.jackson.databind.JsonNode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Objects;

/**
 * Knowledge Engine hashes on the Spring side (W5-C; WAVE5_EXECUTION_BRIEF §2 T4; WAVE5_KE_QB_PLAN §2.2) — the Java
 * counterpart of {@code src/lib/knowledge-engine/content-hash.ts}, held to the same golden file, so a hash computed by
 * Core equals the one Spring computes for the same body.
 *
 * <ul>
 *   <li>{@code content_hash} = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 canonical JSON
 *       ({@link KeCanonicalJson}) of a published body. The body is validated against the closed W5-C body contract
 *       first ({@link KePublishedBodies}); a malformed body is refused, never hashed.
 *   <li>the same canonical sha256 hashes authoring rows ({@code effects[].postStateHash}, snapshot reconciliation).
 * </ul>
 *
 * <p>Pure and stateless; nothing here reads or writes a database.
 */
public final class KeContentHash {

  private KeContentHash() {}

  /** Thrown when a value handed to {@link #contentHash(JsonNode)} is not a valid closed published body. */
  public static final class InvalidPublishedBodyException extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;

    InvalidPublishedBodyException() {
      super("not a valid KePublishedArtifactBody (closed W5-C body contract, canonical ordering, RFC 8785-canonicalizable)");
    }
  }

  /** Lowercase hex sha256 of the UTF-8 bytes of an (already canonical) JSON text. */
  public static String sha256Hex(String canonicalJson) {
    Objects.requireNonNull(canonicalJson, "canonicalJson");
    try {
      MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(sha256.digest(canonicalJson.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is a mandatory JCA algorithm", e);
    }
  }

  /**
   * sha256 of the RFC 8785 canonical JSON of any JSON value.
   *
   * @throws KeCanonicalJsonException when the value has no canonical form
   */
  public static String canonicalSha256(Object value) {
    return sha256Hex(KeCanonicalJson.canonicalize(value));
  }

  /**
   * The {@code content_hash} of a published body. Validates the body against the closed contract first (fail closed).
   *
   * @throws InvalidPublishedBodyException when {@code body} is not exactly one valid closed published body
   */
  public static String contentHash(JsonNode body) {
    if (!KePublishedBodies.isPublishedArtifactBody(body)) {
      throw new InvalidPublishedBodyException();
    }
    return canonicalSha256(body);
  }

  /** The hash of one authoring row in the snapshot ROW ENCODING ({@code effects[].postStateHash}, reconciliation). */
  public static String authoringRowHash(Object row) {
    return canonicalSha256(row);
  }
}
