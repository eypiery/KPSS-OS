package dev.kpssos.platform.app.assessment.transport;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptResult;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptView;
import dev.kpssos.platform.assessment.application.AttemptModel.ViewAnswer;
import dev.kpssos.platform.assessment.application.AttemptModel.ViewQuestion;
import dev.kpssos.platform.assessment.application.AttemptRefusal;
import dev.kpssos.platform.assessment.application.AttemptRefusedException;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.ValidationException;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Strict closed-request parser, learner-safe wire mapper, and refusal-to-HTTP translator for the W9-P Assessment
 * attempt routes (WAVE9_EXECUTION_BRIEF §2 T6, T9, T10, D-W9-6, D-W9-7, D-W9-8, §4 W9-P).
 *
 * <p>Request bodies are parsed explicitly inside the controller AFTER T9 caller authorization and JWT verification so an
 * unauthorized caller never learns anything from input validation (authorize → JWT → parse).
 */
public final class AttemptWireMapper {

  /** Maximum question count in {@code StartAttemptRequest} (D-W9-6). */
  static final int MAX_ATTEMPT_QUESTIONS = 120;

  /** Bounded request body cap (120 UUIDs + JSON overhead fits easily in 32 KiB). */
  private static final int MAX_BODY_BYTES = 32 * 1024;

  /** {@code QuestionBankLowerUuid}: lowercase canonical hyphenated UUID only. */
  private static final Pattern LOWER_UUID =
      Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  private final ObjectMapper json;

  public AttemptWireMapper(ObjectMapper json) {
    this.json = Objects.requireNonNull(json, "json");
  }

  /** Rejects any query string (no client-controlled selector). */
  public void requireNoQuery(HttpServletRequest request) {
    String queryString = request.getQueryString();
    if (queryString != null && !queryString.isEmpty()) {
      throw new ValidationException("query parameters are not permitted");
    }
  }

  /** Rejects any query parameter or non-empty body (exact-empty request, e.g. GET / submit). */
  public void requireExactlyEmpty(HttpServletRequest request) {
    requireNoQuery(request);
    if (request.getContentLengthLong() > 0 || request.getHeader("transfer-encoding") != null) {
      throw new ValidationException("the request must be empty");
    }
    byte[] body = readBodyBytes(request);
    if (body.length > 0) {
      throw new ValidationException("the request must be empty");
    }
  }

  /** Parses a lowercase canonical UUID path segment. */
  public UUID parseLowerUuid(String raw, String fieldName) {
    if (raw == null || !LOWER_UUID.matcher(raw).matches()) {
      throw new ValidationException(fieldName + " must be a lowercase UUID");
    }
    return UUID.fromString(raw);
  }

  /**
   * Parses and validates a closed {@code StartAttemptRequest}: {@code {questionVersionIds: [lower-uuid...]}} with 1..120
   * unique items and no extra property (no user or Preparation selector).
   */
  public List<UUID> parseStartAttemptRequest(HttpServletRequest request) {
    requireNoQuery(request);
    JsonNode root = parseJsonObject(request);
    if (root.size() != 1 || !root.has("questionVersionIds")) {
      throw new ValidationException("request must contain only questionVersionIds");
    }
    JsonNode list = root.get("questionVersionIds");
    if (list == null || !list.isArray()) {
      throw new ValidationException("questionVersionIds must be an array");
    }
    if (list.isEmpty() || list.size() > MAX_ATTEMPT_QUESTIONS) {
      throw new PlatformException(
          ErrorCategory.VALIDATION,
          AttemptRefusal.ATTEMPT_SIZE_OUT_OF_RANGE.name(),
          "questionVersionIds must contain between 1 and " + MAX_ATTEMPT_QUESTIONS + " items");
    }
    List<UUID> ids = new ArrayList<>(list.size());
    Set<UUID> seen = new HashSet<>(list.size());
    for (JsonNode item : list) {
      if (item == null || !item.isTextual() || !LOWER_UUID.matcher(item.asText()).matches()) {
        throw new ValidationException("every questionVersionId must be a lowercase UUID");
      }
      UUID id = UUID.fromString(item.asText());
      if (!seen.add(id)) {
        throw new PlatformException(
            ErrorCategory.VALIDATION,
            AttemptRefusal.DUPLICATE_QUESTION.name(),
            "questionVersionIds must not contain duplicates");
      }
      ids.add(id);
    }
    return List.copyOf(ids);
  }

  /**
   * Parses and validates a closed {@code RecordAnswerRequest}: {@code {selectedOptionId: lower-uuid | null}} with no extra
   * property. Returns {@code null} when the learner selects blank.
   */
  public UUID parseRecordAnswerRequest(HttpServletRequest request) {
    requireNoQuery(request);
    JsonNode root = parseJsonObject(request);
    if (root.size() != 1 || !root.has("selectedOptionId")) {
      throw new ValidationException("request must contain only selectedOptionId");
    }
    JsonNode selected = root.get("selectedOptionId");
    if (selected == null || selected.isNull()) {
      return null;
    }
    if (!selected.isTextual() || !LOWER_UUID.matcher(selected.asText()).matches()) {
      throw new ValidationException("selectedOptionId must be a lowercase UUID or null");
    }
    return UUID.fromString(selected.asText());
  }

