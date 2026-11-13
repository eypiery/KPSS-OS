package dev.kpssos.platform.knowledgeengine.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.domain.ConceptLifecycleInvariants.RedirectProposal;
import dev.kpssos.platform.knowledgeengine.domain.ConceptLifecycleInvariants.RedirectResolution;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.GateResult;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.RecordedNotEvaluated;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.RecordedValidationRun;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.RecordedViolation;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates.ReviewVerdict;
import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaNumberFormat;
import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Wave 5 W5-B exit gate — TS → Java differential parity of the Knowledge Engine domain. Every
 * case in {@code w5b/ke-differential-corpus.json} carries the verdict the REAL Core TypeScript
 * code produced ({@code services/spring-platform/scripts/generate-ke-differential-corpus.mjs};
 * the review gates through the real {@code DrizzleReviewService} over fakes). The Java port in
 * {@code knowledgeengine.domain} must reproduce every one: zero mismatches, zero crashes, a closed
 * {@code fn} list and a minimum case count per {@code fn}.
 *
 * <p>Regenerate the corpus (repo root): {@code npx tsx
 * services/spring-platform/scripts/generate-ke-differential-corpus.mjs}. Mismatch reports print
 * every non-ASCII / control character as {@code U+XXXX}, never raw.
 */
class KeDomainDifferentialParityTest {

  /** The closed function list and the minimum number of corpus cases each must have. */
  private static final Map<String, Integer> MIN_CASES_PER_FN = new LinkedHashMap<>();

  static {
    MIN_CASES_PER_FN.put("Enums.values", 15);
    MIN_CASES_PER_FN.put("EcmaWhitespace.isWhitespace", 500);
    MIN_CASES_PER_FN.put("EcmaWhitespace.trim", 60);
    MIN_CASES_PER_FN.put("EcmaWhitespace.split", 60);
    MIN_CASES_PER_FN.put("EcmaNumberFormat.toString", 500);
    MIN_CASES_PER_FN.put("TextSegmentation.lowerTr", 100);
    MIN_CASES_PER_FN.put("TextSegmentation.splitSentences", 80);
    MIN_CASES_PER_FN.put("TextSegmentation.splitParagraphs", 100);
    MIN_CASES_PER_FN.put("TextSegmentation.wordCount", 100);
    MIN_CASES_PER_FN.put("ContentLifecycle.allowedNextStates", 12);
    MIN_CASES_PER_FN.put("ContentLifecycle.isAllowedTransition", 144);
    MIN_CASES_PER_FN.put("ContentLifecycle.isTerminalState", 12);
    MIN_CASES_PER_FN.put("ContentLifecycle.isPublishableStatus", 12);
    MIN_CASES_PER_FN.put("ContentLifecycle.allAllowedTransitions", 1);
    MIN_CASES_PER_FN.put("ConceptLifecycleInvariants.preservesConceptId", 10);
    MIN_CASES_PER_FN.put("ConceptLifecycleInvariants.triggersRevalidation", 10);
    MIN_CASES_PER_FN.put("ConceptLifecycleInvariants.requiresManualReassignment", 10);
    MIN_CASES_PER_FN.put("ConceptLifecycleInvariants.resolveRedirectChain", 300);
    MIN_CASES_PER_FN.put("ConceptLifecycleInvariants.classifyRedirectProposal", 500);
    MIN_CASES_PER_FN.put("SemverDecision.bumpPartForChange", 3);
    MIN_CASES_PER_FN.put("SemverDecision.nextVersion", 300);
    MIN_CASES_PER_FN.put("SemverDecision.classifyVersionBump", 200);
    MIN_CASES_PER_FN.put("SemverDecision.triggersDependentReview", 6);
    MIN_CASES_PER_FN.put("EdgeRules.wouldCreateRequiresCycle", 350);
    MIN_CASES_PER_FN.put("Atomicity.evaluate", 36);
    MIN_CASES_PER_FN.put("Atomicity.isStructurallyAtomic", 36);
    MIN_CASES_PER_FN.put("Atomicity.pendingHumanJudgment", 36);
    MIN_CASES_PER_FN.put("BloomVerb.classify", 100);
    MIN_CASES_PER_FN.put("BloomVerb.isBanned", 60);
    MIN_CASES_PER_FN.put("BloomVerb.isAllowed", 60);
    MIN_CASES_PER_FN.put("BloomVerb.levelOf", 90);
    MIN_CASES_PER_FN.put("Density.measure", 200);
    MIN_CASES_PER_FN.put("Density.meetsDensityRatio", 130);
    MIN_CASES_PER_FN.put("Density.meetsFillerLimit", 130);
    MIN_CASES_PER_FN.put("Density.hasExactRepeatedSentence", 160);
    MIN_CASES_PER_FN.put("Density.meetsDensityRequirements", 130);
    MIN_CASES_PER_FN.put("CognitiveLoad.exceedsNewConceptLimit", 8);
    MIN_CASES_PER_FN.put("CognitiveLoad.exceedsStepLimit", 8);
    MIN_CASES_PER_FN.put("CognitiveLoad.oversizedSentences", 90);
    MIN_CASES_PER_FN.put("CognitiveLoad.exceedsHardSentenceLength", 90);
    MIN_CASES_PER_FN.put("CognitiveLoad.withinRecommendedSentenceLength", 90);
    MIN_CASES_PER_FN.put("CognitiveLoad.violatesParagraphOrSentenceLimits", 90);
    MIN_CASES_PER_FN.put("CognitiveLoad.firstParagraphOrSentenceViolation", 120);
    MIN_CASES_PER_FN.put("CognitiveLoad.countUnknownTerms", 80);
    MIN_CASES_PER_FN.put("ReviewGates.entry", 120);
    MIN_CASES_PER_FN.put("ReviewGates.exitForCurrentState", 140);
    MIN_CASES_PER_FN.put("ReviewGates.exitForVersion", 200);
    MIN_CASES_PER_FN.put("ReviewGates.outcomeToNextStatus", 3);
    MIN_CASES_PER_FN.put("FourEyes.decide", 150);
  }

