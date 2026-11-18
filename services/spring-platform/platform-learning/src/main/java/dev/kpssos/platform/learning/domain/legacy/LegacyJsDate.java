package dev.kpssos.platform.learning.domain.legacy;

import java.time.LocalDate;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * W7-D1 — the exact JavaScript calendar arithmetic of progress-api's {@code addDaysToDate} ({@code
 * services/progress-api/src/domain/sr-ladder.ts}): {@code new Date(`${dateStr}T00:00:00Z`)}, {@code setUTCDate(+days)},
 * {@code toISOString().slice(0, 10)} (WAVE7_EXECUTION_BRIEF §2 T10, D-W7-7: SR dates are UTC calendar dates, reproduced
 * bit for bit; no zone, no clock).
 *
 * <p>Reproduced V8 behaviour, pinned case by case by the differential corpus:
 *
 * <ul>
 *   <li>parsing accepts {@code YYYY-MM-DD} and the extended {@code ±YYYYYY-MM-DD} (but not {@code -000000}), month 01–12
 *       and day 01–31 for every month; a day past the month's end rolls over ({@code 2026-02-31} is 3 March);
 *   <li>the JS time-value range is ±8.64e15 ms, i.e. ±100 000 000 days from the epoch; outside it the date is invalid;
 *   <li>an invalid date (any other text, the T22 {@code UNREPRESENTABLE} token, a result outside the range) makes {@code
 *       toISOString} throw a {@code RangeError} — here an {@link IllegalArgumentException};
 *   <li>{@code toISOString} writes years 0000–9999 with four digits and every other year as a sign plus six digits, and
 *       {@code slice(0, 10)} then keeps only {@code "+010000-01"} for 10000-01-30 (a truncated, but exact, legacy value).
 * </ul>
 */
public final class LegacyJsDate {

  /** |time value| ≤ 8.64e15 ms ⇔ |epoch day| ≤ 1e8 (ECMA-262 §21.4.1.1). */
  static final long MAX_ABS_EPOCH_DAY = 100_000_000L;

  private static final Pattern ISO_DATE = Pattern.compile("^(?:(\\d{4})|([+-])(\\d{6}))-(\\d{2})-(\\d{2})$");

  private LegacyJsDate() {}

  /** V8's parse of {@code text + "T00:00:00Z"}; empty when JS yields an Invalid Date. */
  public static Optional<LocalDate> parseUtcMidnight(String text) {
    Objects.requireNonNull(text, "text");
    Matcher m = ISO_DATE.matcher(text);
    if (!m.matches()) return Optional.empty();
    long year;
    if (m.group(1) != null) {
      year = Long.parseLong(m.group(1));
    } else {
      if ("-".equals(m.group(2)) && "000000".equals(m.group(3))) return Optional.empty();
      year = Long.parseLong(m.group(3));
      if ("-".equals(m.group(2))) year = -year;
    }
    int month = Integer.parseInt(m.group(4));
    int day = Integer.parseInt(m.group(5));
    if (month < 1 || month > 12 || day < 1 || day > 31) return Optional.empty();
    LocalDate date = LocalDate.of((int) year, month, 1).plusDays(day - 1L);
    return inRange(date) ? Optional.of(date) : Optional.empty();
  }

  /** {@code toISOString().slice(0, 10)}; throws when the date is outside the JS range (RangeError). */
  public static String isoPrefix(LocalDate date) {
    Objects.requireNonNull(date, "date");
    if (!inRange(date)) throw new IllegalArgumentException("Invalid time value: outside the JavaScript date range");
    int year = date.getYear();
    String full;
    if (year >= 0 && year <= 9999) {
      full = String.format(Locale.ROOT, "%04d-%02d-%02d", year, date.getMonthValue(), date.getDayOfMonth());
    } else {
      full = String.format(Locale.ROOT, "%s%06d-%02d-%02d", year < 0 ? "-" : "+", Math.abs((long) year), date.getMonthValue(), date.getDayOfMonth());
    }
    return full.substring(0, 10);
  }

  /** progress-api {@code addDaysToDate(dateStr, days)}, exactly; throws where the TS throws. */
  public static String addDays(String dateStr, int days) {
    LocalDate start =
        parseUtcMidnight(dateStr).orElseThrow(() -> new IllegalArgumentException("Invalid time value: unparseable date"));
    return isoPrefix(start.plusDays(days));
  }

  private static boolean inRange(LocalDate date) {
    return Math.abs(date.toEpochDay()) <= MAX_ABS_EPOCH_DAY;
  }
}
