package dev.kpssos.platform.app.it;

import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import io.opentelemetry.sdk.metrics.export.MetricReader;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import io.opentelemetry.sdk.testing.exporter.InMemorySpanExporter;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Base for full-context Spring integration tests: the real {@link PlatformApplication} on a
 * random port, backed by real PostgreSQL 17, a hermetic JWKS fixture (no external auth
 * call) and an in-memory OpenTelemetry span exporter (no collector).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(AbstractAppIT.ItBeans.class)
public abstract class AbstractAppIT {

  static final String DB_NAME = "app_it";
  static final JwksTestFixture JWKS = new JwksTestFixture();
  private static final String DB_URL;

  static {
    DB_URL = PostgresSupport.createDatabase(DB_NAME);
  }

  @LocalServerPort protected int port;

  @org.springframework.beans.factory.annotation.Autowired protected TestRestTemplate rest;

  @org.springframework.beans.factory.annotation.Autowired protected InMemorySpanExporter spanExporter;

  @org.springframework.beans.factory.annotation.Autowired protected InMemoryMetricReader metricReader;

  protected String url(String path) {
    return "http://localhost:" + port + path;
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", () -> DB_URL);
    registry.add("spring.datasource.username", PostgresSupport::adminUser);
    registry.add("spring.datasource.password", PostgresSupport::adminPassword);
    // "test" is on the strict non-production allowlist (§M9.6 R4) — the probe fence needs an
    // explicitly non-production environment AND the flag; "it" is deliberately NOT allowlisted.
    registry.add("kpss.platform.environment", () -> "test");
    registry.add("kpss.platform.probe.auth-probe-enabled", () -> "true");
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> JwksTestFixture.AUDIENCE);
    registry.add(
        "kpss.platform.workload.caller-registry-json",
        () -> "{\"caller-a\":\"secret-a\",\"caller-b\":\"secret-b\"}");
  }

  @TestConfiguration
  static class ItBeans {

    /** Overrides the remote JWKS source with the hermetic fixture (fail-closed, offline). */
    @Bean
    JWKSource<SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }

    /**
     * Overrides the logging span exporter with an assertable in-memory one. Because
     * {@link InMemorySpanExporter} IS a {@link SpanExporter}, the foundation's
     * {@code @ConditionalOnMissingBean(SpanExporter.class)} default is skipped and this
     * exporter is what {@code OpenTelemetryConfig} wires.
     */
    @Bean
    InMemorySpanExporter inMemorySpanExporter() {
      return InMemorySpanExporter.create();
    }

    /** Overrides the periodic logging metric reader with an assertable in-memory one. */
    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }
}
