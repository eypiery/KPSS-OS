package dev.kpssos.platform.planner.application;

import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * W8-F — one consumer pass (WAVE8_EXECUTION_BRIEF §4 W8-F; the W7-F {@code ApplyPass} precedent): a learner's T8
 * attribution is read at most once per pass, and each T9 topic key at most once per pass and curriculum pin. A new
 * instance per {@code drainOnce}; not thread-safe (a pass is single-threaded).
 */
public final class PlannerApplyPass {

  private final Map<UUID, PlannerPreparationScope> scopes = new HashMap<>();
  private final Map<String, PlannerTopicResolution> resolutions = new HashMap<>();

  /** The learner's attribution, read at most once in this pass. */
  public PlannerPreparationScope scope(UUID userId, Function<UUID, PlannerPreparationScope> reader) {
    PlannerPreparationScope known = scopes.get(userId);
    if (known != null) {
      return known;
    }
    PlannerPreparationScope read = Objects.requireNonNull(reader.apply(userId), "attribution");
    scopes.put(userId, read);
    return read;
  }

  /** The resolution of one topic key at one curriculum pin, read at most once in this pass. */
  public PlannerTopicResolution resolution(UUID curriculumVersionId, String subjectKey, String topicKey, Supplier<PlannerTopicResolution> reader) {
    String key =
        curriculumVersionId + "\u0000" + (subjectKey == null ? "\u0001" : "\u0002" + subjectKey) + "\u0000" + topicKey;
    PlannerTopicResolution known = resolutions.get(key);
    if (known != null) {
      return known;
    }
    PlannerTopicResolution read = Objects.requireNonNull(reader.get(), "topic resolution");
    resolutions.put(key, read);
    return read;
  }

  /** How many distinct learners this pass read an attribution for (tests). */
  public int scopeReads() {
    return scopes.size();
  }
}
