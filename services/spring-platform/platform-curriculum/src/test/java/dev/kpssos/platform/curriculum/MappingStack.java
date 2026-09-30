package dev.kpssos.platform.curriculum;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The WHOLE mapping application layer over a brand-new connection pool as the ordinary non-privileged
 * runtime role: pool, repositories and services are all new objects. Building a second stack over the
 * same database is a real process restart — only PostgreSQL survives. SYNTHETIC curricula only.
 */
final class MappingStack implements AutoCloseable {

  static final Clock CLOCK = Clock.fixed(Instant.parse("2026-09-30T12:00:00.123456Z"), ZoneOffset.UTC);

  final ContextBoundDataSource ds;
  final PostgresCurriculumRegistryRepository curriculum;
  final PostgresTopicConceptMappingRepository mappings;
  final TopicConceptMappingService service;

  private MappingStack(CurriculumRegistryProvisioning p) {
    this.ds =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "curriculum-registry",
                p.adminUrl,
                CurriculumRegistryProvisioning.SCHEMA,
                CurriculumRegistryProvisioning.RUNTIME_ROLE,
                CurriculumRegistryProvisioning.RUNTIME_PW,
                4));
    this.curriculum = new PostgresCurriculumRegistryRepository(ds.dataSource(), new OutboxStore(ds.jdbc(), new ObjectMapper()));
    this.mappings = new PostgresTopicConceptMappingRepository(ds.dataSource());
    this.service = new TopicConceptMappingService(mappings, curriculum, CLOCK);
  }

  static MappingStack of(CurriculumRegistryProvisioning p) {
    return new MappingStack(p);
  }

  /**
   * Publishes a synthetic CurriculumVersion (3 topics in 2 subjects) whose id derives from {@code marker}, so
   * two markers give two distinct, independent versions.
   */
  CurriculumVersion publishVersion(String marker) {
    return new CurriculumPublicationService(curriculum, new SyntheticLegacyCurriculumSource(marker)).importFromLegacySource("mapping-it");
  }

  /** The version's topic ids in subject/topic order (the synthetic tree has exactly three). */
  static List<UUID> topicsOf(CurriculumVersion version) {
    List<UUID> topics = new ArrayList<>();
    for (CurriculumSubject subject : version.subjects()) {
      for (CurriculumTopic topic : subject.topics()) topics.add(topic.id());
    }
    return topics;
  }

  long count(String table) {
    return ds.jdbc().sql("SELECT count(*)::bigint FROM curriculum_registry." + table).query(Long.class).single();
  }

  @Override
  public void close() {
    ds.close();
  }
}
