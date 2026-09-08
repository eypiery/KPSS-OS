package dev.kpssos.platform.foundation.auth;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.SecurityContext;
import dev.kpssos.platform.foundation.FoundationProperties;
import java.net.URI;
import java.net.URL;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires the auth primitives. Provider-neutral: the JWKS URI and issuer come from the
 * environment ({@code kpss.platform.auth.*}); nothing hosted is hard-coded and no key is
 * committed. When the JWKS URI is absent the source is an empty key set — every token
 * fails verification and readiness flags the missing configuration (liveness is unaffected).
 */
@Configuration(proxyBeanMethods = false)
public class AuthConfig {

  /** The Stage-1 registry config slot name for this runtime (distinct per callee, §M9.5). */
  public static final String SERVICE_AUTH_CONFIG_NAME = "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON";

  @Bean
  @ConditionalOnMissingBean(JWKSource.class)
  public JWKSource<SecurityContext> jwkSource(FoundationProperties properties) {
    String jwksUri = properties.auth().jwksUri();
    if (jwksUri == null || jwksUri.isBlank()) {
      return new ImmutableJWKSet<>(new JWKSet());
    }
    try {
      URL url = URI.create(jwksUri).toURL();
      return JWKSourceBuilder.<SecurityContext>create(url).build();
    } catch (Exception malformedUri) {
      throw new IllegalStateException("kpss.platform.auth.jwks-uri is not a valid URL", malformedUri);
    }
  }

  @Bean
  public JwksUserVerifier jwksUserVerifier(
      JWKSource<SecurityContext> jwkSource, FoundationProperties properties) {
    return new JwksUserVerifier(jwkSource, properties.auth());
  }

  @Bean
  public ServiceAuthPolicy serviceAuthPolicy(FoundationProperties properties) {
    return ServiceAuthPolicy.from(properties.workload(), SERVICE_AUTH_CONFIG_NAME);
  }

  @Bean
  public WorkloadAuthenticator workloadAuthenticator(ServiceAuthPolicy serviceAuthPolicy) {
    return new WorkloadAuthenticator(serviceAuthPolicy);
  }
}
