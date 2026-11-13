package dev.kpssos.platform.questionbank.delivery;

import java.util.Objects;
import java.util.UUID;

/**
 * One learner-visible option: exactly {@code {id, text}} (contract {@code QuestionBankPublishedOption}). The id is the
 * deterministic position id of the stored order — it never encodes correctness — and there is no slot for a correctness
 * marker.
 */
public record DeliveryOption(UUID id, String text) {

  public DeliveryOption {
    Objects.requireNonNull(id, "id");
    if (text == null || text.isEmpty()) {
      throw new IllegalArgumentException("an option text must be non-empty");
    }
  }
}
