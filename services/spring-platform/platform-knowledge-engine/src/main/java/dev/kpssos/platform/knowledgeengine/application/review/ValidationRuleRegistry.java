package dev.kpssos.platform.knowledgeengine.application.review;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.TextNode;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The validation rule REGISTRY as the Spring mirror carries it ({@code knowledge_engine.validation_rule}, backfilled from
 * Core's seeded {@code validation_rule}; W5-F): {@code val_id → (source_code, level, category, overridable)}. The W5-G2
 * applies evaluate the review gates and the exception / override overridability over it — the same table Core reads
 * ({@code ValidationResultRepository.enrichViolations}, {@code GovernanceRepository.findValidationRuleOverridable}).
 * Read-only; joins the apply transaction.
 */
public final class ValidationRuleRegistry {

  /** One registry row. */
  public record Rule(String valId, String sourceCode, String level, String category, boolean overridable) {}

  private final JdbcClient jdbc;

  public ValidationRuleRegistry(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** The rule {@code valId}, or empty when the mirror registry does not hold it. */
  public Optional<Rule> rule(String valId) {
    return rules(Set.of(valId)).values().stream().findFirst();
  }

  /** The rules of {@code valIds} the mirror holds (absent ids are simply missing from the map). */
  public Map<String, Rule> rules(Collection<String> valIds) {
    Map<String, Rule> out = new HashMap<>();
    Set<String> distinct = new LinkedHashSet<>(valIds);
    if (distinct.isEmpty()) {
      return out;
    }
    jdbc.sql(
            "SELECT val_id, source_code, level, category, overridable FROM knowledge_engine.validation_rule"
                + " WHERE val_id IN (SELECT jsonb_array_elements_text(?::jsonb))")
        .param(KeCanonicalJson.canonicalize(JsonNodeFactory.instance.arrayNode().addAll(distinct.stream().map(TextNode::valueOf).toList())))
        .query(
            (rs, n) ->
                new Rule(rs.getString("val_id"), rs.getString("source_code"), rs.getString("level"), rs.getString("category"), rs.getBoolean("overridable")))
        .list()
        .forEach(r -> out.put(r.valId(), r));
    return out;
  }
}
