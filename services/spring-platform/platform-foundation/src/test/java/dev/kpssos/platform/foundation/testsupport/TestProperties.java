package dev.kpssos.platform.foundation.testsupport;

import dev.kpssos.platform.foundation.FoundationProperties;

/** Deterministic {@link FoundationProperties} for tests. */
public final class TestProperties {

  private TestProperties() {}

  public static FoundationProperties foundation() {
    return new FoundationProperties(
        "kpss-spring-platform-test",
        "0.0.0-test",
        "test",
        "api",
        "platform",
        new FoundationProperties.Auth(null, null, "authenticated", null, 60),
        new FoundationProperties.Workload(null, null),
        new FoundationProperties.Migration(true, true, "db/migration"),
        new FoundationProperties.Outbox(50, java.time.Duration.ofSeconds(15)),
        new FoundationProperties.Backbone(null, null, null),
        new FoundationProperties.Worker(java.time.Duration.ofSeconds(30), 10, 5),
        new FoundationProperties.Probe(false));
  }
}
