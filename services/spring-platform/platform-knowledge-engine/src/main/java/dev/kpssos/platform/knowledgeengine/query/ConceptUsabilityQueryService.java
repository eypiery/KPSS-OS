package dev.kpssos.platform.knowledgeengine.query;

import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.knowledgeengine.domain.ConceptLifecycleInvariants;
import dev.kpssos.platform.knowledgeengine.domain.ConceptLifecycleInvariants.RedirectResolution;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * W5-J — the in-process port behind {@code knowledgeEngine.getConceptUsability} v1 (TRANSPORT NOT BOUND
 * in Wave 5): for a bounded set of concept ids, the lifecycle status, the single-hop redirect target and
 * the usability verdict, answered from the Spring KE shadow. Speaks the GENERATED contract types only,
 * so a consumer (the Curriculum {@code ConceptCatalogView} adapter) needs no Knowledge Engine class.
 *
 * <p>LOCAL EVIDENCE ONLY: Core stays the KE authority; a verdict here seals nothing on its own.
 *
 * <p>Behaviour, in order:
 *
 * <ol>
 *   <li>a malformed request (not 1–500 distinct lowercase UUIDs) is refused with {@link
 *       ConceptUsabilityRequestRejectedException} (VALIDATION) — nothing is read;
 *   <li>if the shadow is not ready the query fails with {@link ConceptUsabilityUnavailableException}
 *       ({@code SHADOW_NOT_READY}) — never an UNKNOWN that could be mistaken for "no such concept";
 *   <li>each id gets exactly one entry, ascending by lowercase id text: UNKNOWN (no status, null
 *       redirect) if the shadow does not know it; otherwise its status, its direct redirect target and
 *       the verdict ({@code USABLE} iff {@code published} and not redirected);
 *   <li>the redirect is resolved through B's {@link ConceptLifecycleInvariants#resolveRedirectChain}:
 *       Core's M-09 rule keeps every chain at ONE hop, so a longer chain or a cycle is corrupt state and
 *       fails closed ({@link ConceptUsabilityIntegrityException});
 *   <li>the response is checked against the contract predicate before it is returned (fail closed).
 * </ol>
 */
public final class ConceptUsabilityQueryService {

  private final ConceptUsabilityReadModel readModel;

  public ConceptUsabilityQueryService(ConceptUsabilityReadModel readModel) {
    this.readModel = Objects.requireNonNull(readModel, "readModel");
  }

  /**
   * @throws ConceptUsabilityRequestRejectedException the request is malformed (VALIDATION)
   * @throws ConceptUsabilityUnavailableException the shadow is not ready ({@code SHADOW_NOT_READY})
   * @throws ConceptUsabilityIntegrityException the shadow holds a state Core's invariants forbid
   */
  public KeGetConceptUsabilityResponse getConceptUsability(KeGetConceptUsabilityRequest request) {
    List<String> violations = ConceptUsabilityContract.requestViolations(request);
    if (!violations.isEmpty()) throw new ConceptUsabilityRequestRejectedException(violations);

    List<String> ids = new ArrayList<>(request.getConceptIds());
    ids.sort(String::compareTo);
    Set<String> asked = new LinkedHashSet<>(ids);

    ConceptUsabilitySnapshot snapshot =
        readModel.read(Set.copyOf(asked)).orElseThrow(() -> new ConceptUsabilityUnavailableException(KeConceptUsabilityFailureCode.SHADOWNOTREADY));

    List<KeConceptUsability> concepts = new ArrayList<>(ids.size());
    for (String id : ids) concepts.add(answer(id, snapshot));

    KeGetConceptUsabilityResponse response = new KeGetConceptUsabilityResponse();
    response.setAppliedSequence(snapshot.appliedSequence());
    response.setConcepts(List.copyOf(concepts));

    List<String> broken = ConceptUsabilityContract.responseViolationsFor(request, response);
    if (!broken.isEmpty()) {
      throw new ConceptUsabilityIntegrityException("concept usability response refused by its own contract: " + String.join("; ", broken));
    }
    return response;
  }

  private static KeConceptUsability answer(String id, ConceptUsabilitySnapshot snapshot) {
    KeConceptUsability entry = new KeConceptUsability();
    entry.setConceptId(id);
    String wireStatus = snapshot.lifecycleStatusById().get(id);
    if (wireStatus == null) {
      entry.setUsability(KeConceptUsabilityVerdict.UNKNOWN);
      entry.setLifecycleStatus(null);
      entry.setRedirectToConceptId(null);
      return entry;
    }
    KeStatus status = status(id, wireStatus);
    String redirect = redirectTarget(id, snapshot);
    entry.setLifecycleStatus(status);
    entry.setRedirectToConceptId(redirect);
    entry.setUsability(ConceptUsabilityContract.verdict(status, redirect));
    return entry;
  }

  private static KeStatus status(String id, String wireStatus) {
    try {
      return KeStatus.fromWire(wireStatus);
    } catch (IllegalArgumentException e) {
      throw new ConceptUsabilityIntegrityException("concept " + id + " has a lifecycle status outside KeStatus");
    }
  }

  /**
   * The DIRECT ({@code concept_redirect.to_concept_id}) target — the contract's single-hop answer — after
   * walking the whole chain to prove it ends. Only a cycle is corrupt state: a chain of any length that
   * ends is a legal Core state (Core flattens a new redirect's target but never re-points older rows that
   * already pointed at its source), so the caller is told NOT_USABLE plus the direct target and re-asks.
   */
  private static String redirectTarget(String id, ConceptUsabilitySnapshot snapshot) {
    RedirectResolution resolution = ConceptLifecycleInvariants.resolveRedirectChain(id, snapshot.redirects()::get);
    if (resolution instanceof RedirectResolution.None) return null;
    if (resolution instanceof RedirectResolution.Cycle cycle) {
      throw new ConceptUsabilityIntegrityException("concept " + id + " sits on a redirect cycle " + cycle.path() + " (M-09 forbids cycles)");
    }
    String direct = snapshot.redirects().get(id);
    if (!ConceptUsabilityContract.isLowerUuid(direct)) {
      throw new ConceptUsabilityIntegrityException("concept " + id + " redirects to a malformed id");
    }
    return direct;
  }
}
