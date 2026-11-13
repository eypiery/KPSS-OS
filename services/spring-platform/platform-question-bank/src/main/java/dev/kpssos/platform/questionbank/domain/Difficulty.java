package dev.kpssos.platform.questionbank.domain;

/** The difficulty vocabulary — exactly the V017 {@code chk_question_version_difficulty} list, in order. */
public enum Difficulty {
  KOLAY("kolay"),
  ORTA("orta"),
  ZOR("zor");

  private final String wire;

  Difficulty(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }

  public static Difficulty fromWire(String value) {
    for (Difficulty d : values()) {
      if (d.wire.equals(value)) return d;
    }
    throw new IllegalArgumentException("not a difficulty");
  }
}
