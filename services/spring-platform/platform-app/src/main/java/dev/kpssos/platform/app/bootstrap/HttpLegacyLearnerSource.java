package dev.kpssos.platform.app.bootstrap;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.preparation.ConfirmedLearner;
import dev.kpssos.platform.preparation.LearnerOrdering;
import dev.kpssos.platform.preparation.LegacyLearnerSource;
import dev.kpssos.platform.preparation.LegacyLearnerSourceContractException;
import dev.kpssos.platform.preparation.LegacyLearnerStateDataset;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The real {@link LegacyLearnerSource} over the three legacy learner-state owners' internal evidence routes —
 * {@code migration.getLegacyLearnerStateEvidence} v1
 * ({@code contracts/schema/queries/migration.get-legacy-learner-state-evidence.v1.json}; Wave 3 gap S2). It lives in
 * the APPLICATION module so the Preparation context keeps its no-client rule.
 *
 * <p>For {@code page(after, limit)} it asks each owner ({@code progress}, {@code planner}, {@code assessment}) for its
 * first {@code limit} learners strictly after the cursor, then MERGES them: a learner's evidence is the union of the
 * labels every owner reported. A learner is emitted only when it is at or below the smallest cursor of the owners that
 * returned a FULL page — every owner has reported everything up to that point, so a merged learner is never missing a
 * label that a later page of a slower owner would add. The merged page holds at most {@code limit} learners, strictly
 * ascending in {@link LearnerOrdering} (PostgreSQL uuid order), so the {@code BaselineMigrationService} checkpoint
 * cursor composes directly: a restart resumes after the last committed learner.
 *
 * <p><b>Fail closed.</b> Any contract violation throws {@link LegacyLearnerSourceContractException} — an unexpected
 * owner, a foreign or unknown dataset label (an account / profile is not evidence), empty or duplicate or
 * non-canonically ordered labels, a malformed / repeated / descending / out-of-cursor user id, an oversized page, a
 * cursor that is not the last learner of a full page (or present on a short page), a missing required key, or ANY
 * key on a learner besides {@code userId} / {@code datasets} (row data never leaks in). A transport failure or a
 * non-200 answer throws {@link LearnerSourceUnavailableException}. Both abort the migration batch with no write.
 *
 * <p><b>Workload auth.</b> Stage-1 pair credential headers ({@code x-service-caller} / {@code x-service-auth}) for the
 * allowlisted {@code platform-preparation} workload. The credential is never logged, put in a URL or in an exception.
 * Every request is bounded by a connect and a request timeout.
 */
public final class HttpLegacyLearnerSource implements LegacyLearnerSource {

  /** The contract's page bound. */
  public static final int MAX_LIMIT = 500;

  static final String CALLER_HEADER = "x-service-caller";
  static final String CREDENTIAL_HEADER = "x-service-auth";

  private static final Pattern UUID_PATTERN =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  private static final Set<String> LEARNER_KEYS = Set.of("userId", "datasets");

  /** The three legacy owners: wire name, contract path and the only labels each may report. */
  public enum Owner {
    PROGRESS(
        "progress",
        "/v1/internal/progress/learner-state-evidence",
        EnumSet.of(
            LegacyLearnerStateDataset.USER_TOPIC_PROGRESS,
            LegacyLearnerStateDataset.STUDY_SESSIONS,
            LegacyLearnerStateDataset.WRONG_ANSWERS,
            LegacyLearnerStateDataset.SR_ITEMS,
            LegacyLearnerStateDataset.SR_REVIEWS)),
    PLANNER(
        "planner",
        "/v1/internal/planner/learner-state-evidence",
        EnumSet.of(LegacyLearnerStateDataset.PROGRAM_DAYS, LegacyLearnerStateDataset.TASKS)),
    ASSESSMENT(
        "assessment",
        "/v1/internal/exams/learner-state-evidence",
        EnumSet.of(
            LegacyLearnerStateDataset.EXAMS,
            LegacyLearnerStateDataset.EXAM_SUBJECT_RESULTS,
            LegacyLearnerStateDataset.EXAM_TOPIC_RESULTS));

    private final String wire;
    private final String path;
    private final Set<LegacyLearnerStateDataset> datasets;

    Owner(String wire, String path, Set<LegacyLearnerStateDataset> datasets) {
      this.wire = wire;
      this.path = path;
      this.datasets = datasets;
    }

    public String wire() {
      return wire;
    }

    public String path() {
      return path;
    }

    public Set<LegacyLearnerStateDataset> datasets() {
      return datasets;
    }
  }

