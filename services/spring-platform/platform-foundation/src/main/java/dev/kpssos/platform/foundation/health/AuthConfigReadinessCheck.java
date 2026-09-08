package dev.kpssos.platform.foundation.health;

import dev.kpssos.platform.foundation.FoundationProperties;
import org.springframework.stereotype.Component;

/**
 * Readiness fails when required auth configuration is absent — a JWKS URI + issuer are the
 * minimum for the platform to authenticate a user. The check reports only presence, never
 * the URI, issuer or any JWKS detail (§DP27 "avoid leaking").
 */
@Component
public class AuthConfigReadinessCheck implements ReadinessCheck {

  private final FoundationProperties properties;

  public AuthConfigReadinessCheck(FoundationProperties properties) {
    this.properties = properties;
  }

  @Override
  public String name() {
    return "auth_config";
  }

  @Override
  public Result check() {
    return properties.auth().isConfigured()
        ? Result.up()
        : Result.down("jwks_or_issuer_missing");
  }
}
