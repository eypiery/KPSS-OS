package dev.kpssos.platform.knowledgeengine.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.canonical.KePublishedBodies;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Reason;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Resolves the block pins of a published page to concrete block content versions (WAVE6_EXECUTION_BRIEF §1 C7, §4 W6-K).
 * A page body pins blocks by {@code (blockId, blockVersion, resolutionMode)}; the delivery artifact of a page carries the
 * RESOLVED block-CV set, frozen at projection time. Pure: the caller supplies the candidate block content-version rows
 * ({@code knowledge_engine.content_version} rows of kind {@code block}); no IO happens here.
 *
 * <ul>
 *   <li>{@code pinned} → the UNIQUE row of that block whose {@code legacy_semver} equals {@code blockVersion}; none →
 *       {@link Reason#PAGE_BLOCK_MISSING}, more than one (V016 does not exclude a duplicate {@code (block_id,
 *       legacy_semver)} across CVs) → {@link Reason#PAGE_BLOCK_AMBIGUOUS}.
 *   <li>{@code tracking} → the row with the maximum {@code publish_sequence} among that block's rows in the pin's MAJOR
 *       (Content Specification §9.4: a TRACKING reference follows the latest published version only within the same
 *       MAJOR and stops at a MAJOR increase), which must not be older than the pinned version; none →
 *       {@link Reason#PAGE_BLOCK_MISSING}; a tie on the maximum sequence → {@link Reason#PAGE_BLOCK_AMBIGUOUS}. The result
 *       depends on the rows present at resolution time (C7 time dependence, accepted and recorded).
 *   <li>a malformed row (id, sequence, semver) or a repeated content-version id → {@link Reason#PAGE_BLOCK_ROW_INVALID}.
 * </ul>
 */
public final class PageBlockResolver {

  private static final Pattern SEMVER = Pattern.compile("[0-9]+\\.[0-9]+\\.[0-9]+");

  private PageBlockResolver() {}

  /** One page pin ({@code KePublishedPageBody.blocks[i]}). */
  public record Pin(String blockId, String blockVersion, String resolutionMode) {}

  /**
   * One candidate block content-version row.
   *
   * @param contentVersionId {@code content_version.id} (lowercase UUID text)
   * @param blockId {@code content_version.artifact_id} (lowercase UUID text)
   * @param publishSequence {@code content_version.publish_sequence} (≥ 1)
   * @param legacySemver {@code content_version.legacy_semver} (a semver; a block CV without one cannot be resolved)
   */
  public record BlockCvRow(String contentVersionId, String blockId, long publishSequence, String legacySemver) {}

  /**
   * One resolved block of a page delivery body.
   *
   * @param blockVersion the pin's {@code blockVersion}, verbatim, also for a tracking pin (schema {@code
   *     KeDeliveryResolvedBlock}); the resolved content version is {@code contentVersionId}
   * @param position the zero-based composition position in the page
   */
  public record ResolvedBlock(String blockId, String blockVersion, String resolutionMode, String contentVersionId, int position) {

    /** The delivery JSON object {@code {blockId, blockVersion, resolutionMode, contentVersionId, position}}. */
    public ObjectNode toJson() {
      ObjectNode o = JsonNodeFactory.instance.objectNode();
      o.put("blockId", blockId);
      o.put("blockVersion", blockVersion);
      o.put("resolutionMode", resolutionMode);
      o.put("contentVersionId", contentVersionId);
      o.put("position", position);
      return o;
    }
  }

  /** The resolution of a page's pins. */
  public sealed interface Resolution permits Resolved, Unresolved {}

  /** Every pin resolved, in composition order. */
  public record Resolved(List<ResolvedBlock> blocks) implements Resolution {
    public Resolved {
      blocks = List.copyOf(blocks);
    }
  }

  /** Fail closed: the first pin (or row) that cannot be resolved. The detail never echoes a body value. */
  public record Unresolved(Reason reason, String detail) implements Resolution {
    public Unresolved {
      Objects.requireNonNull(reason, "reason");
    }
  }

  /**
   * The pins of a published page body, in composition order.
   *
   * @throws IllegalArgumentException when {@code pageBody} is not a valid closed published page body
   */
  public static List<Pin> pinsOf(JsonNode pageBody) {
    if (!KePublishedBodies.isPageBody(pageBody)) throw new IllegalArgumentException("not a valid published page body");
    List<Pin> pins = new ArrayList<>();
    for (JsonNode b : pageBody.get("blocks")) {
      pins.add(new Pin(b.get("blockId").textValue(), b.get("blockVersion").textValue(), b.get("resolutionMode").textValue()));
    }
    return pins;
  }

  /** Resolves every pin against the candidate rows (fail closed on the first problem). */
  public static Resolution resolve(List<Pin> pins, List<BlockCvRow> rows) {
    Objects.requireNonNull(pins, "pins");
    Objects.requireNonNull(rows, "rows");
    Set<String> seenCvIds = new HashSet<>();
    for (int i = 0; i < rows.size(); i++) {
      BlockCvRow r = rows.get(i);
      if (r == null
          || !KePublishedBodies.isLowerUuid(r.contentVersionId())
          || !KePublishedBodies.isLowerUuid(r.blockId())
          || r.publishSequence() < 1
          || r.legacySemver() == null
          || !SEMVER.matcher(r.legacySemver()).matches()) {
        return new Unresolved(Reason.PAGE_BLOCK_ROW_INVALID, "row " + i);
      }
      if (!seenCvIds.add(r.contentVersionId())) return new Unresolved(Reason.PAGE_BLOCK_ROW_INVALID, "row " + i + " repeats a content version id");
    }
    List<ResolvedBlock> resolved = new ArrayList<>();
    for (int position = 0; position < pins.size(); position++) {
      Pin pin = pins.get(position);
      if (pin == null
          || !KePublishedBodies.isLowerUuid(pin.blockId())
          || pin.blockVersion() == null
          || !SEMVER.matcher(pin.blockVersion()).matches()) {
        return new Unresolved(Reason.INVALID_INPUT, "pin " + position);
      }
      BlockCvRow hit;
      if ("pinned".equals(pin.resolutionMode())) {
        List<BlockCvRow> matches = new ArrayList<>();
        for (BlockCvRow r : rows) {
          if (r.blockId().equals(pin.blockId()) && r.legacySemver().equals(pin.blockVersion())) matches.add(r);
        }
        if (matches.isEmpty()) return new Unresolved(Reason.PAGE_BLOCK_MISSING, "pin " + position + " (pinned)");
        if (matches.size() > 1) return new Unresolved(Reason.PAGE_BLOCK_AMBIGUOUS, "pin " + position + " (pinned)");
        hit = matches.get(0);
      } else if ("tracking".equals(pin.resolutionMode())) {
        BigInteger[] pinned = semver(pin.blockVersion());
        hit = null;
        boolean tie = false;
        for (BlockCvRow r : rows) {
          if (!r.blockId().equals(pin.blockId())) continue;
          BigInteger[] v = semver(r.legacySemver());
          if (!v[0].equals(pinned[0])) continue; // a tracking pin never crosses its MAJOR
          if (hit == null || r.publishSequence() > hit.publishSequence()) {
            hit = r;
            tie = false;
          } else if (r.publishSequence() == hit.publishSequence()) {
            tie = true;
          }
        }
        if (hit == null) return new Unresolved(Reason.PAGE_BLOCK_MISSING, "pin " + position + " (tracking)");
        if (tie) return new Unresolved(Reason.PAGE_BLOCK_AMBIGUOUS, "pin " + position + " (tracking)");
        if (compare(semver(hit.legacySemver()), pinned) < 0) {
          return new Unresolved(Reason.PAGE_BLOCK_MISSING, "pin " + position + " (tracking: latest in MAJOR is older than the pin)");
        }
      } else {
        return new Unresolved(Reason.INVALID_INPUT, "pin " + position);
      }
      resolved.add(new ResolvedBlock(pin.blockId(), pin.blockVersion(), pin.resolutionMode(), hit.contentVersionId(), position));
    }
    return new Resolved(resolved);
  }

  private static BigInteger[] semver(String s) {
    String[] parts = s.split("\\.", -1);
    return new BigInteger[] {new BigInteger(parts[0]), new BigInteger(parts[1]), new BigInteger(parts[2])};
  }

  private static int compare(BigInteger[] a, BigInteger[] b) {
    for (int i = 0; i < 3; i++) {
      int c = a[i].compareTo(b[i]);
      if (c != 0) return c;
    }
    return 0;
  }
}
