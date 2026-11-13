package dev.kpssos.platform.knowledgeengine.domain;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

/**
 * Port of M-01 from {@code src/domain/knowledge-engine/edges.ts} (Content Spec §3.3: {@code
 * requires} edges may not form a cycle). The check is incremental — a bounded walk back from the
 * new edge's target — over an injected lookup of outgoing {@code requires} targets; the graph IO
 * stays with the caller.
 */
public final class EdgeRules {

  private EdgeRules() {}

  /**
   * Would adding {@code fromId --requires--> toId} close a cycle? True when {@code fromId ==
   * toId} or {@code fromId} is reachable from {@code toId} along {@code requires} edges (BFS).
   */
  public static boolean wouldCreateRequiresCycle(String fromId, String toId, Function<String, List<String>> outgoingRequires) {
    if (fromId.equals(toId)) return true;

    Set<String> visited = new HashSet<>();
    visited.add(toId);
    Deque<String> queue = new ArrayDeque<>();
    queue.add(toId);

    while (!queue.isEmpty()) {
      String current = queue.removeFirst();
      for (String next : outgoingRequires.apply(current)) {
        if (next.equals(fromId)) return true;
        if (visited.add(next)) queue.addLast(next);
      }
    }
    return false;
  }
}
