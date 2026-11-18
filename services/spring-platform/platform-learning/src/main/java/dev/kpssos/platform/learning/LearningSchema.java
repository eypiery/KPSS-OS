package dev.kpssos.platform.learning;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Learning context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one ROLE per bounded
 * context"), mirroring {@code QuestionBankSchema}. It also names the closed V019 table set, the append-only
 * tables, both roles' privilege matrices and the SECURITY DEFINER write paths, so the startup guard, the R2
 * stores and the tests all read ONE definition instead of re-typing it (WAVE7_EXECUTION_BRIEF §2 T2 / T3).
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration property is retained
 * only for framework compatibility ({@code kpss.platform.learning.datasource.schema}); it is validated by EXACT
 * EQUALITY to the canonical name and any other value fails application startup.
 *
 * <p>Hand-off notes for W7-E / W7-F / W7-K (V019 is editable by W7-E in R2 until W7-G pins it):
 *
 * <ul>
 *   <li>append-only tables ({@link #APPEND_ONLY_TABLES}) reject UPDATE / DELETE / TRUNCATE with a trigger
 *       (SQLSTATE {@code LS000}) even for the schema owner, and neither role holds UPDATE / DELETE on them;
 *   <li>the shadow tables ({@link #SHADOW_TABLES}) are readable by the runtime role and written ONLY through the
 *       seven SECURITY DEFINER functions ({@link #RUNTIME_FUNCTIONS}); the backfill role reaches none of them;
 *   <li>{@code learning_consumer_incident} (D-W7-F-incident-2) holds the invalid fact envelopes that name NO learner,
 *       keyed by their backbone row; the per-learner incidents stay in {@code learning_parity_incident};
 *   <li>the mirrors keep the legacy column names; a DATE / TIMESTAMPTZ legacy column holds the T22 token text and
 *       each mirror's own write time is {@code mirrored_at};
 *   <li>{@code global_learner_knowledge} / {@code global_sr_state} carry no Preparation key and no
 *       {@code aggregate_version} (T8, C36).
 * </ul>
 */
public final class LearningSchema {

  /** The one canonical Learning schema (V019 {@code CREATE SCHEMA learning}). */
  public static final String CANONICAL = "learning";

  /** The runtime / shadow consumer role. */
  public static final String RUNTIME_ROLE = "kpss_learning_app";

  /**
   * The backfill role: import + per-user re-baseline (W7-E). It may upsert / replace / delete mutable state
   * ({@link #RUNTIME_MUTABLE_TABLES}), appends to the append-only tables, advances run / checkpoint and never reaches
   * the shadow tables or any function ({@link #BACKFILL_FUNCTIONS} is empty).
   */
  public static final String BACKFILL_ROLE = "kpss_learning_backfill";

  /** The five legacy mirrors (T2 item 2), in declaration order. */
  public static final List<String> MIRROR_TABLES =
      List.of("legacy_study_session", "legacy_wrong_answer", "legacy_sr_item", "legacy_sr_review", "legacy_topic_progress");

  /** The shadow consumer's state: written only through {@link #RUNTIME_FUNCTIONS}. */
  public static final List<String> SHADOW_TABLES =
      List.of(
          "learning_parity_incident", "learning_apply_cursor", "learning_shadow_receipt", "learning_parity_report", "learning_consumer_incident");

  /** The backfill run / checkpoint tables (written by the backfill role, read by the runtime role). */
  public static final List<String> BACKFILL_TABLES = List.of("learning_backfill_run", "learning_backfill_checkpoint");

  /** Every V019 table, in declaration order. */
  public static final List<String> TABLES =
      List.of(
          "learning_evidence",
          "legacy_study_session",
          "legacy_wrong_answer",
          "legacy_sr_item",
          "legacy_sr_review",
          "legacy_topic_progress",
          "global_learner_knowledge",
          "glk_contributor",
          "global_sr_state",
          "sr_merge_audit",
          "sr_merge_contributor",
          "preparation_progress",
          "preparation_concept_progress",
          "learning_unmapped",
          "learning_backfill_run",
          "learning_backfill_checkpoint",
          "learning_parity_incident",
          "learning_apply_cursor",
          "learning_shadow_receipt",
          "learning_parity_report",
          "learning_consumer_incident");

  /** Evidence, audit, contributor, quarantine and shadow-evidence tables guarded by {@code learning_reject_mutation()}. */
  public static final List<String> APPEND_ONLY_TABLES =
      List.of(
          "learning_evidence",
          "glk_contributor",
          "sr_merge_audit",
          "sr_merge_contributor",
          "learning_unmapped",
          "learning_parity_incident",
          "learning_shadow_receipt",
          "learning_parity_report",
          "learning_consumer_incident");

  /** Mutable state the runtime role may INSERT, UPDATE and DELETE (mirrors follow legacy edits and deletions). */
  public static final List<String> RUNTIME_MUTABLE_TABLES =
      List.of(
          "legacy_study_session",
          "legacy_wrong_answer",
          "legacy_sr_item",
          "legacy_sr_review",
          "legacy_topic_progress",
          "global_learner_knowledge",
          "global_sr_state",
          "preparation_progress",
          "preparation_concept_progress");

  /** Every table holding a migrated row: each carries {@code origin} + {@code migrated_at} with the §M32 CHECK. */
  public static final List<String> PROVENANCE_TABLES =
      List.of(
          "learning_evidence",
          "legacy_study_session",
          "legacy_wrong_answer",
          "legacy_sr_item",
          "legacy_sr_review",
          "legacy_topic_progress",
          "global_learner_knowledge",
          "glk_contributor",
          "global_sr_state",
          "sr_merge_audit",
          "preparation_progress",
          "preparation_concept_progress");

  /** The seven SECURITY DEFINER write paths the runtime role may EXECUTE (exact {@code regprocedure} signatures). */
  public static final List<String> RUNTIME_FUNCTIONS =
      List.of(
          "learning.learning_shadow_open_cursor(text, uuid)",
          "learning.learning_shadow_claim_cursor(text, uuid)",
          "learning.learning_shadow_record_applied(text, uuid, bigint, uuid, text, text, text[], timestamp with time zone)",
          "learning.learning_shadow_record_hold(text, uuid)",
          "learning.learning_shadow_record_incident(text, uuid, text, bigint, uuid, text, text, text[], text)",
          "learning.learning_shadow_record_consumer_incident(text, text, uuid, bigint, text, text, text)",
          "learning.learning_record_parity_report(text, integer, integer, integer, jsonb, text)");

  /** Table privileges of the runtime role, per V019 table (anything absent is never granted). */
  public static final Map<String, Set<String>> RUNTIME_PRIVILEGES = runtimePrivileges();

  /** Table privileges of the backfill role, per V019 table (anything absent is never granted). */
  public static final Map<String, Set<String>> BACKFILL_PRIVILEGES = backfillPrivileges();

  /**
   * The functions the backfill role may EXECUTE (exact {@code regprocedure} signatures): none. The learner cursor is
   * opened at, and rebased onto, the newest completed checkpoint by the shadow consumer under the runtime role
   * ({@code learning_shadow_open_cursor}, the brief's {@code ShadowCursorStore.openAt(watermark)}). Should the R2 owner
   * of V019 (W7-E) route that call through the backfill pool instead, it lists the signature here and grants it in V019
   * §10; {@code LearningPrivilegeIT} and the startup guard read this list, so no frozen assertion changes.
   */
  public static final List<String> BACKFILL_FUNCTIONS = List.of();

  private LearningSchema() {}

  private static Map<String, Set<String>> runtimePrivileges() {
    Map<String, Set<String>> m = new LinkedHashMap<>();
    for (String table : TABLES) {
      if (RUNTIME_MUTABLE_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT", "INSERT", "UPDATE", "DELETE"));
      } else if (SHADOW_TABLES.contains(table) || BACKFILL_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT"));
      } else {
        m.put(table, Set.of("SELECT", "INSERT"));
      }
    }
    return Collections.unmodifiableMap(m);
  }

  private static Map<String, Set<String>> backfillPrivileges() {
    Map<String, Set<String>> m = new LinkedHashMap<>();
    for (String table : TABLES) {
      if (SHADOW_TABLES.contains(table)) {
        m.put(table, Set.of());
      } else if (BACKFILL_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT", "INSERT", "UPDATE"));
      } else if (RUNTIME_MUTABLE_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT", "INSERT", "UPDATE", "DELETE"));
      } else {
        m.put(table, Set.of("SELECT", "INSERT"));
      }
    }
    return Collections.unmodifiableMap(m);
  }

  /** True iff {@code table} is one of the closed V019 tables (the only names SQL may be built from). */
  public static boolean isKnownTable(String table) {
    return table != null && TABLES.contains(table);
  }

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Learning context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.learning.datasource.schema (env KPSS_PLATFORM_LEARNING_DATASOURCE_SCHEMA) or set it to"
            + " exactly '"
            + CANONICAL
            + "'.");
  }
}
