package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.error.PlatformException;
import org.junit.jupiter.api.Test;

/** Unit — batch identifiers are bounded, deterministic and never a SQL identifier or a label. */
class BatchIdTest {

  @Test
  void acceptsABoundedLowerCaseIdentifier() {
    assertThat(BatchId.of("w2c-init-2026-09").value()).isEqualTo("w2c-init-2026-09");
    assertThat(BatchId.of("  batch.01  ").value()).isEqualTo("batch.01");
  }

  @Test
  void rejectsMalformedValuesBeforeAnyDurableUse() {
    for (String bad :
        new String[] {
          null,
          "",
          "ab", // too short
          "a".repeat(65), // too long
          "Batch-01", // upper case
          "batch 01", // whitespace
          "-batch", // leading punctuation
          "batch;DROP", // SQL-ish
          "batch/../x",
          "batch\n01",
          "batch\"01"
        }) {
      assertThatThrownBy(() -> BatchId.of(bad))
          .as("batch id %s", bad)
          .isInstanceOf(PlatformException.class);
      assertThat(BatchId.isValid(bad)).isFalse();
    }
  }

  @Test
  void isValidMatchesTheConstructor() {
    assertThat(BatchId.isValid("existing-user-baseline")).isTrue();
    assertThat(BatchId.isValid("x")).isFalse();
  }
}
