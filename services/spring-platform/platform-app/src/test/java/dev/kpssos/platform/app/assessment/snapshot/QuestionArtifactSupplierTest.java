package dev.kpssos.platform.app.assessment.snapshot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.pinning.PinnableQuestionSupplier;
import dev.kpssos.platform.assessment.pinning.PinnableQuestionSupplierUnavailableException;
import dev.kpssos.platform.assessment.pinning.PinningIncidentCode;
import dev.kpssos.platform.assessment.pinning.PublishedQuestionEvent;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.jdbc.BadSqlGrammarException;
import org.springframework.jdbc.CannotGetJdbcConnectionException;

/**
 * W9-S decision S-3: the supplier separates infrastructure from content. A Question Bank that cannot be reached (no
 * connection, a timed-out query, a recoverable session loss) is {@link PinnableQuestionSupplierUnavailableException}
 * (retried by the consumer, no incident); any other deriver failure is a {@code DERIVATION_FAILED} refusal (incident and
 * halt). Exception details never leak into the refusal or the message beyond the class name.
 */
class QuestionArtifactSupplierTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID QV = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final PublishedQuestionEvent EVENT =
      new PublishedQuestionEvent(
          "00000000-0000-4000-8000-0000000000e1",
          QV,
          UUID.fromString("00000000-0000-4000-8000-000000000002"),
          1,
          "a".repeat(64));
  private static final String SECRET_DETAIL = "jdbc:postgresql://secret-host:5432/db?password=leak";

  private static QuestionArtifactSupplier throwing(RuntimeException failure) {
    return new QuestionArtifactSupplier(id -> {
      throw failure;
    }, true, JSON);
  }

  @Test
  void aConnectionThatCannotBeObtainedIsAnInfrastructureError() {
    assertThatThrownBy(() -> throwing(new CannotGetJdbcConnectionException(SECRET_DETAIL, new SQLException(SECRET_DETAIL, "08001"))).supply(EVENT))
        .isInstanceOf(PinnableQuestionSupplierUnavailableException.class)
        .hasMessageContaining("CannotGetJdbcConnectionException")
        .hasMessageNotContaining("secret-host");
  }

  @Test
  void aTransientOrRecoverableFailureIsAnInfrastructureError() {
    assertThatThrownBy(() -> throwing(new QueryTimeoutException(SECRET_DETAIL)).supply(EVENT))
        .isInstanceOf(PinnableQuestionSupplierUnavailableException.class);
    assertThatThrownBy(() -> throwing(new RecoverableDataAccessException(SECRET_DETAIL)).supply(EVENT))
        .isInstanceOf(PinnableQuestionSupplierUnavailableException.class);
  }

  @Test
  void aNonTransientSqlFailureStaysADerivationFailedIncident() {
    PinnableQuestionSupplier.Outcome outcome =
        throwing(new BadSqlGrammarException("derive", "SELECT 1", new SQLException("permission denied", "42501"))).supply(EVENT);

    assertThat(outcome).isInstanceOfSatisfying(PinnableQuestionSupplier.Refused.class, r -> {
      assertThat(r.code()).isEqualTo(PinningIncidentCode.DERIVATION_FAILED);
      assertThat(r.detail()).contains("BadSqlGrammarException").doesNotContain("permission denied");
    });
  }

  @Test
  void aContentFaultStaysADerivationFailedIncident() {
    PinnableQuestionSupplier.Outcome outcome = throwing(new IllegalStateException(SECRET_DETAIL)).supply(EVENT);

    assertThat(outcome).isInstanceOfSatisfying(PinnableQuestionSupplier.Refused.class, r -> {
      assertThat(r.code()).isEqualTo(PinningIncidentCode.DERIVATION_FAILED);
      assertThat(r.detail()).doesNotContain("secret-host");
    });
  }

  @Test
  void anUnconfiguredSecureReaderIsRefusedBeforeTheDeriverIsCalled() {
    AtomicInteger calls = new AtomicInteger();
    QuestionArtifactSupplier supplier = new QuestionArtifactSupplier(id -> {
      calls.incrementAndGet();
      throw new CannotGetJdbcConnectionException("down");
    }, false, JSON);

    PinnableQuestionSupplier.Outcome outcome = supplier.supply(EVENT);

    assertThat(outcome).isInstanceOfSatisfying(PinnableQuestionSupplier.Refused.class,
        r -> assertThat(r.code()).isEqualTo(PinningIncidentCode.SECURE_READER_UNAVAILABLE));
    assertThat(calls).hasValue(0);
  }

  @Test
  void anUnknownVersionIsRefused() {
    PinnableQuestionSupplier.Outcome outcome = new QuestionArtifactSupplier(id -> Optional.empty(), true, JSON).supply(EVENT);

    assertThat(outcome).isInstanceOfSatisfying(PinnableQuestionSupplier.Refused.class,
        r -> assertThat(r.code()).isEqualTo(PinningIncidentCode.QUESTION_VERSION_NOT_FOUND));
  }
}
