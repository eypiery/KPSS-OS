package dev.kpssos.platform.planner;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Planner context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one ROLE per bounded context"),
 * mirroring {@code LearningSchema}. It also names the closed V020 table set, the append-only tables, both roles'
 * privilege matrices and the SECURITY DEFINER write paths, so the startup guard, the stores (W8-E), the shadow (W8-F),
 * the reconciliation (W8-K) and the tests all read ONE definition instead of re-typing it (WAVE8_EXECUTION_BRIEF §2 T2 /
 * T3).
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration property is retained only for
 * framework compatibility ({@code kpss.platform.planner.datasource.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup.
 *
 * <p>Hand-off notes for W8-E / W8-F / W8-K (V020 stays editable until W8-G pins it; in R2 W8-F owns it):
 *
 * <ul>
 *   <li>append-only tables ({@link #APPEND_ONLY_TABLES}) reject UPDATE / DELETE / TRUNCATE with a trigger (SQLSTATE
 *       {@code PS000}) even for the schema owner, and neither role holds UPDATE / DELETE on them;
 *   <li>the shadow tables ({@link #SHADOW_TABLES}) are readable by the runtime role and written ONLY through the six
 *       SECURITY DEFINER functions ({@link #RUNTIME_FUNCTIONS}); the backfill role reaches none of them;
 *   <li>the mirrors keep the legacy row ids as primary keys; a DATE / TIMESTAMPTZ legacy column holds the T22 token text
 *       ({@code planner_program_day.day_date} is the typed date, NULL iff the token is {@code UNREPRESENTABLE}); each
 *       mirror's own write time is {@code mirrored_at};
 *   <li>{@code planner_task} has NO foreign key to {@code planner_program_day} (task facts precede day facts, T4) and
 *       none to its carry parent;
 *   <li>a sealed record is written once per legacy day ({@code UNIQUE legacy_day_id}) and never updated (T7); every later
 *       legacy change of the sealed day appends one {@code planner_post_seal_change} row (C7): a LIVE_TAIL row per fact
 *       from the shadow, or, on a re-baseline whose baseline row differs from the mirror row it overwrites, one
 *       MIGRATION_BASELINE {@code 'rebaselined'} row per changed row from the backfill ({@code row_sha256_before} = the
 *       replaced mirror digest, NULL for a row new after the seal). Each origin has its own key (D-W8-A-15): a LIVE_TAIL
 *       row is unique per {@code (legacy_day_id, source_position)} (source position = the fact's position); a
 *       MIGRATION_BASELINE row is unique per {@code (legacy_day_id, COALESCE(legacy_task_id, nil uuid),
 *       source_position)}, where source position = the RE-BASELINE WATERMARK (the learner's {@code plannerFactStream}
 *       position of that baseline page; baseline rows carry no position of their own), shared by every row of one
 *       re-baseline. The two keys never collide with each other.
 * </ul>
 */
public final class PlannerSchema {

  /** The one canonical Planner schema (V020 {@code CREATE SCHEMA planner}). */
  public static final String CANONICAL = "planner";

  /** The runtime / shadow consumer role. */
  public static final String RUNTIME_ROLE = "kpss_planner_app";

  /**
   * The backfill role: import only (W8-E). It may insert / update the two mirrors (never delete), append sealed records,
   * quarantine rows and MIGRATION_BASELINE {@code 'rebaselined'} post-seal rows (a re-baseline that overwrites a sealed
   * day changed after its seal must log that change, T7; the V020 writer rule refuses it any LIVE_TAIL row and refuses
   * the runtime role any MIGRATION_BASELINE row, SQLSTATE 42501), advance run / checkpoint, and never reaches the shadow
   * tables or any function ({@link #BACKFILL_FUNCTIONS} is empty).
   */
  public static final String BACKFILL_ROLE = "kpss_planner_backfill";

  /** The two legacy mirrors (T2 items 1-2), in declaration order. */
  public static final List<String> MIRROR_TABLES = List.of("planner_program_day", "planner_task");

  /** The shadow consumer's state: written only through {@link #RUNTIME_FUNCTIONS}. */
  public static final List<String> SHADOW_TABLES =
      List.of("planner_parity_incident", "planner_apply_cursor", "planner_shadow_receipt", "planner_parity_report");

  /** The backfill run / checkpoint tables (written by the backfill role, read by the runtime role). */
  public static final List<String> BACKFILL_TABLES = List.of("planner_backfill_run", "planner_backfill_checkpoint");

  /** Every V020 table, in declaration order (T2: exact list, nothing else). */
  public static final List<String> TABLES =
      List.of(
          "planner_program_day",
          "planner_task",
          "planner_sealed_day",
          "planner_post_seal_change",
          "planner_unmapped",
          "planner_backfill_run",
          "planner_backfill_checkpoint",
          "planner_parity_incident",
          "planner_apply_cursor",
          "planner_shadow_receipt",
          "planner_parity_report");

  /** Sealed records, the post-seal log, the quarantine and the shadow evidence: guarded by {@code planner_reject_mutation()}. */
  public static final List<String> APPEND_ONLY_TABLES =
      List.of(
          "planner_sealed_day",
          "planner_post_seal_change",
          "planner_unmapped",
          "planner_parity_incident",
          "planner_shadow_receipt",
          "planner_parity_report");

  /** Tables 1-4 of T2: each carries {@code origin} + {@code migrated_at} with the §M32 CHECK. */
  public static final List<String> PROVENANCE_TABLES =
      List.of("planner_program_day", "planner_task", "planner_sealed_day", "planner_post_seal_change");

  /** The two {@code learner_planner_facts} event types the shadow consumes (T4), as the receipt / incident CHECKs list them. */
  public static final List<String> FACT_EVENT_TYPES = List.of("planner.program-day.state.changed", "planner.task.state.changed");

  /** The six SECURITY DEFINER write paths the runtime role may EXECUTE (exact {@code regprocedure} signatures). */
  public static final List<String> RUNTIME_FUNCTIONS =
      List.of(
          "planner.planner_shadow_open_cursor(text, uuid)",
          "planner.planner_shadow_claim_cursor(text, uuid)",
          "planner.planner_shadow_record_applied(text, uuid, bigint, uuid, text, text, timestamp with time zone)",
          "planner.planner_shadow_record_hold(text, uuid)",
          "planner.planner_shadow_record_incident(text, uuid, text, bigint, uuid, text, text, text[], text)",
          "planner.planner_record_parity_report(text, integer, integer, integer, jsonb, text)");

  /**
   * The functions the backfill role may EXECUTE: none. The learner cursor is opened at the newest completed checkpoint by
   * the shadow consumer under the runtime role ({@code planner_shadow_open_cursor}). {@code PlannerPrivilegeIT} and the
   * startup guard read this list.
   */
  public static final List<String> BACKFILL_FUNCTIONS = List.of();

  /** Table privileges of the runtime role, per V020 table (anything absent is never granted). */
  public static final Map<String, Set<String>> RUNTIME_PRIVILEGES = runtimePrivileges();

  /** Table privileges of the backfill role, per V020 table (anything absent is never granted). */
  public static final Map<String, Set<String>> BACKFILL_PRIVILEGES = backfillPrivileges();

  private PlannerSchema() {}

  private static Map<String, Set<String>> runtimePrivileges() {
    Map<String, Set<String>> m = new LinkedHashMap<>();
    for (String table : TABLES) {
      if (MIRROR_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT", "INSERT", "UPDATE"));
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
      } else if (BACKFILL_TABLES.contains(table) || MIRROR_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT", "INSERT", "UPDATE"));
      } else {
        m.put(table, Set.of("SELECT", "INSERT"));
      }
    }
    return Collections.unmodifiableMap(m);
  }

  /** True iff {@code table} is one of the closed V020 tables (the only names SQL may be built from). */
  public static boolean isKnownTable(String table) {
    return table != null && TABLES.contains(table);
  }

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Planner context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.planner.datasource.schema (env KPSS_PLATFORM_PLANNER_DATASOURCE_SCHEMA) or set it to"
            + " exactly '"
            + CANONICAL
            + "'.");
  }
}
