package dev.kpssos.platform.knowledgeengine.query;

import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * The predicate guarantees of {@code knowledgeEngine.getConceptUsability} v1 over the GENERATED contract
 * types — the Java mirror of {@code isKeGetConceptUsabilityRequest}, {@code isKeGetConceptUsabilityResponse},
 * {@code isKeConceptUsabilityResponseFor} and {@code keConceptUsabilityVerdict} in {@code
 * packages/contracts/src/knowledge-engine-contracts.ts}. The bare JSON Schema cannot express the verdict
 * rule, the ascending order or "exactly the requested set"; these checks can, and the golden's {@code
 * rejectedRequests} / {@code rejectedResponses} prove each one bites.
 *
 * <p>Every method returns the list of violations (empty = valid), in a stable order, so a refusal names
 * what is wrong instead of a bare {@code false}.
 */
public final class ConceptUsabilityContract {

  /** {@code KeLowerUuid}: canonical lowercase hyphenated UUID text — uppercase is refused, never folded. */
  public static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  /** {@code conceptIds.maxItems} (and {@code concepts.maxItems}). */
  public static final int MAX_IDS = 500;

  /** The TypeScript reader bounds {@code appliedSequence} to {@code Number.MAX_SAFE_INTEGER}. */
  public static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

  private ConceptUsabilityContract() {}

  /**
   * The verdict rule: {@code USABLE} iff known, {@code published} and not redirected; {@code NOT_USABLE}
   * iff known otherwise; {@code UNKNOWN} iff unknown ({@code lifecycleStatus == null}).
   */
  public static KeConceptUsabilityVerdict verdict(KeStatus lifecycleStatus, String redirectToConceptId) {
    if (lifecycleStatus == null) return KeConceptUsabilityVerdict.UNKNOWN;
    return lifecycleStatus == KeStatus.Published && redirectToConceptId == null
        ? KeConceptUsabilityVerdict.USABLE
        : KeConceptUsabilityVerdict.NOTUSABLE;
  }

  public static boolean isLowerUuid(String value) {
    return value != null && LOWER_UUID.matcher(value).matches();
  }

  /** A malformed request is a VALIDATION failure: 1–500 distinct lowercase UUIDs. */
  public static List<String> requestViolations(KeGetConceptUsabilityRequest request) {
    List<String> violations = new ArrayList<>();
    if (request == null) {
      violations.add("request is required");
      return violations;
    }
    List<String> ids = request.getConceptIds();
    if (ids == null) {
      violations.add("conceptIds is required");
      return violations;
    }
    if (ids.isEmpty()) violations.add("conceptIds must hold at least 1 id");
    if (ids.size() > MAX_IDS) violations.add("conceptIds must hold at most " + MAX_IDS + " ids (got " + ids.size() + ")");
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < ids.size(); i++) {
      String id = ids.get(i);
      if (!isLowerUuid(id)) {
        violations.add("conceptIds[" + i + "] is not a lowercase UUID");
      } else if (!seen.add(id)) {
        violations.add("conceptIds[" + i + "] repeats " + id);
      }
    }
    return violations;
  }

  /** A response is valid on its own: each entry internally consistent, entries strictly ascending by id. */
  public static List<String> responseViolations(KeGetConceptUsabilityResponse response) {
    List<String> violations = new ArrayList<>();
    if (response == null) {
      violations.add("response is required");
      return violations;
    }
    if (response.getAppliedSequence() < 0 || response.getAppliedSequence() > MAX_SAFE_INTEGER) {
      violations.add("appliedSequence is out of range");
    }
    List<KeConceptUsability> concepts = response.getConcepts();
    if (concepts == null) {
      violations.add("concepts is required");
      return violations;
    }
    if (concepts.size() > MAX_IDS) violations.add("concepts must hold at most " + MAX_IDS + " entries");
    String previous = null;
    for (int i = 0; i < concepts.size(); i++) {
      KeConceptUsability c = concepts.get(i);
      String at = "concepts[" + i + "]";
      if (c == null) {
        violations.add(at + " is null");
        continue;
      }
      if (!isLowerUuid(c.getConceptId())) violations.add(at + ".conceptId is not a lowercase UUID");
      if (c.getUsability() == null) violations.add(at + ".usability is required");
      String redirect = c.getRedirectToConceptId();
      if (redirect != null && !isLowerUuid(redirect)) violations.add(at + ".redirectToConceptId is not a lowercase UUID or null");
      if (c.getUsability() == KeConceptUsabilityVerdict.UNKNOWN && redirect != null) {
        violations.add(at + " is UNKNOWN but carries a redirect");
      }
      if (c.getUsability() != null && verdict(c.getLifecycleStatus(), redirect) != c.getUsability()) {
        violations.add(at + ".usability " + c.getUsability().wireValue() + " contradicts the verdict rule");
      }
      String id = c.getConceptId();
      if (id != null && previous != null && previous.compareTo(id) >= 0) {
        violations.add(at + ".conceptId is not strictly ascending");
      }
      if (id != null) previous = id;
    }
    return violations;
  }

  /** {@link #responseViolations} plus: the response answers EXACTLY the requested ids, never more, never fewer. */
  public static List<String> responseViolationsFor(KeGetConceptUsabilityRequest request, KeGetConceptUsabilityResponse response) {
    List<String> violations = new ArrayList<>(responseViolations(response));
    if (response == null || response.getConcepts() == null || request == null || request.getConceptIds() == null) {
      if (violations.isEmpty()) violations.add("request and response are required");
      return violations;
    }
    List<String> asked = new ArrayList<>(request.getConceptIds());
    asked.sort(String::compareTo);
    List<String> answered = new ArrayList<>();
    for (KeConceptUsability c : response.getConcepts()) answered.add(c == null ? null : c.getConceptId());
    if (!asked.equals(answered)) violations.add("the response does not answer exactly the requested ids");
    return violations;
  }
}
