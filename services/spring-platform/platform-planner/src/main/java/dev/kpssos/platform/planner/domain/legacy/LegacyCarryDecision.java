package dev.kpssos.platform.planner.domain.legacy;

import java.util.Objects;

/**
 * W8-D — bit-exact port of planner-api {@code domain/carryover.ts} {@code decideTaskCarry} and
 * {@code shouldMoveForRestDay} (WAVE8_EXECUTION_BRIEF §2 T10). The W8-Q differential corpus pins every case.
 *
 * <p>Status and type are the raw legacy strings (open sets, T2): only {@code tamamlandi} / {@code iptal} stop a carry and
 * only {@code soru_cozumu} uses the question remainder, exactly as the TS comparisons do.
 */
public final class LegacyCarryDecision {

  public static final String STATUS_BEKLIYOR = "bekliyor";
  public static final String STATUS_TAMAMLANDI = "tamamlandi";
  public static final String STATUS_DEVREDILDI = "devredildi";
  public static final String STATUS_IPTAL = "iptal";
  public static final String TYPE_SORU_COZUMU = "soru_cozumu";

  /** The carry-count at which a carry is blocked ({@code carryCount >= 2}). */
  public static final int CARRY_BLOCK_COUNT = 2;

  private LegacyCarryDecision() {}

  /** The TS {@code CarryDecision} union. */
  public sealed interface CarryDecision permits NoCarry, CarryBlocked, Carry {
    /** The TS {@code action} literal. */
    String action();
  }

  /** {@code { action: "no_carry" }}. */
  public record NoCarry() implements CarryDecision {
    @Override
    public String action() {
      return "no_carry";
    }
  }

  /** {@code { action: "carry_blocked" }}. */
  public record CarryBlocked() implements CarryDecision {
    @Override
    public String action() {
      return "carry_blocked";
    }
  }

  /** {@code { action: "carry", targetQuestions }} — {@code targetQuestions} is the child's target (nullable). */
  public record Carry(Integer targetQuestions) implements CarryDecision {
    @Override
    public String action() {
      return "carry";
    }
  }

  private static final NoCarry NO_CARRY = new NoCarry();
  private static final CarryBlocked CARRY_BLOCKED = new CarryBlocked();

  /**
   * {@code decideTaskCarry({status, type, carryCount, targetQuestions, completedQuestions})}.
   *
   * @param targetQuestions nullable (SQL NULL)
   * @param completedQuestions the question total legacy used ({@code questionCounts.get(id) ?? 0})
   */
  public static CarryDecision decide(
      String status, String type, int carryCount, Integer targetQuestions, long completedQuestions) {
    Objects.requireNonNull(status, "status");
    Objects.requireNonNull(type, "type");
    if (STATUS_TAMAMLANDI.equals(status) || STATUS_IPTAL.equals(status)) {
      return NO_CARRY;
    }
    if (TYPE_SORU_COZUMU.equals(type) && targetQuestions != null) {
      long remaining = (long) targetQuestions - completedQuestions;
      if (remaining <= 0) {
        return NO_CARRY;
      }
      if (carryCount >= CARRY_BLOCK_COUNT) {
        return CARRY_BLOCKED;
      }
      // 0 < remaining <= targetQuestions, so it fits an int.
      return new Carry((int) remaining);
    }
    if (carryCount >= CARRY_BLOCK_COUNT) {
      return CARRY_BLOCKED;
    }
    return new Carry(targetQuestions);
  }

  /** {@code shouldMoveForRestDay(status)}: {@code status === "bekliyor"}. */
  public static boolean shouldMoveForRestDay(String status) {
    return STATUS_BEKLIYOR.equals(status);
  }
}
