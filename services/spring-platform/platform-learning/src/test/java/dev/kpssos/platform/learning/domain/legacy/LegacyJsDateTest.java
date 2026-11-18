package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §2 T10, D-W7-7, Risk 8) — {@link LegacyJsDate} is UTC calendar arithmetic with V8's
 * parsing and {@code toISOString().slice(0, 10)} formatting (the differential corpus pins every case; this test names the
 * edges).
 */
class LegacyJsDateTest {

  @Test
  void utc_calendar_days_with_month_and_year_rollover() {
    assertThat(LegacyJsDate.addDays("2026-01-31", 1)).isEqualTo("2026-02-01");
    assertThat(LegacyJsDate.addDays("2024-02-28", 1)).isEqualTo("2024-02-29");
    assertThat(LegacyJsDate.addDays("2026-12-15", 30)).isEqualTo("2027-01-14");
  }

  @Test
  void v8_parsing_is_lenient_on_day_31_and_strict_elsewhere() {
    assertThat(LegacyJsDate.parseUtcMidnight("2026-02-31")).contains(LocalDate.of(2026, 3, 3));
    assertThat(LegacyJsDate.parseUtcMidnight("+002026-01-01")).contains(LocalDate.of(2026, 1, 1));
    assertThat(LegacyJsDate.parseUtcMidnight("2026-02-00")).isEmpty();
    assertThat(LegacyJsDate.parseUtcMidnight("2026-04-32")).isEmpty();
    assertThat(LegacyJsDate.parseUtcMidnight("-000000-01-01")).isEmpty();
    assertThat(LegacyJsDate.parseUtcMidnight("UNREPRESENTABLE")).isEmpty();
  }

  @Test
  void the_js_range_and_the_iso_slice() {
    assertThat(LegacyJsDate.addDays("9999-12-31", 30)).isEqualTo("+010000-01");
    assertThat(LegacyJsDate.addDays("+275760-09-12", 1)).isEqualTo("+275760-09");
    assertThatThrownBy(() -> LegacyJsDate.addDays("+275760-09-13", 1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> LegacyJsDate.addDays("UNREPRESENTABLE", 1)).isInstanceOf(IllegalArgumentException.class);
  }
}
