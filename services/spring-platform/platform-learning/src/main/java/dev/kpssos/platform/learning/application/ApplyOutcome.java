package dev.kpssos.platform.learning.application;

import dev.kpssos.platform.learning.store.ShadowCursorStore.IncidentKind;
import java.util.List;
import java.util.Objects;

/**
 * The outcome of applying ONE {@code learning_fact_stream} fact as one §C5 operation (WAVE7_EXECUTION_BRIEF §4 W7-F).
 * {@link Applied} carries the T20 receipt data; {@link Rejected} is a typed incident (keys and codes only, never row
 * values) whose writes the consumer rolls back to its savepoint before halting the learner's stream.
 */
public sealed interface ApplyOutcome permits ApplyOutcome.Applied, ApplyOutcome.Rejected {

  /**
   * The fact was applied.
   *
   * @param affectedTopicKeys the pre-image and post-image legacy topic keys of a {@code study.session.state.changed} or
   *     konu {@code sr.item.state.changed} fact (distinct, at most 2; T20); empty for every other fact
   */
  record Applied(List<String> affectedTopicKeys) implements ApplyOutcome {
    public Applied {
      affectedTopicKeys = List.copyOf(Objects.requireNonNull(affectedTopicKeys, "affectedTopicKeys"));
      if (affectedTopicKeys.size() > 2) {
        throw new IllegalArgumentException("at most the pre-image and the post-image topic");
      }
    }
  }

  /**
   * The fact could not be applied: a typed incident.
   *
   * @param kind the V019 incident kind
   * @param detail a fixed explanation (no row values)
   * @param refs the legacy keys involved (ids, topic keys), at most 200
   */
  record Rejected(IncidentKind kind, String detail, List<String> refs) implements ApplyOutcome {
    public Rejected {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(detail, "detail");
      refs = List.copyOf(Objects.requireNonNull(refs, "refs"));
    }
  }
}
