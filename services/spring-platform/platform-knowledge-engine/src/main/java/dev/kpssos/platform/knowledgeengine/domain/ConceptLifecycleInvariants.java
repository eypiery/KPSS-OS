package dev.kpssos.platform.knowledgeengine.domain;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

/**
 * Port of the Content Spec §7.5 concept-lifecycle invariants from {@code
 * src/domain/knowledge-engine/lifecycle-invariants.ts}: the six operations always preserve the
 * concept id, merge / split trigger revalidation, split needs manual reassignment, and the M-09
 * redirect rule (acyclic, at most one hop: {@code A→B→C} must be flattened to {@code A→C}).
 *
 * <p>The redirect graph is read through an injected pure lookup ({@code id → direct target or
 * null}); the IO stays with the caller, as in Core.
 */
public final class ConceptLifecycleInvariants {

  private ConceptLifecycleInvariants() {}

  /** §7.5 rule (1): every lifecycle operation keeps the concept id — {@code true} for exactly the six ops. */
  public static boolean preservesConceptId(String op) {
    return ConceptLifecycleOp.fromWire(op).isPresent();
  }

  /** §7.5 rule (3): merge and split re-queue the affected blocks for revalidation. */
  public static boolean triggersRevalidation(String op) {
    return "merge".equals(op) || "split".equals(op);
  }

  /** §7.5 split: references are reassigned by hand, never automatically. */
  public static boolean requiresManualReassignment(String op) {
    return "split".equals(op);
  }

  /** Result of {@link #resolveRedirectChain}. */
  public sealed interface RedirectResolution {
    /** The chain ended at {@code target} after {@code hops ≥ 1} redirects. */
    record Resolved(String target, int hops) implements RedirectResolution {}

    /** The chain revisits a concept; {@code path} ends with the repeated id. */
    record Cycle(List<String> path) implements RedirectResolution {}

    /** {@code start} has no redirect. */
    record None() implements RedirectResolution {}
  }

  /** Result of {@link #classifyRedirectProposal}. */
  public sealed interface RedirectProposal {
    record Ok() implements RedirectProposal {}

    record Cycle(List<String> path) implements RedirectProposal {}

    /** {@code to} is itself redirected: the new redirect must point at {@code flattenTo} instead. */
    record MustFlatten(String flattenTo) implements RedirectProposal {}
  }

  /** Follows {@code start}'s redirect chain through {@code lookup} until it ends or cycles. */
  public static RedirectResolution resolveRedirectChain(String start, Function<String, String> lookup) {
    Set<String> visited = new HashSet<>();
    visited.add(start);
    List<String> path = new ArrayList<>();
    path.add(start);
    String current = start;
    int hops = 0;
    for (;;) {
      String next = lookup.apply(current);
      if (next == null) {
        return hops == 0 ? new RedirectResolution.None() : new RedirectResolution.Resolved(current, hops);
      }
      if (visited.contains(next)) {
        path.add(next);
        return new RedirectResolution.Cycle(List.copyOf(path));
      }
      visited.add(next);
      path.add(next);
      current = next;
      hops += 1;
    }
  }

  /** M-09: would adding {@code from → to} create a cycle, or must it be flattened? */
  public static RedirectProposal classifyRedirectProposal(String from, String to, Function<String, String> lookup) {
    if (from.equals(to)) return new RedirectProposal.Cycle(List.of(from, to));

    RedirectResolution resolution = resolveRedirectChain(to, lookup);
    if (resolution instanceof RedirectResolution.Cycle cycle) {
      List<String> path = new ArrayList<>();
      path.add(from);
      path.addAll(cycle.path());
      return new RedirectProposal.Cycle(List.copyOf(path));
    }
    if (resolution instanceof RedirectResolution.Resolved resolved) {
      if (resolved.target().equals(from)) return new RedirectProposal.Cycle(List.of(from, to, from));
      return new RedirectProposal.MustFlatten(resolved.target());
    }
    return new RedirectProposal.Ok();
  }
}
