package dev.kpssos.platform.knowledgeengine.delivery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Deliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.NotDeliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Reason;
import dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolver.BlockCvRow;
import dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolver.Pin;
import dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolver.Resolution;
import dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolver.Resolved;
import dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolver.ResolvedBlock;
import dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolver.Unresolved;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W6-K page resolver (WAVE6_EXECUTION_BRIEF §1 C7, §4 W6-K): pinned → the unique CV with the pinned semver (duplicate
 * semver across CVs fails closed); tracking → max publish sequence within the pin's MAJOR (Content Specification §9.4),
 * never older than the pin; missing / malformed → fail closed; composition order and zero-based positions preserved;
 * {@code blockVersion} is the pin's version verbatim and {@code contentVersionId} names the resolved CV.
 */
class PageBlockResolverTest {

  private static final String B1 = "00000000-0000-4000-8000-0000000b1001";
  private static final String B2 = "00000000-0000-4000-8000-0000000b2002";

  private static String cv(int n) {
    return String.format(java.util.Locale.ROOT, "00000000-0000-4000-8000-00000c%06x", n);
  }

  private static final List<BlockCvRow> ROWS =
      List.of(
          new BlockCvRow(cv(1), B1, 1, "1.0.0"),
          new BlockCvRow(cv(2), B1, 2, "1.1.0"),
          new BlockCvRow(cv(3), B2, 1, "2.0.0"),
          new BlockCvRow(cv(4), B2, 2, "2.1.0"),
          new BlockCvRow(cv(5), B2, 3, "3.0.0"));

  private static List<BlockCvRow> plus(BlockCvRow extra) {
    List<BlockCvRow> rows = new ArrayList<>(ROWS);
    rows.add(extra);
    return rows;
  }

  private static Unresolved unresolved(Resolution r) {
    assertThat(r).isInstanceOf(Unresolved.class);
    return (Unresolved) r;
  }

  private static List<ResolvedBlock> resolved(Resolution r) {
    assertThat(r).isInstanceOf(Resolved.class);
    return ((Resolved) r).blocks();
  }

  @Test
  void pinnedResolvesToTheUniqueCvWithThatSemver() {
    List<ResolvedBlock> blocks = resolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.0.0", "pinned")), ROWS));
    assertThat(blocks).containsExactly(new ResolvedBlock(B1, "1.0.0", "pinned", cv(1), 0));
  }

  @Test
  void pinnedWithoutAMatchingCvIsMissing() {
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.2.0", "pinned")), ROWS)).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
  }

  @Test
  void aDuplicateSemverAcrossCvsIsAmbiguousForAPinnedPin() {
    Resolution r = PageBlockResolver.resolve(List.of(new Pin(B1, "1.0.0", "pinned")), plus(new BlockCvRow(cv(6), B1, 3, "1.0.0")));
    assertThat(unresolved(r).reason()).isEqualTo(Reason.PAGE_BLOCK_AMBIGUOUS);
  }

  @Test
  void trackingTakesTheMaxPublishSequenceWithinThePinsMajor() {
    // B2 has 2.0.0 (seq 1), 2.1.0 (seq 2) and 3.0.0 (seq 3): a tracking pin at 2.0.0 never crosses into MAJOR 3
    assertThat(resolved(PageBlockResolver.resolve(List.of(new Pin(B2, "2.0.0", "tracking")), ROWS)))
        .containsExactly(new ResolvedBlock(B2, "2.0.0", "tracking", cv(4), 0));
    // a tracking pin at 3.0.0 resolves to 3.0.0
    assertThat(resolved(PageBlockResolver.resolve(List.of(new Pin(B2, "3.0.0", "tracking")), ROWS)))
        .containsExactly(new ResolvedBlock(B2, "3.0.0", "tracking", cv(5), 0));
    // the max SEQUENCE wins, not the max semver (a later re-publish of an older semver is the latest published)
    Resolution r = PageBlockResolver.resolve(List.of(new Pin(B1, "1.0.0", "tracking")), plus(new BlockCvRow(cv(7), B1, 9, "1.0.5")));
    assertThat(resolved(r)).containsExactly(new ResolvedBlock(B1, "1.0.0", "tracking", cv(7), 0));
  }

