package dev.kpssos.platform.examcatalog.scoring;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Objects;
import java.util.UUID;

/**
 * The immutable scoring policy of one published {@code ExamVersion} (Wave 9 W9-K; WAVE9_EXECUTION_BRIEF T2a, owner
 * decision D-W9-1). It is 1:1 with {@code examVersionId} and lives in its own insert-only table
 * ({@code exam_catalog.exam_scoring_policy}, V022), never on the immutable {@code ExamVersion} itself.
 *
 * <p>Wire shape ({@code exam-scoring-policy.v1}, W9-C): {@code {id, examVersionId, ruleKind, wrongAnswersPerDeduction,
 * netScale, policyHash, provenance}}.
 *
 * <ul>
 *   <li>{@code policyHash} = {@code sha256(JCS(policy without id / policyHash))}, RFC 8785 canonical JSON, UTF-8,
 *       lowercase hex. The hashed object is exactly {@code {examVersionId, netScale, provenance, ruleKind,
 *       wrongAnswersPerDeduction}} (see {@link #canonicalJson()}).
 *   <li>{@code id} is deterministic: a name-based UUID over {@value #ID_NAMESPACE}, the exam version id and the policy
 *       hash, so a replayed registration never mints a new identity.
 * </ul>
 *
 * <p>The canonical constructor re-derives both the hash and the id and refuses a value whose stored {@code
 * policyHash} or {@code id} does not match its content (a row read back from the database is verified, never
 * trusted). Use {@link #of} to build a new policy.
 */
public record ExamScoringPolicy(
    UUID id, UUID examVersionId, RuleKind ruleKind, int wrongAnswersPerDeduction, int netScale, String policyHash, String provenance) {

  /** The only net scale a policy may carry (the legacy {@code NUMERIC(5,2)} net). */
  public static final int NET_SCALE = 2;

  /** Upper bound of {@code provenance}, equal to the V022 CHECK. */
  public static final int MAX_PROVENANCE_LENGTH = 500;

  static final String ID_NAMESPACE = "kpss-os:exam-catalog:v1:scoring-policy";

  /** The closed list of scoring rule kinds (V022 CHECK, contract enum). */
  public enum RuleKind {
    /** {@code net = correct - wrong / wrongAnswersPerDeduction}; a blank answer counts 0. */
    NET_WRONG_PENALTY;

    /** The wire / column value. */
    public String wire() {
      return name();
    }

    /** Parses a wire value; an unknown value is refused (fail closed). */
    public static RuleKind fromWire(String wire) {
      for (RuleKind kind : values()) {
        if (kind.name().equals(wire)) {
          return kind;
        }
      }
      throw new IllegalArgumentException("unknown scoring rule kind");
    }
  }

  public ExamScoringPolicy {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(examVersionId, "examVersionId");
    Objects.requireNonNull(ruleKind, "ruleKind");
    Objects.requireNonNull(policyHash, "policyHash");
    validateContent(wrongAnswersPerDeduction, netScale, provenance);
    String expectedHash = hashOf(examVersionId, ruleKind, wrongAnswersPerDeduction, netScale, provenance);
    if (!expectedHash.equals(policyHash)) {
      throw new IllegalArgumentException("policyHash does not match the policy content");
    }
    if (!idOf(examVersionId, expectedHash).equals(id)) {
      throw new IllegalArgumentException("id does not match the deterministic policy identity");
    }
  }

  /** Builds a new policy: derives {@code policyHash} and the deterministic {@code id} from the content. */
  public static ExamScoringPolicy of(
      UUID examVersionId, RuleKind ruleKind, int wrongAnswersPerDeduction, int netScale, String provenance) {
    Objects.requireNonNull(examVersionId, "examVersionId");
    Objects.requireNonNull(ruleKind, "ruleKind");
    validateContent(wrongAnswersPerDeduction, netScale, provenance);
    String hash = hashOf(examVersionId, ruleKind, wrongAnswersPerDeduction, netScale, provenance);
    return new ExamScoringPolicy(idOf(examVersionId, hash), examVersionId, ruleKind, wrongAnswersPerDeduction, netScale, hash, provenance);
  }

  /** The RFC 8785 canonical JSON of the hashed members (keys in UTF-16 code-unit order). */
  public String canonicalJson() {
    return canonicalJson(examVersionId, ruleKind, wrongAnswersPerDeduction, netScale, provenance);
  }

  private static void validateContent(int wrongAnswersPerDeduction, int netScale, String provenance) {
    if (wrongAnswersPerDeduction < 1 || wrongAnswersPerDeduction > Short.MAX_VALUE) {
      throw new IllegalArgumentException("wrongAnswersPerDeduction must be between 1 and " + Short.MAX_VALUE);
    }
    if (netScale != NET_SCALE) {
      throw new IllegalArgumentException("netScale must be " + NET_SCALE);
    }
    if (provenance == null || provenance.isEmpty() || provenance.length() > MAX_PROVENANCE_LENGTH) {
      throw new IllegalArgumentException("provenance must be 1.." + MAX_PROVENANCE_LENGTH + " characters");
    }
  }

  static String canonicalJson(UUID examVersionId, RuleKind ruleKind, int wrongAnswersPerDeduction, int netScale, String provenance) {
    // RFC 8785: members sorted by UTF-16 code units — examVersionId < netScale < provenance < ruleKind <
    // wrongAnswersPerDeduction. Integers are serialized as ECMAScript numbers (plain decimal for these small values).
    StringBuilder out = new StringBuilder(160);
    out.append("{\"examVersionId\":");
    appendString(out, examVersionId.toString());
    out.append(",\"netScale\":").append(netScale);
    out.append(",\"provenance\":");
    appendString(out, provenance);
    out.append(",\"ruleKind\":");
    appendString(out, ruleKind.wire());
    out.append(",\"wrongAnswersPerDeduction\":").append(wrongAnswersPerDeduction);
    out.append('}');
    return out.toString();
  }

  static String hashOf(UUID examVersionId, RuleKind ruleKind, int wrongAnswersPerDeduction, int netScale, String provenance) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest(canonicalJson(examVersionId, ruleKind, wrongAnswersPerDeduction, netScale, provenance).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 unavailable", e);
    }
  }

  static UUID idOf(UUID examVersionId, String policyHash) {
    return UUID.nameUUIDFromBytes((ID_NAMESPACE + ":" + examVersionId + ":" + policyHash).getBytes(StandardCharsets.UTF_8));
  }

  /** ECMAScript {@code JSON.stringify} string escaping (RFC 8785 §3.2.2.2), lone surrogates escaped. */
  private static void appendString(StringBuilder out, String value) {
    out.append('"');
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      switch (c) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\b' -> out.append("\\b");
        case '\f' -> out.append("\\f");
        case '\n' -> out.append("\\n");
        case '\r' -> out.append("\\r");
        case '\t' -> out.append("\\t");
        default -> {
          if (c < 0x20) {
            out.append(String.format("\\u%04x", (int) c));
          } else if (Character.isHighSurrogate(c) && i + 1 < value.length() && Character.isLowSurrogate(value.charAt(i + 1))) {
            out.append(c).append(value.charAt(++i));
          } else if (Character.isSurrogate(c)) {
            out.append(String.format("\\u%04x", (int) c));
          } else {
            out.append(c);
          }
        }
      }
    }
    out.append('"');
  }
}
