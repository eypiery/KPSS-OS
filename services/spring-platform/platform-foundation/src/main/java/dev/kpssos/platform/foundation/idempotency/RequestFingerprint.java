package dev.kpssos.platform.foundation.idempotency;

import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * A stable semantic fingerprint of an operation — {@code operation} identity (e.g.
 * {@code POST /v1/things}) plus the canonicalised request body. The same key with the same
 * fingerprint may return the same stored result; the same key with a different fingerprint
 * fails closed.
 */
public record RequestFingerprint(String operation, String bodyHash) {

  public static RequestFingerprint of(String operation, Object body) {
    String canonicalBody = body == null ? "null" : CanonicalJson.canonicalize(body);
    return new RequestFingerprint(operation, sha256Hex(operation + "\n" + canonicalBody));
  }

  /** The single value stored / compared. */
  public String value() {
    return sha256Hex(operation + "|" + bodyHash);
  }

  private static String sha256Hex(String input) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(input.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException("SHA-256 unavailable", impossible);
    }
  }
}
