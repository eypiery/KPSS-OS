package dev.kpssos.platform.knowledgeengine.application.graph;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Pure: the inline effect comparison (hash equality, deletions, the touched-set equality). */
class EffectVerifierTest {

  private static final String H1 = "1".repeat(64);
  private static final String H2 = "2".repeat(64);

  private static final LegacyMutationFact.Effect CONCEPT = new LegacyMutationFact.Effect(KeAuthoringTable.Concept, "{\"id\":\"a\"}", H1);
  private static final LegacyMutationFact.Effect DELETED = new LegacyMutationFact.Effect(KeAuthoringTable.Edge, "{\"id\":\"e\"}", null);

  @Test
  void identical_post_states_and_touched_sets_match() {
    Map<String, String> actual = new HashMap<>();
    actual.put(CONCEPT.rowId(), H1);
    actual.put(DELETED.rowId(), null);
    assertThat(EffectVerifier.mismatches(List.of(CONCEPT, DELETED), actual, Set.of(CONCEPT.rowId(), DELETED.rowId()))).isEmpty();
  }

  @Test
  void a_different_hash_a_surviving_deleted_row_and_a_missing_row_differ() {
    Map<String, String> actual = new HashMap<>();
    actual.put(CONCEPT.rowId(), H2);
    actual.put(DELETED.rowId(), H1);
    assertThat(EffectVerifier.mismatches(List.of(CONCEPT, DELETED), actual, Set.of())).containsExactly(CONCEPT.rowId(), DELETED.rowId());
    assertThat(EffectVerifier.mismatches(List.of(CONCEPT), Map.of(), Set.of())).containsExactly(CONCEPT.rowId());
  }

  @Test
  void a_row_spring_touched_that_core_did_not_list_differs() {
    String extra = KeAuthoringTable.BlockConcept.wireValue() + "\u0000{\"block_id\":\"b\",\"concept_id\":\"c\"}";
    Map<String, String> actual = new HashMap<>();
    actual.put(CONCEPT.rowId(), H1);
    actual.put(extra, H2);
    assertThat(EffectVerifier.mismatches(List.of(CONCEPT), actual, Set.of(CONCEPT.rowId(), extra))).containsExactly(extra);
  }
}
