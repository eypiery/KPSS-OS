package dev.kpssos.platform.learning.domain.sr;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import dev.kpssos.platform.learning.domain.mapping.TopicResolutionOutcome;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * W7-D2 test helper — reads {@code contracts/conformance/learning.global-sr-merge.v1.golden.json} (the cross-runtime golden
 * the TypeScript mirror is held to as well) and renders a {@link SrMergeResult} in the golden's JSON shape, field for
 * field, so the Spring result can be compared with the golden {@code expected} and serialized for byte comparisons.
 */
final class SrMergeGoldenJson {

  static final ObjectMapper JSON = new ObjectMapper();
  static final String GOLDEN = "contracts/conformance/learning.global-sr-merge.v1.golden.json";

  private SrMergeGoldenJson() {}

  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    for (Path p = dir; p != null; p = p.getParent()) {
      if (Files.isDirectory(p.resolve("contracts/conformance")) && Files.isDirectory(p.resolve("services/spring-platform"))) {
        return p;
      }
    }
    throw new IllegalStateException("could not locate the repository root from " + dir);
  }

  static JsonNode golden() {
    try {
      return JSON.readTree(Files.readString(repoRoot().resolve(GOLDEN)));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  static SrMergeInput input(JsonNode in) {
    List<LegacySrItem> items = new ArrayList<>();
    for (JsonNode i : in.get("items")) {
      items.add(new LegacySrItem(
          UUID.fromString(i.get("userId").asText()),
          i.get("reviewItemId").asText(),
          i.get("refType").asText(),
          text(i.get("topicId")),
          text(i.get("wrongAnswerId")),
          i.get("currentStep").asInt(),
          text(i.get("nextReviewDate")),
          i.get("status").asText(),
          i.get("lapseCount").asInt()));
    }
    List<LegacyWrongAnswerTopic> wrongAnswers = new ArrayList<>();
    for (JsonNode w : in.get("wrongAnswers")) {
      wrongAnswers.add(new LegacyWrongAnswerTopic(
          UUID.fromString(w.get("userId").asText()), w.get("wrongAnswerId").asText(), text(w.get("subjectId")), text(w.get("topicId"))));
    }
    Map<String, TopicResolution> topics = new HashMap<>();
    Iterator<Map.Entry<String, JsonNode>> it = in.get("topicResolutions").fields();
    while (it.hasNext()) {
      Map.Entry<String, JsonNode> e = it.next();
      List<UUID> concepts = new ArrayList<>();
      for (JsonNode c : e.getValue().get("conceptIds")) concepts.add(UUID.fromString(c.asText()));
      topics.put(e.getKey(), new TopicResolution(
          text(e.getValue().get("subjectKey")), TopicResolutionOutcome.valueOf(e.getValue().get("outcome").asText()), concepts));
    }
    return new SrMergeInput(items, wrongAnswers, topics);
  }

  static ObjectNode toJson(SrMergeResult result) {
    ObjectNode root = JSON.createObjectNode();
    ArrayNode states = root.putArray("states");
    for (GlobalSrStateDraft s : result.states()) {
      ObjectNode n = states.addObject();
      n.put("userId", s.key().userId().toString());
      n.put("conceptId", s.key().conceptId().toString());
      n.put("mergePolicyId", s.mergePolicyId());
      n.put("scheduleStatus", s.scheduleStatus().name());
      if (s.currentStep() == null) n.putNull("currentStep"); else n.put("currentStep", s.currentStep());
      if (s.nextReviewDate() == null) n.putNull("nextReviewDate"); else n.put("nextReviewDate", s.nextReviewDate().toString());
      n.put("lapseCount", s.lapseCount());
    }
    ArrayNode audits = root.putArray("audits");
    for (SrMergeAudit a : result.audits()) {
      ObjectNode n = audits.addObject();
      n.put("userId", a.userId().toString());
      n.put("conceptId", a.conceptId().toString());
      n.put("mergePolicyId", a.mergePolicyId());
      n.put("outcome", a.outcome().name());
      if (a.anchorReviewItemId() == null) n.putNull("anchorReviewItemId"); else n.put("anchorReviewItemId", a.anchorReviewItemId());
      ArrayNode cs = n.putArray("contributors");
      for (SrMergeContributor c : a.contributors()) {
        ObjectNode k = cs.addObject();
        k.put("reviewItemId", c.reviewItemId());
        k.put("refType", c.refType());
        k.put("disposition", c.disposition().name());
        if (c.reason() == null) k.putNull("reason"); else k.put("reason", c.reason().name());
      }
    }
    ArrayNode unmapped = root.putArray("unmapped");
    for (SrMergeUnmapped u : result.unmapped()) {
      ObjectNode n = unmapped.addObject();
      n.put("userId", u.userId().toString());
      n.put("reviewItemId", u.reviewItemId());
      n.put("refType", u.refType());
      n.put("reason", u.reason().name());
    }
    return root;
  }

  static String canonical(SrMergeResult result) {
    try {
      return JSON.writeValueAsString(toJson(result));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static String text(JsonNode n) {
    return n == null || n.isNull() ? null : n.asText();
  }
}
