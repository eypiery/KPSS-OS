package dev.kpssos.platform.knowledgeengine.publication;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.canonical.KePublishedBodies;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Builds the closed W5-C {@code KePublishedArtifactBody} of one artifact from its authoring state (W5-F; brief §4
 * "W5-C" body rules; WAVE5_KE_QB_PLAN §2.2) — the Spring port of the Core producer {@code buildKePublishedBody}
 * ({@code src/application/ke-authoring-facts.ts}), so a body built here hashes to the {@code bodyHash} Core records.
 *
 * <p>The ordering rules are applied HERE, whatever order the inputs arrive in:
 *
 * <ul>
 *   <li>every id SET (learning objectives, concepts) ascending by lowercase UUID text; a duplicate is a producer bug and
 *       is refused, never collapsed;
 *   <li>concept aliases ascending by UTF-16 code units (NOT code points, NOT the database collation);
 *   <li>block {@code factRefs} ascending by {@code factNodeId};
 *   <li>{@code quizAssessmentBlockIds}: for a {@code quiz} block the assessment ids by composition {@code position}
 *       (then id, as Core); {@code null} for every other block type (Core ignores composition rows there);
 *   <li>page {@code blocks} by {@code position} (composition order, never sorted by id);
 *   <li>every field present; empty values are {@code null}; no timestamps; {@code block.body} is the open slot.
 * </ul>
 *
 * <p>Every built body is re-checked by {@link KePublishedBodies#isPublishedArtifactBody(JsonNode)} and hashed by
 * {@link KeContentHash#contentHash(JsonNode)}: a body that violates the closed contract fails closed with
 * {@link InvalidPublishedBodyException} and is never hashed. Pure, stateless, thread-safe.
 */
public final class PublishedBodyBuilder {

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  private PublishedBodyBuilder() {}

  /** A body that cannot be built or does not satisfy the closed W5-C body contract. */
  public static final class InvalidPublishedBodyException extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;

    public InvalidPublishedBodyException(String message) {
      super(message);
    }
  }

  /** A built body with its {@code content_hash}. */
  public record PublishedBody(KeArtifactKind kind, UUID artifactId, String legacySemver, ObjectNode body, String contentHash) {
    public PublishedBody {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(artifactId, "artifactId");
      Objects.requireNonNull(body, "body");
      Objects.requireNonNull(contentHash, "contentHash");
    }

    /** The RFC 8785 canonical JSON of the body (what is stored and hashed). */
    public String canonicalJson() {
      return KeCanonicalJson.canonicalize(body);
    }
  }

  // ---- inputs -------------------------------------------------------------------------------------------------------

  public record ConceptInput(
      UUID id, String canonicalName, String shortDefinition, String subject, Collection<String> aliases, UUID redirectToConceptId) {}

  public record FactNodeInput(UUID id, UUID conceptId, String volatilityTier, String version, String canonicalValue) {}

  public record FactRefInput(UUID factNodeId, String resolutionMode) {}

  public record QuizMemberInput(UUID assessmentBlockId, int position) {}

  public record BlockInput(
      UUID id,
      String type,
      String plane,
      String subject,
      String scope,
      UUID supportsRef,
      String version,
      JsonNode body,
      Collection<UUID> learningObjectiveIds,
      Collection<UUID> conceptIds,
      Collection<FactRefInput> factRefs,
      Collection<QuizMemberInput> quizMembers) {}

  public record PageBlockInput(int position, UUID blockId, String blockVersion, String resolutionMode) {}

  public record PageInput(UUID id, String scope, Collection<UUID> learningObjectiveIds, Collection<PageBlockInput> blocks) {}

  // ---- builders -----------------------------------------------------------------------------------------------------

  public static PublishedBody concept(ConceptInput in) {
    Objects.requireNonNull(in, "concept");
    ObjectNode body = NODES.objectNode();
    body.put("kind", KeArtifactKind.Concept.wireValue());
    body.put("artifactId", requireId(in.id(), "id"));
    body.put("canonicalName", in.canonicalName());
    body.put("shortDefinition", in.shortDefinition());
    body.put("subject", in.subject());
    List<String> aliases = new ArrayList<>(in.aliases() == null ? List.of() : in.aliases());
    for (String alias : aliases) {
      if (alias == null) {
        throw new InvalidPublishedBodyException("concept alias is null");
      }
    }
    aliases.sort(KeCanonicalJson::compareUtf16);
    ArrayNode aliasArray = body.putArray("aliases");
    for (int i = 0; i < aliases.size(); i++) {
      if (i > 0 && aliases.get(i - 1).equals(aliases.get(i))) {
        throw new InvalidPublishedBodyException("duplicate concept alias");
      }
      aliasArray.add(aliases.get(i));
    }
    putIdOrNull(body, "redirectToConceptId", in.redirectToConceptId());
    return finish(KeArtifactKind.Concept, in.id(), null, body);
  }

  public static PublishedBody factNode(FactNodeInput in) {
    Objects.requireNonNull(in, "factNode");
    ObjectNode body = NODES.objectNode();
    body.put("kind", KeArtifactKind.FactNode.wireValue());
    body.put("artifactId", requireId(in.id(), "id"));
    body.put("conceptId", requireId(in.conceptId(), "conceptId"));
    body.put("volatilityTier", in.volatilityTier());
    body.put("version", in.version());
    body.put("canonicalValue", in.canonicalValue());
    return finish(KeArtifactKind.FactNode, in.id(), in.version(), body);
  }

  public static PublishedBody block(BlockInput in) {
    Objects.requireNonNull(in, "block");
    ObjectNode body = NODES.objectNode();
    body.put("kind", KeArtifactKind.Block.wireValue());
    body.put("artifactId", requireId(in.id(), "id"));
    body.put("type", in.type());
    body.put("plane", in.plane());
    body.put("subject", in.subject());
    body.put("scope", in.scope());
    putIdOrNull(body, "supportsRef", in.supportsRef());
    body.put("version", in.version());
    body.set("body", in.body() == null ? NODES.nullNode() : in.body().deepCopy());
    body.set("learningObjectiveIds", sortedIdSet(in.learningObjectiveIds(), "learningObjectiveIds"));
    body.set("conceptIds", sortedIdSet(in.conceptIds(), "conceptIds"));

    List<FactRefInput> refs = new ArrayList<>(in.factRefs() == null ? List.of() : in.factRefs());
    for (FactRefInput ref : refs) {
      if (ref == null || ref.factNodeId() == null) {
        throw new InvalidPublishedBodyException("fact ref without a fact node id");
      }
    }
    refs.sort(Comparator.comparing((FactRefInput r) -> r.factNodeId().toString(), KeCanonicalJson::compareUtf16));
    ArrayNode factRefs = body.putArray("factRefs");
    for (FactRefInput ref : refs) {
      ObjectNode node = factRefs.addObject();
      node.put("factNodeId", ref.factNodeId().toString());
      node.put("resolutionMode", ref.resolutionMode());
    }

    if ("quiz".equals(in.type())) {
      List<QuizMemberInput> members = new ArrayList<>(in.quizMembers() == null ? List.of() : in.quizMembers());
      for (QuizMemberInput member : members) {
        if (member == null || member.assessmentBlockId() == null) {
          throw new InvalidPublishedBodyException("quiz member without an assessment block id");
        }
      }
      members.sort(
          Comparator.comparingInt(QuizMemberInput::position)
              .thenComparing(m -> m.assessmentBlockId().toString(), KeCanonicalJson::compareUtf16));
      ArrayNode quiz = body.putArray("quizAssessmentBlockIds");
      for (QuizMemberInput member : members) {
        quiz.add(member.assessmentBlockId().toString());
      }
    } else {
      body.putNull("quizAssessmentBlockIds");
    }
    return finish(KeArtifactKind.Block, in.id(), in.version(), body);
  }

  public static PublishedBody page(PageInput in) {
    Objects.requireNonNull(in, "page");
    ObjectNode body = NODES.objectNode();
    body.put("kind", KeArtifactKind.Page.wireValue());
    body.put("artifactId", requireId(in.id(), "id"));
    body.put("scope", in.scope());
    body.set("learningObjectiveIds", sortedIdSet(in.learningObjectiveIds(), "learningObjectiveIds"));
    List<PageBlockInput> blocks = new ArrayList<>(in.blocks() == null ? List.of() : in.blocks());
    for (PageBlockInput block : blocks) {
      if (block == null || block.blockId() == null) {
        throw new InvalidPublishedBodyException("page block without a block id");
      }
    }
    blocks.sort(Comparator.comparingInt(PageBlockInput::position));
    ArrayNode composition = body.putArray("blocks");
    for (int i = 0; i < blocks.size(); i++) {
      if (i > 0 && blocks.get(i - 1).position() == blocks.get(i).position()) {
        throw new InvalidPublishedBodyException("two page blocks share one position");
      }
      PageBlockInput block = blocks.get(i);
      ObjectNode node = composition.addObject();
      node.put("blockId", block.blockId().toString());
      node.put("blockVersion", block.blockVersion());
      node.put("resolutionMode", block.resolutionMode());
    }
    return finish(KeArtifactKind.Page, in.id(), null, body);
  }

  // -------------------------------------------------------------------------------------------------------------------

  private static PublishedBody finish(KeArtifactKind kind, UUID id, String legacySemver, ObjectNode body) {
    if (!KePublishedBodies.isPublishedArtifactBody(body)) {
      throw new InvalidPublishedBodyException(kind.wireValue() + " " + id + " does not satisfy the closed W5-C body contract");
    }
    return new PublishedBody(kind, id, legacySemver, body, KeContentHash.contentHash(body));
  }

  private static String requireId(UUID id, String what) {
    if (id == null) {
      throw new InvalidPublishedBodyException(what + " is required");
    }
    return id.toString();
  }

  private static void putIdOrNull(ObjectNode body, String field, UUID id) {
    if (id == null) {
      body.putNull(field);
    } else {
      body.put(field, id.toString());
    }
  }

  private static ArrayNode sortedIdSet(Collection<UUID> ids, String what) {
    List<String> sorted = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (UUID id : ids == null ? List.<UUID>of() : ids) {
      if (id == null) {
        throw new InvalidPublishedBodyException(what + " holds a null id");
      }
      if (!seen.add(id.toString())) {
        throw new InvalidPublishedBodyException(what + " holds a duplicate id");
      }
      sorted.add(id.toString());
    }
    sorted.sort(KeCanonicalJson::compareUtf16);
    ArrayNode array = NODES.arrayNode();
    sorted.forEach(array::add);
    return array;
  }
}
