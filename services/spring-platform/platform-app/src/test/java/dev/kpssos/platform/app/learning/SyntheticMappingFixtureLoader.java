package dev.kpssos.platform.app.learning;

import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.ConceptCatalogView;
import dev.kpssos.platform.curriculum.ConceptRef;
import dev.kpssos.platform.curriculum.ConceptUsability;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.EffectiveMapping;
import dev.kpssos.platform.curriculum.ReviewDecision;
import dev.kpssos.platform.curriculum.TopicConceptMapping;
import dev.kpssos.platform.curriculum.TopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.TopicConceptMappingService;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;
import javax.sql.DataSource;

/**
 * W7-H — the platform-app side of the two T9 synthetic sealed-mapping fixtures (WAVE7_EXECUTION_BRIEF §2 T9). {@code
 * platform-app} tests (H, K's CLI IT, X's Java driver) cannot see platform-learning's test classpath, so this loader
 * resolves W7-D2's COMMITTED files by repo-relative path — walking up from the working directory to {@code
 * services/spring-platform}, FAILING (never skipping, T17) when the anchor or the file is absent — and seeds a disposable
 * stack through the REAL paths:
 *
 * <ul>
 *   <li>curriculum: publishes v1 from the bundled JSON (idempotent), submits the fixture's topics as a V012 mapping
 *       artifact (topic ids DERIVED as {@code CurriculumIdentity.topicId("1.0", subjectKey, topicKey)}, never stored),
 *       records one human APPROVED review and SEALS it with the fixture's catalog label through {@code
 *       TopicConceptMappingService} — the sealed mapping id is the artifact's derived id, not the fixture's own {@code
 *       mappingId};
 *   <li>Knowledge Engine shadow read model: the fixture's concepts as published, non-redirected {@code
 *       knowledge_engine.concept} rows plus one {@code completed} backfill checkpoint, so {@code
 *       PostgresConceptUsabilityReadModel} answers READY and a fresh catalog finds every concept USABLE.
 * </ul>
 *
 * <b>Not the KPSS mapping</b> (catalog label {@code w7-synthetic-fixture}, W7-D2 README).
 */
public final class SyntheticMappingFixtureLoader {

  /** The fixture's catalog label (W7-D2). */
  public static final String CATALOG_LABEL = "w7-synthetic-fixture";

  /** The curriculum version marker every fixture topic id is derived in. */
  public static final String CURRICULUM_VERSION = "1.0";

  private static final String FIXTURE_ROOT = "services/spring-platform/platform-learning/src/test/resources/w7d2/synthetic-mapping/";
  private static final UUID REVIEWER = UUID.nameUUIDFromBytes("w7h-synthetic-fixture-reviewer".getBytes(StandardCharsets.UTF_8));
  private static final Comparator<UUID> ID_ORDER = Comparator.comparing(UUID::toString);

  static final ObjectMapper STRICT =
      JsonMapper.builder()
          .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
          .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
          .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
          .build();

  private SyntheticMappingFixtureLoader() {}

  public enum Variant {
    READY("ready"),
    NOT_READY("not-ready");

    private final String directory;

    Variant(String directory) {
      this.directory = directory;
    }

    public String repoRelativePath() {
      return FIXTURE_ROOT + directory + "/mapping.json";
    }
  }

  public record Concept(UUID conceptId, String keSubject, String name, String lifecycleStatus, UUID redirectToConceptId) {}

  public record Topic(String subjectKey, String topicKey, String disposition, List<UUID> conceptIds) {
    public boolean mapped() {
      return "mapped".equals(disposition);
    }

    /** The derived curriculum topic id ({@code CurriculumIdentity.topicId("1.0", subjectKey, topicKey)}). */
    public UUID curriculumTopicId() {
      return CurriculumIdentity.topicId(CURRICULUM_VERSION, subjectKey, topicKey);
    }
  }

  /** The fixture file exactly as stored (W7-D2 closed schema). */
  public record Fixture(int fixtureVersion, String catalogLabel, UUID mappingId, String curriculumVersion, List<Concept> concepts, List<Topic> topics) {

