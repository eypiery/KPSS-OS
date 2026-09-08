package dev.kpssos.platform.foundation.testsupport;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

/**
 * A hermetic JWKS + token minter — the DEV_READY JWKS smoke matrix never touches the real
 * Supabase network. Generates an in-memory RSA key, exposes it as a {@link JWKSource}, and
 * signs test tokens (including deliberately forged / expired / malformed ones).
 */
public final class JwksTestFixture {

  public static final String ISSUER = "https://kpss-os.test/auth/v1";
  public static final String AUDIENCE = "authenticated";

  private final RSAKey signingKey;
  private final RSAKey foreignKey;
  private final JWKSource<SecurityContext> jwkSource;

  public JwksTestFixture() {
    try {
      this.signingKey =
          new RSAKeyGenerator(2048)
              .keyID("kpss-test-signing")
              .keyUse(KeyUse.SIGNATURE)
              .algorithm(JWSAlgorithm.RS256)
              .generate();
      this.foreignKey =
          new RSAKeyGenerator(2048).keyID("kpss-test-signing").keyUse(KeyUse.SIGNATURE).generate();
      // The published JWKS contains ONLY the real public key.
      this.jwkSource = new ImmutableJWKSet<>(new JWKSet(signingKey.toPublicJWK()));
    } catch (JOSEException e) {
      throw new IllegalStateException("cannot build JWKS fixture", e);
    }
  }

  public JWKSource<SecurityContext> jwkSource() {
    return jwkSource;
  }

  public String validToken(UUID sub) {
    return sign(base(sub.toString()).build(), signingKey, "kpss-test-signing");
  }

  public String validToken(UUID sub, String email) {
    return sign(base(sub.toString()).claim("email", email).build(), signingKey, "kpss-test-signing");
  }

  /** Signed with a key NOT in the published JWKS — a forged signature. */
  public String forgedSignatureToken(UUID sub) {
    return sign(base(sub.toString()).build(), foreignKey, "kpss-test-signing");
  }

  /** A kid that is not in the JWKS. */
  public String unknownKidToken(UUID sub) {
    return sign(base(sub.toString()).build(), signingKey, "kpss-unknown-kid");
  }

  public String expiredToken(UUID sub) {
    Instant now = Instant.now().minusSeconds(7_200);
    return sign(
        base(sub.toString())
            .issueTime(Date.from(now))
            .expirationTime(Date.from(now.plusSeconds(3_600)))
            .build(),
        signingKey,
        "kpss-test-signing");
  }

  public String missingSubToken() {
    return sign(
        new JWTClaimsSet.Builder()
            .issuer(ISSUER)
            .audience(AUDIENCE)
            .issueTime(new Date())
            .expirationTime(Date.from(Instant.now().plusSeconds(3_600)))
            .build(),
        signingKey,
        "kpss-test-signing");
  }

  public String nonUuidSubToken() {
    return sign(base("not-a-uuid").build(), signingKey, "kpss-test-signing");
  }

  public String wrongIssuerToken(UUID sub) {
    return sign(
        base(sub.toString()).issuer("https://evil.example/auth").build(), signingKey, "kpss-test-signing");
  }

  public String wrongAudienceToken(UUID sub) {
    return sign(base(sub.toString()).audience("some-other-service").build(), signingKey, "kpss-test-signing");
  }

  private static JWTClaimsSet.Builder base(String sub) {
    Instant now = Instant.now();
    return new JWTClaimsSet.Builder()
        .subject(sub)
        .issuer(ISSUER)
        .audience(AUDIENCE)
        .claim("role", "authenticated")
        .issueTime(Date.from(now))
        .expirationTime(Date.from(now.plusSeconds(3_600)));
  }

  private static String sign(JWTClaimsSet claims, RSAKey key, String kid) {
    try {
      SignedJWT jwt =
          new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(kid).build(), claims);
      jwt.sign(new RSASSASigner(key));
      return jwt.serialize();
    } catch (JOSEException e) {
      throw new IllegalStateException("cannot sign test token", e);
    }
  }
}
