package dev.kpssos.platform.learning.port;

import java.util.Objects;

/**
 * The answer of {@link ConceptResolutionPort#conceptFanIn} (WAVE7_EXECUTION_BRIEF §2 T3): {@link Available} only for
 * the effective sealed mapping of its curriculum version and only when mapping readiness is READY for it; otherwise
 * {@link Unavailable} with {@link ResolutionOutcome#NOT_READY} or {@link ResolutionOutcome#NO_EFFECTIVE_MAPPING}, and
 * the caller writes or checks zero concept rows.
 */
public sealed interface ConceptFanInResult permits ConceptFanInResult.Available, ConceptFanInResult.Unavailable {

  record Available(ConceptFanIn fanIn) implements ConceptFanInResult {
    public Available {
      Objects.requireNonNull(fanIn, "fanIn");
    }
  }

  record Unavailable(ResolutionOutcome outcome) implements ConceptFanInResult {
    public Unavailable {
      Objects.requireNonNull(outcome, "outcome");
      if (outcome != ResolutionOutcome.NOT_READY && outcome != ResolutionOutcome.NO_EFFECTIVE_MAPPING) {
        throw new IllegalArgumentException("a fan-in is unavailable only as NOT_READY or NO_EFFECTIVE_MAPPING");
      }
    }
  }
}
