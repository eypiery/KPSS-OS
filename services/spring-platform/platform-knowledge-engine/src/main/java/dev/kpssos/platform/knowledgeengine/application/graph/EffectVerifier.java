package dev.kpssos.platform.knowledgeengine.application.graph;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;

/**
 * The inline parity check of one fact (WAVE5_KE_QB_PLAN §2.3, layer 1): after the Spring writes, the post-state row
 * hash of EVERY row the fact lists must equal its {@code effects[].postStateHash} ({@code null} = the row must not
 * exist), and the Spring writes must not have touched a row the fact does not list. Pure.
 */
final class EffectVerifier {

  private EffectVerifier() {}

  /**
   * The row ids ({@code <table>\u0000<canonical key>}) that differ, ascending.
   *
   * @param expected the fact's effects
   * @param actualHashes the Spring post-state hash of every row in {@code expected} ∪ {@code touched} ({@code null} =
   *     absent)
   * @param touched the row ids the Spring writes touched
   */
  static List<String> mismatches(Collection<LegacyMutationFact.Effect> expected, Map<String, String> actualHashes, Set<String> touched) {
    TreeSet<String> differing = new TreeSet<>();
    Set<String> listed = new TreeSet<>();
    for (LegacyMutationFact.Effect effect : expected) {
      listed.add(effect.rowId());
      if (!actualHashes.containsKey(effect.rowId()) || !Objects.equals(actualHashes.get(effect.rowId()), effect.postStateHash())) {
        differing.add(effect.rowId());
      }
    }
    for (String row : touched) {
      if (!listed.contains(row)) {
        differing.add(row);
      }
    }
    return List.copyOf(differing);
  }
}
