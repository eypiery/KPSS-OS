package dev.kpssos.platform.account.stage6;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.foundation.error.ConflictException;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Objects;
import java.util.UUID;

/**
 * The Stage-6 LOCAL admin command surface (MIGRATION_ROADMAP.md §M12.4 Stage 6 Validation
 * column: {@code "admin suspend/reactivate flows"}; Stage-6 planning report §7 "Command
 * Service"). Composition-absent: this class is never a Spring bean, never {@code @Import}-ed
 * by {@link dev.kpssos.platform.account.AccountLifecycleModule}, and never reachable from
 * {@code platform-app} (proved by {@code Stage6NoProductionActivationTest}).
 *
 * <p>It reuses the ACCEPTED W2-B mutation boundary ({@link AccountStandingRepository#
 * applyTransition}) unmodified — it does not touch the database directly and does not
 * duplicate the CAS/audit mechanics that primitive already provides.
 *
 * <p><b>Deliberately narrow precondition, not a general state machine.</b> {@link
 * AccountStandingRepository#applyTransition} explicitly does "NOT validate which transitions
 * are allowed (the state-machine matrix stays an OPEN domain rule)" — W2-A / W2-B never locked
 * one. This class does not invent that general matrix either. It only encodes the single
 * precondition implied by each command's own name: {@code SuspendAccount} only makes sense
 * against an {@code active} standing, {@code ReactivateAccount} only against a {@code
 * suspended} one. Any other current standing (including {@code pending_deletion} /
 * {@code terminated}) is refused as an illegal transition for THIS command — a narrower rule
 * than a full matrix, not a wider one.
 *
 * <p>Every path that does not end in a successful {@link AccountStandingRepository#
 * applyTransition} call is a NO-OP on durable state — see the class-level fail-closed rule
 * list in the Stage-6 planning report §8: mode OFF, non-staff, indeterminate identity, a
 * cohort/routing resolver failure, an unsupported command, an illegal transition, or any
 * dependency failure before the mutation all refuse without ever calling the mutation
 * primitive.
 */
public final class Stage6AccountCommandService {

  private final AccountStandingRepository standingRepository;
  private final StaffCohortPort staffCohortPort;
  private final CanaryRoutingPolicy routingPolicy;
  private final Stage6CanaryTelemetry telemetry;

  public Stage6AccountCommandService(
      AccountStandingRepository standingRepository,
      StaffCohortPort staffCohortPort,
      CanaryRoutingPolicy routingPolicy,
      Stage6CanaryTelemetry telemetry) {
    this.standingRepository = Objects.requireNonNull(standingRepository);
    this.staffCohortPort = Objects.requireNonNull(staffCohortPort);
    this.routingPolicy = Objects.requireNonNull(routingPolicy);
    this.telemetry = Objects.requireNonNull(telemetry);
  }

  /** {@code SuspendAccount} for a server-verified identity, local Stage-6 path only. */
  public AccountStanding suspendAccount(UUID userId, String reason) {
    return execute(Stage6Command.SUSPEND, userId, reason);
  }

  /** {@code ReactivateAccount} for a server-verified identity, local Stage-6 path only. */
  public AccountStanding reactivateAccount(UUID userId, String reason) {
    return execute(Stage6Command.REACTIVATE, userId, reason);
  }

  /**
   * Package-private dispatch, deliberately visible to this package's tests only — never a
   * public generic command-execution surface. Accepting {@link Stage6Command#
   * REQUEST_ACCOUNT_DELETION} / {@link Stage6Command#TERMINATE_ACCOUNT} here (always refused,
   * §Stage6Command) exists so a test can prove that refusal at runtime; there is no PUBLIC way
   * to reach either of those two commands through this class.
   */
  AccountStanding execute(Stage6Command command, UUID userId, String reason) {
    if (userId == null || reason == null || reason.isBlank()) {
      throw new ValidationException("stage-6 command requires a userId and a non-blank reason");
    }
    if (command != Stage6Command.SUSPEND && command != Stage6Command.REACTIVATE) {
      telemetry.commandOutcome(command, Stage6CommandOutcome.REJECTED, "unsupported_command");
      throw new ForbiddenException("stage-6 does not authorize " + command.wire());
    }

    StaffMembershipDecision membership = resolveMembershipFailClosed(userId);
    telemetry.cohortDecision(membership);

    RoutingDecision routing = resolveRoutingFailClosed(userId, membership);
    telemetry.routeDecision(routing);

    if (routing != RoutingDecision.TARGET_TEST) {
      String reasonToken = membership == StaffMembershipDecision.STAFF ? "not_routed_to_target" : "not_staff";
      telemetry.commandOutcome(command, Stage6CommandOutcome.REJECTED, reasonToken);
      throw new ForbiddenException("stage-6 local command refused: not routed to the local target path");
    }

    AccountStanding current =
        standingRepository
            .findByUserId(userId)
            .orElseThrow(
                () -> {
                  telemetry.commandOutcome(command, Stage6CommandOutcome.REJECTED, "no_standing");
                  return new NotFoundException("no account standing exists for this identity");
                });

    AccountStandingState requiredCurrent =
        command == Stage6Command.SUSPEND ? AccountStandingState.Active : AccountStandingState.Suspended;
    if (current.standing() != requiredCurrent) {
      telemetry.commandOutcome(command, Stage6CommandOutcome.REJECTED, "illegal_transition");
      throw new ConflictException(
          "stage-6 " + command.wire() + " is illegal from standing " + current.standing().wireValue());
    }

    AccountStandingState target =
        command == Stage6Command.SUSPEND ? AccountStandingState.Suspended : AccountStandingState.Active;
    try {
      AccountStanding result =
          standingRepository.applyTransition(userId, current.statusVersion(), target, "stage6." + command.wire());
      telemetry.commandOutcome(command, Stage6CommandOutcome.SUCCESS, null);
      return result;
    } catch (RuntimeException failure) {
      telemetry.commandOutcome(command, Stage6CommandOutcome.FAILURE, "mutation_failed");
      throw failure;
    }
  }

  private StaffMembershipDecision resolveMembershipFailClosed(UUID userId) {
    try {
      StaffMembershipDecision decision = staffCohortPort.resolve(userId);
      return decision == null ? StaffMembershipDecision.INDETERMINATE : decision;
    } catch (RuntimeException resolverFailure) {
      return StaffMembershipDecision.INDETERMINATE;
    }
  }

  private RoutingDecision resolveRoutingFailClosed(UUID userId, StaffMembershipDecision membership) {
    try {
      RoutingDecision decision = routingPolicy.decide(userId, membership);
      return decision == null ? RoutingDecision.DENY : decision;
    } catch (RuntimeException resolverFailure) {
      return RoutingDecision.DENY;
    }
  }
}
