package dev.kpssos.platform.app.knowledgeengine;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineBackfillPrivilegeGuard;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.BackfillResult;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillRejectedException;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillRejection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/**
 * The OPERATOR entry point of the Knowledge Engine authoring backfill (W5-F, wired by W5-W): runs {@link
 * AuthoringBackfillService#run} ONCE at startup, after the migration and runtime-privilege gates, for the configured run
 * key. Exists only behind {@link KnowledgeEngineBackfillEnabledCondition} — never on a normal boot.
 *
 * <p>Before anything is imported, the import-only pool's identity is checked against its EXACT V016 boundary by {@link
 * KnowledgeEngineBackfillPrivilegeGuard} (WAVE5_EXECUTION_BRIEF §7 W5-8 (b)); an under- or over-privileged backfill role
 * aborts startup and nothing is read from the snapshot.
 *
 * <p>Fail closed: a refused unit ({@link BackfillRejectedException}), a stale snapshot or a run-key conflict aborts
 * startup; the refused unit was rolled back and its checkpoint stays, so a corrected re-run resumes there. The log line
 * carries bounded counters only — never a row, a key value or a credential. A completed run key is a verified no-op.
 */
public final class KnowledgeEngineBackfillRunner implements ApplicationRunner, Ordered {

  private final KnowledgeEngineBackfillPrivilegeGuard privilegeGuard;
  private final AuthoringBackfillService service;
  private final String runKey;
  private final StructuredLogger log;
  private final AtomicReference<BackfillResult> lastResult = new AtomicReference<>();

  public KnowledgeEngineBackfillRunner(
      KnowledgeEngineBackfillPrivilegeGuard privilegeGuard, AuthoringBackfillService service, String runKey, StructuredLogger log) {
    this.privilegeGuard = Objects.requireNonNull(privilegeGuard, "privilegeGuard");
    this.service = Objects.requireNonNull(service, "service");
    this.runKey = Objects.requireNonNull(runKey, "runKey");
    this.log = Objects.requireNonNull(log, "log");
  }

  @Override
  public int getOrder() {
    return Ordered.LOWEST_PRECEDENCE - 100; // after the migration gate and every context privilege guard
  }

  @Override
  public void run(ApplicationArguments args) {
    privilegeGuard.enforce(); // exact import-only boundary first (fail closed: nothing imported on a mismatch)
    BackfillResult result;
    try {
      result = service.run(runKey);
    } catch (BackfillRejectedException rejected) {
      Map<String, Integer> byReason = new TreeMap<>();
      for (BackfillRejection r : rejected.rejections()) {
        byReason.merge(r.reason().name(), 1, Integer::sum);
      }
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("refused_rows", rejected.rejections().size());
      fields.put("reasons", byReason);
      log.error("knowledge_engine.backfill.rejected", "Knowledge Engine backfill refused a unit (rolled back, fail closed)", rejected, fields);
      throw rejected;
    }
    lastResult.set(result);
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("backfill_outcome", result.outcome().name());
    fields.put("watermark", result.watermark());
    fields.put("rows_inserted", result.rowsInserted());
    fields.put("rows_verified", result.rowsVerified());
    fields.put("role_grants_inserted", result.roleGrantsInserted());
    fields.put("content_versions_minted", result.contentVersionsMinted());
    fields.put("map_rows_recorded", result.mapRowsRecorded());
    fields.put("units_committed", result.unitsCommitted());
    log.info("knowledge_engine.backfill.completed", "Knowledge Engine authoring backfill finished", fields);
  }

  /** The result of the startup run (null before it ran). */
  public BackfillResult lastResult() {
    return lastResult.get();
  }
}