  /** The case groups the W5-B brief requires. */
  private static final Set<String> REQUIRED_GROUPS =
      Set.of(
          "es-padding", "turkish-casing", "meta-learning-boundary", "semver", "redirect-graphs", "edge-graphs",
          "review-entry", "review-exit", "four-eyes");

  private static final Map<String, List<String>> ENUM_WIRE_VALUES = new HashMap<>();

  static {
    ENUM_WIRE_VALUES.put("KeStatus", KeStatus.wireValues());
    ENUM_WIRE_VALUES.put("KeSubject", KeSubject.wireValues());
    ENUM_WIRE_VALUES.put("ResolutionMode", ResolutionMode.wireValues());
    ENUM_WIRE_VALUES.put("BlockPlane", BlockPlane.wireValues());
    ENUM_WIRE_VALUES.put("EdgeTaxonomyTier", EdgeTaxonomyTier.wireValues());
    ENUM_WIRE_VALUES.put("ValidationResultKind", ValidationResultKind.wireValues());
    ENUM_WIRE_VALUES.put("ReviewOutcome", ReviewOutcome.wireValues());
    ENUM_WIRE_VALUES.put("VolatilityTier", VolatilityTier.wireValues());
    ENUM_WIRE_VALUES.put("ConceptLifecycleOp", ConceptLifecycleOp.wireValues());
    ENUM_WIRE_VALUES.put("DuplicateCheckOutcome", DuplicateCheckOutcome.wireValues());
    ENUM_WIRE_VALUES.put("RfcStage", RfcStage.wireValues());
    ENUM_WIRE_VALUES.put("ReleaseType", ReleaseType.wireValues());
    ENUM_WIRE_VALUES.put("AuthoringRole", AuthoringRole.wireValues());
    ENUM_WIRE_VALUES.put("ValidationLevel", ValidationLevel.wireValues());
    ENUM_WIRE_VALUES.put("ValidationCategory", ValidationCategory.wireValues());
  }

  private static final JsonNodeFactory F = JsonNodeFactory.instance;

  private record Case(int index, String group, String fn, JsonNode args, JsonNode expected) {}

  private static JsonNode corpus;
  private static List<Case> cases;

