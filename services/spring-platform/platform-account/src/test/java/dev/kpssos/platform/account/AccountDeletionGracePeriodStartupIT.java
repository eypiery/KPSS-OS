package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * Real PostgreSQL 17 + the REAL production composition root {@link AccountLifecycleModule}: the deletion grace window
 * (owner decision W2-OWN-5, decided 2026-11-11 by delegated owner authority) is 30 days when nothing is configured, a valid
 * {@code kpss.platform.account.deletion.grace-period-days} is honoured, and an invalid one (outside 1..365, or not an
 * integer) FAILS STARTUP — the context never comes up with a shortened, disabled or unbounded window.
 */
class AccountDeletionGracePeriodStartupIT {

  private static AccountLifecycleProvisioning p;

  @BeforeAll
  static void provision() {
    p = AccountLifecycleProvisioning.migrated();
  }

  @AfterAll
  static void close() {
    if (p != null) p.close();
  }

  private static ApplicationContextRunner module(String... extra) {
    return new ApplicationContextRunner()
        .withBean(StructuredLogger.class, TestLoggers::noop)
        .withBean(OpenTelemetry.class, OpenTelemetry::noop)
        .withUserConfiguration(AccountLifecycleModule.class)
        .withPropertyValues(
            "kpss.platform.account.datasource.jdbc-url=" + p.adminUrl,
            "kpss.platform.account.datasource.username=" + AccountLifecycleProvisioning.RUNTIME_ROLE,
            "kpss.platform.account.datasource.password=" + AccountLifecycleProvisioning.RUNTIME_PW)
        .withPropertyValues(extra);
  }

  @Test
  void withNothingConfiguredTheWindowIsThirtyDays() {
    module()
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              assertThat(context.getBean(AccountDeletionGracePeriod.class).days()).isEqualTo(30);
              assertThat(context.getBean(AccountLifecycleProperties.class).deletion().gracePeriodDays()).isEqualTo(30);
            });
  }

  @Test
  void aValidConfiguredWindowIsHonoured_includingBothBounds() {
    for (String days : List.of("1", "7", "365")) {
      module("kpss.platform.account.deletion.grace-period-days=" + days)
          .run(
              context -> {
                assertThat(context).as("grace-period-days=%s", days).hasNotFailed();
                assertThat(context.getBean(AccountDeletionGracePeriod.class).days()).isEqualTo(Integer.parseInt(days));
              });
    }
  }

  @Test
  void anInvalidWindowFailsStartup() {
    for (String days : List.of("0", "-30", "366", "100000", "thirty", "30d")) {
      module("kpss.platform.account.deletion.grace-period-days=" + days)
          .run(
              context -> {
                assertThat(context).as("grace-period-days=%s", days).hasFailed();
                assertThat(causes(context.getStartupFailure()))
                    .as("grace-period-days=%s fails on the property, not on something else", days)
                    .anySatisfy(message -> assertThat(message).containsAnyOf("grace-period-days", "gracePeriodDays", "deletion"));
              });
    }
  }

  private static List<String> causes(Throwable failure) {
    List<String> messages = new ArrayList<>();
    for (Throwable t = failure; t != null; t = t.getCause()) {
      messages.add(String.valueOf(t.getMessage()));
    }
    return messages;
  }
}
