package dev.kpssos.platform.foundation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.IdempotencyConflictException;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.foundation.idempotency.IdempotencyKey;
import dev.kpssos.platform.foundation.worker.WorkRetry;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/**
 * The pure-Java unit-test template: no Spring container, deterministic, exercising
 * technical value objects / primitives (no invented business domain).
 */
class FoundationUnitTemplateTest {

  @Test
  void errorTaxonomyMapsToStableStatusesAndCodes() {
    assertThat(new ValidationException("x").category().httpStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
    assertThat(new ForbiddenException("x").category().httpStatus()).isEqualTo(HttpStatus.FORBIDDEN);
    assertThat(new PlatformException(ErrorCategory.INTERNAL, "x").category().isServerFault()).isTrue();
    assertThat(new ForbiddenException("x").category().isServerFault()).isFalse();
    assertThat(ErrorCategory.VALIDATION.stableCode()).isEqualTo("BAD_REQUEST");
  }

  @Test
  void idempotencyKeyValidatesFormatAndLength() {
    assertThat(IdempotencyKey.parse("abc-123").value()).isEqualTo("abc-123");
    assertThatThrownBy(() -> IdempotencyKey.parse(null)).isInstanceOf(ValidationException.class);
    assertThatThrownBy(() -> IdempotencyKey.parse("has space")).isInstanceOf(ValidationException.class);
    assertThatThrownBy(() -> IdempotencyKey.parse("x".repeat(256))).isInstanceOf(ValidationException.class);
  }

  @Test
  void idempotencyConflictIsAConflictCategory() {
    assertThat(new IdempotencyConflictException("x").category()).isEqualTo(ErrorCategory.IDEMPOTENCY_CONFLICT);
    assertThat(new IdempotencyConflictException("x").category().httpStatus()).isEqualTo(HttpStatus.CONFLICT);
  }

  @Test
  void retryBackoffIsDeterministicMonotonicAndBounded() {
    assertThat(WorkRetry.computeDelayMs(1)).isEqualTo(WorkRetry.BASE_MS);
    assertThat(WorkRetry.computeDelayMs(2)).isEqualTo(2_000L);
    assertThat(WorkRetry.computeDelayMs(3)).isEqualTo(4_000L);
    assertThat(WorkRetry.computeDelayMs(999)).isLessThanOrEqualTo(WorkRetry.MAX_SINGLE_DELAY_MS);
    assertThat(WorkRetry.computeDelayMs(Integer.MAX_VALUE)).isLessThanOrEqualTo(WorkRetry.ABSOLUTE_CEILING_MS);
    assertThat(WorkRetry.clampMaxAttempts(null)).isEqualTo(WorkRetry.DEFAULT_MAX_ATTEMPTS);
    assertThat(WorkRetry.clampMaxAttempts(9999)).isEqualTo(WorkRetry.MAX_MAX_ATTEMPTS);
    assertThat(WorkRetry.clampMaxAttempts(0)).isEqualTo(WorkRetry.MIN_MAX_ATTEMPTS);
  }
}
