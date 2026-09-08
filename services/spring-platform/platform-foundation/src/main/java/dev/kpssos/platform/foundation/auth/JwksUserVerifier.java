package dev.kpssos.platform.foundation.auth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import java.text.ParseException;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Supabase JWT verification via JWKS, matching the Node {@code SupabaseTokenVerifier}
 * semantics:
 *
 * <ul>
 *   <li>asymmetric signature validation against the JWKS ({@code ES256} / {@code RS256});
 *   <li>exact issuer match (when an issuer is configured), audience contains the expected
 *       value ({@code authenticated}), expiry with a bounded clock skew;
 *   <li>a non-empty, UUID-shaped {@code sub} — the canonical user id;
 *   <li>fail-closed: any failure throws {@link UnauthenticatedException}, never a principal.
 * </ul>
 *
 * <p>Identity is NOT migrated: this verifier never calls the Supabase network in a test
 * (a hermetic {@link JWKSource} is injected) and never reads {@code auth.users}.
 */
public class JwksUserVerifier {

  private final DefaultJWTProcessor<SecurityContext> processor;

  public JwksUserVerifier(JWKSource<SecurityContext> jwkSource, FoundationProperties.Auth config) {
    Set<JWSAlgorithm> algorithms = resolveAlgorithms(config);
    DefaultJWTProcessor<SecurityContext> jwtProcessor = new DefaultJWTProcessor<>();
    jwtProcessor.setJWSKeySelector(new JWSVerificationKeySelector<>(algorithms, jwkSource));

    JWTClaimsSet.Builder exactMatch = new JWTClaimsSet.Builder();
    if (config.issuer() != null && !config.issuer().isBlank()) {
      exactMatch.issuer(config.issuer());
    }
    DefaultJWTClaimsVerifier<SecurityContext> claimsVerifier =
        new DefaultJWTClaimsVerifier<>(
            config.audience(), exactMatch.build(), new LinkedHashSet<>(Set.of("sub", "exp")));
    claimsVerifier.setMaxClockSkew((int) Math.max(0, config.clockSkewSeconds()));
    jwtProcessor.setJWTClaimsSetVerifier(claimsVerifier);
    this.processor = jwtProcessor;
  }

  /** Verify a compact JWS. Returns a {@link UserPrincipal} or throws — never null. */
  public UserPrincipal verify(String compactToken) {
    if (compactToken == null || compactToken.isBlank()) {
      throw new UnauthenticatedException("Empty or invalid token");
    }
    String token = compactToken.trim();
    if (token.split("\\.").length != 3) {
      throw new UnauthenticatedException("Malformed JWT compact serialization");
    }

    JWTClaimsSet claims;
    try {
      claims = processor.process(SignedJWT.parse(token), null);
    } catch (ParseException parseFailure) {
      throw new UnauthenticatedException("Malformed JWT compact serialization");
    } catch (Exception verificationFailure) {
      // BadJOSEException (bad signature / unknown kid) and BadJWTException (bad iss / aud /
      // exp / missing sub) collapse to one opaque rejection — never echo the cause detail.
      throw new UnauthenticatedException("JWT verification failed");
    }

    String sub = claims.getSubject();
    if (sub == null || sub.isBlank()) {
      throw new UnauthenticatedException("Token payload missing required 'sub' claim");
    }
    UUID userId;
    try {
      userId = UUID.fromString(sub);
    } catch (IllegalArgumentException notAUuid) {
      throw new UnauthenticatedException("Token 'sub' claim is not a canonical user id");
    }

    String email = stringClaim(claims, "email");
    String role = stringClaim(claims, "role");
    return new UserPrincipal(userId, email, role != null ? role : "authenticated");
  }

  private static String stringClaim(JWTClaimsSet claims, String name) {
    try {
      return claims.getStringClaim(name);
    } catch (ParseException notAString) {
      return null;
    }
  }

  private static Set<JWSAlgorithm> resolveAlgorithms(FoundationProperties.Auth config) {
    Set<JWSAlgorithm> algorithms = new LinkedHashSet<>();
    String[] configured = config.algorithms();
    if (configured != null && configured.length > 0) {
      for (String name : configured) {
        algorithms.add(JWSAlgorithm.parse(name.trim()));
      }
    } else {
      algorithms.add(JWSAlgorithm.RS256);
      algorithms.add(JWSAlgorithm.ES256);
    }
    return algorithms;
  }
}
