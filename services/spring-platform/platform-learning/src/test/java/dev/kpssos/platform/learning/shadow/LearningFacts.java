package dev.kpssos.platform.learning.shadow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import dev.kpssos.platform.learning.port.LegacyTags;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * W7-F test builders of {@code learning_fact_stream} envelopes in the W7-C v1 shapes (synthetic values only). Every
 * builder returns the envelope as a mutable JSON tree so a test can degrade it; {@link #canonical} renders the RFC 8785
 * text the progress-api relay writes into {@code canonical_envelope}.
 */
public final class LearningFacts {

  public static final ObjectMapper JSON = new ObjectMapper();
  public static final String CREATED = "2026-11-01T10:00:00.000000Z";
  public static final String UPDATED = "2026-11-02T10:00:00.000000Z";

  private LearningFacts() {}

  public static String sha256(String text) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  public static ObjectNode textDigest(String text) {
    ObjectNode d = JSON.createObjectNode();
    d.put("sha256", sha256(text));
    d.put("length", text.getBytes(StandardCharsets.UTF_8).length);
    return d;
  }

  /**
   * The {@code TagsDigest} of a tags value (JCS = JSON.stringify for strings, nulls and nested sub-arrays; count = the
   * PostgreSQL {@code cardinality}, i.e. the leaf count).
   */
  public static ObjectNode tagsDigest(List<?> tags) {
    ObjectNode d = JSON.createObjectNode();
    d.put("sha256", sha256(CanonicalJson.canonicalize(tags)));
    d.put("count", LegacyTags.cardinality(tags));
    return d;
  }

  public static ObjectNode envelope(String type, UUID user, long sequence, ObjectNode payload) {
    ObjectNode e = JSON.createObjectNode();
    e.put("eventId", UUID.randomUUID().toString());
    e.put("type", type);
    e.put("version", "1.0.0");
    e.put("occurredAt", Instant.parse("2026-11-18T09:30:00Z").plusSeconds(sequence).toString());
    e.put("traceId", "w7f-test-" + sequence);
    e.put("producer", "kpss-progress-api");
    e.set("payload", payload);
    e.put("correlationId", "w7f-test-" + sequence);
    e.putNull("causationId");
    e.put("aggregateType", "learner_learning_facts");
    e.put("aggregateId", user.toString());
    e.put("aggregateVersion", sequence);
    return e;
  }

  public static String canonical(ObjectNode envelope) {
    return CanonicalJson.canonicalize(envelope);
  }

  public static LearningBackboneMessage message(ObjectNode envelope, long appendXid) {
    return new LearningBackboneMessage(envelope.path("eventId").asText(), envelope.path("type").asText(), canonical(envelope), Instant.now(), appendXid);
  }

  // ------------------------------------------------------------------------------------------------ sr items

  public static ObjectNode srItem(
      UUID user, long seq, UUID itemId, String refType, String topicId, UUID wrongAnswerId, int lapseCount, String nextReviewDate, String status, int step) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("reviewItemId", itemId.toString());
    p.put("deleted", false);
    ObjectNode s = p.putObject("state");
    s.put("refType", refType);
    if (topicId == null) {
      s.putNull("topicId");
    } else {
      s.put("topicId", topicId);
    }
    if (wrongAnswerId == null) {
      s.putNull("wrongAnswerId");
    } else {
      s.put("wrongAnswerId", wrongAnswerId.toString());
    }
    s.put("currentStep", step);
    s.put("nextReviewDate", nextReviewDate);
    s.put("status", status);
    s.put("lapseCount", lapseCount);
    s.put("createdAt", CREATED);
    s.put("updatedAt", UPDATED);
    return envelope("sr.item.state.changed", user, seq, p);
  }

  public static ObjectNode konuItem(UUID user, long seq, UUID itemId, String topicKey, String nextReviewDate, int step, String status) {
    return srItem(user, seq, itemId, "konu", topicKey, null, 0, nextReviewDate, status, step);
  }

  public static ObjectNode srItemDeleted(UUID user, long seq, UUID itemId) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("reviewItemId", itemId.toString());
    p.put("deleted", true);
    p.putNull("state");
    return envelope("sr.item.state.changed", user, seq, p);
  }

  // ------------------------------------------------------------------------------------------------ reviews

  public static ObjectNode srReview(UUID user, long seq, UUID reviewId, UUID itemId, String result, int before, int after, String reviewedAt) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("srReviewId", reviewId.toString());
    p.put("reviewItemId", itemId.toString());
    p.put("change", "recorded");
    ObjectNode r = p.putObject("review");
    r.put("result", result);
    r.put("stepBefore", before);
    r.put("stepAfter", after);
    r.put("reviewedAt", reviewedAt);
    return envelope("sr.review.recorded", user, seq, p);
  }

  public static ObjectNode srReviewRemoved(UUID user, long seq, UUID reviewId, UUID itemId) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("srReviewId", reviewId.toString());
    p.put("reviewItemId", itemId.toString());
    p.put("change", "removed");
    p.putNull("review");
    return envelope("sr.review.recorded", user, seq, p);
  }

  // ------------------------------------------------------------------------------------------------ study sessions

  public static ObjectNode studySession(UUID user, long seq, UUID id, String date, String subjectId, String topicId, int questions, String source) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("studySessionId", id.toString());
    p.put("deleted", false);
    ObjectNode s = p.putObject("state");
    s.put("date", date);
    s.put("subjectId", subjectId);
    s.put("topicId", topicId);
    s.putNull("taskId");
    s.put("questionCount", questions);
    s.put("correct", Math.max(0, questions - 2));
    s.put("wrong", Math.min(questions, 1));
    s.put("blank", Math.min(Math.max(questions - 1, 0), 1));
    s.put("durationMin", 25);
    if (source == null) {
      s.putNull("source");
    } else {
      s.set("source", textDigest(source));
    }
    s.put("createdAt", CREATED);
    return envelope("study.session.state.changed", user, seq, p);
  }

  public static ObjectNode studySessionDeleted(UUID user, long seq, UUID id) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("studySessionId", id.toString());
    p.put("deleted", true);
    p.putNull("state");
    return envelope("study.session.state.changed", user, seq, p);
  }

  // ------------------------------------------------------------------------------------------------ wrong answers

  public static ObjectNode wrongAnswer(UUID user, long seq, UUID id, String subjectId, String topicId, String status, String reasoning) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("wrongAnswerId", id.toString());
    p.put("deleted", false);
    ObjectNode s = p.putObject("state");
    s.put("subjectId", subjectId);
    s.put("topicId", topicId);
    s.putNull("source");
    s.put("difficulty", "orta");
    s.put("mistakeReason", "dikkat");
    s.set("correctReasoning", textDigest(reasoning));
    s.set("tags", tagsDigest(List.of("t1")));
    s.put("status", status);
    s.put("consecutiveCorrect", 0);
    s.putNull("examId");
    s.put("hasPhoto", false);
    s.put("createdAt", CREATED);
    s.put("updatedAt", UPDATED);
    return envelope("wrong.answer.changed", user, seq, p);
  }

  public static ObjectNode wrongAnswerDeleted(UUID user, long seq, UUID id) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("wrongAnswerId", id.toString());
    p.put("deleted", true);
    p.putNull("state");
    return envelope("wrong.answer.changed", user, seq, p);
  }

  // ------------------------------------------------------------------------------------------------ topic progress

  public static ObjectNode topicProgress(UUID user, long seq, String topicKey, boolean completed, int score, boolean calculated, String cause) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("topicKey", topicKey);
    p.put("deleted", false);
    p.put("cause", cause);
    ObjectNode s = p.putObject("state");
    s.put("isCompleted", completed);
    s.put("masteryScore", score);
    if (calculated) {
      s.set("masteryComponents", textDigest("{\"accuracy\": " + score + "}"));
      s.put("masteryCalculatedAt", UPDATED);
    } else {
      s.putNull("masteryComponents");
      s.putNull("masteryCalculatedAt");
    }
    s.put("createdAt", CREATED);
    s.put("updatedAt", UPDATED);
    return envelope("topic.progress.changed", user, seq, p);
  }

  public static ObjectNode topicProgressDeleted(UUID user, long seq, String topicKey) {
    ObjectNode p = JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("topicKey", topicKey);
    p.put("deleted", true);
    p.put("cause", "import_backup");
    p.putNull("state");
    return envelope("topic.progress.changed", user, seq, p);
  }
}
