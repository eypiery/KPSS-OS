package dev.kpssos.platform.questionbank.derivation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.JsonStudyContentPoolSource;
import dev.kpssos.platform.questionbank.baseline.StudyContentPool;
import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact;
import dev.kpssos.platform.questionbank.domain.QuestionCanonicalJson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W6-Q (WAVE6_EXECUTION_BRIEF §4 "W6-Q", §1 C10, D-W6-3) — characterization of the W5 secure plane under an outage, on
 * real PostgreSQL 17 after the real baseline import. The W5 plane is DERIVE-ON-READ from the authoring database:
 *
 * <ol>
 *   <li><b>Secure reader down</b> ({@code ALTER ROLE kpss_question_bank_secure NOLOGIN} + {@code pg_terminate_backend}
 *       of its sessions): {@code derive()} FAILS CLOSED — it throws, returns no artifact, and no message or cause in the
 *       chain carries the answer key, an option text, the rubric or the unreleased rationale — while {@code
 *       learnerArtifact()} / {@code attemptSnapshot()} keep serving from the runtime pool, byte-equal to before;
 *   <li><b>Runtime pool down</b> ({@code kpss_question_bank_app} the same way): BOTH {@code derive()} and {@code
 *       learnerArtifact()} fail — evidence that derive-on-read is NOT an outage-tolerant delivery source, which is why the
 *       Wave 6 secure-artifact path is recorded NOT REQUIRED (D-W6-3) and the outage proof runs on the generation store.
 * </ol>
 *
 * <p>The characterization is written to {@code target/w6q/secure-plane-outage.json} for W6-G / W6-O. Roles are restored
 * ({@code LOGIN}) in {@code finally}; the provisioning drops them on close anyway.
 */
class SecurePlaneOutageIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-13T03:00:00.123456Z");
  /** Only material long enough that a coincidental match inside a driver / pool error text is impossible. */
  private static final int MIN_PROBE_LENGTH = 10;

  private static void loginAllowed(String role, boolean allowed) {
    PostgresSupport.execAdmin("ALTER ROLE " + role + (allowed ? " LOGIN" : " NOLOGIN"));
  }

  /** Terminates every session of {@code role} and waits until none is left. */
  private static void terminateSessions(String role) throws InterruptedException {
    PostgresSupport.scalar("SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE usename = '" + role + "'");
    long deadline = System.nanoTime() + 10_000_000_000L;
    while (PostgresSupport.scalar("SELECT count(*) FROM pg_stat_activity WHERE usename = '" + role + "'") > 0) {
      if (System.nanoTime() > deadline) throw new AssertionError("sessions of " + role + " survived pg_terminate_backend");
      Thread.sleep(50);
    }
  }

  /** Every throwable reachable from {@code t} (causes, suppressed, SQLException next-exceptions), each once. */
  private static List<Throwable> chain(Throwable t) {
    List<Throwable> out = new ArrayList<>();
    Set<Throwable> seen = java.util.Collections.newSetFromMap(new IdentityHashMap<>());
    List<Throwable> todo = new ArrayList<>(List.of(t));
    while (!todo.isEmpty()) {
      Throwable c = todo.remove(todo.size() - 1);
      if (c == null || !seen.add(c)) continue;
      out.add(c);
      todo.add(c.getCause());
      todo.addAll(List.of(c.getSuppressed()));
      if (c instanceof SQLException s) todo.add(s.getNextException());
    }
    return out;
  }

  private static String chainText(Throwable t) {
    StringBuilder b = new StringBuilder();
    for (Throwable c : chain(t)) b.append(c).append('\n').append(c.getMessage()).append('\n');
    return b.toString();
  }

  private static boolean hasSqlState(Throwable t, String state) {
    return chain(t).stream().anyMatch(c -> c instanceof SQLException s && state.equals(s.getSQLState()));
  }

  /** Polls {@code call} until it succeeds (bounded: 30 s); returns the time it took in ms. */
  private static long awaitRecovery(java.util.concurrent.Callable<?> call) throws InterruptedException {
    long start = System.nanoTime();
    long deadline = start + 30_000_000_000L;
    while (true) {
      try {
        call.call();
        return (System.nanoTime() - start) / 1_000_000L;
      } catch (Exception e) {
        if (System.nanoTime() > deadline) throw new AssertionError("the plane did not recover within 30 s after LOGIN was restored", e);
        Thread.sleep(250);
      }
    }
  }

  /** Asserts the failure chain carries none of the version's secure or learner material (keys and ids only). */
  private static void assertNoMaterial(Throwable failure, List<String> probes, String what) {
    String text = chainText(failure);
    for (int i = 0; i < probes.size(); i++) {
      assertThat(text.contains(probes.get(i))).as(what + ": failure chain carries probe #" + i + " (answer key / option / rationale)").isFalse();
    }
  }

  @Test
  void deriveFailsClosedWithoutTheSecureReaderWhileTheLearnerArtifactServesAndARuntimeOutageKillsBoth() throws Exception {
    StudyContentPool pool = JsonStudyContentPoolSource.current().load();
    // a version whose option texts and explanation are all long enough to be unambiguous probes
    StudyContentPool.Item item =
        pool.items().stream()
            .sorted(Comparator.comparing(StudyContentPool.Item::legacyId))
            .filter(i -> i.correct().length() >= MIN_PROBE_LENGTH && i.explanationText().length() >= MIN_PROBE_LENGTH)
            .filter(i -> i.distractors().stream().allMatch(d -> d.length() >= MIN_PROBE_LENGTH))
            .findFirst()
            .orElseThrow();
    UUID versionId = QuestionBankIdentity.questionVersionId(QuestionBankIdentity.legacyItemQuestionId(item.legacyId()), 1);
    Map<String, Object> report = new LinkedHashMap<>();

    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      new BaselineQuestionImporter(runtime.dataSource(), new OutboxStore(runtime.jdbc(), JSON), Clock.fixed(AT, ZoneOffset.UTC)).importPool(pool);
      QuestionArtifactDeriver deriver =
          new QuestionArtifactDeriver(new PostgresPublishedQuestionVersionReader(runtime, JSON), new PostgresQuestionVersionSecretReader(secure, JSON));

      // baseline: both planes up (and both pools warm)
      DerivedQuestionArtifacts before = deriver.derive(versionId).orElseThrow();
      String learnerBefore = QuestionCanonicalJson.write(before.learner().toJson());
      String snapshotBefore = QuestionCanonicalJson.write(before.attemptSnapshot().toJson());
      List<String> probes = new ArrayList<>();
      probes.add(before.grading().correctOptionId().toString());
      for (DeliveryOption o : before.learner().options()) probes.add(o.text());
      probes.add(item.explanationText());
      assertThat(before.grading().unreleasedRationale()).isEqualTo(item.explanationText());
      assertThat(before.grading().rubric()).as("baseline versions carry no rubric").isNull();
      for (String probe : probes) assertThat(probe.length()).isGreaterThanOrEqualTo(MIN_PROBE_LENGTH);

      try {
        // 1. the secure reader is refused by the database and its live sessions are killed
        loginAllowed(QuestionBankProvisioning.SECURE_ROLE, false);
        terminateSessions(QuestionBankProvisioning.SECURE_ROLE);

        List<String> secureDownFailures = new ArrayList<>();
        Throwable last = null;
        for (int attempt = 0; attempt < 2; attempt++) {
          Throwable failure = catchThrowable(() -> deriver.derive(versionId));
          assertThat(failure).as("derive() without the secure reader fails closed (attempt " + attempt + ")").isNotNull();
          assertNoMaterial(failure, probes, "secure down, derive attempt " + attempt);
          secureDownFailures.add(failure.getClass().getName());
          last = failure;
        }
        // once the dead pooled sessions are gone, the refusal is the database's own: invalid_authorization_specification
        assertThat(hasSqlState(last, "28000")).as("the last derive() failure is the database refusing the secure role (28000)").isTrue();

        // ... while the learner plane keeps serving, byte-equal, from the runtime pool
        LearnerQuestionArtifact learnerDuring = deriver.learnerArtifact(versionId).orElseThrow();
        AttemptServingQuestionSnapshot snapshotDuring = deriver.attemptSnapshot(versionId).orElseThrow();
        assertThat(QuestionCanonicalJson.write(learnerDuring.toJson())).isEqualTo(learnerBefore);
        assertThat(QuestionCanonicalJson.write(snapshotDuring.toJson())).isEqualTo(snapshotBefore);

        Map<String, Object> secureDown = new LinkedHashMap<>();
        secureDown.put("fault", "ALTER ROLE " + QuestionBankProvisioning.SECURE_ROLE + " NOLOGIN + pg_terminate_backend");
        secureDown.put("derive", "FAILS_CLOSED");
        secureDown.put("deriveFailures", secureDownFailures);
        secureDown.put("lastFailureSqlState28000", true);
        secureDown.put("secureMaterialInFailureChain", false);
        secureDown.put("learnerArtifact", "SERVES_BYTE_EQUAL");
        secureDown.put("attemptSnapshot", "SERVES_BYTE_EQUAL");
        report.put("secureReaderDown", secureDown);

        // 2. the runtime pool goes down too (the authoring database is unreachable for the context)
        loginAllowed(QuestionBankProvisioning.RUNTIME_ROLE, false);
        terminateSessions(QuestionBankProvisioning.RUNTIME_ROLE);
        List<String> runtimeDownFailures = new ArrayList<>();
        Throwable learnerFailure = null;
        for (int attempt = 0; attempt < 2; attempt++) {
          learnerFailure = catchThrowable(() -> deriver.learnerArtifact(versionId));
          assertThat(learnerFailure).as("learnerArtifact() with the runtime pool down fails (attempt " + attempt + ")").isNotNull();
          assertNoMaterial(learnerFailure, probes, "runtime down, learnerArtifact attempt " + attempt);
          runtimeDownFailures.add(learnerFailure.getClass().getName());
        }
        assertThat(hasSqlState(learnerFailure, "28000")).as("the runtime role is refused by the database (28000)").isTrue();
        Throwable deriveFailure = catchThrowable(() -> deriver.derive(versionId));
        assertThat(deriveFailure).as("derive() with the runtime pool down fails").isNotNull();
        assertNoMaterial(deriveFailure, probes, "runtime down, derive");

        // restoring the runtime role alone brings the learner plane back; derive stays closed until the secure reader returns
        // (Hikari's connection creator backs off exponentially while the role is refused, so recovery is polled, bounded)
        loginAllowed(QuestionBankProvisioning.RUNTIME_ROLE, true);
        long runtimeRecoveryMs = awaitRecovery(() -> deriver.learnerArtifact(versionId).orElseThrow());
        assertThat(QuestionCanonicalJson.write(deriver.learnerArtifact(versionId).orElseThrow().toJson())).isEqualTo(learnerBefore);
        assertThat(catchThrowable(() -> deriver.derive(versionId))).as("derive() still closed while the secure reader is refused").isNotNull();
        loginAllowed(QuestionBankProvisioning.SECURE_ROLE, true);
        long secureRecoveryMs = awaitRecovery(() -> deriver.derive(versionId).orElseThrow());
        DerivedQuestionArtifacts after = deriver.derive(versionId).orElseThrow();
        assertThat(QuestionCanonicalJson.write(after.grading().toJson())).isEqualTo(QuestionCanonicalJson.write(before.grading().toJson()));

        Map<String, Object> runtimeDown = new LinkedHashMap<>();
        runtimeDown.put("fault", "ALTER ROLE " + QuestionBankProvisioning.RUNTIME_ROLE + " NOLOGIN + pg_terminate_backend (secure reader still down)");
        runtimeDown.put("learnerArtifact", "FAILS");
        runtimeDown.put("learnerArtifactFailures", runtimeDownFailures);
        runtimeDown.put("derive", "FAILS");
        runtimeDown.put("materialInFailureChain", false);
        report.put("runtimePoolDown", runtimeDown);
        Map<String, Object> recovery = new LinkedHashMap<>();
        recovery.put("runtimeLoginRestored", "learnerArtifact serves byte-equal again");
        recovery.put("runtimeRecoveryMs", runtimeRecoveryMs);
        recovery.put("secureLoginRestored", "derive() returns a byte-equal grading artifact again");
        recovery.put("secureRecoveryMs", secureRecoveryMs);
        recovery.put("note", "recovery is bounded by the pool's connection-creator backoff, not immediate");
        report.put("recovery", recovery);
      } finally {
        loginAllowed(QuestionBankProvisioning.SECURE_ROLE, true);
        loginAllowed(QuestionBankProvisioning.RUNTIME_ROLE, true);
      }
    }

    report.put("slice", "W6-Q");
    report.put("check", "secure-plane-outage-characterization");
    report.put("probeVersion", versionId.toString());
    report.put(
        "conclusion",
        "The W5 secure plane is derive-on-read from the Question Bank authoring database: it fails closed without the secure"
            + " reader and does not survive an authoring outage, so it is not an outage-tolerant delivery source (C10, D-W6-3:"
            + " secure-artifact path NOT REQUIRED in Wave 6).");
    Path dir = Path.of("target", "w6q");
    try {
      Files.createDirectories(dir);
      Files.writeString(dir.resolve("secure-plane-outage.json"), JSON.copy().enable(SerializationFeature.INDENT_OUTPUT).writeValueAsString(report));
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }
}
