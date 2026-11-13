package dev.kpssos.platform.app.questionbank;

import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityIntegrityException;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityUnavailableException;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.util.LinkedHashMap;
import java.util.Map;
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
 *       failed its own contract) also becomes the not-ready failure: its verdicts cannot be trusted either. It is a
 *       parity incident for the operator, so BEFORE mapping it the adapter emits the stable warn event {@value
 *       #INTEGRITY_EVENT} (bounded fields only: the number of requested ids, never an id or the shadow's message) and
 *       increments the OpenTelemetry counter {@value #INTEGRITY_METRIC} (no attribute beyond the bounded {@code
 *       port} label) — WAVE5_EXECUTION_BRIEF §7 W5-8 (c). The project's metrics run on OpenTelemetry, not Micrometer;
 *       no dependency is added;
 *   <li>a request the Knowledge Engine contract refuses (VALIDATION) propagates unchanged: the Question Bank only ever
 *       asks for 1-50 distinct lowercase ids, so that would be a programming error, not a state to paper over.
 * </ul>
 */
public final class KnowledgeEngineConceptUsabilityPort implements ConceptUsabilityPort {

  /** The stable structured-log event of a shadow integrity failure seen by the Question Bank port. */
  public static final String INTEGRITY_EVENT = "question_bank.concept_usability.integrity_failure";

  /** The OpenTelemetry counter of those failures (meter {@code dev.kpssos.platform.app.questionbank}). */
  public static final String INTEGRITY_METRIC = "question_bank.concept_usability.integrity_failures";

  private final ConceptUsabilityQueryService query;
  private final StructuredLogger log; // null only in the signal-free unit-test constructor
  private final LongCounter integrityFailures;

  /** The composition-root constructor: integrity failures are logged and counted. */
  public KnowledgeEngineConceptUsabilityPort(ConceptUsabilityQueryService query, StructuredLogger log, OpenTelemetry openTelemetry) {
    this.query = Objects.requireNonNull(query, "query");
    this.log = Objects.requireNonNull(log, "log");
    this.integrityFailures = counter(Objects.requireNonNull(openTelemetry, "openTelemetry"));
  }

  /** Adapter without operator signals (unit tests only; the composition root always passes a logger and telemetry). */
  public KnowledgeEngineConceptUsabilityPort(ConceptUsabilityQueryService query) {
    this.query = Objects.requireNonNull(query, "query");
    this.log = null;
    this.integrityFailures = counter(OpenTelemetry.noop());
  }

  private static LongCounter counter(OpenTelemetry openTelemetry) {
    return openTelemetry
        .getMeter("dev.kpssos.platform.app.questionbank")
        .counterBuilder(INTEGRITY_METRIC)
        .setDescription("Knowledge Engine shadow integrity failures seen by the Question Bank concept-usability port")
        .build();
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
      signalIntegrityFailure(request);
      ConceptUsabilityUnavailableException mapped =
          new ConceptUsabilityUnavailableException("the Knowledge Engine shadow failed an integrity check; no verdict is trusted");
      mapped.initCause(corrupt);
      throw mapped;
    }
  }

  private void signalIntegrityFailure(KeGetConceptUsabilityRequest request) {
    integrityFailures.add(1, Attributes.of(AttributeKey.stringKey("port"), "question_bank"));
    if (log != null) {
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("requested_concepts", request == null || request.getConceptIds() == null ? 0 : request.getConceptIds().size());
      fields.put("mapped_to", "not_ready");
      log.warn(INTEGRITY_EVENT, "Knowledge Engine shadow failed an integrity check; concept usability answered not-ready", fields);
    }
  }
}
