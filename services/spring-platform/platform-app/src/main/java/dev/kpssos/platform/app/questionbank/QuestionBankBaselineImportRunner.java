package dev.kpssos.platform.app.questionbank;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.questionbank.baseline.BaselineImportException;
import dev.kpssos.platform.questionbank.baseline.BaselineImportResult;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.LegacyItemDisposition;
import dev.kpssos.platform.questionbank.baseline.StudyContentPoolFormatException;
import dev.kpssos.platform.questionbank.baseline.StudyContentPoolSource;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/**
 * The OPERATOR entry point of the W5-N Question Bank baseline import (wired by W5-W2; WAVE5_EXECUTION_BRIEF §7 W5-8
 * (a)): runs {@link BaselineQuestionImporter#importFrom} ONCE at startup, after the migration gate and every context
 * privilege guard. Exists only behind {@link QuestionBankBaselineImportEnabledCondition} — never on a normal boot.
 *
 * <p>Fail closed: a malformed pool ({@link StudyContentPoolFormatException}) or a refused import ({@link
 * BaselineImportException}: a Question Bank rule broken, an id collision, a different map for an imported revision)
 * aborts startup; the import is one transaction, so nothing was written. Idempotent: restarting with the switch still on
 * re-checks the revision's map and writes nothing ({@code already_imported=true}). The log lines carry bounded counters
 * only — never a stem, an option, an answer key or a credential.
 */
public final class QuestionBankBaselineImportRunner implements ApplicationRunner, Ordered {

  private final BaselineQuestionImporter importer;
  private final StudyContentPoolSource source;
  private final StructuredLogger log;
  private final AtomicReference<BaselineImportResult> lastResult = new AtomicReference<>();

  public QuestionBankBaselineImportRunner(BaselineQuestionImporter importer, StudyContentPoolSource source, StructuredLogger log) {
    this.importer = Objects.requireNonNull(importer, "importer");
    this.source = Objects.requireNonNull(source, "source");
    this.log = Objects.requireNonNull(log, "log");
  }

  @Override
  public int getOrder() {
    return Ordered.LOWEST_PRECEDENCE - 90; // after the migration gate and every context privilege guard
  }

  @Override
  public void run(ApplicationArguments args) {
    BaselineImportResult result;
    try {
      result = importer.importFrom(source);
    } catch (StudyContentPoolFormatException | BaselineImportException refused) {
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("failure", refused instanceof StudyContentPoolFormatException ? "POOL_FORMAT" : "IMPORT_REFUSED");
      log.error("question_bank.baseline_import.rejected", "Question Bank baseline import refused (rolled back, fail closed)", refused, fields);
      throw refused;
    }
    lastResult.set(result);
    Map<String, Integer> bySubject = new TreeMap<>();
    for (Map.Entry<QuestionSubject, Integer> e : result.insertedBySubject().entrySet()) bySubject.put(e.getKey().wire(), e.getValue());
    Map<String, Integer> byDisposition = new TreeMap<>();
    for (Map.Entry<LegacyItemDisposition, Integer> e : result.rowsByDisposition().entrySet()) byDisposition.put(e.getKey().name(), e.getValue());
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("revision", result.revision());
    fields.put("already_imported", result.alreadyImported());
    fields.put("versions_inserted", result.versionsInserted());
    fields.put("inserted_by_subject", bySubject);
    fields.put("map_rows", result.rows().size());
    fields.put("map_rows_by_disposition", byDisposition);
    log.info("question_bank.baseline_import.completed", "Question Bank baseline import finished", fields);
  }

  /** The result of the startup run (null before it ran). */
  public BaselineImportResult lastResult() {
    return lastResult.get();
  }
}
