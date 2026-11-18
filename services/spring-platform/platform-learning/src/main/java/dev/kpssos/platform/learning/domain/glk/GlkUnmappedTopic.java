package dev.kpssos.platform.learning.domain.glk;

import java.util.Objects;

/**
 * W7-D1 — a legacy topic row whose resolution is not {@link GlkTopicOutcome#MAPPED}: counted for quarantine ({@code
 * learning_unmapped}), never dropped and never guessed (D-W7-12).
 */
public record GlkUnmappedTopic(String legacyTopicKey, GlkTopicOutcome outcome) {

  public GlkUnmappedTopic {
    Objects.requireNonNull(legacyTopicKey, "legacyTopicKey");
    Objects.requireNonNull(outcome, "outcome");
    if (outcome == GlkTopicOutcome.MAPPED) throw new IllegalArgumentException("a MAPPED topic is not unmapped");
  }
}
