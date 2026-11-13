package dev.kpssos.platform.questionbank.delivery;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * The learner key ban (WAVE5_EXECUTION_BRIEF §1 C16), identical to the TypeScript {@code
 * QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY}: a property name a learner-facing artifact (and the Question Bank published
 * event) may never carry, at any depth — the answer key, a correctness marker, the rubric, an unreleased / post-answer
 * rationale, solution or grading metadata, a distractor list or a misconception link. Case-insensitive ({@link
 * Pattern#CASE_INSENSITIVE} folds ASCII only, independent of the JVM default locale). {@code releasedRationale} (T7,
 * ALWAYS only) is allowed.
 *
 * <p>The ban is SCOPED (C16): {@code correct} is a legitimate count in other contracts, so this applies only to learner
 * question artifacts and the Question Bank event.
 */
public final class LearnerSafety {

  public static final Pattern FORBIDDEN_LEARNER_KEY =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private LearnerSafety() {}

  /** Every forbidden key in a JSON-shaped value ({@code Map} / {@code List} / scalars), as JSON paths; empty when clean. */
  public static List<String> forbiddenKeys(Object value) {
    List<String> hits = new ArrayList<>();
    walk(value, "$", hits);
    return hits;
  }

  /**
   * Returns {@code json} unchanged when it carries no forbidden key; otherwise fails closed. Delivery code runs every
   * artifact through this on its way out, so a future field that leaks correctness can never be served silently.
   *
   * @throws IllegalStateException naming the offending paths (never the values)
   */
  public static Map<String, Object> requireLearnerSafe(Map<String, Object> json) {
    List<String> hits = forbiddenKeys(json);
    if (!hits.isEmpty()) {
      throw new IllegalStateException("a learner artifact carries forbidden key(s) " + hits + " (WAVE5_EXECUTION_BRIEF C16)");
    }
    return json;
  }

  private static void walk(Object node, String where, List<String> hits) {
    if (node instanceof Map<?, ?> map) {
      for (Map.Entry<?, ?> e : map.entrySet()) {
        String key = String.valueOf(e.getKey());
        if (FORBIDDEN_LEARNER_KEY.matcher(key).matches()) hits.add(where + "." + key);
        walk(e.getValue(), where + "." + key, hits);
      }
    } else if (node instanceof List<?> list) {
      for (int i = 0; i < list.size(); i++) walk(list.get(i), where + "[" + i + "]", hits);
    } else if (node instanceof com.fasterxml.jackson.databind.JsonNode json) {
      walkJson(json, where, hits);
    }
  }

  private static void walkJson(com.fasterxml.jackson.databind.JsonNode node, String where, List<String> hits) {
    if (node.isObject()) {
      node.fields()
          .forEachRemaining(
              e -> {
                if (FORBIDDEN_LEARNER_KEY.matcher(e.getKey()).matches()) hits.add(where + "." + e.getKey());
                walkJson(e.getValue(), where + "." + e.getKey(), hits);
              });
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) walkJson(node.get(i), where + "[" + i + "]", hits);
    }
  }
}
