package dev.kpssos.platform.knowledgeengine.application.review;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * A RECORDED validation run — one {@code validation_result} row of a fact's {@code validationResults} — re-evaluated over
 * the mirror's rule registry (W5-G2: "gates evaluated over the fact's recorded validationResults"; the validation engine
 * itself is not ported in Wave 5, brief risk 9).
 *
 * <p>What the recorded row lets Spring prove, exactly as Core's pure {@code ValidationPipeline.run} decides it
 * ({@code src/domain/knowledge-engine/validation/engine.ts}, {@code executor.ts}):
 *
 * <ul>
 *   <li>every violated code is a registry rule, and the row carries one locus per code;
 *   <li>{@code overall} is {@code computeKind} of the codes' registry categories (any mandatory → {@code fail}, else any
 *       warning → {@code warn}, else {@code pass});
 *   <li>every violation belongs to a level the phase evaluates (a level runner only reports rules of its own level);
 *   <li>the levels the run could NOT evaluate ({@code notEvaluated}, which {@code validation_result} has no column for)
 *       are reconstructed from the codes: after a mandatory L1 failure every later phase level is blocked; after a
 *       mandatory L4 failure the L4-dependent levels (L5, L3) are blocked.
 * </ul>
 *
 * The result feeds B's {@link ReviewGates} (EX-1 / EX-4 / EX-7), the same pure gate logic the W5-B differential corpus
 * pins to Core. A disagreement is a domain-rule divergence; a malformed row is an invalid fact.
 */
final class RecordedValidation {

  /** Core {@code LEVEL_ORDER} (evaluation order). */
  private static final List<String> LEVEL_ORDER =
      List.of("L1_SYNTAX", "L2_STRUCTURE", "L4_REFERENCE", "L5_GRAPH", "L3_SEMANTIC", "L6_PEDAGOGICAL", "L7_EDITORIAL", "L8_AI", "L9_GOVERNANCE");

  /** Core {@code PHASE_LEVELS}. */
  static final Map<String, Set<String>> PHASE_LEVELS =
      Map.of(
          "draft", Set.of("L1_SYNTAX", "L2_STRUCTURE", "L8_AI"),
          "review", Set.of("L1_SYNTAX", "L2_STRUCTURE", "L4_REFERENCE", "L5_GRAPH", "L3_SEMANTIC", "L6_PEDAGOGICAL", "L7_EDITORIAL", "L8_AI"),
          "publish",
              Set.of("L1_SYNTAX", "L2_STRUCTURE", "L4_REFERENCE", "L5_GRAPH", "L3_SEMANTIC", "L6_PEDAGOGICAL", "L7_EDITORIAL", "L8_AI", "L9_GOVERNANCE"),
          "update",
              Set.of("L1_SYNTAX", "L2_STRUCTURE", "L4_REFERENCE", "L5_GRAPH", "L3_SEMANTIC", "L6_PEDAGOGICAL", "L7_EDITORIAL", "L8_AI", "L9_GOVERNANCE"),
          "deprecate", Set.of("L4_REFERENCE", "L9_GOVERNANCE"));

  /** Core {@code L4_DEPENDENT_LEVELS}. */
  private static final Set<String> L4_DEPENDENT_LEVELS = Set.of("L5_GRAPH", "L3_SEMANTIC");

  /** A recorded row the registry does not support, or that Core's engine could not have produced. */
  static final class Divergence extends RuntimeException {
    private static final long serialVersionUID = 1L;

    Divergence(String detail) {
      super(detail, null, false, false);
    }
  }

  /** The recorded {@code validation_result} columns the gates need. */
  record Row(String id, String entityRef, String version, String overall, List<String> violatedCodes, List<String> loci) {}

  private RecordedValidation() {}

  /** Reads one {@code validationResults[]} entry (the fact's camelCase shape). */
  static Row row(ObjectNode recorded) {
    return new Row(
        text(recorded, "id"),
        text(recorded, "entityRef"),
        textOrNull(recorded, "version"),
        text(recorded, "overall"),
        texts(recorded, "violatedCodes"),
        texts(recorded, "loci"));
  }

  /**
   * Verifies {@code row} against the registry and returns the run as B's gate input.
   *
   * @param phase the phase the run evaluated (from the op's input)
   * @throws Divergence when Core's engine could not have recorded this row under this registry and phase
   */
  static ReviewGates.RecordedValidationRun evaluate(Row row, String phase, ValidationRuleRegistry registry) {
    return evaluate(row, phase, registry.rules(row.violatedCodes()));
  }

