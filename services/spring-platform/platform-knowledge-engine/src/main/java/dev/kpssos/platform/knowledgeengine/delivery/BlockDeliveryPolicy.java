package dev.kpssos.platform.knowledgeengine.delivery;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * The {@code ke-delivery-v1} block-type policy (WAVE6_EXECUTION_BRIEF §2 T9, owner decision D-W6-6): for every one of
 * the 28 ratified block types (Block Types §3; {@code RATIFIED_BLOCK_TYPES} in {@code src/db/schema/knowledge-engine/block.ts},
 * same order) its ratified plane (Block Types §5.10, lines 238–239) and its delivery treatment, with the {@code
 * Block_Types.md} "Required Fields" line that justifies it.
 *
 * <p>Breakdown 28 = 1 + 1 + 3 + 23: {@code assessment} → the existing allow-list {@code AssessmentDeliveryProjection}
 * (1); {@code quiz} → the allow-list {@code {quizAssessmentBlockIds, coverage}}, {@code scoring_policy} dropped (1);
 * {@code question_type} (meta-content template), {@code worked_example} ({@code solution_steps}, {@code final_answer}) and
 * {@code common_mistake} ({@code why_wrong}, {@code correct_version}, {@code misconception_edge}) → held until an
 * allow-list is ratified (3); the other 23 → verbatim body, which must still pass {@link DeliveryScan}. No other type's
 * ratified required fields hit the forbidden key set (checked type by type against the lines below; {@code explains} on
 * {@code explanation} does not match {@code explanation.*}). {@code prerequisite} is a Projection Type (§5.15, never
 * materialized); T9 lists it among the verbatim types, so a published {@code prerequisite} block, should one ever exist,
 * is delivered verbatim under the same scan.
 */
public final class BlockDeliveryPolicy {

  /** {@code knowledge} — the Knowledge (data) plane. */
  public static final String KNOWLEDGE = "knowledge";

  /** {@code meta_content} — the Meta-Content (control) plane. */
  public static final String META_CONTENT = "meta_content";

  /** How a ratified block type is delivered. */
  public enum Treatment {
    /** The block body verbatim, under the forbidden key / sentinel scan. */
    VERBATIM,
    /** {@code AssessmentDeliveryProjection.project(block, List.of())} (no edges, C7). */
    ASSESSMENT_PROJECTION,
    /** The quiz allow-list {@code {quizAssessmentBlockIds, coverage}}. */
    QUIZ_ALLOW_LIST,
    /** Never delivered in Wave 6 (held, never an incident). */
    HELD
  }

  /**
   * One ratified type.
   *
   * @param type the ratified type id
   * @param ratifiedPlane {@link #KNOWLEDGE} or {@link #META_CONTENT}
   * @param treatment the delivery treatment
   * @param requiredFieldsLine the {@code docs/knowledge-engine/Block_Types.md} line of the type's "Required Fields"
   * @param requiredFields the type-specific ratified required fields named on that line
   */
  public record TypeRule(String type, String ratifiedPlane, Treatment treatment, int requiredFieldsLine, List<String> requiredFields) {
    public TypeRule {
      Objects.requireNonNull(type, "type");
      Objects.requireNonNull(ratifiedPlane, "ratifiedPlane");
      Objects.requireNonNull(treatment, "treatment");
      requiredFields = List.copyOf(requiredFields);
    }
  }

  /** The 28 ratified types in the Core {@code RATIFIED_BLOCK_TYPES} order (12 Core, then 16 Extended). */
  public static final List<TypeRule> RATIFIED_TYPES =
      List.of(
          // Core (12) — Content Spec §8.3
          rule("definition", Treatment.VERBATIM, 342, "term", "canonical_definition", "genus_differentia"),
          rule("concept", Treatment.VERBATIM, 384, "primary_concept", "mental_model"),
          rule("explanation", Treatment.VERBATIM, 426, "explains", "causal_chain"),
          rule("rule", Treatment.VERBATIM, 468, "rule_statement", "scope_conditions", "exceptions"),
          rule("formula", Treatment.VERBATIM, 510, "formula_expression", "variables", "units"),
          rule("comparison", Treatment.VERBATIM, 552, "compared_items", "dimensions"),
          rule("example", Treatment.VERBATIM, 636, "illustrated_concept", "instance", "exampleOf_edge"),
          rule("timeline", Treatment.VERBATIM, 724, "events", "order"),
          rule("map_reference", Treatment.VERBATIM, 964, "spatial_ref", "located_elements", "alt_text"),
          rule("procedure", Treatment.VERBATIM, 1052, "steps", "preconditions", "postcondition"),
          rule("assessment", Treatment.ASSESSMENT_PROJECTION, 1216, "stem", "measured_lo", "correct_answer", "answer_rationale"),
          rule("summary", Treatment.VERBATIM, 1468, "summarized_refs", "key_points"),
          // Extended (16) — Block Types §3
          rule("reference", Treatment.VERBATIM, 594, "source_identity", "cited_fact_nodes"),
          rule("table", Treatment.VERBATIM, 682, "columns", "rows", "caption"),
          rule("diagram", Treatment.VERBATIM, 764, "visual_ref", "alt_text", "described_elements"),
          rule("decision_tree", Treatment.VERBATIM, 804, "root_question", "branches", "outcomes"),
          rule("flow", Treatment.VERBATIM, 844, "stages", "transitions", "start", "end"),
          rule("visual_note", Treatment.VERBATIM, 884, "anchor_visual_ref", "note_text", "alt_text"),
          rule("checklist", Treatment.VERBATIM, 924, "items", "completion_criterion"),
          rule("worked_example", Treatment.HELD, 1008, "problem_statement", "solution_steps", "applied_refs", "variable_binding", "final_answer"),
          rule("strategy", Treatment.VERBATIM, 1092, "problem_class", "strategy_steps_or_heuristics", "applicability_conditions"),
          rule("memory_technique", Treatment.VERBATIM, 1132, "target_facts", "technique", "mapping"),
          rule("tip", Treatment.VERBATIM, 1172, "tip_text", "context_ref"),
          new TypeRule("quiz", META_CONTENT, Treatment.QUIZ_ALLOW_LIST, 1258, List.of("assessment_refs", "coverage", "scoring_policy")),
          new TypeRule("question_type", META_CONTENT, Treatment.HELD, 1300, List.of("pattern_name", "structure", "measured_skill", "authoring_rules")),
          rule("prerequisite", Treatment.VERBATIM, 1346),
          rule("warning", Treatment.VERBATIM, 1386, "warning_text", "context_ref", "risk"),
          rule("common_mistake", Treatment.HELD, 1426, "wrong_belief", "why_wrong", "correct_version", "misconception_edge"));

  private static final Map<String, TypeRule> BY_TYPE;

  static {
    Map<String, TypeRule> m = new LinkedHashMap<>();
    for (TypeRule r : RATIFIED_TYPES) {
      if (m.put(r.type(), r) != null) throw new IllegalStateException("duplicate ratified type " + r.type());
    }
    BY_TYPE = Map.copyOf(m);
  }

  private BlockDeliveryPolicy() {}

  /** The rule of a ratified type; empty for an unknown (or reserved) type. Exact, case-sensitive lookup. */
  public static Optional<TypeRule> ruleFor(String type) {
    return Optional.ofNullable(type == null ? null : BY_TYPE.get(type));
  }

  private static TypeRule rule(String type, Treatment treatment, int line, String... requiredFields) {
    return new TypeRule(type, KNOWLEDGE, treatment, line, List.of(requiredFields));
  }
}