  @BeforeAll
  static void loadCorpus() throws IOException {
    try (InputStream in = KeDomainDifferentialParityTest.class.getResourceAsStream("/w5b/ke-differential-corpus.json")) {
      assertThat(in).as("w5b/ke-differential-corpus.json test resource present").isNotNull();
      corpus = new ObjectMapper().readTree(in);
    }
    cases = new ArrayList<>();
    int i = 0;
    for (JsonNode c : corpus.get("cases")) {
      cases.add(new Case(i++, c.get("group").asText(), c.get("fn").asText(), c.get("args"), c.get("expected")));
    }
  }

  @Test
  void theCorpusHeaderIsCompleteAndTheCountMatches() {
    for (String field : List.of("generatedBy", "node", "icu", "unicode", "seed", "count", "cases")) {
      assertThat(corpus.has(field)).as("corpus header field %s", field).isTrue();
    }
    assertThat(corpus.get("count").asInt()).isEqualTo(cases.size());
    assertThat(cases.size()).as("corpus size").isGreaterThanOrEqualTo(7000);
  }

  @Test
  void theFunctionListIsClosedAndEveryFunctionHasItsMinimumCaseCount() {
    Map<String, Integer> counts = new TreeMap<>();
    Set<String> groups = new HashSet<>();
    for (Case c : cases) {
      counts.merge(c.fn(), 1, Integer::sum);
      groups.add(c.group());
    }
    assertThat(counts.keySet()).as("corpus fn list == the closed Java fn list").isEqualTo(new TreeMap<>(MIN_CASES_PER_FN).keySet());
    List<String> shortfalls = new ArrayList<>();
    MIN_CASES_PER_FN.forEach(
        (fn, min) -> {
          int actual = counts.getOrDefault(fn, 0);
          if (actual < min) shortfalls.add(fn + ": " + actual + " < " + min);
        });
    assertThat(shortfalls).as("functions below their minimum case count").isEmpty();
    assertThat(groups).as("required case groups").containsAll(REQUIRED_GROUPS);
  }

  @Test
  void everyCorpusCaseAgreesWithTheCoreTypeScriptOracle() {
    List<String> mismatches = new ArrayList<>();
    List<String> crashes = new ArrayList<>();
    for (Case c : cases) {
      boolean expectThrow = c.expected().has("throws");
      JsonNode actual;
      try {
        actual = invoke(c.fn(), c.args());
      } catch (IllegalArgumentException domainRejection) {
        if (!expectThrow) mismatches.add(render(c) + " -- expected " + safe(c.expected().toString()) + " but Java threw " + safe(String.valueOf(domainRejection.getMessage())));
        continue;
      } catch (RuntimeException crash) {
        crashes.add(render(c) + " -- CRASHED: " + safe(crash.toString()));
        continue;
      }
      if (expectThrow) {
        mismatches.add(render(c) + " -- expected a throw but Java returned " + safe(actual.toString()));
      } else if (!c.expected().get("ok").equals(NUMERIC_AWARE, actual)) {
        mismatches.add(render(c) + " -- expected " + safe(c.expected().get("ok").toString()) + " actual " + safe(actual.toString()));
      }
    }
    assertThat(crashes).as("unexpected Java exceptions (0 required):\n" + String.join("\n", crashes)).isEmpty();
    assertThat(mismatches).as("Java vs Core TS mismatches (0 required):\n" + String.join("\n", limit(mismatches))).isEmpty();
  }

  // -------------------------------------------------------------------------------------------
  // dispatch: corpus fn -> Java domain call -> JSON in the TS result shape
  // -------------------------------------------------------------------------------------------

