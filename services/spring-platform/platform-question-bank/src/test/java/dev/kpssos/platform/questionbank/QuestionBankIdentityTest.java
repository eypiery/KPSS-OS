package dev.kpssos.platform.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Deterministic Question Bank identity. The golden values were computed independently (Node MD5,
 * RFC 4122 §4.3 name-based v3) so a change to a name path, to the separator or to the encoding is
 * caught here and never ships silently.
 */
class QuestionBankIdentityTest {

  private static final UUID QUESTION = UUID.fromString("00000000-0000-4000-8000-0000000a0001");

  @Test
  void questionVersionIdsArePinnedGoldenValues() {
    assertThat(QuestionBankIdentity.questionVersionId(QUESTION, 1)).isEqualTo(UUID.fromString("f93770ec-6cc2-38ce-b3ba-be1bac52546b"));
    assertThat(QuestionBankIdentity.questionVersionId(QUESTION, 2)).isEqualTo(UUID.fromString("5de53027-6d97-38dc-8891-736e20c6c38f"));
    assertThat(QuestionBankIdentity.questionVersionId(QUESTION, 1))
        .isEqualTo(
            UUID.nameUUIDFromBytes(("kpss-os:question-bank:v1:question-version:" + QUESTION + ":1").getBytes(StandardCharsets.UTF_8)));
    assertThat(QuestionBankIdentity.questionVersionId(QUESTION, 1).version()).isEqualTo(3);
  }

  @Test
  void optionIdsDependOnlyOnTheVersionAndThePosition() {
    UUID version = QuestionBankIdentity.questionVersionId(QUESTION, 1);
    assertThat(QuestionBankIdentity.optionId(version, 0)).isEqualTo(UUID.fromString("4b781aba-a90c-3312-86a6-6aec00cbedcf"));
    assertThat(QuestionBankIdentity.optionId(version, 4)).isEqualTo(UUID.fromString("d0dc4a62-e585-304d-aa15-5a78df2c0811"));

    Set<UUID> ids = new HashSet<>();
    for (int position = 0; position < 11; position++) ids.add(QuestionBankIdentity.optionId(version, position));
    assertThat(ids).as("distinct per position").hasSize(11);
    assertThat(QuestionBankIdentity.optionId(QuestionBankIdentity.questionVersionId(QUESTION, 2), 0))
        .as("distinct per version")
        .isNotEqualTo(QuestionBankIdentity.optionId(version, 0));
  }

  @Test
  void legacyItemQuestionIdsCarryTheLegacyIdVerbatim() {
    assertThat(QuestionBankIdentity.legacyItemQuestionId("mat-001")).isEqualTo(UUID.fromString("9a64485e-0b9c-383e-9177-7e432054e913"));
    assertThat(QuestionBankIdentity.legacyItemQuestionId("MAT-001")).as("never case-folded").isNotEqualTo(QuestionBankIdentity.legacyItemQuestionId("mat-001"));
  }

  @Test
  void identityIsIndependentOfTheMachineLocale() {
    Locale previous = Locale.getDefault();
    try {
      Locale.setDefault(Locale.forLanguageTag("tr-TR"));
      assertThat(QuestionBankIdentity.questionVersionId(QUESTION, 1)).isEqualTo(UUID.fromString("f93770ec-6cc2-38ce-b3ba-be1bac52546b"));
      assertThat(QuestionBankIdentity.legacyItemQuestionId("mat-001")).isEqualTo(UUID.fromString("9a64485e-0b9c-383e-9177-7e432054e913"));
    } finally {
      Locale.setDefault(previous);
    }
  }

  @Test
  void invalidInputsAreRejected() {
    assertThatThrownBy(() -> QuestionBankIdentity.questionVersionId(null, 1)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> QuestionBankIdentity.questionVersionId(QUESTION, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> QuestionBankIdentity.optionId(QUESTION, -1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> QuestionBankIdentity.optionId(null, 0)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> QuestionBankIdentity.legacyItemQuestionId(" ")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> QuestionBankIdentity.legacyItemQuestionId(null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theSchemaBindingIsImmutable() {
    assertThat(QuestionBankSchema.requireCanonical(null)).isEqualTo("question_bank");
    assertThat(QuestionBankSchema.requireCanonical("question_bank")).isEqualTo("question_bank");
    assertThatThrownBy(() -> QuestionBankSchema.requireCanonical("public"))
        .isInstanceOf(dev.kpssos.platform.foundation.persistence.PlatformConfigurationException.class);
    assertThatThrownBy(() -> QuestionBankSchema.requireCanonical("QUESTION_BANK"))
        .isInstanceOf(dev.kpssos.platform.foundation.persistence.PlatformConfigurationException.class);
  }

  @Test
  void thePropertiesAreOffByDefaultAndTheSecureReaderNeedsTheContextToo() {
    QuestionBankProperties none = new QuestionBankProperties(null, null);
    assertThat(none.isConfigured()).isFalse();
    assertThat(none.isSecureReaderConfigured()).isFalse();
    assertThat(none.datasource().schema()).isEqualTo("question_bank");

    QuestionBankProperties.Datasource url = new QuestionBankProperties.Datasource("jdbc:postgresql://x/y", "u", "p", "question_bank", 2, 10, 30);
    assertThat(new QuestionBankProperties(null, url).isSecureReaderConfigured()).as("secure reader alone wires nothing").isFalse();
    assertThat(new QuestionBankProperties(url, null).isConfigured()).isTrue();
    assertThat(new QuestionBankProperties(url, null).isSecureReaderConfigured()).isFalse();
    assertThat(new QuestionBankProperties(url, url).isSecureReaderConfigured()).isTrue();
  }
}