  /**
   * @param baseUrls the base URL of each owner service (scheme + host [+ port] [+ path prefix]); all three are required
   * @param callerId the Stage-1 caller id (the allowlisted {@code platform-preparation} workload)
   * @param credential the caller's pair credential for these owners — never logged
   */
  public record Settings(Map<Owner, URI> baseUrls, String callerId, String credential, Duration connectTimeout, Duration requestTimeout) {
    public Settings {
      Objects.requireNonNull(baseUrls, "baseUrls");
      for (Owner owner : Owner.values()) {
        URI base = baseUrls.get(owner);
        if (base == null) throw new IllegalArgumentException("a base URL is required for the " + owner.wire() + " owner");
        String scheme = base.getScheme();
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
          throw new IllegalArgumentException("the " + owner.wire() + " base URL must be http(s)");
        }
        if (base.getRawUserInfo() != null || base.getRawQuery() != null || base.getRawFragment() != null || base.getHost() == null) {
          throw new IllegalArgumentException("the " + owner.wire() + " base URL must be a plain scheme://host[:port][/prefix]");
        }
      }
      baseUrls = Map.copyOf(baseUrls);
      if (callerId == null || !callerId.matches("^[a-z0-9][a-z0-9._-]{0,63}$")) {
        throw new IllegalArgumentException("a valid Stage-1 caller id is required");
      }
      if (credential == null || credential.isBlank()) throw new IllegalArgumentException("a workload credential is required");
      connectTimeout = positive(connectTimeout, Duration.ofSeconds(5));
      requestTimeout = positive(requestTimeout, Duration.ofSeconds(15));
    }

    private static Duration positive(Duration value, Duration fallback) {
      return value == null || value.isZero() || value.isNegative() ? fallback : value;
    }

