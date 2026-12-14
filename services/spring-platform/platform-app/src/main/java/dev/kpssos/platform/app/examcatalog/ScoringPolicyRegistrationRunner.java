package dev.kpssos.platform.app.examcatalog;

import dev.kpssos.platform.examcatalog.scoring.BundledScoringPolicySource;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistration;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistrationException;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Conditional;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;

/**
 * The OPERATOR entry point of the KPSS v1 scoring-policy registration (Wave 9 W9-K; D-W9-1). Runs {@link
 * ExamScoringPolicyRegistration#register} ONCE at startup with the checked-in policy file, after the migration gate and
 * every context privilege guard. Exists only behind {@link ScoringPolicyRegistrationEnabledCondition} — never on a
 * normal boot.
 *
 * <p>Fail closed: an invalid policy file, an unpublished exam version ({@code EXAM_VERSION_ABSENT}: publish the KPSS
 * exam version first, then restart with the switch on) or a different policy already registered ({@code
 * CONFLICTING_POLICY}) aborts startup and writes nothing. Idempotent: restarting with the switch still on writes nothing
 * ({@code outcome=ALREADY_REGISTERED}). The log line carries the exam version id, the policy hash and the outcome only.
 */
@Component
@Conditional(ScoringPolicyRegistrationEnabledCondition.class)
public final class ScoringPolicyRegistrationRunner implements ApplicationRunner, Ordered {

  private final ExamScoringPolicyRegistration registration;
  private final BundledScoringPolicySource source;
  private final StructuredLogger log;
  private final AtomicReference<ExamScoringPolicyRegistration.Outcome> lastOutcome = new AtomicReference<>();

  public ScoringPolicyRegistrationRunner(
      ExamScoringPolicyRegistration registration, BundledScoringPolicySource source, StructuredLogger log) {
    this.registration = Objects.requireNonNull(registration, "registration");
    this.source = Objects.requireNonNull(source, "source");
    this.log = Objects.requireNonNull(log, "log");
  }

  @Override
  public int getOrder() {
    return Ordered.LOWEST_PRECEDENCE - 90; // after the migration gate and every context privilege guard
  }

  @Override
  public void run(ApplicationArguments args) {
    ExamScoringPolicy policy;
    ExamScoringPolicyRegistration.Outcome outcome;
    try {
      policy = source.load();
      outcome = registration.register(policy);
    } catch (ExamScoringPolicyRegistrationException refused) {
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("failure", refused.reason().name());
      log.error("examcatalog.scoring_policy_registration.rejected", "Scoring policy registration refused (nothing written, fail closed)", refused, fields);
      throw refused;
    } catch (IllegalStateException invalid) {
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("failure", "POLICY_FILE_INVALID");
      log.error("examcatalog.scoring_policy_registration.rejected", "Scoring policy registration refused (nothing written, fail closed)", invalid, fields);
      throw invalid;
    }
    lastOutcome.set(outcome);
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("exam_version_id", policy.examVersionId().toString());
    fields.put("policy_hash", policy.policyHash());
    fields.put("outcome", outcome.name());
    log.info("examcatalog.scoring_policy_registration.completed", "Scoring policy registration finished", fields);
  }

  /** The outcome of the startup run (null before it ran). */
  public ExamScoringPolicyRegistration.Outcome lastOutcome() {
    return lastOutcome.get();
  }
}
