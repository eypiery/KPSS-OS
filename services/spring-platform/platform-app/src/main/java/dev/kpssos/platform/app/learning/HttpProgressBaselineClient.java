package dev.kpssos.platform.app.learning;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.LegacyTags;
import dev.kpssos.platform.learning.port.ProgressBaselinePort;
import dev.kpssos.platform.learning.port.StreamWatermark;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * The real {@link ProgressBaselinePort} over progress-api's {@code progress.get-learning-baseline} v1 ({@code GET
 * /v1/internal/progress/learning-baseline?afterUserId=&limit=}; WAVE7_EXECUTION_BRIEF §2 T6 / T12 / T19 / T22, §4 W7-C,
 * {@code HttpLegacyLearnerSource} precedent). Constructor fixed by T12; Spring-free, so W7-K's parity CLI builds it by
 * constructor.
 *
 * <p><b>Workload auth.</b> Stage-1 pair credential headers ({@code x-service-caller} / {@code x-service-auth}) for the
 * {@code platform-learning} workload — the only caller progress-api's central ceiling admits. The credential is
 * environment-only and never logged, put in a URL or in an exception; a blank one refuses construction.
 *
 * <p><b>Fail closed, strict reader.</b> Every object is closed: a missing required key, ANY extra key (a Preparation
 * key, a {@code photo_path}, a digest where raw text belongs), a wrong JSON type, a T22 bound violation (a code above 24
 * / a key above 128 code points, a SMALLINT outside -32 768..32 767, a date / timestamp token that is not fixed-width or
 * {@code UNREPRESENTABLE}, a millisecond-only timestamp), a negative watermark, a malformed id, a page larger than the
 * limit, learners not strictly ascending after the cursor, or a cursor that is not the last learner of a full page throws
 * {@link ProgressBaselineContractException}. A transport failure, timeout or non-200 answer throws {@link
 * ProgressBaselineUnavailableException}. Never an empty page on failure.
 *
 * <p><b>Lossless (W7-C D7 / D8).</b> {@code topicProgress.progressId}, {@code masteryInputVersion} and {@code updatedAt}
 * are validated and then ignored (outside the canonical mirror form, T19). {@code wrongAnswers.tags} is read as a raw
 * JSON node into the port's lossless {@link LegacyTags} form: string and SQL-NULL elements and the nested sub-arrays of
 * a multi-dimensional {@code TEXT[]} are carried exactly (order, nesting and NULL kept), never flattened or stringified
 * (WAVE7 §7 D-SW4-TAGS); only a shape no TEXT[] can have is refused.
 */
public final class HttpProgressBaselineClient implements ProgressBaselinePort {

  /** The route path of {@code progress.get-learning-baseline} v1. */
  public static final String PATH = "/v1/internal/progress/learning-baseline";

  static final String CALLER_HEADER = "x-service-caller";
  static final String CREDENTIAL_HEADER = "x-service-auth";
  static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(30);

