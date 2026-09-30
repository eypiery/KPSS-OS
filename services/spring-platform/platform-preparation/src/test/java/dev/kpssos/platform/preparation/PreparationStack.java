package dev.kpssos.platform.preparation;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.preparation.PreparationService.CreatePreparationCommand;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * The WHOLE Preparation application layer over a brand-new connection pool: pool, outbox store,
 * repository, services and adapter are all new objects. Building a second one over the same
 * database is a real process restart — only PostgreSQL survives.
 */
final class PreparationStack implements AutoCloseable {

  static final Clock CLOCK = Clock.fixed(Instant.parse("2026-09-30T12:00:00.123456Z"), ZoneOffset.UTC);
  static final UUID EXAM = BaselineTarget.KPSS_V1.examVersionId();
  static final UUID CURRICULUM = BaselineTarget.KPSS_V1.curriculumVersionId();

  final ContextBoundDataSource ds;
  final OutboxStore outbox;
  final PostgresPreparationRepository repo;
  final PreparationService service;
  final BaselineMigrationService migration;
  final PreparationCompatibilityAdapter adapter;
  final PreparationReconciliationService reconciliation;

  private PreparationStack(PreparationProvisioning p, Clock clock) {
    this.ds = p.newRuntimeDataSource();
    this.outbox = new OutboxStore(ds.jdbc(), new ObjectMapper());
    this.repo = new PostgresPreparationRepository(ds.dataSource(), outbox);
    this.service = new PreparationService(repo, PinnedVersionValidator.forBaseline(BaselineTarget.KPSS_V1), clock);
    this.migration = new BaselineMigrationService(repo, BaselineTarget.KPSS_V1, clock);
    this.adapter = new PreparationCompatibilityAdapter(repo);
    this.reconciliation = new PreparationReconciliationService(repo, adapter, adapter, BaselineTarget.KPSS_V1);
  }

  static PreparationStack of(PreparationProvisioning p) {
    return new PreparationStack(p, CLOCK);
  }

  static PreparationStack of(PreparationProvisioning p, Clock clock) {
    return new PreparationStack(p, clock);
  }

  Preparation create(UUID user) {
    return service.createPreparation(new CreatePreparationCommand(UUID.randomUUID(), user, EXAM, CURRICULUM, PreparationOrigin.UserCreated), "it-req");
  }

  long count(String table) {
    return ds.jdbc().sql("SELECT count(*)::bigint FROM preparation." + table).query(Long.class).single();
  }

  @Override
  public void close() {
    ds.close();
  }
}
