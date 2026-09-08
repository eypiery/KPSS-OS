package dev.kpssos.platform.app.probe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.mock.env.MockEnvironment;

/**
 * §M9.6 R4 — the probe fence is an ALLOWLIST, not a {@code != "production"} check. Both the
 * flag AND an explicitly non-production environment are required; anything unrecognised
 * fails closed.
 */
class ProbeEnabledConditionTest {

  private final ProbeEnabledCondition condition = new ProbeEnabledCondition();

  private boolean matches(String flag, String environment) {
    MockEnvironment env = new MockEnvironment();
    if (flag != null) {
      env.setProperty("kpss.platform.probe.auth-probe-enabled", flag);
    }
    if (environment != null) {
      env.setProperty("kpss.platform.environment", environment);
    }
    ConditionContext context = mock(ConditionContext.class);
    when(context.getEnvironment()).thenReturn(env);
    return condition.matches(context, null);
  }

  @ParameterizedTest
  @ValueSource(strings = {"local", "test", "dev", "development", "LOCAL", "Test", " dev "})
  void flagTrueOnAnAllowlistedEnvironmentEnablesTheProbe(String environment) {
    assertThat(matches("true", environment)).isTrue();
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "production", "prod", "PRODUCTION", "staging", "stage", "preprod", "it", "smoke",
        "developement", "tset", "локал", "0", "true"
      })
  void flagTrueOnAnythingNotOnTheAllowlistFailsClosed(String environment) {
    assertThat(matches("true", environment)).isFalse();
  }

  @Test
  void blankOrMissingEnvironmentFailsClosedEvenWithTheFlag() {
    assertThat(matches("true", "")).isFalse();
    assertThat(matches("true", "   ")).isFalse();
    assertThat(matches("true", null)).isFalse();
  }

  @Test
  void aNonTrueFlagNeverEnablesTheProbe() {
    assertThat(matches(null, "local")).isFalse();
    assertThat(matches("false", "local")).isFalse();
    assertThat(matches("", "local")).isFalse();
    assertThat(matches("off", "local")).isFalse();
    // The default application.yml resolves the env var to a literal "true"/"false".
    assertThat(matches("true", "local")).isTrue();
    assertThat(matches("TRUE", "local")).isTrue();
  }
}
