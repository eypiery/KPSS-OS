package dev.kpssos.platform.learning.domain.sr;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * W7-D2 — the documented legacy {@code sr_items} values (progress-api {@code sr-ladder.ts}, {@code migrate.ts}) and the
 * T22 date token rule (WAVE7_EXECUTION_BRIEF §2 T22).
 *
 * <p>Every comparison is exact and case-sensitive: T22 carries enum-like columns as raw open strings, so {@code "Aktif"}
 * or {@code ""} is an unknown value, never coerced. A date is representable iff it is a fixed-width
 * {@code YYYY-MM-DD} calendar date with year 0001..9999; the literal token {@code "UNREPRESENTABLE"}, {@code null}
 * and anything else is not. The TypeScript mirror ({@code packages/contracts/src/learning-sr-merge.ts}) applies the
 * same rule digit for digit.
 */
public final class LegacySrValues {

  public static final List<Integer> STEP_LADDER = List.of(1, 3, 7, 14, 30);
  public static final int GRADUATED_STEP = 30;

  public static final String REF_TYPE_KONU = "konu";
  public static final String REF_TYPE_YANLIS = "yanlis";

  public static final String STATUS_AKTIF = "aktif";
  public static final String STATUS_KALICI = "kalici";
  public static final String STATUS_DONDURULDU = "donduruldu";

  public static final String UNREPRESENTABLE_DATE_TOKEN = "UNREPRESENTABLE";

  private static final Pattern ISO_DATE = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");

  private LegacySrValues() {}

  public static boolean isLadderStep(int step) {
    return STEP_LADDER.contains(step);
  }

  public static boolean isKnownStatus(String status) {
    return STATUS_AKTIF.equals(status) || STATUS_KALICI.equals(status) || STATUS_DONDURULDU.equals(status);
  }

  /** The calendar date of a T22 date token, or empty when the token is not a representable date. */
  public static Optional<LocalDate> parseDateToken(String token) {
    if (token == null) return Optional.empty();
    Matcher m = ISO_DATE.matcher(token);
    if (!m.matches()) return Optional.empty();
    int year = Integer.parseInt(m.group(1));
    int month = Integer.parseInt(m.group(2));
    int day = Integer.parseInt(m.group(3));
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return Optional.empty();
    return Optional.of(LocalDate.of(year, month, day));
  }

  static int daysInMonth(int year, int month) {
    return switch (month) {
      case 2 -> isLeapYear(year) ? 29 : 28;
      case 4, 6, 9, 11 -> 30;
      default -> 31;
    };
  }

  static boolean isLeapYear(int year) {
    return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
  }
}
