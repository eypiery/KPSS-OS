package dev.kpssos.platform.learning.domain.glk;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.UUID;

/**
 * W7-D1 test helper — the rule results as the golden's JSON shape (field names exactly the TS mirrors') and the
 * canonical JSON form both runtimes compare: object keys sorted (UTF-16 order) at every depth, compact (the TS {@code
 * learningRuleCanonicalJson}).
 */
public final class LearningRuleCanonicalJson {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final JsonNodeFactory F = JsonNodeFactory.instance;

  private LearningRuleCanonicalJson() {}

  /** Canonical JSON of any JSON tree. */
  public static String canonical(JsonNode node) {
    StringBuilder out = new StringBuilder();
    write(node, out);
    return out.toString();
  }

  private static void write(JsonNode node, StringBuilder out) {
    if (node.isObject()) {
      List<String> names = new ArrayList<>();
      Iterator<String> it = node.fieldNames();
      while (it.hasNext()) names.add(it.next());
      names.sort(String::compareTo);
      out.append('{');
      for (int i = 0; i < names.size(); i++) {
        if (i > 0) out.append(',');
        out.append(scalar(F.textNode(names.get(i)))).append(':');
        write(node.get(names.get(i)), out);
      }
      out.append('}');
    } else if (node.isArray()) {
      out.append('[');
      for (int i = 0; i < node.size(); i++) {
        if (i > 0) out.append(',');
        write(node.get(i), out);
      }
      out.append(']');
    } else {
      if (node.isNumber() && !node.isIntegralNumber()) throw new IllegalArgumentException("only integers are allowed");
      out.append(scalar(node));
    }
  }

  private static String scalar(JsonNode node) {
    try {
      return MAPPER.writeValueAsString(node);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String id(UUID id) {
    return id.toString();
  }

  /** {@code {rows, unmapped}} as the TS {@code GlkBaselineResult}. */
  public static ObjectNode glkResult(GlkBaselineResult result) {
    ObjectNode root = F.objectNode();
    ArrayNode rows = root.putArray("rows");
    for (GlkBaselineRow row : result.rows()) {
      ObjectNode r = rows.addObject();
      r.put("conceptId", id(row.conceptId()));
      r.put("masteryScore", row.masteryScore());
      r.put("origin", row.origin());
      r.put("provenance", row.provenance());
      r.put("confidence", row.confidence());
      r.put("ruleId", row.ruleId());
      r.put("mappingId", id(row.mappingId()));
      r.put("curriculumVersionId", id(row.curriculumVersionId()));
      ArrayNode contributors = r.putArray("contributors");
      for (GlkContributor c : row.contributors()) {
        ObjectNode o = contributors.addObject();
        o.put("legacyTopicKey", c.legacyTopicKey());
        o.put("curriculumTopicId", id(c.curriculumTopicId()));
        o.put("computed", c.computed());
        if (c.contributorMasteryScore() == null) o.putNull("contributorMasteryScore");
        else o.put("contributorMasteryScore", c.contributorMasteryScore().intValue());
        o.put("fanOut", c.fanOut());
      }
    }
    ArrayNode unmapped = root.putArray("unmapped");
    for (GlkUnmappedTopic u : result.unmapped()) {
      ObjectNode o = unmapped.addObject();
      o.put("legacyTopicKey", u.legacyTopicKey());
      o.put("outcome", u.outcome().name());
    }
    return root;
  }

  /** {@code {rows}} as the TS {@code PrepConceptProgressResult}. */
  public static ObjectNode prepResult(List<PrepConceptProgressRow> result) {
    ObjectNode root = F.objectNode();
    ArrayNode rows = root.putArray("rows");
    for (PrepConceptProgressRow row : result) {
      ObjectNode r = rows.addObject();
      r.put("conceptId", id(row.conceptId()));
      r.put("isCompleted", row.isCompleted());
      ArrayNode topics = r.putArray("contributingTopicIds");
      for (UUID t : row.contributingTopicIds()) topics.add(id(t));
      r.put("ruleId", row.ruleId());
      r.put("mappingId", id(row.mappingId()));
    }
    return root;
  }

  /** {@code {rejected: code}}. */
  public static ObjectNode rejected(String code) {
    ObjectNode root = F.objectNode();
    root.put("rejected", code);
    return root;
  }
}