    /** The concept -> sorted derived topic ids fan-in of every {@code mapped} topic (the expected {@code conceptFanIn}). */
    public SortedMap<UUID, List<UUID>> inverseFanIn() {
      SortedMap<UUID, List<UUID>> fanIn = new TreeMap<>(ID_ORDER);
      for (Topic t : topics) {
        for (UUID c : t.conceptIds()) fanIn.computeIfAbsent(c, k -> new ArrayList<>()).add(t.curriculumTopicId());
      }
      fanIn.replaceAll((c, ids) -> ids.stream().sorted(ID_ORDER).toList());
      return fanIn;
    }

    /** Topics sealed {@code needs_concept}. */
    public int needsConceptCount() {
      return (int) topics.stream().filter(t -> !t.mapped()).count();
    }

    /** The derived curriculum topic id of a {@code (subjectKey, topicKey)} pair of this fixture. */
    public Optional<Topic> topic(String topicKey) {
      return topics.stream().filter(t -> t.topicKey().equals(topicKey)).findFirst();
    }
  }

  /** The repo-relative file of a variant; fails when the anchor or the file is absent. */
  public static Path file(Variant variant) {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform"))) {
        Path file = dir.resolve(variant.repoRelativePath());
        if (!Files.isRegularFile(file)) throw new IllegalStateException("synthetic mapping fixture missing: " + variant.repoRelativePath());
        return file;
      }
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }

  /** Loads and checks one variant (strict reader + the T9 schema rules). */
  public static Fixture load(Variant variant) {
    Fixture f;
    try {
      f = STRICT.readValue(Files.readString(file(variant), StandardCharsets.UTF_8), Fixture.class);
    } catch (IOException e) {
      throw new UncheckedIOException("cannot read " + variant.repoRelativePath(), e);
    }
    check(f.fixtureVersion() == 1, "fixtureVersion must be 1");
    check(CATALOG_LABEL.equals(f.catalogLabel()), "catalogLabel must be " + CATALOG_LABEL);
    check(CURRICULUM_VERSION.equals(f.curriculumVersion()), "curriculumVersion must be 1.0");
    Set<UUID> concepts = new HashSet<>();
    for (Concept c : f.concepts()) {
      check(concepts.add(c.conceptId()), "duplicate concept " + c.conceptId());
      check("published".equals(c.lifecycleStatus()) && c.redirectToConceptId() == null, "every fixture concept is published and not redirected");
    }
    Set<String> keys = new HashSet<>();
    for (Topic t : f.topics()) {
      check(keys.add(t.subjectKey() + "/" + t.topicKey()), "duplicate topic " + t.topicKey());
      check(t.mapped() != t.conceptIds().isEmpty(), "conceptIds empty iff needs_concept: " + t.topicKey());
      check(t.mapped() || "needs_concept".equals(t.disposition()), "unknown disposition " + t.disposition());
      for (UUID c : t.conceptIds()) check(concepts.contains(c), "topic " + t.topicKey() + " names an unknown concept");
    }
    check(f.topics().size() == 104, "a fixture lists all 104 bundled topics");
    return f;
  }

  /**
   * Publishes curriculum v1 (idempotent) and seals the fixture as the EFFECTIVE mapping of v1 through the real mapping
   * workflow. Returns the sealed (derived) mapping id.
   */
  public static UUID sealInCurriculum(Fixture fixture, CurriculumRegistryRepository registry, TopicConceptMappingRepository mappings, ObjectMapper objectMapper) {
    TopicConceptMappingService service = new TopicConceptMappingService(mappings, registry, Clock.systemUTC());
    TopicConceptMapping artifact = submit(fixture, registry, service, objectMapper);
    service.recordReview(artifact.id(), null, ReviewDecision.APPROVED, REVIEWER, "W7-H synthetic fixture (NOT the KPSS mapping)");
    Set<UUID> known = new HashSet<>();
    fixture.concepts().forEach(c -> known.add(c.conceptId()));
    ConceptCatalogView view =
        new ConceptCatalogView() {
          @Override
          public String catalogLabel() {
            return fixture.catalogLabel();
          }

          @Override
          public Optional<ConceptUsability> usability(UUID conceptId) {
            return known.contains(conceptId) ? Optional.of(ConceptUsability.USABLE) : Optional.empty();
          }
        };
    EffectiveMapping seal = service.seal(artifact.id(), view, REVIEWER);
    return seal.mappingId();
  }

  /**
   * Publishes curriculum v1 (idempotent) and submits the fixture as an UNSEALED draft artifact of v1 through the real
   * mapping workflow (no review, no seal). Must run before v1 is sealed: the workflow refuses a submit on a sealed
   * version. Returns the stored (derived) draft id, which then names a real artifact of v1 that is NOT its effective one.
   */
  public static UUID submitDraftInCurriculum(Fixture fixture, CurriculumRegistryRepository registry, TopicConceptMappingRepository mappings, ObjectMapper objectMapper) {
    return submit(fixture, registry, new TopicConceptMappingService(mappings, registry, Clock.systemUTC()), objectMapper).id();
  }

  private static TopicConceptMapping submit(Fixture fixture, CurriculumRegistryRepository registry, TopicConceptMappingService service, ObjectMapper objectMapper) {
    new CurriculumPublicationService(registry, new CanonicalJsonCurriculumSource(objectMapper)).importFromLegacySource("w7h-synthetic-fixture");
    UUID version = CurriculumIdentity.versionId(CURRICULUM_VERSION);
    List<TopicMappingEntry> entries = new ArrayList<>();
    for (Topic t : fixture.topics()) {
      entries.add(
          t.mapped()
              ? TopicMappingEntry.mapped(t.curriculumTopicId(), t.conceptIds().stream().map(ConceptRef::new).toArray(ConceptRef[]::new))
              : TopicMappingEntry.needsConcept(t.curriculumTopicId()));
    }
    return service.submit(version, CATALOG_LABEL, entries);
  }

  /**
   * Seeds the fixture's concepts as published, non-redirected KE shadow concepts plus a completed backfill checkpoint
   * (idempotent). {@code keAdmin} must be able to INSERT into {@code knowledge_engine} (the database owner / admin).
   */
  public static void seedKnowledgeEngine(Fixture fixture, DataSource keAdmin) {
    try (Connection c = keAdmin.getConnection()) {
      try (PreparedStatement checkpoint =
          c.prepareStatement(
              "INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, processed_count, status, started_at, updated_at, completed_at)"
                  + " VALUES ('w7h-synthetic-fixture', 1, ?, 'completed', now(), now(), now()) ON CONFLICT (run_key) DO NOTHING")) {
        checkpoint.setLong(1, fixture.concepts().size());
        checkpoint.executeUpdate();
      }
      try (PreparedStatement insert =
          c.prepareStatement(
              "INSERT INTO knowledge_engine.concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name, short_definition, subject, lifecycle_status)"
                  + " VALUES (?::uuid, ?::uuid, ?::uuid, now(), now(), ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")) {
        UUID owner = UUID.nameUUIDFromBytes("w7h-synthetic-fixture-owner".getBytes(StandardCharsets.UTF_8));
        for (Concept concept : fixture.concepts()) {
          insert.setString(1, concept.conceptId().toString());
          insert.setString(2, owner.toString());
          insert.setString(3, owner.toString());
          insert.setString(4, concept.name());
          insert.setString(5, "W7-H synthetic fixture concept (NOT a KPSS concept)");
          insert.setString(6, concept.keSubject());
          insert.setString(7, concept.lifecycleStatus());
          insert.addBatch();
        }
        insert.executeBatch();
      }
    } catch (SQLException e) {
      throw new IllegalStateException("cannot seed the Knowledge Engine shadow with the synthetic fixture", e);
    }
  }

  /** Redirects one seeded concept to another (KE {@code concept_redirect}; append-only, so a redirect is permanent). */
  public static void redirect(DataSource keAdmin, UUID from, UUID to) {
    try (Connection c = keAdmin.getConnection();
        PreparedStatement s = c.prepareStatement("INSERT INTO knowledge_engine.concept_redirect (from_concept_id, to_concept_id) VALUES (?::uuid, ?::uuid)")) {
      s.setString(1, from.toString());
      s.setString(2, to.toString());
      s.executeUpdate();
    } catch (SQLException e) {
      throw new IllegalStateException("cannot redirect a seeded concept", e);
    }
  }

  private static void check(boolean ok, String what) {
    if (!ok) throw new IllegalStateException("synthetic mapping fixture: " + what);
  }
}
