package dev.kpssos.platform.account.init;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * A bounded, DISABLED-BY-DEFAULT continuous-reconciliation runner around the read-only {@link
 * AccountInitializationReconciler} (MIGRATION_ROADMAP §M12.2 / §M12.5 "continuous reconciliation
 * + divergence alert"; Wave 2 gap S4).
 *
 * <p>Each {@link #runOnce()} pass reconciles the authorized identity enumeration against
 * {@code AccountStanding} and emits bounded telemetry: the per-class gap counter (a closed enum
 * label), a run counter by outcome and — when any gap exists — ONE divergence signal. It NEVER
 * repairs, NEVER bootstraps, NEVER transitions standing: a simulated dashboard delete (an identity
 * that disappeared from the provider while its standing remains) is reported as
 * {@link ReconciliationGapClass#STANDING_WITHOUT_ENUMERATED_IDENTITY} and left exactly as it is.
 *
 * <p>Bounded: one pass is one reconciliation under the {@link EnumerationBounds} the reconciler was
 * built with (oversized pages, cursor cycles and population overflow fail closed as
 * {@link Outcome#FAILED}, never partially). There is no loop, no thread and no scheduler here — a
 * caller decides cadence. Composition-absent: nothing wires it; the alert thresholds on the
 * divergence signal are an owner decision.
 */
public final class AccountReconciliationRunner {

  public enum Outcome {
    DISABLED,
    CLEAN,
    DIVERGED,
    FAILED
  }

  /**
   * @param enabled false by default — a disabled runner touches neither the source nor the database
   * @param pageSize the enumeration page size for one pass
   */
  public record Settings(boolean enabled, int pageSize) {
    public Settings {
      if (pageSize < 1) throw new IllegalArgumentException("pageSize must be >= 1");
    }

    public static Settings disabled() {
      return new Settings(false, 100);
    }

    public static Settings enabled(int pageSize) {
      return new Settings(true, pageSize);
    }
  }

  /** {@code report} is null for {@link Outcome#DISABLED} and {@link Outcome#FAILED}. */
  public record RunResult(Outcome outcome, ReconciliationReport report, EnumerationValidationException.Kind failure) {}

  private final AccountInitializationReconciler reconciler;
  private final AuthorizedIdentityEnumeration source;
  private final Settings settings;
  private final AccountInitializationTelemetry telemetry;

  public AccountReconciliationRunner(
      AccountInitializationReconciler reconciler,
      AuthorizedIdentityEnumeration source,
      Settings settings,
      AccountInitializationTelemetry telemetry) {
    this.reconciler = Objects.requireNonNull(reconciler);
    this.source = Objects.requireNonNull(source);
    this.settings = settings == null ? Settings.disabled() : settings;
    this.telemetry = Objects.requireNonNull(telemetry);
  }

  public RunResult runOnce() {
    if (!settings.enabled()) {
      telemetry.reconciliationRun("disabled");
      return new RunResult(Outcome.DISABLED, null, null);
    }

    ReconciliationReport report;
    try {
      report = reconciler.reconcile(source, settings.pageSize());
    } catch (EnumerationValidationException structural) {
      telemetry.reconciliationRun("failed");
      telemetry.rejected("malformed_enumeration");
      return new RunResult(Outcome.FAILED, null, structural.kind());
    }

    if (report.clean()) {
      telemetry.reconciliationRun("clean");
      return new RunResult(Outcome.CLEAN, report, null);
    }

    Map<String, Long> byClass = new LinkedHashMap<>();
    report.gapCounts().forEach((gapClass, count) -> byClass.put(gapClass.label(), count));
    telemetry.reconciliationRun("diverged");
    telemetry.reconciliationDivergence(report.totalGaps(), byClass);
    return new RunResult(Outcome.DIVERGED, report, null);
  }
}
