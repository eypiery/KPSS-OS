package dev.kpssos.platform.curriculum.learningmap;

import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * A read-only view of the Curriculum Registry port for the learning-map seam (WAVE7_EXECUTION_BRIEF §2 T12): {@link
 * #findById} delegates, {@link #publish} always throws. The Learning composition can therefore never publish a
 * curriculum version or append a curriculum outbox row through the resolver's registry, even though the underlying
 * adapter is the real {@code PostgresCurriculumRegistryRepository}.
 */
public final class ReadOnlyCurriculumRegistry implements CurriculumRegistryRepository {

  private final CurriculumRegistryRepository delegate;

  public ReadOnlyCurriculumRegistry(CurriculumRegistryRepository delegate) {
    this.delegate = Objects.requireNonNull(delegate, "delegate");
  }

  @Override
  public Optional<CurriculumVersion> findById(UUID id) {
    return delegate.findById(id);
  }

  /** Always refused: the learning-map seam is read only. */
  @Override
  public void publish(CurriculumVersion version, OutboxEnvelope publishedEvent) {
    throw new UnsupportedOperationException("the learning-map curriculum registry is read only");
  }
}
