package dev.kpssos.platform.foundation.auth;

import dev.kpssos.platform.foundation.FoundationProperties;

/**
 * Exact precedence, mirroring the Node {@code createServiceAuthPolicy}:
 * a configured registry -&gt; strict Stage 1 (the universal-secret path is disabled);
 * otherwise a configured legacy secret -&gt; Stage-0 compatibility;
 * otherwise fail-closed {@link Unavailable}.
 */
public sealed interface ServiceAuthPolicy
    permits ServiceAuthPolicy.Stage1, ServiceAuthPolicy.Stage0Legacy, ServiceAuthPolicy.Unavailable {

  record Stage1(ServiceCredentialRegistry registry, String configName) implements ServiceAuthPolicy {}

  record Stage0Legacy(String legacySecret) implements ServiceAuthPolicy {}

  record Unavailable() implements ServiceAuthPolicy {}

  static ServiceAuthPolicy from(FoundationProperties.Workload workload, String configName) {
    String registryJson = workload.callerRegistryJson();
    if (registryJson != null && !registryJson.isBlank()) {
      return new Stage1(ServiceCredentialRegistry.parse(registryJson, configName), configName);
    }
    String legacySecret = workload.legacySecret();
    if (legacySecret != null && !legacySecret.isBlank()) {
      return new Stage0Legacy(legacySecret);
    }
    return new Unavailable();
  }
}
