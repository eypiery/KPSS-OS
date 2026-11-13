package dev.kpssos.platform.knowledgeengine.parity;

import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * The result of one watermark reconciliation ({@link KeParityReconciler}, W5-I): the Core authoring snapshot at W
 * against the Spring Knowledge Engine datastore.
 *
 * <p>The ARTIFACT ({@link #artifactText()}) is the RFC 8785 canonical JSON of the whole report: it carries no clock
 * value, no host and no credential, so the same two states always yield byte-identical text and the same
 * {@link #artifactSha256()}. It lists keys, hashes and counts plus a few IDENTIFIER-LEVEL governance values — RFC
 * stages, unit / domain owner ids, review outcomes and reviewer ids, lifecycle / governance event types (the governance
 * and ordered-transition evidence) — never another row value, a body or an answer key. The SUMMARY
 * ({@link #summary()}) is the bounded subset stored in {@code knowledge_engine.parity_report.summary}.
 */
public record KeParityReport(
    long watermark,
    SpringState spring,
    List<TableResult> tables,
    List<ContentVersionEntry> contentVersions,
    List<PublishedHead> publishedHeads,
    List<GovernanceEntry> governance,
    List<TransitionGroup> transitions,
    List<KeParityFinding> drifts,
    List<KeParityFinding> knownDifferences) {

  /** The artifact's schema identifier. */
  public static final String SCHEMA = "kpss.knowledge-engine.parity-report.v1";

  /** How many drift / known-difference findings the stored summary lists (all of them are counted). */
  public static final int SUMMARY_FINDING_LIMIT = 50;

  public KeParityReport {
    Objects.requireNonNull(spring, "spring");
    tables = List.copyOf(tables);
    contentVersions = List.copyOf(contentVersions);
    publishedHeads = List.copyOf(publishedHeads);
    governance = List.copyOf(governance);
    transitions = List.copyOf(transitions);
    drifts = drifts.stream().sorted(KeParityFinding.ORDER).toList();
    knownDifferences = knownDifferences.stream().sorted(KeParityFinding.ORDER).toList();
  }

  /** The Spring-side position the report was taken at. */
  public record SpringState(
      String watermarkSource,
      Long watermark,
      String cursorStatus,
      long appliedCount,
      long unresolvedActorCount,
      long parityIncidentCount,
      String baseRunKey,
      Long backfillWatermark,
      boolean backfillInProgress) {

    /** {@code watermarkSource} when the shadow consumer's apply cursor is the Spring position. */
    public static final String APPLY_CURSOR = "apply_cursor";
    /** {@code watermarkSource} when no cursor exists and the latest completed backfill is the Spring position. */
    public static final String BACKFILL = "backfill";
    /** {@code watermarkSource} when the Spring side has neither. */
    public static final String NONE = "none";
  }

  /** How one snapshot table is judged. */
  public enum TablePolicy {
    /** Every difference is a drift. */
    STRICT,
    /** Differences are known differences (brief §7 W4-2 / W4-4), listed but never a parity failure. */
    KNOWN_DIFFERENCE
  }

  /** The per-table comparison: row counts, the table digests and every differing key. */
  public record TableResult(
      String table,
      TablePolicy policy,
      String policyReason,
      int coreRows,
      int springRows,
      String coreDigest,
      String springDigest,
      List<String> missingInSpring,
      List<String> extraInSpring,
      List<String> mismatched) {
    public TableResult {
      missingInSpring = List.copyOf(missingInSpring);
      extraInSpring = List.copyOf(extraInSpring);
      mismatched = List.copyOf(mismatched);
    }

    public boolean equal() {
      return coreDigest.equals(springDigest);
    }
  }

  /** One Spring ContentVersion and whether its stored hash is the hash of its stored body. */
  public record ContentVersionEntry(
      String id, String artifactKind, String artifactId, int publishSequence, String origin, String contentHash, boolean bodyHashMatches) {}

  /** A Core-published artifact at W: the hash of the body built from Core's rows vs its latest Spring ContentVersion. */
  public record PublishedHead(
      String artifactKind, String artifactId, String coreBodyHash, Integer springPublishSequence, String springContentHash) {
    public boolean matches() {
      return coreBodyHash != null && coreBodyHash.equals(springContentHash);
    }
  }

  /** One governance value on both sides ({@code rfc.stage}, {@code owners.<kind>}). */
  public record GovernanceEntry(String aspect, String key, String coreValue, String springValue) {
    public boolean matches() {
      return Objects.equals(coreValue, springValue);
    }
  }

  /** One ordered transition history (review records of a content ref, lifecycle events of a concept, ...). */
  public record TransitionGroup(String kind, String subject, List<String> core, List<String> spring) {
    public TransitionGroup {
      core = List.copyOf(core);
      spring = List.copyOf(spring);
    }

    public boolean matches() {
      return core.equals(spring);
    }
  }

  /** {@code CLEAN} iff no drift was found. */
  public String verdict() {
    return drifts.isEmpty() ? "CLEAN" : "DRIFT";
  }

  public boolean clean() {
    return drifts.isEmpty();
  }

  public int driftCount() {
    return drifts.size();
  }

  public int knownDifferenceCount() {
    return knownDifferences.size();
  }

  /** The table result of {@code table} (wire name). */
  public TableResult table(String table) {
    return tables.stream().filter(t -> t.table().equals(table)).findFirst().orElseThrow();
  }

  // ---- rendering ----------------------------------------------------------------------------------------------------

  private static final JsonNodeFactory F = JsonNodeFactory.instance;

  /** The whole report as a JSON tree (see the class comment). */
  public ObjectNode toJson() {
    ObjectNode root = header();
    ArrayNode tableArray = root.putArray("tables");
    for (TableResult t : tables) {
      ObjectNode n = tableHeader(t);
      strings(n.putArray("missingInSpring"), t.missingInSpring());
      strings(n.putArray("extraInSpring"), t.extraInSpring());
      strings(n.putArray("mismatched"), t.mismatched());
      tableArray.add(n);
    }
    ArrayNode cvs = root.putArray("contentVersions");
    for (ContentVersionEntry cv : contentVersions) {
      ObjectNode n = cvs.addObject();
      n.put("id", cv.id());
      n.put("artifactKind", cv.artifactKind());
      n.put("artifactId", cv.artifactId());
      n.put("publishSequence", cv.publishSequence());
      n.put("origin", cv.origin());
      n.put("contentHash", cv.contentHash());
      n.put("bodyHashMatches", cv.bodyHashMatches());
    }
    ArrayNode heads = root.putArray("publishedHeads");
    for (PublishedHead h : publishedHeads) {
      ObjectNode n = heads.addObject();
      n.put("artifactKind", h.artifactKind());
      n.put("artifactId", h.artifactId());
      putNullable(n, "coreBodyHash", h.coreBodyHash());
      if (h.springPublishSequence() == null) {
        n.putNull("springPublishSequence");
      } else {
        n.put("springPublishSequence", h.springPublishSequence());
      }
      putNullable(n, "springContentHash", h.springContentHash());
      n.put("matches", h.matches());
    }
    ArrayNode gov = root.putArray("governance");
    for (GovernanceEntry g : governance) {
      ObjectNode n = gov.addObject();
      n.put("aspect", g.aspect());
      n.put("key", g.key());
      putNullable(n, "core", g.coreValue());
      putNullable(n, "spring", g.springValue());
      n.put("matches", g.matches());
    }
    ArrayNode tr = root.putArray("transitions");
    for (TransitionGroup g : transitions) {
      ObjectNode n = tr.addObject();
      n.put("kind", g.kind());
      n.put("subject", g.subject());
      strings(n.putArray("core"), g.core());
      strings(n.putArray("spring"), g.spring());
      n.put("matches", g.matches());
    }
    findings(root.putArray("drifts"), drifts, Integer.MAX_VALUE);
    findings(root.putArray("knownDifferences"), knownDifferences, Integer.MAX_VALUE);
    return root;
  }

  /** The deterministic artifact text: the RFC 8785 canonical JSON of {@link #toJson()}. */
  public String artifactText() {
    return KeCanonicalJson.canonicalize(toJson());
  }

  /** sha256 (lowercase hex) of the UTF-8 bytes of {@link #artifactText()}. */
  public String artifactSha256() {
    return KeContentHash.sha256Hex(artifactText());
  }

  /** The bounded summary stored with the {@code parity_report} row (counts, digests, the first findings). */
  public ObjectNode summary() {
    ObjectNode root = header();
    ArrayNode tableArray = root.putArray("tables");
    for (TableResult t : tables) {
      ObjectNode n = tableHeader(t);
      n.put("missingInSpring", t.missingInSpring().size());
      n.put("extraInSpring", t.extraInSpring().size());
      n.put("mismatched", t.mismatched().size());
      tableArray.add(n);
    }
    ObjectNode cv = root.putObject("contentVersions");
    cv.put("count", contentVersions.size());
    cv.put("bodyHashMismatches", contentVersions.stream().filter(c -> !c.bodyHashMatches()).count());
    cv.put("publishedHeads", publishedHeads.size());
    cv.put("publishedHeadMismatches", publishedHeads.stream().filter(h -> !h.matches()).count());
    ObjectNode gov = root.putObject("governance");
    gov.put("entries", governance.size());
    gov.put("mismatches", governance.stream().filter(g -> !g.matches()).count());
    ObjectNode tr = root.putObject("transitions");
    tr.put("groups", transitions.size());
    tr.put("mismatches", transitions.stream().filter(g -> !g.matches()).count());
    ObjectNode byCategory = root.putObject("driftsByCategory");
    countByCategory(drifts).forEach((c, n) -> byCategory.put(c.name(), n));
    ObjectNode knownByCategory = root.putObject("knownDifferencesByCategory");
    countByCategory(knownDifferences).forEach((c, n) -> knownByCategory.put(c.name(), n));
    findings(root.putArray("drifts"), drifts, SUMMARY_FINDING_LIMIT);
    findings(root.putArray("knownDifferences"), knownDifferences, SUMMARY_FINDING_LIMIT);
    return root;
  }

  private ObjectNode header() {
    ObjectNode root = F.objectNode();
    root.put("schema", SCHEMA);
    root.put("watermark", watermark);
    root.put("verdict", verdict());
    root.put("driftCount", driftCount());
    root.put("knownDifferenceCount", knownDifferenceCount());
    ObjectNode s = root.putObject("spring");
    s.put("watermarkSource", spring.watermarkSource());
    if (spring.watermark() == null) {
      s.putNull("watermark");
    } else {
      s.put("watermark", spring.watermark());
    }
    putNullable(s, "cursorStatus", spring.cursorStatus());
    s.put("appliedCount", spring.appliedCount());
    s.put("unresolvedActorCount", spring.unresolvedActorCount());
    s.put("parityIncidentCount", spring.parityIncidentCount());
    putNullable(s, "baseRunKey", spring.baseRunKey());
    if (spring.backfillWatermark() == null) {
      s.putNull("backfillWatermark");
    } else {
      s.put("backfillWatermark", spring.backfillWatermark());
    }
    s.put("backfillInProgress", spring.backfillInProgress());
    return root;
  }

  private static ObjectNode tableHeader(TableResult t) {
    ObjectNode n = F.objectNode();
    n.put("table", t.table());
    n.put("policy", t.policy().name());
    putNullable(n, "policyReason", t.policyReason());
    n.put("coreRows", t.coreRows());
    n.put("springRows", t.springRows());
    n.put("coreDigest", t.coreDigest());
    n.put("springDigest", t.springDigest());
    n.put("equal", t.equal());
    return n;
  }

  private static Map<KeParityFinding.Category, Integer> countByCategory(List<KeParityFinding> findings) {
    Map<KeParityFinding.Category, Integer> out = new EnumMap<>(KeParityFinding.Category.class);
    findings.forEach(f -> out.merge(f.category(), 1, Integer::sum));
    return out;
  }

  private static void findings(ArrayNode array, List<KeParityFinding> findings, int limit) {
    findings.stream()
        .limit(limit)
        .forEach(
            f -> {
              ObjectNode n = array.addObject();
              n.put("category", f.category().name());
              n.put("table", f.table());
              n.put("key", f.key());
              n.put("detail", f.detail());
            });
  }

  private static void strings(ArrayNode array, List<String> values) {
    values.forEach(array::add);
  }

  private static void putNullable(ObjectNode node, String field, String value) {
    if (value == null) {
      node.putNull(field);
    } else {
      node.put(field, value);
    }
  }
}
