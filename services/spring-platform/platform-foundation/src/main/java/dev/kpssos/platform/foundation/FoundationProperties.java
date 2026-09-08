package dev.kpssos.platform.foundation;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Runtime-neutral foundation configuration ({@code kpss.platform.*}).
 *
 * <p>Provider-neutral by design: no hosted Supabase project is hard-coded, no secret is
 * committed. Every value is supplied by the environment (§DP34). Absent-but-required
 * values fail readiness, never liveness.
 */
@ConfigurationProperties(prefix = "kpss.platform")
public record FoundationProperties(
    @DefaultValue("kpss-spring-platform") String serviceName,
    @DefaultValue("0.1.0") String serviceVersion,
    @DefaultValue("local") String environment,
    @DefaultValue("api") String deploymentRole,
    @DefaultValue("platform") String boundedContext,
    Auth auth,
    Workload workload,
    Migration migration,
    Outbox outbox,
    Backbone backbone,
    Worker worker,
    Probe probe) {

  public FoundationProperties {
    auth = auth != null ? auth : new Auth(null, null, null, null, 60);
    workload = workload != null ? workload : new Workload(null, null);
    migration = migration != null ? migration : new Migration(true, true, "db/migration");
    outbox = outbox != null ? outbox : new Outbox(50, Duration.ofSeconds(15));
    backbone = backbone != null ? backbone : new Backbone(null, null, null);
    worker = worker != null ? worker : new Worker(Duration.ofSeconds(30), 10, 5);
    probe = probe != null ? probe : new Probe(false);
  }

  /**
   * Supabase JWT verification via JWKS. {@code jwksUri} + {@code issuer} are the only
   * required validation inputs; {@code audience} defaults to Supabase's "authenticated".
   */
  public record Auth(
      String jwksUri,
      String issuer,
      @DefaultValue("authenticated") String audience,
      String[] algorithms,
      @DefaultValue("60") long clockSkewSeconds) {

    public boolean isConfigured() {
      return jwksUri != null && !jwksUri.isBlank() && issuer != null && !issuer.isBlank();
    }
  }

  /**
   * M9.5 Stage-1 workload identity. {@code callerRegistryJson} is a flat JSON object
   * {@code {"<callerId>":"<pairSecret>"}}. When present, strict Stage 1 is enforced and
   * the legacy universal-secret path is disabled. {@code legacySecret} is Stage-0
   * compatibility only and is ignored whenever the registry is present.
   */
  public record Workload(String callerRegistryJson, String legacySecret) {}

  /** Migration runner discipline (§DP30 expand -> migrate -> contract). */
  public record Migration(
      @DefaultValue("true") boolean runOnStartup,
      @DefaultValue("true") boolean failClosed,
      @DefaultValue("db/migration") String locations) {}

  /** Transactional outbox + relay bounds (worker safety, not business thresholds). */
  public record Outbox(
      @DefaultValue("50") int relayBatchSize,
      @DefaultValue("15s") Duration publishTimeout) {}

  /**
   * The event-transport backbone — a separate local database ({@code kpss_platform_backbone}),
   * transport infrastructure and NOT a bounded-context DB. Absent = the relay/backbone
   * beans are not created (the API does not need them; a relay is its own deployable).
   */
  public record Backbone(String jdbcUrl, String username, String password) {

    public boolean isConfigured() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }
  }

  /** Durable worker convention bounds. */
  public record Worker(
      @DefaultValue("30s") Duration leaseDuration,
      @DefaultValue("10") int claimBatchSize,
      @DefaultValue("5") int maxAttempts) {}

  /**
   * The auth probe controller (test/local only). Never enabled in a production artifact;
   * it exists so the JWKS + Stage-1 + resource-owner primitives can be exercised end to
   * end without a business route.
   */
  public record Probe(@DefaultValue("false") boolean authProbeEnabled) {}
}
