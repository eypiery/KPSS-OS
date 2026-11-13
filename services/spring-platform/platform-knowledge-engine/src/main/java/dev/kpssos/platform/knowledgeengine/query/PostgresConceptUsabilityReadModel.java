package dev.kpssos.platform.knowledgeengine.query;

import dev.kpssos.platform.knowledgeengine.shadow.KeShadowConsumer;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowCursor;
import dev.kpssos.platform.knowledgeengine.shadow.ShadowConsumerName;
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
 * It only SELECTs from four tables — {@code backfill_checkpoint}, the V018 {@code knowledge_engine_apply_cursor},
 * {@code concept}, {@code concept_redirect} — and never writes.
 *
 * <p>All reads run in ONE read-only REPEATABLE READ transaction, so the readiness verdict, the applied
 * sequence and the rows describe the same instant.
 *
 * <p>READINESS follows the shadow consumer's OWN apply cursor (W5-H, brief §7 W3-8). The shadow is ready iff
 * no backfill run is {@code in_progress} (a re-backfill in flight means the rows are mid-import — fail
 * closed), at least one run is {@code completed}, and the canonical consumer's ({@link
 * ShadowConsumerName#KNOWLEDGE_ENGINE_SHADOW}) {@code global} stream cursor is either
 * <ul>
 *   <li>absent — the consumer has not opened its stream yet, so the mirror is exactly the latest completed
 *       snapshot and {@code appliedSequence} is that watermark (the position the consumer opens at); or
 *   <li>{@code active} AND based on the latest completed run — {@code appliedSequence} is the cursor's
 *       {@code applied_sequence}.
 * </ul>
 * A HALTED cursor (a parity incident or a sequence gap) or a cursor still based on an older run (a newer
 * backfill completed, the stream is not yet rebased onto it) is NOT READY. "Latest completed" = the completed
 * run with the highest watermark (ties: latest {@code completed_at}, then {@code run_key}) — the same rule
 * V018's {@code shadow_open_cursor} uses.
 *
 * <p>Ids reach SQL only after contract validation (lowercase UUID text — no comma, no quote), as one
 * bound parameter split server-side and cast to {@code uuid[]}, so the primary-key index serves the
 * lookup. Redirects are read as the whole chain reachable from the requested ids ({@code WITH
 * RECURSIVE … UNION}, which terminates on a cycle because repeated rows are discarded).
 */
public final class PostgresConceptUsabilityReadModel implements ConceptUsabilityReadModel {

  private static final String READINESS =
      "SELECT (SELECT count(*) FROM knowledge_engine.backfill_checkpoint WHERE status = 'in_progress') AS in_progress,"
          + " l.run_key AS run_key, l.watermark AS watermark,"
          + " c.base_run_key AS cursor_base_run_key, c.applied_sequence AS cursor_applied_sequence, c.status AS cursor_status"
          + " FROM (SELECT 1) AS one"
          + " LEFT JOIN (SELECT b.run_key, b.watermark FROM knowledge_engine.backfill_checkpoint b WHERE b.status = 'completed'"
          + " ORDER BY b.watermark DESC, b.completed_at DESC, b.run_key DESC LIMIT 1) AS l ON true"
          + " LEFT JOIN knowledge_engine.knowledge_engine_apply_cursor c ON c.consumer_name = ? AND c.stream_key = ?";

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

  private record Readiness(long inProgress, String runKey, Long watermark, String cursorBaseRunKey, Long cursorAppliedSequence, String cursorStatus) {

    /** The applied sequence the shadow answers at, or {@code null} when it is NOT READY. */
    Long appliedSequence() {
      if (inProgress > 0 || runKey == null || watermark == null) return null;
      if (cursorStatus == null) return watermark; // the stream is not opened yet: the mirror is the snapshot
      if (!KeShadowCursor.ACTIVE.equals(cursorStatus) || !runKey.equals(cursorBaseRunKey)) return null;
      return cursorAppliedSequence;
    }
  }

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
            .params(ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW.value(), KeShadowConsumer.GLOBAL_STREAM)
            .query(
                (rs, n) ->
                    new Readiness(
                        rs.getLong("in_progress"),
                        rs.getString("run_key"),
                        rs.getObject("watermark", Long.class),
                        rs.getString("cursor_base_run_key"),
                        rs.getObject("cursor_applied_sequence", Long.class),
                        rs.getString("cursor_status")))
            .single();
    Long appliedSequence = readiness.appliedSequence();
    if (appliedSequence == null) return Optional.empty();
    if (idList.isEmpty()) return Optional.of(new ConceptUsabilitySnapshot(appliedSequence, Map.of(), Map.of()));

    Map<String, String> statuses = new HashMap<>();
    jdbc.sql(STATUSES).param(idList).query(rs -> {
      statuses.put(rs.getString("id"), rs.getString("lifecycle_status"));
    });
    Map<String, String> redirects = new HashMap<>();
    jdbc.sql(REDIRECT_CHAINS).param(idList).query(rs -> {
      redirects.put(rs.getString("from_id"), rs.getString("to_id"));
    });
    return Optional.of(new ConceptUsabilitySnapshot(appliedSequence, statuses, redirects));
  }
}
