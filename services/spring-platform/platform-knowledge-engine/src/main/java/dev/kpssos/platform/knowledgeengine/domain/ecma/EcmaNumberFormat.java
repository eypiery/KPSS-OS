package dev.kpssos.platform.knowledgeengine.domain.ecma;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.MathContext;
import java.math.RoundingMode;

/**
 * ECMAScript {@code Number::toString(10)} (ECMA-262 §6.1.6.1.20) and {@code Number(digits)} for
 * the Core domain's template literals ({@code `${major + 1}.0.0`}).
 *
 * <p>{@link Double#toString(double)} is not a substitute: it uses a different layout ({@code
 * 1.0E23} vs {@code 1e+23}, {@code 100.0} vs {@code 100}, scientific from {@code 1e7} instead of
 * {@code 1e21}) and, for a one-digit shortest decimal, may pick a closer two-digit one ({@code
 * 4.9E-324} vs {@code 5e-324}). Here the digit string is chosen by the ES rule itself: the
 * fewest significant digits {@code k} whose decimal reads back as the same double, the closest
 * such decimal when several exist (ties to an even last digit), then laid out per the spec's
 * four ranges.
 */
public final class EcmaNumberFormat {

  private EcmaNumberFormat() {}

  /** {@code Number(digits)} for an ASCII-digit string: correctly rounded, {@code Infinity} on overflow. */
  public static double parseDecimalDigits(String digits) {
    if (digits.isEmpty()) throw new IllegalArgumentException("empty digit string");
    for (int i = 0; i < digits.length(); i++) {
      char c = digits.charAt(i);
      if (c < '0' || c > '9') throw new IllegalArgumentException("not an ASCII digit string");
    }
    return Double.parseDouble(digits);
  }

  /** {@code String(value)} for a JavaScript number. */
  public static String format(double value) {
    if (Double.isNaN(value)) return "NaN";
    if (value == 0) return "0"; // +0 and -0 both print "0"
    if (value < 0) return "-" + format(-value);
    if (Double.isInfinite(value)) return "Infinity";

    BigDecimal shortest = shortestDecimal(value).stripTrailingZeros();
    String digits = shortest.unscaledValue().toString();
    int k = digits.length();
    int n = k - shortest.scale(); // value = 0.d1d2..dk × 10^n

    StringBuilder out = new StringBuilder();
    if (k <= n && n <= 21) {
      out.append(digits);
      out.append("0".repeat(n - k));
    } else if (0 < n && n <= 21) {
      out.append(digits, 0, n).append('.').append(digits, n, k);
    } else if (-6 < n && n <= 0) {
      out.append("0.").append("0".repeat(-n)).append(digits);
    } else {
      int exponent = n - 1;
      out.append(digits.charAt(0));
      if (k > 1) out.append('.').append(digits, 1, k);
      out.append('e').append(exponent >= 0 ? '+' : '-').append(Math.abs(exponent));
    }
    return out.toString();
  }

  /**
   * The ES digit choice: for k = 1..17, the k-digit decimals just below and just above the exact
   * binary value are the only candidates that can round back to it; the first k with a
   * round-tripping candidate wins, the closer candidate first, an even last digit on a tie.
   */
  private static BigDecimal shortestDecimal(double value) {
    BigDecimal exact = new BigDecimal(value);
    for (int k = 1; k <= 17; k++) {
      BigDecimal down = exact.round(new MathContext(k, RoundingMode.FLOOR));
      BigDecimal up = exact.round(new MathContext(k, RoundingMode.CEILING));
      boolean downOk = Double.parseDouble(down.toString()) == value;
      boolean upOk = Double.parseDouble(up.toString()) == value;
      if (downOk && upOk) {
        int cmp = exact.subtract(down).compareTo(up.subtract(exact));
        if (cmp < 0) return down;
        if (cmp > 0) return up;
        return isEvenLastDigit(down) ? down : up;
      }
      if (downOk) return down;
      if (upOk) return up;
    }
    return exact.round(new MathContext(17, RoundingMode.HALF_EVEN));
  }

  private static boolean isEvenLastDigit(BigDecimal decimal) {
    BigInteger unscaled = decimal.unscaledValue();
    return !unscaled.testBit(0);
  }
}