  private static JsonNode invoke(String fn, JsonNode a) {
    return switch (fn) {
      case "Enums.values" -> {
        List<String> values = ENUM_WIRE_VALUES.get(a.get(0).asText());
        if (values == null) throw new IllegalArgumentException("unknown enum");
        yield strings(values);
      }
      case "EcmaWhitespace.isWhitespace" -> F.booleanNode(EcmaWhitespace.isWhitespace(a.get(0).asInt()));
      case "EcmaWhitespace.trim" -> F.textNode(EcmaWhitespace.trim(s(a, 0)));
      case "EcmaWhitespace.split" -> strings(EcmaWhitespace.split(s(a, 0)));
      case "EcmaNumberFormat.toString" -> F.textNode(EcmaNumberFormat.format(Double.parseDouble(a.get(0).asText())));

      case "TextSegmentation.lowerTr" -> F.textNode(TextSegmentation.lowerTr(s(a, 0)));
      case "TextSegmentation.splitSentences" -> strings(TextSegmentation.splitSentences(s(a, 0)));
      case "TextSegmentation.splitParagraphs" -> strings(TextSegmentation.splitParagraphs(s(a, 0)));
      case "TextSegmentation.wordCount" -> F.numberNode(TextSegmentation.wordCount(s(a, 0)));

      case "ContentLifecycle.allowedNextStates" -> strings(ContentLifecycle.allowedNextStates(s(a, 0)));
      case "ContentLifecycle.isAllowedTransition" -> F.booleanNode(ContentLifecycle.isAllowedTransition(s(a, 0), s(a, 1)));
      case "ContentLifecycle.isTerminalState" -> F.booleanNode(ContentLifecycle.isTerminalState(s(a, 0)));
      case "ContentLifecycle.isPublishableStatus" -> F.booleanNode(ContentLifecycle.isPublishableStatus(s(a, 0)));
      case "ContentLifecycle.allAllowedTransitions" -> {
        ArrayNode out = F.arrayNode();
        ContentLifecycle.allAllowedTransitions().forEach(pair -> out.add(strings(pair)));
        yield out;
      }

      case "ConceptLifecycleInvariants.preservesConceptId" -> F.booleanNode(ConceptLifecycleInvariants.preservesConceptId(s(a, 0)));
      case "ConceptLifecycleInvariants.triggersRevalidation" -> F.booleanNode(ConceptLifecycleInvariants.triggersRevalidation(s(a, 0)));
      case "ConceptLifecycleInvariants.requiresManualReassignment" ->
          F.booleanNode(ConceptLifecycleInvariants.requiresManualReassignment(s(a, 0)));
      case "ConceptLifecycleInvariants.resolveRedirectChain" ->
          redirectResolution(ConceptLifecycleInvariants.resolveRedirectChain(s(a, 0), pairLookup(a.get(1))));
      case "ConceptLifecycleInvariants.classifyRedirectProposal" ->
          redirectProposal(ConceptLifecycleInvariants.classifyRedirectProposal(s(a, 0), s(a, 1), pairLookup(a.get(2))));

      case "SemverDecision.bumpPartForChange" -> F.textNode(SemverDecision.bumpPartForChange(changeType(s(a, 0))).wire());
      case "SemverDecision.nextVersion" -> F.textNode(SemverDecision.nextVersion(s(a, 0), changeType(s(a, 1))));
      case "SemverDecision.classifyVersionBump" -> F.textNode(SemverDecision.classifyVersionBump(s(a, 0), s(a, 1)).wire());
      case "SemverDecision.triggersDependentReview" -> F.booleanNode(SemverDecision.triggersDependentReview(s(a, 0)));

      case "EdgeRules.wouldCreateRequiresCycle" ->
          F.booleanNode(EdgeRules.wouldCreateRequiresCycle(s(a, 0), s(a, 1), adjacencyLookup(a.get(2))));

      case "Atomicity.evaluate" -> {
        ArrayNode out = F.arrayNode();
        for (Atomicity.CriterionOutcome o : Atomicity.evaluate(a.get(0).asInt(), a.get(1).asInt())) {
          ObjectNode row = F.objectNode();
          row.put("criterion", o.criterion().name());
          row.put("kind", o.kind().wire());
          out.add(row);
        }
        yield out;
      }
      case "Atomicity.isStructurallyAtomic" -> F.booleanNode(Atomicity.isStructurallyAtomic(a.get(0).asInt(), a.get(1).asInt()));
      case "Atomicity.pendingHumanJudgment" ->
          strings(Atomicity.pendingHumanJudgment(a.get(0).asInt(), a.get(1).asInt()).stream().map(Enum::name).toList());

      case "BloomVerb.classify" -> {
        ObjectNode out = F.objectNode();
        BloomVerb.Classification classification = BloomVerb.classify(s(a, 0));
        if (classification instanceof BloomVerb.Classification.Allowed allowed) {
          out.put("kind", "allowed");
          out.put("level", allowed.level().wire());
        } else if (classification instanceof BloomVerb.Classification.Banned) {
          out.put("kind", "banned");
        } else {
          out.put("kind", "unknown");
        }
        yield out;
      }
      case "BloomVerb.isBanned" -> F.booleanNode(BloomVerb.isBanned(s(a, 0)));
      case "BloomVerb.isAllowed" -> F.booleanNode(BloomVerb.isAllowed(s(a, 0)));
      case "BloomVerb.levelOf" -> BloomVerb.levelOf(s(a, 0)).<JsonNode>map(l -> F.textNode(l.wire())).orElse(F.nullNode());

      case "Density.measure" -> {
        Density.Measurement m = Density.measure(s(a, 0));
        ObjectNode out = F.objectNode();
        out.put("totalSentences", m.totalSentences());
        out.put("fillerSentences", m.fillerSentences());
        out.put("valueAddingSentences", m.valueAddingSentences());
        out.put("ratio", m.ratio());
        yield out;
      }
      case "Density.meetsDensityRatio" -> F.booleanNode(Density.meetsDensityRatio(s(a, 0)));
      case "Density.meetsFillerLimit" -> F.booleanNode(Density.meetsFillerLimit(s(a, 0)));
      case "Density.hasExactRepeatedSentence" -> F.booleanNode(Density.hasExactRepeatedSentence(s(a, 0)));
      case "Density.meetsDensityRequirements" -> F.booleanNode(Density.meetsDensityRequirements(s(a, 0)));

      case "CognitiveLoad.exceedsNewConceptLimit" -> F.booleanNode(CognitiveLoad.exceedsNewConceptLimit(a.get(0).asInt()));
      case "CognitiveLoad.exceedsStepLimit" -> F.booleanNode(CognitiveLoad.exceedsStepLimit(a.get(0).asInt()));
      case "CognitiveLoad.oversizedSentences" -> strings(CognitiveLoad.oversizedSentences(s(a, 0), a.get(1).asInt()));
      case "CognitiveLoad.exceedsHardSentenceLength" -> F.booleanNode(CognitiveLoad.exceedsHardSentenceLength(s(a, 0)));
      case "CognitiveLoad.withinRecommendedSentenceLength" -> F.booleanNode(CognitiveLoad.withinRecommendedSentenceLength(s(a, 0)));
      case "CognitiveLoad.violatesParagraphOrSentenceLimits" ->
          F.booleanNode(CognitiveLoad.violatesParagraphOrSentenceLimits(s(a, 0)));
      case "CognitiveLoad.firstParagraphOrSentenceViolation" ->
          CognitiveLoad.firstParagraphOrSentenceViolation(s(a, 0)).<JsonNode>map(v -> F.textNode(v.wire())).orElse(F.nullNode());
      case "CognitiveLoad.countUnknownTerms" -> {
        Set<String> known = new HashSet<>();
        a.get(1).forEach(t -> known.add(t.asText()));
        yield F.numberNode(CognitiveLoad.countUnknownTerms(s(a, 0), known::contains));
      }

      case "ReviewGates.entry" -> gate(ReviewGates.entry(s(a, 0), a.get(1).asInt(), a.get(2).asInt()));
      case "ReviewGates.exitForCurrentState" -> {
        JsonNode block = a.get(2);
        Optional<String> latest =
            block.isNull() || block.get("latestPublishedVersion").isNull()
                ? Optional.empty()
                : Optional.of(block.get("latestPublishedVersion").asText());
        yield gate(ReviewGates.exitForCurrentState(s(a, 0), run(a.get(1)), latest, verdicts(a.get(3))));
      }
      case "ReviewGates.exitForVersion" -> gate(ReviewGates.exitForVersion(s(a, 0), s(a, 1), run(a.get(2)), verdicts(a.get(3))));
      case "ReviewGates.outcomeToNextStatus" ->
          F.textNode(ReviewGates.outcomeToNextStatus(ReviewOutcome.fromWire(s(a, 0)).orElseThrow(IllegalArgumentException::new)));
      case "FourEyes.decide" -> {
        // args: contentRef, contentVersion, reviewerId, versionLookup, author — only a found
        // version with an author carries a recorded created_by.
        String recordedAuthor = "found".equals(s(a, 3)) ? s(a, 4) : null;
        yield F.textNode(FourEyes.decide(s(a, 0), recordedAuthor, s(a, 2)).wire());
      }
      default -> throw new IllegalStateException("fn outside the closed Java list: " + fn);
    };
  }

