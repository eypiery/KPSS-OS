package dev.kpssos.platform.foundation.testsupport;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;

/** A real {@link StructuredLogger} for tests that do not assert on log output. */
public final class TestLoggers {

  private TestLoggers() {}

  public static StructuredLogger noop() {
    return new StructuredLogger(TestProperties.foundation(), new ObjectMapper());
  }

  public static FoundationProperties.Migration migration(String locations) {
    FoundationProperties.Migration d = FoundationProperties.Migration.defaults();
    return new FoundationProperties.Migration(
        true, true, locations, d.statementTimeout(), d.lockTimeout(), d.lockRetryCount(), null,
        d.connectTimeout(), d.socketTimeout());
  }
}
