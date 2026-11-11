package dev.kpssos.platform.account.lazy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/** Wave 2 gap S3 — the lazy-initialization decision table, with no database. */
class LazyAccountStandingInitializerTest {

  private final AccountStandingRepository repo = mock(AccountStandingRepository.class);

  private static AccountStanding standing(UUID user, AccountStandingState state) {
    return new AccountStanding(user, state, 0, Instant.EPOCH, Instant.EPOCH);
  }

  @Test
  void anExistingStandingIsReturnedUnchanged_andThePortIsNeverConsulted() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion)));
    AtomicInteger asked = new AtomicInteger();
    LazyAccountStandingInitializer lazy =
        new LazyAccountStandingInitializer(repo, s -> {
          asked.incrementAndGet();
          return IdentityConfirmation.CONFIRMED;
        });

    LazyAccountStandingInitializer.Resolution r = lazy.resolve(user);

    assertThat(r.disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.EXISTING);
    assertThat(r.standing().orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(asked).hasValue(0);
    verify(repo, never()).bootstrapActive(any(), anyString());
  }

  @Test
  void onlyAConfirmedIdentityIsBootstrapped() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.empty());
    when(repo.bootstrapActive(user, LazyAccountStandingInitializer.REASON)).thenReturn(standing(user, AccountStandingState.Active));

    LazyAccountStandingInitializer.Resolution r =
        new LazyAccountStandingInitializer(repo, s -> IdentityConfirmation.CONFIRMED).resolve(user);

    assertThat(r.disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.ESTABLISHED);
    assertThat(r.denied()).isFalse();
  }

  @Test
  void unconfirmedIndeterminateNullAndAThrowingPortAllDenyWithNoWrite() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.empty());
    IdentityConfirmationPort[] ports = {
      s -> IdentityConfirmation.UNCONFIRMED,
      s -> IdentityConfirmation.INDETERMINATE,
      s -> null,
      s -> {
        throw new IllegalStateException("provider timeout");
      }
    };
    LazyAccountStandingInitializer.Disposition[] expected = {
      LazyAccountStandingInitializer.Disposition.DENIED_UNCONFIRMED,
      LazyAccountStandingInitializer.Disposition.DENIED_INDETERMINATE,
      LazyAccountStandingInitializer.Disposition.DENIED_INDETERMINATE,
      LazyAccountStandingInitializer.Disposition.DENIED_INDETERMINATE
    };
    for (int i = 0; i < ports.length; i++) {
      LazyAccountStandingInitializer.Resolution r = new LazyAccountStandingInitializer(repo, ports[i]).resolve(user);
      assertThat(r.disposition()).isEqualTo(expected[i]);
      assertThat(r.denied()).isTrue();
      assertThat(r.standing()).isEmpty();
    }
    verify(repo, never()).bootstrapActive(any(), anyString());
  }

  @Test
  void aNullOrNilSubjectIsRejected() {
    LazyAccountStandingInitializer lazy = new LazyAccountStandingInitializer(repo, s -> IdentityConfirmation.CONFIRMED);
    assertThatThrownBy(() -> lazy.resolve(null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> lazy.resolve(new UUID(0L, 0L))).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void aPortAnsweringForAnotherSubjectNeverMaterializesThatRow() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.of(standing(UUID.randomUUID(), AccountStandingState.Active)));
    when(repo.bootstrapActive(user, LazyAccountStandingInitializer.REASON)).thenReturn(standing(UUID.randomUUID(), AccountStandingState.Active));
    LazyAccountStandingInitializer lazy = new LazyAccountStandingInitializer(repo, s -> IdentityConfirmation.CONFIRMED);
    assertThatThrownBy(() -> lazy.resolve(user)).isInstanceOf(IllegalStateException.class);
  }
}
