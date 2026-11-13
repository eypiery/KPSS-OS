package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure: names, incident kinds, the incident value bounds, transaction grouping and the payload digest. */
class KeShadowUnitTest {

  @Test
  void consumer_names_follow_the_v018_grammar() {
    assertThat(ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW.value()).isEqualTo("knowledge-engine-shadow");
    assertThat(new ShadowConsumerName(" ke.shadow-2 ").value()).isEqualTo("ke.shadow-2");
    for (String bad : new String[] {null, "", "ab", "KE-SHADOW", "-ke", "ke shadow", "x".repeat(65), "ke/shadow"}) {
      assertThatThrownBy(() -> new ShadowConsumerName(bad)).as(String.valueOf(bad)).isInstanceOf(IllegalArgumentException.class);
    }
    assertThat(new ShadowConsumerName("abc")).isEqualTo(new ShadowConsumerName("abc")).hasSameHashCodeAs(new ShadowConsumerName("abc"));
  }

  @Test
  void every_apply_incident_kind_is_a_persisted_kind_of_the_same_name_plus_the_two_stream_breaches() {
    List<String> persisted = Arrays.stream(KeShadowIncidentKind.values()).map(Enum::name).toList();
    for (ParityIncidentKind kind : ParityIncidentKind.values()) {
      assertThat(KeShadowIncidentKind.of(kind).name()).isEqualTo(kind.name());
    }
    List<String> extra = new ArrayList<>(persisted);
    extra.removeAll(Arrays.stream(ParityIncidentKind.values()).map(Enum::name).toList());
    assertThat(extra).containsExactly("SEQUENCE_GAP", "REPLAY_CONFLICT");
    assertThat(persisted).contains("UNEXPECTED_FAILURE");
  }

  @Test
  void incident_values_are_bounded_and_nul_free() {
    assertThat(PostgresKeShadowStore.boundedDetail(null)).isEqualTo("no detail");
    assertThat(PostgresKeShadowStore.boundedDetail("a\u0000b")).isEqualTo("a b");
    assertThat(PostgresKeShadowStore.boundedDetail("x".repeat(5000))).hasSize(PostgresKeShadowStore.MAX_DETAIL);
    List<String> rows = new ArrayList<>();
    for (int i = 0; i < 250; i++) rows.add("concept\u0000{\"id\":\"" + i + "\"}" + (i == 0 ? "y".repeat(600) : ""));
    String json = PostgresKeShadowStore.rowIdsJson(rows);
    assertThat(json).doesNotContain("\\u0000");
    var parsed = assertThatJsonArray(json);
    assertThat(parsed).hasSize(PostgresKeShadowStore.MAX_ROW_IDS);
    assertThat(parsed.get(0)).startsWith("concept#{").hasSize(PostgresKeShadowStore.MAX_ROW_ID);
  }

  @Test
  void backbone_rows_are_grouped_by_transaction_in_keyset_order() {
    List<KeBackboneMessage> batch =
        List.of(message(5), message(5), message(7), message(9), message(9), message(9));
    List<List<KeBackboneMessage>> groups = KeShadowConsumer.byTransaction(batch);
    assertThat(groups).extracting(List::size).containsExactly(2, 1, 3);
    assertThat(KeShadowConsumer.byTransaction(List.of())).isEmpty();
    assertThat(message(9).position().appendXid()).isEqualTo(9);
  }

  @Test
  void the_payload_digest_is_the_sha256_of_the_canonical_envelope() {
    String a = KeShadowConsumer.digest("{\"b\":1,\"a\":2}");
    String b = KeShadowConsumer.digest("{ \"a\" : 2, \"b\" : 1 }");
    assertThat(a).isEqualTo(b).matches("[0-9a-f]{64}");
    assertThat(KeShadowConsumer.digest("{not json")).matches("[0-9a-f]{64}").isNotEqualTo(a);
    assertThat(KeShadowConsumer.digest(null)).matches("[0-9a-f]{64}");
  }

  @Test
  void the_backbone_cursor_rejects_impossible_positions() {
    assertThat(KeBackboneCursor.START.appendXid()).isZero();
    assertThatThrownBy(() -> KeBackboneCursor.at(-1, UUID.randomUUID())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> KeBackboneCursor.at(1, null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_runtime_guard_checks_every_v018_object() {
    for (String table : KeShadowSchema.TABLES) {
      assertThat(KeShadowRuntimeGuard.VERIFY_SQL).contains("knowledge_engine." + table + "'");
    }
    for (String function : KeShadowSchema.DEFINER_FUNCTIONS) {
      assertThat(KeShadowRuntimeGuard.VERIFY_SQL).contains(function);
    }
  }

  private static KeBackboneMessage message(long xid) {
    return new KeBackboneMessage(UUID.randomUUID().toString(), KeBackboneReader.EVENT_TYPE, "{}", Instant.EPOCH, xid);
  }

  private static List<String> assertThatJsonArray(String json) {
    try {
      List<String> out = new ArrayList<>();
      new ObjectMapper().readTree(json).forEach(n -> out.add(n.asText()));
      return out;
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
