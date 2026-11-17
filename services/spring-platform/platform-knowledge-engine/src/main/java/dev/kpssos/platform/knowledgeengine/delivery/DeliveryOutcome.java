package dev.kpssos.platform.knowledgeengine.delivery;

import java.util.Objects;
import java.util.regex.Pattern;

/**
 * The result of the {@code ke-delivery-v1} projection of one published content version (WAVE6_EXECUTION_BRIEF §2 T9,
 * §4 W6-K): either {@link Deliverable} (the learner-safe {@code deliveryBody} and its {@code deliveryHash}) or {@link
 * NotDeliverable} (held, with a stable {@link Reason}). A NotDeliverable outcome is a HOLD, never an incident: the
 * materializer records it as a held manifest entry and never serves it (T5). Neither variant ever prints content.
 */
public sealed interface DeliveryOutcome permits DeliveryOutcome.Deliverable, DeliveryOutcome.NotDeliverable {

  /** True for {@link Deliverable}. */
  default boolean isDeliverable() {
    return this instanceof Deliverable;
  }

  /** Why a content version is not deliverable. Stable wire names ({@link #name()}); the TS mirror uses the same set. */
  enum Reason {
    /** The input is not exactly one valid closed published body (W5-C contract); never hashed, never projected. */
    INVALID_PUBLISHED_BODY,
    /** A block type outside the 28 ratified types (Block Types §3): fail closed. */
    UNKNOWN_BLOCK_TYPE,
    /** A block whose {@code plane} differs from its type's ratified plane (Block Types §5.10, D-W6-6). */
    PLANE_MISMATCH,
    /** A {@code meta_content} block other than {@code quiz} (today only {@code question_type}; D-W6-6). */
    META_CONTENT_NOT_DELIVERABLE,
    /** A ratified type held until an allow-list is ratified ({@code worked_example}, {@code common_mistake}; T9). */
    BLOCK_TYPE_HELD,
    /** The assessment allow-list projection refused the block (malformed stem / options / measured_lo / difficulty). */
    ASSESSMENT_PROJECTION_REJECTED,
    /** A {@code quiz} whose body is not an object or lacks the ratified {@code coverage} member. */
    QUIZ_PROJECTION_REJECTED,
    /** The delivery body carries a forbidden learner key ({@link DeliveryScan#FORBIDDEN_LEARNER_KEY}). */
    FORBIDDEN_KEY,
    /** The delivery body carries the leak-canary sentinel ({@link DeliveryScan#SENTINEL_MARKER}). */
    SENTINEL_VALUE,
    /** A page pin with no matching block content version (pinned semver absent, or no CV in the tracked MAJOR). */
    PAGE_BLOCK_MISSING,
    /** A page pin matching more than one block content version (duplicate semver or duplicate publish sequence). */
    PAGE_BLOCK_AMBIGUOUS,
    /** A block content-version row handed to the resolver is malformed (ids, sequence, semver). */
    PAGE_BLOCK_ROW_INVALID,
    /** The projection input is inconsistent with the call (e.g. block rows given for a non-page body). */
    INVALID_INPUT
  }

  /**
   * A learner-safe delivery body.
   *
   * @param deliveryBody the projected body (kind-specific shape, {@code shared/knowledge-engine-delivery.v1.json})
   * @param deliveryHash lowercase hex sha256 of the RFC 8785 canonical JSON of {@code deliveryBody.json()}
   */
  record Deliverable(DeliveryBody deliveryBody, String deliveryHash) implements DeliveryOutcome {
    private static final Pattern SHA256_HEX = Pattern.compile("[0-9a-f]{64}");

    public Deliverable {
      Objects.requireNonNull(deliveryBody, "deliveryBody");
      if (deliveryHash == null || !SHA256_HEX.matcher(deliveryHash).matches()) {
        throw new IllegalArgumentException("deliveryHash must be lowercase sha256 hex");
      }
    }

    @Override
    public String toString() {
      return "Deliverable[" + deliveryBody.artifactKind() + ", " + deliveryHash + "]";
    }
  }

  /**
   * A held content version.
   *
   * @param reason the stable reason
   * @param detail a short diagnostic that never echoes a body value (a type name, a JSON path, a position)
   */
  record NotDeliverable(Reason reason, String detail) implements DeliveryOutcome {
    public NotDeliverable {
      Objects.requireNonNull(reason, "reason");
      detail = detail == null ? "" : detail;
    }
  }
}
