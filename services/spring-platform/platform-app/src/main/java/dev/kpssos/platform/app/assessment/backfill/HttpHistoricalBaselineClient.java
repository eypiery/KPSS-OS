package dev.kpssos.platform.app.assessment.backfill;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselineSource;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * The real {@link HistoricalBaselineSource} over exams-api's {@code assessment.get-historical-results-baseline} v1
 * ({@code GET /v1/internal/exams/historical-results-baseline?afterUserId=&limit=1..20}; WAVE9_EXECUTION_BRIEF §2 T7 / T8
 * / T9, §4 W9-B / W9-C / W9-H; {@code HttpProgressBaselineClient} precedent). Spring-free, so the R3 parity CLI can build
 * it by constructor.
 *
 * <p><b>Workload auth.</b> Stage-1 pair credential headers ({@code x-service-caller} / {@code x-service-auth}) for the
 * {@code platform-assessment} workload, the only caller exams-api's central ceiling {@code
 * ASSESSMENT_BASELINE_ONLY_CALLER_IDS} admits (T9). The credential is environment-only and never logged, put in a URL or
 * in an exception; a blank one refuses construction.
 *
 * <p><b>Fail closed, strict reader (T7 encodings).</b> Every object is closed: a missing required key, any extra key, a
 * wrong JSON type, a non-canonical (non-lowercase) UUID, a {@code date} that is not {@code YYYY-MM-DD}, a timestamp that
 * is not RFC 3339 UTC with exactly six fraction digits and {@code Z}, a {@code net} with more than two decimals or
 * outside {@code NUMERIC(5,2)}, a count outside {@code SMALLINT}, a negative watermark, a page larger than the limit,
 * users not strictly ascending after the cursor, or a cursor that is not the last user of a full page throws {@link
 * HistoricalBaselineContractException}. A transport failure, timeout or non-200 answer throws {@link
 * HistoricalBaselineUnavailableException}. Never an empty page on failure.
 *
 * <p>An exam object may repeat its owner's {@code userId} (a T7 hash member); when present it must equal the enclosing
 * user's id. W9-C's committed schema is authoritative: the key sets below follow WAVE9 §4 W9-C / T7 until it lands.
 */
public final class HttpHistoricalBaselineClient implements HistoricalBaselineSource {

  /** The route path of {@code assessment.get-historical-results-baseline} v1. */
  public static final String PATH = "/v1/internal/exams/historical-results-baseline";

  static final String CALLER_HEADER = "x-service-caller";
  static final String CREDENTIAL_HEADER = "x-service-auth";
  static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(30);

