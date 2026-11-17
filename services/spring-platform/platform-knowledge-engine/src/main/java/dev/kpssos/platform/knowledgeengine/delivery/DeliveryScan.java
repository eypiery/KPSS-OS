package dev.kpssos.platform.knowledgeengine.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * The learner-delivery leak scan of the KE delivery projection (WAVE6_EXECUTION_BRIEF §2 T9, §4 W6-K): ONE forbidden-key
 * set for both runtimes plus the sentinel value scan, run over every {@code deliveryBody} before it is declared
 * Deliverable, so anything Java marks Deliverable passes the Node {@code findForbiddenLearnerKeys} in the materializer,
 * the delivery routes and the parity check.
 *
 * <p>{@link #FORBIDDEN_LEARNER_KEY_SOURCE} is a VERBATIM mirror of the TypeScript {@code
 * QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.source} ({@code packages/contracts/src/question-delivery.ts}), held as ONE
 * single-line string literal so the TS contract test can extract and compare it as text (a change on either side fails
 * that test). It is compiled with {@link Pattern#CASE_INSENSITIVE} only, which folds ASCII and ignores the JVM default
 * locale (the machine locale is tr_TR), exactly like the JS {@code /i} flag without {@code u}. The Question Bank's
 * {@code LearnerSafety} carries the same rule; the KE module may not depend on a sibling context, hence the mirror.
 *
 * <p>The sentinel value scan is a tripwire for synthetic leak canaries: any member name or string value containing
 * {@link #SENTINEL_MARKER} (ASCII case-insensitive) fails the scan. Canaries are planted only in stripped material of the
 * golden vectors and test fixtures, so a hit in a delivery body means answer material crossed the projection.
 *
 * <p>Pure, stateless; never echoes a scanned value (hits are JSON paths).
 */
public final class DeliveryScan {

  /** Verbatim text of the TS {@code QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.source}. Keep on ONE line (text pin). */
  public static final String FORBIDDEN_LEARNER_KEY_SOURCE = "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$";

  /** The compiled forbidden learner key (ASCII case-insensitive, locale-free). */
  public static final Pattern FORBIDDEN_LEARNER_KEY = Pattern.compile(FORBIDDEN_LEARNER_KEY_SOURCE, Pattern.CASE_INSENSITIVE);

  /** The synthetic leak-canary marker (mirrored by the TS {@code KE_DELIVERY_SENTINEL_MARKER}). */
  public static final String SENTINEL_MARKER = "LEAK-CANARY";

  private static final Pattern SENTINEL = Pattern.compile(Pattern.quote(SENTINEL_MARKER), Pattern.CASE_INSENSITIVE);

  private DeliveryScan() {}

  /** True iff {@code key} is a forbidden learner key. */
  public static boolean isForbiddenKey(String key) {
    return key != null && FORBIDDEN_LEARNER_KEY.matcher(key).matches();
  }

  /** True iff {@code text} carries the sentinel marker. */
  public static boolean carriesSentinel(String text) {
    return text != null && SENTINEL.matcher(text).find();
  }

  /** Every forbidden member name in {@code value}, at any depth, as JSON paths ({@code $.body.correct_answer}). */
  public static List<String> forbiddenKeys(JsonNode value) {
    List<String> hits = new ArrayList<>();
    walk(value, "$", hits, false);
    return hits;
  }

  /** Every member name or string value in {@code value} that carries the sentinel marker, as JSON paths. */
  public static List<String> sentinelPaths(JsonNode value) {
    List<String> hits = new ArrayList<>();
    walk(value, "$", hits, true);
    return hits;
  }

  private static void walk(JsonNode node, String where, List<String> hits, boolean sentinel) {
    if (node == null) return;
    if (node.isObject()) {
      for (Map.Entry<String, JsonNode> e : node.properties()) {
        String path = where + "." + e.getKey();
        if (sentinel ? carriesSentinel(e.getKey()) : isForbiddenKey(e.getKey())) hits.add(path);
        walk(e.getValue(), path, hits, sentinel);
      }
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) walk(node.get(i), where + "[" + i + "]", hits, sentinel);
    } else if (sentinel && node.isTextual() && carriesSentinel(node.textValue())) {
      hits.add(where);
    }
  }
}