  private static String s(JsonNode args, int i) {
    return args.get(i).asText();
  }

  private static ArrayNode strings(List<String> values) {
    ArrayNode out = F.arrayNode();
    values.forEach(out::add);
    return out;
  }

  private static SemverDecision.ChangeType changeType(String wire) {
    return SemverDecision.ChangeType.fromWire(wire).orElseThrow(() -> new IllegalStateException("corpus change type " + wire));
  }

  private static Function<String, String> pairLookup(JsonNode pairs) {
    Map<String, String> map = new HashMap<>();
    pairs.forEach(p -> map.put(p.get(0).asText(), p.get(1).asText()));
    return map::get;
  }

  private static Function<String, List<String>> adjacencyLookup(JsonNode edges) {
    Map<String, List<String>> map = new HashMap<>();
    edges.forEach(e -> map.computeIfAbsent(e.get(0).asText(), k -> new ArrayList<>()).add(e.get(1).asText()));
    return id -> map.getOrDefault(id, List.of());
  }

  private static JsonNode redirectResolution(RedirectResolution resolution) {
    ObjectNode out = F.objectNode();
    switch (resolution) {
      case RedirectResolution.Resolved r -> {
        out.put("kind", "resolved");
        out.put("target", r.target());
        out.put("hops", r.hops());
      }
      case RedirectResolution.Cycle c -> {
        out.put("kind", "cycle");
        out.set("path", strings(c.path()));
      }
      case RedirectResolution.None n -> out.put("kind", "none");
    }
    return out;
  }

