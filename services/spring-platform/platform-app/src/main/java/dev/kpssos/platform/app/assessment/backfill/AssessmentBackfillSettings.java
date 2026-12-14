package dev.kpssos.platform.app.assessment.backfill;

import dev.kpssos.platform.assessment.AssessmentProperties;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.net.URI;
import java.util.Objects;
import org.springframework.core.env.Environment;

/**
 * The validated settings of the historical backfill, from W9-A's bound {@link AssessmentProperties} (the T4 keys and
 * defaults; WAVE9_EXECUTION_BRIEF §2 T4) plus two wiring checks on the environment. Built only behind {@link
 * AssessmentBackfillEnabledCondition}; every check runs before any client, map or pool is used, and each failure refuses
 * startup with a message that names the key, never a value:
 *
 * <ul>
 *   <li>{@code kpss.platform.account.datasource.jdbc-url} and {@code kpss.platform.curriculum.datasource.jdbc-url} must be
 *       set (§M40: an unwired Account context refuses the backfill; the id map needs the Curriculum Registry);
 *   <li>{@code kpss.platform.assessment.backfill-datasource.jdbc-url} must be set (the import-only pool);
 *   <li>{@code backfill.run-key} 1..200 characters;
 *   <li>{@code baseline-client.base-url} set, {@code baseline-client.page-size} 1..20 (default 20), {@code
 *       baseline-client.credential} non-empty (environment {@code KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL}; empty =
 *       refuse, W7-A precedent); {@code baseline-client.caller-id} defaults to {@code platform-assessment}.
 * </ul>
 */
public record AssessmentBackfillSettings(String runKey, URI baseUrl, String callerId, String credential, int pageSize) {

  static final String PREFIX = "kpss.platform.assessment.";

  public AssessmentBackfillSettings {
    Objects.requireNonNull(runKey, "runKey");
    Objects.requireNonNull(baseUrl, "baseUrl");
    Objects.requireNonNull(callerId, "callerId");
    Objects.requireNonNull(credential, "credential");
  }

  /** Validates the settings; refuses startup on the first missing prerequisite. */
  public static AssessmentBackfillSettings from(AssessmentProperties properties, Environment env) {
    Objects.requireNonNull(properties, "properties");
    requireSet(env, "kpss.platform.account.datasource.jdbc-url", "the Account Lifecycle context must be wired: the historical backfill refuses to start without eligibility");
    requireSet(env, "kpss.platform.curriculum.datasource.jdbc-url", "the Curriculum Registry context must be wired: the historical backfill refuses to start without the legacy id map");
    if (!properties.backfillDatasource().hasJdbcUrl()) {
      throw new PlatformConfigurationException(PREFIX + "backfill-datasource.jdbc-url is not set: the import-only backfill pool is required when the backfill is enabled");
    }

    AssessmentProperties.Backfill backfill = properties.backfill();
    if (!backfill.hasRunKey() || backfill.runKey().length() > HistoricalBackfillService.MAX_RUN_KEY_LENGTH) {
      throw new PlatformConfigurationException(PREFIX + "backfill.run-key (1-200 characters) is required when the backfill is enabled");
    }
    AssessmentProperties.BaselineClient client = properties.baselineClient();
    if (client.baseUrl() == null || client.baseUrl().isBlank()) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.base-url is required when the backfill is enabled");
    }
    URI uri;
    try {
      uri = URI.create(client.baseUrl().trim());
    } catch (IllegalArgumentException invalid) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.base-url is not a URI");
    }
    if (!client.hasCredential()) {
      throw new PlatformConfigurationException(
          PREFIX + "baseline-client.credential (environment KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL) is required when the backfill is enabled");
    }
    if (!client.pageSizeInRange()) {
      throw new PlatformConfigurationException(PREFIX + "baseline-client.page-size must be 1-" + AssessmentProperties.MAX_BASELINE_PAGE_SIZE);
    }
    String callerId = client.callerId() == null || client.callerId().isBlank() ? AssessmentProperties.DEFAULT_BASELINE_CALLER_ID : client.callerId();
    return new AssessmentBackfillSettings(backfill.runKey(), uri, callerId, client.credential(), client.pageSize());
  }

  private static void requireSet(Environment env, String key, String why) {
    String value = env.getProperty(key);
    if (value == null || value.isBlank()) {
      throw new PlatformConfigurationException(key + " is not set: " + why);
    }
  }

  /** Never prints the credential. */
  @Override
  public String toString() {
    return "AssessmentBackfillSettings[runKey=" + runKey + ", callerId=" + callerId + ", pageSize=" + pageSize + ", credential=<redacted>]";
  }
}
