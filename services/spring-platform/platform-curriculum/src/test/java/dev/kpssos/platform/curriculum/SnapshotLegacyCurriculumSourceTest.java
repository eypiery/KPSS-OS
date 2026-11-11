package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * Wave 3 gap S4 — {@link SnapshotLegacyCurriculumSource} reads the Node exporter's {@code kpss-core-curriculum-snapshot/v1}
 * file (a LOCAL Core database's real ids), fills the legacy ids, and node-for-node reconciliation against it detects a
 * missing, a reordered and an extra topic — each by identity, not only as a count. The snapshot here is built from the
 * bundled canonical curriculum with synthetic random ids (no real provider id).
 */
class SnapshotLegacyCurriculumSourceTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  /** A faithful exporter-shaped snapshot of the canonical curriculum, with synthetic legacy ids. */
  private static ObjectNode canonicalSnapshot() {
    LegacyCurriculumSource.LegacyCurriculumTree tree = new CanonicalJsonCurriculumSource(JSON).load();
    ObjectNode root = JSON.createObjectNode();
    root.put("format", "kpss-core-curriculum-snapshot/v1");
    root.put("curriculumVersionMarker", tree.curriculumVersionMarker());
    root.put("source", "core-local");
    ArrayNode subjects = root.putArray("subjects");
    for (LegacyCurriculumSource.LegacySubject s : tree.subjects()) {
      ObjectNode subject = subjects.addObject();
      subject.put("legacySubjectId", UUID.randomUUID().toString());
      subject.put("key", s.key());
      subject.put("name", s.name());
      subject.put("category", "gy");
      subject.put("examQuestionCount", 30);
      subject.put("sortOrder", s.sortOrder());
      ArrayNode topics = subject.putArray("topics");
      for (LegacyCurriculumSource.LegacyTopic t : s.topics()) {
        ObjectNode topic = topics.addObject();
        topic.put("legacyTopicId", UUID.randomUUID().toString());
        topic.put("key", t.key());
        topic.put("name", t.name());
        topic.put("sortOrder", t.sortOrder());
      }
    }
    ObjectNode unresolved = root.putObject("unresolved");
    unresolved.putArray("subjects");
    unresolved.putArray("topics");
    return root;
  }

  private static SnapshotLegacyCurriculumSource source(ObjectNode snapshot) {
    byte[] bytes = snapshot.toString().getBytes(StandardCharsets.UTF_8);
    return new SnapshotLegacyCurriculumSource(() -> new ByteArrayInputStream(bytes), JSON);
  }

  private static CurriculumVersion publishedCanonical() {
    return new CurriculumPublicationService(null, new CanonicalJsonCurriculumSource(JSON)).buildFromLegacySource();
  }

  private static ObjectNode firstSubject(ObjectNode snapshot) {
    return (ObjectNode) snapshot.get("subjects").get(0);
  }

  @Test
  void aFaithfulSnapshotReconcilesNodeForNode_andFillsEveryLegacyTopicId() {
    ObjectNode snapshot = canonicalSnapshot();
    SnapshotLegacyCurriculumSource source = source(snapshot);
    CurriculumVersion published = publishedCanonical();

    CurriculumReconciliationReport report = CurriculumReconciler.reconcileSnapshot(published, source);
    assertThat(report.mismatches()).isEmpty();
    assertThat(report.isNodeForNodeMatch()).isTrue();

    LegacyCurriculumSource.LegacyCurriculumTree tree = source.load();
    assertThat(tree.subjects()).allSatisfy(s -> {
      assertThat(s.legacySubjectId()).isNotNull();
      assertThat(s.topics()).allSatisfy(t -> assertThat(t.legacyTopicId()).isNotNull());
    });
    CurriculumLegacyIdMap map = CurriculumLegacyIdMap.build(published, tree);
    assertThat(map.size()).isEqualTo(report.importedTopicCount());
    UUID someLegacy = UUID.fromString(firstSubject(snapshot).get("topics").get(0).get("legacyTopicId").asText());
    assertThat(map.curriculumTopicId(someLegacy)).contains(published.subjects().get(0).topics().get(0).id());
  }

  @Test
  void publishingFromTheSnapshotPersistsTheLegacyIdsDeterministically() {
    ObjectNode snapshot = canonicalSnapshot();
    CurriculumVersion fromSnapshot = new CurriculumPublicationService(null, source(snapshot)).buildFromLegacySource();
    CurriculumVersion canonical = publishedCanonical();
    assertThat(fromSnapshot.id()).as("same marker -> same deterministic version id").isEqualTo(canonical.id());
    CurriculumTopic topic = fromSnapshot.subjects().get(0).topics().get(0);
    assertThat(topic.legacyTopicId()).isEqualTo(UUID.fromString(firstSubject(snapshot).get("topics").get(0).get("legacyTopicId").asText()));
    assertThat(CurriculumReconciler.reconcileSnapshot(fromSnapshot, source(snapshot)).isNodeForNodeMatch()).isTrue();
  }

  @Test
  void aMissingTopicIsDetected() {
    ObjectNode snapshot = canonicalSnapshot();
    ArrayNode topics = (ArrayNode) firstSubject(snapshot).get("topics");
    String removedName = topics.get(0).get("name").asText();
    topics.remove(0);

    CurriculumReconciliationReport report = CurriculumReconciler.reconcileSnapshot(publishedCanonical(), source(snapshot));

    assertThat(report.isNodeForNodeMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("topic count mismatch"));
    assertThat(report.mismatches()).anyMatch(m -> m.contains(removedName) && m.contains("no counterpart in the legacy tree"));
  }

  @Test
  void aReorderedTopicIsDetected() {
    ObjectNode snapshot = canonicalSnapshot();
    ArrayNode topics = (ArrayNode) firstSubject(snapshot).get("topics");
    ObjectNode a = (ObjectNode) topics.get(0);
    ObjectNode b = (ObjectNode) topics.get(1);
    int orderA = a.get("sortOrder").asInt();
    a.put("sortOrder", b.get("sortOrder").asInt());
    b.put("sortOrder", orderA);

    CurriculumReconciliationReport report = CurriculumReconciler.reconcileSnapshot(publishedCanonical(), source(snapshot));

    assertThat(report.isNodeForNodeMatch()).isFalse();
    assertThat(report.mismatches()).filteredOn(m -> m.contains("order mismatch")).hasSize(2);
  }

  @Test
  void anExtraTopicIsDetected_bothAsAResolvedNodeAndAsAnUnresolvedCoreRow() {
    ObjectNode resolvedExtra = canonicalSnapshot();
    ObjectNode extra = ((ArrayNode) firstSubject(resolvedExtra).get("topics")).addObject();
    extra.put("legacyTopicId", UUID.randomUUID().toString());
    extra.put("key", "a-topic-core-has-but-the-version-does-not");
    extra.put("name", "Extra topic");
    extra.put("sortOrder", 999);
    CurriculumReconciliationReport report = CurriculumReconciler.reconcileSnapshot(publishedCanonical(), source(resolvedExtra));
    assertThat(report.isNodeForNodeMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("a-topic-core-has-but-the-version-does-not") && m.contains("no imported topic"));

    ObjectNode unresolvedExtra = canonicalSnapshot();
    ObjectNode orphan = ((ArrayNode) firstSubject(unresolvedExtra).get("topics")).addObject();
    orphan.put("legacyTopicId", UUID.randomUUID().toString());
    orphan.putNull("key");
    orphan.put("name", "Hand-added Core topic");
    orphan.put("sortOrder", 998);
    ObjectNode entry = ((ArrayNode) unresolvedExtra.get("unresolved").get("topics")).addObject();
    entry.put("subject", firstSubject(unresolvedExtra).get("name").asText());
    entry.put("name", "Hand-added Core topic");
    SnapshotLegacyCurriculumSource source = source(unresolvedExtra);
    CurriculumReconciliationReport unresolvedReport = CurriculumReconciler.reconcileSnapshot(publishedCanonical(), source);
    assertThat(unresolvedReport.isNodeForNodeMatch()).isFalse();
    assertThat(unresolvedReport.mismatches()).anyMatch(m -> m.contains("Hand-added Core topic") && m.contains("no canonical key"));
    assertThat(unresolvedReport.legacyTopicCount()).isEqualTo(unresolvedReport.importedTopicCount() + 1);
  }

  @Test
  void aDifferentKnownLegacyIdIsAMismatch() {
    ObjectNode snapshot = canonicalSnapshot();
    CurriculumVersion fromSnapshot = new CurriculumPublicationService(null, source(snapshot)).buildFromLegacySource();
    ObjectNode other = snapshot.deepCopy();
    ((ObjectNode) firstSubject(other).get("topics").get(0)).put("legacyTopicId", UUID.randomUUID().toString());
    assertThat(CurriculumReconciler.reconcileSnapshot(fromSnapshot, source(other)).mismatches()).anyMatch(m -> m.contains("legacy topic id mismatch"));
  }

  @Test
  void theReaderFailsClosedOnEveryContractViolation() {
    java.util.List<Consumer<ObjectNode>> breakers =
        java.util.List.of(
            s -> s.put("format", "something-else/v1"),
            s -> s.remove("curriculumVersionMarker"),
            s -> s.putArray("subjects"),
            s -> firstSubject(s).put("legacySubjectId", "not-a-uuid"),
            s -> firstSubject(s).remove("key"),
            s -> firstSubject(s).put("examQuestionCount", 0),
            s -> firstSubject(s).put("sortOrder", "1"),
            s -> ((ObjectNode) firstSubject(s).get("topics").get(1)).put("legacyTopicId", firstSubject(s).get("topics").get(0).get("legacyTopicId").asText()),
            s -> ((ObjectNode) firstSubject(s).get("topics").get(1)).put("key", firstSubject(s).get("topics").get(0).get("key").asText()),
            s -> ((ObjectNode) s.get("subjects").get(1)).put("key", firstSubject(s).get("key").asText()),
            s -> ((ObjectNode) firstSubject(s).get("topics").get(0)).putNull("key"), // null key but not declared unresolved
            s -> ((ArrayNode) s.get("unresolved").get("subjects")).add("ghost"));
    int i = 0;
    for (Consumer<ObjectNode> breaker : breakers) {
      ObjectNode snapshot = canonicalSnapshot();
      breaker.accept(snapshot);
      SnapshotLegacyCurriculumSource source = source(snapshot);
      assertThatThrownBy(source::load).as("breaker #%s", i++).isInstanceOf(SnapshotLegacyCurriculumSource.SnapshotFormatException.class);
    }
    byte[] notJson = "{".getBytes(StandardCharsets.UTF_8);
    assertThatThrownBy(() -> new SnapshotLegacyCurriculumSource(() -> new ByteArrayInputStream(notJson), JSON).load())
        .isInstanceOf(SnapshotLegacyCurriculumSource.SnapshotFormatException.class);
  }

  @Test
  void theFileReaderReadsAnExportOnDisk_andAMissingFileFailsClosed() throws Exception {
    Path file = Files.createTempFile("curriculum-snapshot", ".json");
    try {
      Files.writeString(file, canonicalSnapshot().toString());
      assertThat(SnapshotLegacyCurriculumSource.fromFile(file, JSON).load().subjects()).isNotEmpty();
    } finally {
      Files.deleteIfExists(file);
    }
    assertThatThrownBy(() -> SnapshotLegacyCurriculumSource.fromFile(file, JSON).load())
        .isInstanceOf(SnapshotLegacyCurriculumSource.SnapshotFormatException.class);
  }

  @Test
  void theLegacyIdMapRefusesToBePartial() {
    ObjectNode snapshot = canonicalSnapshot();
    ObjectNode extra = ((ArrayNode) firstSubject(snapshot).get("topics")).addObject();
    extra.put("legacyTopicId", UUID.randomUUID().toString());
    extra.put("key", "not-in-the-published-version");
    extra.put("name", "Extra");
    extra.put("sortOrder", 999);
    LegacyCurriculumSource.LegacyCurriculumTree tree = source(snapshot).load();
    assertThatThrownBy(() -> CurriculumLegacyIdMap.build(publishedCanonical(), tree)).isInstanceOf(CurriculumLegacyIdMap.IncompleteMapException.class);
    assertThatThrownBy(() -> CurriculumLegacyIdMap.build(publishedCanonical(), new CanonicalJsonCurriculumSource(JSON).load()))
        .as("the canonical JSON honestly carries no legacy ids")
        .isInstanceOf(CurriculumLegacyIdMap.IncompleteMapException.class);
  }
}
