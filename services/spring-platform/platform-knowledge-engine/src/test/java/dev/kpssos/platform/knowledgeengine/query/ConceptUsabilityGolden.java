package dev.kpssos.platform.knowledgeengine.query;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Test-only binding between the language-neutral golden {@code
 * contracts/conformance/knowledge-engine.get-concept-usability.v1.golden.json} (the SAME file the
 * TypeScript suite reads) and the generated Java contract types — in both directions, with the wire
 * spelling the schema fixes ({@code lifecycleStatus} omitted when absent, {@code redirectToConceptId}
 * always present).
 */
final class ConceptUsabilityGolden {

  static final ObjectMapper JSON = new ObjectMapper();
  static final JsonNode GOLDEN = read("knowledge-engine.get-concept-usability.v1.golden.json");

  private ConceptUsabilityGolden() {}

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/knowledge-engine.get-concept-usability.v1.golden.json"))) return dir;
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root (contracts/conformance) from " + Path.of("").toAbsolutePath());
  }

  private static JsonNode read(String name) {
    try {
      return JSON.readTree(Files.readString(repoRoot().resolve("contracts/conformance").resolve(name)));
    } catch (IOException e) {
      throw new IllegalStateException("cannot read golden " + name, e);
    }
  }

  static JsonNode vector(String name) {
    for (JsonNode v : GOLDEN.get("vectors")) if (name.equals(v.get("name").asText())) return v;
    throw new IllegalArgumentException("no golden vector " + name);
  }

  static KeGetConceptUsabilityRequest request(JsonNode node) {
    KeGetConceptUsabilityRequest request = new KeGetConceptUsabilityRequest();
    JsonNode ids = node.get("conceptIds");
    if (ids != null && ids.isArray()) {
      List<String> list = new ArrayList<>();
      ids.forEach(id -> list.add(id.asText()));
      request.setConceptIds(list);
    }
    return request;
  }

  static KeGetConceptUsabilityRequest request(String... ids) {
    KeGetConceptUsabilityRequest request = new KeGetConceptUsabilityRequest();
    request.setConceptIds(List.of(ids));
    return request;
  }

  /** Binds a golden response; enum members go through {@code fromWire}, so an unknown member throws. */
  static KeGetConceptUsabilityResponse response(JsonNode node) {
    KeGetConceptUsabilityResponse response = new KeGetConceptUsabilityResponse();
    response.setAppliedSequence(node.get("appliedSequence").asLong());
    List<KeConceptUsability> concepts = new ArrayList<>();
    for (JsonNode c : node.get("concepts")) {
      KeConceptUsability entry = new KeConceptUsability();
      entry.setConceptId(c.get("conceptId").asText());
      entry.setUsability(KeConceptUsabilityVerdict.fromWire(c.get("usability").asText()));
      if (c.has("lifecycleStatus")) entry.setLifecycleStatus(KeStatus.fromWire(c.get("lifecycleStatus").asText()));
      entry.setRedirectToConceptId(c.get("redirectToConceptId").isNull() ? null : c.get("redirectToConceptId").asText());
      concepts.add(entry);
    }
    response.setConcepts(concepts);
    return response;
  }

  /** Serializes a response in the wire shape so it can be compared node-for-node with the golden (parsed the same way). */
  static JsonNode toJson(KeGetConceptUsabilityResponse response) {
    ObjectNode root = JSON.createObjectNode();
    root.put("appliedSequence", response.getAppliedSequence());
    ArrayNode concepts = root.putArray("concepts");
    for (KeConceptUsability c : response.getConcepts()) {
      ObjectNode entry = concepts.addObject();
      entry.put("conceptId", c.getConceptId());
      entry.put("usability", c.getUsability().wireValue());
      if (c.getLifecycleStatus() != null) entry.put("lifecycleStatus", c.getLifecycleStatus().wireValue());
      if (c.getRedirectToConceptId() == null) entry.putNull("redirectToConceptId");
      else entry.put("redirectToConceptId", c.getRedirectToConceptId());
    }
    // re-read so number node types match the golden reader (an int-sized long reads back as IntNode)
    try {
      return JSON.readTree(JSON.writeValueAsString(root));
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }
}
