package dev.kpssos.platform.knowledgeengine.shadow;

import java.util.List;

/**
 * The closed V018 object inventory of the Knowledge Engine shadow consumer (all in schema {@code knowledge_engine}).
 * These names are the only ones shadow SQL is built from; the runtime guard and the tests read them from here.
 */
public final class KeShadowSchema {

  public static final String RECEIPT = "knowledge_engine_shadow_receipt";
  public static final String APPLY_CURSOR = "knowledge_engine_apply_cursor";
  public static final String PARITY_INCIDENT = "parity_incident";
  public static final String PARITY_REPORT = "parity_report";

  /** The four V018 tables. The runtime role may only SELECT them. */
  public static final List<String> TABLES = List.of(RECEIPT, APPLY_CURSOR, PARITY_INCIDENT, PARITY_REPORT);

  /** The append-only evidence tables (guarded by {@code reject_shadow_evidence_mutation()}). */
  public static final List<String> APPEND_ONLY_TABLES = List.of(RECEIPT, PARITY_INCIDENT, PARITY_REPORT);

  /** The SECURITY DEFINER write paths (regprocedure signatures) — the runtime role's only EXECUTE grants in V018. */
  public static final List<String> DEFINER_FUNCTIONS =
      List.of(
          "knowledge_engine.shadow_open_cursor(text,text)",
          "knowledge_engine.shadow_claim_cursor(text,text)",
          "knowledge_engine.shadow_record_applied(text,text,bigint,uuid,text,text,integer,integer,boolean,timestamp with time zone)",
          "knowledge_engine.shadow_record_incident(text,text,text,bigint,uuid,text,text,text[],text)",
          "knowledge_engine.record_parity_report(bigint,text,integer,integer,jsonb,text)");

  /** The append-only trigger function (no role may EXECUTE it directly). */
  public static final String EVIDENCE_TRIGGER_FUNCTION = "knowledge_engine.reject_shadow_evidence_mutation()";

  /**
   * The internal SECURITY DEFINER check the claim and the receipt call (backfill settled + cursor on the latest completed
   * run); no role may EXECUTE it directly.
   */
  public static final String BACKFILL_SETTLED_FUNCTION = "knowledge_engine.shadow_require_backfill_settled(text)";

  /** Functions no role may EXECUTE directly. */
  public static final List<String> INTERNAL_FUNCTIONS = List.of(EVIDENCE_TRIGGER_FUNCTION, BACKFILL_SETTLED_FUNCTION);

  private KeShadowSchema() {}
}