  /** Maps {@link AttemptView} to the W9-C {@code LearnerAttemptView} wire form (closed, {@code responses} key). */
  public Map<String, Object> toLearnerAttemptView(AttemptView view) {
    Objects.requireNonNull(view, "view");
    List<Map<String, Object>> questions = new ArrayList<>(view.questions().size());
    for (ViewQuestion q : view.questions()) {
      JsonNode snapshot;
      try {
        snapshot = json.readTree(q.snapshotJson());
      } catch (IOException e) {
        throw new IllegalStateException("pinned snapshot is not valid JSON", e);
      }
      Map<String, Object> question = new LinkedHashMap<>();
      question.put("position", q.position());
      question.put("snapshot", snapshot);
      questions.add(question);
    }
    List<Map<String, Object>> responses = new ArrayList<>(view.answers().size());
    for (ViewAnswer a : view.answers()) {
      Map<String, Object> response = new LinkedHashMap<>();
      response.put("questionVersionId", a.questionVersionId().toString());
      response.put("selectedOptionId", a.selectedOptionId() == null ? null : a.selectedOptionId().toString());
      responses.add(response);
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("attemptId", view.attemptId().toString());
    body.put("status", view.status().name());
    body.put("questions", questions);
    body.put("responses", responses);
    return AssessmentLearnerSafety.requireLearnerSafe(body);
  }

  /**
   * Maps {@link AttemptResult} to the W9-C {@code LearnerResultView} wire form (closed, per-subject tallies only,
   * sections in ascending ordinal order of {@code subject}; no key, no per-question outcome, no scoring-policy field).
   */
  public Map<String, Object> toLearnerResultView(AttemptResult result) {
    Objects.requireNonNull(result, "result");
    List<SectionTally> sorted = new ArrayList<>(result.sections());
    sorted.sort(Comparator.comparing(SectionTally::section));
    List<Map<String, Object>> sections = new ArrayList<>(sorted.size());
    for (SectionTally t : sorted) {
      Map<String, Object> section = new LinkedHashMap<>();
      section.put("subject", t.section());
      section.put("rightCount", t.correct());
      section.put("wrongCount", t.wrong());
      section.put("blankCount", t.blank());
      section.put("net", t.net());
      sections.add(section);
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("attemptId", result.attemptId().toString());
    body.put("submittedAt", DateTimeFormatter.ISO_INSTANT.format(result.submittedAt()));
    body.put("sections", sections);
    return AssessmentLearnerSafety.requireLearnerSafe(body);
  }

  /** Translates a typed domain/service refusal into the foundation {@link PlatformException} HTTP status taxonomy. */
  public static PlatformException mapRefusal(AttemptRefusedException failure) {
    AttemptRefusal refusal = failure.refusal();
    return switch (refusal) {
      case NOT_FOUND -> new PlatformException(ErrorCategory.NOT_FOUND, refusal.name(), "Attempt not found.");
      case PREPARATION_NOT_ESTABLISHED ->
          new PlatformException(ErrorCategory.NOT_FOUND, refusal.name(), "Baseline preparation is not established.");
      case ATTEMPT_ALREADY_SUBMITTED ->
          new PlatformException(ErrorCategory.CONFLICT, refusal.name(), "Attempt has already been submitted.");
      case QUESTION_NOT_PINNED ->
          new PlatformException(ErrorCategory.CONFLICT, refusal.name(), "Requested question version is not pinned.");
      case SCORING_POLICY_NOT_REGISTERED ->
          new PlatformException(ErrorCategory.CONFLICT, refusal.name(), "Scoring policy is not registered.");
      case ATTEMPT_SIZE_OUT_OF_RANGE, DUPLICATE_QUESTION, QUESTION_NOT_IN_ATTEMPT, OPTION_NOT_IN_QUESTION ->
          new PlatformException(ErrorCategory.VALIDATION, refusal.name(), "Attempt request is invalid.");
      case GRADING_KEY_UNAVAILABLE ->
          new PlatformException(ErrorCategory.UNAVAILABLE, refusal.name(), "Grading key is unavailable.");
    };
  }

  private JsonNode parseJsonObject(HttpServletRequest request) {
    byte[] raw = readBodyBytes(request);
    if (raw.length == 0) {
      throw new ValidationException("Request body is required.");
    }
    JsonNode node;
    try {
      node = json.readTree(new String(raw, StandardCharsets.UTF_8));
    } catch (IOException malformed) {
      throw new ValidationException("Request body is invalid or malformed.");
    }
    if (node == null || !node.isObject()) {
      throw new ValidationException("Request body must be a JSON object.");
    }
    return node;
  }

  private static byte[] readBodyBytes(HttpServletRequest request) {
    try (InputStream in = request.getInputStream()) {
      byte[] chunk = in.readNBytes(MAX_BODY_BYTES + 1);
      if (chunk.length > MAX_BODY_BYTES) {
        throw new ValidationException("Request body exceeds maximum allowed size.");
      }
      return chunk;
    } catch (IOException e) {
      throw new ValidationException("Request body could not be read.");
    }
  }
}
