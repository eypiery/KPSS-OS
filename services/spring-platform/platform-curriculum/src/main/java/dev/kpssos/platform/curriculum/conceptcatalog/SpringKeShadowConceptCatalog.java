package dev.kpssos.platform.curriculum.conceptcatalog;

import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.curriculum.ConceptCatalogView;
import dev.kpssos.platform.curriculum.ConceptUsability;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * W5-J — the {@link ConceptCatalogView} adapter that answers from the Spring Knowledge Engine SHADOW
 * through the published {@code knowledgeEngine.getConceptUsability} v1 query. It speaks the GENERATED
 * contract types only ({@code dev.kpssos.contracts.generated}); it never sees a Knowledge Engine class,
 * table or repository, so Curriculum Registry's "no Knowledge Engine dependency" boundary holds. The
 * query reaches it through the consumer-owned {@link UsabilityQuery} port; whoever assembles the two
 * contexts binds that port to the KE query service.
 *
 * <p>LOCAL EVIDENCE ONLY (Wave 5): Core stays the Knowledge Engine authority. The label {@value #LABEL}
 * is recorded on every seal validated through this view, so its provenance is never ambiguous.
 *
 * <p>Mapping onto the consumer-owned vocabulary:
 *
 * <ul>
 *   <li>{@code USABLE} → {@link ConceptUsability#USABLE};
 *   <li>{@code NOT_USABLE} (not {@code published}, or redirected) → {@link ConceptUsability#NOT_USABLE}
 *       — a redirected id is never followed silently: the mapping must be re-pointed and re-validated;
 *   <li>{@code UNKNOWN} → {@link Optional#empty()}.
 * </ul>
 *
 * <p>FAIL CLOSED, never "unknown by accident":
 *
 * <ul>
 *   <li>{@code SHADOW_NOT_READY} surfaces as {@link CatalogNotReadyException} — the contract forbids
 *       treating any id as unknown then, so this view throws instead of answering;
 *   <li>a response that breaks the contract (an entry missing, an extra or repeated id, a verdict that
 *       contradicts the status / redirect, an UNKNOWN that carries a status or redirect) is refused with
 *       {@link IllegalStateException}; nothing from it is cached.
 * </ul>
 *
 * <p>{@link #prefetch} answers many ids in batches of at most {@value #MAX_IDS_PER_QUERY} (the contract
 * bound) so a whole mapping is validated with few queries; {@link #usability} answers from that cache or
 * asks for the single id. An instance is a short-lived, per-validation view: it never refreshes a cached
 * verdict.
 *
 * <p>WATERMARKS: every answer carries the shadow's {@code appliedSequence}, and the verdicts one instance
 * caches may come from several queries (prefetch over more than {@value #MAX_IDS_PER_QUERY} ids, or a
 * {@link #usability} miss) taken at different watermarks if the shadow advances in between. The view
 * therefore keeps the lowest and highest watermark it has accepted ({@link #minAppliedSequence}, {@link
 * #maxAppliedSequence}); {@link #answeredAtOneWatermark} tells a caller whether every cached verdict
 * describes the same shadow instant. Prefetching a mapping's ids up front keeps the spread small.
 */
public final class SpringKeShadowConceptCatalog implements ConceptCatalogView {

  /** The provenance label recorded on a seal validated through this view. */
  public static final String LABEL = "spring-ke-shadow";

  /** {@code conceptIds.maxItems} of the query contract. */
  public static final int MAX_IDS_PER_QUERY = 500;

  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  /**
   * The consumer-owned port onto {@code knowledgeEngine.getConceptUsability} v1 (TRANSPORT NOT BOUND in
   * Wave 5: an in-process call). An implementation must signal {@code SHADOW_NOT_READY} by throwing
   * {@link CatalogNotReadyException}; any other exception propagates unchanged and fails the validation.
   */
  @FunctionalInterface
  public interface UsabilityQuery {
    KeGetConceptUsabilityResponse query(KeGetConceptUsabilityRequest request);
  }

  /** The query's typed failure ({@code SHADOW_NOT_READY}): no verdict, known or unknown, may be inferred. */
  public static final class CatalogNotReadyException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final KeConceptUsabilityFailureCode failureCode;

    public CatalogNotReadyException(KeConceptUsabilityFailureCode failureCode) {
      super("catalog '" + LABEL + "' cannot answer: " + Objects.requireNonNull(failureCode, "failureCode").wireValue());
      this.failureCode = failureCode;
    }

    public KeConceptUsabilityFailureCode failureCode() {
      return failureCode;
    }
  }

  private final UsabilityQuery query;
  private final Map<UUID, Optional<ConceptUsability>> answered = new HashMap<>();
  private long lastAppliedSequence = -1;
  private long minAppliedSequence = -1;
  private long maxAppliedSequence = -1;

  public SpringKeShadowConceptCatalog(UsabilityQuery query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  @Override
  public String catalogLabel() {
    return LABEL;
  }

  @Override
  public synchronized Optional<ConceptUsability> usability(UUID conceptId) {
    Objects.requireNonNull(conceptId, "conceptId");
    Optional<ConceptUsability> cached = answered.get(conceptId);
    if (cached != null) return cached;
    ask(List.of(conceptId));
    return answered.get(conceptId);
  }

  /**
   * Answers every id of {@code conceptIds} not yet answered, in batches of at most {@value
   * #MAX_IDS_PER_QUERY}, and caches the verdicts for {@link #usability}.
   *
   * @return the verdict per requested id (empty = UNKNOWN to the shadow)
   * @throws CatalogNotReadyException the shadow is not ready
   * @throws IllegalStateException a response broke the query contract
   */
  public synchronized Map<UUID, Optional<ConceptUsability>> prefetch(Collection<UUID> conceptIds) {
    Objects.requireNonNull(conceptIds, "conceptIds");
    Set<UUID> distinct = new LinkedHashSet<>();
    for (UUID id : conceptIds) distinct.add(Objects.requireNonNull(id, "concept id"));
    List<UUID> missing = new ArrayList<>();
    for (UUID id : distinct) if (!answered.containsKey(id)) missing.add(id);
    for (int from = 0; from < missing.size(); from += MAX_IDS_PER_QUERY) {
      ask(missing.subList(from, Math.min(missing.size(), from + MAX_IDS_PER_QUERY)));
    }
    Map<UUID, Optional<ConceptUsability>> result = new HashMap<>();
    for (UUID id : distinct) result.put(id, answered.get(id));
    return Map.copyOf(result);
  }

  /** The shadow watermark of the most recent answer, if any query has been answered yet. */
  public synchronized OptionalLong lastAppliedSequence() {
    return lastAppliedSequence < 0 ? OptionalLong.empty() : OptionalLong.of(lastAppliedSequence);
  }

  /** The lowest shadow watermark among the answers this view has accepted, if any. */
  public synchronized OptionalLong minAppliedSequence() {
    return minAppliedSequence < 0 ? OptionalLong.empty() : OptionalLong.of(minAppliedSequence);
  }

  /** The highest shadow watermark among the answers this view has accepted, if any. */
  public synchronized OptionalLong maxAppliedSequence() {
    return maxAppliedSequence < 0 ? OptionalLong.empty() : OptionalLong.of(maxAppliedSequence);
  }

  /**
   * True iff every answer this view has accepted came back at the same shadow watermark (vacuously true
   * before the first answer); false means its cached verdicts mix shadow instants.
   */
  public synchronized boolean answeredAtOneWatermark() {
    return minAppliedSequence == maxAppliedSequence;
  }

  private void ask(List<UUID> ids) {
    List<String> asked = new ArrayList<>(ids.size());
    for (UUID id : ids) asked.add(id.toString()); // UUID.toString() is the canonical lowercase text
    KeGetConceptUsabilityRequest request = new KeGetConceptUsabilityRequest();
    request.setConceptIds(List.copyOf(asked));

    KeGetConceptUsabilityResponse response = query.query(request);
    Map<UUID, Optional<ConceptUsability>> verdicts = verify(asked, response);
    answered.putAll(verdicts);
    long applied = response.getAppliedSequence();
    lastAppliedSequence = applied;
    minAppliedSequence = minAppliedSequence < 0 ? applied : Math.min(minAppliedSequence, applied);
    maxAppliedSequence = Math.max(maxAppliedSequence, applied);
  }

  /** Checks the response against the query contract for THIS request; only a fully valid one is used. */
  private static Map<UUID, Optional<ConceptUsability>> verify(List<String> asked, KeGetConceptUsabilityResponse response) {
    if (response == null || response.getConcepts() == null) throw refused("no response");
    if (response.getAppliedSequence() < 0) throw refused("a negative appliedSequence");
    List<String> expected = new ArrayList<>(asked);
    expected.sort(String::compareTo);
    List<KeConceptUsability> concepts = response.getConcepts();
    if (concepts.size() != expected.size()) throw refused(concepts.size() + " entries for " + expected.size() + " requested ids");

    Map<UUID, Optional<ConceptUsability>> verdicts = new HashMap<>();
    for (int i = 0; i < concepts.size(); i++) {
      KeConceptUsability c = concepts.get(i);
      if (c == null || !expected.get(i).equals(c.getConceptId())) throw refused("entry " + i + " is not the requested id in ascending order");
      String redirect = c.getRedirectToConceptId();
      if (redirect != null && !LOWER_UUID.matcher(redirect).matches()) throw refused("a malformed redirect target for " + c.getConceptId());
      KeConceptUsabilityVerdict verdict = c.getUsability();
      if (verdict == null || verdict != expectedVerdict(c.getLifecycleStatus(), redirect)) {
        throw refused("a verdict for " + c.getConceptId() + " that contradicts its status / redirect");
      }
      if (verdict == KeConceptUsabilityVerdict.UNKNOWN && redirect != null) throw refused("an UNKNOWN entry with a redirect");
      verdicts.put(UUID.fromString(c.getConceptId()), map(verdict));
    }
    return verdicts;
  }

  /** The contract's verdict rule: USABLE iff known, published and not redirected; UNKNOWN iff no status. */
  private static KeConceptUsabilityVerdict expectedVerdict(KeStatus status, String redirect) {
    if (status == null) return KeConceptUsabilityVerdict.UNKNOWN;
    return status == KeStatus.Published && redirect == null ? KeConceptUsabilityVerdict.USABLE : KeConceptUsabilityVerdict.NOTUSABLE;
  }

  private static Optional<ConceptUsability> map(KeConceptUsabilityVerdict verdict) {
    return switch (verdict) {
      case USABLE -> Optional.of(ConceptUsability.USABLE);
      case NOTUSABLE -> Optional.of(ConceptUsability.NOT_USABLE);
      case UNKNOWN -> Optional.empty();
    };
  }

  private static IllegalStateException refused(String what) {
    return new IllegalStateException("catalog '" + LABEL + "' refused a concept usability response: " + what);
  }
}
