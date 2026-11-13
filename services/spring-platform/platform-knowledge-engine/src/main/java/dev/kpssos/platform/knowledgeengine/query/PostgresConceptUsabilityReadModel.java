package dev.kpssos.platform.knowledgeengine.query;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link ConceptUsabilityReadModel}, bound to the Knowledge Engine context's OWN
 * {@code ContextBoundDataSource} (runtime role, {@code search_path} pinned to {@code knowledge_engine}).
 * It only SELECTs from three V016 tables — {@code backfill_checkpoint}, {@code concept}, {@code
 * concept_redirect} — and never writes.
 *
 * <p>All three reads run in ONE read-only REPEATABLE READ transaction, so the readiness verdict, the
 * watermark and the rows describe the same instant.
 *
 * <p>READINESS: the shadow is ready iff at least one backfill run has {@code status = 'completed'} and
 * no run is {@code in_progress} (a re-backfill in flight means the rows are mid-import). Until the
 * shadow consumer (W5-H) records its own apply cursor, {@code appliedSequence} is the highest completed
 * backfill watermark — the contract's "snapshot watermark right after the backfill".
 *
 * <p>Ids reach SQL only after contract validation (lowercase UUID text — no comma, no quote), as one
 * bound parameter split server-side and cast to {@code uuid[]}, so the primary-key index serves the
 * lookup. Redirects are read as the whole chain reachable from the requested ids ({@code WITH
 * RECURSIVE … UNION}, which terminates on a cycle because repeated rows are discarded).
 */
public final class PostgresConceptUsabilityReadModel implements ConceptUsabilityReadModel {

  private static final String READINESS =
      "SELECT count(*) FILTER (WHERE status = 'in_progress') AS in_progress,"
          + " max(watermark) FILTER (WHERE status = 'completed') AS watermark"
          + " FROM knowledge_engine.backfill_checkpoint";

  private static final String STATUSES =
      "SELECT id::text AS id, lifecycle_status FROM knowledge_engine.concept"
          + " WHERE id = ANY (string_to_array(?, ',')::uuid[])";

  private static final String REDIRECT_CHAINS =
      "WITH RECURSIVE chain (from_id, to_id) AS ("
          + " SELECT from_concept_id, to_concept_id FROM knowledge_engine.concept_redirect"
          + " WHERE from_concept_id = ANY (string_to_array(?, ',')::uuid[])"
          + " UNION"
          + " SELECT r.from_concept_id, r.to_concept_id FROM knowledge_engine.concept_redirect r"
          + " JOIN chain c ON r.from_concept_id = c.to_id)"
          + " SELECT from_id::text AS from_id, to_id::text AS to_id FROM chain";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresConceptUsabilityReadModel(DataSource dataSource) {
    Objects.requireNonNull(dataSource, "dataSource");
    this.jdbc = JdbcClient.create(dataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    this.tx.setReadOnly(true);
  }

  private record Readiness(long inProgress, Long watermark) {}

  @Override
  public Optional<ConceptUsabilitySnapshot> read(Set<String> conceptIds) {
    Objects.requireNonNull(conceptIds, "conceptIds");
    for (String id : conceptIds) {
      if (!ConceptUsabilityContract.isLowerUuid(id)) throw new IllegalArgumentException("concept ids must be lowercase UUIDs");
    }
    String idList = String.join(",", new TreeSet<>(conceptIds));
    return tx.execute(status -> readInSnapshot(idList));
  }

  private Optional<ConceptUsabilitySnapshot> readInSnapshot(String idList) {
    Readiness readiness =
        jdbc.sql(READINESS)
            .query((rs, n) -> new Readiness(rs.getLong("in_progress"), rs.getObject("watermark", Long.class)))
            .single();
    if (readiness.inProgress() > 0 || readiness.watermark() == null) return Optional.empty();
    if (idList.isEmpty()) return Optional.of(new ConceptUsabilitySnapshot(readiness.watermark(), Map.of(), Map.of()));

    Map<String, String> statuses = new HashMap<>();
    jdbc.sql(STATUSES).param(idList).query(rs -> {
      statuses.put(rs.getString("id"), rs.getString("lifecycle_status"));
    });
    Map<String, String> redirects = new HashMap<>();
    jdbc.sql(REDIRECT_CHAINS).param(idList).query(rs -> {
      redirects.put(rs.getString("from_id"), rs.getString("to_id"));
    });
    return Optional.of(new ConceptUsabilitySnapshot(readiness.watermark(), statuses, redirects));
  }
}