    @Override
    public String toString() {
      return "Settings[callerId=" + callerId + ", credential=<redacted>]";
    }
  }

  private record OwnerPage(Owner owner, List<Map.Entry<UUID, EnumSet<LegacyLearnerStateDataset>>> learners, UUID cursor) {}

  private final Settings settings;
  private final HttpClient http;
  private final ObjectMapper objectMapper;

  public HttpLegacyLearnerSource(Settings settings, ObjectMapper objectMapper) {
    this.settings = Objects.requireNonNull(settings);
    this.objectMapper = Objects.requireNonNull(objectMapper);
    this.http = HttpClient.newBuilder().connectTimeout(settings.connectTimeout()).followRedirects(HttpClient.Redirect.NEVER).build();
  }

  @Override
  public List<ConfirmedLearner> page(UUID afterUserId, int limit) {
    if (limit < 1 || limit > MAX_LIMIT) throw new IllegalArgumentException("limit must be between 1 and " + MAX_LIMIT);

    TreeMap<String, EnumSet<LegacyLearnerStateDataset>> merged = new TreeMap<>();
    String horizon = null; // the smallest cursor among owners that returned a FULL page
    for (Owner owner : Owner.values()) {
      OwnerPage page = fetch(owner, afterUserId, limit);
      for (Map.Entry<UUID, EnumSet<LegacyLearnerStateDataset>> learner : page.learners()) {
        merged.computeIfAbsent(learner.getKey().toString(), k -> EnumSet.noneOf(LegacyLearnerStateDataset.class)).addAll(learner.getValue());
      }
      if (page.cursor() != null) {
        String cursor = page.cursor().toString();
        if (horizon == null || cursor.compareTo(horizon) < 0) horizon = cursor;
      }
    }

    List<ConfirmedLearner> out = new ArrayList<>(Math.min(limit, merged.size()));
    for (Map.Entry<String, EnumSet<LegacyLearnerStateDataset>> entry : merged.entrySet()) {
      if (horizon != null && entry.getKey().compareTo(horizon) > 0) break;
      if (out.size() == limit) break;
      out.add(new ConfirmedLearner(UUID.fromString(entry.getKey()), entry.getValue()));
    }
    return List.copyOf(out);
  }

  private OwnerPage fetch(Owner owner, UUID afterUserId, int limit) {
    String query = "limit=" + limit + (afterUserId == null ? "" : "&afterUserId=" + URLEncoder.encode(afterUserId.toString(), StandardCharsets.UTF_8));
    URI base = settings.baseUrls().get(owner);
    String prefix = base.getRawPath() == null ? "" : base.getRawPath().replaceAll("/+$", "");
    URI uri = URI.create(base.getScheme() + "://" + base.getRawAuthority() + prefix + owner.path() + "?" + query);

    HttpRequest request =
        HttpRequest.newBuilder(uri)
            .timeout(settings.requestTimeout())
            .header(CALLER_HEADER, settings.callerId())
            .header(CREDENTIAL_HEADER, settings.credential())
            .header("accept", "application/json")
            .GET()
            .build();
    HttpResponse<String> response;
    try {
      response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    } catch (IOException transport) {
      throw new LearnerSourceUnavailableException("the " + owner.wire() + " learner-state owner is unreachable");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new LearnerSourceUnavailableException("interrupted while reading the " + owner.wire() + " learner-state owner");
    }
    if (response.statusCode() != 200) {
      throw new LearnerSourceUnavailableException(
          "the " + owner.wire() + " learner-state owner answered HTTP " + response.statusCode());
    }
    return parse(owner, response.body(), afterUserId, limit);
  }

  private OwnerPage parse(Owner owner, String body, UUID afterUserId, int limit) {
    JsonNode root;
    try {
      root = objectMapper.readTree(body);
    } catch (IOException notJson) {
      throw violation(owner, "the response is not JSON");
    }
    if (root == null || !root.isObject()) throw violation(owner, "the response is not an object");
    JsonNode ownerNode = root.get("owner");
    if (ownerNode == null || !ownerNode.isTextual() || !owner.wire().equals(ownerNode.asText())) {
      throw violation(owner, "the response names a different owner");
    }
    JsonNode learners = root.get("learners");
    if (learners == null || !learners.isArray()) throw violation(owner, "learners must be an array");
    if (!root.has("nextAfterUserId")) throw violation(owner, "nextAfterUserId is required");
    if (learners.size() > limit) throw violation(owner, "the page holds more learners than the limit");

    List<Map.Entry<UUID, EnumSet<LegacyLearnerStateDataset>>> out = new ArrayList<>();
    String previous = afterUserId == null ? null : afterUserId.toString();
    for (Iterator<JsonNode> it = learners.elements(); it.hasNext(); ) {
      JsonNode learner = it.next();
      if (!learner.isObject()) throw violation(owner, "a learner entry must be an object");
      for (Iterator<String> keys = learner.fieldNames(); keys.hasNext(); ) {
        if (!LEARNER_KEYS.contains(keys.next())) throw violation(owner, "a learner entry carries data beyond userId and datasets");
      }
      UUID userId = strictUuid(owner, learner.get("userId"));
      String canonical = userId.toString();
      if (previous != null && canonical.compareTo(previous) <= 0) {
        throw violation(owner, "learners must be strictly ascending and after the cursor");
      }
      previous = canonical;

      JsonNode datasets = learner.get("datasets");
      if (datasets == null || !datasets.isArray() || datasets.isEmpty()) throw violation(owner, "a learner needs at least one dataset label");
      EnumSet<LegacyLearnerStateDataset> labels = EnumSet.noneOf(LegacyLearnerStateDataset.class);
      int lastOrdinal = -1;
      for (JsonNode label : datasets) {
        if (!label.isTextual()) throw violation(owner, "a dataset label must be a string");
        LegacyLearnerStateDataset dataset;
        try {
          dataset = LegacyLearnerStateDataset.valueOf(label.asText());
        } catch (IllegalArgumentException unknown) {
          throw violation(owner, "an unknown dataset label");
        }
        if (!owner.datasets().contains(dataset)) throw violation(owner, "a dataset label that does not belong to this owner");
        if (dataset.ordinal() <= lastOrdinal) throw violation(owner, "dataset labels must be unique and in canonical order");
        lastOrdinal = dataset.ordinal();
        labels.add(dataset);
      }
      out.add(Map.entry(userId, labels));
    }

    JsonNode next = root.get("nextAfterUserId");
    UUID cursor = null;
    if (!next.isNull()) {
      cursor = strictUuid(owner, next);
      if (out.size() != limit || !cursor.toString().equals(previous)) {
        throw violation(owner, "nextAfterUserId must be the last learner of a full page");
      }
    } else if (out.size() == limit) {
      throw violation(owner, "a full page must carry its cursor");
    }
    return new OwnerPage(owner, out, cursor);
  }

  private static UUID strictUuid(Owner owner, JsonNode node) {
    if (node == null || !node.isTextual() || !UUID_PATTERN.matcher(node.asText()).matches()) {
      throw violation(owner, "a malformed user id");
    }
    UUID parsed = UUID.fromString(node.asText());
    if (new UUID(0L, 0L).equals(parsed)) throw violation(owner, "a malformed user id");
    return parsed;
  }

  private static LegacyLearnerSourceContractException violation(Owner owner, String what) {
    return new LegacyLearnerSourceContractException("learner-state evidence contract violation (" + owner.wire() + "): " + what);
  }
}