  /** {@link #evaluate(Row, String, ValidationRuleRegistry)} over an already-read registry slice (pure). */
  static ReviewGates.RecordedValidationRun evaluate(Row row, String phase, Map<String, ValidationRuleRegistry.Rule> rules) {
    Set<String> phaseLevels = PHASE_LEVELS.get(phase);
    if (phaseLevels == null) {
      throw new InvalidLegacyFactException("unknown validation phase " + phase);
    }
    if (row.violatedCodes().size() != row.loci().size()) {
      throw new Divergence("validation_result carries " + row.violatedCodes().size() + " codes but " + row.loci().size() + " loci");
    }

    List<ReviewGates.RecordedViolation> violations = new ArrayList<>();
    Map<String, Boolean> mandatoryFailureByLevel = new HashMap<>();
    boolean anyMandatory = false;
    boolean anyWarning = false;
    for (String code : row.violatedCodes()) {
      ValidationRuleRegistry.Rule rule = rules.get(code);
      if (rule == null) {
        throw new Divergence("validation_result names " + code + ", which the mirror's rule registry does not hold");
      }
      violations.add(new ReviewGates.RecordedViolation(code, rule.category()));
      anyMandatory |= "mandatory".equals(rule.category());
      anyWarning |= "warning".equals(rule.category());
      if ("mandatory".equals(rule.category())) {
        mandatoryFailureByLevel.put(rule.level(), true);
      }
    }
    String kind = anyMandatory ? "fail" : anyWarning ? "warn" : "pass";
    if (!kind.equals(row.overall())) {
      throw new Divergence("validation_result.overall is " + row.overall() + ", the registry categories of its codes make it " + kind);
    }

    // notEvaluated, reconstructed exactly like ValidationPipeline.run
    List<ReviewGates.RecordedNotEvaluated> notEvaluated = new ArrayList<>();
    Map<String, Boolean> evaluated = new HashMap<>();
    boolean globalBlocked = false;
    boolean l4Blocked = false;
    for (String level : LEVEL_ORDER) {
      if (!phaseLevels.contains(level)) {
        continue;
      }
      if (globalBlocked || (L4_DEPENDENT_LEVELS.contains(level) && l4Blocked)) {
        notEvaluated.add(new ReviewGates.RecordedNotEvaluated(level));
        continue;
      }
      evaluated.put(level, true);
      if (mandatoryFailureByLevel.containsKey(level)) {
        if ("L1_SYNTAX".equals(level)) {
          globalBlocked = true;
        } else if ("L4_REFERENCE".equals(level)) {
          l4Blocked = true;
        }
      }
    }
    for (String code : row.violatedCodes()) {
      String level = rules.get(code).level();
      if (!evaluated.containsKey(level)) {
        throw new Divergence("validation_result names " + code + " of " + level + ", a level the " + phase + " run did not evaluate");
      }
    }
    return new ReviewGates.RecordedValidationRun(violations, notEvaluated);
  }

  /** The {@code entityRef} / {@code version} the op says the run was for. */
  static void requireTarget(Row row, String entityRef, String version) {
    if (!row.entityRef().equals(entityRef)) {
      throw new Divergence("validation_result.entityRef differs from the op's entity");
    }
    if (!Objects.equals(row.version(), version)) {
      throw new Divergence("validation_result.version differs from the op's version");
    }
  }

  // ---- readers ------------------------------------------------------------------------------------------------------

  private static String text(JsonNode parent, String field) {
    JsonNode value = parent.get(field);
    if (value == null || !value.isTextual()) {
      throw new InvalidLegacyFactException("validationResults[]." + field + " must be text");
    }
    return value.textValue();
  }

  private static String textOrNull(JsonNode parent, String field) {
    JsonNode value = parent.get(field);
    if (value == null) {
      throw new InvalidLegacyFactException("validationResults[]." + field + " is missing");
    }
    if (value.isNull()) {
      return null;
    }
    if (!value.isTextual()) {
      throw new InvalidLegacyFactException("validationResults[]." + field + " must be text or null");
    }
    return value.textValue();
  }

  private static List<String> texts(JsonNode parent, String field) {
    JsonNode value = parent.get(field);
    if (value == null || !value.isArray()) {
      throw new InvalidLegacyFactException("validationResults[]." + field + " must be an array");
    }
    List<String> out = new ArrayList<>();
    for (JsonNode item : value) {
      if (!item.isTextual()) {
        throw new InvalidLegacyFactException("validationResults[]." + field + "[] must be text");
      }
      out.add(item.textValue());
    }
    return List.copyOf(out);
  }
}
