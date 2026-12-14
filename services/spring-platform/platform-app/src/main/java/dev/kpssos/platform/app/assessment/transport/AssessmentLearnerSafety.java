package dev.kpssos.platform.app.assessment.transport;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Runtime learner-payload safety guard (T10, D-W9-8): enforces the exact {@code QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY}
 * regex recursively over every response object before it leaves the Assessment transport. Fails closed with a generic
 * internal error without ever returning the unsafe payload.
 */
final class AssessmentLearnerSafety {

  static final String UNSAFE_PAYLOAD_CODE = "LEARNER_PAYLOAD_UNSAFE";

  private static final Pattern FORBIDDEN_KEY =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private AssessmentLearnerSafety() {}

  /** Verifies that {@code body} contains no forbidden learner key at any depth, then returns {@code body}. */
  static Map<String, Object> requireLearnerSafe(Map<String, Object> body) {
    List<String> hits = forbiddenKeys(body);
    if (!hits.isEmpty()) {
      throw new PlatformException(
          ErrorCategory.INTERNAL, UNSAFE_PAYLOAD_CODE, "Learner payload failed key-ban check", Map.of(), null);
    }
    return body;
  }

  static List<String> forbiddenKeys(Object value) {
    List<String> hits = new ArrayList<>();
    walk(value, "$", hits);
    return hits;
  }

  private static void walk(Object value, String path, List<String> hits) {
    if (value instanceof Map<?, ?> map) {
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        String key = String.valueOf(entry.getKey());
        String next = path + "." + key;
        if (FORBIDDEN_KEY.matcher(key).matches()) {
          hits.add(next);
        }
        walk(entry.getValue(), next, hits);
      }
      return;
    }
    if (value instanceof Iterable<?> items) {
      int index = 0;
      for (Object item : items) {
        walk(item, path + "[" + index + "]", hits);
        index++;
      }
      return;
    }
    if (value instanceof JsonNode node) {
      walkJson(node, path, hits);
    }
  }

  private static void walkJson(JsonNode node, String path, List<String> hits) {
    if (node.isObject()) {
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> entry = it.next();
        String key = entry.getKey();
        String next = path + "." + key;
        if (FORBIDDEN_KEY.matcher(key).matches()) {
          hits.add(next);
        }
        walkJson(entry.getValue(), next, hits);
      }
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) {
        walkJson(node.get(i), path + "[" + i + "]", hits);
      }
    }
  }
}
