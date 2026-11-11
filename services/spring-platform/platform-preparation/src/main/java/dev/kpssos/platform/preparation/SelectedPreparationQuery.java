package dev.kpssos.platform.preparation;

import dev.kpssos.contracts.generated.GetSelectedPreparationFailureCode;
import dev.kpssos.contracts.generated.GetSelectedPreparationResponse;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import java.util.Map;
import java.util.UUID;

/**
 * The accepted W3-D selected-Preparation semantics expressed as the neutral
 * {@code preparation.getSelectedPreparation} contract
 * ({@code contracts/schema/queries/preparation.get-selected-preparation.v1.json}, W3-F).
 *
 * <p><b>This is a pure mapping layer, not a transport.</b> There is no controller, route, client or
 * network surface here. Wave 3 gap S3 binds exactly ONE transport for it, outside this module: the
 * internal {@code GET /v1/internal/preparation/selected} adapter in {@code platform-app} (BFF workload
 * + a delegated, directly verified end-user token).
 * A future, separately authorized binding would pass the verified principal into {@link
 * #execute(UUID)}; nothing in this class reads a request, a header or a token.
 *
 * <p>Identity: the subject is {@code authenticatedUserId} — the authenticated principal supplied by
 * the runtime's authentication, never a client-controlled request field (the contract's request
 * carries none). The selected pointer is Preparation-owned UI convenience routing state, NOT
 * authorization: this class adds no authorization decision of its own and never treats a resolved
 * Preparation as permission to act on it. The ownership re-check below is defence in depth on top of
 * {@link PreparationCompatibilityAdapter}'s own re-check and the database's composite foreign key —
 * it exists so that a defective resolver still cannot leak another user's Preparation, and it is
 * never the sole mechanism.
 *
 * <p>Failure is typed and closed: a caller with no resolvable selected Preparation gets {@code
 * NOT_FOUND} / {@code NO_SELECTED_PREPARATION} in the repository's canonical error taxonomy — never an
 * empty success, a deterministic-baseline fallback, the first Preparation or the newest one.
 */
public final class SelectedPreparationQuery {

  /** The contract's typed failure code, as the stable {@code code} of the canonical error taxonomy. */
  public static final String NO_SELECTED_PREPARATION = GetSelectedPreparationFailureCode.NOSELECTEDPREPARATION.wireValue();

  private final SelectedPreparationResolver resolver;

  public SelectedPreparationQuery(SelectedPreparationResolver resolver) {
    if (resolver == null) throw new IllegalArgumentException("a SelectedPreparationResolver is required");
    this.resolver = resolver;
  }

  /**
   * @param authenticatedUserId the verified principal's user id — authentication context, not request input
   * @throws UnauthenticatedException if there is no authenticated principal
   * @throws PlatformException {@code NOT_FOUND / NO_SELECTED_PREPARATION} if the caller has no resolvable
   *     selected Preparation (including a pointer that does not target a Preparation the caller owns)
   */
  public GetSelectedPreparationResponse execute(UUID authenticatedUserId) {
    if (authenticatedUserId == null) {
      throw new UnauthenticatedException("an authenticated principal is required");
    }
    Preparation selected;
    try {
      selected = resolver.resolveSelected(authenticatedUserId);
    } catch (NoSelectedPreparationException noSelected) {
      throw toFailure(noSelected);
    }
    if (!selected.userId().equals(authenticatedUserId)) {
      // a defective resolver: reveal nothing about whose Preparation it was — fail closed as "no selection"
      throw failure();
    }
    return toResponse(selected);
  }

  /** The accepted domain Preparation → the neutral contract's one canonical Preparation representation. */
  public static GetSelectedPreparationResponse toResponse(Preparation preparation) {
    dev.kpssos.contracts.generated.Preparation wire = new dev.kpssos.contracts.generated.Preparation();
    wire.setId(preparation.id().toString());
    wire.setUserId(preparation.userId().toString());
    wire.setExamVersionId(preparation.examVersionId().toString());
    wire.setCurriculumVersionId(preparation.curriculumVersionId().toString());
    wire.setOrigin(preparation.origin());
    wire.setCreatedAt(preparation.createdAt().toString());
    GetSelectedPreparationResponse response = new GetSelectedPreparationResponse();
    response.setPreparation(wire);
    return response;
  }

  /**
   * {@link NoSelectedPreparationException} → the canonical typed error. The message is fixed and safe: it
   * never echoes an id, and never distinguishes "no pointer" from "pointer not owned by you".
   */
  public static PlatformException toFailure(NoSelectedPreparationException noSelected) {
    if (noSelected == null) throw new IllegalArgumentException("the exception to map is required");
    return failure();
  }

  private static PlatformException failure() {
    return new PlatformException(ErrorCategory.NOT_FOUND, NO_SELECTED_PREPARATION, "no selected Preparation", Map.of(), null);
  }
}