  private static final Pattern UUID_PATTERN =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  private static final Pattern CALLER_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9._-]{0,63}$");
  private static final Pattern BIGINT_TEXT = Pattern.compile("^-?\\d{1,19}$");

  private static final Set<String> PAGE_KEYS = Set.of("learners", "nextAfterUserId");
  private static final Set<String> LEARNER_KEYS =
      Set.of("userId", "watermark", "studySessions", "wrongAnswers", "srItems", "srReviews", "topicProgress");
  private static final Set<String> WATERMARK_KEYS = Set.of("studySessionStream", "reviewItemStream", "learningFactStream");
  private static final Set<String> SESSION_KEYS =
      Set.of("studySessionId", "date", "subjectId", "topicId", "taskId", "questionCount", "correct", "wrong", "blank", "durationMin", "source", "createdAt");
  private static final Set<String> WRONG_ANSWER_KEYS =
      Set.of(
          "wrongAnswerId", "subjectId", "topicId", "hasPhoto", "source", "difficulty", "mistakeReason", "correctReasoning", "tags",
          "status", "consecutiveCorrect", "examId", "createdAt", "updatedAt");
  private static final Set<String> SR_ITEM_KEYS =
      Set.of("reviewItemId", "refType", "topicId", "wrongAnswerId", "currentStep", "nextReviewDate", "status", "lapseCount", "createdAt", "updatedAt");
  private static final Set<String> SR_REVIEW_KEYS = Set.of("srReviewId", "reviewItemId", "result", "stepBefore", "stepAfter", "reviewedAt");
  private static final Set<String> TOPIC_PROGRESS_KEYS =
      Set.of(
          "progressId", "topicKey", "isCompleted", "masteryScore", "masteryComponentsText", "masteryCalculatedAt", "masteryInputVersion",
          "createdAt", "updatedAt");

  private final URI baseUrl;
  private final String callerId;
  private final String credential;
  private final int pageSize;
  private final HttpClient http;
  private final ObjectMapper objectMapper;

  /**
   * @param baseUrl the progress-api base URL ({@code http(s)://host[:port][/prefix]})
   * @param callerId the Stage-1 caller id ({@code platform-learning})
   * @param credential the caller's pair credential — environment only, never logged; blank refuses construction
   * @param pageSize the default learners per page, 1..20
   * @param http the HTTP client (its connect timeout and redirect policy are the caller's)
   * @param objectMapper the JSON reader
   */
  public HttpProgressBaselineClient(URI baseUrl, String callerId, String credential, int pageSize, HttpClient http, ObjectMapper objectMapper) {
    Objects.requireNonNull(baseUrl, "baseUrl");
    Objects.requireNonNull(callerId, "callerId");
    Objects.requireNonNull(credential, "credential");
    this.http = Objects.requireNonNull(http, "http");
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    String scheme = baseUrl.getScheme();
    if (!"http".equals(scheme) && !"https".equals(scheme)) {
      throw new IllegalArgumentException("the progress baseline base URL must be http(s)");
    }
    if (baseUrl.getHost() == null || baseUrl.getRawUserInfo() != null || baseUrl.getRawQuery() != null || baseUrl.getRawFragment() != null) {
      throw new IllegalArgumentException("the progress baseline base URL must be a plain scheme://host[:port][/prefix]");
    }
    if (!CALLER_PATTERN.matcher(callerId).matches()) {
      throw new IllegalArgumentException("a valid Stage-1 caller id is required");
    }
    if (credential.isBlank()) {
      throw new IllegalArgumentException("the progress baseline credential is required (environment only)");
    }
    if (pageSize < 1 || pageSize > LearnerBaselinePage.MAX_LEARNERS) {
      throw new IllegalArgumentException("the baseline page size must be 1.." + LearnerBaselinePage.MAX_LEARNERS);
    }
    this.baseUrl = baseUrl;
    this.callerId = callerId;
    this.credential = credential;
    this.pageSize = pageSize;
  }

  /** The configured default page size. */
  public int pageSize() {
    return pageSize;
  }

  /** Fetches one page of the configured page size. */
  public LearnerBaselinePage fetchPage(UUID afterUserId) {
    return fetchPage(afterUserId, pageSize);
  }

  @Override
  public LearnerBaselinePage fetchPage(UUID afterUserId, int limit) {
    if (limit < 1 || limit > LearnerBaselinePage.MAX_LEARNERS) {
      throw new IllegalArgumentException("limit must be 1.." + LearnerBaselinePage.MAX_LEARNERS);
    }
    String query = "limit=" + limit + (afterUserId == null ? "" : "&afterUserId=" + URLEncoder.encode(afterUserId.toString(), StandardCharsets.UTF_8));
    String prefix = baseUrl.getRawPath() == null ? "" : baseUrl.getRawPath().replaceAll("/+$", "");
    URI uri = URI.create(baseUrl.getScheme() + "://" + baseUrl.getRawAuthority() + prefix + PATH + "?" + query);
    HttpRequest request =
        HttpRequest.newBuilder(uri)
            .timeout(REQUEST_TIMEOUT)
            .header(CALLER_HEADER, callerId)
            .header(CREDENTIAL_HEADER, credential)
            .header("accept", "application/json")
            .GET()
            .build();
    HttpResponse<String> response;
    try {
      response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    } catch (IOException transport) {
      throw new ProgressBaselineUnavailableException("the progress learning baseline is unreachable");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ProgressBaselineUnavailableException("interrupted while reading the progress learning baseline");
    }
    if (response.statusCode() != 200) {
      throw new ProgressBaselineUnavailableException("the progress learning baseline answered HTTP " + response.statusCode());
    }
    return parse(response.body(), afterUserId, limit);
  }

  /** Parses and checks one response body against the contract and the page rules (package-private for the golden test). */
  LearnerBaselinePage parse(String body, UUID afterUserId, int limit) {
    JsonNode root;
    try {
      root = objectMapper.readTree(body);
    } catch (IOException notJson) {
      throw violation("the response is not JSON");
    }
    closed(root, PAGE_KEYS, "the response");
    JsonNode learnersNode = array(root, "learners");
    if (learnersNode.size() > limit) throw violation("the page holds more learners than the limit");

    List<LearnerBaseline> learners = new ArrayList<>();
    String previous = afterUserId == null ? null : afterUserId.toString();
    for (JsonNode node : learnersNode) {
      LearnerBaseline learner = learner(node);
      String current = learner.userId().toString();
      if (previous != null && current.compareTo(previous) <= 0) {
        throw violation("learners must be strictly ascending and after the cursor");
      }
      previous = current;
      learners.add(learner);
    }
    JsonNode next = root.get("nextAfterUserId");
    UUID cursor = next.isNull() ? null : uuid(next, "nextAfterUserId");
    if (cursor != null && (learners.size() != limit || !cursor.toString().equals(previous))) {
      throw violation("nextAfterUserId must be the last learner of a full page");
    }
    try {
      return new LearnerBaselinePage(learners, cursor);
    } catch (IllegalArgumentException invalid) {
      throw violation("the page is not a valid baseline page");
    }
  }

  private LearnerBaseline learner(JsonNode node) {
    closed(node, LEARNER_KEYS, "a learner");
    UUID userId = uuid(node.get("userId"), "userId");
    JsonNode wm = node.get("watermark");
    closed(wm, WATERMARK_KEYS, "a watermark");
    StreamWatermark watermark =
        new StreamWatermark(position(wm, "studySessionStream"), position(wm, "reviewItemStream"), position(wm, "learningFactStream"));
    return build(
        "a learner",
        () ->
            new LearnerBaseline(
                userId,
                watermark,
                rows(node, "studySessions", this::session),
                rows(node, "wrongAnswers", this::wrongAnswer),
                rows(node, "srItems", this::srItem),
                rows(node, "srReviews", this::srReview),
                rows(node, "topicProgress", this::topicProgress)));
  }

  private LearnerBaseline.StudySessionRow session(JsonNode n) {
    closed(n, SESSION_KEYS, "a study session");
    return build(
        "a study session",
        () ->
            new LearnerBaseline.StudySessionRow(
                uuid(n.get("studySessionId"), "studySessionId"),
                text(n, "date"),
                text(n, "subjectId"),
                text(n, "topicId"),
                nullableUuid(n, "taskId"),
                smallint(n, "questionCount"),
                smallint(n, "correct"),
                smallint(n, "wrong"),
                smallint(n, "blank"),
                nullableSmallint(n, "durationMin"),
                nullableText(n, "source"),
                text(n, "createdAt")));
  }

  private LearnerBaseline.WrongAnswerRow wrongAnswer(JsonNode n) {
    closed(n, WRONG_ANSWER_KEYS, "a wrong answer");
    String mistakeReason = text(n, "mistakeReason");
    if (mistakeReason.codePointCount(0, mistakeReason.length()) > 128) throw violation("mistakeReason exceeds 128 code points");
    return build(
        "a wrong answer",
        () ->
            new LearnerBaseline.WrongAnswerRow(
                uuid(n.get("wrongAnswerId"), "wrongAnswerId"),
                text(n, "subjectId"),
                text(n, "topicId"),
                bool(n, "hasPhoto"),
                nullableText(n, "source"),
                text(n, "difficulty"),
                mistakeReason,
                text(n, "correctReasoning"),
                tags(n.get("tags")),
                text(n, "status"),
                smallint(n, "consecutiveCorrect"),
                nullableUuid(n, "examId"),
                text(n, "createdAt"),
                text(n, "updatedAt")));
  }

  private LearnerBaseline.SrItemRow srItem(JsonNode n) {
    closed(n, SR_ITEM_KEYS, "an SR item");
    return build(
        "an SR item",
        () ->
            new LearnerBaseline.SrItemRow(
                uuid(n.get("reviewItemId"), "reviewItemId"),
                text(n, "refType"),
                nullableText(n, "topicId"),
                nullableUuid(n, "wrongAnswerId"),
                smallint(n, "currentStep"),
                text(n, "nextReviewDate"),
                text(n, "status"),
                smallint(n, "lapseCount"),
                text(n, "createdAt"),
                text(n, "updatedAt")));
  }

  private LearnerBaseline.SrReviewRow srReview(JsonNode n) {
    closed(n, SR_REVIEW_KEYS, "an SR review");
    return build(
        "an SR review",
        () ->
            new LearnerBaseline.SrReviewRow(
                uuid(n.get("srReviewId"), "srReviewId"),
                uuid(n.get("reviewItemId"), "reviewItemId"),
                text(n, "reviewedAt"),
                text(n, "result"),
                smallint(n, "stepBefore"),
                smallint(n, "stepAfter")));
  }

  private LearnerBaseline.TopicProgressRow topicProgress(JsonNode n) {
    closed(n, TOPIC_PROGRESS_KEYS, "a topic progress row");
    // W7-C D7: validated, then ignored (outside the canonical mirror form, T19 / D-W7-14)
    uuid(n.get("progressId"), "progressId");
    if (!BIGINT_TEXT.matcher(text(n, "masteryInputVersion")).matches()) throw violation("masteryInputVersion must be BIGINT decimal text");
    if (!LearnerBaseline.isTimestampToken(text(n, "updatedAt"))) throw violation("topic progress updatedAt is not a T22 timestamp token");
    return build(
        "a topic progress row",
        () ->
            new LearnerBaseline.TopicProgressRow(
                text(n, "topicKey"),
                bool(n, "isCompleted"),
                smallint(n, "masteryScore"),
                nullableText(n, "masteryComponentsText"),
                nullableText(n, "masteryCalculatedAt"),
                text(n, "createdAt")));
  }

  /**
   * {@code wrong_answers.tags} (schema {@code LegacyTagsElement}, W7-C D8 / D9): strings, SQL-NULL elements and nested
   * sub-arrays carried exactly into the port's lossless {@link LegacyTags} form (order, nesting and NULL kept). A number,
   * boolean or object element, or a shape no PostgreSQL TEXT[] can have (jagged, mixed scalar / sub-array, an empty
   * sub-array, more than 6 dimensions), is refused; nothing is ever flattened or stringified.
   */
  private static List<Object> tags(JsonNode node) {
    if (node == null || !node.isArray()) throw violation("tags must be an array");
    List<Object> raw = tagsLevel(node);
    try {
      return LegacyTags.copyOf(raw);
    } catch (IllegalArgumentException notTextArray) {
      throw violation("tags is not a PostgreSQL TEXT[] value: " + notTextArray.getMessage());
    }
  }

  private static List<Object> tagsLevel(JsonNode array) {
    List<Object> out = new ArrayList<>(array.size());
    for (JsonNode element : array) {
      if (element.isNull()) {
        out.add(null);
      } else if (element.isTextual()) {
        out.add(element.textValue());
      } else if (element.isArray()) {
        out.add(tagsLevel(element));
      } else {
        throw violation("a tags element must be a string, null or an array");
      }
    }
    return out;
  }

  private static <T> List<T> rows(JsonNode learner, String field, Function<JsonNode, T> parse) {
    JsonNode array = array(learner, field);
    List<T> out = new ArrayList<>(array.size());
    for (Iterator<JsonNode> it = array.elements(); it.hasNext(); ) {
      out.add(parse.apply(it.next()));
    }
    return out;
  }

  private static <T> T build(String what, java.util.function.Supplier<T> constructor) {
    try {
      return constructor.get();
    } catch (IllegalArgumentException | NullPointerException invalid) {
      throw violation(what + " breaks a T22 / nullability rule");
    }
  }

  private static void closed(JsonNode node, Set<String> keys, String what) {
    if (node == null || !node.isObject()) throw violation(what + " must be an object");
    for (Iterator<String> names = node.fieldNames(); names.hasNext(); ) {
      if (!keys.contains(names.next())) throw violation(what + " carries a property outside the contract");
    }
    for (String key : keys) {
      if (!node.has(key)) throw violation(what + " misses a required property");
    }
  }

  private static JsonNode array(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isArray()) throw violation(field + " must be an array");
    return value;
  }

  private static String text(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isTextual()) throw violation(field + " must be a string");
    return value.textValue();
  }

  private static String nullableText(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value != null && value.isNull()) return null;
    return text(node, field);
  }

  private static boolean bool(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isBoolean()) throw violation(field + " must be a boolean");
    return value.booleanValue();
  }

  private static int smallint(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isIntegralNumber() || !value.canConvertToInt()) throw violation(field + " must be an integer");
    int v = value.intValue();
    if (v < Short.MIN_VALUE || v > Short.MAX_VALUE) throw violation(field + " is outside the SMALLINT range");
    return v;
  }

  private static Integer nullableSmallint(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value != null && value.isNull()) return null;
    return smallint(node, field);
  }

  private static long position(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isIntegralNumber() || !value.canConvertToLong() || value.longValue() < 0) {
      throw violation(field + " must be a non-negative integer");
    }
    return value.longValue();
  }

  private static UUID uuid(JsonNode value, String field) {
    if (value == null || !value.isTextual() || !UUID_PATTERN.matcher(value.textValue()).matches()) {
      throw violation(field + " is not a UUID");
    }
    return UUID.fromString(value.textValue());
  }

  private static UUID nullableUuid(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value != null && value.isNull()) return null;
    return uuid(value, field);
  }

  private static ProgressBaselineContractException violation(String what) {
    return new ProgressBaselineContractException("progress.get-learning-baseline v1 contract violation: " + what);
  }

  /** Never prints the credential. */
  @Override
  public String toString() {
    return "HttpProgressBaselineClient[callerId=" + callerId + ", pageSize=" + pageSize + ", credential=<redacted>]";
  }
}
