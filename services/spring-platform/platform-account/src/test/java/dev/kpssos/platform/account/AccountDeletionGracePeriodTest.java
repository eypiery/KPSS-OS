package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import org.junit.jupiter.api.Test;

/** W2-OWN-5 (decided 2026-11-11 by delegated owner authority) — the grace window value: 30 days by default, 1..365 only. */
class AccountDeletionGracePeriodTest {

  @Test
  void theDefaultIsThirtyDays() {
    assertThat(AccountDeletionGracePeriod.DEFAULT_DAYS).isEqualTo(30);
    assertThat(AccountDeletionGracePeriod.standard().days()).isEqualTo(30);
    assertThat(AccountDeletionGracePeriod.standard().asDuration()).isEqualTo(Duration.ofDays(30));
    assertThat(new AccountLifecycleProperties(null, null).deletion().gracePeriod()).isEqualTo(AccountDeletionGracePeriod.standard());
  }

  @Test
  void bothBoundsAreAccepted() {
    assertThat(new AccountDeletionGracePeriod(1).days()).isEqualTo(1);
    assertThat(new AccountDeletionGracePeriod(365).days()).isEqualTo(365);
    assertThat(new AccountLifecycleProperties.Deletion(7).gracePeriod().days()).isEqualTo(7);
  }

  @Test
  void anythingOutsideTheBoundsIsRefused_bothAsAValueAndAsBoundConfiguration() {
    for (int days : new int[] {Integer.MIN_VALUE, -1, 0, 366, 10_000, Integer.MAX_VALUE}) {
      assertThatThrownBy(() -> new AccountDeletionGracePeriod(days)).as("%d days", days).isInstanceOf(IllegalArgumentException.class)
          .hasMessageContaining("grace-period-days");
      assertThatThrownBy(() -> new AccountLifecycleProperties.Deletion(days)).as("%d days", days).isInstanceOf(IllegalArgumentException.class);
    }
  }
}
