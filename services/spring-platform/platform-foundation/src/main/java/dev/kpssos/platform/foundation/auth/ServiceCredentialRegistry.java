package dev.kpssos.platform.foundation.auth;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * The M9.5 Stage-1 caller registry: a deliberately narrow flat JSON object
 * {@code {"<callerId>":"<pairSecret>"}}. Independent JVM reimplementation of the Node
 * {@code parseServiceCredentialRegistry} — NOT a literal port.
 *
 * <p>Fail-closed rules: strict duplicate-key detection, unique credential values, caller
 * ids match {@code ^[a-z0-9][a-z0-9._-]{0,63}$}, credentials are 1..4096 chars with no
 * control character and no comma, at least one entry. A malformed registry throws an
 * exception whose message NEVER contains a credential value.
 */
public final class ServiceCredentialRegistry {

  static final int CALLER_ID_MAX_LENGTH = 64;
  private static final Pattern CALLER_ID = Pattern.compile("^[a-z0-9][a-z0-9._-]{0,63}$");
  private static final Set<String> RESERVED = Set.of("__proto__", "constructor", "prototype");

  private final Map<String, String> callerToCredential;

  private ServiceCredentialRegistry(Map<String, String> callerToCredential) {
    this.callerToCredential = Map.copyOf(callerToCredential);
  }

  public static boolean isValidCallerId(String callerId) {
    return callerId != null
        && callerId.length() <= CALLER_ID_MAX_LENGTH
        && CALLER_ID.matcher(callerId).matches()
        && !RESERVED.contains(callerId);
  }

  /** Parse + validate. Throws {@link IllegalStateException} (no secret in the message) on any defect. */
  public static ServiceCredentialRegistry parse(String registryJson, String configName) {
    ObjectMapper mapper =
        new ObjectMapper().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION);
    Map<String, String> raw;
    try {
      raw = mapper.readValue(registryJson, new TypeReference<LinkedHashMap<String, String>>() {});
    } catch (Exception malformed) {
      throw malformedRegistry(configName);
    }
    if (raw == null || raw.isEmpty()) {
      throw malformedRegistry(configName);
    }

    Map<String, String> validated = new LinkedHashMap<>();
    Set<String> seenCredentials = new HashSet<>();
    for (Map.Entry<String, String> entry : raw.entrySet()) {
      String callerId = entry.getKey();
      String credential = entry.getValue();
      if (!isValidCallerId(callerId)) {
        throw malformedRegistry(configName);
      }
      if (credential == null
          || credential.isBlank()
          || credential.length() > 4096
          || credential.indexOf(',') >= 0
          || containsControlChar(credential)
          || !seenCredentials.add(credential)) {
        throw malformedRegistry(configName);
      }
      validated.put(callerId, credential);
    }
    return new ServiceCredentialRegistry(validated);
  }

  /** The expected pair credential for a caller, or {@code null} for an unknown caller. */
  public String expectedCredential(String callerId) {
    return callerToCredential.get(callerId);
  }

  public int size() {
    return callerToCredential.size();
  }

  private static boolean containsControlChar(String value) {
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c < 0x20 || c == 0x7f) {
        return true;
      }
    }
    return false;
  }

  private static IllegalStateException malformedRegistry(String configName) {
    return new IllegalStateException(configName + " is malformed; service authentication is unavailable.");
  }
}
