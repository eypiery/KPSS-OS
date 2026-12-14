package dev.kpssos.platform.examcatalog.scoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.env.MockEnvironment;

/**
 * The W9-K operator fence (WAVE9_EXECUTION_BRIEF §4 W9-K: "default false, read with a default"): registration is on
 * ONLY with the Exam Catalog jdbc-url AND the explicit switch {@code true}. Everything else is off, and a non-boolean
 * switch value aborts rather than defaulting to on.
 */
class ScoringPolicyRegistrationSwitchTest {

  private static final String URL = "jdbc:postgresql://127.0.0.1:54371/kpss";

  private static boolean enabled(String url, String flag) {
    MockEnvironment env = new MockEnvironment();
    if (url != null) {
      env.setProperty(ScoringPolicyRegistrationSwitch.JDBC_URL_KEY, url);
    }
    if (flag != null) {
      env.setProperty(ScoringPolicyRegistrationSwitch.ENABLED_KEY, flag);
    }
    return ScoringPolicyRegistrationSwitch.enabled(env);
  }

  @Test
  void theKeysAreTheBriefsKeys() {
    assertThat(ScoringPolicyRegistrationSwitch.ENABLED_KEY)
        .isEqualTo("kpss.platform.examcatalog.scoring-policy-registration.enabled");
    assertThat(ScoringPolicyRegistrationSwitch.JDBC_URL_KEY).isEqualTo("kpss.platform.examcatalog.datasource.jdbc-url");
  }

  @Test
  void aNormalBootWithNothingSetIsOff() {
    assertThat(enabled(null, null)).isFalse();
  }

  @Test
  void theCatalogWiredButTheSwitchAbsentIsOffBecauseTheDefaultIsFalse() {
    assertThat(enabled(URL, null)).isFalse();
  }

  @Test
  void theSwitchOnWithoutTheCatalogJdbcUrlIsOff() {
    assertThat(enabled(null, "true")).isFalse();
    assertThat(enabled("", "true")).isFalse();
    assertThat(enabled("   ", "true")).isFalse();
  }

  @Test
  void theSwitchExplicitlyFalseIsOff() {
    assertThat(enabled(URL, "false")).isFalse();
    assertThat(enabled(URL, "FALSE")).isFalse();
  }

  @Test
  void bothSetIsOn() {
    assertThat(enabled(URL, "true")).isTrue();
    assertThat(enabled(URL, "TRUE")).isTrue();
  }

  @ParameterizedTest
  @ValueSource(strings = {"enabled", "1x", "tru", "maybe"})
  void aNonBooleanSwitchValueAbortsInsteadOfTurningOn(String flag) {
    assertThatThrownBy(() -> enabled(URL, flag)).isInstanceOf(RuntimeException.class);
  }
}