  private static JsonNode redirectProposal(RedirectProposal proposal) {
    ObjectNode out = F.objectNode();
    switch (proposal) {
      case RedirectProposal.Ok ok -> out.put("kind", "ok");
      case RedirectProposal.Cycle c -> {
        out.put("kind", "cycle");
        out.set("path", strings(c.path()));
      }
      case RedirectProposal.MustFlatten m -> {
        out.put("kind", "must_flatten");
        out.put("flattenTo", m.flattenTo());
      }
    }
    return out;
  }

  private static Optional<RecordedValidationRun> run(JsonNode run) {
    if (run.isNull()) return Optional.empty();
    List<RecordedViolation> violations = new ArrayList<>();
    run.get("violations").forEach(v -> violations.add(new RecordedViolation(v.get("code").asText(), v.get("category").asText())));
    List<RecordedNotEvaluated> notEvaluated = new ArrayList<>();
    run.get("notEvaluated").forEach(n -> notEvaluated.add(new RecordedNotEvaluated(n.get("level").asText())));
    return Optional.of(new RecordedValidationRun(violations, notEvaluated));
  }

  private static List<ReviewVerdict> verdicts(JsonNode records) {
    List<ReviewVerdict> out = new ArrayList<>();
    records.forEach(r -> out.add(new ReviewVerdict(r.get("contentVersion").asText(), r.get("outcome").asText())));
    return out;
  }

  private static JsonNode gate(GateResult result) {
    ObjectNode out = F.objectNode();
    out.put("passed", result.passed());
    out.set("failedCriteria", strings(result.failedCriteria()));
    return out;
  }

  // -------------------------------------------------------------------------------------------
  // comparison + codepoint-safe reporting
  // -------------------------------------------------------------------------------------------

  /** JSON equality where two numbers are equal iff they denote the same double (1 == 1.0). */
  private static final Comparator<JsonNode> NUMERIC_AWARE =
      (x, y) -> {
        if (x.isNumber() && y.isNumber()) {
          return Double.compare(Double.parseDouble(x.asText()), Double.parseDouble(y.asText()));
        }
        return x.equals(y) ? 0 : 1;
      };

  private static String render(Case c) {
    return "#" + c.index() + " [" + c.group() + "] " + c.fn() + safe(c.args().toString());
  }

  /** Prints ASCII printable characters as-is and every other UTF-16 unit as {@code U+XXXX}. */
  private static String safe(String value) {
    StringBuilder out = new StringBuilder(value.length());
    for (int i = 0; i < value.length(); i++) {
      char ch = value.charAt(i);
      if (ch >= 0x20 && ch < 0x7F) out.append(ch);
      else out.append(String.format("<U+%04X>", (int) ch));
    }
    return out.toString();
  }

  private static List<String> limit(List<String> lines) {
    return lines.size() <= 200 ? lines : lines.subList(0, 200);
  }
}
