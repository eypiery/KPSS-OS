package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Deterministic JSON — recursively key-sorted — so two envelopes with the same content
 * compare equal regardless of field order. Used by the backbone to decide
 * {@code ALREADY_PRESENT} vs a fail-closed same-{@code eventId} content conflict.
 */
public final class CanonicalJson {

  private static final ObjectMapper MAPPER =
      new ObjectMapper().disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

  private CanonicalJson() {}

  public static String canonicalize(Object value) {
    try {
      JsonNode tree = value instanceof JsonNode node ? node : MAPPER.valueToTree(value);
      return MAPPER.writeValueAsString(sort(tree));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("cannot canonicalize envelope", e);
    }
  }

  public static String canonicalizeJsonString(String json) {
    try {
      return MAPPER.writeValueAsString(sort(MAPPER.readTree(json)));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("cannot canonicalize envelope json", e);
    }
  }

  private static Object sort(JsonNode node) {
    if (node.isObject()) {
      Map<String, Object> sorted = new TreeMap<>();
      Iterator<Map.Entry<String, JsonNode>> fields = ((ObjectNode) node).fields();
      while (fields.hasNext()) {
        Map.Entry<String, JsonNode> field = fields.next();
        sorted.put(field.getKey(), sort(field.getValue()));
      }
      return sorted;
    }
    if (node.isArray()) {
      List<Object> items = new ArrayList<>();
      node.forEach(item -> items.add(sort(item)));
      return items;
    }
    return MAPPER.convertValue(node, Object.class);
  }
}
