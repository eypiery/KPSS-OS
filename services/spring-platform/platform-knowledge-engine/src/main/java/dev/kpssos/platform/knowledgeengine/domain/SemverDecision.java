package dev.kpssos.platform.knowledgeengine.domain;

import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaNumberFormat;
import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.Optional;

/**
 * Port of the Content Spec §9.3 semver rules: the change-type decision table of {@code
 * src/domain/knowledge-engine/versioning.ts} ({@code bumpPartForChange}, {@code nextVersion},
 * {@code triggersDependentReview}) and the mechanical segment reader of {@code
 * src/services/knowledge-engine/drizzle/semver.ts} ({@code classifyVersionBump}).
 *
 * <p>Core quirks reproduced on purpose (the differential corpus pins each one):
 *
 * <ul>
 *   <li>{@code nextVersion} ES-trims its input; {@code classifyVersionBump} does not (so {@code
 *       "1.2.3\n"} is valid for the first and rejected by the second — JavaScript's {@code $}
 *       never matches before a trailing newline, unlike Java's).
 *   <li>Segments are JavaScript numbers: {@code Number("01") == 1}, values above 2^53 round to the
 *       nearest double, more than ~309 digits overflow to {@code Infinity}, and the result is
 *       printed with ES {@code Number::toString} ({@code 1e+23.0.0}, {@code Infinity.0.0}).
 *   <li>{@code \d} is ASCII {@code [0-9]} only.
 * </ul>
 */
public final class SemverDecision {

  private SemverDecision() {}

  /** §9.3 left column. */
  public enum ChangeType {
    MEANING_BREAKING("meaning_breaking"),
    MEANING_PRESERVING_ADDITION("meaning_preserving_addition"),
    FORMATTING("formatting");

    private final String wire;

    ChangeType(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }

    public static Optional<ChangeType> fromWire(String value) {
      for (ChangeType candidate : values()) {
        if (candidate.wire.equals(value)) return Optional.of(candidate);
      }
      return Optional.empty();
    }
  }

  /** §9.3 right column. */
  public enum VersionBumpPart {
    MAJOR("major"),
    MINOR("minor"),
    PATCH("patch");

    private final String wire;

    VersionBumpPart(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }
  }

  /** The segment that changed between two assigned versions. */
  public enum SemverBump {
    MAJOR("major"),
    MINOR("minor"),
    PATCH("patch"),
    NONE("none");

    private final String wire;

    SemverBump(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }
  }

  /** §9.3: meaning-breaking → major, meaning-preserving addition → minor, formatting → patch. */
  public static VersionBumpPart bumpPartForChange(ChangeType changeType) {
    return switch (changeType) {
      case MEANING_BREAKING -> VersionBumpPart.MAJOR;
      case MEANING_PRESERVING_ADDITION -> VersionBumpPart.MINOR;
      case FORMATTING -> VersionBumpPart.PATCH;
    };
  }

  /** Applies a change type to {@code current} (major resets minor/patch, minor resets patch). */
  public static String nextVersion(String current, ChangeType changeType) {
    double[] v = parseOrNull(EcmaWhitespace.trim(current));
    if (v == null) {
      throw new IllegalArgumentException("versioning: invalid semver (expected MAJOR.MINOR.PATCH, Content Spec §9.3)");
    }
    return switch (bumpPartForChange(changeType)) {
      case MAJOR -> EcmaNumberFormat.format(v[0] + 1) + ".0.0";
      case MINOR -> EcmaNumberFormat.format(v[0]) + "." + EcmaNumberFormat.format(v[1] + 1) + ".0";
      case PATCH -> EcmaNumberFormat.format(v[0]) + "." + EcmaNumberFormat.format(v[1]) + "." + EcmaNumberFormat.format(v[2] + 1);
    };
  }

  /** §9.3 version integrity: only a MAJOR bump fans out a review of the referencing pages. */
  public static boolean triggersDependentReview(String bumpPart) {
    return "major".equals(bumpPart);
  }

  /** Which segment differs between two assigned versions (no trimming); invalid input throws. */
  public static SemverBump classifyVersionBump(String previous, String next) {
    double[] p = parseOrNull(previous);
    double[] n = parseOrNull(next);
    if (p == null || n == null) {
      throw new IllegalArgumentException("classifyVersionBump: invalid semver");
    }
    if (n[0] != p[0]) return SemverBump.MAJOR;
    if (n[1] != p[1]) return SemverBump.MINOR;
    if (n[2] != p[2]) return SemverBump.PATCH;
    return SemverBump.NONE;
  }

  /** {@code /^(\d+)\.(\d+)\.(\d+)$/} (ASCII digits, true end of input) then {@code Number(...)} per segment. */
  private static double[] parseOrNull(String version) {
    int firstDot = version.indexOf('.');
    if (firstDot < 0) return null;
    int secondDot = version.indexOf('.', firstDot + 1);
    if (secondDot < 0) return null;
    String a = version.substring(0, firstDot);
    String b = version.substring(firstDot + 1, secondDot);
    String c = version.substring(secondDot + 1);
    if (!isAsciiDigits(a) || !isAsciiDigits(b) || !isAsciiDigits(c)) return null;
    return new double[] {
      EcmaNumberFormat.parseDecimalDigits(a), EcmaNumberFormat.parseDecimalDigits(b), EcmaNumberFormat.parseDecimalDigits(c)
    };
  }

  private static boolean isAsciiDigits(String segment) {
    if (segment.isEmpty()) return false;
    for (int i = 0; i < segment.length(); i++) {
      char ch = segment.charAt(i);
      if (ch < '0' || ch > '9') return false;
    }
    return true;
  }
}
