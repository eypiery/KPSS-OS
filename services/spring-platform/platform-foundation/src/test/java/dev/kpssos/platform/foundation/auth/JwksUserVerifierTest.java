package dev.kpssos.platform.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The DEV_READY JWKS smoke matrix — hermetic, no external auth call
 * ({@link JwksTestFixture}). A contract-parity translation of the Node
 * {@code SupabaseTokenVerifier} cases.
 */
class JwksUserVerifierTest {

  private JwksTestFixture fixture;
  private JwksUserVerifier verifier;

  @BeforeEach
  void setUp() {
    fixture = new JwksTestFixture();
    FoundationProperties.Auth config =
        new FoundationProperties.Auth(
            "https://unused.test/jwks.json", JwksTestFixture.ISSUER, JwksTestFixture.AUDIENCE, null, 60);
    verifier = new JwksUserVerifier(fixture.jwkSource(), config);
  }

  @Test
  void validSignedJwtYieldsAuthenticatedUserPrincipal() {
    UUID sub = UUID.randomUUID();
    UserPrincipal principal = verifier.verify(fixture.validToken(sub, "learner@example.test"));
    assertThat(principal.userId()).isEqualTo(sub);
    assertThat(principal.email()).isEqualTo("learner@example.test");
    assertThat(principal.kind()).isEqualTo(Principal.Kind.USER);
    assertThat(principal.reference()).doesNotContain("@"); // no PII bleed into the reference token
  }

  @Test
  void badSignatureIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.forgedSignatureToken(UUID.randomUUID())))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void unknownKidIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.unknownKidToken(UUID.randomUUID())))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void missingSubIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.missingSubToken()))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void nonUuidSubIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.nonUuidSubToken()))
        .isInstanceOf(UnauthenticatedException.class)
        .hasMessageContaining("canonical user id");
  }

  @Test
  void expiredTokenIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.expiredToken(UUID.randomUUID())))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void wrongIssuerIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.wrongIssuerToken(UUID.randomUUID())))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void wrongAudienceIsRejected() {
    assertThatThrownBy(() -> verifier.verify(fixture.wrongAudienceToken(UUID.randomUUID())))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void malformedTokenIsRejected() {
    assertThatThrownBy(() -> verifier.verify("not.a.jwt"))
        .isInstanceOf(UnauthenticatedException.class);
    assertThatThrownBy(() -> verifier.verify("only-one-segment"))
        .isInstanceOf(UnauthenticatedException.class);
  }

  @Test
  void errorMessageNeverLeaksTheToken() {
    String token = fixture.forgedSignatureToken(UUID.randomUUID());
    try {
      verifier.verify(token);
    } catch (UnauthenticatedException e) {
      assertThat(e.getMessage()).doesNotContain(token);
      assertThat(e.getMessage()).doesNotContain("eyJ");
    }
  }
}