  @Test
  void trackingFailsClosedOnATieNoCvInMajorOrALatestOlderThanThePin() {
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.0.0", "tracking")), plus(new BlockCvRow(cv(8), B1, 2, "1.2.0")))).reason())
        .isEqualTo(Reason.PAGE_BLOCK_AMBIGUOUS);
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "4.0.0", "tracking")), ROWS)).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.5.0", "tracking")), ROWS)).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
  }

  @Test
  void aBlockWithNoRowsIsMissingInBothModes() {
    String other = "00000000-0000-4000-8000-0000000b9009";
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(other, "1.0.0", "pinned")), ROWS)).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(other, "1.0.0", "tracking")), ROWS)).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.0.0", "pinned")), List.of())).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
  }

  @Test
  void aMalformedRowFailsClosed() {
    Pin pin = new Pin(B1, "1.0.0", "pinned");
    for (BlockCvRow bad :
        List.of(
            new BlockCvRow(cv(9), B1, 4, null),
            new BlockCvRow(cv(9), B1, 4, "1.0"),
            new BlockCvRow(cv(9), B1, 0, "1.0.0"),
            new BlockCvRow("not-a-uuid", B1, 4, "1.0.0"),
            new BlockCvRow(cv(9), "00000000-0000-4000-8000-0000000B1001", 4, "1.0.0"),
            new BlockCvRow(cv(1), B1, 1, "1.0.0"))) {
      assertThat(unresolved(PageBlockResolver.resolve(List.of(pin), plus(bad))).reason()).as(bad.toString()).isEqualTo(Reason.PAGE_BLOCK_ROW_INVALID);
    }
    List<BlockCvRow> withNull = new ArrayList<>(ROWS);
    withNull.add(null);
    assertThat(unresolved(PageBlockResolver.resolve(List.of(pin), withNull)).reason()).isEqualTo(Reason.PAGE_BLOCK_ROW_INVALID);
  }

  @Test
  void anUnknownResolutionModeOrMalformedPinIsInvalidInput() {
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.0.0", "floating")), ROWS)).reason()).isEqualTo(Reason.INVALID_INPUT);
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "v1", "pinned")), ROWS)).reason()).isEqualTo(Reason.INVALID_INPUT);
  }

  @Test
  void compositionOrderAndZeroBasedPositionsArePreservedAndRepeatedBlocksAreAllowed() {
    List<ResolvedBlock> blocks =
        resolved(
            PageBlockResolver.resolve(
                List.of(new Pin(B2, "2.0.0", "pinned"), new Pin(B1, "1.0.0", "tracking"), new Pin(B2, "2.0.0", "pinned")), ROWS));
    assertThat(blocks)
        .containsExactly(
            new ResolvedBlock(B2, "2.0.0", "pinned", cv(3), 0),
            new ResolvedBlock(B1, "1.0.0", "tracking", cv(2), 1),
            new ResolvedBlock(B2, "2.0.0", "pinned", cv(3), 2));
    assertThat(resolved(PageBlockResolver.resolve(List.of(), List.of()))).isEmpty();
  }

  @Test
  void semverComparisonIsNumericNotTextual() {
    Resolution r =
        PageBlockResolver.resolve(
            List.of(new Pin(B1, "1.9.0", "tracking")),
            List.of(new BlockCvRow(cv(1), B1, 1, "1.9.0"), new BlockCvRow(cv(2), B1, 2, "1.10.0"), new BlockCvRow(cv(3), B1, 3, "1.99999999999999999999.0")));
    assertThat(resolved(r)).containsExactly(new ResolvedBlock(B1, "1.9.0", "tracking", cv(3), 0));
    // 1.10.0 is NEWER than 1.9.0 (numeric), so a tracking pin at 1.10.0 with only 1.9.0 published is missing
    assertThat(unresolved(PageBlockResolver.resolve(List.of(new Pin(B1, "1.10.0", "tracking")), List.of(new BlockCvRow(cv(1), B1, 1, "1.9.0")))).reason())
        .isEqualTo(Reason.PAGE_BLOCK_MISSING);
  }

  @Test
  void pinsOfReadsAValidPageAndRejectsAnythingElse() {
    JsonNode page = DeliveryProjectionTest.vector("page-pinned-and-tracking-resolved").get("input").get("body");
    assertThat(PageBlockResolver.pinsOf(page))
        .containsExactly(new Pin(B1, "1.0.0", "pinned"), new Pin(B2, "2.0.0", "tracking"));
    ObjectNode bad = page.deepCopy();
    bad.put("extra", 1);
    assertThatThrownBy(() -> PageBlockResolver.pinsOf(bad)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PageBlockResolver.pinsOf(DeliveryProjectionTest.vector("kind-concept").get("input").get("body")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void thePageDeliveryBodyIsTheOrderedResolvedSetFrozenFromTheRows() {
    JsonNode page = DeliveryProjectionTest.vector("page-pinned-and-tracking-resolved").get("input").get("body");
    Deliverable before = (Deliverable) DeliveryProjection.project(page, ROWS);
    assertThat(before.deliveryBody().resolvedBlocks()).extracting(ResolvedBlock::contentVersionId).containsExactly(cv(1), cv(4));
    assertThat(before.deliveryBody().json().get("blocks").get(1).get("contentVersionId").asText()).isEqualTo(cv(4));
    // a later re-publish of the tracked block changes a NEW projection (C7 time dependence), never the earlier outcome
    Deliverable after = (Deliverable) DeliveryProjection.project(page, plus(new BlockCvRow(cv(10), B2, 4, "2.2.0")));
    assertThat(after.deliveryBody().resolvedBlocks().get(1).contentVersionId()).isEqualTo(cv(10));
    assertThat(after.deliveryHash()).isNotEqualTo(before.deliveryHash());
    assertThat(before.deliveryBody().resolvedBlocks().get(1).contentVersionId()).isEqualTo(cv(4));
    // an unresolvable pin holds the whole page
    DeliveryOutcome missing = DeliveryProjection.project(page, ROWS.subList(2, 5));
    assertThat(((NotDeliverable) missing).reason()).isEqualTo(Reason.PAGE_BLOCK_MISSING);
  }
}
