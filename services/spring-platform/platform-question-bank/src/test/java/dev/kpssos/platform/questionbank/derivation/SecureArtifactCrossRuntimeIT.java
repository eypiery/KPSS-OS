package dev.kpssos.platform.questionbank.derivation;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.JsonStudyContentPoolSource;
import dev.kpssos.platform.questionbank.baseline.StudyContentPool;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.domain.QuestionCanonicalJson;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W6-Q (WAVE6_EXECUTION_BRIEF §4 "W6-Q", D-W6-3 evidence) — the secure plane's CROSS-RUNTIME characterization on real
 * PostgreSQL 17: after the real baseline import, for all 487 versions the Spring {@link QuestionArtifactDeriver#derive}
 * (learner artifact, attempt-serving snapshot and secure grading artifact, each as RFC 8785 canonical JSON) is BYTE-EQUAL
 * to the TypeScript mirror {@code deriveQuestionArtifacts} run by the Node driver {@code w6-question-delivery-driver.ts}
 * (step {@code derive}) over the same stored rows, which the driver reads itself through the context's runtime and
 * secure roles (decision T6). The driver also re-verifies every stored {@code contentHash} by rebuilding the contract
 * {@code QuestionBankPublishedQuestionBody} (C24). Each grading {@code correctOptionId} resolves to the option whose text
 * is the pool item's {@code correct}.
 *
 * <p>A mismatch is reported by version id and the sha256 of both sides, never by content (the artifacts carry answer
 * material). Needs Docker and {@code node} + the repository's {@code node_modules/tsx}; a missing prerequisite FAILS (T12).
 */
class SecureArtifactCrossRuntimeIT {

  static final String DRIVER = "src/test/__tests__/cross-runtime/w6-question-delivery-driver.ts";
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-13T03:00:00.123456Z");

  private static String sha(String text) {
    return QuestionCanonicalJson.sha256Hex(text);
  }

  @Test
  void javaDeriveIsByteEqualToTheTypeScriptMirrorForAll487VersionsAndGradingResolvesToThePoolAnswer() {
    StudyContentPool pool = JsonStudyContentPoolSource.current().load();
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      new BaselineQuestionImporter(runtime.dataSource(), new OutboxStore(runtime.jdbc(), JSON), Clock.fixed(AT, ZoneOffset.UTC)).importPool(pool);
      QuestionArtifactDeriver deriver =
          new QuestionArtifactDeriver(new PostgresPublishedQuestionVersionReader(runtime, JSON), new PostgresQuestionVersionSecretReader(secure, JSON));

      // the Java side: derive() for every pool item's version
      Map<String, String[]> java = new TreeMap<>();
      Map<String, StudyContentPool.Item> itemByVersion = new HashMap<>();
      for (StudyContentPool.Item item : pool.items()) {
        UUID versionId = QuestionBankIdentity.questionVersionId(QuestionBankIdentity.legacyItemQuestionId(item.legacyId()), 1);
        DerivedQuestionArtifacts d = deriver.derive(versionId).orElseThrow();
        java.put(
            versionId.toString(),
            new String[] {
              QuestionCanonicalJson.write(d.learner().toJson()),
              QuestionCanonicalJson.write(d.attemptSnapshot().toJson()),
              QuestionCanonicalJson.write(d.grading().toJson())
            });
        itemByVersion.put(versionId.toString(), item);

        // grading correctOptionId resolves to the pool's `correct` text
        String correctText = null;
        for (DeliveryOption o : d.learner().options()) if (o.id().equals(d.grading().correctOptionId())) correctText = o.text();
        assertThat(correctText).as(item.legacyId() + " correctOptionId names one of its options").isNotNull();
        assertThat(correctText.equals(item.correct())).as(item.legacyId() + " correctOptionId resolves to the pool answer").isTrue();
      }
      assertThat(java).hasSize(487);

      // the Node side: deriveQuestionArtifacts over the stored rows, read by the driver through the runtime / secure roles
      String stdin =
          JSON.createObjectNode()
              .put("runtimeUrl", CrossRuntimeNode.postgresUrl(p.adminUrl, QuestionBankProvisioning.RUNTIME_ROLE, QuestionBankProvisioning.RUNTIME_PW))
              .put("secureUrl", CrossRuntimeNode.postgresUrl(p.adminUrl, QuestionBankProvisioning.SECURE_ROLE, QuestionBankProvisioning.SECURE_PW))
              .toString();
      JsonNode node = CrossRuntimeNode.runOnce(DRIVER, "derive", stdin, Duration.ofMinutes(3));
      assertThat(node.get("versionRows").asInt()).isEqualTo(487);
      assertThat(node.get("secretRows").asInt()).isEqualTo(487);
      assertThat(node.get("contentHashVerified").asInt()).as("Node re-verified every stored contentHash (C24)").isEqualTo(487);

      Map<String, JsonNode> ts = new TreeMap<>();
      for (JsonNode v : node.get("versions")) ts.put(v.get("questionVersionId").asText(), v);
      assertThat(ts.keySet()).isEqualTo(java.keySet());

      // byte equality, reported by id + hashes only
      String[] names = {"learner", "attemptSnapshot", "grading"};
      List<String> mismatches = new ArrayList<>();
      int equal = 0;
      for (Map.Entry<String, String[]> e : java.entrySet()) {
        JsonNode t = ts.get(e.getKey());
        assertThat(t.get("contentHashVerified").asBoolean()).as(e.getKey() + " contentHash").isTrue();
        for (int i = 0; i < names.length; i++) {
          String javaBytes = e.getValue()[i];
          String tsBytes = t.get(names[i]).asText();
          if (javaBytes.equals(tsBytes)) {
            equal++;
          } else {
            mismatches.add(itemByVersion.get(e.getKey()).legacyId() + " " + e.getKey() + " " + names[i] + " java=" + sha(javaBytes) + " ts=" + sha(tsBytes));
          }
        }
      }
      assertThat(mismatches).as("Java derive() vs TS deriveQuestionArtifacts (sha256 only)").isEmpty();
      assertThat(equal).isEqualTo(487 * 3);
    }
  }
}
