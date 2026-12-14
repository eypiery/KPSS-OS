package dev.kpssos.platform.assessment.pinning;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/** In-memory fakes of the pinning ports and synthetic {@code question_bank.question_version.published} envelopes. */
final class PinningFakes {

  static final ObjectMapper JSON = new ObjectMapper();

  private PinningFakes() {}

  /** A synthetic lowercase sha256-looking hash derived from {@code seed}. */
  static String hash(String seed) {
    StringBuilder b = new StringBuilder();
    String hex = Integer.toHexString(seed.hashCode() & 0x7fffffff);
    while (b.length() < 64) b.append(hex);
    return b.substring(0, 64).replaceAll("[^0-9a-f]", "a");
  }

  static UUID uuid(int n) {
    return UUID.fromString(String.format("00000000-0000-4000-8000-%012d", n));
  }

  /** A well-formed envelope of version {@code qv} of question {@code q}. */
  static ObjectNode envelope(UUID eventId, UUID qv, UUID q, int sequence, String contentHash) {
    ObjectNode e = JSON.createObjectNode();
    e.put("eventId", eventId.toString());
    e.put("type", PublishedQuestionEvent.EVENT_TYPE);
    e.put("version", "1.0.0");
    e.put("occurredAt", "2026-11-20T00:00:00.000000Z");
    e.put("producer", "platform-question-bank");
    e.put("correlationId", "w9s-unit");
    e.putNull("causationId");
    e.put("aggregateType", PublishedQuestionEvent.AGGREGATE_TYPE);
    e.put("aggregateId", q.toString());
    e.put("aggregateVersion", sequence);
    ObjectNode p = e.putObject("payload");
    p.put("questionVersionId", qv.toString());
    p.put("questionId", q.toString());
    p.put("publishSequence", sequence);
    p.put("origin", "MIGRATION_BASELINE");
    p.put("subject", "tarih");
    p.putNull("difficulty");
    p.putArray("conceptIds");
    p.putArray("optionIds").add(uuid(901).toString()).add(uuid(902).toString());
    p.putArray("examMappings");
    p.put("rationaleReleasePolicy", "NEVER");
    p.put("contentHash", contentHash);
    p.put("publishedAt", "2026-11-20T00:00:00Z");
    return e;
  }

  static PinningBackboneMessage message(UUID eventId, long xid, ObjectNode envelope) {
    return new PinningBackboneMessage(eventId.toString(), PublishedQuestionEvent.EVENT_TYPE, envelope.toString(), Instant.EPOCH, xid);
  }

  /** A backbone that serves a fixed, ordered row list (whole transactions, as the real reader). */
  static final class FakeBackbone implements PinningBackbone {
    final List<PinningBackboneMessage> rows = new ArrayList<>();
    RuntimeException failNext;

    @Override
    public List<PinningBackboneMessage> poll(long afterAppendXid, int limit) {
      if (failNext != null) {
        RuntimeException f = failNext;
        failNext = null;
        throw f;
      }
      List<PinningBackboneMessage> page = new ArrayList<>();
      for (PinningBackboneMessage m : rows) {
        if (m.appendXid() <= afterAppendXid) continue;
        if (page.size() >= limit && page.get(page.size() - 1).appendXid() != m.appendXid()) break;
        page.add(m);
      }
      return page;
    }
  }

  /** The pinned rows, the grading keys, the cursors and the incidents, in memory. */
  static final class FakeLedger implements PinningLedger {
    final Map<UUID, PinnableQuestion> pinned = new LinkedHashMap<>();
    final Map<UUID, UUID> gradingKeys = new LinkedHashMap<>();
    final Map<String, Long> cursors = new HashMap<>();
    final List<PinIncident> incidents = new ArrayList<>();
    /** Simulates a concurrent writer pinning a version just before {@link #pin} (returns the racer's hash). */
    Function<UUID, String> racer = id -> null;

    @Override
    public long cursor(String consumerKey) {
      return cursors.computeIfAbsent(consumerKey, k -> 0L);
    }

    @Override
    public Optional<String> pinnedContentHash(UUID questionVersionId) {
      return Optional.ofNullable(pinned.get(questionVersionId)).map(PinnableQuestion::contentHash);
    }

    @Override
    public PinWrite pin(PinnableQuestion question, CursorAdvance advance) {
      String raced = racer.apply(question.questionVersionId());
      if (raced != null) {
        pinned.put(
            question.questionVersionId(),
            new PinnableQuestion(question.questionVersionId(), question.questionId(), question.publishSequence(), raced,
                question.subject(), question.snapshotJson(), question.correctOptionId()));
        return PinWrite.ALREADY_PINNED;
      }
      if (pinned.containsKey(question.questionVersionId())) return PinWrite.ALREADY_PINNED;
      if (advance != null) checkAdvance(advance);
      pinned.put(question.questionVersionId(), question);
      gradingKeys.put(question.questionVersionId(), question.correctOptionId());
      if (advance != null) cursors.put(advance.consumerKey(), advance.to());
      return PinWrite.PINNED;
    }

    @Override
    public void advance(CursorAdvance advance) {
      checkAdvance(advance);
      cursors.put(advance.consumerKey(), advance.to());
    }

    private void checkAdvance(CursorAdvance advance) {
      if (cursors.getOrDefault(advance.consumerKey(), 0L) != advance.from()) {
        throw new PinningCursorConflictException(advance.consumerKey(), advance.from());
      }
    }

    @Override
    public void raiseIncident(PinIncident incident) {
      incidents.add(incident);
    }
  }

  /** A supplier that returns a verified copy for every known version, else the scripted refusal. */
  static final class FakeSupplier implements PinnableQuestionSupplier {
    final Map<UUID, PinnableQuestion> known = new HashMap<>();
    Refused refuseAll;
    int calls;

    void know(UUID qv, UUID q, int sequence, String contentHash, UUID correct) {
      known.put(qv, new PinnableQuestion(qv, q, sequence, contentHash, "tarih", "{\"questionVersionId\":\"" + qv + "\"}", correct));
    }

    @Override
    public Outcome supply(PublishedQuestionEvent event) {
      calls++;
      if (refuseAll != null) return refuseAll;
      PinnableQuestion q = known.get(event.questionVersionId());
      if (q == null) return new Refused(PinningIncidentCode.QUESTION_VERSION_NOT_FOUND, "unknown");
      return new Supplied(q);
    }
  }
}
