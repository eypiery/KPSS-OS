package dev.kpssos.platform.knowledgeengine.domain;

import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Port of the Content Spec §5.3 Bloom action-verb table from {@code
 * src/domain/knowledge-engine/bloom-verb.ts}. A verb is normalised exactly as Core does it —
 * ES-trimmed, then {@code toLocaleLowerCase("tr")} — and looked up in the closed allowed / banned
 * lists; anything else is {@code unknown} (a human / Governance call, never guessed).
 */
public final class BloomVerb {

  private BloomVerb() {}

  /** §5.3 Bloom levels, in table order. */
  public enum Level {
    HATIRLAMA("hatirlama"),
    ANLAMA("anlama"),
    UYGULAMA("uygulama"),
    ANALIZ("analiz"),
    DEGERLENDIRME("degerlendirme");

    private final String wire;

    Level(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }
  }

  /** {@code allowed} (with its level), {@code banned} or {@code unknown}. */
  public sealed interface Classification {
    record Allowed(Level level) implements Classification {}

    record Banned() implements Classification {}

    record Unknown() implements Classification {}
  }

  private static final Map<Level, List<String>> ALLOWED_VERBS_BY_LEVEL =
      Map.of(
          Level.HATIRLAMA, List.of("tanımlar", "listeler", "adlandırır", "eşleştirir"),
          Level.ANLAMA, List.of("açıklar", "örneklendirir", "sınıflandırır", "özetler"),
          Level.UYGULAMA, List.of("hesaplar", "çözer", "uygular", "gösterir"),
          Level.ANALIZ, List.of("karşılaştırır", "ayırt eder", "ilişkilendirir"),
          Level.DEGERLENDIRME, List.of("gerekçelendirir", "eleştirir", "seçer"));

  /** §5.3 banned column plus the §5.2 infinitives. */
  private static final List<String> BANNED_VERBS =
      List.of(
          "bilir", "hatırlar", "anlar", "kavrar", "uygulayabilir", "analiz eder", "değerlendirir", "anlamak", "bilmek",
          "öğrenmek", "öğrenir");

  private static final Map<String, Level> ALLOWED_LOOKUP = new HashMap<>();
  private static final Set<String> BANNED_LOOKUP = new HashSet<>();

  static {
    for (Level level : Level.values()) {
      for (String verb : ALLOWED_VERBS_BY_LEVEL.get(level)) ALLOWED_LOOKUP.put(normalize(verb), level);
    }
    for (String verb : BANNED_VERBS) BANNED_LOOKUP.add(normalize(verb));
  }

  private static String normalize(String verb) {
    return TextSegmentation.lowerTr(EcmaWhitespace.trim(verb));
  }

  /** Classifies an action verb against the closed §5.3 table (banned wins). */
  public static Classification classify(String verb) {
    String normalized = normalize(verb);
    if (BANNED_LOOKUP.contains(normalized)) return new Classification.Banned();
    Level level = ALLOWED_LOOKUP.get(normalized);
    if (level != null) return new Classification.Allowed(level);
    return new Classification.Unknown();
  }

  /** The verb is explicitly banned (not measurable); P-06 uses this. */
  public static boolean isBanned(String verb) {
    return BANNED_LOOKUP.contains(normalize(verb));
  }

  /** The verb is an explicitly allowed (measurable) Bloom verb. */
  public static boolean isAllowed(String verb) {
    return ALLOWED_LOOKUP.containsKey(normalize(verb));
  }

  /** The Bloom level of an allowed verb. */
  public static Optional<Level> levelOf(String verb) {
    return Optional.ofNullable(ALLOWED_LOOKUP.get(normalize(verb)));
  }
}
