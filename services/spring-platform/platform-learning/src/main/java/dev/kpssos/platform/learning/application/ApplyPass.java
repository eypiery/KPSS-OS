package dev.kpssos.platform.learning.application;

import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.PreparationScope;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

/**
 * One consumer pass (WAVE7_EXECUTION_BRIEF §4 W7-F): the mapping's {@code ConceptFanIn} is read ONCE per pass (T3) and a
 * learner's attribution once per pass. A new instance per {@code drainOnce}; not thread-safe (a pass is single-threaded).
 */
public final class ApplyPass {

  private final Map<UUID, ConceptFanInResult> fanIns = new HashMap<>();
  private final Map<UUID, PreparationScope> scopes = new HashMap<>();

  /** The fan-in of {@code mappingId}, read at most once in this pass. */
  public ConceptFanInResult fanIn(UUID mappingId, Function<UUID, ConceptFanInResult> reader) {
    return fanIns.computeIfAbsent(mappingId, reader);
  }

  /** The learner's attribution, read at most once in this pass. */
  public PreparationScope scope(UUID userId, Function<UUID, PreparationScope> reader) {
    return scopes.computeIfAbsent(userId, reader);
  }

  /** How many distinct mappings this pass read a fan-in for (tests). */
  public int fanInReads() {
    return fanIns.size();
  }
}
