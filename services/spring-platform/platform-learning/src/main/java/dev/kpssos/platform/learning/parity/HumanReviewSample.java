package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkContributor;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.domain.sr.SrMergeContributor;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.UUID;

/**
 * W7-K — the deterministic human-review sample of merged concepts (WAVE7_EXECUTION_BRIEF §4 W7-K), labelled {@code
 * NEEDS_HUMAN}: never evidence of PASS, the input of the domain-owner sign-offs ({@code W7-HUM-SR-MERGE-SIGNOFF}, {@code
 * W7-HUM-GLK-RULE-SIGNOFF}). A concept is "merged" when it has at least two contributors (GLK or SR). The sample is the
 * union of {@value #RANDOM_PICK} merged concepts drawn with a fixed seed from the sorted candidate list and every concept
 * with at least {@value #WIDE_FAN_IN} contributors, sorted, capped. Ids, keys, codes and scores only.
 */
public final class HumanReviewSample {

  public static final String LABEL = "NEEDS_HUMAN";
  public static final int RANDOM_PICK = 25;
  public static final int WIDE_FAN_IN = 3;

  /** One concept of a CLEAN compared learner whose expected state was derived. */
  public record Candidate(
      UUID userId, UUID conceptId, int contributors, GlkBaselineRow glk, GlobalSrStateDraft sr, SrMergeAudit audit) {
    public Candidate {
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(conceptId, "conceptId");
    }
  }

  private HumanReviewSample() {}

  /** The sample as canonical JSON. */
  public static String build(List<Candidate> candidates, long seed, int cap) {
    Comparator<Candidate> order =
        Comparator.comparing((Candidate c) -> c.userId().toString()).thenComparing(c -> c.conceptId().toString());
    List<Candidate> merged = new ArrayList<>();
    for (Candidate c : candidates) if (c.contributors() >= 2) merged.add(c);
    merged.sort(order);
    List<Candidate> shuffled = new ArrayList<>(merged);
    Collections.shuffle(shuffled, new Random(seed));
    Set<Candidate> picked = new LinkedHashSet<>(shuffled.subList(0, Math.min(RANDOM_PICK, shuffled.size())));
    for (Candidate c : merged) if (c.contributors() >= WIDE_FAN_IN) picked.add(c);
    List<Candidate> out = new ArrayList<>(picked);
    out.sort(order);
    boolean truncated = out.size() > cap;
    if (truncated) out = out.subList(0, cap);

    List<Object> entries = new ArrayList<>();
    for (Candidate c : out) entries.add(entry(c));
    Map<String, Object> doc = new LinkedHashMap<>();
    doc.put("label", LABEL);
    doc.put("schema", "kpss.learning-parity-human-review-sample.v1");
    doc.put("seed", seed);
    doc.put("cap", cap);
    doc.put("mergedCandidates", merged.size());
    doc.put("truncated", truncated);
    doc.put("entries", entries);
    return ParityDigests.json(doc);
  }

  private static Map<String, Object> entry(Candidate c) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("userId", c.userId().toString());
    m.put("conceptId", c.conceptId().toString());
    m.put("contributors", c.contributors());
    if (c.glk() != null) {
      Map<String, Object> g = new LinkedHashMap<>();
      g.put("masteryScore", c.glk().masteryScore());
      g.put("ruleId", c.glk().ruleId());
      List<Object> cs = new ArrayList<>();
      for (GlkContributor x : c.glk().contributors()) {
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("legacyTopicKey", x.legacyTopicKey());
        e.put("curriculumTopicId", x.curriculumTopicId().toString());
        e.put("computed", x.computed());
        e.put("contributorMasteryScore", x.contributorMasteryScore());
        e.put("fanOut", x.fanOut());
        cs.add(e);
      }
      g.put("contributors", cs);
      m.put("glk", g);
    } else {
      m.put("glk", null);
    }
    if (c.sr() != null) {
      Map<String, Object> s = new LinkedHashMap<>();
      s.put("scheduleStatus", c.sr().scheduleStatus().name());
      s.put("currentStep", c.sr().currentStep());
      s.put("nextReviewDate", c.sr().nextReviewDate() == null ? null : c.sr().nextReviewDate().toString());
      s.put("lapseCount", c.sr().lapseCount());
      s.put("mergePolicyId", c.sr().mergePolicyId());
      m.put("sr", s);
    } else {
      m.put("sr", null);
    }
    if (c.audit() != null) {
      List<Object> cs = new ArrayList<>();
      for (SrMergeContributor x : c.audit().contributors()) {
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("reviewItemId", x.reviewItemId());
        e.put("refType", x.refType());
        e.put("disposition", x.disposition().name());
        cs.add(e);
      }
      Map<String, Object> a = new LinkedHashMap<>();
      a.put("outcome", c.audit().outcome().name());
      a.put("anchorReviewItemId", c.audit().anchorReviewItemId());
      a.put("contributors", cs);
      m.put("srMergeAudit", a);
    } else {
      m.put("srMergeAudit", null);
    }
    return m;
  }
}
