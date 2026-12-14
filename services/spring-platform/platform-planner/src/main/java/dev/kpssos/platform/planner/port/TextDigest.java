package dev.kpssos.platform.planner.port;

/**
 * The T19 digest of one legacy free-text value (or of an oversize topic key): the lowercase hex SHA-256 of its UTF-8
 * bytes and its length (WAVE7 T19; the contract's {@code TextDigest {sha256, length}}). The raw text itself never rides
 * a fact; the baseline carries both.
 *
 * @param sha256 lowercase hex SHA-256 of the UTF-8 bytes
 * @param length the UTF-8 byte count of the value (never negative)
 */
public record TextDigest(String sha256, int length) {

  public TextDigest {
    PlannerLegacyValues.requireSha256(sha256, "sha256");
    if (length < 0) {
      throw new IllegalArgumentException("length is never negative");
    }
  }
}
