package dev.kpssos.platform.knowledgeengine.canonical;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;

/**
 * ECMAScript {@code Number::toString(x)} (ECMA-262 §6.1.6.1.20, radix 10) of an IEEE 754 double — the RFC 8785 §3.2.2.3
 * number serialization used by {@link KeCanonicalJson}.
 *
 * <p>Deliberately NOT {@link Double#toString(double)}: since JDK 19 that picks, when a 1-digit decimal round-trips, the
 * CLOSEST decimal of length 1 OR 2 ({@code 4.9E-324}), whereas ECMAScript takes the shortest digit string first
 * ({@code 5e-324}); older JDKs are not shortest at all. Here the digits are derived exactly with {@link BigDecimal}:
 * for k = 1, 2, … the k-significant-digit decimals just below and just above |x| are the only k-digit candidates that
 * can round-trip (the round-to-nearest interval of x is convex and contains x); the first k with a round-tripping
 * candidate wins, the closer one if both do, the even one on an exact tie. {@link Double#parseDouble(String)} is the
 * correctly rounded IEEE 754 round-to-nearest-even reader, so "round-trips" means exactly what it means in ECMAScript.
 *
 * <p>Layout (n = decimal exponent, k = digit count, value = digits × 10^(n−k)): {@code k ≤ n ≤ 21} → digits then zeros;
 * {@code 0 < n ≤ 21} → a decimal point inside the digits; {@code −6 < n ≤ 0} → {@code 0.} + zeros + digits; otherwise
 * exponential {@code d[.ddd]e±m}. {@code -0} → {@code "0"}. Locale-free by construction (no {@code String.format}).
 *
 * <p>W5-B owns the domain-side {@code knowledgeengine.domain.ecma.EcmaNumberFormat}; this class is the canonical-JSON
 * copy so the two slices can land independently. Both are held to ECMAScript, so they must agree.
 */
public final class KeEcmaNumberToString {

  private KeEcmaNumberToString() {}

  /**
   * The ECMAScript {@code String(x)} of a finite double.
   *
   * @throws KeCanonicalJsonException {@link KeCanonicalJsonRejection#NON_FINITE_NUMBER} for NaN / ±Infinity
   */
  public static String format(double value) {
    return format(value, "");
  }

  static String format(double value, String at) {
    if (Double.isNaN(value) || Double.isInfinite(value)) {
      throw new KeCanonicalJsonException(KeCanonicalJsonRejection.NON_FINITE_NUMBER, at, Double.toString(value));
    }
    if (value == 0.0d) {
      return "0"; // +0 and -0
    }
    boolean negative = value < 0;
    double magnitude = Math.abs(value);
    BigDecimal shortest = shortestRoundTrip(magnitude).stripTrailingZeros();
    String digits = shortest.unscaledValue().toString();
    int k = digits.length();
    int n = k - shortest.scale();
    String body = layout(digits, k, n);
    return negative ? "-" + body : body;
  }

  /** The shortest decimal that reads back as {@code magnitude} (positive, finite), the closest one among equals. */
  private static BigDecimal shortestRoundTrip(double magnitude) {
    BigDecimal exact = new BigDecimal(magnitude);
    for (int precision = 1; precision <= 17; precision++) {
      BigDecimal below = exact.round(new MathContext(precision, RoundingMode.FLOOR));
      BigDecimal above = exact.round(new MathContext(precision, RoundingMode.CEILING));
      boolean belowOk = Double.parseDouble(below.toString()) == magnitude;
      boolean aboveOk = Double.parseDouble(above.toString()) == magnitude;
      if (belowOk && aboveOk) {
        if (below.compareTo(above) == 0) {
          return below;
        }
        int cmp = exact.subtract(below).compareTo(above.subtract(exact));
        if (cmp < 0) {
          return below;
        }
        if (cmp > 0) {
          return above;
        }
        return below.unscaledValue().testBit(0) ? above : below; // exact tie: the even digit string
      }
      if (belowOk) {
        return below;
      }
      if (aboveOk) {
        return above;
      }
    }
    // 17 significant digits always round-trip a double; unreachable.
    throw new IllegalStateException("no round-tripping decimal for " + magnitude);
  }

  private static String layout(String digits, int k, int n) {
    StringBuilder out = new StringBuilder(k + 26);
    if (k <= n && n <= 21) {
      out.append(digits);
      for (int i = 0; i < n - k; i++) {
        out.append('0');
      }
      return out.toString();
    }
    if (0 < n && n <= 21) {
      return out.append(digits, 0, n).append('.').append(digits, n, k).toString();
    }
    if (-6 < n && n <= 0) {
      out.append("0.");
      for (int i = 0; i < -n; i++) {
        out.append('0');
      }
      return out.append(digits).toString();
    }
    int exponent = n - 1;
    out.append(digits.charAt(0));
    if (k > 1) {
      out.append('.').append(digits, 1, k);
    }
    out.append('e').append(exponent >= 0 ? '+' : '-').append(Math.abs(exponent));
    return out.toString();
  }
}
