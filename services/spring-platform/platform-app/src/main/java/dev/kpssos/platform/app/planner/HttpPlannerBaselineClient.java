package dev.kpssos.platform.app.planner;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.planner.domain.digest.BaselineRowStates;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerBaselinePort;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * The real {@link PlannerBaselinePort} over planner-api's {@code planner.get-planner-baseline} v1 ({@code GET
 * /v1/internal/planner/planner-baseline?afterUserId=&limit=}; WAVE8_EXECUTION_BRIEF §2 T6 / T12, §4 W8-H). Spring-free,
 * so W8-K's parity CLI builds it by constructor (or through {@link PlannerCompositionAssembly}).
 *
 * <p><b>Workload auth.</b> Stage-1 pair credential headers ({@code x-service-caller} / {@code x-service-auth}) for the
 * {@code platform-planner} workload — the only caller planner-api's central ceiling {@code
 * PLANNER_BASELINE_ONLY_CALLER_IDS} admits. The credential is environment-only and is never logged, put in a URL or in an
 * exception; an empty or blank one REFUSES construction.
 *
 * <p><b>Validated against W8-C's types, fail closed.</b> The closed key set of every object is taken from the declared
 * instance fields of W8-C's generated contract classes ({@code GetPlannerBaselineResponse}, {@code
 * PlannerBaselineLearner}, {@code PlannerBaselineProgramDay}, {@code PlannerBaselineTask}, {@code TextDigest}): a missing
 * required key or ANY extra key (a Preparation key, a raw oversize topic key) throws {@link
 * PlannerBaselineContractException}. Every value rule of the schema is checked (UUIDs, T22 date / timestamp tokens,
 * SMALLINT ranges, open codes of at most 32 code points, keys of at most 128, lowercase sha256, non-negative positions),
 * then the two consumer rules the schema cannot express: page order ({@code hasPlannerBaselinePageOrder}: at most {@code
 * limit} learners, strictly ascending after the requested cursor, a cursor only as the last learner of a full page) and
 * row integrity ({@code hasPlannerBaselineRowIntegrity}: every free-text digest equals the digest of its raw value, an
 * inline topic key is never paired with an oversize digest, every {@code rowSha256} equals the recomputed {@code
 * planner.row-digest.v1} value). A transport failure, timeout or non-200 answer throws {@link
 * PlannerBaselineUnavailableException}. Never an empty page on failure.
 */
public final class HttpPlannerBaselineClient implements PlannerBaselinePort {

  /** The route path of {@code planner.get-planner-baseline} v1. */
  public static final String PATH = "/v1/internal/planner/planner-baseline";

  static final String CALLER_HEADER = "x-service-caller";
  static final String CREDENTIAL_HEADER = "x-service-auth";
  static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(30);