  private static final Pattern CANONICAL_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  private static final Pattern CALLER_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9._-]{0,63}$");
  private static final Pattern DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
  private static final Pattern TIMESTAMP_6 = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z$");

  private static final Set<String> PAGE_KEYS = Set.of("users", "nextAfterUserId");
  private static final Set<String> USER_KEYS = Set.of("userId", "watermark", "exams");
  private static final Set<String> EXAM_REQUIRED_KEYS =
      Set.of("id", "date", "name", "publisher", "type", "durationMin", "totalQuestions", "note", "createdAt", "updatedAt", "subjects", "topics");
  private static final String EXAM_OPTIONAL_USER_ID = "userId";
  private static final Set<String> SUBJECT_KEYS = Set.of("subjectId", "correct", "wrong", "blank", "net");
  private static final Set<String> TOPIC_KEYS = Set.of("topicId", "correctCount", "wrongCount", "blankCount");

  private final URI baseUrl;
  private final String callerId;
  private final String credential;
  private final int pageSize;
  private final HttpClient http;
  private final ObjectReader reader;

  /**
   * @param baseUrl the exams-api base URL ({@code http(s)://host[:port][/prefix]})
   * @param callerId the Stage-1 caller id ({@code platform-assessment})
   * @param credential the caller's pair credential — environment only, never logged; blank refuses construction
   * @param pageSize the default users per page, 1..20
   * @param http the HTTP client (its connect timeout and redirect policy are the caller's)
   * @param objectMapper the JSON reader (numbers are read as exact decimals)
   */
  public HttpHistoricalBaselineClient(URI baseUrl, String callerId, String credential, int pageSize, HttpClient http, ObjectMapper objectMapper) {
    Objects.requireNonNull(baseUrl, "baseUrl");
    Objects.requireNonNull(callerId, "callerId");
    Objects.requireNonNull(credential, "credential");
    this.http = Objects.requireNonNull(http, "http");
    this.reader = Objects.requireNonNull(objectMapper, "objectMapper").reader().with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    String scheme = baseUrl.getScheme();
    if (!"http".equals(scheme) && !"https".equals(scheme)) {
      throw new IllegalArgumentException("the historical baseline base URL must be http(s)");
    }
    if (baseUrl.getHost() == null || baseUrl.getRawUserInfo() != null || baseUrl.getRawQuery() != null || baseUrl.getRawFragment() != null) {
      throw new IllegalArgumentException("the historical baseline base URL must be a plain scheme://host[:port][/prefix]");
    }
    if (!CALLER_PATTERN.matcher(callerId).matches()) {
      throw new IllegalArgumentException("a valid Stage-1 caller id is required");
    }
    if (credential.isBlank()) {
      throw new IllegalArgumentException("the historical baseline credential is required (environment only)");
    }
    if (pageSize < 1 || pageSize > HistoricalBaselinePage.MAX_USERS) {
      throw new IllegalArgumentException("the baseline page size must be 1.." + HistoricalBaselinePage.MAX_USERS);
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

  @Override
  public HistoricalBaselinePage fetchPage(UUID afterUserId, int limit) {
    if (limit < 1 || limit > HistoricalBaselinePage.MAX_USERS) {
      throw new IllegalArgumentException("limit must be 1.." + HistoricalBaselinePage.MAX_USERS);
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
      throw new HistoricalBaselineUnavailableException("the exams historical baseline is unreachable");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new HistoricalBaselineUnavailableException("interrupted while reading the exams historical baseline");
    }
    if (response.statusCode() != 200) {
      throw new HistoricalBaselineUnavailableException("the exams historical baseline answered HTTP " + response.statusCode());
    }
    return parse(response.body(), afterUserId, limit);
  }

  /** Parses and checks one response body against the contract and the page rules (package-private for tests). */
  HistoricalBaselinePage parse(String body, UUID afterUserId, int limit) {
    JsonNode root;
    try {
      root = reader.readTree(body);
    } catch (IOException notJson) {
      throw violation("the response is not JSON");
    }
    closed(root, PAGE_KEYS, Set.of(), "the response");
    JsonNode usersNode = array(root, "users");
    if (usersNode.size() > limit) throw violation("the page holds more users than the limit");

    List<HistoricalBaselinePage.User> users = new ArrayList<>();
    String previous = afterUserId == null ? null : afterUserId.toString();
    for (JsonNode node : usersNode) {
      HistoricalBaselinePage.User user = user(node);
      String current = user.userId().toString();
      if (previous != null && current.compareTo(previous) <= 0) {
        throw violation("users must be strictly ascending and after the cursor");
      }
      previous = current;
      users.add(user);
    }
    JsonNode next = root.get("nextAfterUserId");
    UUID cursor = next.isNull() ? null : uuid(next, "nextAfterUserId");
    if (cursor != null && (users.size() != limit || !cursor.toString().equals(previous))) {
      throw violation("nextAfterUserId must be the last user of a full page");
    }
    return build("the page", () -> new HistoricalBaselinePage(users, cursor));
  }

  private HistoricalBaselinePage.User user(JsonNode node) {
    closed(node, USER_KEYS, Set.of(), "a user");
    UUID userId = uuid(node.get("userId"), "userId");
    JsonNode wm = node.get("watermark");
    if (wm == null || !wm.isIntegralNumber() || !wm.canConvertToLong() || wm.longValue() < 0) {
      throw violation("watermark must be a non-negative integer");
    }
    long watermark = wm.longValue();
    JsonNode examsNode = array(node, "exams");
    List<HistoricalExamRecord> exams = new ArrayList<>(examsNode.size());
    for (Iterator<JsonNode> it = examsNode.elements(); it.hasNext(); ) {
      exams.add(exam(it.next(), userId));
    }
    return build("a user", () -> new HistoricalBaselinePage.User(userId, watermark, exams));
  }

  private HistoricalExamRecord exam(JsonNode n, UUID owner) {
    closed(n, EXAM_REQUIRED_KEYS, Set.of(EXAM_OPTIONAL_USER_ID), "an exam");
    if (n.has(EXAM_OPTIONAL_USER_ID) && !uuid(n.get(EXAM_OPTIONAL_USER_ID), "exam userId").equals(owner)) {
      throw violation("an exam belongs to another user");
    }
    UUID id = uuid(n.get("id"), "id");
    LocalDate date = date(n, "date");
    String name = text(n, "name");
    String publisher = nullableText(n, "publisher");
    String type = text(n, "type");
    Integer durationMin = nullableSmallint(n, "durationMin");
    int totalQuestions = smallint(n, "totalQuestions");
    String note = nullableText(n, "note");
    Instant createdAt = timestamp(n, "createdAt");
    Instant updatedAt = timestamp(n, "updatedAt");
    List<HistoricalExamRecord.SubjectResult> subjects = new ArrayList<>();
    for (JsonNode s : array(n, "subjects")) {
      closed(s, SUBJECT_KEYS, Set.of(), "a subject result");
      String subjectId = text(s, "subjectId");
      int correct = smallint(s, "correct");
      int wrong = smallint(s, "wrong");
      int blank = smallint(s, "blank");
      BigDecimal net = net(s);
      subjects.add(build("a subject result", () -> new HistoricalExamRecord.SubjectResult(subjectId, correct, wrong, blank, net)));
    }
    List<HistoricalExamRecord.TopicResult> topics = new ArrayList<>();
    for (JsonNode t : array(n, "topics")) {
      closed(t, TOPIC_KEYS, Set.of(), "a topic result");
      String topicId = text(t, "topicId");
      int c = smallint(t, "correctCount");
      int w = smallint(t, "wrongCount");
      int b = smallint(t, "blankCount");
      topics.add(build("a topic result", () -> new HistoricalExamRecord.TopicResult(topicId, c, w, b)));
    }
    return build(
        "an exam",
        () -> new HistoricalExamRecord(id, owner, date, name, publisher, type, durationMin, totalQuestions, note, createdAt, updatedAt, subjects, topics));
  }

  private static BigDecimal net(JsonNode s) {
    JsonNode value = s.get("net");
    if (value == null || !value.isNumber()) throw violation("net must be a number");
    BigDecimal net = value.decimalValue();
    if (net.stripTrailingZeros().scale() > 2) throw violation("net carries more than two decimals");
    return net;
  }

  private static LocalDate date(JsonNode node, String field) {
    String value = text(node, field);
    if (!DATE.matcher(value).matches()) throw violation(field + " must be YYYY-MM-DD");
    try {
      return LocalDate.parse(value);
    } catch (DateTimeParseException invalid) {
      throw violation(field + " is not a calendar date");
    }
  }

  private static Instant timestamp(JsonNode node, String field) {
    String value = text(node, field);
    if (!TIMESTAMP_6.matcher(value).matches()) throw violation(field + " must be RFC 3339 UTC with exactly six fraction digits");
    try {
      return Instant.parse(value);
    } catch (DateTimeParseException invalid) {
      throw violation(field + " is not a valid instant");
    }
  }

  private static <T> T build(String what, Supplier<T> constructor) {
    try {
      return constructor.get();
    } catch (IllegalArgumentException | NullPointerException invalid) {
      throw violation(what + " breaks a T7 / nullability rule");
    }
  }

  private static void closed(JsonNode node, Set<String> required, Set<String> optional, String what) {
    if (node == null || !node.isObject()) throw violation(what + " must be an object");
    for (Iterator<String> names = node.fieldNames(); names.hasNext(); ) {
      String name = names.next();
      if (!required.contains(name) && !optional.contains(name)) throw violation(what + " carries a property outside the contract");
    }
    for (String key : required) {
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

  private static UUID uuid(JsonNode value, String field) {
    if (value == null || !value.isTextual() || !CANONICAL_UUID.matcher(value.textValue()).matches()) {
      throw violation(field + " is not a lowercase canonical UUID");
    }
    return UUID.fromString(value.textValue());
  }

  private static HistoricalBaselineContractException violation(String what) {
    return new HistoricalBaselineContractException("assessment.get-historical-results-baseline v1 contract violation: " + what);
  }

  /** Never prints the credential. */
  @Override
  public String toString() {
    return "HttpHistoricalBaselineClient[callerId=" + callerId + ", pageSize=" + pageSize + ", credential=<redacted>]";
  }
}
