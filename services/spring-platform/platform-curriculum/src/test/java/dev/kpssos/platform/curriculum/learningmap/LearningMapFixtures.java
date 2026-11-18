package dev.kpssos.platform.curriculum.learningmap;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.curriculum.EffectiveMapping;
import dev.kpssos.platform.curriculum.MappingDisposition;
import dev.kpssos.platform.curriculum.MappingReview;
import dev.kpssos.platform.curriculum.TopicConceptMapping;
import dev.kpssos.platform.curriculum.TopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.TopicConceptResolution;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** W7-H test fixtures for the learning-map seam: in-memory registry / mapping repository and a fixture KE shadow port. */
final class LearningMapFixtures {

  static final ObjectMapper JSON = new ObjectMapper();
  static final Instant T0 = Instant.parse("2026-11-18T09:00:00Z");
  static final UUID SEALER = UUID.fromString("00000000-0000-4000-8000-0000000d0001");

  private LearningMapFixtures() {}

  /** The deterministic published v1 built from the bundled canonical JSON (never persisted). */
  static CurriculumVersion bundledV1() {
    return new CurriculumPublicationService(new InMemoryRegistry(), new CanonicalJsonCurriculumSource(JSON)).buildFromLegacySource();
  }

  static UUID synthetic(char kind, int n) {
    return UUID.fromString(String.format("00000000-0000-4000-8000-0000000%c%04x", kind, n));
  }

  /** An in-memory curriculum registry (publish stores; findById reads). */
  static final class InMemoryRegistry implements CurriculumRegistryRepository {
    final Map<UUID, CurriculumVersion> versions = new HashMap<>();

    InMemoryRegistry with(CurriculumVersion version) {
      versions.put(version.id(), version);
      return this;
    }

    @Override
    public Optional<CurriculumVersion> findById(UUID id) {
      return Optional.ofNullable(versions.get(id));
    }

    @Override
    public void publish(CurriculumVersion version, OutboxEnvelope publishedEvent) {
      versions.put(version.id(), version);
    }
  }

  /** An in-memory mapping repository holding artifacts and seals; {@code resolve} follows the Postgres adapter's rules. */
  static final class InMemoryMappings implements TopicConceptMappingRepository {
    final Map<UUID, TopicConceptMapping> mappings = new HashMap<>();
    final Map<UUID, EffectiveMapping> seals = new HashMap<>();

    /** Stores {@code entries} for the version and seals them with {@code label}; returns the mapping id. */
    UUID seal(UUID versionId, String label, List<TopicMappingEntry> entries) {
      TopicConceptMapping mapping = TopicConceptMapping.of(versionId, "w7h-test", T0, entries);
      mappings.put(mapping.id(), mapping);
      int mapped = 0;
      int needs = 0;
      int links = 0;
      for (TopicMappingEntry e : entries) {
        if (e.disposition() == MappingDisposition.MAPPED) mapped++;
        else needs++;
        links += e.concepts().size();
      }
      seals.put(versionId, new EffectiveMapping(mapping.id(), versionId, T0, SEALER, label, mapped + needs, mapped, needs, links));
      return mapping.id();
    }

    /** Stores an UNSEALED draft; returns its id. */
    UUID draft(UUID versionId, List<TopicMappingEntry> entries) {
      TopicConceptMapping mapping = TopicConceptMapping.of(versionId, "w7h-draft", T0, entries);
      mappings.put(mapping.id(), mapping);
      return mapping.id();
    }

    @Override
    public Optional<TopicConceptMapping> findMapping(UUID mappingId) {
      return Optional.ofNullable(mappings.get(mappingId));
    }

    @Override
    public List<MappingReview> findReviews(UUID mappingId) {
      return List.of();
    }

    @Override
    public Optional<EffectiveMapping> findEffective(UUID curriculumVersionId) {
      return Optional.ofNullable(seals.get(curriculumVersionId));
    }

    @Override
    public TopicConceptResolution resolve(UUID curriculumVersionId, UUID curriculumTopicId) {
      EffectiveMapping seal = seals.get(curriculumVersionId);
      if (seal == null) return TopicConceptResolution.of(TopicConceptResolution.Outcome.NO_EFFECTIVE_MAPPING);
      for (TopicMappingEntry e : mappings.get(seal.mappingId()).entries()) {
        if (!e.curriculumTopicId().equals(curriculumTopicId)) continue;
        return switch (e.disposition()) {
          case MAPPED -> TopicConceptResolution.mapped(e.concepts().stream().map(c -> c.id()).toList());
          case NEEDS_CONCEPT -> TopicConceptResolution.of(TopicConceptResolution.Outcome.NEEDS_CONCEPT);
          case AMBIGUOUS -> TopicConceptResolution.of(TopicConceptResolution.Outcome.UNRESOLVED_AMBIGUOUS);
        };
      }
      return TopicConceptResolution.of(TopicConceptResolution.Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
    }

    @Override
    public void submit(TopicConceptMapping mapping) {
      mappings.put(mapping.id(), mapping);
    }

    @Override
    public void appendReview(MappingReview review) {}

    @Override
    public void seal(EffectiveMapping seal) {
      seals.put(seal.curriculumVersionId(), seal);
    }
  }

  /** A fixture KE shadow behind the usability query port, answering by the contract's verdict rule. */
  static final class ShadowUsabilityFixture implements SpringKeShadowConceptCatalog.UsabilityQuery {
    final Map<String, KeStatus> statuses = new HashMap<>();
    final Map<String, String> redirects = new HashMap<>();
    boolean ready = true;
    int queries;

    ShadowUsabilityFixture published(UUID... ids) {
      for (UUID id : ids) statuses.put(id.toString(), KeStatus.Published);
      return this;
    }

    ShadowUsabilityFixture status(UUID id, KeStatus status) {
      statuses.put(id.toString(), status);
      return this;
    }

    ShadowUsabilityFixture redirect(UUID from, UUID to) {
      redirects.put(from.toString(), to.toString());
      return this;
    }

    @Override
    public KeGetConceptUsabilityResponse query(KeGetConceptUsabilityRequest request) {
      queries++;
      if (!ready) throw new SpringKeShadowConceptCatalog.CatalogNotReadyException(KeConceptUsabilityFailureCode.SHADOWNOTREADY);
      List<String> ids = new ArrayList<>(request.getConceptIds());
      ids.sort(String::compareTo);
      List<KeConceptUsability> out = new ArrayList<>();
      for (String id : ids) {
        KeConceptUsability c = new KeConceptUsability();
        c.setConceptId(id);
        KeStatus status = statuses.get(id);
        String redirect = status == null ? null : redirects.get(id);
        c.setLifecycleStatus(status);
        c.setRedirectToConceptId(redirect);
        c.setUsability(
            status == null
                ? KeConceptUsabilityVerdict.UNKNOWN
                : status == KeStatus.Published && redirect == null ? KeConceptUsabilityVerdict.USABLE : KeConceptUsabilityVerdict.NOTUSABLE);
        out.add(c);
      }
      KeGetConceptUsabilityResponse response = new KeGetConceptUsabilityResponse();
      response.setAppliedSequence(7);
      response.setConcepts(out);
      return response;
    }
  }
}
