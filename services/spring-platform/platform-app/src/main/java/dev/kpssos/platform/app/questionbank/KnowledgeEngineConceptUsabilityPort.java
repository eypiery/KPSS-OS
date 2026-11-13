package dev.kpssos.platform.app.questionbank;

import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityIntegrityException;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityUnavailableException;
import java.util.Objects;

/**
 * The composition-root adapter of the Question Bank's {@link ConceptUsabilityPort} onto the Knowledge Engine's
 * in-process {@link ConceptUsabilityQueryService} (W5-J; WAVE5_EXECUTION_BRIEF §7 W3-9). It replaces the W5-L {@code
 * StubConceptUsabilityPort} whenever the Knowledge Engine context is wired. Both sides speak only the GENERATED
 * {@code knowledgeEngine.getConceptUsability} v1 types, so the request and the response pass through unchanged.
 *
 * <p>Failure mapping (fail closed: nothing is ever treated as usable on a failure):
 *
 * <ul>
 *   <li>the Knowledge Engine {@code ConceptUsabilityUnavailableException} ({@code SHADOW_NOT_READY}) becomes the port's
 *       not-ready failure, the Question Bank {@link ConceptUsabilityUnavailableException}, carrying the contract failure
 *       code as its message;
 *   <li>a {@link ConceptUsabilityIntegrityException} (the shadow holds a state Core's invariants forbid, or the answer
 *       failed its own contract) also becomes the not-ready failure: its verdicts cannot be trusted either;
 *   <li>a request the Knowledge Engine contract refuses (VALIDATION) propagates unchanged: the Question Bank only ever
 *       asks for 1-50 distinct lowercase ids, so that would be a programming error, not a state to paper over.
 * </ul>
 */
public final class KnowledgeEngineConceptUsabilityPort implements ConceptUsabilityPort {

  private final ConceptUsabilityQueryService query;

  public KnowledgeEngineConceptUsabilityPort(ConceptUsabilityQueryService query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  @Override
  public KeGetConceptUsabilityResponse getConceptUsability(KeGetConceptUsabilityRequest request) {
    try {
      return query.getConceptUsability(request);
    } catch (dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityUnavailableException notReady) {
      ConceptUsabilityUnavailableException mapped = new ConceptUsabilityUnavailableException(notReady.failureCode().wireValue());
      mapped.initCause(notReady);
      throw mapped;
    } catch (ConceptUsabilityIntegrityException corrupt) {
      ConceptUsabilityUnavailableException mapped =
          new ConceptUsabilityUnavailableException("the Knowledge Engine shadow failed an integrity check; no verdict is trusted");
      mapped.initCause(corrupt);
      throw mapped;
    }
  }
}
