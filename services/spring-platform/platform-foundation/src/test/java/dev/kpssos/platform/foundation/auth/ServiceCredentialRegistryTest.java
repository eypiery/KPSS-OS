package dev.kpssos.platform.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class ServiceCredentialRegistryTest {

  @Test
  void parsesAFlatCallerToSecretObject() {
    ServiceCredentialRegistry registry =
        ServiceCredentialRegistry.parse("{\"caller-a\":\"secret-a\",\"caller-b\":\"secret-b\"}", "CFG");
    assertThat(registry.size()).isEqualTo(2);
    assertThat(registry.expectedCredential("caller-a")).isEqualTo("secret-a");
    assertThat(registry.expectedCredential("caller-z")).isNull();
  }

  @Test
  void rejectsDuplicateCredentialValues() {
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{\"a\":\"same\",\"b\":\"same\"}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void rejectsDuplicateCallerKeys() {
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{\"a\":\"x\",\"a\":\"y\"}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void rejectsInvalidCallerIdShapes() {
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{\"Caller-A\":\"x\"}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{\"__proto__\":\"x\"}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void rejectsEmptyOrCommaBearingCredentials() {
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{\"a\":\"\"}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{\"a\":\"has,comma\"}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void rejectsAnEmptyObject() {
    assertThatThrownBy(() -> ServiceCredentialRegistry.parse("{}", "CFG"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void errorMessageNeverContainsACredential() {
    try {
      ServiceCredentialRegistry.parse("{\"a\":\"topsecret\",\"b\":\"topsecret\"}", "MY_CFG");
    } catch (IllegalStateException e) {
      assertThat(e.getMessage()).contains("MY_CFG");
      assertThat(e.getMessage()).doesNotContain("topsecret");
    }
  }
}
