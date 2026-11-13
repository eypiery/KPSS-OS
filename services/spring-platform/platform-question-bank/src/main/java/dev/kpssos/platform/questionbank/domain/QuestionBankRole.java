package dev.kpssos.platform.questionbank.domain;

/**
 * The Question Bank's OWN authoring roles (decision D4) — exactly the V017 {@code
 * chk_question_bank_role_grant_role} list. A user's effective role is the action of the latest
 * {@code question_bank_role_grant} row for {@code (user_id, role)} (an append-only GRANT / REVOKE log).
 */
public enum QuestionBankRole {
  AUTHOR("author"),
  REVIEWER("reviewer"),
  DOMAIN_OWNER("domain_owner"),
  RELEASE_MANAGER("release_manager");

  private final String wire;

  QuestionBankRole(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }

  public static QuestionBankRole fromWire(String value) {
    for (QuestionBankRole r : values()) {
      if (r.wire.equals(value)) return r;
    }
    throw new IllegalArgumentException("not a question bank role");
  }
}