  private static final Pattern UUID_PATTERN =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  private static final Pattern CALLER_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9._-]{0,63}$");

  /** The closed key sets, read from W8-C's generated contract classes (their declared instance fields). */
  static final Set<String> PAGE_KEYS = keysOf(dev.kpssos.contracts.generated.GetPlannerBaselineResponse.class);

  static final Set<String> LEARNER_KEYS = keysOf(dev.kpssos.contracts.generated.PlannerBaselineLearner.class);
  static final Set<String> DAY_KEYS = keysOf(dev.kpssos.contracts.generated.PlannerBaselineProgramDay.class);
  static final Set<String> TASK_KEYS = keysOf(dev.kpssos.contracts.generated.PlannerBaselineTask.class);
  static final Set<String> DIGEST_KEYS = keysOf(dev.kpssos.contracts.generated.TextDigest.class);

  private final URI baseUrl;
  private final String callerId;
  private final String credential;
  private final int pageSize;
  private final HttpClient http;
  private final ObjectMapper objectMapper;

  /**
   * @param baseUrl the planner-api base URL ({@code http(s)://host[:port][/prefix]})
   * @param callerId the Stage-1 caller id ({@code platform-planner})
   * @param credential the caller's pair credential — environment only, never logged; empty or blank refuses construction
   * @param pageSize the default learners per page, 1..10
   * @param http the HTTP client (its connect timeout and redirect policy are the caller's)
   * @param objectMapper the JSON reader
   */
  public HttpPlannerBaselineClient(URI baseUrl, String callerId, String credential, int pageSize, HttpClient http, ObjectMapper objectMapper) {
    Objects.requireNonNull(baseUrl, "baseUrl");
    Objects.requireNonNull(callerId, "callerId");
    Objects.requireNonNull(credential, "credential");
    this.http = Objects.requireNonNull(http, "http");
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    String scheme = baseUrl.getScheme();
    if (!"http".equals(scheme) && !"https".equals(scheme)) {
      throw new IllegalArgumentException("the planner baseline base URL must be http(s)");
    }
    if (baseUrl.getHost() == null || baseUrl.getRawUserInfo() != null || baseUrl.getRawQuery() != null || baseUrl.getRawFragment() != null) {
      throw new IllegalArgumentException("the planner baseline base URL must be a plain scheme://host[:port][/prefix]");
    }
    if (!CALLER_PATTERN.matcher(callerId).matches()) {
      throw new IllegalArgumentException("a valid Stage-1 caller id is required");
    }
    if (credential.isBlank()) {
      throw new IllegalArgumentException("the planner baseline credential is required (environment only)");
    }
    if (pageSize < 1 || pageSize > PlannerBaselinePage.MAX_LEARNERS) {
      throw new IllegalArgumentException("the baseline page size must be 1.." + PlannerBaselinePage.MAX_LEARNERS);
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
  public PlannerBaselinePage fetchPage(UUID afterUserId) {
    return fetchPage(afterUserId, pageSize);
  }

  @Override
  public PlannerBaselinePage fetchPage(UUID afterUserId, int limit) {
    if (limit < 1 || limit > PlannerBaselinePage.MAX_LEARNERS) {
      throw new IllegalArgumentException("limit must be 1.." + PlannerBaselinePage.MAX_LEARNERS);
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
      throw new PlannerBaselineUnavailableException("the planner baseline is unreachable");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new PlannerBaselineUnavailableException("interrupted while reading the planner baseline");
    }
    if (response.statusCode() != 200) {
      throw new PlannerBaselineUnavailableException("the planner baseline answered HTTP " + response.statusCode());
    }
    return parse(response.body(), afterUserId, limit);
  }

  /** Parses and checks one response body against the contract and the page / integrity rules (package-private for tests). */
  PlannerBaselinePage parse(String body, UUID afterUserId, int limit) {
    JsonNode root;
    try {
      root = objectMapper.readTree(body);
    } catch (IOException notJson) {
      throw violation("the response is not JSON");
    }
    closed(root, PAGE_KEYS, "the response");
    JsonNode learnersNode = array(root, "learners");
    JsonNode next = root.get("nextAfterUserId");
    UUID cursor = next.isNull() ? null : uuid(next, "nextAfterUserId");

    List<LearnerPlannerBaseline> learners = new ArrayList<>();
    for (JsonNode node : learnersNode) {
      learners.add(learner(node));
    }
    // hasPlannerBaselinePageOrder
    if (learners.size() > limit) throw violation("the page holds more learners than the limit");
    String previous = afterUserId == null ? null : afterUserId.toString();
    for (LearnerPlannerBaseline learner : learners) {
      String current = learner.userId().toString();
      if (previous != null && current.compareTo(previous) <= 0) {
        throw violation("learners must be strictly ascending and after the cursor");
      }
      previous = current;
    }
    if (cursor != null && (learners.size() != limit || !cursor.toString().equals(previous))) {
      throw violation("nextAfterUserId must be the last learner of a full page");
    }
    // hasPlannerBaselineRowIntegrity
    for (LearnerPlannerBaseline learner : learners) {
      requireRowIntegrity(learner);
    }
    try {
      return new PlannerBaselinePage(afterUserId, learners, cursor);
    } catch (IllegalArgumentException invalid) {
      throw violation("the page is not a valid baseline page");
    }
  }

  private LearnerPlannerBaseline learner(JsonNode node) {
    closed(node, LEARNER_KEYS, "a learner");
    UUID userId = uuid(node.get("userId"), "userId");
    long plannerStream = position(node, "plannerStreamPosition");
    long plannerFactStream = position(node, "plannerFactStreamPosition");
    List<PlannerDayRow> days = new ArrayList<>();
    for (JsonNode d : array(node, "days")) days.add(day(d));
    List<PlannerTaskRow> tasks = new ArrayList<>();
    for (JsonNode t : array(node, "tasks")) tasks.add(task(t));
    return build("a learner", () -> new LearnerPlannerBaseline(userId, days, tasks, plannerStream, plannerFactStream));
  }

  private PlannerDayRow day(JsonNode n) {
    closed(n, DAY_KEYS, "a program day");
    return build(
        "a program day",
        () ->
            new PlannerDayRow(
                uuid(n.get("programDayId"), "programDayId"),
                text(n, "dayDate"),
                smallint(n, "dayNumber"),
                text(n, "phase"),
                bool(n, "isBuffer"),
                bool(n, "isExamDay"),
                bool(n, "isRestDay"),
                nullableText(n, "note"),
                nullableDigest(n, "noteDigest"),
                nullableText(n, "editNote"),
                nullableDigest(n, "editNoteDigest"),
                nullableText(n, "editedAt"),
                nullableText(n, "closedAt"),
                text(n, "createdAt"),
                text(n, "updatedAt"),
                text(n, "rowSha256")));
  }

  private PlannerTaskRow task(JsonNode n) {
    closed(n, TASK_KEYS, "a task");
    return build(
        "a task",
        () ->
            new PlannerTaskRow(
                uuid(n.get("taskId"), "taskId"),
                uuid(n.get("programDayId"), "programDayId"),
                nullableText(n, "subjectKey"),
                nullableText(n, "topicKey"),
                nullableDigest(n, "topicKeyOversize"),
                text(n, "type"),
                text(n, "title"),
                digest(n.get("titleDigest"), "titleDigest"),
                nullableSmallint(n, "targetQuestions"),
                text(n, "status"),
                nullableUuid(n, "carriedFromTaskId"),
                smallint(n, "carryCount"),
                smallint(n, "sortOrder"),
                nullableText(n, "completedAt"),
                nullableText(n, "cancelNote"),
                nullableDigest(n, "cancelNoteDigest"),
                text(n, "createdAt"),
                text(n, "updatedAt"),
                text(n, "rowSha256")));
  }

  /** {@code hasPlannerBaselineRowIntegrity}, clause by clause (W8-C {@code planner-baseline-snapshot.ts}). */
  static void requireRowIntegrity(LearnerPlannerBaseline learner) {
    for (PlannerDayRow d : learner.days()) {
      if (!sameDigest(d.noteDigest(), d.note())) throw violation("a program day noteDigest is not the digest of its note");
      if (!sameDigest(d.editNoteDigest(), d.editNote())) throw violation("a program day editNoteDigest is not the digest of its editNote");
      if (!BaselineRowStates.digestMatches(learner.userId(), d)) throw violation("a program day rowSha256 does not match its row state");
    }
    for (PlannerTaskRow t : learner.tasks()) {
      if (!sameDigest(t.titleDigest(), t.title())) throw violation("a task titleDigest is not the digest of its title");
      if (!sameDigest(t.cancelNoteDigest(), t.cancelNote())) throw violation("a task cancelNoteDigest is not the digest of its cancelNote");
      if (t.topicKey() != null
          && (t.topicKeyOversize() != null || PlannerRowDigest.codePointLength(t.topicKey()) > PlannerLegacyValues.MAX_KEY_CODE_POINTS)) {
        throw violation("a task topic key is not in its T2 form");
      }
      if (!BaselineRowStates.digestMatches(learner.userId(), t)) throw violation("a task rowSha256 does not match its row state");
    }
  }

  private static boolean sameDigest(TextDigest served, String raw) {
    return Objects.equals(served, PlannerRowDigest.textDigestOrNull(raw));
  }

  // ---- value readers ----------------------------------------------------------------------------------------------

  private static Set<String> keysOf(Class<?> contractType) {
    Set<String> keys = new LinkedHashSet<>();
    for (Field field : contractType.getDeclaredFields()) {
      if (!Modifier.isStatic(field.getModifiers()) && !field.isSynthetic()) {
        keys.add(field.getName());
      }
    }
    if (keys.isEmpty()) throw new IllegalStateException("the contract type " + contractType.getSimpleName() + " declares no property");
    return Set.copyOf(keys);
  }

  private static <T> T build(String what, Supplier<T> constructor) {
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

  private static TextDigest digest(JsonNode node, String field) {
    closed(node, DIGEST_KEYS, field);
    JsonNode sha = node.get("sha256");
    JsonNode length = node.get("length");
    if (!sha.isTextual()) throw violation(field + ".sha256 must be a string");
    if (!length.isIntegralNumber() || !length.canConvertToInt() || length.intValue() < 0) {
      throw violation(field + ".length must be a non-negative integer");
    }
    return build(field, () -> new TextDigest(sha.textValue(), length.intValue()));
  }

  private static TextDigest nullableDigest(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value != null && value.isNull()) return null;
    return digest(value, field);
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

  private static PlannerBaselineContractException violation(String what) {
    return new PlannerBaselineContractException("planner.get-planner-baseline v1 contract violation: " + what);
  }

  /** Never prints the credential. */
  @Override
  public String toString() {
    return "HttpPlannerBaselineClient[callerId=" + callerId + ", pageSize=" + pageSize + ", credential=<redacted>]";
  }
}
