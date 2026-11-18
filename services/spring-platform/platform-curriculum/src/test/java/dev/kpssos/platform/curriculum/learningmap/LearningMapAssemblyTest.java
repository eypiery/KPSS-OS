package dev.kpssos.platform.curriculum.learningmap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.curriculum.ConceptRef;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.curriculum.TopicConceptMappingLookup;
import dev.kpssos.platform.curriculum.TopicConceptMappingService;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import java.io.PrintWriter;
import java.sql.Connection;
import java.time.Clock;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.logging.Logger;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

/**
 * W7-H — {@link LearningMapAssembly} (WAVE7_EXECUTION_BRIEF §2 T12 (a), §4 W7-H "LearningMapAssemblyTest"): each factory
 * builds without opening a connection; the lookup adapter answers as {@code TopicConceptMappingService.resolve} on the same
 * rows and rejects null ids; {@code ReadOnlyCurriculumRegistry.publish} throws.
 */
class LearningMapAssemblyTest {

  /** A DataSource that fails the test if anything tries to connect. */
  private static final class NoConnectionDataSource implements DataSource {
    @Override
    public Connection getConnection() {
      throw new AssertionError("a factory opened a connection");
    }

    @Override
    public Connection getConnection(String user, String password) {
      throw new AssertionError("a factory opened a connection");
    }

    @Override
    public PrintWriter getLogWriter() {
      return null;
    }

    @Override
    public void setLogWriter(PrintWriter out) {}

    @Override
    public void setLoginTimeout(int seconds) {}

    @Override
    public int getLoginTimeout() {
      return 0;
    }

    @Override
    public Logger getParentLogger() {
      return Logger.getGlobal();
    }

    @Override
    public <T> T unwrap(Class<T> iface) {
      throw new UnsupportedOperationException();
    }

    @Override
    public boolean isWrapperFor(Class<?> iface) {
      return false;
    }
  }

  @Test
  void every_factory_builds_lazily_and_refuses_a_missing_datasource() {
    DataSource ds = new NoConnectionDataSource();
    assertThat(LearningMapAssembly.topicConceptMappingLookup(ds)).isNotNull();
    assertThat(LearningMapAssembly.legacyTopicReferenceResolver(ds, LearningMapFixtures.JSON)).isNotNull();
    assertThat(LearningMapAssembly.effectiveMappingSnapshotReader(ds)).isNotNull();
    LearningMappingReadiness readiness = LearningMapAssembly.mappingReadiness(ds, () -> null, true);
    assertThat(readiness.testProfile()).isTrue();
    assertThatThrownBy(() -> LearningMapAssembly.topicConceptMappingLookup((DataSource) null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> LearningMapAssembly.legacyTopicReferenceResolver(ds, null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> LearningMapAssembly.mappingReadiness(ds, null, false)).isInstanceOf(NullPointerException.class);
  }

  @Test
  void the_lookup_adapter_answers_exactly_as_the_mapping_service_on_the_same_rows() {
    CurriculumVersion v1 = LearningMapFixtures.bundledV1();
    CanonicalTopicKeyIndex index = CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON);
    UUID paragraf = index.topicId("paragraf").orElseThrow();
    UUID needs = index.topicId("islam-tarihi").orElseThrow();
    UUID c1 = LearningMapFixtures.synthetic('c', 1);
    UUID c2 = LearningMapFixtures.synthetic('c', 2);

    LearningMapFixtures.InMemoryMappings mappings = new LearningMapFixtures.InMemoryMappings();
    mappings.seal(v1.id(), SpringKeShadowConceptCatalog.LABEL, List.of(TopicMappingEntry.mapped(paragraf, new ConceptRef(c2), new ConceptRef(c1)), TopicMappingEntry.needsConcept(needs)));
    TopicConceptMappingService service =
        new TopicConceptMappingService(mappings, new LearningMapFixtures.InMemoryRegistry().with(v1), Clock.fixed(LearningMapFixtures.T0, ZoneOffset.UTC));
    TopicConceptMappingLookup adapter = LearningMapAssembly.topicConceptMappingLookup(mappings);

    UUID notInMapping = index.topicId("islamiyet-oncesi-turk-tarihi").orElseThrow();
    UUID unsealedVersion = LearningMapFixtures.synthetic('a', 5);
    for (UUID version : List.of(v1.id(), unsealedVersion)) {
      for (UUID topic : List.of(paragraf, needs, notInMapping)) {
        assertThat(adapter.resolve(version, topic)).as(version + "/" + topic).isEqualTo(service.resolve(version, topic));
      }
    }
    assertThat(adapter.resolve(v1.id(), paragraf).conceptIds()).containsExactly(c1, c2);

    assertThatThrownBy(() -> adapter.resolve(null, paragraf)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> adapter.resolve(v1.id(), null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> service.resolve(v1.id(), null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_read_only_registry_refuses_publish() {
    ReadOnlyCurriculumRegistry registry = new ReadOnlyCurriculumRegistry(new LearningMapFixtures.InMemoryRegistry());
    assertThatThrownBy(() -> registry.publish(LearningMapFixtures.bundledV1(), null)).isInstanceOf(UnsupportedOperationException.class);
  }
}
