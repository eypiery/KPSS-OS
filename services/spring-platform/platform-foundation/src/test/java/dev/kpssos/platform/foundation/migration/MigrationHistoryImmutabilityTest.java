package dev.kpssos.platform.foundation.migration;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * "No existing migration is rewritten" (MIGRATION-INVENTORY TEST POLICY, Wave 3 W3-C) as a real,
 * Docker-free invariant. Flyway itself only detects a rewritten migration against an ALREADY
 * migrated database; a fresh-database test can never see it. This pins the SHA-256 of every
 * closed historical migration (line endings normalised — the repository has had CR-terminated
 * line drift before) so a silent edit to V001..V012 fails CI.
 *
 * <p>The pinned set only ever GROWS: a new forward migration adds one entry when its slice
 * closes; an existing entry is never edited. Deliberately NOT a count — a new migration above the
 * pinned history is legitimate and needs no change here beyond its own pin.
 */
class MigrationHistoryImmutabilityTest {

  /** file name -> SHA-256 (hex) of the LF-normalised content. Append-only. */
  private static final Map<String, String> PINNED = new LinkedHashMap<>();

  static {
    PINNED.put("V001__foundation_baseline.sql", "10f336d394ab1b0e8b9d2dc7dceaa966280ca836f224a9e41f3603a02e11ce3b");
    PINNED.put("V002__hardening_failure_boundaries.sql", "c7831763426a37ce50d180b9bb3f2011fe2033df97f0c4e26a952992eee42fe0");
    PINNED.put("V003__provision_account_lifecycle.sql", "453963af5f64b8a3a25339f7e7eb0a19e43b3758fa8e70afb2268aa0be77c8ea");
    PINNED.put("V004__account_lifecycle_mutation_boundary.sql", "da19958d4c64c0ffc11750bab8c0e1d3cfdaa250fb7ad8bd845a221955a01d1e");
    PINNED.put("V005__account_lifecycle_initialization_backfill.sql", "9363328b3ad73a2050dfd9ff4f7f2acbf99ec8221e309fb43da2df39de02d573");
    PINNED.put("V006__account_lifecycle_registration_shadow.sql", "6fdca3e3da1e15becd0cc7020bdff19446f3c322492018ce07ba8c3ff37ded07");
    PINNED.put("V007__account_lifecycle_shadow_hardening.sql", "53624e117d6191868147126a1157bfb0f99cb3654be9589087842d74409ed1f4");
    PINNED.put("V008__account_lifecycle_staff_allowlist.sql", "752fb926a05b2631a5336cc9967f81c796f0e3982ad926f8b132eca25035b286");
    PINNED.put("V009__provision_curriculum_registry.sql", "3a55c7cb3175ad81f4721226a55aab9d24b837e0d72d90acf0908545d3ffe77d");
    PINNED.put("V010__provision_exam_catalog.sql", "16e9a21d1c650fc3457c406e4b0879e66c5d2930cd762208020644c83faf6fcb");
    PINNED.put("V011__provision_preparation.sql", "1e03401bb59563408e68a5e42ccf5cbc6dc6e84b6f85c845905ff9a3a5575f08");
    PINNED.put("V012__curriculum_topic_concept_mapping.sql", "8bcd9d6f517873f1141fed69047d4badcd63fae0d519523ba4da336da5f3a793");
    PINNED.put("V013__account_lifecycle_status_events_and_deletion_request.sql", "6abf5ea9f05bd1d7b55b847784d6a838db3ce406c59420b21d0a31b4075b3e6e");
    PINNED.put("V014__account_lifecycle_transition_matrix_and_restrictions.sql", "d7391bffc241ef0449f8202d123de662b291d558258c8c2e7a0968f4317d3883");
    PINNED.put("V015__account_lifecycle_deletion_grace_window.sql", "4922f1ce0dae11fb83933f6e77486cc1e18bbaa7d002ca3047c52f06f90efe9e");
    // Wave 5 W5-A — Knowledge Engine provisioning (the first Wave 5 migration, brief C1)
    PINNED.put("V016__provision_knowledge_engine.sql", "a42acb17b5d92b6d1bc9c7ea19a2bc8d19d5b0cc5dc45f3de06a389d6290f8d0");
    // Wave 5 W5-K — Question Bank provisioning (brief C1: V017 = W5-K)
    PINNED.put("V017__provision_question_bank.sql", "eca99bc912582c256724d05f20c529db45e5204a1a0e96b2602dfaf04fc849ce");
    // Wave 5 W5-H — Knowledge Engine shadow consumer (brief C1: V018 = W5-H)
    PINNED.put("V018__knowledge_engine_shadow_consumer.sql", "1c08b4bf5e61babdd38a9cbf0d805a2e2bd52ef3386292764131acbf9b03bd44");
    // Wave 7 W7-G — Learning provisioning, frozen before the Wave 7 evidence run (WAVE7 T2 / §3.4a item 7)
    PINNED.put("V019__provision_learning.sql", "05f6eac55192df61d50e850b29830bff22620d2c56e990941e8201ec080a92a0");
    // Wave 8 W8-G — Planner provisioning (W8-A), frozen before the Wave 8 evidence run
    PINNED.put("V020__provision_planner.sql", "a5ab7853826e6d7b48c5ef17b6c8c17ce362c6d7f6427cbb1d6214c4f3dfdb3f");
    // Wave 9 W9-G — Assessment provisioning (W9-A) and Exam Catalog scoring policy (W9-K), frozen before the Wave 9 evidence run (WAVE9 T2 / T2a / §5)
    PINNED.put("V021__provision_assessment.sql", "7a0da8742a25084e2d1b2ff31e3c2e642cd3051d1eddfbdae21e351588cd9dc6");
    PINNED.put("V022__exam_catalog_scoring_policy.sql", "9dc83a6a7ab4a326f367e250a580e101abf875c334b8df6efa34f97e1fba709a");
  }

  @Test
  void everyPinnedHistoricalMigrationIsPresentAndUnmodified() throws IOException {
    Path dir = MigrationInventory.directory();
    for (Map.Entry<String, String> pinned : PINNED.entrySet()) {
      Path file = dir.resolve(pinned.getKey());
      assertThat(file).as("historical migration %s must remain present under its original name", pinned.getKey()).isRegularFile();
      assertThat(sha256(normalise(Files.readString(file, StandardCharsets.UTF_8))))
          .as("%s was REWRITTEN — migrations are forward-only; add a new V<nnn> instead", pinned.getKey())
          .isEqualTo(pinned.getValue());
    }
  }

  @Test
  void anyMigrationNotPinnedMustLandAboveTheClosedHistory() {
    int highestPinned =
        PINNED.keySet().stream().mapToInt(name -> Integer.parseInt(name.substring(1, name.indexOf("__")))).max().orElseThrow();
    List<String> unpinned = MigrationInventory.fileNames().stream().filter(name -> !PINNED.containsKey(name)).toList();
    for (String name : unpinned) {
      int version = Integer.parseInt(name.substring(1, name.indexOf("__")));
      assertThat(version)
          .as("%s is not pinned, so it must be a NEW forward migration above the closed history (V%03d)", name, highestPinned)
          .isGreaterThan(highestPinned);
    }
  }

  private static String normalise(String text) {
    return text.replace("\r\n", "\n").replace("\r", "\n");
  }

  private static String sha256(String text) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
