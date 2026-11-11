package dev.kpssos.platform.account.shadow;

import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * The payload binding recorded on a registration receipt: SHA-256 (lower-case hex) of the
 * recursively key-sorted canonical envelope JSON — the same canonical form the backbone uses for
 * its own same-{@code eventId} content check, so field order never changes the digest while any
 * content change does. It is a fingerprint only; it is never logged or emitted to telemetry.
 */
final class RegistrationPayloadDigest {

  private RegistrationPayloadDigest() {}

  static String of(String envelopeJson) {
    String canonical = CanonicalJson.canonicalizeJsonString(envelopeJson);
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 unavailable", e);
    }
  }
}
