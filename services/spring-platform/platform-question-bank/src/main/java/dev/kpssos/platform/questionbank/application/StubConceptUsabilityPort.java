package dev.kpssos.platform.questionbank.application;

import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * STUB {@link ConceptUsabilityPort} for Wave 5 window W3 (brief C15: W5-J builds the real KE query
 * in parallel). It answers from a FIXED set of usable concept ids: an id in the set is {@code USABLE}
 * ({@code published}, no redirect), any other id is {@code UNKNOWN}; {@link #notReady()} answers
 * {@code SHADOW_NOT_READY} for every call. It never claims a concept the set does not hold, so it
 * fails closed by construction. Replace it with the W5-J KE-backed adapter at wiring time.
 */
public final class StubConceptUsabilityPort implements ConceptUsabilityPort {

  private final Set<String> usable;
  private final boolean ready;

  private StubConceptUsabilityPort(Set<UUID> usable, boolean ready) {
    TreeSet<String> ids = new TreeSet<>();
    for (UUID id : usable) ids.add(Objects.requireNonNull(id, "usable id").toString());
    this.usable = Set.copyOf(ids);
    this.ready = ready;
  }

  /** A ready stub whose usable concepts are exactly {@code usable}. */
  public static StubConceptUsabilityPort usable(Set<UUID> usable) {
    return new StubConceptUsabilityPort(usable, true);
  }

  /** A stub whose KE shadow is not ready: every call fails with {@code SHADOW_NOT_READY}. */
  public static StubConceptUsabilityPort notReady() {
    return new StubConceptUsabilityPort(Set.of(), false);
  }

  @Override
  public KeGetConceptUsabilityResponse getConceptUsability(KeGetConceptUsabilityRequest request) {
    if (!ready) {
      throw new ConceptUsabilityUnavailableException("SHADOW_NOT_READY");
    }
    List<KeConceptUsability> concepts = new ArrayList<>();
    for (String id : new TreeSet<>(request.getConceptIds())) {
      KeConceptUsability c = new KeConceptUsability();
      c.setConceptId(id);
      c.setRedirectToConceptId(null);
      if (usable.contains(id)) {
        c.setUsability(KeConceptUsabilityVerdict.USABLE);
        c.setLifecycleStatus(KeStatus.Published);
      } else {
        c.setUsability(KeConceptUsabilityVerdict.UNKNOWN);
      }
      concepts.add(c);
    }
    KeGetConceptUsabilityResponse response = new KeGetConceptUsabilityResponse();
    response.setAppliedSequence(0);
    response.setConcepts(concepts);
    return response;
  }
}
